export interface Lesson {
  addedOrder?: number;
  historyKey?: string;
  /** Also show this linked recording as an independent lecture in the main feed. */
  alsoStandalone?: boolean;
  /** Search terms independent of the display title, topic and series. */
  tags?: string[];
  wave?: number[];
  id: string;
  title: string;
  seconds: number;
  src: string;
  cover: string;
  author: string;
  narrator?: string;
  topic: string;
  source: string;
  bytes: number;
}
export interface Podcast {
  single?: boolean;
  id: string;
  title: string;
  author: string;
  topic: string;
  cover: string;
  lessons: Lesson[];
}
export type RecordEntry = { seconds: number; done: boolean; bookmark?: number };
export type Journal = Record<string, RecordEntry>;
// Restore the actual queue, but keep one progress/bookmark record for both listings.
export const playbackKey = (p: Pick<Podcast, 'id'>, l: Lesson) => p.id + '/' + l.id;
export const keyFor = (p: Pick<Podcast, 'id'>, l: Lesson) =>
  l.historyKey ?? (l.alsoStandalone ? 'single:' + l.id + '/' + l.id : playbackKey(p, l));
export function position(entry: RecordEntry | undefined, duration: number) {
  return entry && !entry.done && entry.seconds > 0 && entry.seconds < duration ? entry.seconds : 0;
}
export function summary(p: Pick<Podcast, 'id' | 'lessons'>, log: Journal, last: string | null) {
  const keys = p.lessons.map((l) => keyFor(p, l));
  const current = keys.findIndex((k) => k === last && !log[k]?.done);
  const first = keys.findIndex((k) => !log[k]?.done);
  return {
    count: keys.filter((k) => log[k]?.done).length,
    index: current >= 0 ? current : Math.max(first, 0),
  };
}
export function timeLabel(seconds: number) {
  const t = Math.max(0, Math.floor(seconds));
  const pad = (x: number) => String(x).padStart(2, '0');
  return (t >= 3600 ? Math.floor(t / 3600) + ':' : '') + pad(Math.floor(t / 60) % 60) + ':' + pad(t % 60);
}
export const normalize = (s: string) => s.trim().toLowerCase().replace(/[ӏi1]/g, 'ӏ');

export const durationGroup = (seconds: number) =>
  seconds < 300 ? 'short' : seconds <= 1200 ? 'medium' : 'long';

// The player accepts a queue. A standalone recording needs no series in SQLite.
export function makeSingle(l: Lesson): Podcast {
  return {
    id: 'single:' + l.id,
    single: true,
    title: 'Лекция',
    author: l.author,
    topic: l.topic,
    cover: l.cover,
    lessons: [l],
  };
}

export function buildCatalog(series: Podcast[], lectures: Lesson[]): Podcast[] {
  const individual = new Map<string, Lesson>();
  for (const p of series) {
    for (const lesson of p.lessons) {
      if (lesson.alsoStandalone && !individual.has(lesson.id)) individual.set(lesson.id, lesson);
    }
  }
  for (const lesson of lectures) individual.set(lesson.id, lesson);
  return [...series, ...Array.from(individual.values(), makeSingle)];
}

