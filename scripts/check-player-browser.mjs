// Browser regression against a running build. Requires network access to the
// real recordings. Uses the same PLAYWRIGHT_CORE, CHROME_PATH and BASE_URL
// environment variables as scripts/appstore/make-screenshots.mjs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: process.getuid?.() === 0 ? ['--no-sandbox'] : [],
});
try {
  const page = await b.newPage({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    locale: 'ru-RU',
  });
  page.setDefaultTimeout(9200);
  const errors = [];
  page.on('pageerror', (e) => {
    console.log(e.message.slice(0, 170));
    errors.push(e.message);
  });
  await page.addInitScript(() => {
    localStorage.setItem('reciter', 'merzhoev');
    localStorage.setItem(
      'player.last',
      JSON.stringify({ surah: 1, ayah: 1, reciter: 'merzhoev', done: false }),
    );
    window.media = new Set();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      media.add(this);
      return play.apply(this, args);
    };
  });
  await page.route('**/v1/listens**', route => route.fulfill({ json: { counts: {}, day: '2026-12-29' } }));
  const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const days = [...new Set([1, 3, 5, new Date(today).getUTCDay() || 7])].sort();
  const meeting = {
    id: 'a'.repeat(32), title: 'Урок', topic: 'Учёба', speaker: 'Лектор', city: 'Назрань',
    address: 'Адрес встречи', place: 'Мечеть', description: 'Вход свободный', photo: '',
    time: 'isha', days, date: '', start: '2026-01-01', until: '2099-12-31',
  };
  await page.route('**/afisha/events', route => route.fulfill({ json: [meeting] }));
  // Для этого сценария пользователь включил все разделы, в том числе Афишу.
  await page.addInitScript(() => localStorage.setItem('profile.hiddenTabs', '[]'));
  await page.goto(process.env.BASE_URL ?? 'http://localhost:5292/', { timeout: 45000 });
  await page.waitForSelector('#launch', { state: 'detached' });
  const tab = (name) => page.locator('button.ios-tab-item[aria-label="' + name + '"]:visible').tap();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34 } });
  const touch = (type, pts) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })),
    });
  async function swipe(x, y, X, Y = y, cancel = false) {
    await touch('touchStart', [[x, y]]);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', [[x + ((X - x) * i) / 8, y + ((Y - y) * i) / 8]]);
      await page.waitForTimeout(17);
    }
    await touch(cancel ? 'touchCancel' : 'touchEnd', []);
    await page.waitForTimeout(360);
  }
  const section = async (root, labels) => {
    const tabs = page.locator(root + ' [role=tab]');
    await tabs.first().waitFor();
    assert.deepEqual(await tabs.allTextContents(), labels);
    const first = await tabs.first().boundingBox();
    assert.ok(first.x < 29 && first.width < 130);
    await tabs.first().tap();
    await page.waitForTimeout(350);
    for (const direction of [1, -1]) {
      for (let i = 1; i < labels.length; i++) {
        const x = direction === 1 ? 300 : 90;
        const lectures = root === '.pod-library';
        const panel = page.locator(root + ' [role=tabpanel]');
        const initial = await panel.boundingBox();
        let y = 302;
        // Horizontal tag lists own their touches. They may move as the catalogue changes.
        if (lectures && await page.evaluate(x => !!document.elementFromPoint(x, 302)?.closest('.pod-chips'), x)) {
          await swipe(x, y, x - direction * 126, y);
          assert.equal(await page.locator(root + ' [role=tab][aria-selected=true]').textContent(), labels[direction === 1 ? i - 1 : labels.length - i]);
          assert.equal((await panel.boundingBox()).x, initial.x);
          y = 450;
        }
        await touch('touchStart', [[x, y]]);
        for (let n = 1; n <= 6; n++) {
          await touch('touchMove', [[x - direction * n * 21, y + 5]]);
          await page.waitForTimeout(20);
        }
        if (lectures) {
          const shifted = await panel.boundingBox();
          assert.ok(Math.abs(shifted.x - initial.x + direction * 126) < 3, 'lecture panel should track the finger');
          const neighbor = page.locator('.pod-page-track [inert]');
          const beside = await neighbor.boundingBox();
          const track = await page.locator('.pod-page-track').boundingBox();
          assert.ok(Math.abs(beside.x - track.x - direction * track.width) < 1);
          assert.equal(beside.width, track.width);
          assert.ok(await neighbor.evaluate(n => n.innerText.trim().length > 0));
          assert.equal(await tabs.nth(direction === 1 ? i - 1 : labels.length - i).getAttribute('aria-selected'), 'true');
        }
        await touch('touchEnd', []);
        const label = labels[direction === 1 ? i : labels.length - 1 - i];
        const current = page.locator(root + ' [role=tab][aria-selected=true]');
        await current.filter({ hasText: label }).waitFor();
        assert.equal(await current.textContent(), label);
        if (lectures) {
          assert.ok(Math.abs((await panel.boundingBox()).x - initial.x) < 1);
          assert.equal(await page.locator('.pod-page-track [inert]').count(), 0);
          assert.equal(await panel.evaluate(el => el.getAnimations().length), 0, 'no second entrance on release');
        } else assert.ok(await panel.evaluate((el, d) => el.getAnimations().some(a => {
          const start = a.effect.getKeyframes()[0].transform;
          return start && new DOMMatrix(start).m41 * d > 10;
        }), direction), 'panel should slide in from the selected side');
        await page.waitForTimeout(360);
        const line = await page.locator(root + ' .section-tabs > span').boundingBox();
        assert.ok(Math.abs(line.x - (await current.boundingBox()).x) < 1);
      }
    }
  };
  await tab('Лекции');
  await section('.pod-library', ['Главная', 'Тренды', 'Новинки', 'Темы', 'Авторы']);
  // Drag the tab bar itself. A reversal or a system cancellation must preserve Home.
  const marker = page.locator('.pod-library .section-tabs > span');
  const bar = await page.locator('.pod-library .section-tabs').boundingBox();
  const top = bar.y + bar.height / 2;
  const atHome = (await marker.boundingBox()).x;
  for (const cancel of [false, true]) {
    await touch('touchStart', [[290, top]]);
    await touch('touchMove', [[160, top]]);
    await page.locator('.pod-incoming .pod-periods').waitFor();
    assert.ok((await marker.boundingBox()).x > atHome + 10);
    if (!cancel) await touch('touchMove', [[268, top]]);
    await touch(cancel ? 'touchCancel' : 'touchEnd', []);
    await page.locator('.pod-incoming').waitFor({state:'detached'});
    assert.equal(await page.locator('.pod-library [aria-selected=true]').textContent(), 'Главная');
    assert.ok(Math.abs((await marker.boundingBox()).x - atHome) < 1);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.pod-library [role=tab]').first().press('ArrowRight');
  assert.equal(await page.locator('.pod-library [aria-selected=true]').textContent(), 'Тренды');
  assert.equal(await page.locator('.pod-library [role=tabpanel]').evaluate(e => e.getAnimations().length), 0);
  await page.locator('.pod-library [role=tab]').first().tap();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await tab('Афиша');
  await section('.af', ['Все лекции', 'Сегодня']);
  const meetingCard = page.locator('.af-card');
  for (const tab of await page.locator('.af [role=tab]').all()) {
    await tab.tap();
    await meetingCard.waitFor();
    const date = page.locator('.af-day time');
    assert.equal(await date.getAttribute('datetime'), today);
    assert.ok((await page.locator('.af-month').textContent()).includes(today.slice(0, 4)));
    assert.ok(await meetingCard.evaluate(el =>
      el.closest('.af-group').querySelector('time').getBoundingClientRect().right <= el.getBoundingClientRect().left));
    assert.equal(await meetingCard.locator('.af-week').textContent(),
      days.map(day => ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][day - 1]).join(', '));
    const text = await meetingCard.innerText();
    for (const value of [meeting.address, meeting.description, meeting.place, meeting.city,
      meeting.speaker, meeting.topic, meeting.title, 'После Иша-намаза']) assert.ok(text.includes(value));
  }
  console.log('Section order, alignment and directional transitions OK');
  await tab('Плеер');
  const screen = page.locator('.dusk:visible');
  await screen.locator('.dusk-play').waitFor();
  const mode = async (i) => {
    await screen.locator('.dusk-switch button').nth(i).tap();
    await page.waitForTimeout(380);
  };
  const check = async (i) => {
    assert.equal(await screen.getAttribute('data-lectures'), String(!!i));
    assert.equal(await page.locator('.ios-tab-item[aria-current=page]').getAttribute('aria-label'), 'Плеер');
  };
  const fits = async () => {
    const nav = await page.locator('nav:has(.ios-tab-item)').boundingBox();
    const row = await screen.locator('.dusk-page[aria-hidden=false] .dusk-tools').boundingBox();
    assert.ok(row.y + row.height <= nav.y - 8);
    assert.equal(await screen.locator('header').count(), 0);
  };
  const live = async () =>
    page.waitForFunction(
      () => [...media].filter((m) => !m.paused && !m.ended && m.currentTime > 0).length === 1,
      null,
      { timeout: 24000 },
    );
  const remember = () =>
    page.evaluate(() => {
      window.current = [...media].find((m) => !m.paused && !m.ended);
      window.time = current.currentTime;
      window.source = current.currentSrc;
      window.card = navigator.mediaSession?.metadata?.title;
    });
  const same = async (paused = false) =>
    assert.ok(
      await page.evaluate((p) => {
        const sound = [...media].filter((m) => !m.paused && !m.ended);
        return (
          sound.length === (p ? 0 : 1) &&
          current.paused === p &&
          current.currentSrc === source &&
          navigator.mediaSession?.metadata?.title === card &&
          (p
            ? Math.abs(current.currentTime - time) < 0.1
            : current.currentTime > time && current.currentTime - time < 10)
        );
      }, paused),
    );
  await page.waitForTimeout(450);
  await fits();
  // Test the position while the finger is still down, not only the final mode.
  const hero = screen.locator('.dusk-page[aria-hidden=false] .dusk-hero');
  const left = (await hero.boundingBox()).x;
  await touch('touchStart', [[320, 205]]);
  await touch('touchMove', [[224, 206]]);
  await page.waitForTimeout(120);
  assert.ok(Math.abs((await hero.boundingBox()).x - left) < 1, 'player must stay still while touching');
  await touch('touchCancel', []);
  await screen.locator('.dusk-page[aria-hidden=true] .dusk-hero').waitFor({ state: 'detached' });
  await check(0);
  assert.ok(Math.abs((await hero.boundingBox()).x - left) < 1);
  const picker = screen.locator('.dusk-names button').first();
  const sheet = page.locator('.dusk-sheet');
  for (const button of await screen.locator('.dusk-names button').all()) {
    const box = await button.boundingBox();
    await swipe(235, box.y + box.height / 2, 84);
    await check(1);
    await fits();
    assert.equal(await sheet.count(), 0);
    const play = await screen.locator('.dusk-play').boundingBox();
    await swipe(193, play.y + play.height / 2, 333);
    await check(0);
    assert.equal(await page.evaluate(() => media.size), 0);
  }
  await picker.tap();
  await sheet.waitFor();
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });
  assert.ok(await picker.evaluate((el) => document.activeElement === el));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mode(1);
  await check(1);
  assert.equal(await screen.evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
  await mode(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('Swipes over buttons, cancellation, focus return and reduced motion OK');
  await swipe(320, 222, 271);
  await check(0);
  await swipe(373, 214, 43);
  await check(0);
  await swipe(280, 222, 230);
  await check(1);
  const bounds = await screen.locator('.dusk-wave input').boundingBox();
  await swipe(60, bounds.y + 17, 314);
  await check(1);
  assert.ok(Number(await screen.locator('.dusk-wave input').inputValue()) > 100);
  await swipe(54, 200, 324);
  await check(0);
  await screen.locator('.dusk-play').tap();
  await live();
  await remember();
  await swipe(320, 222, 80);
  await check(1);
  await same();
  await swipe(65, 185, 334);
  await check(0);
  await same();
  console.log('Quran kept playing in both directions');
  await tab('Лекции');
  assert.equal(await page.locator('.pod-current').count(), 0);
  const title = await page.locator('.pod-home .pod-result strong').nth(2).textContent();
  await page.locator('.pod-home .pod-result').nth(2).tap();
  await screen.locator('.dusk-details[data-single=true]').waitFor();
  await live();
  await remember();
  await swipe(68, 208, 328);
  await check(0);
  await same();
  await swipe(322, 222, 82);
  await check(1);
  await same();
  await screen.locator('.dusk-play').tap();
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    window.time = current.currentTime;
  });
  await mode(0);
  await mode(1);
  await same(true);
  await tab('Лекции');
  const pinned = page.locator('.pod-current');
  await pinned.waitFor({ timeout: 2300 });
  const mini = page.locator('.mini-player');
  await page.waitForFunction(() => document.querySelector('.mini-player')?.getAttribute('aria-hidden') === 'true',
    null, { timeout: 3000 });
  const catalog = page.locator('[data-tab-scroller="podcasts"]');
  await page.setViewportSize({width:393,height:500});
  await catalog.evaluate(el => { el.scrollTop = 520; });
  await page.waitForFunction(() => document.querySelector('.mini-player')?.getAttribute('aria-hidden') === null);
  await page.setViewportSize({width:393,height:852});
  await catalog.evaluate(el => { el.scrollTop = 0; });
  await page.waitForFunction(() => document.querySelector('.mini-player')?.getAttribute('aria-hidden') === 'true');
  const menu = await pinned.locator('.pod-options').boundingBox();
  const playButton = await pinned.locator('.pod-resume').boundingBox();
  const label = await pinned.locator('.pod-return').boundingBox();
  assert.ok(menu.x + menu.width <= label.x && label.x + label.width <= playButton.x,
    'Cover actions, title and playback must not overlap');
  assert.ok([menu, label, playButton].every(box => box.width >= 44 && box.height >= 44));
  assert.equal(await pinned.locator('strong').textContent(), title);
  assert.ok((await pinned.boundingBox()).height <= 86, 'Current lecture should fit in a compact row');
  assert.match(await pinned.locator('small').textContent(), /Продолжить с/);
  assert.ok(await pinned.locator('.pod-ring').evaluate(el => {
    const arc = el.querySelector('circle:last-child');
    const percent = parseFloat(arc.getAttribute('stroke-dasharray'));
    return arc.getAttribute('pathLength') === '100' &&
      Math.abs(percent * current.duration / 100 - window.time) < 0.2;
  }));
  await pinned.locator('.pod-options').tap();
  await page.locator('.pod-sheet[open] button[aria-label="Закрыть"]').tap();
  assert.ok(!(await page.locator('.pod-home .pod-result strong').allTextContents()).includes(title));
  await page.locator('.pod-library [role=tab]').nth(1).tap();
  assert.equal(await pinned.count(), 0);
  assert.equal(await mini.getAttribute('aria-hidden'), null);
  await page.locator('.pod-library [role=tab]').first().tap();
  await pinned.locator('strong').tap();
  await same(true);
  console.log('Lecture kept playing, pause and mode taps preserve session');
  await screen.getByLabel('Вперёд на 10 секунд').tap();
  assert.ok(await page.evaluate(() => current.currentTime >= time + 9));
  await screen.getByText('Скачать', { exact: true }).tap();
  await screen.getByText('Скачано', { exact: true }).waitFor({ timeout: 35000 });
  console.log('Downloaded OK');
  await page.reload();
  await page.waitForSelector('#launch', { state: 'detached' });
  await tab('Плеер');
  await screen.getByText('Скачано', { exact: true }).waitFor();
  await page.context().setOffline(true);
  await screen.locator('.dusk-play').tap();
  await live();
  assert.ok(
    await page.evaluate(() =>
      [...media].some((el) => !el.paused && el.currentSrc.startsWith('blob:') && el.currentTime >= 9),
    ),
  );
  console.log('Offline resume OK');
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
