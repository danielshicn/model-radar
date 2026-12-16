import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { captureDiscount, collect, coverage } from '../src/collect.js';
import { openDatabase } from '../src/db.js';
import { ingest } from '../src/ingest.js';

const host = 'https://synthetic.test';
const endpoints = { console: host, api: host };
const routePath = '/admin-api/router/agent/models';
const fixture = readFileSync(new URL('./fixtures/discount.json', import.meta.url));
let browser: Browser;
beforeAll(async () => { browser = await chromium.launch(); });
afterAll(async () => { await browser?.close(); });

async function withPage(body: (page: Page) => Promise<void>) {
  const page = await browser.newPage();
  try { await body(page); } finally { await page.close(); }
}

it('captures exact JSON bytes from the expected network response on the console page', async () => {
  await withPage(async (page) => {
    await page.route(`${host}/index`, (route) => route.fulfill({ contentType: 'text/html', body: `<script>fetch('${routePath}')</script>` }));
    await page.route(`${host}${routePath}`, (route) => route.fulfill({ contentType: 'application/json', body: fixture }));
    const result = await captureDiscount(page, endpoints, 3000);
    expect(result.bytes).toEqual(fixture);
    expect(coverage(result.body)).toBe('complete');
  });
});

it('reports a login redirect or authorized endpoint rejection without a snapshot', async () => {
  const server = createServer((request, response) => {
    if (request.url === '/index') response.writeHead(302, { location: '/login' });
    response.end('synthetic login');
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await withPage(async (page) => {
      await expect(captureDiscount(page, { console: url, api: url }, 3000)).rejects.toThrow('login_required');
    });
  } finally { server.close(); }
  await withPage(async (page) => {
    await page.route(`${host}/index`, (route) => route.fulfill({ contentType: 'text/html', body: `<script>fetch('${routePath}')</script>` }));
    await page.route(`${host}${routePath}`, (route) => route.fulfill({ status: 200, json: { code: 401 } }));
    await expect(captureDiscount(page, endpoints, 3000)).rejects.toThrow('login_required');
  });
});

it('suppresses absence decisions when the response indicates pagination', () => {
  expect(coverage({ code: 200, data: [], total: 20 })).toBe('partial');
  expect(coverage({ code: 200, data: [], hasMore: true })).toBe('partial');
});

it('collects both sources end to end with a session reused across browser processes', async () => {
  const marketplace = readFileSync(new URL('./fixtures/catalog.json', import.meta.url));
  const server = createServer((request, response) => {
    if (request.url === '/synthetic-login') {
      if (request.method === 'POST') response.setHeader('Set-Cookie', 'synthetic=accepted; Max-Age=3600; Path=/');
      response.setHeader('Content-Type', 'text/html');
      response.end('<form method="post"><button>Sign in</button></form>');
    } else if (request.url === '/index' && request.headers.cookie === 'synthetic=accepted') {
      response.setHeader('Content-Type', 'text/html');
      response.end(`<script>fetch('${routePath}')</script>`);
    } else if (request.url === routePath && request.headers.cookie === 'synthetic=accepted') {
      response.setHeader('Content-Type', 'application/json');
      response.end(fixture);
    } else if (request.url === '/admin-api/router/aiModel/marketplace') {
      response.setHeader('Content-Type', 'application/json');
      response.end(marketplace);
    } else { response.writeHead(403).end(); }
  }).listen(0, '127.0.0.1');
  const home = mkdtempSync(join(tmpdir(), 'model-radar-collect-'));
  const profiles = join(home, 'profiles');
  const root = join(home, 'raw');
  const db = openDatabase(join(home, 'radar.sqlite'), 'migrate');
  try {
    await once(server, 'listening');
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const context = await chromium.launchPersistentContext(join(profiles, 'yseeai'));
    try {
      const page = await context.newPage();
      await page.goto(`${url}/synthetic-login`);
      await Promise.all([page.waitForResponse((response) => response.request().method() === 'POST'), page.getByRole('button').click()]);
    } finally { await context.close(); }
    const id = await collect(db, root, 'yseeai', ['catalog', 'discount'], profiles, { console: url, api: url });
    expect(ingest(db, root, id).results.map((source) => source.outcome)).toEqual(['committed', 'committed']);
    expect(readFileSync(join(root, 'yseeai', id, 'catalog.json'))).toEqual(marketplace);
    expect(readFileSync(join(root, 'yseeai', id, 'discount.json'))).toEqual(fixture);
  } finally {
    db.close();
    server.close();
    rmSync(home, { recursive: true, force: true });
  }
}, 15_000);
