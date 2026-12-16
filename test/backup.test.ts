import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createBackup, restoreBackup, verifyBackup } from '../src/backup.js';
import { openDatabase } from '../src/db.js';
import { ingest } from '../src/ingest.js';
import { modelDetail, quoteEvidence } from '../src/read-store.js';
import { finishBatch, saveSnapshot, startBatch } from '../src/snapshots.js';

it('restores history, evidence and replay idempotency into an independent directory', async () => {
  const root = mkdtempSync(join(tmpdir(), 'model-radar-restore-'));
  const active = join(root, 'active');
  const backup = join(root, 'backup');
  const restored = join(root, 'restored');
  const db = openDatabase(join(active, 'radar.sqlite'), 'migrate');
  const batch = startBatch(db, 'huanchangai', ['catalog']);
  const raw = join(active, 'raw');
  const fixture = readFileSync(new URL('./fixtures/catalog.json', import.meta.url));
  try {
    saveSnapshot(db, raw, batch, 'catalog', fixture, batch.started_at, 'complete');
    finishBatch(db, batch);
    expect(ingest(db, raw, batch.id).results[0].outcome).toBe('committed');
    const before = modelDetail(db, 'huanchangai', 'gpt-image-2');
    const summary = { snapshots: 1, history: 4, events: 6 };
    expect(await createBackup(active, backup)).toEqual(summary);
    expect(await verifyBackup(backup)).toEqual(summary);
    expect(await restoreBackup(backup, restored)).toEqual(summary);
    const recovered = openDatabase(join(restored, 'radar.sqlite'));
    try {
      expect(modelDetail(recovered, 'huanchangai', 'gpt-image-2')).toEqual(before);
      const pointer = '/data/0/billingRule/inputPricePerMillion';
      expect(quoteEvidence(recovered, join(restored, 'raw'), batch.id, 'catalog', pointer)?.value).toBe('5.00');
      expect(quoteEvidence(recovered, join(restored, 'raw'), batch.id, 'catalog', '/data/0')).toBeNull();
      expect(ingest(recovered, join(restored, 'raw'), batch.id, 'replay').results[0].outcome).toBe('duplicate');
    } finally { recovered.close(); }
    await expect(restoreBackup(backup, restored)).rejects.toThrow('destination_exists');
    writeFileSync(join(backup, 'raw', batch.site, batch.id, 'catalog.json'), 'tampered');
    await expect(verifyBackup(backup)).rejects.toThrow('backup_digest_mismatch');
  } finally { db.close(); rmSync(root, { recursive: true, force: true }); }
});
