import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Bookmark, Close, Clock } from '../components/icons';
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
  gear: 'M10 2h4l.6 2.5 1.8.9 2.4-.8 2 3.4-1.9 1.8v3.9l2 1.9-2 3.5-2.6-.7-1.7 1L14 22h-4l-.6-2.6-1.7-1-2.6.7-2-3.5 2-1.9V9.8L3.2 8l2-3.4 2.4.8 1.8-.9L10 2ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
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

const Editor = lazy(() => import('./AfishaEditor'));
const planKey = 'afisha.plan.v1';
function readPlan(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(planKey) || '[]');
    if (Array.isArray(ids)) return ids.filter((x) => typeof x === 'string');
  } catch {
    /* Storage can be disabled. */
  }
  return [];
}
function Poster({ event }: { event: Listing }) {
  const [broken, fail] = useState(false);
  return broken ? (
    <Glyph name="date" />
  ) : (
    <img src={base + '/pictures/' + event.photo} alt="" onError={() => fail(true)} />
  );
}
function venue(e: Listing) {
  return [e.city, e.place].filter(Boolean).join(' · ') || e.address;
}

function Details({ event: e, day, close }: { event: Listing; day: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [large, zoom] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const where = [e.city, e.address, e.place].filter(Boolean).join(', ');
  return (
    <dialog
      ref={ref}
      className="af-details"
      aria-label={e.title}
      onCancel={close}
      onClick={(ev) => {
        if (ev.target === ref.current) close();
      }}
    >
      <div>
        {e.photo && (
          <div className="af-pan">
            <button
              className="af-poster"
              aria-expanded={large}
              aria-label={large ? 'Уменьшить плакат' : 'Увеличить плакат'}
              onClick={() => zoom(!large)}
            >
              <Poster key={e.photo} event={e} />
            </button>
          </div>
        )}
        <div className="af-text">
          <div className="af-title">
            <h2>{e.title}</h2>
            <button className="af-close" aria-label="Закрыть" onClick={close}>
              <Close />
            </button>
          </div>
          {e.topic && <p>{e.topic}</p>}
          {e.speaker && (
            <p>
              <Glyph name="person" />
              {e.speaker}
            </p>
          )}
          {day && (
            <p>
              <Glyph name="date" />
              {dateLabel(day, true)}
            </p>
          )}
          {(e.time || e.days.length > 0) && (
            <p>
              <Clock size={18} />
              {[
                e.time === 'isha' ? 'После Иша-намаза' : e.time && e.time + ' МСК',
                e.days.length ? scheduleLabel(e) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {e.description && <p>{e.description}</p>}
          {where && (
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={'https://yandex.ru/maps/?text=' + encodeURIComponent(where)}
            >
              <Glyph name="pin" />
              <span>
                {venue(e)}
                {e.address && (e.city || e.place) && (
                  <>
                    <br />
                    {e.address}
                  </>
                )}
              </span>
              <Glyph name="arrow" />
            </a>
          )}
        </div>
      </div>
    </dialog>
  );
}
export default function Afisha({ active }: { active: boolean }) {
  const [plan, setPlan] = useState(readPlan);
  const [planned, showPlan] = useState(false);
  const [selected, select] = useState<string>();
  const [admin, manage] = useState(false);
  const closeEditor = useCallback(() => {
    manage(false);
    refresh((n) => n + 1);
  }, []);
  useEffect(() => {
    if (!active) {
      select(undefined);
      manage(false);
    }
  }, [active]);
  function toggle(id: string) {
    const next = plan.includes(id) ? plan.filter((key) => key !== id) : [...plan, id];
    setPlan(next);
    try {
      localStorage.setItem(planKey, JSON.stringify(next));
    } catch {
      /* Keep the in-memory plan. */
    }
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
  const rows = (today ? current : all).filter((row) => !planned || plan.includes(row.event.id));
  const count = all.filter((row) => plan.includes(row.event.id)).length;
  const detail = rows.find((row) => row.event.id === selected);
  const groups = new Map<string, Listing[]>();
  for (const row of rows) {
    if (!groups.has(row.day)) groups.set(row.day, []);
    groups.get(row.day)?.push(row.event);
  }
  return (
    <main className="af">
      <div className="af-wrap">
        <header>
          <h1>Афиша</h1>
          <button
            aria-label={'Мой план, ' + count}
            aria-pressed={planned}
            onClick={() => {
              showPlan(!planned);
              if (!planned) choose('all');
            }}
          >
            <Bookmark size={18} isFilled={planned} />
            {count}
          </button>
          <button aria-label="Управление афишей" aria-haspopup="dialog" onClick={() => manage(true)}>
            <Glyph name="gear" />
          </button>
        </header>
        <div className="af-tabs" role="group" aria-label="Период">
          <button aria-pressed={today} onClick={() => choose('today')}>
            Сегодня
          </button>
          <button aria-pressed={!today} onClick={() => choose('all')}>
            Все лекции
          </button>
        </div>
        {planned && (
          <div className="af-filter">
            Мой план<button onClick={() => showPlan(false)}>Сбросить</button>
          </div>
        )}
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
            {planned
              ? 'В плане на эти даты нет лекций.'
              : today
                ? 'На сегодня лекций нет.'
                : 'Пока нет ближайших лекций.'}
            {(today || planned) && (
              <button
                onClick={() => {
                  choose('all');
                  showPlan(false);
                }}
              >
                Смотреть все лекции
              </button>
            )}
          </p>
        )}

        {[...groups].map(([slot, events]) => (
          <section key={slot}>
            <h2 className="af-day">
              <Glyph name="date" />
              {slot ? dateLabel(slot, true) : 'Дата уточняется'}
              {slot && <span>МСК</span>}
            </h2>
            <div className="af-cards">
              {events.map((event) => (
                <article key={event.id}>
                  <div className="af-track" id={'time-' + event.id}>
                    <span>{event.time === 'isha' ? 'После Иша' : event.time || null}</span>
                  </div>
                  <button
                    data-no-venue={!venue(event) || undefined}
                    data-no-photo={!event.photo || undefined}
                    className="af-card"
                    aria-describedby={'time-' + event.id}
                    aria-haspopup="dialog"
                    onClick={() => select(event.id)}
                  >
                    {event.photo && (
                      <span className="af-thumb">
                        <Poster event={event} key={event.photo} />
                      </span>
                    )}
                    <span className="af-info">
                      <strong>{event.title}</strong>
                      {event.speaker && <span>{event.speaker}</span>}
                      {event.topic && <span className="af-topic">{event.topic}</span>}
                    </span>
                    {venue(event) && (
                      <span className="af-venue">
                        <Glyph name="pin" />
                        <span>{venue(event)}</span>
                      </span>
                    )}
                  </button>
                  <button
                    className="af-bookmark"
                    aria-label={'В моём плане · ' + event.title}
                    aria-pressed={plan.includes(event.id)}
                    onClick={() => toggle(event.id)}
                  >
                    <Bookmark size={18} isFilled={plan.includes(event.id)} />
                  </button>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      {active && detail && <Details {...detail} close={() => select(undefined)} />}
      {active && admin && (
        <Suspense fallback={<span role="status">Загрузка…</span>}>
          <Editor base={base} close={closeEditor} />
        </Suspense>
      )}
    </main>
  );
}
