// Run against the bundled library, independently of the live manifest.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { podcasts, lectures } from '../src/content/podcasts.ts';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page = await browser.newPage({ isMobile:true, hasTouch:true, viewport:{width:393,height:852},
    deviceScaleFactor:2, locale:'ru-RU', serviceWorkers:'block' });
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.route('**/*', r=>new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await page.addInitScript(()=>{localStorage.theme='titan';});
  await page.goto(base.href);
  await page.locator('#launch').waitFor({state:'detached'});
  await page.locator('.ios-tab-item[aria-label="Лекции"]:visible').tap();
  const tab = name=>page.getByRole('tab',{name,exact:true}).tap();
  const titles = page.locator('.pod-feed .pod-result strong');
  await titles.first().waitFor();
  const rows = [...podcasts.flatMap(p=>p.lessons), ...lectures];
  const expected = new Map(rows.map(l=>[l.id,l.title]));
  assert.deepEqual((await titles.allTextContents()).sort(), [...expected.values()].sort());
  assert.equal(await page.locator('.pod-playlist').count(), 0);
  for (const p of podcasts) {
    assert.ok((await page.locator('.pod-feed').innerText()).replaceAll('\u00a0',' ').includes(p.title+' · Урок 1'));
  }
  const capture = async name=>{
    if (!process.env.PROOF_DIR) return;
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(i=>i.getBoundingClientRect().top<innerHeight && i.getBoundingClientRect().width>0).map(i=>i.decode().catch(()=>{})));
    });
    await page.screenshot({path:process.env.PROOF_DIR+'/'+name+'.png'});
  };
  await capture('lectures');
  await tab('Темы');
  await page.locator('.pod-directory .pod-playlist').first().waitFor();
  await capture('topics');
  for (const p of podcasts) {
    const button = page.locator('.pod-directory .pod-row').filter({has:page.getByText(p.title,{exact:true})});
    assert.equal(await button.count(),1);
    await button.press('Enter');
    await page.locator('.pod-course').waitFor();
    assert.deepEqual(await page.locator('.pod-course .pod-lesson strong').allTextContents(),p.lessons.map(l=>l.title));
    await page.getByRole('button',{name:'К лекциям'}).tap();
    await button.waitFor();
    await page.waitForFunction(()=>document.activeElement?.matches('.pod-directory .pod-row'));
  }
  await tab('Все');
  await titles.first().waitFor();
  assert.equal(await titles.count(),expected.size);
  assert.deepEqual(errors,[]);
  console.log('PASS lectures',expected.size,'series',podcasts.length,'keyboard, lesson order and return');
} finally {
  await browser.close();
}
