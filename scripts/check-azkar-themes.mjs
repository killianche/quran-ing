// Run against a local Vite preview. No external data required.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { join } from 'node:path';

const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = process.env.WEBKIT_PATH
  ? await pw.webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await pw.chromium.launch({ executablePath: process.env.CHROME_PATH, chromiumSandbox: true });
const dest = process.env.CAPTURE_DIR;
const size = {width:393,height:852};
try {
  const page = await browser.newPage({ viewport:size, isMobile:true, hasTouch:true, serviceWorkers:'block',
    deviceScaleFactor:dest ? 2 : 1 });
  page.setDefaultTimeout(18000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.goto(base.href, {timeout:40000});
  await page.locator('#launch').waitFor({state:'detached'});
  const wait = ms => page.waitForTimeout(ms);
  const tap = async s => {await page.locator(s).first().tap();await wait(440)};
  await tap('nav [aria-label="Азкары"]');
  await tap('[data-period=morning]');
  const deck = page.locator('.azkar-carousel');
  const card = page.locator('[data-azkar-card][aria-current]');
  const move = async i => {
    await deck.evaluate((el,index) => el.scrollLeft = (index-1)*el.clientWidth,i);
    await page.locator('.reader-title small').filter({hasText:new RegExp('^'+i+' из 17$')}).waitFor({state:'attached'});
    await wait(350);
  };
  await move(10);
  assert.equal(await card.getAttribute('data-azkar-card'),'azkar-016');
  await page.evaluate(()=>document.fonts.ready);
  const shot = async name=>{ if(dest) await page.screenshot({path:join(dest,name+'.png')}) };
  await shot('initial');
  assert.equal(await page.locator('.az-strand').count()>0,true);
  const themes = {suzani:'Сюзане',light:'Светлая',tide:'Прилив',carpet:'Ковёр',titan:'Титан',
    aurora:'Бежевая', dark:'Тёмная', aurora2:'Аврора 2', cosmos:'Космос', pixels:'Пиксели',
    tokyo:'Токио', neon:'Неон', grove:'Чаща', saf:'Ряды'};
  const content = () => card.locator('.az-copy [lang=ar],.az-copy > p').allTextContents();
  const text = await content();
  const style = async id => {
    await tap('.reader-head [aria-label="Оформление"]');
    assert.equal(await page.locator('.ink-themes button').count(),Object.keys(themes).length);
    await page.locator('.ink-themes [aria-label="'+themes[id]+'"]').tap();
    await page.locator('.az-reader[data-az-theme="'+id+'"]').waitFor();
    await page.locator('.ink-close').first().tap();
    await page.locator('.ink-themes').waitFor({state:'detached'});
    await wait(220);
  };
  const inspect = async () => page.evaluate(() => {
    const controls = [...document.querySelectorAll('.reader-head button,.az-controls button')];
    const card = document.querySelector('[data-azkar-card][aria-current]');
    const bad = controls.filter(el=>{
      const r = el.getBoundingClientRect();
      return r.left<-.5||r.right>innerWidth+.5||r.width<43.9||r.height<43.9||
        !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }).map(el=>el.className);
    const listen = document.querySelector('.az-controls .az-listen');
    if (listen) {
      const box = listen.getBoundingClientRect();
      if (box.width > 56 || box.height > 56 || listen.children.length !== 1 ||
          listen.textContent.trim() || !listen.getAttribute('aria-label')) {
        bad.push('audio button: ' + [box.width,box.height].join(','));
      }
    }
    if (document.querySelector('.az-controls :is(.az-wave, [role="slider"], input[type="range"])')) {
      bad.push('audio track');
    }
    const mark = document.querySelector('.az-controls .az-mark');
    const {left, top, right, bottom, width, height} = mark.getBoundingClientRect();
    // Measure the actual digits, dots and checkmark. The completion pulse
    // deliberately extends beyond the button and contributes to scrollWidth.
    const clipped = [...mark.children].some(child => {
      const r = child.getBoundingClientRect();
      return r.left < left-1 || r.right > right+1 || r.top < top-1 || r.bottom > bottom+1;
    });
    if (width > 100 || height > 100 || Math.abs(left + width / 2 - innerWidth / 2) > 1 ||
        clipped || !mark.getAttribute('aria-label')) {
      bad.push('repeat button: ' + [left,width,height].join(','));
    }
    return [card.scrollWidth-card.clientWidth,bad,card.scrollHeight-card.clientHeight];
  });
  for(const key of Object.keys(themes)){
    if(key!=='suzani') await style(key);
    assert.equal(await page.locator('.az-controls .az-listen > svg').count(),1);
    assert.equal(await page.locator('.reader-scale i').count(),17);
    assert.equal(await page.locator('.reader-scale i:nth-child(10)[data-current]').count(),1);
    assert.deepEqual(await content(),text);
    const result=await inspect();
    console.log(key,JSON.stringify(result));
    await shot(key);
    if(process.env.PREVIEW_ONLY)continue;
    assert.deepEqual(result.slice(0,2),[0,[]]);
    await page.setViewportSize({width:320,height:640});
    await wait(190);
    assert.deepEqual((await inspect()).slice(0,2),[0,[]],key+' small');
    await page.setViewportSize(size);
    await wait(220);
  }
  if(!process.env.PREVIEW_ONLY) {
    await style('light');
    await tap('.az-mark');
    assert.equal(await page.locator('.az-total').textContent(),'1/3');
    assert.equal(await page.locator('.az-beads i[data-filled=true]').count(),1);
    await tap('.az-source-btn');
    assert.match(await page.locator('.ink-sheet').innerText(),/Источник[\s\S]{15}/i);
    await shot('source');
    await tap('.ink-close');
    if(!process.env.WEBKIT_PATH) {
      await tap('.az-listen');
      await page.locator('.az-listen[aria-label="Пауза"]').waitFor();
      assert.deepEqual((await inspect()).slice(0,2),[0,[]],'audio');
      await shot('play');
      await tap('.az-speed');
      await tap('.az-listen');
    }
    await style('titan');
    if (!process.env.WEBKIT_PATH) {
      const listen = page.locator('.az-listen');
      const before = await listen.boundingBox();
      await tap('.az-listen');
      await page.locator('.az-listen[aria-label="Пауза"]').waitFor();
      assert.deepEqual(await listen.boundingBox(), before, 'Play and pause share the same button');
      assert.deepEqual((await inspect()).slice(0,2),[0,[]],'titan audio');
      await shot('titan-playing');
      await tap('.az-listen');
      assert.equal(await listen.getAttribute('aria-label'),'Слушать азкар');
    }
    assert.equal(await page.locator('.az-total').textContent(),'1/3');
    await move(2);
    assert.equal(await page.locator('.az-mark .az-beads i').count(),10);
    await page.setViewportSize({width:320,height:640});
    await wait(350);
    assert.deepEqual((await inspect()).slice(0,2),[0,[]],'ten');
    await shot('ten');
    await style('carpet');
    await move(1);
    await shot('long');
    await card.evaluate(el=>el.scrollTop=el.scrollHeight);
    await wait(350);
    await shot('end');
    await move(14);
    assert.ok(await card.locator('.az-surah [lang=ar]').count());
    assert.deepEqual((await inspect()).slice(0,2),[0,[]],'surah');
    await shot('surah');
    assert.deepEqual((await inspect()).slice(0,2),[0,[]],'long');
    await page.setViewportSize({width:768,height:1024});
    await wait(420);
    await style('suzani');
    await move(10);
    await shot('tablet');
    assert.deepEqual((await inspect()).slice(0,2),[0,[]],'tablet');
    console.log('PASS: count, source, long text, tablet'+(process.env.WEBKIT_PATH?'':' and audio'));
    await tap('.reader-head [aria-label="Оформление"]');
    await page.locator('.reading-choices label').nth(1).tap();
    await tap('.ink-close');
    assert.equal(await page.locator('.reader-background').getAttribute('data-variant'),'2');
    await tap('.reader-head [aria-label="Назад"]');
    await tap('[data-period=evening]');
    await page.locator('.reader-title').filter({hasText:'Вечерние'}).waitFor();
    assert.equal(await page.locator('.reader-background').getAttribute('data-variant'),'2');
    assert.equal(await page.locator('.reader-scale i').count(),17);
    // Navigation briefly suppresses taps until the reader takes focus.
    await page.locator('.az-mark').tap({trial:true});
    assert.deepEqual((await inspect()).slice(0,2),[0,[]],'evening');
    await shot('evening');
    console.log('PASS: evening reading with second background');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close() }
