import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDatabase } from '../src/db.js';
import { ingest } from '../src/ingest.js';
import { failSource, finishBatch, saveSnapshot, startBatch } from '../src/snapshots.js';

const home = process.env.RADAR_DATA_DIR;
if (!home) throw new Error('missing_test_data_directory');
const raw = join(home, 'raw');
const db = openDatabase(join(home, 'radar.sqlite'), 'migrate');
const catalog = readFileSync(new URL('./fixtures/catalog.json', import.meta.url));
const international = JSON.parse(catalog.toString('utf8'));
international.data[0].billingRule.settlementCurrency = 'USD';
international.data[0].billingRule.exchangeRate = '1';
const discount = readFileSync(new URL('./fixtures/discount.json', import.meta.url));
try {
  const at = new Date(Date.now() - 1000).toISOString();
  for (const site of ['huanchangai', 'yseeai'] as const) {
    const batch = startBatch(db, site, ['catalog', 'discount'], at);
    saveSnapshot(db, raw, batch, 'catalog', site === 'yseeai' ? Buffer.from(JSON.stringify(international)) : catalog, at, 'complete');
    saveSnapshot(db, raw, batch, 'discount', discount, at, 'complete');
    finishBatch(db, batch);
    ingest(db, raw, batch.id);
  }
  const failed = startBatch(db, 'yseeai', ['discount']);
  failSource(db, failed, 'discount', failed.started_at, 'login_required');
  finishBatch(db, failed);
  ingest(db, raw, failed.id);
} finally { db.close(); }
