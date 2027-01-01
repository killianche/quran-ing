// Run against vite preview, optionally with WEBKIT_PATH and CAPTURE_DIR.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = process.env.WEBKIT_PATH
  ? await pw.webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await pw.chromium.launch({ executablePath: process.env.CHROME_PATH, chromiumSandbox: true });
try {
  const phone = { width: 393, height: 852 };
  const page = await browser.newPage({
    viewport: phone, isMobile: true, hasTouch: true, deviceScaleFactor: process.env.CAPTURE_DIR ? 2 : 1, serviceWorkers: 'block',
  });
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  const capture = async name => {
    if (process.env.CAPTURE_DIR) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(process.env.CAPTURE_DIR, name + '.png') });
    }
  };
  const screen = page.locator('[data-app-screen=current]');
  const tap = async element => {
    await element.first().tap();
    await page.waitForTimeout(500);
  };
  const back = () => tap(screen.locator('button[aria-label="Назад"]'));
  const close = async () => {
    await page.keyboard.press('Escape');
    await page.locator('.ink-themes').waitFor({state: 'detached'});
  };
  const open = () => tap(screen.locator('button[aria-label="Оформление"]'));
  const profile = page.locator('.ink-account .reading-choices input');
  const picker = page.locator('.ink-sheet .reading-choices input');
  const bg = screen.locator('.reader-background');
  const check = async variant => {
    await page.locator('.reader-background[data-variant="' + variant + '"]').waitFor();
    return bg.evaluate(async el => {
      const style = getComputedStyle(el);
      if (style.position !== 'fixed' || style.pointerEvents !== 'none') throw Error('Background layer');
      const url = style.backgroundImage === 'none' ? getComputedStyle(el, '::before').backgroundImage : style.backgroundImage;
      const image = new Image();
      image.src = url.slice(5, -2);
      await image.decode();
      return image.src;
    });
  };

  await page.goto(base.href);
  await page.locator('#launch').waitFor({ state: 'detached' });
  await tap(page.locator('button[aria-label="Аккаунт"]:visible'));
  await profile.first().waitFor();
  assert.equal(await profile.count(), 2);
  assert.ok(await profile.first().isChecked());
  await capture('profile');
  await tap(profile.last());
  await open();
  assert.ok(await picker.last().isChecked());
  await close();
  await back();
  await page.reload();
  await page.locator('#launch').waitFor({ state: 'detached' });
  await tap(page.getByText('Аль-Ихлас', {exact:true}).last());
  await page.locator('.surah-pull').waitFor();
  await check(2);
  await capture('linen');
  await open();
  await tap(picker.first());
  const images = new Set([await check(1), await checkAndSelectSecond()]);
  async function checkAndSelectSecond() {
    await picker.last().tap();
    return check(2);
  }
  const themes = page.locator('.ink-themes button');
  assert.equal(await themes.count(), 14);
  for (const theme of await themes.all()) {
    if (await theme.getAttribute('aria-label') === 'Сюзане') continue;
    await theme.tap();
    assert.ok(await picker.first().isChecked());
    images.add(await check(1));
    images.add(await checkAndSelectSecond());
    assert.ok(await picker.last().isChecked());
  }
  assert.equal(images.size, 28);
  console.log('28 different backgrounds decoded');
  await tap(page.locator('.ink-themes [aria-label="Ковёр"]'));
  assert.ok(await picker.last().isChecked());
  await tap(picker.first());
  await close();
  await page.waitForTimeout(550);
  await check(1);
  await capture('carpet');
  await back();
  await bg.waitFor({state:'detached'});
  await tap(page.locator('nav[aria-label="Разделы"] button[aria-label="Азкары"]'));
  for (const period of ['morning', 'evening']) {
    await tap(page.locator('[data-period=' + period + ']'));
    await page.locator('.azkar-carousel').waitFor();
    await check(1);
    await open();
    await tap(page.locator('.ink-themes [aria-label="Сюзане"]'));
    await check(2);
    await close();
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const row = document.querySelector('.azkar-carousel');
      row.scrollLeft = row.clientWidth * 9;
    });
    await page.waitForTimeout(700);
    await capture(period);
    await open();
    await tap(page.locator('.ink-themes [aria-label="Ковёр"]'));
    await check(1);
    await close();
    await page.waitForTimeout(500);
    await back();
  }
  await tap(page.locator('nav[aria-label="Разделы"] button[aria-label="Коран"]'));
  await tap(page.locator('button[aria-label="Аккаунт"]:visible'));
  assert.ok(await profile.first().isChecked());
  for (const viewport of [{width:320,height:640}, {width:768,height:1024}, phone]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(350);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await capture('profile-' + viewport.width);
  }
  await profile.first().focus();
  await page.keyboard.press('ArrowRight');
  assert.ok(await profile.last().isChecked());
  assert.deepEqual(errors, []);
  console.log('PASS profile, theme isolation, reload, surah, both azkar, keyboard and widths');
} finally {
  await browser.close();
}
