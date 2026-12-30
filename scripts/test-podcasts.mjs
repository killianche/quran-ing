import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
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
    assert.equal(l.cover, '/podcasts/covers/' + l.id + '.jpg');
    if (shared.has(l.id)) assert.equal(shared.get(l.id), l.src);
    shared.set(l.id, l.src);
  }
}
console.log('Verified', tracks.length, 'podcast entries and', shared.size, 'unique files');

const { searchText, searchWords, makeSingle } = await import('../src/lib/podcastModel.ts');
const { lectures } = await import('../src/content/podcasts.ts');
assert.ok(lectures.length >= 15);
assert.equal(new Set(lectures.map((l) => l.id)).size, lectures.length);
for (const lecture of lectures) {
  assert.ok(lecture.title && lecture.author && lecture.seconds > 0 && lecture.bytes > 0);
  const audio = new URL(lecture.src);
  assert.equal(audio.protocol, 'https:');
  assert.ok(audio.pathname.endsWith('/' + lecture.id + '.m4a'));
  assert.ok(statSync(new URL('../public' + lecture.cover, import.meta.url)).size > 0);
}
console.log('Verified', lectures.length, 'standalone recordings and bundled covers');
const example = {
  ...tracks[0],
  title: 'Уповай на Аллаха и добьёшься всего, чего захочешь!',
  author: 'Шейх АбдурРаззак Аль-Бадр',
};
const single = makeSingle(example);
assert.equal(single.single, true);
assert.equal(single.lessons[0], example);
const text = searchText(single, example);
for (const q of ['бадр уповай', 'УПОВАЙ! добьешься', 'аллах  Аль Бадр', 'лекция упов']) {
  assert.ok(
    searchWords(q).every((word) => text.includes(word)),
    q,
  );
}
assert.ok(!searchWords('намаз уповай').every((word) => text.includes(word)));
assert.ok(!searchText(podcasts[0], tracks[0]).includes('лекция'));
assert.ok(lectures.every((l) => !shared.has(l.id) && l.cover.endsWith('/' + l.id + '.jpg')));
console.log('Standalone lectures and multi-word search passed');

const { catalogFeed, lessonCount } = await import('../src/lib/podcastModel.ts');
const seriesA = { p: course, l: lessons[0] };
const seriesB = { p: { id: 'other' }, l: lessons[1] };
const talk = { p: { single: true }, l: lessons[2] };
const talk2 = { p: { single: true }, l: { id: 'd' } };
const catalogue = [talk, seriesA, talk2, seriesB, { p: course, l: lessons[1] }, talk];
assert.deepEqual(catalogFeed(catalogue, false), [talk, talk2, seriesA, seriesB]);
assert.deepEqual(catalogFeed(catalogue, true), [talk, seriesA, talk2, seriesB]);
assert.deepEqual(catalogFeed([seriesA], false), [seriesA]);
assert.deepEqual(catalogFeed([talk], false), [talk]);
assert.deepEqual(catalogFeed([], false), []);
assert.deepEqual(catalogFeed([seriesA, seriesB, talk], false), [talk, seriesA, seriesB]);
const singles = Array.from({ length: 7 }, (_, i) => ({ p: talk.p, l: { id: 'single-' + i } }));
const mixed = [...singles, seriesA, seriesB];
assert.deepEqual(catalogFeed(mixed, false), mixed);
assert.deepEqual(catalogFeed(mixed, false), mixed);
assert.deepEqual([1, 2, 8, 11, 21, 112].map(lessonCount), [
  '1 урок',
  '2 урока',
  '8 уроков',
  '11 уроков',
  '21 урок',
  '112 уроков',
]);
console.log('Flat catalogue and Russian lesson counts passed');

