import { useEffect, useState } from 'react';
import { ScreenHeader, screenHeaderOffset } from '../components/ScreenHeader';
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
function Card({ event: e, day }: { event: Listing; day: string }) {
  const where = [e.city, e.address].filter(Boolean).join(', ');
  const [broken, fail] = useState(false);
  return (
    <article>
      {!broken && (
        <div className="af-poster">
          <img
            src={base + '/pictures/' + e.photo}
            alt={'Афиша лекции «' + e.title + '»'}
            onError={() => fail(true)}
          />
        </div>
      )}
      <h2>{e.title}</h2>
      <p className="af-topic">{e.topic}</p>
      <div className="af-line">
        <Glyph name="person" />
        <div>
          <small>Лектор</small>
          <strong>{e.speaker}</strong>
        </div>
      </div>
      <div className="af-line">
        <Glyph name="date" />
        <div>
          <small>
            {dateLabel(day, true)}
            {!e.date && ' · ' + scheduleLabel(e)}
          </small>
          <strong>{e.time === 'isha' ? 'После Иша-намаза' : e.time + ' по Москве'}</strong>
        </div>
      </div>
      <a
        className="af-line"
        target="_blank"
        rel="noopener noreferrer"
        href={'https://yandex.ru/maps/?text=' + encodeURIComponent(where + ', ' + e.place)}
      >
        <Glyph name="pin" />
        <div>
          <small>{where}</small>
          <strong>{e.place}</strong>
        </div>
        <Glyph name="arrow" />
      </a>
      {e.description && <p className="af-description">{e.description}</p>}
    </article>
  );
}
export default function Afisha({ onBack }: { onBack: () => void }) {
  const [day, setDay] = useState(() => dayInIngushetia());
  const [items, setItems] = useState<Listing[]>();
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const [filter, choose] = useState<'today' | 'all'>();
  useEffect(() => {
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
  }, [revision]);
  const todayCount = agenda(items || [], day, true).length;
  const today = filter ? filter === 'today' : !!todayCount;
  const rows = agenda(items || [], day, today);
  return (
    <>
      <ScreenHeader
        title="Афиша"
        subtitle="Ингушетия"
        onBack={onBack}
        actions={[
          {
            key: 'refresh',
            label: 'Обновить афишу',
            icon: <Glyph name="refresh" />,
            onClick: () => refresh((n) => n + 1),
          },
        ]}
      />
      <main className="af" style={{ paddingTop: screenHeaderOffset(10) }}>
        <div className="af-tabs" role="group" aria-label="Период">
          <button aria-pressed={today} onClick={() => choose('today')}>
            Сегодня
          </button>
          <button aria-pressed={!today} onClick={() => choose('all')}>
            Все лекции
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
        {rows.map(({ event, day: slot }, i) => (
          <div key={event.id}>
            {!today && rows[i - 1]?.day !== slot && (
              <h2 className="af-day">{slot === day ? 'Сегодня' : dateLabel(slot, true)}</h2>
            )}
            <Card key={event.photo} event={event} day={slot} />
          </div>
        ))}
      </main>
    </>
  );
}
