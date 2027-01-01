// Run with --experimental-strip-types. Simulate Capacitor's JS bridge, not the OS launcher.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ALL_THEMES } from '../src/hooks/useTheme.ts';
const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = process.env.WEBKIT_PATH
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
  : await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const [width,height,mode] of [[393,852,'ios'],[320,640,'android'],[768,1024,'web']]) {
    const page = await browser.newPage({viewport:{width,height}, deviceScaleFactor:2, isMobile:true,
      locale:'ru-RU',hasTouch:true,serviceWorkers:'block',reducedMotion:mode==='ios'?'no-preference':'reduce'});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
    await page.addInitScript(({names,mode})=>{
      if(mode==='android' && !localStorage.theme) localStorage.setItem('theme','light');
      document.addEventListener('animationstart',e=>{
        if (e.target.id==='launch') window.launchAnimation = e.animationName;
      });
      document.addEventListener('DOMContentLoaded',()=>{
        window.launchTheme=document.querySelector('.launch-art')?.getAttribute('src');
        window.launchPlatform=document.querySelector('#launch')?.classList.contains('launch--android');
      });
      if(mode==='web')return;
      if(mode==='ios')window.webkit={messageHandlers:{bridge:{}}};
      else window.androidBridge={};
      const plugin=(name,methods)=>({name,methods:[...methods,'removeListener'].map(name=>({
        name,rtype:name==='addListener'?'callback':'promise'
      }))});
      window.Capacitor={
        getPlatform:()=>mode,
        PluginHeaders:[plugin('AppIcons',['list','select']),plugin('ScreenOrientation',['lock','unlock','addListener']),
          plugin('Haptics',['impact','selectionChanged','selectionStart','selectionEnd']),
          plugin('App',['addListener','getState']),plugin('Device',['getInfo']),plugin('SplashScreen',['hide'])],
        nativeCallback(){ },
        async nativePromise(plugin,method,options) {
          if(plugin==='Device')return {osVersion:'17'};
          if(plugin!=='AppIcons')return;
          if(method==='list')return {primary:'AppIcon',names,selected:sessionStorage.icon||'AppIcon'};
          if(window.rejectChange)throw Error('Cancelled');
          sessionStorage.icon=options.name;
        }
      };
    },{names:[...ALL_THEMES.filter(t=>t!=='saf'),'book'],mode});
    const ready = async () => {
      await page.locator('#launch').waitFor({state:'detached'});
      if (await page.locator('#global-error-overlay').count()) throw Error(await page.locator('#global-error-overlay').innerText());
      await page.getByRole('button',{name:'Аккаунт',exact:true}).first().tap();
      await page.locator('.ink-account').waitFor();
    };
    await page.goto(base.href);
    await page.locator('#launch').waitFor({state:'detached'});
    assert.equal(await page.locator('html').getAttribute('data-theme'),mode==='android'?'light':'suzani');
    if (process.env.ICON_OUT && mode==='ios') {
      await page.evaluate(()=>document.fonts.ready);
      await page.locator('.home-scene').first().waitFor();
      await page.screenshot({path:process.env.ICON_OUT+'/home.png'});
    }
    await ready();
    assert.equal(await page.evaluate(()=>window.launchAnimation),mode==='ios'?'launch-out':'launch-out-quick');
    assert.equal(await page.evaluate(()=>window.launchTheme),mode==='ios'?'/brand/themes/suzani.webp':null);
    assert.equal(await page.evaluate(()=>window.launchPlatform),mode==='android');
    const grid=page.locator('.app-icons');
    if(mode==='web') {
      assert.equal(await grid.count(),0);
    } else {
      await grid.waitFor();
      const choose = label=>grid.getByRole('button',{name:label,exact:true}).tap();
      const active = grid.locator('button[aria-pressed=true]');
      assert.equal(await active.textContent(),'Ряды');
      assert.equal(await grid.locator('button').count(),ALL_THEMES.length+1);
      await page.waitForFunction(()=>[...document.querySelectorAll('.app-icons img')].every(i=>i.naturalWidth===180));
      assert.ok(await grid.locator('button').evaluateAll(bs=>bs.every(b=>b.offsetHeight>=44&&b.offsetWidth>=44&&b.scrollWidth<=b.offsetWidth)));
      // The plain graphite tile isolates the ivory capitals from the Arabic strokes.
      const offset = await grid.locator('img[src="/app-icons/dark.png"]').evaluate(img => {
        const c=document.createElement('canvas');
        c.width=c.height=img.naturalWidth;
        const ctx=c.getContext('2d');
        ctx.drawImage(img,0,0);
        const pixels=ctx.getImageData(0,0,c.width,c.height).data;
        const rows=[];
        for(let y=0;y<c.height;y++) {
          let ink=0;
          for(let x=0;x<c.width;x++) if(pixels[(y*c.width+x)*4]>210) ink++;
          if(ink>c.width*.13) rows.push(y);
        }
        return (rows[0]+rows.at(-1)+1-c.height)/2;
      });
      assert.ok(Math.abs(offset)<=1, 'QALB vertical offset in 180px preview: '+offset);
      await choose('Прилив');
      assert.equal(await active.textContent(),'Прилив');
      assert.equal(await page.evaluate(()=>localStorage.theme),mode==='android'?'light':'suzani');
      await page.waitForLoadState('networkidle');
      await page.reload();
      await ready();
      assert.equal(await active.textContent(),'Прилив');
      await page.evaluate(()=>window.rejectChange=true);
      await choose('Сюзане');
      await page.getByText(/Не удалось сменить/).waitFor();
      assert.equal(await active.textContent(),'Прилив');
      await page.evaluate(()=>window.rejectChange=false);
      await choose('Ряды');
      assert.equal(await active.textContent(),'Ряды');
      assert.equal(await grid.getByRole('button',{name:'Ряды',exact:true}).count(),1);
      assert.equal(await page.evaluate(()=>sessionStorage.icon),'AppIcon');
      await choose('Книга');
      assert.equal(await active.textContent(),'Книга');
      await choose('Сюзане');
      assert.equal(await page.evaluate(()=>sessionStorage.icon),'suzani');
      assert.equal(await page.evaluate(()=>localStorage.theme),mode==='android'?'light':'suzani');
      await choose('Ряды');
      assert.equal(await page.evaluate(()=>sessionStorage.icon),'AppIcon');
      if(process.env.ICON_OUT && mode==='ios'){
        await grid.evaluate(el=>el.closest('section').scrollIntoView({block:'center',behavior:'instant'}));
        await page.waitForTimeout(450);
        await page.screenshot({path:process.env.ICON_OUT+'/profile.png'});
      }
      if(process.env.AXE_PATH){
        await page.addScriptTag({path:process.env.AXE_PATH});
        assert.deepEqual(await grid.evaluate(async el=>(await window.axe.run(el.closest('section'))).violations.map(v=>v.id)),[]);
      }
    }
    assert.deepEqual(errors,[]);
    console.log(mode,width,'OK');
    await page.close();
  }
} finally { await browser.close(); }
