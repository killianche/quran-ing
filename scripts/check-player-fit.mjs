import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const engine = process.env.BROWSER || 'chromium';
const browser = await pw[engine].launch({ executablePath: process.env.BROWSER_PATH });
try {
  const base = new URL(process.env.BASE_URL || 'http://localhost:4173');
  const page = await browser.newPage({ viewport: {width:393,height:852}, isMobile:true, hasTouch:true, serviceWorkers:'block' });
  page.setDefaultTimeout(15000);
  await page.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.route('**/v1/listens*', r => r.fulfill({json:{day:'2026-12-31', counts:{'4LXwSCiF_n8':{today:1,week:1,month:1,total:1}}},headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.addInitScript(() => {
    localStorage.theme='titan';
    localStorage.reciter='merzhoev';
    localStorage['player.last']=JSON.stringify({surah:1,ayah:1,reciter:'merzhoev',done:false});
    localStorage['podcasts.v1']=JSON.stringify({log:{},recent:{},active:null,lastLesson:'vazhnost-namaza/4LXwSCiF_n8',speed:1});
  });
  await page.goto(base.href);
  await page.waitForSelector('#launch',{state:'detached'});
  await page.waitForTimeout(650);
  await page.locator('nav [aria-label="Плеер"]').first().tap();
  const panel=page.locator('.dusk-page[aria-hidden=false]');
  await panel.locator('.dusk-play').waitFor();
  for (const mode of ['Лекции','Коран']) {
    await page.locator('.dusk-switch').getByText(mode,{exact:true}).tap();
    if (mode==='Лекции') {
      await panel.locator('.pod-open-stats').waitFor();
      assert.equal(await panel.locator('h1').innerText(),'Ценность и важность намаза');
    }
    await page.waitForTimeout(500);
    await page.evaluate(()=>document.fonts.ready);
    for (const [width,height,top,bar] of [[393,852,63,94],[375,667,24,80],[320,568,20,80],[430,932,63,94],[768,1024,28,94],[390,744,51,94]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(({top,bar})=>{
        document.querySelector('.dusk').style.setProperty('--top',top+'px');
        document.documentElement.style.setProperty('--tabbar-top',bar+'px');
      },{top,bar});
      await page.waitForTimeout(110);
      if (process.env.PLAYER_QA && width===393 && mode==='Лекции') {
        await page.screenshot({path:process.env.PLAYER_QA+'/'+engine+'-player.png',scale:'css'});
      }
      const stats=await panel.evaluate(el=>{
        const rect=sel=>el.querySelector(sel)?.getBoundingClientRect();
        const parent=el.closest('[data-tab-scroller]');
        parent.scrollTop=200;
        const offset=parent.scrollTop;
        parent.scrollTop=0;
        const art=rect('.dusk-hero > .dusk-art');
        const details=rect('.dusk-details') || rect('.dusk-names');
        return [offset,innerHeight-rect('.dusk-tools').bottom,rect('.dusk-track').top-details.bottom,art?.height,art?details.top-art.bottom:0];
      });
      console.log(engine,mode,width,height,stats);
      assert.equal(stats[0],0);
      assert.ok(stats[1]>=bar+7 && stats[2]>=-1 && stats[4]>=-1);
      if (mode==='Лекции') {
        assert.ok(stats[3]>=42);
        const title=panel.locator('h1');
        const saved=await title.innerText();
        await title.evaluate(el=>{el.textContent='Трудно молиться? 6 шагов к подлинной смиренности в молитве!';});
        const free=await panel.evaluate(el=>{
          const rect=sel=>el.querySelector(sel).getBoundingClientRect();
          return [rect('.dusk-art').height,rect('.dusk-track').top-rect('.dusk-details').bottom];
        });
        if(process.env.PLAYER_QA && width===320) await page.screenshot({path:process.env.PLAYER_QA+'/'+engine+'-small.png',scale:'css'});
        assert.ok(free[0]>=40 && free[1]>=-1, 'Long title '+free);
        await title.evaluate((el,t)=>{el.textContent=t;},saved);
      }
    }
  }
} finally { await browser.close(); }
