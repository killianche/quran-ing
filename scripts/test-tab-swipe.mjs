// Корневые разделы открываются кнопками. Свайп остаётся внутри каталога.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
const pager = read('components/TabPager.tsx');
assert.doesNotMatch(pager, /scrollSnapType|onSettle|overflowX: 'auto'|touchstart|scrollLeft/);
assert.match(pager, /data-tab-scroller/);
assert.match(pager, /touchAction: 'pan-y pinch-zoom'/);
const ids = ['podcasts', 'quran', 'player', 'azkar', 'afisha'];
for (const file of ['components/TabBar.tsx', 'lib/nativeTabBar.ts']) {
  const tabs = [...read(file).matchAll(/{ id: '([a-z]+)', (?:label|title): '([^']+)'/g)];
  assert.deepEqual(tabs.map(t => t[1]), ids);
  assert.deepEqual(tabs.map(t => t[2]), ['Лекции', 'Коран', 'Плеер', 'Азкары', 'Афиша']);
}
assert.match(pager, /inert:/);
assert.match(pager, /aria-hidden/);
assert.doesNotMatch(read('App.tsx'), /onSettle=|setLiveTab/);
const { podcastSwipe } = await import('../src/lib/podcastSwipe.ts');
for (const [dx, dy, expected] of [
  [-105, 8, 1], [80, -4, -1], [49, 1, 0], [0, 130, 0], [90, 75, 0],
  [-91, -75, 0], [-50, 0, 1], [50, 0, -1], [10, -10, 0],
]) {
  assert.equal(podcastSwipe(dx, dy), expected);
}
console.log('test-tab-swipe: основной экран фиксирован, жест каталога проверен');
