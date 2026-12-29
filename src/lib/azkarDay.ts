import type { AzkarEntry } from './azkar';

type Day = { date: string; counts: Record<string, number> };
const key = 'azkar.day.v1';
// При переполнении хранилища чтение может работать, но возвращать старый счёт.
let unsaved: Day | undefined;

export function readDay(): Day {
  const date = new Date().toDateString();
  if (unsaved?.date === date) return unsaved;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (saved?.date === date && saved.counts && typeof saved.counts === 'object') {
      const counts: Day['counts'] = {};
      for (const [id, n] of Object.entries(saved.counts)) {
        if (typeof n === 'number' && Number.isSafeInteger(n) && n > 0) counts[id] = n;
      }
      return { date, counts };
    }
  } catch { /* Нет доступа или повреждена запись. */ }
  return { date, counts: {} };
}

export function changeCount(entry: AzkarEntry, reset = false) {
  const day = readDay();
  const n = day.counts[entry.id] ?? 0;
  const value = reset ? 0 : Math.min(entry.recommended_count || 1, n + 1);
  const updated = { date: day.date, counts: { ...day.counts, [entry.id]: value } };
  try {
    localStorage.setItem(key, JSON.stringify(updated));
    unsaved = undefined;
  } catch { unsaved = updated; }
  return updated;
}

export function completed(entry: AzkarEntry, counts: Day['counts']) {
  return (counts[entry.id] ?? 0) >= (entry.recommended_count || 1);
}
