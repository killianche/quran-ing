// Run against local Vite preview, with synthetic bookmarks in an isolated browser.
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
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    const d = new Date();
    const stamp = (day, h, m) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - day, h, m).getTime();
    localStorage.setItem('theme', 'titan');
    localStorage.setItem('showInh', '0');
    localStorage.setItem('ayahBookmarks', JSON.stringify(['2:255', '55:60', '93:5', '94:5']));
    localStorage.setItem('ayahBookmarkTimes', JSON.stringify({
      '94:5': stamp(0, 9, 24), '93:5': stamp(0, 7, 16), '55:60': stamp(1, 20, 48),
    }));
    sessionStorage.setItem('seeded', '1');
  });
  const button = name => page.getByRole('button', { name, exact: true }).first();
  const diary = page.locator('.bm-screen');
  const rows = diary.locator('.bm-row');
  const open = async () => {
    await page.waitForSelector('#launch', { state: 'detached' });
    await button('Закладки').tap();
    await diary.locator('[lang=ar]').first().waitFor();
  };
  await page.goto(base.href);
  await open();
  assert.deepEqual(await diary.locator('.bm-label b').allTextContents(), ['Сегодня', 'Вчера', 'Без даты']);
  assert.deepEqual(await diary.locator('time').allTextContents(), ['09:24', '07:16', '20:48']);
  assert.equal(await rows.count(), 4);
  assert.equal(await diary.locator('[dir=rtl][lang=ar]').count(), 4);
  for (const width of [320, 430, 393]) {
    await page.setViewportSize({ width, height: 852 });
    await page.waitForFunction(w => innerWidth === w, width);
    assert(await diary.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert(await rows.evaluateAll(els => els.every(el => {
      const m = el.querySelector('.bm-remove').getBoundingClientRect();
      const t = el.querySelector('time')?.getBoundingClientRect();
      return m.width >= 44 && m.height >= 44 && (!t || t.right <= m.left || t.top >= m.bottom);
    })));
  }
  const today = diary.locator('summary').first();
  await today.tap();
  assert.equal(await rows.first().isVisible(), false);
  await button('Поиск по закладкам').tap();
  const field = diary.getByRole('searchbox');
  await field.waitFor();
  assert(await field.evaluate(el => el === document.activeElement));
  for (const [q, ref] of [['тягостью','94:5'], ['ад-духа','93:5'], ['٢:٢٥٥','2:255'], ['يسرا','94:5']]) {
    await field.fill(q);
    await diary.getByText('Аят ' + ref, { exact: true }).waitFor();
    assert.equal(await rows.count(), 1);
  }
  await field.fill('ыыыыы');
  await diary.getByText(/ничего не найдено/i).waitFor();
  await button('Закрыть поиск').tap();
  await button('Убрать аят 94:5 из закладок').tap();
  assert.equal(await rows.count(), 3);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.ayahBookmarkTimes)['94:5']), undefined);
  await page.evaluate(() => localStorage.setItem('showInh', '1'));
  await page.reload();
  await open();
  assert.equal(await rows.count(), 3);
  await diary.locator('[lang=inh]').first().waitFor();
  for (const k of ['93:5', '55:60', '2:255']) await button('Убрать аят ' + k + ' из закладок').tap();
  await diary.getByText(/Нажмите на закладку/).waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.ayahBookmarks)), []);
  assert.equal(await page.evaluate(() => localStorage.getItem('ayahBookmarkTimes')), null);
  assert.deepEqual(errors, []);
  console.log(engine, 'PASS: local dates, legacy, keyboard focus, search, RU/INH/AR, empty state and removal');
} finally {
  await browser.close();
}
