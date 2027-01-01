// Run against vite preview. No account, media server or external requests needed.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, chromiumSandbox: true });
try {
  const page = await browser.newPage({
    viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.goto(base.href);
  await page.locator('#launch').waitFor({ state: 'detached' });
  await page.getByText('Аль-Ихлас', {exact:true}).last().tap();
  const header = page.locator('.surah-menu-trigger');
  const pull = page.locator('.surah-pull');
  const list = page.locator('[data-picker-surah]');
  const search = page.getByLabel('Найти суру');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: y == null ? [] : [{x:190, y, id:1}],
  });
  async function lift(distance, cancel = false) {
    const box = await pull.boundingBox();
    const y = box.y + box.height / 2;
    await touch('touchStart', y);
    for (let i = 1; i <= 6; i++) await touch('touchMove', y - distance * i / 6);
    if (distance >= 90) assert.match(await pull.innerText(), /Отпустите/);
    await touch(cancel ? 'touchCancel' : 'touchEnd');
    await pull.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  }
  await pull.scrollIntoViewIfNeeded();
  await lift(30);
  await lift(108, true);
  assert.match(await header.innerText(), /Ихлас/);
  await lift(108);
  await header.filter({hasText:'Аль-Фалак'}).waitFor();
  await pull.waitFor();
  assert.equal(await page.evaluate(() => scrollY), 0);
  await pull.tap();
  await header.filter({hasText:'Ан-Нас'}).waitFor();
  await pull.tap();
  await search.waitFor();
  assert.equal(await list.count(), 114);
  await search.fill('Рассвет');
  await page.locator('[data-picker-surah="113"] button').tap();
  await header.filter({hasText:'Аль-Фалак'}).waitFor();
  await header.tap();
  await search.fill('112');
  await page.locator('[data-picker-surah="112"] button').tap();
  await header.filter({hasText:'Аль-Ихлас'}).waitFor();
  await page.waitForFunction(() => !history.state?.sheet);
  await page.goBack();
  await header.waitFor({state:'detached'});
  assert.deepEqual(errors, []);
  console.log('PASS reader pull, cancellation, last chapter, search, back');
} finally {
  await browser.close();
}
