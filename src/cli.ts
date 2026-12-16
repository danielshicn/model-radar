import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createBackup, restoreBackup, verifyBackup } from './backup.js';
import { collect } from './collect.js';
import { dailyVersion } from './contracts.js';
import { openDatabase } from './db.js';
import { discountAvailability, ingest } from './ingest.js';
import { sites, sources, type Site } from './snapshots.js';

async function main() {
  const { positionals: [command, target, ...extra], values } = parseArgs({ allowPositionals: true, options: {
    to: { type: 'string' }, source: { type: 'string' }, apply: { type: 'boolean' }, input: { type: 'string' }, transform: { type: 'string' }, output: { type: 'string' },
  } });
  const versionFlags = [values.input, values.transform, values.output];
  if (extra.length || (command === 'migrate' ? !!target : !target) || !['collect', 'ingest', 'replay', 'status', 'inspect', 'backup', 'verify-backup', 'restore', 'migrate'].includes(command) ||
    (command !== 'replay' && (values.apply || versionFlags.some(Boolean))) || (command !== 'collect' && values.source)) {
    throw new Error('invalid_command');
  }
  if ((command === 'restore') !== !!values.to) throw new Error('invalid_destination');
  if ((command === 'collect' || command === 'status') && !Object.hasOwn(sites, target)) throw new Error('unknown_site');
  const selected = values.source === undefined ? sources : sources.filter((entry) => entry === values.source);
  if (!selected.length) throw new Error('unknown_source');
  if (command === 'replay' && !versionFlags.every(Boolean)) throw new Error('replay_requires_all_versions');
  const home = resolve(process.env.RADAR_DATA_DIR ?? '.model-radar');
  if (command === 'backup' || command === 'verify-backup' || command === 'restore') {
    const result = command === 'backup' ? await createBackup(home, target) : command === 'restore'
      ? await restoreBackup(target, values.to!) : await verifyBackup(target);
    console.log(JSON.stringify(result));
    return;
  }
  const root = join(home, 'raw');
  const db = openDatabase(join(home, 'radar.sqlite'), command === 'migrate' ? 'migrate' :
    command === 'status' || command === 'inspect' ? 'read' : 'write');
  try {
    if (command === 'migrate') {
      console.log(JSON.stringify({ migrations: db.prepare('SELECT name FROM migrations ORDER BY name').pluck().all() }));
      return;
    }
    if (command === 'status') {
      const states = db.prepare('SELECT * FROM source_state WHERE site = ? ORDER BY source').all(target);
      console.log(JSON.stringify({ site: db.prepare('SELECT * FROM site_state WHERE site = ?').get(target) ?? null,
        sources: states, discount: discountAvailability(db, target as Site),
        recentBatches: db.prepare('SELECT id, started_at, finished_at FROM batches WHERE site = ? ORDER BY started_at DESC LIMIT 10').all(target) }, null, 2));
      return;
    }
    if (command === 'inspect') {
      const batch = db.prepare('SELECT * FROM batches WHERE id = ?').get(target);
      if (!batch) throw new Error('unknown_batch');
      const snapshots = db.prepare('SELECT * FROM batch_sources WHERE batch_id = ? ORDER BY source').all(target);
      const runs = db.prepare('SELECT * FROM ingest_runs WHERE batch_id = ? ORDER BY id').all(target) as { id: number }[];
      const outcomes = db.prepare('SELECT source, outcome, import_id, reason, issues FROM run_sources WHERE run_id = ? ORDER BY source');
      console.log(JSON.stringify({ batch, snapshots, runs: runs.map((run) => ({ ...run, sources: outcomes.all(run.id) })) }, null, 2));
      return;
    }
    const mode = command === 'replay' ? values.apply ? 'replay' : 'preview' : 'ingest';
    const site = command === 'collect' ? target as Site : db.prepare('SELECT site FROM batches WHERE id = ?').pluck().get(target) as Site | undefined;
    if (!site) throw new Error('unknown_batch');
    const version = command === 'replay' ? { input: values.input!, transform: values.transform!, output: values.output! } : dailyVersion(site, process.env);
    const batchId = command === 'collect' ? await collect(db, root, site, selected, process.env.RADAR_PROFILE_DIR) : target;
    const result = ingest(db, root, batchId, mode, version);
    console.log(JSON.stringify({ batchId, ...result }, null, 2));
    if (result.results.some(({ outcome, issues, reason }) => outcome === 'failed' || !!issues?.length || reason)) process.exitCode = 2;
  } finally { db.close(); }
}

process.umask(0o077);
try { await main(); }
catch (error) {
  const message = (error as Error).message;
  // Paths, SQL errors, Playwright traces and response data can contain private details.
  console.error(/^[a-z_]+$/.test(message) ? message : 'command_failed');
  process.exitCode = 1;
}
