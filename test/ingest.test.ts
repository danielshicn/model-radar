import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type Db } from '../src/db.js';
import { discountAvailability, ingest } from '../src/ingest.js';
import { failSource, finishBatch, saveSnapshot, startBatch, type Batch, type Site, type Source } from '../src/snapshots.js';

const fixture = (name: Source) => new URL(`./fixtures/${name}.json`, import.meta.url);
const bytes = (value: unknown) => Buffer.from(JSON.stringify(value));
const cat = () => JSON.parse(readFileSync(fixture('catalog'), 'utf8'));
const empty = bytes({ code: 200, data: [] });
const t = (day: number, hour = 0) => new Date(Date.UTC(2026, 11, day, hour)).toISOString();
const site = 'huanchangai';
let db: Db;
let home: string;
let raw: string;
let database: string;

function batch(selected: Source[], at: string, domain: Site = site) { return startBatch(db, domain, selected, at); }
function save(entry: Batch, source: Source, payload = readFileSync(fixture(source)), coverage: 'complete' | 'partial' = 'complete') {
  saveSnapshot(db, raw, entry, source, payload, entry.started_at, coverage);
}
function done(entry: Batch) { finishBatch(db, entry, entry.started_at); return ingest(db, raw, entry.id); }
function count(table: string) { return db.prepare(`SELECT count(*) FROM ${table}`).pluck().get(); }
function inputQuote() {
  return db.prepare(`SELECT observed_at, data, active FROM quotes WHERE site = ? AND model_code = 'gpt-image-2' AND quote_key = 'base/input'`)
    .get(site) as { observed_at: string; data: string; active: number };
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'model-radar-'));
  raw = join(home, 'raw');
  database = join(home, 'radar.sqlite');
  db = openDatabase(database, 'migrate');
});
afterEach(() => { db.close(); rmSync(home, { recursive: true, force: true }); });

