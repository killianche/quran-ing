import { useState, useRef, useEffect, type ReactNode } from 'react';
import { podcasts, recordings } from '../lib/podcastLibrary';
import {
  cycleMode,
  wavePath,
  durationGroup,
  PODCAST_JUMP,
  type EndMode,
  keyFor,
  lessonCount,
  mixedFeed,
  normalize,
  quickAuthor,
  quickTopics,
  searchWords,
  summary,
  timeLabel,
  type Podcast,
  type Lesson,
} from '../lib/podcastModel';
import { useFiles, offline, downloadLesson, removeFile } from '../lib/podcastFiles';
import {
  useJournalRevision,
  playingRecording,
  useRecordingTime,
  usePodcast,
  journal,
  recent,
  playLesson,
  togglePodcast,
  skipPodcast,
  stepPodcast,
  seekPodcast,
  stopPodcast,
  changeSpeed,
  markPodcast,
  setPodcastMode,
} from '../lib/podcastPlayer';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Repeat,
  SeekBack10,
  SeekForward10,
  Close,
  Download,
  ListBullet,
  More,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
} from '../components/icons';
import { PlayerMode } from '../components/PlayerMode';
import { LargeTitleHeader } from '../components/ScreenHeader';
import { type TabFrame, scrollTabToTop } from '../components/TabPager';
import '../styles/podcasts.css';

