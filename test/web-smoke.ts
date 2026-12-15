import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = process.argv[2];
if (!url) throw new Error('missing_web_url');
for (let attempt = 0; ; attempt++) {
  try { if ((await fetch(url)).ok) break; } catch { /* Wait for the standalone server. */ }
  if (attempt === 29) throw new Error('web_unavailable');
  await new Promise((resolve) => setTimeout(resolve, 500));
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(url);
  await page.getByRole('heading', { name: '模型目录' }).waitFor();
  await page.getByRole('textbox', { name: '搜索模型' }).fill('gpt-image-2');
  await page.getByRole('combobox', { name: '站点' }).selectOption('huanchangai');
  await page.getByRole('button', { name: '搜索' }).click();
  await page.getByRole('link', { name: 'Synthetic image model' }).click();
  await page.getByRole('heading', { name: '同口径公开价' }).waitFor();
  await page.getByRole('link', { name: '英合国际 · 5 USD' }).waitFor();
  await page.getByText('厂商官方报价 未知').waitFor();
  const evidence = await page.getByRole('link', { name: '查看原始证据' }).first().getAttribute('href');
  assert.ok(evidence);
  const raw = await (await page.request.get(new URL(evidence, url).href)).json();
  assert.equal(raw.value, '5.00');
  assert.match(raw.digest, /^[a-f0-9]{64}$/);
  await page.getByRole('link', { name: '运行与事件' }).click();
  await page.getByRole('heading', { name: '报价历史' }).waitFor({ state: 'hidden' });
  await page.getByRole('heading', { name: '变更事件' }).waitFor();
  await page.getByText(/login_required/).waitFor();
  const response = await page.request.get(new URL('/api/radar?site=yseeai&code=gpt-image-2', url).href);
  assert.equal(response.status(), 200);
  const detail = await response.json();
  assert.equal(detail.discount, 'login-required');
  assert.equal(detail.current.some((entry: { source: string }) => entry.source === 'discount'), false);
  assert.equal(detail.history.some((entry: { source: string }) => entry.source === 'discount'), true);
  console.log('web_smoke_passed');
} finally { await browser.close(); }