const { quickTopics, quickAuthor } = await import('../src/lib/podcastModel.ts');
assert.equal(quickTopics('Сира пророка ﷺ'), 'Сира');
assert.equal(quickTopics('Важность намаза'), 'Намаз');
assert.equal(quickTopics('Лекции'), '');
assert.equal(quickTopics('Акида'), 'Акида');
assert.equal(quickAuthor('Шейх Абдурразак Аль-Бадр'), quickAuthor('Шейх АбдурРаззак Аль Бадр'));
assert.equal(quickAuthor('Шейх Усман Аль Хамис'), 'Усман Аль Хамис');
console.log('Quick topic and author labels passed');

const { podcastDirectory } = await import('../src/lib/podcastModel.ts');
const sample = [
  { l: { id: 'a', topic: 'Лекции', author: 'Шейх Абдурразак Аль-Бадр' } },
  { l: { id: 'b', topic: 'Сира пророка ﷺ', author: 'Шейх АбдурРаззак Аль Бадр' } },
  { l: { id: 'c', topic: 'Лекции', author: 'Назир Дзейтов' } },
];
for (const field of ['topic', 'author']) {
  const index = podcastDirectory([...sample, sample[0]], field);
  assert.equal(index.length, 2);
  assert.deepEqual(index.map(group => group.items.map(row => row.l.id)),
    field === 'topic' ? [['a', 'c'], ['b']] : [['a', 'b'], ['c']]);
  assert.deepEqual(podcastDirectory([], field), []);
  const actual = [...tracks, ...lectures].map(l => ({ l }));
  const groups = podcastDirectory(actual, field);
  assert.equal(groups.flatMap(g => g.items).length, new Set(actual.map(row => row.l.id)).size);
}
const { buildCatalog, playbackKey, keyFor } = await import('../src/lib/podcastModel.ts');
// An existing standalone can become lesson one and still keep its original history.
const placements = buildCatalog(podcasts, lectures).flatMap(p => p.lessons.map(l => ({ p, l })));
const standalonePlacements = placements.filter(({ p }) => p.single);
const merzhoev = podcastDirectory(standalonePlacements, 'author')
  .find(group => group.title === 'Хусейн Мержоев');
assert.ok(merzhoev);
const batch = ['CZpi1HDOIgA', 'bpdLAJmpcYo', 'be3vaH0UlZc', '2aL9V1nG6dI',
  'RMOD9M6gXsA', 'MdO5knsWMOQ', 'VDlBaCjk25E', 'KBw8ByN88fo'];
const listed = merzhoev.items.map(({ l }) => l.id).filter(id => batch.includes(id));
const prayerId = 'be3vaH0UlZc';
const prayerSeries = podcasts.find(p => p.lessons.some(l => l.id === prayerId));
if (prayerSeries) {
  // Shared entries are indexed ahead of unlinked lectures in buildCatalog.
  assert.deepEqual(listed, [prayerId, ...batch.filter(id => id !== prayerId)]);
  assert.equal(prayerSeries.lessons[0].id, prayerId);
  assert.equal(prayerSeries.lessons[0].alsoStandalone, true);
  assert.equal(keyFor(prayerSeries, prayerSeries.lessons[0]), 'single:be3vaH0UlZc/be3vaH0UlZc');
} else {
  assert.deepEqual(listed, batch);
}
const original = standalonePlacements.filter(({ l }) => l.id === prayerId);
assert.equal(original.length, 1);
assert.equal(keyFor(original[0].p, original[0].l), 'single:be3vaH0UlZc/be3vaH0UlZc');
assert.equal(catalogFeed(placements, false).filter(({ l }) => l.id === prayerId).length, 1);
assert.ok(merzhoev.items.every(({ l }) => searchText(makeSingle(l), l).includes('мержоев')));
console.log('Topic and author directories group the filtered catalogue without duplicates');


