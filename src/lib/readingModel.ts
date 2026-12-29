import inventory from '../content/isa.json' with { type: 'json' };
import { SURAH_BY_NUMBER } from '../content/surahs';
import { mediaRoot } from './podcastManifest';
import { foldSearch, type Lesson, type Podcast } from './podcastModel';

const id = 'readings:isa';
const localFile = {
  slot: 37, bytes: 559760, seconds: 67.917,
  sha256: '66bb1b70f6d717f0a3feaddff458705c43b75e7820abf07a42847868cb1d0405',
};
export function builtinSelection(cover: string): Selection {
  return readSelection(JSON.stringify({ version: 1, tracks: [localFile] }), cover)!;
}

export const readingRoot = mediaRoot + 'recitations/isa/';
export const reader = 'Иса Барахоев';
export interface Reading extends Lesson {
  surah: number | null;
  name: string;
  detail: string;
}
export interface Selection extends Podcast {
  lessons: Reading[];
}
export function isSelection(course?: Podcast): course is Selection {
  return course?.id === id;
}

export function readSelection(raw: string, cover: string): Selection | undefined {
  if (raw.length > 16000) throw Error('Oversized readings index');
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.tracks) || data.tracks.length > inventory.length)
    throw Error('Invalid readings index');
  const seen = new Set<number>();
  const lessons: Reading[] = [];
  const topic = 'Чтение Корана';
  // Keep a permanent attachment number even when only a subset is ready.
  // URLs, titles and ayah ranges cannot be overridden by the media server.
  for (const { slot, seconds, bytes, sha256 } of data.tracks) {
    const row = inventory.find(item => item.slot === slot);
    if (!row || seen.has(slot) || !Number.isFinite(seconds) || seconds <= 0
        || Math.abs(seconds - row.seconds) > 1.5 || !Number.isSafeInteger(bytes)
        || bytes <= 0 || bytes > 12_000_000 || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256))
      throw Error('Invalid recitation');
    seen.add(slot);
    if (row.excluded) continue;
    const { surah, detail } = row;
    const name = surah ? SURAH_BY_NUMBER[surah].transliteration : 'Аяты из четырёх сур';
    lessons.push({
      id: 'isa-' + slot, surah, name, detail, seconds, bytes, author: reader, topic,
      title: name + ' · ' + detail, source: 'https://t.me/Isa_Barahoev_Quran',
      src: slot === localFile.slot && sha256 === localFile.sha256
        ? '/recitations/isa-37.m4a' : readingRoot + sha256 + '.m4a',
      cover,
    });
  }
  if (!lessons.length) return undefined;
  const first = (item: Reading) => Number(item.detail.match(/\d+/)?.[0] ?? 0);
  lessons.sort((a,b) => (a.surah ?? 115) - (b.surah ?? 115) || first(a) - first(b));
  return { id, title: reader, author: reader, topic, cover, lessons };
}

export function findSelection(collection: Selection, query: string) {
  const words = foldSearch(query).split(' ');
  const first = query.trim().split(/\s+/)[0];
  const number = /^\d+$/.test(first) ? Number(first) : 0;
  const bySurah = collection.lessons.some(item => item.surah === number);
  if (bySurah) words.shift();
  return collection.lessons.filter(item => {
    if (bySurah && item.surah !== number) return false;
    const text = foldSearch(item.title);
    return words.every(w => text.includes(w));
  });
}
