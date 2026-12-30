// Run against a local Vite preview. No real question or key leaves Chromium.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page = await browser.newPage({viewport:{width:320,height:670},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const attempts=[], errors=[], listened=[];
  const headers={'Access-Control-Allow-Origin':base.origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':'content-type, x-question-key'};
  let answered=false;
  const example={topic:'Семья',question:'Как читать вместе с детьми?',answer:'Пример ответа',signature:'Пример',replies:[{answer:'Пример ответа',signature:'Пример'},{answer:'Голосовой ответ · 0:02',signature:'Голос',voiceId:7}],id:4,published:1746748800000};
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*', route=>{
    const request=route.request();
    const url=new URL(request.url());
    if(url.origin===base.origin) return route.continue();
    if(!url.pathname.startsWith('/questions/api/')) return route.abort();
    if(request.method()==='OPTIONS') return route.fulfill({headers,status:200,body:''});
    const key=request.headers()['x-question-key'];
    if(url.pathname.endsWith('/voice')){
      const {id}=request.postDataJSON();
      if(id===7 ? key : !key || key!==attempts[0]?.key) errors.push('Wrong playback scope');
      listened.push(id);
      return route.fulfill({headers,contentType:'audio/mpeg',body:readFileSync(process.env.QA_VOICE_FIXTURE)});
    }
    if(url.pathname.endsWith('/feed')){
      if(key) errors.push('Private key sent to public feed');
      return route.fulfill({headers,json:{topics:['Семья','Намаз'],items:[example]}});
    }
    if(url.pathname.endsWith('/ask')){
      attempts.push({key,...request.postDataJSON()});
      return attempts.length===1 ? route.abort() : route.fulfill({headers,json:{id:10}});
    }
    if(url.pathname.endsWith('/mine') && key && key===attempts[0]?.key){
      return route.fulfill({headers,json:{items:[{...example,id:10,question:attempts[0].text,
        answer:answered?'Личный ответ':null,signature:answered?'Шейх':null,
        replies:answered?[{answer:'Личный ответ',signature:'Первый шейх'},{answer:'Голосовой ответ · 0:02',signature:'Второй шейх',voiceId:8}]:[]}]}});
    }
    return route.abort();
  });
  // Для этого сценария пользователь включил все разделы, в том числе Афишу.
  await page.addInitScript(() => localStorage.setItem('profile.hiddenTabs', '[]'));
  await page.goto(base.href);
  await page.locator('#launch').waitFor({state:'detached'});
  const tabs=page.locator('nav[aria-label="Разделы"] button');
  assert.deepEqual(await tabs.evaluateAll(els=>els.map(e=>e.getAttribute('aria-label'))),
    ['Коран','Азкары','Плеер','Лекции','Вопрос-ответ','Афиша']);
  assert.ok(await tabs.evaluateAll(els=>els.every(e=>e.offsetWidth>=44 && e.offsetHeight>=44)));
  const button=name=>page.getByRole('button',{name,exact:true}).first();
  await tabs.nth(4).tap();
  await button(example.question).tap();
  await page.getByText(example.answer).waitFor();
  const listen = async id=>{
    const listenButton=page.getByRole('button',{name:/Слушать голосовой/}).first();
    await listenButton.waitFor();
    if(!process.env.QA_VOICE_FIXTURE) return;
    await listenButton.tap();
    await page.waitForFunction(()=>document.querySelector('.qa audio')?.currentTime>0);
    assert.equal(listened.at(-1),id);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  };
  await listen(7);
  await button('Задать вопрос').tap();
  const send=button('Отправить вопрос');
  assert.equal(await page.locator('.qa input[type=checkbox]').count(),0);
  await page.locator('.qa textarea').fill('Мой личный вопрос о семье');
  assert.ok(await send.isDisabled());
  await page.locator('.qa select').selectOption({label:'Семья'});
  await send.tap();
  await page.locator('.qa form [role=alert]').waitFor();
  await send.tap();
  await page.getByText(/Ожидает ответа/).waitFor();
  assert.equal(attempts.length,2);
  assert.match(attempts[0].key,/^[0-9a-f]{64}$/);
  assert.deepEqual(attempts[0],attempts[1]);
  assert.deepEqual(Object.keys(attempts[0]).sort(),['key','requestId','text','topic']);
  answered=true;
  await page.reload();
  await page.locator('#launch').waitFor({state:'detached'});
  await tabs.nth(4).tap();
  await page.getByRole('tab',{name:'Мои вопросы'}).tap();
  await button(attempts[0].text).tap();
  await page.getByText('Личный ответ').waitFor();
  await listen(8);
  assert.equal(await page.locator('.qa-entry:visible').count(),1);
  assert.equal(await page.locator('.qa-reply:visible').count(),2);
  await page.getByText('Второй шейх',{exact:true}).waitFor();
  await page.getByRole('tab',{name:'Все ответы'}).tap();
  assert.equal(await page.getByText(attempts[0].text).count(),0);
  assert.deepEqual(errors,[]);
  console.log('voice playback',listened);
  console.log('PASS 6 tabs, required topic, anonymous retry, personal reply after reload, separate public feed');
} finally {
  await browser.close();
}
