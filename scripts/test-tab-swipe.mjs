// Корневые разделы открываются кнопками. Свайп остаётся внутри каталога.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
const pager = read('components/TabPager.tsx');
assert.doesNotMatch(pager, /scrollSnapType|onSettle|overflowX: 'auto'|touchstart|scrollLeft/);
assert.match(pager, /data-tab-scroller/);
assert.match(pager, /touchAction: 'pan-y pinch-zoom'/);
const ids = ['quran', 'azkar', 'player', 'feed', 'podcasts', 'questions', 'afisha'];
for (const file of ['components/TabBar.tsx', 'lib/nativeTabBar.ts']) {
  const tabs = [...read(file).matchAll(/{ id: '([a-z]+)', (?:label|title): '([^']+)'/g)];
  assert.deepEqual(tabs.map(t => t[1]), ids);
  assert.deepEqual(tabs.map(t => t[2]), ['Коран', 'Азкары', 'Плеер', 'Shorts', 'Лекции', 'Вопрос-ответ', 'Афиша']);
}
assert.match(pager, /inert:/);
assert.match(pager, /aria-hidden/);
assert.doesNotMatch(read('App.tsx'), /onSettle=|setLiveTab/);
const lectures = read('screens/Podcasts.tsx');
const sections = lectures.match(/const sections = \[([\s\S]*?)\] as const/)?.[1] ?? '';
assert.deepEqual([...sections.matchAll(/label: '([^']+)'/g)].map(match => match[1]),
  ['Главная', 'Тренды', 'Новинки', 'Темы', 'Авторы']);
assert.match(lectures, /if \(next === 'trends'\) setTrendPeriod\('month'\)/);
assert.doesNotMatch(lectures, /Топ-10 \{period/);

assert.match(sections, /'Тренды', icon:/);
assert.doesNotMatch(lectures, /key: 'downloads'/);
assert.match(lectures, /Только скачанные/);
assert.match(lectures, /className="pod-periods" role="radiogroup"/);
const { podcastSwipe } = await import('../src/lib/podcastSwipe.ts');
for (const [dx, dy, expected] of [
  [-105, 8, 1], [80, -4, -1], [49, 1, 0], [0, 130, 0], [90, 75, 0],
  [-91, -75, 0], [-50, 0, 1], [50, 0, -1], [10, -10, 0],
]) {
  assert.equal(podcastSwipe(dx, dy), expected);
}
console.log('test-tab-swipe: основной экран фиксирован, жест каталога проверен');

const { startSwipe, swipeStep, keepSwipe } = await import('../src/lib/horizontalSwipe.ts');
const point = (clientX, clientY = 0, identifier = 1) => ({ clientX, clientY, identifier });
for (const x of [23, 24, 376, 377]) {
  assert.equal(!!startSwipe(point(x), 400), x === 24 || x === 376);
}
const start = startSwipe(point(200), 400);
assert.equal(keepSwipe(start, point(201, 13)), false);
assert.equal(keepSwipe(start, point(201, 12)), true);
assert.equal(swipeStep(start, point(150, 0, 2)), 0);
for (const [x, y, left, right] of [
  [150, 0, true, false], [250, 0, false, true], [151, 0, false, false],
  [290, 75, false, false], [120, 50, true, false], [280, 51, false, false],
]) {
  assert.equal(swipeStep(start, point(x, y)) === 1, left);
  assert.equal(swipeStep(start, point(x, y)) === -1, right);
}
console.log('Player mode swipe: thresholds, vertical lock, edges and direction OK');

await import('../prototypes/audio-feed/gesture.test.mjs');
