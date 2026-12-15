import { createHash, randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, linkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './db.js';

export const sites = {
  huanchangai: { console: 'https://admin-aigc.huanchangai.com', api: 'https://admin-aigc.fzyinghe.com' },
  yseeai: { console: 'https://admin-aigc.yseeai.com', api: 'https://admin-aigc.yseeai.com' },
} as const;
export type Site = keyof typeof sites;
export const sources = ['catalog', 'discount'] as const;
export type Source = typeof sources[number];
export type Coverage = 'complete' | 'partial';
export type Batch = { id: string; site: Site; started_at: string; finished_at: string | null; full_run: number };
export type Snapshot = {
  batch_id: string; source: Source; status: 'pending' | 'ready' | 'failed';
  observed_at: string | null; path: string | null; digest: string | null; coverage: Coverage | null; reason: string | null;
};

export function timestamp(date = new Date()) {
  return date.toISOString();
}

function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

function syncDirectory(path: string) {
  const fd = openSync(path, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

function snapshotPath(batch: Batch, source: Source) {
  return `${batch.site}/${batch.id}/${source}.json`;
}

export function startBatch(db: Db, site: Site, selected: readonly Source[], at = timestamp()): Batch {
  if (!selected.length || new Set(selected).size !== selected.length) throw new Error('invalid_sources');
  const batch = { id: randomUUID(), site, started_at: at, finished_at: null, full_run: Number(selected.length === sources.length) };
  db.transaction(() => {
    db.prepare('INSERT INTO batches VALUES (@id, @site, @started_at, @finished_at, @full_run)').run(batch);
    const insert = db.prepare("INSERT INTO batch_sources (batch_id, source, status) VALUES (?, ?, 'pending')");
    for (const source of selected) insert.run(batch.id, source);
  }).immediate();
  return batch;
}

export function saveSnapshot(db: Db, root: string, batch: Batch, source: Source, bytes: Buffer,
  at: string, coverage: Coverage, reason: string | null = null) {
  const path = snapshotPath(batch, source);
  db.transaction(() => {
    const entry = db.prepare('SELECT status FROM batch_sources WHERE batch_id = ? AND source = ?').get(batch.id, source) as Snapshot | undefined;
    if (entry?.status !== 'pending') throw new Error('source_not_pending');
    const directory = join(root, batch.site, batch.id);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temporary = join(directory, `.${randomUUID()}.tmp`);
    const fd = openSync(temporary, 'wx', 0o600);
    try {
      try {
        writeFileSync(fd, bytes);
        fsyncSync(fd);
      } finally { closeSync(fd); }
      // A crash before the database commit can leave an orphan. An identical retry may adopt it.
      try { linkSync(temporary, join(root, path)); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !readFileSync(join(root, path)).equals(bytes)) throw error;
      }
    } finally { unlinkSync(temporary); }
    for (const folder of [directory, join(root, batch.site), root]) syncDirectory(folder);
    db.prepare(`UPDATE batch_sources SET status = 'ready', observed_at = ?, path = ?, digest = ?, coverage = ?, reason = ?
      WHERE batch_id = ? AND source = ?`).run(at, path, digest(bytes), coverage, reason, batch.id, source);
  }).immediate();
}

export function failSource(db: Db, batch: Batch, source: Source, at: string, reason: string) {
  db.prepare(`UPDATE batch_sources SET status = 'failed', observed_at = ?, reason = ?
    WHERE batch_id = ? AND source = ? AND status = 'pending'`).run(at, reason, batch.id, source);
}

export function finishBatch(db: Db, batch: Batch, at = timestamp()) {
  db.prepare(`UPDATE batches SET finished_at = ? WHERE id = ? AND finished_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM batch_sources WHERE batch_id = ? AND status = 'pending')`).run(at, batch.id, batch.id);
}

export function readSnapshot(root: string, batch: Batch, snapshot: Snapshot): unknown {
  if (snapshot.path !== snapshotPath(batch, snapshot.source)) throw new Error('invalid_snapshot_path');
  const bytes = readFileSync(join(root, snapshot.path));
  if (digest(bytes) !== snapshot.digest) throw new Error('snapshot_digest_mismatch');
  return JSON.parse(bytes.toString('utf8'));
}
