import { chromium, type Page } from 'playwright';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './db.js';
import { failSource, finishBatch, saveSnapshot, sites, startBatch, timestamp, type Site, type Source } from './snapshots.js';

const catalogPath = '/admin-api/router/aiModel/marketplace';
const discountPath = '/admin-api/router/agent/models';
const timeout = 15_000;
class CollectionFailure extends Error {
  constructor(readonly code: string, readonly retryable = false) { super(code); }
}

async function retry<T>(task: () => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try { return await task(); }
    catch (error) {
      if (!(error instanceof CollectionFailure) || !error.retryable || attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}

function statusFailure(status: number, authorized: boolean) {
  if (authorized && (status === 401 || status === 403)) throw new CollectionFailure('login_required');
  if (status >= 500 && status <= 599) throw new CollectionFailure('upstream_5xx', true);
  if (status < 200 || status >= 300) throw new CollectionFailure('unexpected_http_status');
}

type Endpoints = { console: string; api: string };
type CapturedJson = { bytes: Buffer; body: unknown };

function captured(bytes: Buffer): CapturedJson {
  return { bytes, body: JSON.parse(bytes.toString('utf8')) };
}

async function readCatalog(endpoints: Endpoints) {
  return retry(async () => {
    let response: Response;
    try {
      response = await fetch(new URL(catalogPath, endpoints.api), { signal: AbortSignal.timeout(timeout), redirect: 'error' });
    } catch (error) {
      const timedOut = (error as Error).name === 'TimeoutError';
      throw new CollectionFailure(timedOut ? 'timeout' : 'network_error', timedOut);
    }
    statusFailure(response.status, false);
    try { return captured(Buffer.from(await response.arrayBuffer())); }
    catch (error) {
      const timedOut = (error as Error).name === 'TimeoutError';
      throw new CollectionFailure(timedOut ? 'timeout' : 'invalid_json', timedOut);
    }
  });
}

export async function captureDiscount(page: Page, site: Endpoints, wait = timeout): Promise<CapturedJson> {
  const responseTask = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (url.origin === site.api || url.origin === site.console) && url.pathname === discountPath && response.request().method() === 'GET';
  }, { timeout: wait });
  // The page can navigate to login before the expected response exists.
  void responseTask.catch(() => {});
  const login = () => new URL(page.url()).pathname === '/login';
  try {
    const initial = await page.goto(new URL('/index', site.console).href, { waitUntil: 'domcontentloaded', timeout: wait });
    if (initial) statusFailure(initial.status(), true);
    if (login()) throw new CollectionFailure('login_required');
    const result = await Promise.race([
      responseTask,
      page.waitForURL((url) => url.origin === site.console && url.pathname === '/login', { timeout: wait }).then(() => {
        throw new CollectionFailure('login_required');
      }),
    ]);
    statusFailure(result.status(), true);
    let json: CapturedJson;
    try { json = captured(await result.body()); }
    catch { throw new CollectionFailure('invalid_json'); }
    const { body } = json;
    if (body && typeof body === 'object' && 'code' in body && [401, 403].includes(Number(body.code))) {
      throw new CollectionFailure('login_required');
    }
    return json;
  } catch (error) {
    if (error instanceof CollectionFailure) throw error;
    if (login()) throw new CollectionFailure('login_required');
    if ((error as Error).name === 'TimeoutError') throw new CollectionFailure('timeout', true);
    throw new CollectionFailure('browser_navigation_failed');
  }
}

async function readDiscount(endpoints: Endpoints, profile: string | undefined) {
  if (!profile || !existsSync(profile)) throw new CollectionFailure('profile_missing');
  const context = await chromium.launchPersistentContext(profile, { headless: true });
  try {
    return await retry(async () => {
      const page = await context.newPage();
      try { return await captureDiscount(page, endpoints); }
      finally { await page.close(); }
    });
  } finally { await context.close(); }
}

export function coverage(body: unknown) {
  // The observed catalog contract is unpaginated. Explicit pagination evidence disables absence decisions.
  if (body && typeof body === 'object' && 'data' in body && Array.isArray(body.data)) {
    const record = body as Record<string, unknown>;
    const total = record.total;
    if (record.hasMore === true || record.nextPage != null || record.nextCursor != null ||
      (total != null && Number(total) !== body.data.length)) return 'partial';
  }
  return 'complete';
}

export async function collect(db: Db, root: string, site: Site, selected: readonly Source[],
  profileRoot?: string, endpoints = sites[site] as Endpoints) {
  const batch = startBatch(db, site, selected);
  for (const source of selected) {
    let json: CapturedJson;
    try {
      json = source === 'catalog' ? await readCatalog(endpoints) : await readDiscount(endpoints, profileRoot && join(profileRoot, site));
    } catch (error) {
      failSource(db, batch, source, timestamp(), error instanceof CollectionFailure ? error.code : 'collector_failed');
      continue;
    }
    const completeness = coverage(json.body);
    saveSnapshot(db, root, batch, source, json.bytes, timestamp(), completeness, completeness === 'partial' ? 'pagination_unresolved' : null);
  }
  finishBatch(db, batch);
  return batch.id;
}
