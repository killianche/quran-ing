// Chromium with Capacitor's tab bar bridge and delayed WKWebView safe area updates.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true,
    hasTouch: true, locale: 'ru-RU', serviceWorkers: 'block' });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  const cdp = await page.context().newCDPSession(page);
  const inset = bottom => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom } });
  await inset(34);
  await page.exposeFunction('simulateInset', inset);
  await page.addInitScript(() => {
    localStorage.setItem('theme','titan');
    localStorage.setItem('reciter','merzhoev');
    localStorage.setItem('player.last',JSON.stringify({surah:71,ayah:1,reciter:'merzhoev',done:false}));
    window.webkit = { messageHandlers: { bridge: {} } };
    const plugin = (name, methods) => ({name, methods: [...methods,'removeListener'].map(name =>
      ({name, rtype: name === 'addListener' ? 'callback' : 'promise'}))});
    window.Capacitor = {
      PluginHeaders: [plugin('App',['addListener','getState']),plugin('ScreenOrientation',['lock','addListener','unlock']),plugin('Device',['getInfo']),
        plugin('TabBar',['show','hide','setTabs','setColors','selectTabById','addListener'])],
      nativeCallback(_, method, options, fn) {
        if (options.eventName === 'tabSelected') window.chooseTab = id => fn({id});
      },
      async nativePromise(_, method) {
        if (method === 'getInfo') return { osVersion:'26.1' };
        if (method === 'show' || method === 'hide') {
          const visible = method === 'show';
          setTimeout(async () => {
            await window.simulateInset(visible ? 94 : 34);
            window.barVisible = visible;
          }, visible ? 125 : 10);
        }
      },
    };
  });
  await page.goto(base.href);
  await page.waitForSelector('#launch',{state:'detached'});
  const bar = visible => page.waitForFunction(value => window.barVisible === value, visible);
  await bar(true);
  const drag = async (x,y,dx,dy) => {
    for (let i=0; i<=8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{x:x+dx*i/8, y:y+dy*i/8, id:1}],
      });
      await page.waitForTimeout(18);
    }
    await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  };
  const results = {};
  for (const label of ['Суры','Чтец','Азкары']) {
    const azkar = label === 'Азкары';
    await page.evaluate(id => window.chooseTab(id), azkar ? 'azkar' : 'player');
    const target = page.locator(azkar ? '.az-day' : '.dusk-page[aria-hidden=false] .dusk-names');
    await target.waitFor();
    await page.waitForTimeout(500);
    const top = () => target.evaluate(el => el.getBoundingClientRect().top);
    const before = await top();
    if (azkar) await page.locator('[data-period=morning]').tap();
    else await target.locator('button').nth(label === 'Суры' ? 0 : 1).tap();
    await bar(false);
    await page.waitForTimeout(410);
    const hidden = await top();
    await target.evaluate(el => {
      window.positions = [];
      const sample = () => {
        window.positions.push(el.getBoundingClientRect().top);
        if (!window.barVisible) requestAnimationFrame(sample);
      };
      sample();
    });
    if (azkar) await drag(3, 355, 309, 0);
    else if (label === 'Чтец') {
      const box = await page.getByRole('dialog',{name:label}).boundingBox();
      await drag(183, box.y+14, 0, 186);
    }
    else await page.getByRole('dialog',{name:label}).getByRole('button',{name:'Закрыть',exact:true}).tap();
    await bar(true);
    await page.waitForTimeout(420);
    const frames = await page.evaluate(() => window.positions);
    results[label] = [before, hidden, Math.min(...frames), Math.max(...frames), await top()];
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--tab-inset-held')), '');
  }
  assert.deepEqual(errors, []);
  console.log(results);
  for (const [label, positions] of Object.entries(results))
    assert.ok(Math.max(...positions) - Math.min(...positions) < 1, label);
} finally {
  await browser.close();
}