function Button({
  label,
  action,
  children,
  disabled,
  kind = '',
}: {
  label: string;
  action: () => void;
  children: ReactNode;
  disabled?: boolean;
  kind?: string;
}) {
  return (
    <button
      type="button"
      className={'pod-icon ' + kind}
      aria-label={label}
      onClick={action}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="pod-sheet"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <Button label="Закрыть" action={close}>
            <Close size={22} />
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

const authors = Array.from(new Set(recordings.map(({ l }) => l.author)));
const topics = Array.from(new Set(recordings.map(({ l }) => l.topic)));

const topicChips = [...new Set(topics.map(quickTopics).filter(Boolean))].sort((a, b) =>
  a.localeCompare(b, 'ru'),
);
const authorChips = [...new Set(authors.map(quickAuthor))];
const chips = [
  ...topicChips.map((label) => ({ label, field: 'topic' as const })),
  ...authorChips.map((label) => ({ label, field: 'author' as const })),
];

function Headphones() {
  return (
    <svg
      aria-hidden
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 15v-3a9 9 0 0 1 18 0v3" />
      <rect x="3" y="12" width="5" height="9" rx="2" />
      <rect x="16" y="12" width="5" height="9" rx="2" />
    </svg>
  );
}

function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  const parts = text.split(/([\p{L}\p{N}]+)/gu);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 && words.some((word) => normalize(part).replace(/ё/g, 'е').includes(word)) ? (
          <mark key={i}>{part}</mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

function SeriesCard({ course: p, show }: { course: Podcast; show: (p: Podcast) => void }) {
  const { count } = summary(p, journal, recent[p.id]);
  return (
    <button className="pod-row" onClick={() => show(p)}>
      <span className="pod-stack">
        <span className="pod-preview">
          <img src={p.cover} alt="" loading="lazy" />

          <progress value={count} max={p.lessons.length} aria-label="Завершено" />
        </span>
      </span>
      <span className="pod-caption">
        <strong>{p.title}</strong>
        <small>
          {p.author} · {count} из {p.lessons.length}
        </small>
        <span className="pod-format">
          <ListBullet size={16} /> {lessonCount(p.lessons.length)}
        </span>
      </span>
      <ChevronRight size={23} />
    </button>
  );
}

function RecordingWave({ lesson, played }: { lesson: Lesson; played: number }) {
  const path = wavePath(lesson.wave);
  const size = lesson.wave?.length ?? 0;
  if (!path)
    return (
      <>
        <Headphones />
        <progress value={played} max={lesson.seconds} aria-label="Прослушано" />
      </>
    );
  const fraction = Math.min(1, Math.max(0, played / lesson.seconds));
  const shape = <path d={path} strokeWidth="2.35" strokeLinecap="round" stroke="currentColor" />;
  const box = '0 0 ' + size * 4 + ' 24';
  return (
    <span
      className="pod-wave"
      role="img"
      aria-label={'Аудио, прослушано ' + Math.round(fraction * 100) + '%'}
    >
      <svg viewBox={box} preserveAspectRatio="none" aria-hidden>
        {shape}
      </svg>
      {fraction > 0 && (
        <svg
          aria-hidden
          viewBox={box}
          preserveAspectRatio="none"
          style={{ clipPath: 'inset(0 ' + (1 - fraction) * 100 + '% 0 0)' }}
        >
          {shape}
        </svg>
      )}
      {fraction > 0 && fraction < 1 && <span className="pod-cursor" style={{ left: fraction * 100 + '%' }} />}
    </span>
  );
}

function Recording({
  item,
  words,
  openPlayer,
}: {
  item: (typeof recordings)[number];
  words: string[];
  openPlayer: () => void;
}) {
  const { p, l, index } = item;
  const saved = journal[keyFor(p, l)];
  const current = useRecordingTime(p, index);
  const time = current ?? saved?.seconds ?? 0;
  const done = !!saved?.done && (current === undefined || current >= l.seconds - 0.5);
  const duration = Math.round(l.seconds);
  const elapsed = done ? duration : Math.min(time, duration);
  return (
    <button
      className="pod-result"
      onClick={() => {
        const state = playingRecording(p, index);
        if (!state) playLesson(p, index);
        openPlayer();
      }}
    >
      <span className="pod-preview">
        <img src={l.cover} loading="lazy" alt="" />
      </span>
      <span className="pod-caption">
        <strong>
          <Highlight text={l.title} words={words} />
        </strong>
        <small>
          <Highlight text={l.author} words={words} />
        </small>
        {!p.single && (
          <small>
            {p.title} · Урок {index + 1}
          </small>
        )}
        {done && <small>✓ Прослушано</small>}
      </span>
      <span className="pod-format">
        <span className="pod-start" aria-hidden>
          <Play size={12} />
        </span>
        <span className="pod-elapsed">{timeLabel(elapsed)}</span>
        <RecordingWave lesson={l} played={done ? l.seconds : time} />
        <span className="pod-duration">{timeLabel(duration)}</span>
      </span>
    </button>
  );
}

export function Podcasts({ openPlayer, openAfisha }: { openPlayer: () => void; openAfisha: () => void }) {
  const [selected, select] = useState<Podcast>();
  const [query, search] = useState('');
  const [quick, setQuick] = useState<(typeof chips)[number]>();
  const [showSearch, setShowSearch] = useState(false);
  const [filters, setFilters] = useState(false);
  const [author, setAuthor] = useState('');
  const [length, setLength] = useState('');
  const [topic, setTopic] = useState('');
  const [files, setFiles] = useState(false);
  useFiles();
  function show(p?: Podcast) {
    select(p);
    scrollTabToTop('podcasts');
  }
  useJournalRevision();
  if (selected) return <Course course={selected} back={() => show()} openPlayer={openPlayer} />;
  const words = searchWords(query);
  const filtered = !!(topic || author || length);
  const searching = !!(words.length || filtered || files || quick);
  const matches = recordings.filter(
    ({ l, text }) =>
      (!quick || (quick.field === 'topic' ? quickTopics(l.topic) : quickAuthor(l.author)) === quick.label) &&
      (!topic || l.topic === topic) &&
      (!author || l.author === author) &&
      (!length || durationGroup(l.seconds) === length) &&
      (!files || offline(l)) &&
      words.every((w) => text.includes(w)),
  );
  const series = [...new Set(matches.map(({ p }) => p).filter((p) => !p.single))];
  const seen = new Set<string>();
  const results = matches.filter(({ l, p }) => {
    if ((!p.single && !searching) || seen.has(l.id)) return false;
    seen.add(l.id);
    return true;
  });
  const feed = searching ? results : mixedFeed(results, series);
  const resetFilters = () => {
    setAuthor('');
    setTopic('');
    setLength('');
  };
  return (
    <div className="pod pod-library">
      <header>
        <h1>{files ? 'Загрузки' : 'Подкасты'}</h1>
        <button type="button" className="pod-afisha" onClick={openAfisha}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="4" />
            <path d="M3 10h18M8 3v4m8-4v4m-9 7h2m3 0h2m-7 3h2" />
          </svg>
          Афиша
        </button>
        <Button label={files ? 'Все подкасты' : 'Загрузки'} action={() => setFiles(!files)}>
          {files ? <Close /> : <Download size={24} />}
        </Button>
        <Button
          label={showSearch ? 'Закрыть поиск' : 'Поиск'}
          action={() => {
            if (showSearch) {
              search('');
              setFilters(false);
              resetFilters();
            }
            setShowSearch(!showSearch);
          }}
        >
          {showSearch ? <Close /> : <Search size={24} />}
        </Button>
      </header>
      <div className="pod-chips" role="group" aria-label="Быстрые фильтры">
        <button
          aria-pressed={!quick && !filtered}
          onClick={() => {
            setQuick(undefined);
            resetFilters();
          }}
        >
          Все
        </button>
        {chips.map((c) => (
          <button
            key={c.field + ':' + c.label}
            aria-pressed={quick === c}
            onClick={(e) => {
              setQuick(quick === c ? undefined : c);
              if (c.field === 'topic') setTopic('');
              else setAuthor('');
              const row = e.currentTarget.parentElement!;
              const rect = e.currentTarget.getBoundingClientRect();
              row.scrollBy({
                left: rect.left + rect.width / 2 - row.getBoundingClientRect().left - row.clientWidth / 2,
              });
            }}
          >
            {c.label}
            {quick === c && <Close size={15} />}
          </button>
        ))}
      </div>
      {showSearch && (
        <div className="pod-find">
          <label>
            <Search size={21} />
            <input
              type="search"
              autoFocus
              aria-label="Поиск подкастов"
              placeholder="Название, автор или слова"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <Button label="Фильтры" kind={filtered ? 'applied' : ''} action={() => setFilters(!filters)}>
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M3 7h4m5 0h9M3 17h9m5 0h4" />
              <circle cx="9.5" cy="7" r="2.5" />
              <circle cx="14.5" cy="17" r="2.5" />
            </svg>
          </Button>
        </div>
      )}
      {(filters || filtered) && (
        <div className="pod-filters">
          <select
            aria-label="Все темы"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              if (quick?.field === 'topic') setQuick(undefined);
            }}
          >
            <option value="">Все темы</option>
            {topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            aria-label="Все авторы"
            value={author}
            onChange={(e) => {
              setAuthor(e.target.value);
              if (quick?.field === 'author') setQuick(undefined);
            }}
          >
            <option value="">Все авторы</option>
            {authors.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <select aria-label="Длительность" value={length} onChange={(e) => setLength(e.target.value)}>
            <option value="">Длительность</option>
            <option value="short">До 5 мин</option>
            <option value="medium">5–20 мин</option>
            <option value="long">Более 20 мин</option>
          </select>
          {filtered && <button onClick={resetFilters}>Сбросить фильтры</button>}
        </div>
      )}
      {searching && (
        <p className="pod-matches" role="status">
          {results.length
            ? 'Найдено записей: ' + results.length
            : files && !words.length && !filtered && !quick
              ? 'Здесь появятся скачанные уроки.'
              : 'Ничего не найдено. Попробуйте другие слова или измените фильтры.'}
        </p>
      )}
      <div className={searching ? 'pod-hits' : 'pod-feed'}>
        {feed.map((item) =>
          'lessons' in item ? (
            <SeriesCard key={item.id} course={item} show={show} />
          ) : (
            <Recording key={item.p.id + '/' + item.l.id} item={item} words={words} openPlayer={openPlayer} />
          ),
        )}
      </div>
      {!podcasts.length && <p className="pod-note">Скоро здесь появятся аудиоуроки на ингушском языке.</p>}
    </div>
  );
}

function Course({
  course: p,
  back,
  openPlayer,
}: {
  course: Podcast;
  back: () => void;
  openPlayer: () => void;
}) {
  const s = usePodcast();
  useFiles();
  const [manage, setManage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { index } = summary(p, journal, recent[p.id]);
  const current = !s.preview && s.course === p ? s.index : index;
  function play(i: number) {
    if (s.course === p && s.index === i && !s.playing && !s.loading) togglePodcast();
    else if (s.course !== p || s.index !== i) playLesson(p, i);
    openPlayer();
  }
  async function store(list: Lesson[], remove = false) {
    setBusy(true);
    setMessage('');
    try {
      for (const l of list) await (remove ? removeFile(l) : downloadLesson(l));
    } catch {
      setMessage('Не удалось изменить загрузки. Проверьте интернет и свободное место.');
    } finally {
      setBusy(false);
    }
  }
  const active = s.course === p && (s.playing || s.loading);
  const all = p.lessons.every(offline);
  return (
    <div className="pod pod-course">
      <div
        className="pod-banner"
        style={{ backgroundImage: 'linear-gradient(#0007,transparent 37%,#070710e8),url("' + p.cover + '")' }}
      >
        <header>
          <Button label="К подкастам" action={back}>
            <ChevronLeft size={26} />
          </Button>
          <Button label="Управление загрузками" action={() => setManage(true)}>
            <More size={24} />
          </Button>
        </header>
        <div>
          <div>
            <h1>{p.title}</h1>
            {p.author}
          </div>
          <Button
            kind="pod-main"
            label={active ? 'Пауза' : 'Слушать подкаст'}
            action={() => (active ? togglePodcast() : play(current))}
          >
            {active ? <Pause size={27} /> : <Play size={27} />}
          </Button>
        </div>
      </div>
      <header>
        <h2>
          Уроки <small>{p.lessons.length}</small>
        </h2>
        <Button label={all ? 'Доступно без интернета' : 'Скачать все'} action={() => setManage(true)}>
          {all ? <Check /> : <Download />}
        </Button>
      </header>
      {p.lessons.map((l, i) => {
        const key = keyFor(p, l),
          entry = journal[key];
        const now = !s.preview && s.course === p && s.index === i;
        const highlight = now || (recent[p.id] === key && !entry?.done);
        const sec = now ? s.time : entry?.seconds || 0,
          duration = now ? s.duration : l.seconds;
        return (
          <button
            key={key}
            className={'pod-lesson' + (highlight ? ' current' : '')}
            onClick={() => (now && active ? togglePodcast() : play(i))}
          >
            <span className="pod-thumb">
              <img src={l.cover} alt="" />
              <span>{i + 1}</span>
            </span>
            <span>
              <strong>{l.title}</strong>
              {p.author !== l.author && <small>{l.author}</small>}
              {highlight ? (
                <>
                  <progress aria-label="Прослушано" value={sec} max={duration} />
                  <small>
                    {timeLabel(sec)}
                    <span>{timeLabel(Math.round(duration))}</span>
                  </small>
                </>
              ) : (
                <small>
                  {timeLabel(Math.round(duration))} {entry?.done && <Check size={16} />}
                </small>
              )}
            </span>
            <span className="pod-round">{now && active ? <Pause size={17} /> : <Play size={17} />}</span>
          </button>
        );
      })}
      {manage && (
        <Sheet title="Загрузки" close={() => setManage(false)}>
          {!all && (
            <button disabled={busy} onClick={() => store(p.lessons)}>
              Скачать все ·{' '}
              {Math.ceil(p.lessons.reduce((sum, l) => sum + (offline(l) ? 0 : l.bytes), 0) / 1e6)} МБ
            </button>
          )}
          {busy && <p role="status">Загрузка…</p>}
          {message && <p role="alert">{message}</p>}
          {p.lessons.map((l) => (
            <button
              key={l.id}
              disabled={
                busy || l.src.startsWith('/') || (offline(l) && s.course === p && p.lessons[s.index] === l)
              }
              onClick={() => store([l], offline(l))}
            >
              {l.title} · {l.src.startsWith('/') ? 'На устройстве' : offline(l) ? 'Удалить' : 'Скачать'}
            </button>
          ))}
        </Sheet>
      )}
    </div>
  );
}

function modeText(mode: EndMode, single: boolean) {
  if (mode === 'next') return 'Далее';
  if (mode === 'repeat') return 'Повтор';
  return single ? 'Без повтора' : 'Один урок';
}

function EndIcon({ mode }: { mode: EndMode }) {
  if (mode === 'next') return <SkipForward size={24} />;
  if (mode === 'repeat') return <Repeat size={28} />;
  return (
    <svg
      aria-hidden
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.5 9.5 12.5 7.5V16.5M10 16.5h5" />
    </svg>
  );
}

export function LessonPlayer({
  onQuran,
  frame,
  active,
}: {
  onQuran: () => void;
  frame: TabFrame | null;
  active: boolean;
}) {
  const s = usePodcast();
  const [menu, setMenu] = useState('');
  const [notice, setNotice] = useState('');
  useFiles();
  const [saving, setSaving] = useState(false);
  const p = s.course;
  if (!p) return null;
  const l = p.lessons[s.index],
    next = p.lessons[s.index + 1];
  const bookmark = journal[keyFor(p, l)]?.bookmark;
  const playing = s.playing || s.loading;
  const close = () => setMenu('');
  const mode = p.single ? s.singleMode : s.seriesMode;
  const single = !!p.single;
  const upcoming = cycleMode(mode, single);
  return (
    <div className={'pod pod-playing' + (p.single ? ' pod-standalone' : '')}>
      <div className="pod-aura" aria-hidden>
        <img src={l.cover} alt="" />
      </div>
      <LargeTitleHeader
        title="Плеер"
        frame={frame}
        active={active}
        actions={[
          { key: 'menu', label: 'Меню плеера', icon: <More size={25} />, onClick: () => setMenu('Плеер') },
        ]}
      />
      <PlayerMode podcast onSwitch={onQuran} />
      {!p.single && (
        <div className="pod-now-series">
          <b>{p.title}</b> · Урок {s.index + 1} из {p.lessons.length}
        </div>
      )}
      <div className="pod-art">
        <img className="pod-poster" src={l.cover} alt="" />
      </div>
      <div className="pod-info">
        <div>
          <h2>{l.title}</h2>
          <small>{l.author}</small>
          {l.narrator && <small>Озвучка · {l.narrator}</small>}
        </div>
        <Button
          label={bookmark === undefined ? 'Добавить закладку' : 'Открыть закладку'}
          action={() => (bookmark === undefined ? markPodcast() : setMenu('Закладка'))}
        >
          <Bookmark isFilled={bookmark !== undefined} size={28} />
        </Button>
      </div>
      <input
        type="range"
        aria-label="Позиция урока"
        aria-valuetext={timeLabel(s.time)}
        min={0}
        max={s.duration}
        step={0.1}
        value={s.time}
        onChange={(e) => seekPodcast(Number(e.target.value))}
      />
      <div className="pod-time">
        <span>{timeLabel(s.time)}</span>
        <span>{s.loading ? 'Загрузка…' : ''}</span>
        <span>−{timeLabel(s.duration - s.time)}</span>
      </div>
      {s.error && <div role="alert">{s.error}</div>}
      <div className={p.single ? 'pod-controls pod-solo' : 'pod-controls'}>
        {!p.single && (
          <Button label="Предыдущий урок" disabled={!s.index} action={() => stepPodcast(-1)}>
            <SkipBack size={26} />
          </Button>
        )}
        <Button label="Назад на 10 секунд" action={() => skipPodcast(-PODCAST_JUMP)}>
          <SeekBack10 size={38} />
        </Button>
        <Button kind="pod-main" label={playing ? 'Пауза' : 'Продолжить'} action={togglePodcast}>
          {playing ? <Pause size={36} /> : <Play size={36} />}
        </Button>
        <Button label="Вперёд на 10 секунд" action={() => skipPodcast(PODCAST_JUMP)}>
          <SeekForward10 size={38} />
        </Button>
        {!p.single && (
          <Button label="Следующий урок" disabled={!next} action={() => stepPodcast(1)}>
            <SkipForward size={26} />
          </Button>
        )}
      </div>
      <div className="pod-controls secondary">
        <Button label="Скорость" action={() => setMenu('Скорость')}>
          <b>{s.speed.toLocaleString('ru', { minimumFractionDigits: 1 })}×</b>
          <small>Скорость</small>
        </Button>
        <Button
          kind={'pod-end mode-' + mode}
          label={
            'После записи: ' +
            modeText(mode, single) +
            '. Переключить на «' +
            modeText(upcoming, single) +
            '»'
          }
          action={() => setPodcastMode(upcoming)}
        >
          <EndIcon mode={mode} />
          <small aria-live="polite">{modeText(mode, single)}</small>
        </Button>
        {!p.single && (
          <Button label="Список уроков" action={() => setMenu('Уроки')}>
            <ListBullet size={27} />
            <small>Уроки</small>
          </Button>
        )}
        <Button
          label={offline(l) ? 'Удалить из загрузок' : p.single ? 'Скачать лекцию' : 'Скачать урок'}
          disabled={saving}
          action={async () => {
            setSaving(true);
            const remove = offline(l);
            try {
              await (remove ? removeFile(l) : downloadLesson(l));
              setNotice(remove ? 'Удалено из загрузок' : 'Запись скачана');
            } catch {
              setNotice('Не удалось изменить загрузки. Проверьте интернет и свободное место.');
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? '…' : offline(l) ? <Check size={25} /> : <Download size={25} />}
          <small>{offline(l) ? 'Удалить' : 'Скачать'}</small>
        </Button>
      </div>
      {notice && (
        <button className="pod-note" onClick={() => setNotice('')}>
          {notice} ×
        </button>
      )}
      {next && mode === 'next' && (
        <button className="pod-next" onClick={() => stepPodcast(1)}>
          <ListBullet size={24} />
          <span>
            <small>Далее · Урок {s.index + 2}</small>
            <b>{next.title}</b>
          </span>
          <ChevronRight />
        </button>
      )}
      {menu && (
        <Sheet title={menu} close={close}>
          {menu === 'Плеер' && (
            <>
              {!p.single && <button onClick={() => setMenu('Уроки')}>Все уроки</button>}
              <button
                onClick={() => {
                  close();
                  stopPodcast();
                }}
              >
                Закрыть подкаст и вернуться к Корану
              </button>
            </>
          )}
          {menu === 'Уроки' &&
            p.lessons.map((item, i) => (
              <button
                key={item.id}
                onClick={() => {
                  close();
                  if (s.preview || s.index !== i) playLesson(p, i);
                }}
              >
                {i + 1}. {item.title} {i === s.index ? '•' : ''}
              </button>
            ))}
          {menu === 'Скорость' &&
            [0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => (
              <button
                key={v}
                onClick={() => {
                  changeSpeed(v);
                  close();
                }}
              >
                {v}× {s.speed === v ? '✓' : ''}
              </button>
            ))}
          {menu === 'Закладка' && bookmark !== undefined && (
            <>
              <button
                onClick={() => {
                  seekPodcast(bookmark);
                  close();
                }}
              >
                Перейти к {timeLabel(bookmark)}
              </button>
              <button
                onClick={() => {
                  markPodcast();
                  close();
                }}
              >
                Удалить закладку
              </button>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
