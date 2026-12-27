import { useEffect, useState } from 'react';
import { scrollTabToTop } from '../components/TabPager';
import { agenda, dateLabel, dayInIngushetia, isListing, scheduleLabel, type Listing } from '../lib/afisha';
import '../styles/afisha.css';

const base = (
  import.meta.env.VITE_AFISHA_URL || 'https://quraning-audio.98-159-103-13.sslip.io/afisha'
).replace(/\/$/, '');
const paths = {
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-1a8 6 0 0 1 16 0v1Z',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  date: 'M3 10h18M8 3v4m8-4v4M7 5h10a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Zm0 9h2m3 0h2m-7 3h2',
  arrow: 'M6 18 18 6M7 6h11v11',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M3 5h4v4H3zm8 2h10M3 15h4v4H3zm8 2h10',
  ticket:
    'M4 5h16a1 1 0 0 1 1 1v3a3 3 0 0 0 0 6v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a3 3 0 0 0 0-6V6a1 1 0 0 1 1-1ZM15 5v3m0 3v2m0 3v3',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  more: 'm7 10 5 5 5-5',
  refresh: 'M20 11a8 8 0 1 0-1.3 5.5M20 5v6h-6',
};
function Glyph({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="21"
      height="21"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
const layouts = ['ticket', 'grid', 'list'] as const;
const names = { ticket: 'Билеты', grid: 'Сетка', list: 'Список' };
type Layout = (typeof layouts)[number];
function initialLayout() {
  try {
    return layouts.find((l) => l === localStorage.getItem('afisha.layout')) ?? 'ticket';
  } catch {
    return 'ticket';
  }
}

function Card({ event: e, day }: { event: Listing; day: string }) {
  const where = [e.city, e.address].filter(Boolean).join(', ');
  const [broken, fail] = useState(false);
  const time = e.time === 'isha' ? 'После Иша-намаза' : e.time;
  return (
    <article>
      <details>
        <summary>
          <span className="af-picture">
            {!broken ? (
              <img src={base + '/pictures/' + e.photo} alt="" onError={() => fail(true)} />
            ) : (
              <Glyph name="date" />
            )}
          </span>
          <span className="af-info">
            <span className="af-schedule">
              <b>
                <Glyph name="clock" />
                {time}
              </b>
              {!e.date && <span>{scheduleLabel(e)}</span>}
            </span>
            <strong>{e.title}</strong>
            <span className="af-topic">{e.topic}</span>
            <span className="af-speaker">
              <Glyph name="person" />
              {e.speaker}
            </span>
          </span>
          <span className="af-venue">
            <Glyph name="pin" />
            <span>
              {e.city} · {e.place}
            </span>
            <Glyph name="more" />
          </span>
        </summary>
        <div className="af-detail">
          <p>
            <b>{dateLabel(day, true)}</b> · {time}
            {e.time !== 'isha' && ' МСК'}
          </p>
          {!e.date && <p>Каждую неделю · {scheduleLabel(e)}</p>}
          {e.description && <p>{e.description}</p>}
          <a
            target="_blank"
            rel="noopener noreferrer"
            href={'https://yandex.ru/maps/?text=' + encodeURIComponent(where + ', ' + e.place)}
          >
            <Glyph name="pin" />
            <span>
              {where}
              <br />
              {e.place}
            </span>
            <Glyph name="arrow" />
          </a>
        </div>
      </details>
    </article>
  );
}
export default function Afisha({ active }: { active: boolean }) {
  const [layout, setLayout] = useState<Layout>(initialLayout);
  const next = layouts[(layouts.indexOf(layout) + 1) % layouts.length];
  function changeLayout() {
    setLayout(next);
    try {
      localStorage.setItem('afisha.layout', next);
    } catch {
      /* Preference is optional in private webviews. */
    }
    scrollTabToTop('afisha');
  }
  const [day, setDay] = useState(() => dayInIngushetia());
  const [items, setItems] = useState<Listing[]>();
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const [filter, choose] = useState<'today' | 'all'>();
  useEffect(() => {
    if (!active) return;
    let request: AbortController | undefined;
    let timeout: number;
    async function load() {
      if (document.hidden) return;
      setDay(dayInIngushetia());
      request?.abort();
      clearTimeout(timeout);
      const controller = new AbortController();
      request = controller;
      timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const r = await fetch(base + '/events', { cache: 'no-store', signal: controller.signal });
        if (!r.ok) throw Error();
        const data: unknown = await r.json();
        if (!Array.isArray(data) || !data.every(isListing)) throw Error();
        if (controller === request) {
          setItems(data);
          setFailed(false);
        }
      } catch {
        if (controller === request) setFailed(true);
      } finally {
        if (controller === request) clearTimeout(timeout);
      }
    }
    void load();
    const timer = setInterval(load, 60000);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('online', load);
    return () => {
      clearInterval(timer);
      clearTimeout(timeout);
      request?.abort();
      request = undefined;
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('online', load);
    };
  }, [active, revision]);

  const all = agenda(items || [], day, false);
  const current = all.filter((r) => r.day === day);
  const today = filter ? filter === 'today' : current.length > 0;
  const rows = today ? current : all;
  const groups = new Map<string, Listing[]>();
  for (const row of rows) {
    if (!groups.has(row.day)) groups.set(row.day, []);
    groups.get(row.day)?.push(row.event);
  }
  return (
    <main className="af" data-layout={layout}>
      <div className="af-wrap">
        <header>
          <h1>Афиша</h1>
          <button
            aria-label={'Вид: ' + names[layout] + '. Переключить на «' + names[next] + '»'}
            onClick={changeLayout}
          >
            <Glyph name={next} />
          </button>
          <button aria-label="Обновить афишу" onClick={() => refresh((n) => n + 1)}>
            <Glyph name="refresh" />
          </button>
        </header>
        <div className="af-tabs" role="group" aria-label="Период">
          <button aria-pressed={today} onClick={() => choose('today')}>
            Сегодня{items && <span>{current.length}</span>}
          </button>
          <button aria-pressed={!today} onClick={() => choose('all')}>
            Все лекции{items && <span>{all.length}</span>}
          </button>
        </div>
        {failed && (
          <p className="af-note" role="alert">
            Не удалось обновить афишу.{' '}
            {items ? 'Показано последнее загруженное расписание.' : 'Проверьте подключение.'}
            <button onClick={() => refresh((n) => n + 1)}>Повторить</button>
          </p>
        )}
        {!items && !failed && <p role="status">Загружаем расписание…</p>}
        {items && !rows.length && (
          <p role="status" className="af-note">
            {today ? 'На сегодня лекций нет.' : 'Пока нет ближайших лекций.'}
            {today && <button onClick={() => choose('all')}>Смотреть все лекции</button>}
          </p>
        )}

        {[...groups].map(([slot, events]) => (
          <section key={slot}>
            <h2 className="af-day">
              <Glyph name="date" />
              {dateLabel(slot, true)}
              <span>МСК</span>
            </h2>
            <div className="af-cards">
              {events.map((event) => (
                <Card key={event.id + event.photo} event={event} day={slot} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