describe('snapshot and ingest', () => {
  it('commits independent byte-exact sources with evidence and makes subsequent runs idempotent', () => {
    const entry = batch(['catalog', 'discount'], t(1));
    save(entry, 'catalog');
    save(entry, 'discount');
    expect(done(entry).results.map((item) => item.outcome)).toEqual(['committed', 'committed']);
    expect(count('models')).toBe(2);
    expect(count('quotes')).toBe(6);
    expect(count('quote_history')).toBe(6);
    expect(count('events')).toBe(8);
    expect(JSON.parse(inputQuote().data)).toMatchObject({ amount: '5', pricingCurrency: 'USD', settlementCurrency: 'CNY' });
    const discount = db.prepare("SELECT data FROM quotes WHERE quote_key = 'agent/multiplier' ORDER BY model_code").pluck().all();
    expect(discount.map((data) => JSON.parse(data as string))).toMatchObject([
      { priceStatus: 'not-applicable', amount: null }, { priceStatus: 'known', amount: '0.8' },
    ]);
    const models = db.prepare('SELECT data FROM models ORDER BY model_code').pluck().all();
    expect(models.map((data) => JSON.parse(data as string))).toMatchObject([
      { identification: 'unrecognized', standardId: null }, { identification: 'recognized', standardId: 'openai/gpt-image-2' },
    ]);
    expect(readFileSync(join(raw, site, entry.id, 'catalog.json'))).toEqual(readFileSync(fixture('catalog')));
    db.close();
    db = openDatabase(database);
    expect(ingest(db, raw, entry.id).results.map((item) => item.outcome)).toEqual(['duplicate', 'duplicate']);
    expect(count('ingest_runs')).toBe(2);
    expect(count('imports')).toBe(2);
    expect(count('events')).toBe(8);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });

  it('rolls back a midway event-write failure and commits on retry', () => {
    const entry = batch(['catalog'], t(1));
    save(entry, 'catalog');
    db.exec(`CREATE TRIGGER fail_history_event BEFORE INSERT ON events WHEN NEW.entity = 'quote'
      BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END`);
    expect(done(entry).results[0]).toMatchObject({ outcome: 'failed', reason: 'transaction_failed' });
    for (const table of ['imports', 'models', 'quotes', 'quote_history', 'events']) expect(count(table)).toBe(0);
    expect(count('ingest_runs')).toBe(1);
    db.exec('DROP TRIGGER fail_history_event');
    expect(ingest(db, raw, entry.id).results[0].outcome).toBe('committed');
    expect(count('imports')).toBe(1);
    expect(count('ingest_runs')).toBe(2);
  });

  it('imports ready sources while the other source is pending, then commits it independently', () => {
    const entry = batch(['catalog', 'discount'], t(1));
    save(entry, 'catalog');
    expect(ingest(db, raw, entry.id).results).toMatchObject([
      { outcome: 'committed' }, { outcome: 'skipped', reason: 'file_not_ready' },
    ]);
    save(entry, 'discount');
    expect(done(entry).results.map((item) => item.outcome)).toEqual(['duplicate', 'committed']);
    expect(count('imports')).toBe(2);
  });

  it('preserves prior prices when individual rows or rules fail and commits valid neighbors', () => {
    const first = batch(['catalog'], t(1));
    save(first, 'catalog');
    done(first);
    const second = batch(['catalog', 'discount'], t(2));
    const changed = cat();
    changed.data[0].billingRule.inputPricePerMillion = 'invalid';
    changed.data[0].billingRule.outputPricePerMillion = '3';
    changed.data[0].billingRule.surcharges = [];
    save(second, 'catalog', bytes(changed));
    save(second, 'discount', bytes({ code: 400, data: [] }));
    expect(done(second).results).toMatchObject([
      { outcome: 'committed', issues: [{ reason: 'invalid_decimal' }] },
      { outcome: 'failed', reason: 'input_schema_mismatch' },
    ]);
    expect(inputQuote().observed_at).toBe(t(1));
    expect(count('quote_history')).toBe(5);
    expect(db.prepare("SELECT active FROM quotes WHERE quote_key LIKE '%surcharge%'").pluck().get()).toBe(1);
  });

  it('previews and audits older input without replacing newer prices or introducing stale models', () => {
    const older = batch(['catalog'], t(1));
    const original = cat();
    original.data.push({ innerCode: 'gone', name: 'Gone' });
    save(older, 'catalog', bytes(original));
    finishBatch(db, older);
    const newer = batch(['catalog'], t(2));
    const changed = cat();
    changed.data[0].billingRule.inputPricePerMillion = '6';
    save(newer, 'catalog', bytes(changed));
    done(newer);
    const options = { input: 'huanchangai-1', transform: 'huanchangai-1', output: 'unified-1' };
    expect(ingest(db, raw, older.id, 'preview', options).results[0]).toMatchObject({ outcome: 'preview', changes: { added: 0, changed: 0 } });
    expect(count('imports')).toBe(1);
    expect(ingest(db, raw, older.id, 'replay', options).results[0].outcome).toBe('committed');
    expect(count('imports')).toBe(2);
    expect(count('models')).toBe(2);
    expect(inputQuote()).toMatchObject({ observed_at: t(2), active: 1 });
    expect(JSON.parse(inputQuote().data).amount).toBe('6');
    expect(() => ingest(db, raw, older.id, 'replay', { ...options, output: 'unknown' })).toThrow('unsupported_version_combination');
  });

  it('leaves no writes from previews and rejects tampered raw files', () => {
    const entry = batch(['catalog'], t(1));
    save(entry, 'catalog');
    expect(ingest(db, raw, entry.id, 'preview').results[0]).toMatchObject({ outcome: 'preview', changes: { added: 6 } });
    expect(count('imports')).toBe(0);
    expect(count('models')).toBe(0);
    expect(count('events')).toBe(0);
    writeFileSync(join(raw, site, entry.id, 'catalog.json'), empty);
    expect(done(entry).results[0]).toMatchObject({ outcome: 'failed', reason: 'snapshot_digest_mismatch' });
    expect(count('imports')).toBe(0);
  });

  it('uses one transaction winner across two processes on the same SQLite file', async () => {
    const entry = batch(['catalog'], t(1));
    save(entry, 'catalog');
    finishBatch(db, entry);
    const run = () => promisify(execFile)(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'ingest', entry.id], {
      env: { ...process.env, RADAR_DATA_DIR: home },
    });
    const executions = await Promise.all([run(), run()]);
    expect(executions.map(({ stdout }) => JSON.parse(stdout).results[0].outcome).sort()).toEqual(['committed', 'duplicate']);
    expect(count('imports')).toBe(1);
    expect(count('ingest_runs')).toBe(2);
    expect(count('quote_history')).toBe(4);
  }, 15_000);

  it('applies the daily version configured for a site and rejects an incompatible output', async () => {
    const entry = batch(['catalog'], t(1));
    save(entry, 'catalog');
    finishBatch(db, entry);
    const run = (output: string) => promisify(execFile)(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'ingest', entry.id], {
      env: { ...process.env, RADAR_DATA_DIR: home, RADAR_HUANCHANGAI_INPUT_SCHEMA: 'huanchangai-1',
        RADAR_HUANCHANGAI_TRANSFORM: 'huanchangai-1', RADAR_OUTPUT_SCHEMA: output },
    });
    await expect(run('unified-2')).rejects.toMatchObject({ stderr: 'unsupported_version_combination\n' });
    expect(count('ingest_runs')).toBe(0);
    expect(JSON.parse((await run('unified-1')).stdout).version.transform).toBe('huanchangai-1');
  });
});