const { endAction, podcastMode, PODCAST_JUMP } = await import('../src/lib/podcastModel.ts');
assert.equal(PODCAST_JUMP, 10);
assert.equal(podcastMode(undefined, false), 'next');
assert.equal(podcastMode('next', true), 'stop');
assert.equal(podcastMode('repeat', true), 'repeat');
assert.equal(podcastMode('invalid', false), 'next');
assert.equal(endAction('next', 0, 2), 'next');
assert.equal(endAction('next', 1, 2), 'stop');
assert.equal(endAction('next', 0, 1), 'stop');
assert.equal(endAction('repeat', 1, 2), 'repeat');
assert.equal(endAction('repeat', 0, 1), 'repeat');
assert.equal(endAction('stop', 0, 2), 'stop');
console.log('Podcast end actions and 10-second seeks passed');

const { cycleMode, wavePath } = await import('../src/lib/podcastModel.ts');
assert.equal(cycleMode('next', false), 'repeat');
assert.equal(cycleMode('repeat', false), 'stop');
assert.equal(cycleMode('stop', false), 'next');
assert.equal(cycleMode('stop', true), 'repeat');
assert.equal(cycleMode('repeat', true), 'stop');
assert.equal(wavePath(undefined), '');
assert.equal(wavePath([]), '');
assert.equal(wavePath([2, 10]), 'M2 10v4M6 2v20');
console.log('One-tap playback modes and waveform geometry passed');
for (const entry of [...tracks, ...lectures]) {
  assert.equal(entry.wave?.length, 40, entry.id);
  assert.ok(
    entry.wave.every((v) => Number.isInteger(v) && v >= 1 && v <= 10),
    entry.id,
  );
}
const { nextPodcastSpeed, podcastSpeed } = await import('../src/lib/podcastModel.ts');
assert.deepEqual([1, 1.25, 1.5].map(nextPodcastSpeed), [1.25, 1.5, 1]);
assert.deepEqual([0.75, 1, 1.25, 1.5, 1.75, 2, undefined].map(podcastSpeed), [1, 1, 1.25, 1.5, 1, 1, 1]);

const family = {
  ...course,
  id: 'family',
  lessons: lessons.map(l => ({ ...l, alsoStandalone: true, topic: 'Семья', author: 'Автор' })),
};
const related = { ...family, id: 'related', lessons: [family.lessons[0]] };
const otherTalk = { ...example, id: 'other' };
const both = buildCatalog([family, related], [otherTalk]);
const rows = both.flatMap(p => p.lessons.map((l, index) => ({ p, l, index })));
const allEntries = catalogFeed(rows, false);
assert.deepEqual(allEntries.filter(x => 'lessons' in x), []);
assert.equal(allEntries[0].p, family);
const { remainingTopics } = await import('../src/lib/podcastModel.ts');
const groupsByTopic = podcastDirectory(rows, 'topic');
assert.deepEqual(remainingTopics(groupsByTopic,[family, related]).map(g => g.title), [otherTalk.topic]);
assert.deepEqual(remainingTopics(groupsByTopic,[related]), groupsByTopic);
assert.deepEqual(remainingTopics(groupsByTopic,[]), groupsByTopic);
assert.deepEqual(allEntries.filter(x => 'l' in x).map(x => x.l.id), ['a', 'b', 'c', 'other']);
assert.deepEqual(catalogFeed(rows, true).map(x => x.l.id), ['a', 'b', 'c', 'other']);
for (const field of ['topic', 'author']) {
  assert.equal(podcastDirectory(rows, field).flatMap(g => g.items).length, 4);
}
for (const l of family.lessons) {
  const individual = both.filter(p => p.single && p.lessons[0].id === l.id);
  assert.equal(individual.length, 1);
  const [one] = individual;
  assert.equal(one.lessons.length, 1);
  assert.equal(one.lessons[0], l);
  assert.equal(keyFor(family, l), keyFor(one, l), 'one listening history');
  assert.notEqual(playbackKey(family, l), playbackKey(one, l), 'restore the player that was actually used');
}
assert.equal(keyFor(course, lessons[0]), 'one/a');
assert.deepEqual(buildCatalog([course], []), [course]);
console.log('Series and individual listings share files and progress without changing playback context');

