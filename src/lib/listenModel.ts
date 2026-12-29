export const periods = { today: 'Сегодня', week: '7 дней', month: '30 дней', total: 'Всё время' };
export type Period = keyof typeof periods;
export type Counts = Record<string, Record<Period, number>>;
export type ListenEvent = { lesson: string; day: string; event: string };
export type Session = { seconds: number; last: number };

export function moscowDay(ms: number) {
  // Ingushetia uses Moscow time (UTC+3) throughout the year.
  return new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
}

// The media clock proves forward playback. The monotonic clock caps credit
// at real elapsed time, including at accelerated playback rates.
export class ListenMeter {
  private prev?: { ms: number; position: number; rate: number };
  reset() { this.prev = undefined; }
  sample(ms: number, position: number, rate: number, active: boolean) {
    const prev = this.prev;
    this.prev = active ? { ms, position, rate } : undefined;
    if (!active || !prev || prev.rate !== rate || !(rate > 0)) return 0;
    const wall = (ms - prev.ms) / 1000;
    const media = (position - prev.position) / rate;
    if (!(wall > 0 && media > 0) || media > wall + 0.2) return 0;
    return Math.min(media, wall);
  }
}

export function credit(previous: Session | undefined, seconds: number, now: number) {
  const elapsed = previous && now >= previous.last && now - previous.last < 1800000 + seconds * 1000
    ? previous.seconds : 0;
  const session = { last: now, seconds: Math.min(30, elapsed + seconds) };
  return { session, qualified: elapsed < 30 && session.seconds >= 30 };
}

const plural = new Intl.PluralRules('ru');
export function listenCount(n: number) {
  const form = plural.select(n);
  return n.toLocaleString('ru-RU') + ' ' + (form === 'one' ? 'прослушивание' :
    form === 'few' ? 'прослушивания' : 'прослушиваний');
}

export function rankLessons<T extends { l: { id: string } }>(rows: T[], counts: Counts, period: Period) {
  const score = (row: T) => counts[row.l.id]?.[period] ?? 0;
  const seen = new Set<string>();
  return rows.filter(row => {
    if (seen.has(row.l.id) || !score(row)) return false;
    seen.add(row.l.id);
    return true;
  }).sort((a,b) => score(b) - score(a)).slice(0, 10);
}
