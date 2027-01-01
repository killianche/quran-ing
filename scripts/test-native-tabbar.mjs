#!/usr/bin/env node
/**
 * test-native-tabbar.mjs — логика моста к системной панели вкладок iOS 26
 * (src/lib/nativeTabBar.ts) без устройства.
 *
 * Что проверяется и почему это нельзя увидеть в браузере. На вебе мост
 * всегда в веб-режиме, а на iPhone ошибка видна только как мигнувшая или
 * пропавшая панель. Здесь нативные модули подменены заглушками
 * (scripts/mocks/), и проверяется журнал вызовов к плагину:
 *   • iOS 26 — системная панель; iOS 18 и сбои плагина — веб-капсула;
 *   • до растворения заставки панель не показывается;
 *   • «скрыть и сразу показать» (смена вкладки) не доходит до плагина;
 *   • сбой показа откатывает в веб-режим и пересчитывает геометрию;
 *   • открытая нижняя шторка прячет панель, закрытие всех — возвращает;
 *   • цвет выбранной вкладки равен --brand из src/index.css.
 *
 * Запуск: npm test (после test-audio-model).
 */

import { readFileSync } from 'node:fs';
import { textileAssets } from './textile-assets.mjs';
import { runInNewContext } from 'node:vm';
import { register } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

register('./mocks/native-tabbar-hooks.mjs', import.meta.url);

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const MODULE = pathToFileURL(resolve(ROOT, 'src/lib/nativeTabBar.ts')).href;

// Минимальные window/document: модулю нужны таймеры, resize и стиль <html>.
const cssVars = {};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = {
  documentElement: { style: { setProperty: (k, v) => { cssVars[k] = v; } } },
};

let failures = 0;
let passed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed += 1; return; }
  failures += 1;
  console.error(`✗ ${name}${detail ? `\n    ${detail}` : ''}`);
}
const same = (name, actual, expected) =>
  check(name, JSON.stringify(actual) === JSON.stringify(expected),
    `ожидалось ${JSON.stringify(expected)}, получено ${JSON.stringify(actual)}`);

/** Дать отработать таймеру склейки и цепочке промисов моста. */
const settle = () => new Promise(r => setTimeout(r, 5));

let instance = 0;
/** Свежий экземпляр модуля (у него состояние на уровне модуля). */
async function fresh(setup) {
  globalThis.__nativeMock = {
    platform: 'ios', plugins: ['TabBar'], osVersion: '26.1', failOn: [], calls: [], local: [], emit: null,
    ...setup,
  };
  instance += 1;
  return import(`${MODULE}?case=${instance}`);
}

