import { SURAH_BY_NUMBER } from '../content/surahs';

// Сохраняем прежний формат списка: старые версии знают только адреса.
const KEY = 'ayahBookmarks';
const TIMES = 'ayahBookmarkTimes';

export function readBookmarks(): Set<string> {
  try {
    const arr: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(arr)) return new Set(arr.filter(x => typeof x === 'string'));
  } catch { /* Недоступное хранилище не должно мешать чтению. */ }
  return new Set();
}

function readTimes(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(TIMES) ?? '{}');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  } catch { /* При повреждении дат закладки остаются доступны. */ }
  return {};
}

export function isBookmarked(surah: number, ayah: number): boolean {
  return readBookmarks().has(`${surah}:${ayah}`);
}

function save(set: Set<string>, key: string, timestamp: number | null) {
  localStorage.setItem(KEY, JSON.stringify([...set]));
  const times = readTimes();
  if (timestamp === null) delete times[key];
  else times[key] = timestamp;
  try {
    if (Object.keys(times).length) localStorage.setItem(TIMES, JSON.stringify(times));
    else localStorage.removeItem(TIMES);
  } catch { /* При нехватке места сам адрес уже сохранён. */ }
}

export function removeBookmark(key: string) {
  const set = readBookmarks();
  if (set.delete(key)) save(set, key, null);
}

export function toggleBookmark(surah: number, ayah: number, now = Date.now()): boolean {
  const key = `${surah}:${ayah}`;
  const set = readBookmarks();
  const next = !set.has(key);
  if (next) set.add(key); else set.delete(key);
  save(set, key, next ? now : null);
  return next;
}

export type DiaryEntry = {
  key: string;
  surah: number;
  ayah: number;
  savedAt: number | null;
  time: string;
};

const pad = (n: number) => String(n).padStart(2, '0');

export function readDiary(): DiaryEntry[] {
  const times = readTimes();
  const entries: DiaryEntry[] = [];
  for (const key of readBookmarks()) {
    if (!/^[1-9]\d{0,2}:[1-9]\d{0,2}$/.test(key)) continue;
    const [surah, ayah] = key.split(':').map(Number);
    if (!SURAH_BY_NUMBER[surah] || ayah > SURAH_BY_NUMBER[surah].ayahs) continue;
    const stamp = times[key];
    const date = Number.isFinite(stamp) && stamp > 0 && stamp <= 8.64e15 ? new Date(stamp) : null;
    entries.push({
      key, surah, ayah, savedAt: date ? stamp : null,
      time: date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : '',
    });
  }
  return entries.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0)
    || a.surah - b.surah || a.ayah - b.ayah);
}

type Day<T> = {
  id: string;
  title: string;
  date: Date | null;
  items: T[];
};

function localDay(date: Date) {
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function groupBookmarks<T extends DiaryEntry>(entries: T[], now = new Date()): Day<T>[] {
  const today = localDay(now);
  const yesterday = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups: Day<T>[] = [];
  for (const entry of entries) {
    const date = entry.savedAt === null ? null : new Date(entry.savedAt);
    const id = date ? localDay(date) : 'undated';
    let group = groups[groups.length - 1];
    if (!group || group.id !== id) {
      const title = !date ? 'Без даты' : id === today ? 'Сегодня' : id === yesterday ? 'Вчера'
        : date.toLocaleDateString('ru-RU', {
          day: 'numeric', month: 'long', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
        });
      group = { id, date, title, items: [] };
      groups.push(group);
    }
    group.items.push(entry);
  }
  return groups;
}