describe('observation state', () => {
  it('preserves legacy tier identities when ranks move and creates history only for a new tier', () => {
    const old = cat();
    const tiers = [{ inputThresholdK: 32, inputPricePerMillion: '1' }, { inputThresholdK: 128, inputPricePerMillion: '2' }];
    old.data[0].billingRule.tiers = tiers;
    const first = batch(['catalog'], t(1));
    save(first, 'catalog', bytes(old));
    finishBatch(db, first);
    ingest(db, raw, first.id, 'ingest', { input: 'huanchangai-1', transform: 'huanchangai-1', output: 'unified-1' });
    old.data[0].billingRule.tiers = [tiers[1], { inputThresholdK: 64, inputPricePerMillion: '1.5' }, tiers[0]];
    const second = batch(['catalog'], t(2));
    save(second, 'catalog', bytes(old));
    expect(done(second).results[0].changes).toEqual({ added: 1, changed: 0, removed: 0, restored: 0 });
    expect(db.prepare("SELECT pointer FROM quotes WHERE quote_key = 'tier/0/input'").pluck().get()).toBe('/data/0/billingRule/tiers/2/inputPricePerMillion');
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });

  it('keeps an observed null amount as an unknown version of the same quote', () => {
    const first = batch(['catalog'], t(1));
    save(first, 'catalog');
    done(first);
    const changed = cat();
    changed.data[0].billingRule.inputPricePerMillion = null;
    const second = batch(['catalog'], t(2));
    save(second, 'catalog', bytes(changed));
    expect(done(second).results[0].changes).toEqual({ added: 0, changed: 1, removed: 0, restored: 0 });
    expect(inputQuote().active).toBe(1);
    expect(JSON.parse(inputQuote().data)).toMatchObject({ amount: null, priceStatus: 'unknown' });
  });

  it('updates the latest confirmation without adding a history version for decimal formatting or row order', () => {
    const first = batch(['catalog'], t(1));
    save(first, 'catalog');
    done(first);
    const second = batch(['catalog'], t(2));
    const reordered = cat();
    reordered.data[0].billingRule.inputPricePerMillion = '5';
    reordered.data.reverse();
    save(second, 'catalog', bytes(reordered));
    expect(done(second).results[0].changes).toEqual({ added: 0, changed: 0, removed: 0, restored: 0 });
    expect(inputQuote().observed_at).toBe(t(2));
    expect(count('quote_history')).toBe(4);
  });

  it('requires complete coverage and more than 48 hours to remove a model, and restores its identity', () => {
    const observed = batch(['catalog'], t(1));
    save(observed, 'catalog'); done(observed);
    const partial = batch(['catalog'], t(2));
    save(partial, 'catalog', empty, 'partial'); done(partial);
    const emptyCatalog = (at: string) => { const entry = batch(['catalog'], at); save(entry, 'catalog', empty); return done(entry); };
    expect(emptyCatalog(t(3)).results[0].changes?.removed).toBe(0);
    expect(emptyCatalog(t(5)).results[0].changes?.removed).toBe(0);
    expect(emptyCatalog(t(5, 1)).results[0].changes?.removed).toBe(6);
    expect(inputQuote().active).toBe(0);
    const restored = batch(['catalog'], t(6));
    save(restored, 'catalog');
    expect(done(restored).results[0].changes?.restored).toBe(6);
    expect(inputQuote().active).toBe(1);
  });

  it('isolates site data and updates login, expiry, site outage and recovery independently', () => {
    const international = batch(['catalog', 'discount'], t(1), 'yseeai');
    save(international, 'catalog'); save(international, 'discount'); done(international);
    const initial = batch(['catalog', 'discount'], t(1));
    save(initial, 'catalog'); save(initial, 'discount'); done(initial);
    expect(count('models')).toBe(4);
    expect(discountAvailability(db, site, t(3))).toBe('available');
    expect(discountAvailability(db, site, t(3, 1))).toBe('expired');
    const failed = batch(['catalog', 'discount'], t(2));
    failSource(db, failed, 'catalog', t(2), 'timeout');
    failSource(db, failed, 'discount', t(2), 'login_required');
    done(failed);
    expect(discountAvailability(db, site, t(2))).toBe('login-required');
    expect(discountAvailability(db, 'yseeai', t(2))).toBe('available');
    const active = () => db.prepare('SELECT active FROM site_state WHERE site = ?').pluck().get(site);
    expect(active()).toBe(0);
    expect(inputQuote().active).toBe(1);
    const catalog = batch(['catalog'], t(3));
    save(catalog, 'catalog'); done(catalog);
    expect(active()).toBe(1);
    expect(discountAvailability(db, site, t(3))).toBe('login-required');
    const discount = batch(['discount'], t(4));
    save(discount, 'discount'); done(discount);
    expect(discountAvailability(db, site, t(4))).toBe('available');
  });
});
