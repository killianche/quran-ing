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
  assert.equal(await dialog.getAttribute('aria-label'), 'Текст и шрифты');
  assert.equal(await dialog.getByRole('radiogroup', { name: 'Чтец' }).count(), 0);
  assert.equal(await dialog.getByText('Скачать эту суру').count(), 0);
  const controls = page.locator('.screen-header .ios-header-actions:has([aria-label="Чтец"]) button');
  const buttons = await controls.evaluateAll(nodes =>
    nodes.map(node => [node.ariaLabel, node.offsetWidth >= 44 && node.offsetHeight >= 44]));
  assert.deepEqual(buttons, [['Текст и шрифты', true], ['Чтец', true], ['Оформление', true]]);
  const original = await glyphs();
  assert.ok(original.length > 0);
  await range.press('End');
  assert.equal(await range.inputValue(), '9');
  assert.ok(await button('Увеличить размер').isDisabled());
  await button('Русский').click();
  await button('Увеличить размер').click();
  await button('Арабский').click();
  assert.equal(await range.inputValue(), '9');
  await button('Закрыть').click();
  await dialog.waitFor({ state: 'detached' });
  const reciter = page.getByRole('button', { name: 'Чтец', exact: true });
  await page.setViewportSize({ width: 320, height: 650 });
  await reciter.click();
  await dialog.waitFor();
  const namesFit = await dialog.locator('.reciter-row-name').evaluateAll(nodes =>
    nodes.every(node => node.scrollWidth <= node.clientWidth + 1));
  assert.ok(namesFit, 'Reciter names must remain readable on a narrow phone');
  assert.equal(await dialog.getAttribute('aria-label'), 'Чтец');
  assert.equal(await range.count(), 0);
  assert.equal(await dialog.getByRole('switch', { name: /Автопрокрутка/ }).count(), 1);
  const list = dialog.getByRole('radiogroup', { name: 'Чтец' });
  const choice = list.getByRole('radio', { name: /Аляфаси/ });
  await choice.click();
  assert.equal(await choice.getAttribute('aria-checked'), 'true');
  assert.equal(await list.getByRole('radio', { checked: true }).count(), 1);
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
  await reciter.click();
  assert.equal(await choice.getAttribute('aria-checked'), 'true');
  await button('Закрыть').click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Оформление', exact: true }).click();
  await dialog.waitFor();
  assert.equal(await dialog.locator('.ink-themes button').count(), 10);
  assert.deepEqual(errors, []);
  console.log('PASS reading controls, reciter, resizing, glyph order, keyboard, history and limits');
} finally {
  await browser.close();
}
