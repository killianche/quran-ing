import type { Lesson, Podcast } from './podcastModel';

export const FEED_ID = 'local:short-lectures';

// Only explicit editorial selections. A recording can be in multiple collections.
export function shortLectures(recordings: readonly {l:Lesson}[]): Podcast | undefined {
  const ids = new Set<string>();
  const lessons: Lesson[] = [];
  for (const {l} of recordings) {
    if (!l.tags?.some(t=>t.trim().toLowerCase()==='аудиолента') || ids.has(l.id)) continue;
    ids.add(l.id);
    lessons.push({...l, historyKey: FEED_ID+'/'+l.id});
  }
  if (!lessons.length) return;
  return {id:FEED_ID, title:'Аудиолента', author:'', topic:'Аудиолента', cover:lessons[0].cover, lessons};
}
