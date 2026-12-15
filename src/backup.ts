import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { readSnapshot, type Batch, type Snapshot } from './snapshots.js';

const databaseName = 'radar.sqlite';
const manifestName = 'backup-manifest.json';

function openBackupDatabase(path: string) {
  return new Database(path, { readonly: true, fileMustExist: true, timeout: 5000 });
}

async function hash(path: string) {
  const digest = createHash('sha256');
  for await (const data of createReadStream(path)) digest.update(data);
  return digest.digest('hex');
}

async function inventory(root: string) {
  const files: Record<string, string> = { [databaseName]: await hash(join(root, databaseName)) };
  async function visit(directory: string) {
    const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) files[relative(root, path)] = await hash(path);
      else throw new Error('unsupported_backup_file');
    }
  }
  await visit(join(root, 'raw'));
  return files;
}

function checkIntegrity(root: string) {
  const db = openBackupDatabase(join(root, databaseName));
  try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok' || (db.pragma('foreign_key_check') as unknown[]).length) {
      throw new Error('backup_database_check_failed');
    }
    const rows = db.prepare(`SELECT s.*, b.site FROM batch_sources s JOIN batches b ON b.id = s.batch_id WHERE s.status = 'ready'`)
      .iterate() as Iterable<Snapshot & { site: Batch['site'] }>;
    let snapshots = 0;
    for (const row of rows) {
      readSnapshot(join(root, 'raw'), { id: row.batch_id, site: row.site } as Batch, row);
      snapshots++;
    }
    return { snapshots, history: db.prepare('SELECT count(*) FROM quote_history').pluck().get(),
      events: db.prepare('SELECT count(*) FROM events').pluck().get() };
  } finally { db.close(); }
}

async function stage(destination: string, run: (folder: string) => Promise<unknown>) {
  const path = resolve(destination);
  if (existsSync(path)) throw new Error('destination_exists');
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = mkdtempSync(join(dirname(path), '.radar-staging-'));
  try {
    const result = await run(temporary);
    if (existsSync(path)) throw new Error('destination_exists');
    renameSync(temporary, path);
    return result;
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}

function copyRaw(source: string, target: string) {
  const raw = join(source, 'raw');
  const destination = join(target, 'raw');
  if (existsSync(raw)) cpSync(raw, destination, { recursive: true, errorOnExist: true, force: false });
  else mkdirSync(destination, { mode: 0o700 });
}

function independentPaths(a: string, b: string) {
  const left = resolve(a);
  const right = resolve(b);
  if (left === right || left.startsWith(`${right}${sep}`) || right.startsWith(`${left}${sep}`)) throw new Error('overlapping_backup_paths');
}

export async function createBackup(home: string, destination: string) {
  independentPaths(home, destination);
  return stage(destination, async (staging) => {
    const db = openBackupDatabase(join(home, databaseName));
    try { await db.backup(join(staging, databaseName)); } finally { db.close(); }
    copyRaw(home, staging);
    const files = await inventory(staging);
    const stats = checkIntegrity(staging);
    writeFileSync(join(staging, manifestName), `${JSON.stringify({ version: 1, files }, null, 2)}\n`, { mode: 0o600 });
    return stats;
  });
}

export async function verifyBackup(path: string) {
  const manifest = JSON.parse(readFileSync(join(path, manifestName), 'utf8')) as { version: number; files: Record<string, string> };
  const files = await inventory(path);
  if (manifest.version !== 1 || !manifest.files || Object.keys(manifest.files).length !== Object.keys(files).length ||
    Object.entries(files).some(([file, digest]) => manifest.files[file] !== digest)) throw new Error('backup_digest_mismatch');
  return checkIntegrity(path);
}

export async function restoreBackup(backup: string, destination: string) {
  independentPaths(backup, destination);
  await verifyBackup(backup);
  return stage(destination, async (staging) => {
    for (const file of [databaseName, manifestName]) cpSync(join(backup, file), join(staging, file));
    copyRaw(backup, staging);
    const stats = await verifyBackup(staging);
    rmSync(join(staging, manifestName));
    return stats;
  });
}
