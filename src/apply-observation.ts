import type { Db } from './db.js';
import type { Output, Quote } from './contracts.js';
import type { Batch, Snapshot } from './snapshots.js';
import { tierKey } from './quote-identity.js';

import { hours48 } from './read-store.js';
type Position = { observed_at: string; batch_id: string };
type StoredModel = Position & { model_code: string; data: string; active: number; missing_since: string | null };
type StoredQuote = Position & { model_code: string; quote_key: string; data: string; pointer: string; active: number };

function older(next: Position, current: Position) {
  return next.observed_at < current.observed_at ||
    (next.observed_at === current.observed_at && next.batch_id < current.batch_id);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function applyObservation(db: Db, batch: Batch, snapshot: Snapshot, output: Output,
  importId: number | bigint, origin: 'observation' | 'correction') {
  const site = batch.site;
  const source = snapshot.source;
  const at = snapshot.observed_at!;
  const position = { observed_at: at, batch_id: batch.id };
  const complete = db.prepare(`SELECT complete_at AS observed_at, complete_batch AS batch_id FROM source_state
    WHERE site = ? AND source = ? AND complete_at IS NOT NULL`).get(site, source) as Position | undefined;
  const staleSource = complete !== undefined && older(position, complete);
  const canRemove = !staleSource && snapshot.coverage === 'complete' && !output.unknownCoverage;
  const protectedCodes = new Set(output.protectedCodes);
  const modelCodes = new Set(output.models.map((model) => model.code));
  const count = { added: 0, changed: 0, removed: 0, restored: 0 };
  const insertEvent = db.prepare('INSERT INTO events (import_id, entity, model_code, quote_key, change, origin) VALUES (?, ?, ?, ?, ?, ?)');
  function event(entity: 'model' | 'quote', code: string, key: string | null, change: keyof typeof count) {
    insertEvent.run(importId, entity, code, key, change, origin);
    count[change]++;
  }

  const modelRows = source === 'catalog'
    ? db.prepare('SELECT * FROM models WHERE site = ?').all(site) as StoredModel[] : [];
  const models = new Map(modelRows.map((model) => [model.model_code, model]));
  const inactiveModels = new Set(modelRows.filter((model) => !model.active).map((model) => model.model_code));
  const upsertModel = db.prepare(`INSERT INTO models VALUES (?, ?, ?, ?, ?, ?, NULL, 1)
    ON CONFLICT (site, model_code) DO UPDATE SET data = excluded.data, observed_at = excluded.observed_at,
    batch_id = excluded.batch_id, confirmed_at = excluded.confirmed_at, missing_since = NULL, active = 1`);
  for (const model of output.models) {
    const previous = models.get(model.code);
    if (staleSource || (previous && older(position, previous))) continue;
    const data = canonical(model);
    upsertModel.run(site, model.code, data, at, batch.id, at);
    inactiveModels.delete(model.code);
    if (!previous) event('model', model.code, null, 'added');
    else if (!previous.active) event('model', model.code, null, 'restored');
    else if (previous.data !== data) event('model', model.code, null, 'changed');
  }
  if (canRemove && source === 'catalog') {
    const missing = db.prepare('UPDATE models SET missing_since = ?, active = ?, observed_at = ?, batch_id = ? WHERE site = ? AND model_code = ?');
    for (const model of modelRows) {
      if (modelCodes.has(model.model_code) || protectedCodes.has(model.model_code) || older(position, model)) continue;
      const since = model.missing_since ?? at;
      const active = model.active && Number(Date.parse(at) - Date.parse(since) <= hours48);
      missing.run(since, active, at, batch.id, site, model.model_code);
      if (!active) inactiveModels.add(model.model_code);
      if (model.active && !active) event('model', model.model_code, null, 'removed');
    }
  }

  const quoteRows = db.prepare('SELECT * FROM quotes WHERE site = ? AND source = ?').all(site, source) as StoredQuote[];
  const identity = (code: string, key: string) => JSON.stringify([code, key]);
  const quotes = new Map(quoteRows.map((quote) => [identity(quote.model_code, quote.quote_key), quote]));
  const legacyTiers = new Map<string, string | null>();
  for (const row of quoteRows) {
    if (!/^tier\/\d+\//.test(row.quote_key)) continue;
    const quote = JSON.parse(row.data) as Quote;
    const key = identity(row.model_code, tierKey(quote.conditions, quote.metric));
    legacyTiers.set(key, legacyTiers.has(key) ? null : row.quote_key);
  }
  // Keep existing quote IDs and their history when a legacy tier can be matched unambiguously.
  const incoming = output.quotes.map((quote) => {
    const id = identity(quote.code, quote.key);
    const legacy = quote.key.startsWith('tier/v2/') && !quotes.has(id) ? legacyTiers.get(id) : null;
    return legacy ? { ...quote, key: legacy } : quote;
  });
  const seenQuotes = new Set(incoming.map((quote) => identity(quote.code, quote.key)));
  const upsertQuote = db.prepare(`INSERT INTO quotes (site, source, model_code, quote_key, pointer, data, observed_at, batch_id, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT (site, source, model_code, quote_key) DO UPDATE SET
    data = excluded.data, pointer = excluded.pointer, observed_at = excluded.observed_at, batch_id = excluded.batch_id, active = 1`);
  const insertHistory = db.prepare(`INSERT INTO quote_history (import_id, site, source, model_code, quote_key, observed_at, pointer, data, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  function history(code: string, key: string, pointer: string, data: string, change: keyof typeof count) {
    insertHistory.run(importId, site, source, code, key, at, pointer, data, Number(change !== 'removed'));
    event('quote', code, key, change);
  }
  for (const { pointer, ...quote } of incoming) {
    const previous = quotes.get(identity(quote.code, quote.key));
    if (staleSource || (previous && older(position, previous))) continue;
    const data = canonical(quote);
    upsertQuote.run(site, source, quote.code, quote.key, pointer, data, at, batch.id);
    if (!previous) history(quote.code, quote.key, pointer, data, 'added');
    else if (!previous.active) history(quote.code, quote.key, pointer, data, 'restored');
    else if (previous.data !== data) history(quote.code, quote.key, pointer, data, 'changed');
  }
  if (canRemove) {
    const remove = db.prepare(`UPDATE quotes SET active = 0, observed_at = ?, batch_id = ?, pointer = ''
      WHERE site = ? AND source = ? AND model_code = ? AND quote_key = ?`);
    for (const quote of quoteRows) {
      if (seenQuotes.has(identity(quote.model_code, quote.quote_key)) || protectedCodes.has(quote.model_code) || older(position, quote)) continue;
      if (source === 'catalog' && !modelCodes.has(quote.model_code) && !inactiveModels.has(quote.model_code)) continue;
      remove.run(at, batch.id, site, source, quote.model_code, quote.quote_key);
      if (quote.active) history(quote.model_code, quote.quote_key, '', quote.data, 'removed');
    }
  }
  return { count, complete: canRemove };
}
