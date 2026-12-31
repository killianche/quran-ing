// Run against a local preview of dist. No external requests or real profiles.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const engine = process.env.BROWSER ?? 'chromium';
const browser = await pw[engine].launch({ executablePath: process.env.BROWSER_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true,
    isMobile: true, serviceWorkers: 'block', locale: 'ru-RU', deviceScaleFactor: 2 });
  page.setDefaultTimeout(14000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.addInitScript(() => localStorage.setItem('theme', 'titan'));
  await page.goto(base.href);
  await page.waitForSelector('#launch', { state: 'detached' });
  const input = page.getByRole('textbox', { name: 'Поиск', exact: true });
  const button = name => page.getByRole('button', { name, exact: true });
  const hits = page.locator('.qs-hit');
  const results = page.locator('.qs-results');
  const y = async () => (await input.boundingBox()).y;
  const query = async q => {
    await input.fill(q);
    await page.locator('.qs-results[aria-busy="false"]').waitFor();
  };
  await button('Поиск').tap();
  await input.waitFor();
  assert(await input.evaluate(el => el === document.activeElement));
  const top = await y();
  await query('свет');
  await page.locator('.qs-cover').filter({ hasText: 'Ан-Нур' }).waitFor();
  assert.equal(await hits.count(), 3);
  assert.equal(await page.locator('.qs-text mark').first().textContent(), 'свет');
  await page.setViewportSize({ width: 393, height: 525 });
  await page.locator('.qs-more').tap();
  assert.equal(await hits.count(), 18);
  await results.evaluate(el => { el.scrollTop = 320; });
  assert.equal(await y(), top);
  await button('Очистить запрос').tap();
  assert.equal(await y(), top);
  assert.equal(await input.inputValue(), '');
  await query('долг');
  await page.locator('.qs-expand').first().tap();
  assert.match(await hits.first().innerText(), /2:282/);
  await query('الله');
  await page.locator('.qs-text[dir=rtl]').first().waitFor();
  await query('2:287');
  await page.getByText('Проверьте номер суры или аята.').waitFor();
  await query('ыыыыы');
  await page.getByText(/Ничего не найдено/).first().waitFor();
  for (const [width, height] of [[320, 640], [430, 932], [393, 852]]) {
    await page.setViewportSize({ width, height });
    await query('свет');
    await page.waitForFunction(h => Math.abs(document.querySelector('.qs-screen').clientHeight - h) < 2, height);
    assert(await results.evaluate(el => el.scrollWidth === el.clientWidth));
    assert(await input.evaluate(el => el.getBoundingClientRect().top >= 0));
  }
  await page.locator('.qs-more').tap();
  await hits.nth(7).scrollIntoViewIfNeeded();
  const scroll = await results.evaluate(el => el.scrollTop);
  assert(scroll > 0);
  await hits.nth(7).tap();
  await button('Назад').first().tap();
  await input.waitFor();
  assert.equal(await input.inputValue(), 'свет');
  assert.equal(await hits.count(), 18);
  assert(Math.abs(await results.evaluate(el => el.scrollTop) - scroll) < 2);
  await button('Очистить запрос').tap();
  await page.locator('.qs-recent').first().tap();
  assert.equal(await input.inputValue(), 'свет');
  await query('2:255');
  await hits.first().tap();
  await page.waitForFunction(() => {
    const r = document.querySelector('[data-ayah-anchor="255"]')?.getBoundingClientRect();
    return r && r.top < innerHeight && r.bottom > 0;
  });
  await button('Назад').first().tap();
  await button('Очистить запрос').tap();
  assert.equal(await page.locator('.qs-recent').count(), 2);
  await button('Очистить').tap();
  assert.equal(await page.locator('.qs-recent').count(), 0);
  await query('Свет');
  await page.locator('.qs-cover').tap();
  await button('Назад').first().tap();
  await button('Отмена').tap();
  await button('Поиск').waitFor();
  assert.deepEqual(errors, []);
  console.log(engine, 'PASS: focus, resizing, priority, Arabic, history, opening surah and ayah, return');
} finally {
  await browser.close();
}
