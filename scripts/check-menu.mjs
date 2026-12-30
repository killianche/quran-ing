// Запуск с vite preview и теми же BASE_URL, PLAYWRIGHT_CORE и CHROME_PATH, что check-tab-return.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = process.env.WEBKIT_PATH
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await chromium.launch({ executablePath: process.env.CHROME_PATH });
const labels = ['Коран', 'Азкары', 'Плеер', 'Лекции', 'Вопрос-ответ', 'Афиша'];
const optional = [1, 3, 4, 5];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true,
    hasTouch: true, deviceScaleFactor: 2, locale: 'ru-RU', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
  const buttons = page.locator('nav[aria-label="Разделы"] button');
  const toggles = page.locator('.ink-account [role=switch]');
  const click = name => page.getByRole('button', {name, exact: true}).first().tap();
  const loaded = async () => {
    await page.waitForSelector('#launch', {state:'detached'});
    await buttons.first().waitFor();
  };
  async function restart() {
    // A reload during a lazy import can surface an aborted request as a WebKit page error.
    await page.waitForLoadState('networkidle');
    await page.reload();
  }
  async function verify(mask) {
    await buttons.first().waitFor();
    const expected = labels.filter((_, i) => !optional.includes(i) || (mask & (1 << optional.indexOf(i))));
    assert.deepEqual(await buttons.evaluateAll(els => els.map(el => el.getAttribute('aria-label'))), expected);
    assert.ok(await buttons.evaluateAll(els => els.every(el => el.offsetWidth >= 44 && el.offsetHeight >= 44)));
    assert.equal(await page.locator('[data-tab-scroller]').count(), expected.length);
  }
  const open = async () => {
    await click('Аккаунт');
    await toggles.first().waitFor();
    assert.deepEqual(await toggles.allTextContents(), optional.map(i => labels[i]));
  };
  const capture = async name => {
    if (process.env.MENU_OUT) await page.screenshot({ path: process.env.MENU_OUT + '/' + name + '.png' });
  };
  await page.goto(base.href);
  await loaded();
  await verify(7);
  await capture('Default');
  await open();
  assert.deepEqual(await toggles.evaluateAll(els => els.map(el => el.getAttribute('aria-checked'))),
    ['true', 'true', 'true', 'false']);
  await capture('Account');
  if (process.env.AXE_PATH) {
    await page.addScriptTag({path:process.env.AXE_PATH});
    for (const width of [320, 375, 430, 768]) {
      await page.setViewportSize({width, height:844});
      const failures = await page.evaluate(async () => {
        const card = document.querySelector('.account-tab-toggle').closest('section');
        const result = await window.axe.run(card);
        return result.violations.filter(v => ['critical','serious'].includes(v.impact)).map(v => v.id);
      });
      assert.deepEqual(failures, []);
      assert.ok(await toggles.evaluateAll(els => els.every(el => el.offsetHeight >= 44 && el.scrollWidth <= el.clientWidth)));
    }
    await page.setViewportSize({width:390, height:844});
  }
  for (let n = 0; n < 16; n++) {
    const mask = n ^ (n >> 1);
    if (n) await open();
    for (let i = 0; i < 4; i++) {
      const sw = toggles.nth(i);
      const enabled = Boolean(mask & (1 << i));
      if (await sw.isChecked() !== enabled) await sw.tap();
      assert.equal(await sw.isChecked(), enabled);
    }
    await click('Назад');
    await verify(mask);
    if ([0, 15].includes(mask)) {
      await restart();
      await loaded();
      await verify(mask);
      if (!mask) {
        await capture('Minimal');
        await buttons.last().tap();
        await page.locator('[data-tab-scroller="player"]:visible').waitFor();
        await buttons.first().tap();
      }
    }
  }
  await open();
  await page.getByRole('button', {name: /^Удалить мои данные/}).tap();
  await click('Удалить');
  await click('Назад');
  await verify(7);
  for (const value of ['["quran","player"]', '{bad']) {
    await page.evaluate(v => localStorage.setItem('profile.hiddenTabs', v), value);
    await restart();
    await loaded();
    await verify(7);
  }
  assert.deepEqual(errors, []);
  console.log('PASS default, 16 combinations, restart, player, reset, malformed storage');
} finally {
  await browser.close();
}
