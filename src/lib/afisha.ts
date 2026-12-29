// The republic uses Moscow time (UTC +3). Store dates as local calendar days.
export interface Listing {
  id: string;
  title: string;
  speaker: string;
  topic: string;
  place: string;
  city: string;
  address: string;
  description: string;
  photo: string;
  start: string;
  until: string; // first unpublished day
  days: number[]; // ISO, Monday = 1
  date: string;
  time: string;
}

export const dayInIngushetia = (ms = Date.now()) => new Date(ms + 10800000).toISOString().slice(0, 10);
const atMidnight = (day: string) => Date.parse(day + 'T00:00:00Z');
export const addDays = (day: string, n: number) =>
  new Date(atMidnight(day) + n * 86400000).toISOString().slice(0, 10);
function validDate(d: string) {
  return /^20\d\d-\d\d-\d\d$/.test(d) && Number.isFinite(atMidnight(d)) && addDays(d, 0) === d;
}
export function isListing(value: unknown): value is Listing {
  if (!value || typeof value !== 'object') return false;
  const x = value as Partial<Listing>;
  if (
    ![
      x.title,
      x.topic,
      x.city,
      x.address,
      x.place,
      x.speaker,
      x.time,
      x.start,
      x.until,
      x.date,
      x.id,
      x.photo,
      x.description,
    ].every((s) => typeof s === 'string')
  )
    return false;
  return !!(
    x.id &&
    /^[a-f0-9]{32}$/.test(x.id) &&
    (x.photo === '' || (x.photo && /^[a-f0-9]{64}$/.test(x.photo))) &&
    x.title?.trim() &&
    x.start &&
    x.until &&
    validDate(x.start) &&
    validDate(x.until) &&
    x.start < x.until &&
    (x.time === '' || x.time === 'isha' || (x.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time))) &&
    Array.isArray(x.days) &&
    (x.days.length
      ? !x.date && x.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)
      : x.date === '' || (x.date && validDate(x.date) && x.date >= x.start && x.date < x.until))
  );
}

export function nextSlot(e: Listing, day: string) {
  if (day < e.start || day >= e.until) return null;
  if (e.date) return e.date >= day && e.date < e.until ? e.date : null;
  for (let i = 0; i < 7; i++) {
    const d = addDays(day, i);
    if (d >= e.until) break;
    if (e.days.includes(new Date(atMidnight(d)).getUTCDay() || 7)) return d;
  }
  return null;
}
export function agenda(items: Listing[], day: string, todayOnly: boolean) {
  return items
    .flatMap((event) => {
      if (!event.date && !event.days.length) {
        return !todayOnly && event.start <= day && day < event.until ? [{ event, day: '' }] : [];
      }
      const slot = nextSlot(event, day);
      return slot && (!todayOnly || slot === day) ? [{ event, day: slot }] : [];
    })
    .sort(
      (a, b) =>
        Number(!a.day) - Number(!b.day) ||
        a.day.localeCompare(b.day) ||
        Number(!a.event.time) - Number(!b.event.time) ||
        a.event.time.localeCompare(b.event.time) ||
        a.event.title.localeCompare(b.event.title, 'ru'),
    );
}
export function dateLabel(day: string, withWeekday = false) {
  const label = new Date(atMidnight(day)).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    weekday: withWeekday ? 'long' : undefined,
    timeZone: 'UTC',
  });
  return label[0].toUpperCase() + label.slice(1);
}
export function scheduleLabel(e: Listing) {
  const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const weekdays = days.filter((_, index) => e.days.includes(index + 1));
  return e.date
    ? dateLabel(e.date, true)
    : weekdays.length === 7
      ? 'Ежедневно'
      : weekdays.join(', ');
}
