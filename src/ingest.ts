import type { Db } from './db.js';
import { resolveVersion, type Issue, type Version, type VersionSelection } from './contracts.js';
import { applyObservation, hours48 } from './apply-observation.js';
import { readSnapshot, timestamp, type Site, type Batch, type Snapshot } from './snapshots.js';
import { transform } from './transform.js';

type SourceOutcome = 'skipped' | 'failed' | 'committed' | 'duplicate' | 'preview';
type Result = {
  outcome: SourceOutcome; importId?: number | bigint; reason?: string; issues?: Issue[];
  changes?: { added: number; changed: number; removed: number; restored: number };
};

function record(db: Db, runId: number | bigint, snapshot: Snapshot, result: Result) {
  db.prepare('INSERT INTO run_sources VALUES (?, ?, ?, ?, ?, ?)').run(
    runId, snapshot.source, result.outcome, result.importId ?? null, result.reason ?? null, JSON.stringify(result.issues ?? []));
}

function updateSourceState(db: Db, batch: Batch, snapshot: Snapshot, status: string, valid: boolean, complete: boolean) {
  db.prepare(`INSERT INTO source_state (site, source, last_attempt_at, last_attempt_batch, status, login_required)
    VALUES (@site, @source, @at, @batch, @status, @login)
    ON CONFLICT (site, source) DO UPDATE SET last_attempt_at = excluded.last_attempt_at,
      last_attempt_batch = excluded.last_attempt_batch, status = excluded.status,
      login_required = CASE WHEN @valid OR @login THEN @login ELSE source_state.login_required END
    WHERE (excluded.last_attempt_at, excluded.last_attempt_batch) >= (source_state.last_attempt_at, source_state.last_attempt_batch)`)
    .run({ site: batch.site, source: snapshot.source, at: snapshot.observed_at, batch: batch.id, status,
      valid: Number(valid), login: Number(snapshot.reason === 'login_required') });
  if (valid) db.prepare(`UPDATE source_state SET last_success_at = ? WHERE site = ? AND source = ?
    AND (last_success_at IS NULL OR last_success_at < ?)`)
    .run(snapshot.observed_at, batch.site, snapshot.source, snapshot.observed_at);
  if (complete) db.prepare('UPDATE source_state SET complete_at = ?, complete_batch = ? WHERE site = ? AND source = ?')
    .run(snapshot.observed_at, batch.id, batch.site, snapshot.source);
}

