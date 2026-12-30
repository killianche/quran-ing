import { lectureGuide } from '../content/lectureGuide.ts';
import { quickAuthor, quickTopics, type Lesson } from './podcastModel.ts';

type Row = { l: Lesson };
const added = (l: Lesson) => l.addedOrder ?? lectureGuide[l.id]?.added ?? Number.MAX_SAFE_INTEGER;
export function newestFirst<T extends Row>(rows: T[]) {
  return [...rows].sort((a, b) => added(b.l) - added(a.l));
}

export type Interest = { at: number; seconds: number; done: boolean };
export type Visit = { day: string; days: number };
export function visit(last: Visit | undefined, day: string) {
  return last?.day === day ? last : { day, days: (last?.days ?? 0) + 1 };
}
export const recentInterest = (entry: Interest, now: number) =>
  entry && entry.at <= now && now - entry.at < 30 * 86400000;
export function interestScore(entry: Interest, now: number) {
  if (!recentInterest(entry, now)) return 0;
  return entry.done ? 3 : entry.seconds >= 120 ? 1 : 0;
}
export function subject(l: Lesson) {
  return lectureGuide[l.id]?.topic || quickTopics(l.topic) || l.tags?.[0] || 'Другое';
}
export function recommendationTopics(rows: readonly Row[]) {
  const topics = new Set(rows.map(r => subject(r.l)));
  return [...new Set(['Намаз', 'Коран', 'История', ...topics])].filter(t => topics.has(t));
}

type Options = {
  now: number; history: Record<string, Interest>; excluded: string[];
  completed?: string[]; topic?: string; discover?: boolean; skip?: string[];
};

export function recommend<T extends Row>(rows: T[], options: Options) {
  const { history, now, topic, discover } = options;
  const unique = [...new Map(rows.map(item => [item.l.id, item])).values()];
  const authors = new Set<string>();
  const completed = new Set(options.completed);
  const previouslyHeard = new Set<string>();
  const topics = new Map<string, { score: number; count: number }>();
  for (const { l } of unique) {
    if (history[l.id]?.done && recentInterest(history[l.id], now)) completed.add(l.id);
    if (completed.has(l.id)) previouslyHeard.add(quickAuthor(l.author));
    const points = interestScore(history[l.id], now);
    if (!points) continue;
    authors.add(quickAuthor(l.author));
    const key = subject(l);
    const prev = topics.get(key);
    topics.set(key, { score: (prev?.score ?? 0) + points, count: (prev?.count ?? 0) + 1 });
  }
  const excluded = new Set([...options.excluded, ...completed]);
  const skip = new Set(options.skip);
  const pool = unique.filter(({ l }) => {
    const after = lectureGuide[l.id]?.after;
    return !excluded.has(l.id) && (!topic || subject(l) === topic) && (!after || completed.has(after));
  }).map(item => {
    const { l } = item;
    const theme = subject(l);
    const author = quickAuthor(l.author);
    const known = authors.has(author);
    const { score: affinity, count } = topics.get(theme) ?? { score: 0, count: 0 };
    const score = affinity + (known ? 2 : 0);
    const discovery = (known ? 0 : 4) + Math.min(3, count) + (l.seconds <= 600 ? 2 : 0);
    const reason = count > 1 ? 'Часто слушаете' : count ? 'По вашим интересам'
      : known ? 'Знакомый автор' : theme;
    return { item, theme, author, known, score, affinity, discovery, reason };
  });
  const starter = (row: Row) => lectureGuide[row.l.id]?.starter ?? 100;
  pool.sort((a,b) => Number(skip.has(a.item.l.id)) - Number(skip.has(b.item.l.id))
    || (authors.size ? b.score - a.score || b.affinity - a.affinity : starter(a.item) - starter(b.item)));
  const picks: typeof pool = [];
  // Apply the same diversity rule throughout the feed, keeping the original
  // ranking inside each group. Remove every pick, including discovery, once.
  while (pool.length) {
    const recent = picks.slice(-2);
    const different = (x: typeof pool[number]) => recent.every(p => p.author !== x.author);
    const diverse = (x: typeof pool[number]) => different(x) && (topic || recent.every(p => p.theme !== x.theme));
    if (discover && picks.length === 2) {
      const eligible = pool.filter(x => !x.known && !previouslyHeard.has(x.author) && x.affinity > 0 && different(x));
      eligible.sort((a,b) => Number(skip.has(a.item.l.id)) - Number(skip.has(b.item.l.id))
        || b.discovery - a.discovery || b.affinity - a.affinity || a.item.l.seconds - b.item.l.seconds);
      if (eligible.length) {
        pool.splice(pool.indexOf(eligible[0]), 1);
        picks.push({ ...eligible[0], reason: 'Новый автор' });
        continue;
      }
    }
    const next = pool.find(diverse) ?? pool.find(different)
      ?? pool.find(x => x.author !== recent[recent.length - 1]?.author) ?? pool[0];
    pool.splice(pool.indexOf(next), 1);
    picks.push(next);
  }
  return picks;
}
