import { useEffect, useState, type ReactNode } from 'react';
import { Sheet } from '../components/LectureSheet';
import { lectureGuide } from '../content/lectureGuide';
import { hideLecture, homeVisit, interests } from '../lib/lectureInterests';
import { recommend, subject } from '../lib/lectureRecommendations';
import { offline } from '../lib/podcastFiles';
import type { library } from '../lib/podcastLibrary';
import { keyFor } from '../lib/podcastModel';
import { scrollTabToTop } from '../components/TabPager';
import { journal } from '../lib/podcastPlayer';

type Row = ReturnType<typeof library>['recordings'][number];
type Props = {
  active: boolean;
  rows: Row[];
  currentId?: string;
  finished: boolean;
  renderRow: (item: Row, menu: (close: () => void) => ReactNode) => ReactNode;
  catalog: () => void;
};

export function LectureHome({ active, rows, currentId, finished, renderRow, catalog }: Props) {
  const [online, setOnline] = useState(navigator.onLine);
  const [days, setDays] = useState(interests().visit?.days ?? 0);
  const [topic, setTopic] = useState('');
  const [skip, setSkip] = useState<string[]>([]);
  const [info, setInfo] = useState(false);
  const [undo, setUndo] = useState<{ id: string; position: number }>();
  useEffect(() => {
    if (!active) return;
    function refresh() {
      if (document.hidden) return;
      setOnline(navigator.onLine);
      setDays(homeVisit());
    }
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [active]);

  const { history, hidden } = interests();
  const completed = rows.filter(({ p, l }) => journal[keyFor(p, l)]?.done).map(r => r.l.id);
  const excluded = rows.filter(({ l }) => l.id === currentId || hidden.includes(l.id) ||
    (!online && !offline(l))).map(r => r.l.id);
  const next = !topic && finished && currentId && rows.find(({ l }) =>
    lectureGuide[l.id]?.after === currentId && !excluded.includes(l.id) && !completed.includes(l.id));
  if (next) excluded.push(next.l.id);
  const topics = new Set(rows.map(r => subject(r.l)));
  const filters = [...new Set(['Намаз', 'Коран', 'История', ...topics])].filter(t => topics.has(t));
  const options = {
    now: Date.now(), history, excluded, completed, skip, topic,
    discover: days > 0 && days % 3 === 0,
  };
  const picks = recommend(rows, options);
  const feed = picks.map(({ item, reason }) => ({ item, reason }));
  if (next) feed.unshift({ item: next, reason: 'Следующий урок' });
  const choose = (value: string) => { setSkip([]); setTopic(value); setUndo(undefined); };
  const restore = (id: string) => { hideLecture(id, false); setUndo(undefined); setSkip([]); };
  const cards = feed.map(({ item, reason }, position) => renderRow(item, close => <>
    <button onClick={() => {
      close();
      hideLecture(item.l.id, true);
      setUndo({ id: item.l.id, position });
    }}>Скрыть из рекомендаций</button>
    {picks.length > 3 && <button onClick={() => {
      close();
      setUndo(undefined);
      setSkip(picks.slice(0, 3).map(p => p.item.l.id));
      scrollTabToTop('podcasts');
    }}>Обновить рекомендации</button>}
    <button onClick={() => { close(); setInfo(true); }}>Как подобраны лекции</button>
    <p className="pod-note">{reason}</p>
  </>));
  if (undo) cards.splice(undo.position, 0,
    <div className="pod-undo" role="status" key="undo">
      Лекция скрыта <button onClick={() => restore(undo.id)}>Вернуть</button>
    </div>);
  return (
    <section className="pod-home" aria-label="Рекомендации">
      <div className="pod-chips" role="group" aria-label="Темы рекомендаций">
        {['', ...filters].map(t => <button key={t} aria-pressed={topic === t}
          onClick={() => choose(topic === t ? '' : t)}>{t || 'Все темы'}</button>)}
      </div>
      {!online && <p className="pod-note" role="status">Без сети доступны только скачанные лекции.</p>}
      <div className="pod-feed">{cards}</div>
      {!feed.length && <div className="pod-empty">
        <p role="status">{!online ? 'Подходящих загрузок нет.' : 'Пока нет новых рекомендаций по этим темам.'}</p>
        {topic ? <button onClick={() => choose('')}>Все темы</button> : <button onClick={catalog}>Открыть новинки</button>}
        {hidden.length > 0 && <button onClick={() => setInfo(true)}>Скрытые лекции</button>}
      </div>}
      {info && <Sheet title="Как подобраны лекции" close={() => setInfo(false)}>
        <div className="pod-rules">
          <p>Вначале показываем вводные лекции. Затем учитываем ваш выбор за последние 30 дней на этом устройстве.</p>
          <p>За две минуты прослушивания тема получает 1 балл, за завершённую запись — 3 вместо 1. Знакомому автору добавляем 2 балла.</p>
          <p>Каждый третий день посещения ищем для третьей карточки нового автора по знакомой теме. При равных интересах отдаём предпочтение коротким лекциям.</p>
          {hidden.length > 0 && <strong>Скрытые лекции</strong>}
        </div>
        {rows.filter(r => hidden.includes(r.l.id)).map(({ l }) =>
          <button key={l.id} onClick={() => restore(l.id)}>Вернуть «{l.title}»</button>)}
      </Sheet>}
    </section>
  );
}
