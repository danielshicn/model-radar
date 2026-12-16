import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Db } from './db.js';
import type { Model, Quote } from './contracts.js';
import { readSnapshot, sites, type Batch, type Site, type Snapshot } from './snapshots.ts';

export const siteNames: Record<Site, string> = { huanchangai: '英合国内', yseeai: '英合国际' };
export const hours48 = 48 * 60 * 60 * 1000;
export type StoredModel = { site: Site; model_code: string; data: string; active: number; confirmed_at: string; missing_since: string | null };
type StoredQuote = { site: Site; source: Snapshot['source']; data: string; active: number; observed_at: string; batch_id: string; pointer: string; digest: string };

export function isSite(value: unknown): value is Site {
  return typeof value === 'string' && Object.hasOwn(sites, value);
}

export function withReadStore<T>(run: (db: Db, root: string) => T): T | null {
  const home = resolve(/*turbopackIgnore: true*/ process.env.RADAR_DATA_DIR ?? '../../.model-radar');
  const path = join(home, 'radar.sqlite');
  if (!existsSync(path)) return null;
  const db = new Database(path, { readonly: true, fileMustExist: true, timeout: 5000 });
  try { return db.transaction(() => run(db, join(home, 'raw')))(); }
  finally { db.close(); }
}

export function discountAvailability(db: Db, site: Site, at = new Date().toISOString()): 'login-required' | 'unknown' | 'expired' | 'available' {
  const row = db.prepare("SELECT login_required, last_success_at FROM source_state WHERE site = ? AND source = 'discount'")
    .get(site) as { login_required: number; last_success_at: string | null } | undefined;
  if (row?.login_required) return 'login-required';
  if (!row?.last_success_at) return 'unknown';
  return Date.parse(at) - Date.parse(row.last_success_at) > hours48 ? 'expired' : 'available';
}

export function modelIndex(db: Db, filter: { q?: string; site?: Site; offset?: number } = {}) {
  const like = (filter.q ?? '').trim().slice(0, 120).toLowerCase();
  const limit = 40;
  const rows = db.prepare(`SELECT * FROM models WHERE (@site IS NULL OR site = @site)
    AND (instr(lower(model_code), @q) OR instr(lower(json_extract(data, '$.name')), @q))
    ORDER BY active DESC, model_code COLLATE NOCASE, site LIMIT @limit OFFSET @offset`)
    .all({ site: filter.site ?? null, q: like, limit: limit + 1, offset: filter.offset ?? 0 }) as StoredModel[];
  const states = Object.keys(sites).filter(isSite).map((site) => ({ site, discount: discountAvailability(db, site),
    siteStatus: (db.prepare('SELECT active, observed_at FROM site_state WHERE site = ?').get(site) as { active: number; observed_at: string } | undefined) ?? null,
    sources: db.prepare('SELECT source, status, last_success_at FROM source_state WHERE site = ? ORDER BY source').all(site) as
      { source: string; status: string; last_success_at: string | null }[] }));
  return { models: rows.slice(0, limit).map((row) => ({ ...row, model: JSON.parse(row.data) as Model, data: undefined })), states, more: rows.length > limit };
}

function decodedQuote(row: StoredQuote) {
  const { data, ...record } = row;
  return { ...record, quote: JSON.parse(data) as Omit<Quote, 'pointer'> };
}

type EntryQuote = Omit<Quote, 'pointer'>;
function comparisonConditions(quote: EntryQuote) {
  const { groupName: _group, exchangeRate: _settlementRate, ...dimensions } = quote.conditions;
  return dimensions;
}

function comparableKey(quote: EntryQuote) {
  if (quote.priceStatus !== 'known' || !quote.pricingCurrency || !quote.settlementCurrency ||
    !['token', 'token-tier', 'video-scenario'].includes(quote.mode)) return null;
  return JSON.stringify([quote.mode, quote.metric, quote.unit, quote.scope, quote.basis, quote.pricingCurrency, comparisonConditions(quote)]);
}

