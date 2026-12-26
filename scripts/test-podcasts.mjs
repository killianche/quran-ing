import assert from 'node:assert/strict';
import { position, summary, normalize, timeLabel } from '../src/lib/podcastModel.ts';
const lessons = ['a', 'b', 'c'].map((id) => ({ id, title: id, seconds: 120, src: id + '.mp3' }));
const course = { id: 'one', lessons };
const log = {
  'one/a': { done: true, seconds: 120 },
  'one/b': { seconds: 32, done: false },
  'two/c': { done: true, seconds: 120 },
};
assert.deepEqual(summary(course, log, 'one/b'), { count: 1, index: 1 });
assert.deepEqual(summary(course, log, 'two/c'), { count: 1, index: 1 });
assert.deepEqual(summary(course, {}, null), { count: 0, index: 0 });
assert.equal(position(log['one/a'], 120), 0);
assert.equal(position(log['one/b'], 120), 32);
assert.equal(position({ seconds: -1 }, 120), 0);
assert.equal(position({ seconds: 150 }, 120), 0);
assert.equal(timeLabel(3662), '1:01:02');
assert.equal(normalize('  ИӀа '), normalize('И1а'));
console.log('Podcast progress, resume, search and time checks passed');
const { durationGroup } = await import('../src/lib/podcastModel.ts');
assert.deepEqual([299, 300, 1200, 1201].map(durationGroup), ['short', 'medium', 'medium', 'long']);
const { podcasts } = await import('../src/content/podcasts.ts');
const tracks = podcasts.flatMap((p) => p.lessons);
assert.ok(podcasts.length >= 2 && tracks.length >= 27);
const shared = new Map();
for (const p of podcasts) {
  assert.ok(p.lessons.length > 0);
  assert.equal(new Set(p.lessons.map((l) => l.id)).size, p.lessons.length);
  for (const l of p.lessons) {
    assert.ok(l.id && l.title && l.author && l.seconds > 0 && l.bytes > 0 && l.src.startsWith('https://'));
    assert.equal(l.cover, "/podcasts/covers/" + l.id + ".jpg");
    if (shared.has(l.id)) assert.equal(shared.get(l.id), l.src);
    shared.set(l.id, l.src);
  }
}
console.log('Verified', tracks.length, 'podcast entries and', shared.size, 'unique files');
