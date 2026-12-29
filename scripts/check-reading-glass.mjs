// Against a local production build. Same browser variables as check-player-browser.mjs.
// Uses an isolated browser context and never requests real recordings.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: process.getuid?.() === 0 ? ['--no-sandbox'] : [],
});
try {
  const page = await browser.newPage({
    viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', locale: 'ru-RU',
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === base.origin
    ? route.continue() : route.abort());
  await page.goto(base.href);
  await page.locator('button[aria-label^="1. Аль-Фатиха"]').first().click();
  const dialog = page.locator('[data-reading-sheet]');
  const range = dialog.getByRole('slider', { name: 'Размер текста' });
  const button = name => dialog.getByRole('button', { name, exact: true });
  const open = () => page.getByRole('button', { name: 'Текст и шрифты' }).click();
  const glyphs = () => page.locator('.qcf-word-glyph').allTextContents();
  await page.waitForFunction(() => document.querySelectorAll('.qcf-ayah-line:has(.qcf-word-glyph)').length === 7);
  await open();
  const original = await glyphs();
  assert.ok(original.length > 0);
  await range.press('End');
  assert.equal(await range.inputValue(), '9');
  assert.ok(await button('Увеличить размер').isDisabled());
  await button('Русский').click();
  await button('Увеличить размер').click();
  await button('Арабский').click();
  assert.equal(await range.inputValue(), '9');
  await dialog.locator('.ink-reader-toggle').click();
  await dialog.getByRole('radio').first().click();
  assert.match(await dialog.locator('.ink-reader-toggle').innerText(), /Аляфаси/);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  for (const width of [393, 320, 768, 393]) {
    await page.setViewportSize({ width, height: 852 });
    await page.waitForFunction(() => {
      const lines = [...document.querySelectorAll('.qcf-ayah-line')];
      return lines.length === 7 && lines.every(el => el.scrollWidth <= el.clientWidth + 1);
    });
    if (width === 320) assert.ok(await page.locator('.qcf-ayah-line [data-fitted]').count());
    if (width === 768) assert.equal(await page.locator('.qcf-ayah-line [data-fitted]').count(), 0);
    assert.deepEqual(await glyphs(), original);
  }
  await open();
  assert.equal(await range.inputValue(), '9');
  await range.press('Home');
  await page.waitForFunction(() => !document.querySelector('.qcf-ayah-line [data-fitted]'));
  assert.ok(await button('Уменьшить размер').isDisabled());
  await button('Закрыть').click();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(errors, []);
  console.log('PASS reading controls, reciter, resizing, glyph order, keyboard, history and limits');
} finally {
  await browser.close();
}