export function foldSearch(text: string) {
  return normalize(text)
    .replace(/ё/g, 'е')
    .replace(/(\p{L})['’‘ʼ`´](?=\p{L})/gu, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
export function searchText(p: Podcast, l: Lesson) {
  return foldSearch([p.title, p.topic, l.title, l.author, l.topic, l.narrator, ...(l.tags ?? [])].join(' '));
}
export function searchWords(query: string) {
  return foldSearch(query).split(' ').filter(Boolean)
    .map(word => word.replace(/^сподвижник(?:и|ов|ам|ами|ах|а|ом|у|е)$/, 'сподвижник'));
}

export function matchesLecture(text: string, words: readonly string[]) {
  return words.every(word => text.includes(word));
}

export interface SearchButton {
  query: string;
  label: string;
  hidden: boolean;
}

// A saved search works even before any recording has that exact tag.
export function collectionButtons(rows: readonly {l: Lesson}[], configured: SearchButton[]) {
  const buttons = new Map(configured.map(b => [foldSearch(b.query), b]));
  for (const {l} of rows) {
    for (const tag of l.tags ?? []) {
      const key = foldSearch(tag);
      if (key && !buttons.has(key)) buttons.set(key, { query:tag, label:tag, hidden:false });
    }
  }
  return Array.from(buttons.values()).filter(b => !b.hidden);
}

// A recording may have a standalone entry and multiple course entries.
// Keep one row with its original lesson number and playback queue.
export function catalogFeed<T extends { p: Podcast; l: Lesson }>(matches: readonly T[], searching: boolean) {
  const rows = new Map<string, T>();
  const standalone = new Set<string>();
  for (const row of matches) {
    if (row.p.single) standalone.add(row.l.id);
    if (!rows.has(row.l.id)) rows.set(row.l.id, row);
  }
  const unique = [...rows.values()];
  if (searching) return unique;
  // Keep standalone talks near the top without losing the order within courses.
  return unique.filter(row => standalone.has(row.l.id))
    .concat(unique.filter(row => !standalone.has(row.l.id)));
}

// A curated course supersedes a generated topic with exactly the same recordings.
// Keep the original directory for filtered browsing and deep links into topics.
export function remainingTopics<T extends { items: { l: Lesson }[] }>(groups: T[], courses: Podcast[]) {
  if (!courses.length) return groups;
  const key = (lessons: Lesson[]) => JSON.stringify(lessons.map(l => l.id).sort());
  const coursesByContent = new Set(courses.map(p => key(p.lessons)));
  return groups.filter(group => !coursesByContent.has(key(group.items.map(row => row.l))));
}

const ru = new Intl.PluralRules('ru');
export function lessonCount(n: number) {
  const form = ru.select(n);
  return n + ' ' + (form === 'one' ? 'урок' : form === 'few' ? 'урока' : 'уроков');
}

// Short labels for filters only. Keep the source credits and titles intact.
export function quickTopics(topic: string) {
  if (topic === 'Лекции') return '';
  if (topic === 'Важность намаза') return 'Намаз';
  if (topic === 'Сира пророка ﷺ') return 'Сира';
  return topic;
}

export function quickAuthor(author: string) {
  const name = author.replace(/^Шейх\s+/i, '');
  return /^Абдурраз{1,2}ак Аль[ -]Бадр$/i.test(name) ? 'Аль-Бадр' : name;
}

// A recording can occur in multiple series. Count it once and retain its playback context.
export function podcastDirectory<T extends { l: Lesson }>(rows: readonly T[], field: 'topic' | 'author') {
  const groups = new Map<string, { title: string; items: T[] }>();
  const seen = new Set<string>();
  for (const row of rows) {
    const { l } = row;
    if (seen.has(l.id)) continue;
    seen.add(l.id);
    const key = field === 'topic' ? l.topic : quickAuthor(l.author);
    const group = groups.get(key);
    if (group) group.items.push(row);
    else groups.set(key, { title: l[field], items: [row] });
  }
  return [...groups.values()].sort((a, b) => b.items.length - a.items.length || a.title.localeCompare(b.title, 'ru'));
}

export const PODCAST_JUMP = 10;
export type EndMode = 'next' | 'repeat' | 'stop';
export function podcastMode(value: unknown, single: boolean): EndMode {
  if (value === 'stop' || value === 'repeat') return value;
  return single ? 'stop' : 'next';
}
export function endAction(mode: EndMode, index: number, length: number): EndMode {
  return mode === 'next' && index + 1 >= length ? 'stop' : mode;
}

export function cycleMode(mode: EndMode, single: boolean): EndMode {
  if (mode === 'repeat') return 'stop';
  return single || mode === 'next' ? 'repeat' : 'next';
}

export function wavePath(wave?: number[]) {
  return wave?.map((h, i) => `M${4 * i + 2} ${12 - h}v${2 * h}`).join('') ?? '';
}

export function podcastSpeed(saved: unknown): number {
  return saved === 1.25 || saved === 1.5 ? saved : 1;
}

export function nextPodcastSpeed(current: number): number {
  return current === 1 ? 1.25 : current === 1.25 ? 1.5 : 1;
}
