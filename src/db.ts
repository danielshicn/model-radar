import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type Db = Database.Database;

export function openDatabase(path: string): Db {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new Database(path);
  try {
    db.pragma('busy_timeout = 5000');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.transaction(() => {
      db.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY) STRICT');
      const directory = new URL('../migrations/', import.meta.url);
      for (const name of readdirSync(directory).filter((file) => /^\d+_.*\.sql$/.test(file)).sort()) {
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