const tagged = {
  ...example,
  title: 'Пятничная хутба',
  author: 'Назир Дзейтов',
  tags: ['Саад ибн Муаз', 'Сподвижники'],
};
const taggedText = searchText(makeSingle(tagged), tagged);
for (const q of ['СААД ИБН МУАЗ', 'са’ад', "са'ад", 'Саад Дзейтов', 'муаз сподвижники']) {
  assert.ok(searchWords(q).every(w => taggedText.includes(w)), q);
}
assert.ok(!searchWords('Саад разводы').every(w => taggedText.includes(w)));
assert.equal(makeSingle(tagged).topic, tagged.topic);
assert.equal(makeSingle(tagged).single, true);
console.log('Lesson tags are searchable independently of title, topic and series');

const { readManifest, catalogRoot } = await import('../src/lib/podcastManifest.ts');
const remote = { ...lectures[0], cover: catalogRoot + 'a'.repeat(64) + '.jpg' };
const manifest = { version: 1, series: [], lectures: [remote] };
const parse = (data) => readManifest(JSON.stringify(data));
assert.deepEqual(parse(manifest), manifest);
for (const change of [
  { cover: 'file:///private/file.jpg' }, { src: 'https://example.com/track.m4a' },
  { src: catalogRoot + '../malformed.m4a' }, { seconds: -10 }, { bytes: 300000000 },
  { id: '../bad' }, { tags: [{}] }, { author: ' ' }, { wave: [0] },
]) {
  assert.throws(() => parse({ ...manifest, lectures: [{ ...remote, ...change }] }));
}
assert.throws(() => parse({ ...manifest, version: 2 }));
assert.throws(() => parse({ ...manifest, lectures: [] }));
assert.throws(() => parse({ ...manifest, lectures: [remote, remote] }));
const liveCourse = { ...podcasts[0], lessons: [remote], cover: catalogRoot + 'b'.repeat(64) + '.png' };
const multiple = { version: 1, lectures: [], series: [liveCourse, { ...liveCourse, id: 'another' }] };
assert.deepEqual(parse(multiple), multiple);
assert.throws(() => parse({ ...multiple, series: [liveCourse, liveCourse] }));
assert.equal(keyFor(liveCourse,{ ...remote, historyKey: 'saved' }), 'saved');
console.log('Server snapshot, shared history, invalid media, duplicate IDs and schema checks passed');

const { ListenMeter, credit, rankLessons, listenCount, moscowDay } = await import('../src/lib/listenModel.ts');
const meter = new ListenMeter();
const tickListen = (sec, pos, rate = 1, active = true) => meter.sample(sec * 1000, pos, rate, active);
assert.equal(tickListen(0, 103), 0);
assert.equal(tickListen(10, 113), 10);
assert.equal(tickListen(11, 400), 0);
assert.equal(tickListen(12, 399), 0);
assert.equal(tickListen(13, 400, 1, false), 0);
assert.equal(tickListen(150, 400), 0);
assert.equal(tickListen(151, 400), 0);
assert.equal(tickListen(152, 401.5, 1.5), 0);
assert.equal(tickListen(172, 431.5, 1.5), 20);
meter.reset();
assert.equal(tickListen(192, 433, 1.5), 0);
assert.equal(moscowDay(Date.parse('2026-12-31T21:00Z')), '2027-01-01');
assert.equal(listenCount(111),'111 прослушиваний');
assert.equal(listenCount(21),'21 прослушивание');
const scores = Object.fromEntries(Array.from({length:12},(_,i)=>[String(i),{week:i,total:100-i}]));
const rankedRows = Object.keys(scores).map(id=>({l:{id}}));
assert.deepEqual(rankLessons([...rankedRows,rankedRows[11]],scores,'week').map(r=>r.l.id),
  ['11','10','9','8','7','6','5','4','3','2']);
