// Run against vite preview using BASE_URL, PLAYWRIGHT_CORE and CHROME_PATH.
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
  await page.addInitScript(() => {
    window.impacts = 0;
    navigator.vibrate = () => { window.impacts++; return true; };
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === base.origin
    ? route.continue() : route.abort());
  const tap = selector => page.locator(selector).first().tap();
  const text = selector => page.locator(selector).first().textContent();
  const home = async () => {
    await page.waitForSelector('#launch', { state: 'detached' });
    await tap('.ios-tab-item[aria-label="Азкары"]');
    await page.waitForSelector('[data-period="morning"]');
  };
  const back = async () => {
    await tap('button[aria-label="Назад"]:visible');
    await page.waitForSelector('.reader-head,.tasbih', { state: 'detached' });
  };
  // The reader loads its own repeat indicator styles. They must not pull
  // the Tasbih icon out of its row, including while the row scales on press.
  async function checkCounterIcon() {
    const { gap, offset } = await page.locator('.az-counter').evaluate(button => {
      const icon = button.querySelector('.az-icon').getBoundingClientRect();
      const label = button.querySelector('strong').getBoundingClientRect();
      return { gap: label.left - icon.right, offset: icon.y + icon.height / 2 - label.y - label.height / 2 };
    });
    assert.ok(gap > 0 && Math.abs(offset) <= 1, 'Tasbih icon must stay left of and centered on its label');
  }
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: x === undefined ? [] : [{ x, y, id: 1 }],
  });
  const swipe = async (from, to, checkDrag) => {
    await touch('touchStart', from, 350);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', from + (to - from) * i / 8, 350);
      await page.waitForTimeout(18);
    }
    if (checkDrag) await checkDrag();
    await touch('touchEnd');
    await page.waitForTimeout(370);
  };
  await page.goto(base.href);
  await home();
  assert.equal(await page.locator('.az-scale i').count(), 34);
  assert.equal(await page.locator('.az-scale [data-read=true]').count(), 0);
  await checkCounterIcon();
  await tap('.az-counter');
  await page.waitForSelector('.tasbih[data-look="jade"]');
  assert.equal(await page.locator('.az-goals,.az-tip').count(), 0);
  assert.deepEqual(await page.locator('.az-corrections button').evaluateAll(nodes =>
    nodes.map(n => n.getAttribute('aria-label'))), ['Выбрать оформление', 'Сбросить счёт', 'Убавить на один']);
  await swipe(196, 85);
  assert.equal(await text('.tasbih .az-digits'), '0');
  await tap('.tasbih-pad');
  await tap('.tasbih-pad');
  const chooseLook = async look => {
    const before = await page.locator('.tasbih').getAttribute('data-look');
    await tap('.tasbih-look');
    const sheet = page.getByRole('dialog', {name: 'Оформление'});
    await sheet.waitFor();
    assert.equal(await sheet.locator('[data-option]').count(), 13);
    assert.equal(await sheet.locator('[aria-pressed=true]').getAttribute('data-option'), before);
    await tap('[data-option="' + look + '"]');
    await sheet.waitFor({state:'hidden'});
  };
  await tap('.tasbih-look');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.tasbih-picker[open]', {state: 'detached'});
  assert.equal(await page.evaluate(() => document.activeElement.className), 'tasbih-look');
  await page.waitForSelector('.tasbih[data-look="jade"]');
  for (const look of ['jade-night','water','lanterns','astrolabe','ink','jade','chronometer','steel','pearl','eclipse','polar','forge','jellyfish','water']) {
    await chooseLook(look);
    await page.waitForSelector('.tasbih[data-look="' + look + '"]');
    assert.equal(await text('.tasbih .az-digits'), '2');
    if (['chronometer','steel','pearl','eclipse','polar','forge','jellyfish'].includes(look)) {
      await page.waitForSelector('.tasbih-art[data-numerals]');
      await tap('.tasbih-pad');
      assert.equal(await text('.tasbih .az-digits'), '3');
      await tap('[aria-label="Убавить на один"]');
      assert.equal(await text('.tasbih .az-digits'), '2');
    }
  }
  const waterFrame = () => page.locator('.tasbih-art').evaluate(canvas => canvas.toDataURL());
  const still = await waterFrame();
  await tap('.tasbih-pad');
  await page.waitForTimeout(410);
  assert.notEqual(await waterFrame(), still);
  await page.waitForTimeout(3250);
  assert.equal(await waterFrame(), still);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tap('.tasbih-pad');
  await page.waitForTimeout(410);
  assert.equal(await waterFrame(), still);
  assert.equal(await text('.tasbih .az-digits'), '4');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (let i = 0; i < 2; i++) await tap('.tasbih-pad');
  for (const look of ['water', 'lanterns', 'astrolabe', 'ink', 'jade']) {
    await page.waitForSelector('.tasbih[data-look="' + look + '"]');
    await tap('[aria-label="Убавить на один"]');
    await page.waitForTimeout(95);
    const first = await waterFrame();
    await page.waitForTimeout(125);
    assert.ok(first !== await waterFrame(), look + ' should animate undo');
    if (look !== 'jade') await chooseLook(({water:'lanterns', lanterns:'astrolabe', astrolabe:'ink', ink:'jade'})[look]);
  }
  await chooseLook('water');
  await back();
  assert.equal(await text('.az-counter .az-digits'), '1');

  await tap('[data-period="morning"]');
  await tap('.az-mark');
  await swipe(305, 80, async () => {
    // The same scroller owns both drag and settle. Avoid a page-wide
    // scroll jump compensated by independent animations on release.
    const x = await page.locator('.azkar-carousel').evaluate(el => el.scrollLeft);
    assert.ok(x > 150 && x < 280, 'The carousel should follow the finger');
  });
  const alignment = await page.locator('[data-azkar-card][aria-current]').evaluate(card => {
    const arabic = card.querySelector('[lang=ar]');
    const translation = card.querySelector('p');
    return [getComputedStyle(arabic).textAlign, getComputedStyle(translation).textAlign];
  });
  assert.deepEqual(alignment, ['right','left']);
  assert.equal(await text('.reader-title small'), '2 из 17');
  assert.equal(await page.locator('.reader-scale i').count(), 17);
  assert.equal(await page.locator('.reader-scale [data-past]').count(), 1);
  assert.equal(await page.locator('.reader-scale i:nth-child(2)[data-current]').count(), 1);
  assert.equal(await text('.reader-scale > span'), '2 / 17');
  assert.equal(await text('.az-total'), '0/10');
  assert.equal(await page.locator('.az-mark .az-beads i:visible').count(), 10);
  const vibration = page.locator('.reader-tools [aria-label="Вибрация"]');
  assert.equal(await vibration.getAttribute('aria-pressed'), 'false');
  await vibration.tap();
  const before = await page.evaluate(() => window.impacts);
  await tap('.az-mark');
  assert.equal(await page.evaluate(() => window.impacts), before + 1);
  assert.ok(await page.locator('.az-mark').evaluate(el => el.getAnimations().length));
  await tap('.reader-tools [aria-label="Текст и шрифты Аа"]');
  await page.getByRole('slider', { name:'Размер текста' }).press('ArrowRight');
  assert.equal(await text('.reader-title small'), '2 из 17');
  await tap('.ink-close');
  await back();
  assert.match(await text('.az-day'), /1 из 34/);
  assert.equal(await page.locator('.az-scale [data-read=true]').count(), 1);
  assert.equal(await text('[data-period=morning] .az-value'), '1 / 17');

  await page.reload();
  await home();
  await tap('[data-period="morning"]');
  await page.waitForSelector('.reader-title small');
  assert.equal(await text('.reader-title small'), '2 из 17');
  assert.equal(await text('.az-total'), '1/10');
  assert.equal(await vibration.getAttribute('aria-pressed'), 'true');
  await back();
  await tap('[data-period="evening"]');
  await page.waitForSelector('.reader-title small');
  assert.equal(await text('.reader-title small'), '1 из 17');
  assert.equal(await page.locator('.reader-scale i:first-child[data-current]').count(), 1);
  assert.equal(await text('.reader-scale > span'), '1 / 17');
  await back();

  const tomorrow = await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    return date.getTime();
  });
  await page.clock.setFixedTime(tomorrow);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('.az-day').filter({hasText:'Прочитано 0 из 34'}).waitFor();
  await checkCounterIcon();
  await page.locator('.az-counter').hover();
  await page.mouse.down();
  await page.waitForSelector('.az-counter:active');
  await page.waitForTimeout(170);
  await checkCounterIcon();
  await page.mouse.up();
  await page.waitForSelector('.tasbih');
  assert.equal(await text('.tasbih .az-digits'), '1');
  assert.equal(await page.locator('.tasbih').getAttribute('data-look'), 'water');
  await chooseLook('jade-night');
  await page.waitForSelector('.tasbih[data-look="jade-night"]');
  await tap('.tasbih-pad');
  await tap('[aria-label="Убавить на один"]');
  assert.equal(await text('.tasbih .az-digits'), '1');
  await page.waitForTimeout(95);
  const reversing = await waterFrame();
  await page.waitForTimeout(125);
  assert.notEqual(await waterFrame(), reversing);
  await tap('.tasbih-reset');
  assert.equal(await page.locator('.tasbih dialog[open]').count(), 0);
  assert.equal(await text('.tasbih .az-digits'), '0');
  assert.ok(await page.locator('.tasbih-reset').isDisabled());
  await back();
  assert.equal(await text('.az-counter .az-digits'), '0');
  await tap('.az-counter');
  await page.waitForSelector('.tasbih[data-look="jade-night"]');
  assert.equal(await text('.tasbih .az-digits'), '0');
  assert.deepEqual(errors, []);
  console.log('Azkar swipe, text settings, progress, day change and independent tasbih passed');
} finally {
  await browser.close();
}