const ids = ['quran', 'azkar', 'player', 'feed', 'podcasts', 'questions', 'afisha'];
for (const [file, body] of textileAssets()) same(file.pathname, readFileSync(file, 'utf8'), body);
const TABS_CALL = 'setTabs:"quran=book.fill,azkar=moon.fill,player=play.circle.fill,feed=waveform,podcasts=mic.fill,questions=bubble.left.and.bubble.right.fill,afisha=calendar"';
// 1. iOS 26: системная панель, показ только после заставки.
{
  const m = await fresh();
  same('iOS: до выяснения режим pending', m.getTabBarMode(), 'pending');
  await m.syncNativeTabs(ids);
  same('iOS 26: режим native', m.getTabBarMode(), 'native');
  same('iOS 26: геометрия — 0 сверх безопасной зоны', cssVars['--tabbar-space'], '0px');
  same('iOS 26: верх панели = безопасная зона', cssVars['--tabbar-top'],
    'var(--tab-inset-held, env(safe-area-inset-bottom))');
  m.setNativeTabBarVisible(true);
  await settle();
  same('до заставки панель не показана', __nativeMock.calls, [TABS_CALL, 'listen:tabSelected']);
  m.markLaunchFaded();
  await settle();
  same('после заставки — ровно один show', __nativeMock.calls.slice(2), ['show']);
  // 2026-10-05: «слишком низко… подними» — штатное место iOS, смещение 0.
  same('после показа панель на штатном месте (смещение 0)', __nativeMock.local, ['TabBarOffset.apply:{"y":0}']);

  // Смена вкладки: размонтирование и монтирование в одном коммите.
  __nativeMock.calls.length = 0;
  m.setNativeTabBarVisible(false);
  m.setNativeTabBarVisible(true);
  await settle();
  same('скрыть+показать подряд не доходит до плагина', __nativeMock.calls, []);

  // Возврат сохраняет ту же панель и не запускает повторный show.
  const cover = 'TabBarOffset.apply:{"y":0,"covered":true}';
  const restore = 'TabBarOffset.apply:{"y":0,"covered":false}';
  __nativeMock.local.length = 0;
  m.setNativeTabBarVisible(false);
  await settle();
  m.setNativeTabBarVisible(true);
  await settle();
  same('возврат без пересоздания панели', __nativeMock.calls, []);
  same('панель остаётся в иерархии', __nativeMock.local, [cover, restore]);
  __nativeMock.local.length = 0;

  // Нижняя шторка поверх экрана вкладок: панель уходит и возвращается.
  __nativeMock.calls.length = 0;
  const release = m.suppressNativeTabBar();
  await settle();
  same('шторка открыта — панель спрятана', __nativeMock.local, [cover]);
  const releaseSecond = m.suppressNativeTabBar();
  release();
  release();
  await settle();
  same('одна из двух шторок закрыта (и дважды) — панель ещё спрятана', __nativeMock.local, [cover]);
  releaseSecond();
  await settle();
  same('все шторки закрыты — панель вернулась', __nativeMock.local, [cover, restore]);
  same('окна без повторного монтажа панели', __nativeMock.calls, []);

  // Тап по системной панели доходит до обработчика.
  const taps = [];
  m.setNativeTabSelectHandler(id => taps.push(id));
  __nativeMock.emit({ id: 'afisha' });
  same('афиша доступна в системном меню', taps, ['afisha']);
  __nativeMock.emit({ id: 'azkar' });
  same('тап по системной вкладке передан приложению', taps, ['afisha', 'azkar']);
  m.setNativeTabSelectHandler(null);
  __nativeMock.emit({ id: 'quran' });
  same('без обработчика тап не падает и не доходит', taps, ['afisha', 'azkar']);

  // Цвет выбранной вкладки по теме, без повторов.
  __nativeMock.calls.length = 0;
  m.tintNativeTabBar('light');
  m.tintNativeTabBar('aurora');
  m.tintNativeTabBar('dark');
  m.tintNativeTabBar('cosmos');
  same('цвет: светлые → #7c6340, тёмные → #dcc5a3, без повторов',
    __nativeMock.calls, ['colors:"#7c6340"', 'colors:"#dcc5a3"']);

  m.tintNativeTabBar('pixels');
  m.tintNativeTabBar('tokyo');
  same('Цвета новых тем', __nativeMock.calls.slice(-2), ['colors:"#86efcf"', 'colors:"#ffaccb"']);

  for (const id of ['neon', 'titan', 'grove', 'saf', 'tide', 'carpet', 'suzani']) {
    m.tintNativeTabBar(id);
    same('Нативный акцент ' + id, __nativeMock.calls.at(-1), 'colors:"' + m.BRAND_HEX[id] + '"');
  }
  m.selectNativeTab('azkar');
  same('выбор вкладки уходит в плагин', __nativeMock.calls.at(-1), 'select:"azkar"');
}

{
  const m = await fresh();
  for (const theme of ['carpet', 'suzani']) {
    await m.syncNativeTabs(['quran','player'], theme);
    same('Значки выбранных разделов ' + theme, __nativeMock.calls.filter(x => x.startsWith('setTabs')).at(-1),
      'setTabs:"quran=' + theme + '-quran,player=' + theme + '-player"');
  }
  await m.syncNativeTabs(ids);
  same('Стандартные системные значки после смены темы', __nativeMock.calls.at(-1), TABS_CALL);
}

// UITabBar already selected the item. React must not restart the animation.
{
  const m = await fresh();
  await m.syncNativeTabs(ids);
  m.setNativeTabSelectHandler(id => m.selectNativeTab(id));
  __nativeMock.calls.length = 0;
  __nativeMock.emit({ id: 'azkar' });
  same('iOS не повторяет выбор после тапа', __nativeMock.calls, []);
  m.selectNativeTab('quran');
  same('Программный переход работает', __nativeMock.calls, ['select:"quran"']);
}

// Меню аккаунта. Проверяем и запоздалые нажатия на уже скрытые разделы.
{
  const m = await fresh({});
  const defaultIds = ids.slice(0, -1);
  await m.syncNativeTabs(defaultIds);
  same('без Афиши при запуске', __nativeMock.calls[0], TABS_CALL.replace(',afisha=calendar', ''));
  const taps = [];
  m.setNativeTabSelectHandler(id => taps.push(id));
  __nativeMock.emit({ id: 'afisha' });
  await m.syncNativeTabs(['quran', 'player']);
  same('оставили Коран и Плеер', __nativeMock.calls.at(-1), 'setTabs:"quran=book.fill,player=play.circle.fill"');
  __nativeMock.emit({ id: 'questions' });
  __nativeMock.emit({ id: 'player' });
  await m.syncNativeTabs(ids);
  same('все разделы можно вернуть', __nativeMock.calls.at(-1), TABS_CALL);
  __nativeMock.emit({ id: 'afisha' });
  same('доступны только видимые кнопки', taps, ['player', 'afisha']);
  __nativeMock.failOn = ['setTabs'];
  await m.syncNativeTabs(defaultIds);
  same('при сбое обновления остаётся веб-панель', m.getTabBarMode(), 'web');
}

