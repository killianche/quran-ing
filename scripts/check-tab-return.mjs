// Chromium with Capacitor's tab bar bridge and delayed WKWebView safe area updates.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true,
    hasTouch: true, locale: 'ru-RU', serviceWorkers: 'block' });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  const events = Array.from({length:12}, (_,i)=>({
    id:i.toString(16).padStart(32,'a'),title:'Занятие '+i,topic:'Учёба',speaker:'Лектор',city:'Назрань',
    address:'Адрес',place:'Зал',description:'',photo:'',time:'isha',days:[1,3,5],
    date:'',start:'2026-01-01',until:'2099-12-31',
  }));
  await page.route('**/afisha/events', r=>r.fulfill({json:events}));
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
      PluginHeaders: [
        plugin('Haptics',['impact','vibrate','notification','selectionStart','selectionChanged','selectionEnd']),
        plugin('App',['addListener','getState']),plugin('ScreenOrientation',['lock','addListener','unlock']),plugin('Device',['getInfo']),
        plugin('TabBarOffset',['apply']), plugin('TabBar',['show','hide','setTabs','setColors','selectTabById','addListener'])],
      nativeCallback(_, method, options, fn) {
        if (options.eventName === 'tabSelected') window.chooseTab = id => fn({id});
      },
      async nativePromise(plugin, method, options) {
        if (method === 'getInfo') return { osVersion:'26.1' };
        if (method === 'show' || method === 'hide') {
          (window.mounts ??= []).push(method);
        }
        if (method === 'show' || method === 'hide' || (plugin === 'TabBarOffset' && options.covered != null)) {
          const visible = method === 'show' || options?.covered === false;
          setTimeout(async () => {
            await window.simulateInset(visible ? 94 : 34);
            window.barVisible = visible;
          }, visible ? (window.showDelay ?? 125) : 10);
        }
      },
    };
  });
  // Для этого сценария пользователь включил все разделы, в том числе Афишу.
  await page.addInitScript(() => localStorage.setItem('profile.hiddenTabs', '[]'));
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
  const preview = page.locator('nav[aria-label="Разделы"][inert][aria-hidden=true]');
  const checkBackground = async () => {
    assert.equal(await preview.count(), 1, 'Одна неактивная панель на странице под окном или подэкраном');
    const box = await preview.boundingBox();
    assert.ok(box && Math.abs(box.y - 758) < 1, 'Положение панели при перекрытии');
  };
  // В плеере лекций список «Уроки» закрывается кнопкой и жестом.
  await page.evaluate(() => window.chooseTab('player'));
  const modes = page.getByRole('group', { name: 'Режим плеера' });
  await modes.getByRole('button', { name: 'Лекции' }).tap();
  const lessons = page.locator('.dusk-page[aria-hidden=false] .dusk-list');
  await lessons.waitFor();
  await page.waitForTimeout(500);
  for (const method of ['кнопка', 'свайп']) {
    const before = await lessons.boundingBox();
    await lessons.tap();
    await bar(false);
    const dialog = page.getByRole('dialog', { name: 'Уроки' });
    await dialog.waitFor();
    await page.waitForTimeout(500);
    await checkBackground();
    if (method === 'кнопка') await dialog.getByRole('button', { name: 'Закрыть' }).tap();
    else await drag(170, (await dialog.boundingBox()).y + 10, 0, 360);
    await bar(true);
    await page.waitForTimeout(500);
    assert.deepEqual(await lessons.boundingBox(), before, 'Уроки · ' + method);
    assert.equal(await preview.count(), 0);
    console.log('Уроки OK', method);
  }
  await modes.getByRole('button', { name: 'Коран' }).tap();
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
    await checkBackground();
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
  const settle = () => page.waitForTimeout(430);
  const select = async id => { await page.evaluate(id => window.chooseTab(id), id); await settle(); };
  const tap = selector => page.locator(selector).first().tap();
  const action = label => page.getByRole('button',{name:label,exact:true}).first().tap();
  const back = () => drag(3,355,309,0);
  const close = () => tap('.ink-sheet button[aria-label="Закрыть"]');
  const scroller = id => page.locator('[data-tab-scroller="'+id+'"]');
  const bottom = async id => {
    await scroller(id).evaluate(el => { el.scrollTop = el.scrollHeight; });
    await settle();
  };
  // Sample the live background during the gesture, including the frames
  // between the plugin response and the change to WebKit's safe area.
  async function check(label, id, enter, leave = back) {
    console.log('Testing', label);
    await scroller(id).evaluate(el => {
      const marker = el.querySelector('.az-day,.dusk-names,[data-surah="114"]');
      window.samples = [];
      window.tracking = true;
      function measure() {
        const player = document.querySelector('[data-tab-chrome] .mini-player');
        window.samples.push([el.scrollTop, el.scrollHeight, marker?.getBoundingClientRect().top ?? 0,
          player ? parseFloat(getComputedStyle(player).bottom) : 0]);
        if (window.tracking) requestAnimationFrame(measure);
      }
      measure();
    });
    await enter();
    await bar(false);
    await settle();
    await checkBackground();
    if (await page.locator('#global-error-overlay').count()) throw new Error(await page.locator('#global-error-overlay').innerText());
    await leave();
    await bar(true);
    await settle();
    const deltas = await page.evaluate(() => {
      window.tracking = false;
      return window.samples[0].map((_,i) => {
        const values = window.samples.map(row => row[i]);
        return Math.round((Math.max(...values) - Math.min(...values)) * 100)/100;
      });
    });
    // First reading adds recents above the list. Test the selected row on screen
    // instead of expecting the absolute scroll offset to remain unchanged.
    if (label === 'Коран · первое чтение') {
      assert.ok(deltas[1] > 0 && deltas[0] > 0);
      results[label] = [0,...deltas.slice(2)];
    } else results[label] = [0,...deltas];
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--tab-inset-held')), '');
    console.log(label, 'scrollTop/height/marker/mini', deltas);
  }
  await select('azkar');
  await check('Вечерние','azkar',()=>tap('[data-period=evening]'));
  await check('Тасбих','azkar',()=>tap('.az-counter'),()=>action('Назад'));
  await select('quran');
  for (const name of ['Закладки','Намаз','Аккаунт']) {
    await check(name,'quran',()=>action(name),()=>action('Назад'));
  }
  for (const [parent, child] of [['Намаз','Кибла'],['Аккаунт','Политика конфиденциальности'],['Аккаунт','Условия использования']]) {
    await check(child,'quran',async () => {
      await action(parent);
      await settle();
      await page.getByText(child,{exact:true}).or(page.getByRole('button',{name:child,exact:true})).first().tap();
    },async () => {
      await action('Назад');
      await settle();
      await action('Назад');
    });
  }
  await bottom('quran');
  await check('Коран · первое чтение','quran',()=>tap('[aria-label^="114. "]'));
  await bottom('quran');
  await check('Коран · сура','quran',()=>tap('[aria-label^="114. "]'));
  await check('Коран · оформление','quran',()=>action('Оформление'),close);
  await select('podcasts');
  await bottom('podcasts');
  await check('Лекции · действия','podcasts',()=>page.locator('.pod-options').last().tap(),
    ()=>tap('.pod-sheet[open] button[aria-label="Закрыть"]'));
  await select('afisha');
  await bottom('afisha');
  await check('Афиша · карточка','afisha',()=>page.locator('.af-card').last().tap(),
    ()=>tap('.af-close'));
  await check('Афиша · редактор','afisha',()=>action('Управление афишей'),()=>tap('#logout'));
  await select('player');
  await tap('.dusk-page[aria-hidden=false] .dusk-names button:last-child');
  await page.getByRole('radio',{name:/Иса Барахоев/}).tap();
  await settle();
  await tap('.dusk-play');
  await page.waitForFunction(() => document.querySelector('[data-tab-chrome] .mini-player'));
  await select('azkar');
  await page.evaluate(() => { window.showDelay = 810; });
  await check('Азкары · мини-плеер','azkar',()=>tap('[data-period=morning]'));
  await select('quran');
  await bottom('quran');
  await check('Коран · мини-плеер','quran',()=>action('Закладки'),()=>action('Назад'));
  await check('Намаз · мини-плеер','quran',()=>action('Намаз'),async () => {
    assert.equal(await page.getByRole('region',{name:'Звучит сейчас'}).count(), 1);
    await action('Назад');
  });
  await check('Чтение · мини-плеер','quran',()=>tap('[aria-label^="114. "]'));
  assert.equal(await page.locator('#global-error-overlay').count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(await page.evaluate(() => window.mounts), ['show']);
  assert.equal(await preview.count(), 0);
  console.log(results);
  for (const [label, positions] of Object.entries(results))
    assert.ok(Math.max(...positions) - Math.min(...positions) < 1, label);
} finally {
  await browser.close();
}
