// Local preview, no account or API access. Check the real picker and rendered motion.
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
  const button = name => page.getByRole('button', { name, exact: true }).first();
  const scene = page.locator('.home-scene').first();
  const ready = async () => {
    await page.waitForSelector('#launch', { state: 'detached' });
    await scene.waitFor();
    await page.evaluate(() => document.fonts.ready);
  };
  await page.goto(base.href);
  await ready();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'suzani');
  await page.evaluate(() => localStorage.setItem('theme', 'notion'));
  await page.reload();
  await ready();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'suzani');
  assert.equal(await page.evaluate(() => localStorage.theme), 'suzani');
  for (const [id, name, width, height] of [
    ['suzani', 'Сюзане', 320, 667], ['carpet', 'Ковёр', 430, 932],
    ['tide', 'Прилив', 320, 667], ['saf', 'Ряды', 430, 932], ['tide', 'Прилив', 393, 852],
  ]) {
    await page.setViewportSize({ width, height });
    await button('Оформление').tap();
    const tile = button(name);
    await tile.scrollIntoViewIfNeeded();
    const picker = page.locator('.ink-themes');
    assert.equal(await picker.locator('button').count(), 14);
    assert.equal(await picker.locator('[aria-label="Блокнот"]').count(), 0);
    for (const [offset, pair] of [[10, ['Ряды','Прилив']], [12, ['Ковёр','Сюзане']]]) {
      const [left, right, grid] = await picker.evaluate((el, offset) => {
        const [a, b] = Array.from(el.querySelectorAll('button')).slice(offset, offset + 2);
        return [a,b,el].map(e => [e.offsetTop, e.offsetWidth, e.offsetLeft, e.getAttribute('aria-label')]);
      }, offset);
      assert.deepEqual([left[3], right[3]], pair);
      assert.equal(left[0], right[0]);
      assert.ok(Math.abs(left[1] - right[1]) <= 1 && right[2] - left[2] + right[1] >= grid[1] - 10);
    }
    await tile.tap();
    await page.waitForFunction(id => localStorage.theme === id, id);
    assert.equal(await tile.getAttribute('aria-pressed'), 'true');
    await page.locator('.ink-sheet button[aria-label="Закрыть"]').first().tap();
    assert.equal(await page.locator('[data-ink]').count(), 0);
    await page.reload();
    await ready();
    assert.equal(await page.locator('html').getAttribute('data-theme'), id);
    assert.equal(await page.locator('[data-ink]').count(), 0);
    const title = page.locator('[data-tab-page=quran] .screen-header h1');
    assert.ok(await title.evaluate(el => el.scrollWidth <= el.clientWidth), 'Заголовок Корана целиком');
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.notEqual(await scene.evaluate(el => getComputedStyle(el).backgroundImage), 'none');
    assert.equal(await scene.locator('svg:visible').count(), 0);
    await page.locator('[aria-label="Разделы"] [aria-label="Азкары"]').first().tap();
    const az = page.locator('.az-panorama').first();
    await az.waitFor();
    assert.equal(await page.locator('.az-icon').count(), 3);
    assert.notEqual(await az.evaluate(el => getComputedStyle(el).backgroundImage), 'none');
    if (id === 'carpet' || id === 'suzani') {
      await page.locator('.az-thread circle').first().waitFor({state: 'attached'});
      assert.equal(await page.locator('.az-thread circle').count(), await page.locator('.az-scale i').count());
    }
    await page.locator('[aria-label="Разделы"] [aria-label="Коран"]').first().tap();
    await scene.waitFor();
    console.log(engine, name, width, 'OK');
  }
  for (const mode of ['reduce', 'no-preference']) {
    await page.emulateMedia({ reducedMotion: mode });
    await page.waitForTimeout(850);
    const frame = await scene.screenshot();
    await page.waitForTimeout(1150);
    const still = frame.equals(await scene.screenshot());
    assert.equal(still, mode === 'reduce', 'motion ' + mode);
  }
  assert.deepEqual(errors, []);
  console.log(engine, 'motion and reduced motion OK');
} finally {
  await browser.close();
}
