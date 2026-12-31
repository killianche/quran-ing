import { suppressNativeTabBar } from '../lib/nativeTabBar';
import { GLASS_BLUR } from '../lib/glass';
import { SectionTabs, useSectionSwipe } from '../components/SectionTabs';
import { LargeTitleHeader } from '../components/ScreenHeader';
import type { TabFrame } from '../components/TabPager';
import { lazy, Suspense, useCallback, useEffect, useRef, useId, useState } from 'react';
import { Close, Clock, Repeat } from '../components/icons';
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
    const restore = suppressNativeTabBar();
    return () => { dialog.close(); restore(); };
  }, []);
  const where = [e.city, e.address, e.place].filter(Boolean).join(', ');
  return (
    <dialog
      ref={ref}
      className="af-details"
      style={GLASS_BLUR}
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
function MeetingCard({ event, open }: { event: Listing; open: () => void }) {
  const location = venue(event);
  return (
    <article>
      <button className="af-card" aria-haspopup="dialog" onClick={open}>
        <span className="af-info">
          <span className="af-time">
            {event.time === 'isha' ? 'После Иша-намаза' : event.time || 'Время уточняется'}
          </span>
          <strong>{event.title}</strong>
          {event.speaker && <span className="af-speaker">{event.speaker}</span>}
          {event.topic && <span className="af-topic">{event.topic}</span>}
        </span>
        {event.photo && (
          <span className="af-thumb">
            <Poster event={event} key={event.photo} />
          </span>
        )}
        {(location || event.days.length > 0) && (
          <span className="af-facts">
            {location && (
              <span className="af-venue">
                <Glyph name="pin" />
                <span>
                  {location}
                  {event.address && (event.city || event.place) && <span>{event.address}</span>}
                </span>
              </span>
            )}
            {event.days.length > 0 && (
              <span className="af-week">
                <Repeat size={15} />
                <span>{scheduleLabel(event)}</span>
              </span>
            )}
          </span>
        )}
        {event.description && <span className="af-description">{event.description}</span>}
      </button>
    </article>
  );
}

function Calendar({ groups, today, select }: {
  groups: Map<string, Listing[]>;
  today: string;
  select: (id: string) => void;
}) {
  return [...groups].map(([slot, events], i, days) => {
    const date = slot ? new Date(slot + 'T00:00:00Z') : null;
    const firstOfMonth = !i || slot.slice(0, 7) !== days[i - 1][0].slice(0, 7);
    return (
      <section key={slot} className="af-group">
        {firstOfMonth && (
          <h2 className="af-month">
            {date ? (
              <>
                <span>{date.toLocaleDateString('ru-RU', { month: 'long', timeZone: 'UTC' })}</span>
                <span>{date.getUTCFullYear()}</span>
              </>
            ) : 'Дата уточняется'}
            <small>МСК</small>
          </h2>
        )}
        <div className="af-day">
          {date && (
            <h3 aria-label={dateLabel(slot, true)}>
              <time dateTime={slot} aria-current={slot === today ? 'date' : undefined}>
                <span>{date.toLocaleDateString('ru-RU', { weekday: 'short', timeZone: 'UTC' })}</span>
                {date.getUTCDate()}
              </time>
            </h3>
          )}
          <div className="af-cards">
            {events.map(event => <MeetingCard key={event.id} event={event} open={() => select(event.id)} />)}
          </div>
        </div>
      </section>
    );
  });
}

const periods = [{ id: 'all', label: 'Все лекции' }, { id: 'today', label: 'Сегодня' }] as const;
export default function Afisha({ active, frame }: { active: boolean; frame: TabFrame | null }) {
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
  const detail = rows.find((row) => row.event.id === selected);
  const groups = new Map<string, Listing[]>();
  for (const row of rows) {
    if (!groups.has(row.day)) groups.set(row.day, []);
    groups.get(row.day)?.push(row.event);
  }
  const panelId = useId();
  const selectedPeriod = today ? 'today' as const : 'all' as const;
  function change(period: 'today' | 'all') {
    choose(period);
    if (frame) frame.scroller.scrollTop = 0;
  }
  const tabs = { items: periods, selected: selectedPeriod, change };
  const swipe = useSectionSwipe(tabs, active);
  return (
    <main className="af" {...swipe}>
      <div className="af-wrap">
        <LargeTitleHeader title="Афиша" active={active} frame={frame} actions={[
          { key: 'manage', label: 'Управление афишей', active: admin, onClick: () => manage(true), icon: <Glyph name="gear" /> },
        ]} />
        <SectionTabs {...tabs} label="Период" panelId={panelId} />
        <div key={selectedPeriod} id={panelId} role="tabpanel" aria-labelledby={panelId + '-' + selectedPeriod} tabIndex={-1}>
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
            {today && <button onClick={() => change('all')}>Смотреть все лекции</button>}
          </p>
        )}

        <Calendar groups={groups} today={day} select={select} />
        </div>
      </div>
      {active && detail && <Details {...detail} close={() => select(undefined)} />}
      {active && admin && (
        <Suspense fallback={<span role="status" style={{ position: 'fixed' }}>Загрузка…</span>}>
          <Editor base={base} close={closeEditor} />
        </Suspense>
      )}
    </main>
  );
}
