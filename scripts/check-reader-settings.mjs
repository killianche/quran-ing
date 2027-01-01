// Against vite preview, as in check-reader-navigation.mjs. Set WEBKIT_PATH for WebKit.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = process.env.WEBKIT_PATH
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await chromium.launch({ executablePath: process.env.CHROME_PATH, chromiumSandbox: true });
try {
  const page = await browser.newPage({
    viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  });
  const errors = [];
  let loads = 0;
  let expectedLoads = 1;
  page.on('load', () => loads++);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.addInitScript(() => {
    if (!localStorage.recentReads) localStorage.setItem('recentReads', JSON.stringify([{surah: 2, ayah: 255, ts: Date.now()}]));
  });
  await page.goto(base.href);
  await page.locator('#launch').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /^Продолжить:.*255/ }).first().tap();

  const button = name => page.getByRole('button', { name, exact: true }).first();
  async function checkReading(n) {
    const row = page.locator(`article[data-ayah-anchor="${n}"]`);
    await row.waitFor();
    await page.waitForFunction(() => !document.querySelector('#launch'));
    await page.evaluate(() => document.fonts.ready.then(() => true));
    // Wait past the 160ms history debounce and the sheet dismissal animation.
    await page.waitForTimeout(600);
    const y = await row.evaluate(el => el.getBoundingClientRect().top);
    const saved = await page.evaluate(() => JSON.parse(localStorage.recentReads)[0].ayah);
    assert.ok(y >= 0 && y <= 110, `2:${n} at ${y}, history ${saved}`);
    assert.equal(saved, n);
    assert.ok(await page.locator('article[data-ayah-anchor]').count() < 50);
    assert.equal(loads, expectedLoads);
    assert.deepEqual(errors, []);
  }
  async function dismiss() {
    if (await page.locator('[role=dialog]').count()) await page.keyboard.press('Escape');
    await page.waitForFunction(() => !history.state?.sheet);
  }
  await checkReading(255);
  for (let i = 0; i < 2; i++) {
    await button('Текст и шрифты').tap();
    await button('Уменьшить размер').tap();
    await page.waitForFunction(limit => Number(localStorage.arabicScale) < limit, i ? 0.85 : 1);
    await dismiss();
    await checkReading(255);
    const old = await page.evaluate(() => localStorage.reciter);
    await button('Чтец').tap();
    await page.locator('.reciter-row:not([data-on])').first().tap();
    await page.waitForFunction(prev => !!localStorage.reciter && localStorage.reciter !== prev, old);
    await dismiss();
    await checkReading(255);
  }
  expectedLoads++;
  await page.reload();
  await checkReading(255);
  for (const n of [1, 120, 286, 280, 255]) {
    await page.locator(`[data-ayah-anchor="${n}"]`).evaluate(el => el.scrollIntoView({ block: 'start' }));
    await checkReading(n);
  }
  await page.reload();
  await page.locator('#launch').waitFor({state:'detached'});
  await page.locator('.qs-launch').waitFor();
  assert.equal(await page.locator('.reader-page').count(), 0);
  assert.deepEqual(errors, []);
  await page.evaluate(() => {
    localStorage.theme = 'dark';
    localStorage.arabicFont = 'qcf-v4';
    localStorage.arabicScale = '1.2';
    localStorage.recentReads = JSON.stringify([{ surah: 2, ayah: 234, ts: Date.now() }]);
  });
  expectedLoads = loads + 1;
  await page.reload();
  await page.locator('#launch').waitFor({state:'detached'});
  await page.getByRole('button', { name: /^Продолжить:.*234/ }).first().tap();
  await checkReading(234);
  const height = () => page.locator('article[data-ayah-anchor="234"]').evaluate(el => el.offsetHeight);
  const original = await height();
  await button('Текст и шрифты').tap();
  const slider = page.getByRole('slider', { name: 'Размер текста' });
  for (const v of ['5', '4', '3']) await slider.fill(v);
  await page.waitForFunction(() => localStorage.arabicScale === '0.75');
  await checkReading(234);
  assert.equal(await height(), original, 'avoid laying out the reader during slider changes');
  await dismiss();
  await checkReading(234);
  assert.ok(await height() < original);
  console.log('PASS 2:234 Mushaf 120% → 75%');
  console.log('PASS 2:255, font size, reciters, position, jumps and page lifetime');
} finally {
  await browser.close();
}
