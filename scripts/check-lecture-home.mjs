// Run against the production bundle with a local, synthetic listening history.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  const page = await browser.newPage({ isMobile:true, hasTouch:true, viewport:{width:393,height:852},
    deviceScaleFactor:2, locale:'ru-RU', serviceWorkers:'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(25000);
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:48,bottom:26}});
  await page.addInitScript(() => {
    localStorage.theme = 'titan';
    if (sessionStorage.finished) {
      const data = JSON.parse(localStorage.getItem('podcasts.v1'));
      data.log[data.active].done = true;
      localStorage.setItem('podcasts.v1',JSON.stringify(data));
    }
    if (localStorage.getItem('lectures.interests.v1')) return;
    const active = 'sira-dzeytov/A_JqmFWJO7Q';
    localStorage.setItem('podcasts.v1', JSON.stringify({
      active, recent:{}, speed:1, log:{[active]:{seconds:1032,done:false}},
    }));
    const history = Object.fromEntries(['A_JqmFWJO7Q','ZsLyDSuz9SY','stPspC8x0bI','CSEy4F_A__E','2aL9V1nG6dI']
      .map((id,i) => [id,{at:Date.now(),seconds:120,done:i>0}]));
    localStorage.setItem('lectures.interests.v1',JSON.stringify({ history,hidden:[] }));
  });
  const open = async () => {
    await page.locator('#launch').waitFor({state:'detached'});
    await page.locator('.ios-tab-item[aria-label="Лекции"]:visible').tap();
    await page.locator('.pod-home .pod-result').first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(550);
  };
  const shot = async name => {
    if (!process.env.PROOF_DIR) return;
    await page.waitForTimeout(650);
    await page.screenshot({path:process.env.PROOF_DIR+'/'+name+'.png'});
  };
  const picks = () => page.locator('.pod-home .pod-result strong').allTextContents();
  const button = name => page.getByRole('button',{name,exact:true});
  const tab = name => page.getByRole('tab',{name,exact:true}).tap();
  await page.goto(base.href);
  await open();
  assert.deepEqual(await page.locator('.pod-library [role=tab]').allTextContents(),
    ['Главная','Тренды','Новинки','Темы','Авторы']);
  assert.match(await page.locator('.pod-current small').innerText(),/17:12/);
  const usual = await picks();
  const menu = index => page.locator('.pod-home .pod-recording .pod-options').nth(index).tap();
  const close = () => page.locator('.pod-sheet[open] button[aria-label="Закрыть"]').tap();
  assert.equal(usual.length, 23);
  assert.equal(await page.locator('.pod-home .pod-feed .pod-recording').count(), usual.length);
  const covers = await page.locator('.pod-home .pod-preview img').evaluateAll(images => images.map(i => i.src));
  assert.equal(new Set(covers).size, usual.length);
  assert.doesNotMatch(await page.locator('.pod-home').innerText(), /Для вас|Сменить|Обновить рекомендации/i);
  const layout = () => page.locator('.pod-feed .pod-recording').first().evaluate(row =>
    ['.pod-preview','.pod-caption','.pod-options'].map(sel => {
      const rect = row.querySelector(sel).getBoundingClientRect();
      return [rect.x, rect.width];
    }));
  const homeLayout = await layout();
  console.log('Home',usual.length,'recommendations');
  await shot('home');
  assert.deepEqual(usual.slice(0,3),['Намаз','Как нам жить с Кораном','Са’ад ибн Муаз. Часть 1']);
  await page.locator('.pod-home .pod-result').last().scrollIntoViewIfNeeded();
  assert.deepEqual(await picks(), usual);
  await page.locator('.pod-home .pod-result').first().scrollIntoViewIfNeeded();
  await page.locator('[data-tab-scroller="podcasts"]').evaluate(el => { el.scrollTop = 0; });
  await tab('Новинки');
  const titles = page.locator('.pod-feed .pod-result strong');
  await titles.first().waitFor();
  assert.equal(await titles.count(),47);
  assert.equal(await titles.first().innerText(),'Са’ад ибн Муаз. Часть 1');
  assert.doesNotMatch(await page.locator('.pod-library').innerText(),/Лекции · 47|Сначала новые|Лекции\s*›\s*Новинки/);
  await page.waitForTimeout(400);
  assert.deepEqual(await layout(),homeLayout);
  await page.locator('.pod-chips').getByText('Намаз',{exact:true}).tap();
  await page.locator('.pod-hits .pod-result').first().waitFor();
  await button('Все').tap();
  await titles.first().waitFor();
  assert.equal(await titles.count(),47);
  await tab('Главная');
  await menu(0);
  await button('Обновить рекомендации').tap();
  assert.notDeepEqual(await picks(),usual);
  await page.locator('.pod-chips button').nth(1).tap();
  assert.equal((await picks()).length,4);
  await button('Все темы').tap();
  const hide = (await picks())[0];
  await menu(0);
  await button('Скрыть из рекомендаций').tap();
  assert.ok(!(await picks()).includes(hide));
  await button('Вернуть').tap();
  assert.equal((await picks())[0],hide);
  await menu(0);
  await button('Как подобраны лекции').tap();
  await page.locator('.pod-rules').waitFor();
  await page.locator('.pod-sheet[open] button[aria-label="Закрыть"]').tap();
  await page.evaluate(()=>{
    const key = 'lectures.interests.v1';
    const data = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key,JSON.stringify({...data,visit:{day:'previous',days:2}}));
  });
  await page.reload();
  await open();
  assert.deepEqual((await picks()).slice(0,2),usual.slice(0,2));
  await menu(2);
  await page.locator('.pod-sheet[open]').getByText('Новый автор',{exact:true}).waitFor();
  await close();
  assert.deepEqual((await picks()).sort(),usual.slice().sort());
  assert.notEqual((await picks())[2],usual[2]);

  for (const width of [320,360,430]) {
    await page.setViewportSize({width,height:740});
    await page.waitForTimeout(200);
    assert.ok(await page.locator('.pod-home .pod-recording').evaluateAll(rows =>
      rows.every(row => row.scrollWidth <= row.clientWidth && row.getBoundingClientRect().right <= innerWidth)));
    assert.ok(await page.locator('.pod-library .section-tabs').evaluate(el => el.scrollWidth <= el.clientWidth),
      'overflow at '+width);
  }
  await page.context().setOffline(true);
  await page.locator('.pod-empty').waitFor();
  await page.context().setOffline(false);
  await page.locator('.pod-home .pod-result').first().waitFor();
  // Write completion at launch, after the old page's pagehide progress save.
  await page.evaluate(()=>{ sessionStorage.finished = '1'; });
  await page.reload();
  await open();
  assert.equal((await picks())[0],'Вождь курайшитов');
  assert.equal((await picks()).filter(t=>t==='Вождь курайшитов').length,1);
  assert.deepEqual(errors,[]);
  console.log('PASS history, filters, 47 newest-first, refresh, hide/undo, discovery, offline, next lesson, 320–430 px');
} finally { await browser.close(); }