assert.equal(rankLessons(rankedRows,scores,'total')[0].l.id,'0');
assert.deepEqual(rankLessons([rankedRows[0]],scores,'week'),[]);
console.log('Listening time, speed, seek, pause, Moscow days and unique rankings passed');
const firstListen = credit(undefined, 29.9, 30000);
assert.equal(firstListen.qualified, false);
const resumedListen = credit(firstListen.session, 0.11, 60110);
assert.equal(resumedListen.qualified, true);
assert.equal(credit(resumedListen.session, 4000, 4060110).qualified, false);
assert.equal(credit(resumedListen.session, 31, 60110+1831000).qualified, true);
assert.equal(credit(firstListen.session, 1, 30000+1801000).qualified, false);

const { collectionButtons, matchesLecture } = await import('../src/lib/podcastModel.ts');
const taggedRows = [{l: {...remote, tags: ['Сподвижники', 'Саад ибн Муаз']}}, {l:{...remote, tags:['сподвижники']}}];
const buttons = [{query:'сподвижники',label:'Истории сподвижников',hidden:false},
  {query:'Саад ибн Муаз', label:'Саад', hidden:true}];
assert.throws(() => parse({...manifest,searchButtons:[{query: '',label:'Нельзя',hidden:false}]}));
assert.deepEqual(parse({...manifest,searchButtons:buttons}).searchButtons,buttons);
assert.equal(collectionButtons(taggedRows,[]).length,2);
assert.deepEqual(collectionButtons(taggedRows,buttons),[buttons[0]]);
assert.equal(matchesLecture('истории сподвижников',searchWords('сподвижники')),true);
assert.equal(matchesLecture('истории сподвижников',searchWords('пророк сподвижники')),false);
assert.equal(matchesLecture(taggedText,searchWords('Саад ибн Муаз')),true);
console.log('Search-backed collection buttons, inflections, hidden tags and captions passed');

import { recommend, newestFirst, visit, interestScore } from '../src/lib/lectureRecommendations.ts';
const now = Date.now();
const heard = (done = false, seconds = 120) => ({ done, seconds, at: now });
assert.equal(interestScore(heard(false,119),now),0);
assert.equal(interestScore(heard(),now),1);
assert.equal(interestScore(heard(true),now),3);
assert.equal(interestScore(heard(true),now+31*86400000),0);
const third = visit(visit(visit(undefined,'a'),'b'),'c');
assert.equal(third.days,3);
assert.deepEqual(visit(third,'c'),third);
const rec = (id,topic,author,seconds = 800) => ({l:{id,author,topic,title:id,seconds}});
const pool = [
  rec('a','Вера','А'),rec('b','Коран','Б'),rec('c','Семья','В'),
  rec('d','Вера','А'),rec('e','Коран','Б'),rec('f','Семья','В'),
  rec('g','Семья','Г'),rec('h','Семья','Д',300),rec('h','Семья','Д',300),
];
const options = {now, history:{a:heard(true),b:heard(true),c:heard()}, excluded:['a','b','c']};
const basic = recommend(pool,options);
assert.deepEqual(basic.map(p=>p.item.l.id),['d','e','f','g','h']);
assert.equal(basic[0].score,5);
const surprise = recommend(pool,{...options,discover:true});
assert.deepEqual(surprise.map(p=>p.item.l.id),['d','e','h','f','g']);
assert.equal(surprise[2].discovery,7);
assert.equal(surprise[2].reason,'Новый автор');
assert.equal(recommend(pool,{...options,topic:'Семья'}).length,3);
assert.equal(recommend(pool,{...options,excluded:pool.map(r=>r.l.id)}).length,0);
assert.equal(recommend(pool,{...options,skip:['f']})[2].item.l.id,'g');
assert.equal(newestFirst(pool.map((r,i)=>({l:{...r.l,addedOrder:i+1}})))[0].l.id,'h');
console.log('PASS local interests, day rotation, new author and sorting');
