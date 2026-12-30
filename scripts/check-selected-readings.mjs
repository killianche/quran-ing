// Standard reciter flow with the packaged recording, no external network.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const engine = process.env.WEBKIT_PATH ? webkit : chromium;
const base = new URL(process.env.BASE_URL || 'http://localhost:4173');
const browser = await engine.launch({executablePath:process.env.WEBKIT_PATH || process.env.CHROME_PATH});
try {
  const page = await browser.newPage({isMobile:true, hasTouch:true, viewport:{width:393,height:852},
    locale:'ru-RU', deviceScaleFactor:2, serviceWorkers:'block'});
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.addInitScript(() => {
    localStorage.theme = 'titan';
    localStorage.reciter ||= 'merzhoev';
    localStorage['player.last'] ||= JSON.stringify({surah:71,ayah:1,reciter:'merzhoev',done:false});
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { window.track = this; return play.call(this); };
  });
  const tab = name => page.locator('button.ios-tab-item[aria-label="'+name+'"]:visible').tap();
  const open = async () => {
    await page.goto(base.href);
    await page.locator('#launch').waitFor({state:'detached'});
    await tab('Плеер');
    await page.waitForTimeout(460);
  };
  const capture = async name => {
    await page.waitForTimeout(400);
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS + '/' + name + '.png'});
  };
  if (engine === chromium) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:59,bottom:34}});
  }
  const screen = page.locator('.dusk-page[aria-hidden=false]');
  const names = screen.locator('.dusk-names button');
  const dialog = page.getByRole('dialog');
  const isa = dialog.getByRole('radio',{name:/Иса Барахоев/});
  const closed = () => dialog.waitFor({state:'detached'});
  await open();
  await names.last().tap();
  await isa.waitFor();
  assert.equal(await dialog.getByRole('radio').count(),8);
  assert.doesNotMatch(await dialog.innerText(), /Избранные чтения/);
  await isa.tap();
  await closed();
  assert.match(await names.first().innerText(), /Ас-Сафф[\s\S]*Аяты 10–13/);
  assert.equal(await page.evaluate(() => localStorage.reciter),'barakhoev');
  await names.last().tap();
  await isa.waitFor();
  assert.equal(await isa.getAttribute('aria-checked'),'true');
  await capture('01-reader');
  assert.ok((await isa.boundingBox()).height >= 44);
  await dialog.getByRole('button',{name:'Закрыть'}).tap();
  await closed();
  await names.first().tap();
  const item = dialog.getByRole('button',{name:/61\. Ас-Сафф, Аяты 10–13/});
  await item.waitFor();
  assert.equal(await dialog.locator('.picker-row').count(),1);
  await capture('02-surah');
  await item.tap();
  await closed();
  await page.waitForFunction(() => window.track?.currentTime > 0.4);
  const [src,duration] = await page.evaluate(() => [window.track.currentSrc,window.track.duration]);
  assert.equal(new URL(src).pathname, '/recitations/isa-37.m4a');
  assert.ok(Math.abs(duration-67.917)<0.15);
  await screen.getByRole('button',{name:'Вперёд на 10 секунд'}).tap();
  await page.waitForFunction(() => window.track.currentTime >= 10);
  await screen.locator('.dusk-play').tap();
  await page.waitForFunction(() => window.track.paused);
  await capture('03-player');
  await tab('Лекции');
  await page.locator('.pod-home .pod-result').first().waitFor();
  assert.equal(await page.locator('.isa-entry').count(),0);
  await open();
  assert.match(await names.last().innerText(),/Иса Барахоев/);
  await screen.locator('.dusk-play').tap();
  await page.waitForFunction(() => window.track?.currentTime > 0.2);
  await screen.locator('.dusk-play').tap();
  await names.last().tap();
  await dialog.getByRole('radio',{name:/Мержоев/}).tap();
  await closed();
  assert.equal(await page.evaluate(() => localStorage.reciter),'merzhoev');
  assert.doesNotMatch(await names.first().innerText(), /Аяты 10–13/);
  assert.deepEqual(errors,[]);
  console.log('PASS standard reciter selection, available excerpt, playback, seek, pause, reload and return');
} finally { await browser.close(); }
