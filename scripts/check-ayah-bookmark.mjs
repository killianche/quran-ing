// Local Vite preview with isolated storage and bundled Quran text.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const engine = process.env.BROWSER ?? 'chromium';
const browser = await pw[engine].launch({ executablePath: process.env.BROWSER_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true,
    isMobile: true, serviceWorkers: 'block', locale: 'ru-RU', deviceScaleFactor: 2 });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('ayahBookmarks', '["1:5"]');
      localStorage.setItem('theme', 'titan');
      sessionStorage.setItem('seeded', '1');
    }
  });
  await page.goto(base.href);
  const ready = () => page.waitForSelector('#launch', { state: 'detached' });
  await ready();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('ayahBookmarks')));
  const button = name => page.getByRole('button', { name, exact: true }).first();
  await page.locator('[aria-label^="114. "]').first().tap();
  const row = page.locator('[data-ayah-anchor="2"]');
  const actions = row.getByRole('button');
  await actions.last().waitFor();
  assert.equal(await actions.count(), 3);
  const mark = actions.nth(1);
  const play = actions.last();
  assert.match(await play.getAttribute('aria-label'), /^Слушать/);
  assert.match(await mark.getAttribute('aria-label'), /заклад.*114:2/i);
  assert.equal(await mark.getAttribute('aria-pressed'), 'false');
  for (const width of [320, 430, 393]) {
    await page.setViewportSize({ width, height: 852 });
    await page.waitForFunction(w => innerWidth === w, width);
    const box = await mark.boundingBox();
    const next = await play.boundingBox();
    assert(box.width >= 44 && box.height >= 44 && box.x + box.width <= next.x && next.x + next.width <= width);
    assert.equal(box.y, next.y);
    // The audio halo extends into the page margin. Check the action strip
    // against its own width, and the complete article against the viewport.
    assert(await mark.evaluate(el => {
      const strip = el.parentElement;
      const article = el.closest('article');
      return strip.scrollWidth <= strip.clientWidth &&
        article.getBoundingClientRect().left + article.scrollWidth <= innerWidth &&
        document.documentElement.scrollWidth <= innerWidth;
    }));
    const tafsir = await actions.first().boundingBox();
    assert(tafsir.x + tafsir.width <= box.x && tafsir.y === box.y);
  }
  await mark.tap();
  assert.equal(await mark.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await saved(), ['1:5', '114:2']);
  assert.equal(await page.getByRole('region', { name: 'Звучит сейчас' }).count(), 0);
  await page.reload();
  await ready();
  await button('Закладки').tap();
  await page.getByText('Аят 114:2', { exact: true }).tap();
  await mark.waitFor();
  assert.equal(await mark.getAttribute('aria-pressed'), 'true');
  await mark.tap();
  assert.equal(await mark.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(await saved(), ['1:5']);
  await button('Назад').tap();
  await button('Закладки').tap();
  await page.getByText('Аят 1:5', { exact: true }).waitFor();
  assert.equal(await page.getByText('Аят 114:2', { exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  console.log(engine, 'PASS: position, hit area, toggle, reload, deep link, other bookmarks');
} finally {
  await browser.close();
}
