import type { Lesson, Podcast, SearchButton } from './podcastModel';

export const mediaRoot = 'https://quraning-audio.98-159-103-13.sslip.io/audio/podcasts/';
export const catalogRoot = mediaRoot + 'catalog/';
export interface Manifest {
  version: 1;
  searchButtons?: SearchButton[];
  series: Podcast[];
  lectures: Lesson[];
}
const text = (s: unknown) => typeof s === 'string' && s.length <= 500 && !!s.trim();
const image = (url: string, ext: string) =>
  typeof url === 'string' && url.startsWith(catalogRoot) && /^[a-f0-9]{64}$/.test(url.slice(catalogRoot.length, -4)) && url.endsWith(ext);

// The server runs the same checks before publishing. Reject the whole revision on any bad row.
export function readManifest(raw: string): Manifest {
  if (raw.length > 2_000_000) throw Error('Oversized catalog');
  const data: Manifest = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.series) || !Array.isArray(data.lectures)) throw Error('Unknown catalog');
  if (data.searchButtons !== undefined) {
    const buttons = data.searchButtons;
    if (!Array.isArray(buttons) || buttons.length > 200 || buttons.some(b =>
      !b || !text(b.query) || !text(b.label) || !/[\p{L}\p{N}]/u.test(b.query) ||
      typeof b.hidden !== 'boolean') || new Set(buttons.map(b => b.query)).size !== buttons.length)
      throw Error('Invalid collection buttons');
  }
  const ids = new Map<string, string>();
  const courses = new Set<string>();
  function check(l: Lesson) {
    if (!text(l.id) || !/^[\w-]{11}$/.test(l.id) || ![l.title, l.author, l.topic].every(text)
      || (l.narrator !== undefined && !text(l.narrator)) || l.source !== 'https://youtu.be/' + l.id
      || !image(l.cover, '.jpg') || !l.src.startsWith(mediaRoot)
      || !/^[\w-]+\/[\w-]+\.m4a$/.test(l.src.slice(mediaRoot.length))
      || !Number.isSafeInteger(l.bytes) || l.bytes <= 0 || l.bytes > 256_000_000
      || !Number.isFinite(l.seconds) || l.seconds <= 0
      || (l.addedOrder !== undefined && (!Number.isSafeInteger(l.addedOrder) || l.addedOrder < 1))
      || (l.tags !== undefined && (!Array.isArray(l.tags) || !l.tags.every(text)))
      || (l.alsoStandalone !== undefined && typeof l.alsoStandalone !== 'boolean')
      || !Array.isArray(l.wave) || l.wave.length !== 40 || !l.wave.every(n => Number.isInteger(n) && n >= 1 && n <= 10))
      throw Error('Invalid lecture');
    const value = JSON.stringify(l);
    if (ids.has(l.id) && ids.get(l.id) !== value) throw Error('Conflicting lecture');
    ids.set(l.id, value);
  }
  for (const p of data.series) {
    if (!text(p.id) || !/^[\w-]+$/.test(p.id) || courses.has(p.id) || p.single !== undefined
      || ![p.title,p.topic,p.author].every(text) || !image(p.cover,'.png')
      || !Array.isArray(p.lessons) || !p.lessons.length || new Set(p.lessons.map(l => l.id)).size !== p.lessons.length)
      throw Error('Invalid series');
    courses.add(p.id);
    p.lessons.forEach(check);
  }
  for (const l of data.lectures) {
    if (ids.has(l.id)) throw Error('Duplicate lecture');
    check(l);
  }
  if (!ids.size) throw Error('Empty catalog');
  return data;
}
