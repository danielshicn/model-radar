import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { isSite } from './read-store.js';
import { sites } from './snapshots.js';

async function signIn() {
  const site = process.argv[2];
  const root = process.env.RADAR_PROFILE_DIR;
  if (!isSite(site) || !root) throw new Error('invalid_login_configuration');
  const profile = join(root, site);
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  const context = await chromium.launchPersistentContext(profile, { headless: false, viewport: null });
  const closed = context.waitForEvent('close', { timeout: 0 });
  const page = context.pages()[0] ?? await context.newPage();
  try {
    await page.goto(new URL('/index', sites[site].console).href, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    console.log('login_browser_ready');
    await closed;
  } finally { await context.close(); }
}

process.umask(0o077);
try { await signIn(); } catch { console.error('login_browser_failed'); process.exitCode = 1; }
