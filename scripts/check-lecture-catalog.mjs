// Run against the bundled library, independently of the live manifest.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { catalogRoot } from '../src/lib/podcastManifest.ts';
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
  await page.locator('.pod-home .pod-result').first().waitFor();
  await tab('Новинки');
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
  const tags = page.getByRole('group', {name:'Теги лекций'});
  const tag = name => tags.getByRole('button', {name,exact:true});
  const home = page.getByRole('tab', {name:'Главная',selected:true});
  const hits = page.locator('.pod-hits .pod-result');
  assert.equal(await tag('Саад ибн Муаз').count(), 1);
  assert.equal(await tag('Намаз').count(), 1);
  await page.waitForTimeout(350);
  await capture('topics');
  await tag('Саад ибн Муаз').tap();
  await home.waitFor();
  await hits.first().waitFor();
  assert.equal(await hits.count(),3);
  assert.equal(await page.getByRole('searchbox').count(),0);
  const crumb = page.getByRole('button',{name:'Снять фильтр «Саад ибн Муаз»'});
  await crumb.waitFor();
  await page.waitForTimeout(350);
  await capture('tag');
  await page.getByRole('button',{name:'Темы',exact:true}).tap();
  await page.waitForFunction(() => document.activeElement?.textContent === 'Саад ибн Муаз');
  await tag('Намаз').press('Enter');
  await home.waitFor();
  await hits.first().waitFor();
  assert.ok(await hits.count() > 0);
  await page.getByRole('button',{name:'Снять фильтр «Намаз»'}).tap();
  await page.locator('.pod-home .pod-result').first().waitFor();
  await tab('Темы');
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
  await tab('Новинки');
  await titles.first().waitFor();
  assert.equal(await titles.count(),expected.size);
  // A fresh install gets these settings from the server. Replay a cached
  // snapshot with no network to check the actual application in the build.
  const sample = (index, title, tags) => ({
    ...lectures[index], title, tags, cover:catalogRoot + 'a'.repeat(64) + '.jpg',
  });
  const raw = JSON.stringify({
    version:1, series:[], lectures:[
      sample(0, 'Жизнь сподвижников', []),
      sample(1, 'Второй рассказ', ['Сподвижники', 'Внутренний тег']),
      sample(2, 'Другая лекция', []),
    ],
    searchButtons:[
      {query:'сподвижники', label:'Истории сподвижников', hidden:false},
      {query:'внутренний тег', label:'Внутренний тег', hidden:true},
    ],
  });
  const revision = createHash('sha256').update(raw).digest('hex');
  await page.evaluate(data=>localStorage.setItem('lectures.catalog.v1',data), revision+'\n'+raw);
  await page.reload();
  await page.locator('#launch').waitFor({state:'detached'});
  await page.locator('.ios-tab-item[aria-label="Лекции"]:visible').tap();
  await tab('Новинки');
  await titles.first().waitFor();
  assert.equal(await titles.count(),3);
  const filters = page.getByRole('group',{name:'Быстрые фильтры'});
  const button = name=>page.getByRole('button',{name,exact:true});
  assert.equal(await filters.getByRole('button',{name:'Внутренний тег'}).count(),0);
  const saved = button('Истории сподвижников');
  assert.equal(await saved.count(),1,'Missing saved search in the compiled client');
  await saved.tap();
  const results = page.locator('.pod-hits .pod-caption strong');
  await results.first().waitFor();
  const matches = ['Второй рассказ','Жизнь сподвижников'];
  assert.deepEqual((await results.allTextContents()).sort(),matches);
  await button('Снять фильтр «Истории сподвижников»').tap();
  await button('Поиск').tap();
  await page.getByRole('searchbox',{name:'Поиск лекций'}).fill('сподвижники');
  await results.first().waitFor();
  assert.deepEqual((await results.allTextContents()).sort(),matches);
  await tab('Темы');
  assert.equal(await tag('Внутренний тег').count(),0);
  assert.equal(await tag('Сподвижники').count(),0);
  await tag('Истории сподвижников').tap();
  await home.waitFor();
  await results.first().waitFor();
  assert.deepEqual((await results.allTextContents()).sort(),matches);
  assert.equal(await page.getByRole('searchbox').count(),0);
  await button('Снять фильтр «Истории сподвижников»').tap();
  await page.locator('.pod-home').waitFor();
  console.log('PASS topics to home, active tag, filter reset, hidden tags, back');
  console.log('PASS saved filters, hidden tags and matching text search');
  assert.deepEqual(errors,[]);
  console.log('PASS lectures',expected.size,'series',podcasts.length,'keyboard, lesson order and return');
} finally {
  await browser.close();
}
