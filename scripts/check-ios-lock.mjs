// UI/bridge regression. The player and remote control events are simulated.
// Only a real locked iPhone can verify background transport and audible output.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
  const page = await browser.newPage({isMobile:true, hasTouch:true, viewport:{width:393,height:852},serviceWorkers:'block'});
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route('**/*', r=>new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.addInitScript(()=>{
    localStorage.theme='titan';
    localStorage.reciter='barakhoev';
    localStorage['player.last']=JSON.stringify({surah:61,ayah:1,reciter:'barakhoev',done:false});
    window.log=[]; window.files=[];
    window.webkit={messageHandlers:{bridge:{}}};
    const plugin=(name,methods)=>({name, methods:[...methods,'removeListener'].map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))});
    window.Capacitor={
      PluginHeaders:[plugin('Filesystem',['writeFile','appendFile','deleteFile']),plugin('LockAudio',['control','addListener']),plugin('App',['addListener','getState']),
        plugin('Haptics',['impact','selectionChanged']),plugin('Device',['getInfo']),
        plugin('ScreenOrientation',['lock','unlock','addListener'])],
      nativeCallback(name,_,opts,fn){ if(name==='LockAudio')window.emitAudio=fn; },
      async nativePromise(name,_,o){
        if(name==='Filesystem') {
          window.files.push([_,o.path,o.data && atob(o.data).length]);
          return {uri:'file:///Library/Caches/'+o.path};
        }
        if(name==='Device')return {osVersion:'18'};
        if(name!=='LockAudio')return;
        window.log.push(o);
        if(o.action==='start') {
          window.emitAudio({id:o.id,kind:'ready',time:o.time,duration:360});
          window.emitAudio({id:o.id,kind:'playing',time:o.time,duration:360});
        }
        if(o.action==='pause')window.emitAudio({id:o.id,kind:'paused',time:32,duration:360});
        if(o.action==='play')window.emitAudio({id:o.id,kind:'playing',time:32,duration:360});
      },
    };
  });
  const tab = name=>page.locator('button.ios-tab-item[aria-label="'+name+'"]:visible').tap();
  await page.goto(base.href);
  await page.locator('#launch').waitFor({state:'detached'});
  if(await page.locator('#global-error-overlay').count()) throw Error((await page.locator('#global-error-overlay').innerText()).slice(0,400));
  const play = page.locator('.dusk-page[aria-hidden=false] .dusk-play');
  const expectButton = label=>page.waitForFunction(label=>document.querySelector('.dusk-page[aria-hidden=false] .dusk-play')?.getAttribute('aria-label')===label,label);
  const emit = (id,kind,time)=>page.evaluate(o=>window.emitAudio(o),{id,kind,time,duration:360});
  let previous;
  for (const [i,label] of ['Плеер','Лекции'].entries()) {
    await tab(label);
    if (!i) await play.tap();
    else await page.locator('.pod-home .pod-result').nth(2).tap();
    await page.waitForFunction(n=>window.log.filter(x=>x.action==='start').length===n,i+1);
    const start=await page.evaluate(()=>window.log.filter(x=>x.action==='start').at(-1));
    assert.match(start.src,i ? /^https:/ : /isa-37.m4a$/);
    assert.ok(start.title && start.artist);
    await expectButton('Пауза');
    await emit(start.id,'paused',32);
    await expectButton('Продолжить');
    const n=await page.evaluate(()=>window.log.length);
    await emit(start.id,'playing',32);
    await emit(start.id,'time',33);
    await expectButton('Пауза');
    assert.equal(await page.evaluate(()=>window.log.length),n,'no JS playback restart on native resume');
    if (previous) {
      await emit(previous,'paused',44);
      await expectButton('Пауза');
    }
    await play.tap();
    await expectButton('Продолжить');
    await play.tap();
    await expectButton('Пауза');
    assert.equal(await page.evaluate(()=>window.log.filter(x=>x.action==='start').length),i+1);
    previous=start.id;
  }
  const url = await page.evaluate(()=>window.log.filter(x=>x.action==='start').at(-1).src);
  await page.evaluate(src=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('podcast-files',1);
    req.onsuccess=()=>{
      const tx=req.result.transaction('audio','readwrite');
      tx.objectStore('audio').put(new ArrayBuffer(524300),src);
      tx.oncomplete=()=>resolve();
      tx.onerror=()=>reject(tx.error);
    };
  }),url);
  await page.reload();
  await page.locator('#launch').waitFor({state:'detached'});
  await tab('Плеер');
  await play.tap();
  await page.waitForFunction(()=>window.log.some(x=>x.action==='start'));
  const offline=await page.evaluate(()=>({files:window.files,start:window.log.find(x=>x.action==='start')}));
  assert.ok(offline.files.length, 'no staged data for '+url+' vs '+offline.start.src);
  assert.match(offline.start.src,/^file:.*lock-audio.*m4a$/);
  assert.deepEqual(offline.files.map(([name,,size])=>[name,size]),[['writeFile',524288],['appendFile',12]]);
  await emit(offline.start.id,'paused',33);
  await expectButton('Продолжить');
  assert.equal(await page.evaluate(()=>window.files.length),2);
  await emit(offline.start.id,'playing',33);
  await expectButton('Пауза');
  assert.deepEqual(errors,[]);
  console.log('iOS bridge: Quran and lectures (online/offline), remote pause/resume, local controls, stale events passed');
} finally {await browser.close()}
