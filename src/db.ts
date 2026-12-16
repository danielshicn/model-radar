import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type Db = Database.Database;
const directory = new URL('../migrations/', import.meta.url);
const migrationNames = () => readdirSync(directory).filter((file) => /^\d+_.*\.sql$/.test(file)).sort();

export function openDatabase(path: string, mode: 'write' | 'read' | 'migrate' = 'write'): Db {
  if (mode === 'migrate') return migrateDatabase(path);
  const db = new Database(path, { fileMustExist: true, readonly: mode === 'read', timeout: 5000 });
  try {
    db.pragma('foreign_keys = ON');
    if (mode === 'write') {
      const applied = db.prepare('SELECT name FROM migrations').pluck().all();
      if (migrationNames().some((name) => !applied.includes(name))) throw new Error('migration_required');
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function migrateDatabase(path: string): Db {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new Database(path);
  try {
    db.pragma('busy_timeout = 5000');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.transaction(() => {
      db.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY) STRICT');
      for (const name of migrationNames()) {
        if (db.prepare('SELECT 1 FROM migrations WHERE name = ?').get(name)) continue;
        db.exec(readFileSync(new URL(name, directory), 'utf8'));
        db.prepare('INSERT INTO migrations VALUES (?)').run(name);
      }
    }).immediate();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