export function modelDetail(db: Db, site: Site, code: string, historyOffset = 0) {
  const row = db.prepare('SELECT * FROM models WHERE site = ? AND model_code = ?').get(site, code) as StoredModel | undefined;
  if (!row) return null;
  const model = JSON.parse(row.data) as Model;
  const quotes = db.prepare(`SELECT q.*, s.digest FROM quotes q JOIN batch_sources s ON s.batch_id = q.batch_id AND s.source = q.source
    WHERE q.site = ? AND q.model_code = ? ORDER BY q.source, q.quote_key`).all(site, code) as StoredQuote[];
  const history = db.prepare(`SELECT h.*, i.batch_id, i.digest, r.transform_version FROM quote_history h JOIN imports i ON i.id = h.import_id
    JOIN ingest_runs r ON r.id = i.run_id WHERE h.site = ? AND h.model_code = ? ORDER BY h.observed_at DESC, h.id DESC LIMIT 101 OFFSET ?`)
    .all(site, code, historyOffset) as StoredQuote[];
  const availability = discountAvailability(db, site);
  const current = quotes.filter((quote) => quote.active && (quote.source !== 'discount' ||
    availability === 'available' && Date.now() - Date.parse(quote.observed_at) <= hours48)).map(decodedQuote);
  const local = new Map<string, EntryQuote | null>();
  for (const { quote } of current) {
    const key = comparableKey(quote);
    if (key !== null) local.set(key, local.has(key) ? null : quote);
  }
  const candidates = row.active && model.standardId ? db.prepare(`SELECT q.*, s.digest FROM models m JOIN quotes q USING (site, model_code)
    JOIN batch_sources s ON s.batch_id = q.batch_id AND s.source = q.source
    JOIN site_state st ON st.site = m.site AND st.active = 1
    WHERE m.site <> ? AND m.active = 1 AND json_extract(m.data, '$.standardId') = ? AND q.source = 'catalog' AND q.active = 1
    ORDER BY q.site, q.model_code, q.quote_key`).all(site, model.standardId) as StoredQuote[] : [];
  const siteActive = db.prepare('SELECT active FROM site_state WHERE site = ?').pluck().get(site) === 1;
  const comparison = siteActive ? candidates.map(decodedQuote).flatMap((entry) => {
    const key = comparableKey(entry.quote);
    const match = key === null ? undefined : local.get(key);
    return match ? [{ local: match, other: entry, conditions: comparisonConditions(match) }] : [];
  }) : [];
  return { site, code, model, active: !!row.active, siteActive, confirmedAt: row.confirmed_at, missingSince: row.missing_since,
    discount: availability, officialPrice: 'unknown', current: row.active ? current : [], comparison,
    history: history.slice(0, 100).map(decodedQuote), historyMore: history.length > 100 };
}

export function auditLog(db: Db, offset = 0) {
  const runs = db.prepare(`SELECT r.*, b.site FROM ingest_runs r JOIN batches b ON b.id = r.batch_id ORDER BY r.id DESC LIMIT 31 OFFSET ?`)
    .all(offset) as { id: number; site: Site; started_at: string; finished_at: string | null; mode: string; batch_id: string;
      input_version: string; transform_version: string; output_version: string; registry_version: string }[];
  const outcomes = db.prepare(`SELECT rs.*, bs.status, bs.coverage, bs.observed_at, st.last_success_at FROM run_sources rs JOIN ingest_runs r ON r.id = rs.run_id
    JOIN batches b ON b.id = r.batch_id JOIN batch_sources bs ON bs.batch_id = r.batch_id AND bs.source = rs.source
    LEFT JOIN source_state st ON st.site = b.site AND st.source = rs.source WHERE rs.run_id = ? ORDER BY rs.source`);
  const events = db.prepare(`SELECT e.*, i.batch_id, i.source, r.started_at, b.site FROM events e JOIN imports i ON i.id = e.import_id
    JOIN ingest_runs r ON r.id = i.run_id JOIN batches b ON b.id = i.batch_id ORDER BY e.id DESC LIMIT 31 OFFSET ?`)
    .all(offset) as { id: number; entity: string; model_code: string; change: string; origin: string; source: string; started_at: string; site: Site; batch_id: string }[];
  return { runs: runs.slice(0, 30).map((run) => ({ ...run, sources: outcomes.all(run.id) as {
    source: string; outcome: string; reason: string | null; issues: string; coverage: string | null; import_id: number | null; last_success_at: string | null }[] })),
    events: events.slice(0, 30), more: runs.length > 30 || events.length > 30 };
}

export function quoteEvidence(db: Db, root: string, batchId: string, source: string, pointer: string) {
  if (source !== 'catalog' && source !== 'discount') return null;
  const recorded = db.prepare(`SELECT 1 FROM quotes WHERE batch_id = ? AND source = ? AND pointer = ?
    UNION ALL SELECT 1 FROM quote_history h JOIN imports i ON i.id = h.import_id WHERE i.batch_id = ? AND h.source = ? AND h.pointer = ? LIMIT 1`)
    .get(batchId, source, pointer, batchId, source, pointer);
  if (!recorded) return null;
  const batch = db.prepare('SELECT * FROM batches WHERE id = ?').get(batchId) as Batch;
  const snapshot = db.prepare('SELECT * FROM batch_sources WHERE batch_id = ? AND source = ?').get(batchId, source) as Snapshot;
  const metadata = { site: batch.site, batchId, source, observedAt: snapshot.observed_at, coverage: snapshot.coverage, digest: snapshot.digest, pointer };
  let value: unknown = readSnapshot(root, batch, snapshot);
  if (!pointer) return { ...metadata, value: null };
  for (const part of pointer.slice(1).split('/')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return { ...metadata, value: null };
    value = (value as Record<string, unknown>)[part];
  }
  return { ...metadata, value };
}