function processSource(db: Db, root: string, batch: Batch, snapshot: Snapshot, version: Version,
  runId: number | bigint, mode: 'ingest' | 'preview' | 'replay'): Result {
  if (snapshot.status !== 'ready') {
    const result: Result = { outcome: 'skipped', reason: snapshot.reason ?? 'file_not_ready' };
    db.transaction(() => {
      if (snapshot.status === 'failed' && mode !== 'preview') updateSourceState(db, batch, snapshot, 'failed', false, false);
      record(db, runId, snapshot, result);
    }).immediate();
    return result;
  }

  let output;
  try {
    const raw = readSnapshot(root, batch, snapshot);
    output = transform(batch.site, snapshot.source, raw, version);
  } catch (error) {
    const message = (error as Error).message;
    const reason = ['invalid_snapshot_path', 'snapshot_digest_mismatch', 'input_schema_mismatch', 'output_schema_mismatch'].includes(message)
      ? message : 'snapshot_unreadable';
    const result: Result = { outcome: 'failed', reason };
    db.transaction(() => {
      if (mode !== 'preview' && reason === 'input_schema_mismatch') updateSourceState(db, batch, snapshot, 'failed', false, false);
      record(db, runId, snapshot, result);
    }).immediate();
    return result;
  }
  const valid = !!(output.models.length || output.quotes.length || (snapshot.coverage === 'complete' && !output.issues.length));
  if (!valid) {
    const result: Result = { outcome: 'failed', reason: 'no_valid_data', issues: output.issues };
    db.transaction(() => {
      if (mode !== 'preview') updateSourceState(db, batch, snapshot, 'failed', false, false);
      record(db, runId, snapshot, result);
    }).immediate();
    return result;
  }

  try {
    return db.transaction((): Result => {
      const identity = [batch.id, snapshot.source, snapshot.digest, version.input, version.transform, version.output];
      const existing = db.prepare(`SELECT id FROM imports WHERE batch_id = ? AND source = ? AND digest = ?
        AND input_version = ? AND transform_version = ? AND output_version = ?`).get(...identity) as { id: number } | undefined;
      if (existing) {
        const result: Result = { outcome: 'duplicate', importId: existing.id, issues: output.issues };
        record(db, runId, snapshot, result);
        return result;
      }
      if (mode === 'preview') db.exec('SAVEPOINT preview');
      const prior = db.prepare('SELECT 1 FROM imports WHERE batch_id = ? AND source = ?').get(batch.id, snapshot.source);
      const importId = db.prepare(`INSERT INTO imports (run_id, batch_id, source, digest, input_version, transform_version, output_version)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(runId, ...identity).lastInsertRowid;
      const { count, complete } = applyObservation(db, batch, snapshot, output, importId, prior || mode !== 'ingest' ? 'correction' : 'observation');
      if (mode === 'preview') db.exec('ROLLBACK TO preview; RELEASE preview');
      else updateSourceState(db, batch, snapshot, snapshot.coverage === 'partial' || output.issues.length ? 'partial' : 'complete', true, complete);
      const result: Result = { outcome: mode === 'preview' ? 'preview' : 'committed',
        importId: mode === 'preview' ? undefined : importId, reason: snapshot.reason ?? undefined, issues: output.issues, changes: count };
      record(db, runId, snapshot, result);
      return result;
    }).immediate();
  } catch {
    const result: Result = { outcome: 'failed', reason: 'transaction_failed', issues: output.issues };
    record(db, runId, snapshot, result);
    return result;
  }
}

export function ingest(db: Db, root: string, batchId: string, mode: 'ingest' | 'preview' | 'replay' = 'ingest',
  selected?: VersionSelection) {
  const batch = db.prepare('SELECT * FROM batches WHERE id = ?').get(batchId) as Batch | undefined;
  if (!batch) throw new Error('unknown_batch');
  const version = resolveVersion(batch.site, selected);
  const runId = db.prepare(`INSERT INTO ingest_runs (batch_id, input_version, transform_version, output_version, registry_version, mode, started_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(batchId, version.input, version.transform, version.output, version.registry, mode, timestamp()).lastInsertRowid;
  const snapshots = db.prepare('SELECT * FROM batch_sources WHERE batch_id = ? ORDER BY source').all(batchId) as Snapshot[];
  const results = snapshots.map((snapshot) => ({ source: snapshot.source, ...processSource(db, root, batch, snapshot, version, runId, mode) }));
  db.transaction(() => {
    if (mode !== 'preview' && batch.finished_at && !results.some((result) =>
      ['transaction_failed', 'snapshot_unreadable', 'snapshot_digest_mismatch', 'invalid_snapshot_path', 'output_schema_mismatch'].includes(result.reason ?? ''))) {
      const active = results.some((result) => result.outcome === 'committed' || result.outcome === 'duplicate');
      if (active || batch.full_run) {
        db.prepare(`INSERT INTO site_state VALUES (?, ?, ?, ?) ON CONFLICT (site) DO UPDATE SET
          active = excluded.active, observed_at = excluded.observed_at, batch_id = excluded.batch_id
          WHERE (excluded.observed_at, excluded.batch_id) >= (site_state.observed_at, site_state.batch_id)`)
          .run(batch.site, batch.started_at, batch.id, Number(active));
      }
    }
    db.prepare('UPDATE ingest_runs SET finished_at = ? WHERE id = ?').run(timestamp(), runId);
  }).immediate();
  return { runId, version, results };
}

export function discountAvailability(db: Db, site: Site, at = timestamp()) {
  const row = db.prepare("SELECT login_required, last_success_at FROM source_state WHERE site = ? AND source = 'discount'")
    .get(site) as { login_required: number; last_success_at: string | null } | undefined;
  if (row?.login_required) return 'login-required';
  if (!row?.last_success_at) return 'unknown';
  return Date.parse(at) - Date.parse(row.last_success_at) > hours48 ? 'expired' : 'available';
}