// 2. iOS 18: веб-капсула, плагин не трогается.
{
  const m = await fresh({ osVersion: '18.6' });
  await m.syncNativeTabs(ids);
  same('iOS 18: режим web', m.getTabBarMode(), 'web');
  same('iOS 18: плагин не вызывался', __nativeMock.calls, []);
  same('iOS 18: геометрия веб-капсулы', cssVars['--tabbar-space'], '72px');
}

// 3. Плагина нет в сборке — веб-капсула.
{
  const m = await fresh({ plugins: [] });
  await m.syncNativeTabs(ids);
  same('нет плагина: режим web', m.getTabBarMode(), 'web');
}

// 4. Неизвестный символ (setTabs падает) — веб-капсула, а не пустой низ.
{
  const m = await fresh({ failOn: ['setTabs'] });
  await m.syncNativeTabs(ids);
  same('сбой setTabs: режим web', m.getTabBarMode(), 'web');
}

// 5. Сбой показа — откат в веб-режим с геометрией капсулы.
{
  const m = await fresh({ failOn: ['show'] });
  await m.syncNativeTabs(ids);
  const seen = [];
  m.subscribeTabBarMode(() => seen.push(m.getTabBarMode()));
  m.markLaunchFaded();
  m.setNativeTabBarVisible(true);
  await settle();
  same('сбой show: режим web', m.getTabBarMode(), 'web');
  same('сбой show: подписчики узнали', seen, ['web']);
  same('сбой show: геометрия веб-капсулы', cssVars['--tabbar-top'],
    'calc(max(6px, calc(env(safe-area-inset-bottom) - 10px)) + 62px)');
}

// 6. Android и веб: сразу веб-режим, init ничего не делает.
{
  const m = await fresh({ platform: 'android' });
  same('Android: режим web без init', m.getTabBarMode(), 'web');
  await m.syncNativeTabs(ids);
  same('Android: плагин не вызывался', __nativeMock.calls, []);
}

// 7. Цвет в коде равен --brand в index.css.
{
  const m = await fresh();
  const css = readFileSync(resolve(ROOT, 'src/index.css'), 'utf8');
  // Блок токенов бренда: список тем, затем сразу --brand.
  const brandOf = themes => {
    const selector = themes.map(t => `\\[data-theme="${t}"\\]`).join(',\\s*');
    const match = css.match(new RegExp(`${selector}\\s*\\{\\s*--brand:\\s*(#[0-9a-fA-F]{6})`));
    return match?.[1]?.toLowerCase();
  };
  const { ALL_THEMES, THEME_LABELS, FIRST_RUN_DEFAULT, themeMode } = await import('../src/hooks/useTheme.ts');
  const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
  const firstPaint = html.match(/var VALID = \[(.*?)\]/)?.[1].match(/[a-z0-9]+/g);
  same('Одинаковые темы до и после загрузки', firstPaint?.sort(), [...ALL_THEMES].sort());
  same('Тема первого запуска в React', FIRST_RUN_DEFAULT, 'saf');
  const startup = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find(([, code]) => code.includes("getItem('theme')"))?.[1];
  function initialTheme(value) {
    let theme;
    runInNewContext(startup, {
      localStorage: { getItem: () => value },
      document: { documentElement: { setAttribute(key, v) { if (key === 'data-theme') theme = v; } } },
    });
    return theme;
  }
  same('Ряды до загрузки React', initialTheme(null), 'saf');
  same('Сохранённая Сюзане', initialTheme('suzani'), 'suzani');
  same('Неизвестное оформление', initialTheme('unknown'), FIRST_RUN_DEFAULT);
  same('Отложенная тема на первом кадре', initialTheme('notion'), FIRST_RUN_DEFAULT);
  check('Блокнот отделён от доступных тем', !ALL_THEMES.includes('notion'));
  same('Сохранённые темы на первом кадре', ALL_THEMES.map(initialTheme), ALL_THEMES);
  same('Старая светлая тема', initialTheme('light-ivory'), 'light');
  for (const id of ['pixels', 'tokyo', 'neon', 'titan', 'grove', 'saf', 'tide', 'carpet', 'suzani']) {
    check(id + ' в настройках', ALL_THEMES.includes(id) && THEME_LABELS[id]);
    same('Режим ' + id, themeMode(id), 'dark');
    same('Цвет ' + id, brandOf([id]), m.BRAND_HEX[id]);
  }
  same('BRAND_HEX.light = --brand светлых тем', m.BRAND_HEX.light, brandOf(['light', 'aurora']));
  same('BRAND_HEX.dark = --brand тёмных тем', m.BRAND_HEX.dark, brandOf(['dark', 'aurora2', 'cosmos']));
}

if (failures) {
  console.error(`\nnative tab bar: ${failures} провал(ов), ${passed} прошло`);
  process.exit(1);
}
console.log(`✓ native tab bar: ${passed} проверок`);
