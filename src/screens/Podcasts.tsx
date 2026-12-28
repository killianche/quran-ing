import { useState, useRef, useEffect, useId, type ReactNode } from 'react';
import { podcastSwipe } from '../lib/podcastSwipe';
import { podcasts, recordings } from '../lib/podcastLibrary';
import {
  cycleMode,
  nextPodcastSpeed,
  durationGroup,
  PODCAST_JUMP,
  type EndMode,
  keyFor,
  lessonCount,
  catalogFeed,
  podcastDirectory,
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
  cyclePodcastSpeed,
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

type RecordingItem = (typeof recordings)[number];

function listenTo({ p, index }: Pick<RecordingItem, 'p' | 'index'>, openPlayer: () => void) {
  if (!playingRecording(p, index)) playLesson(p, index);
  openPlayer();
}

function PlaylistRow({
  title, subtitle, lessons, completed = 0, open, listen,
}: {
  title: string;
  subtitle: ReactNode;
  lessons: Lesson[];
  completed?: number;
  open: () => void;
  listen: () => void;
}) {
  const [options, setOptions] = useState(false);
  return (
    <div className="pod-recording pod-playlist">
      <button type="button" className="pod-row" onClick={open}>
        <span className="pod-stack">
          {lessons.length > 1 && (
            <img className="pod-stack-back" src={lessons[1].cover} alt="" loading="lazy" />
          )}
          <span className="pod-preview">
            <img src={lessons[0].cover} alt="" loading="lazy" />
            <span className="pod-duration" role="img" aria-label={lessonCount(lessons.length)}>
              <ListBullet size={15} /> {lessons.length}
            </span>
            {completed > 0 && <progress value={completed} max={lessons.length} aria-label="Завершено" />}
          </span>
        </span>
        <span className="pod-caption">
          <strong>{title}</strong>
          <small>{subtitle}</small>
          {completed > 0 && <small className="pod-elapsed">{completed} из {lessons.length} пройдено</small>}
        </span>
      </button>
      <Button label={'Действия · ' + title} kind="pod-options" action={() => setOptions(true)}>
        <More size={21} />
      </Button>
      {options && (
        <Sheet title={title} close={() => setOptions(false)}>
          <button onClick={open}>Открыть подборку</button>
          <button onClick={() => { setOptions(false); listen(); }}>Слушать</button>
        </Sheet>
      )}
    </div>
  );
}

function SeriesCard({ course: p, show, openPlayer }: {
  course: Podcast;
  show: (p: Podcast) => void;
  openPlayer: () => void;
}) {
  const { count, index } = summary(p, journal, recent[p.id]);
  return (
    <PlaylistRow
      title={p.title}
      subtitle={p.author}
      lessons={p.lessons}
      completed={count}
      open={() => show(p)}
      listen={() => listenTo({ p, index }, openPlayer)}
    />
  );
}

function Recording({
  item,
  preview = false,
  explore,
  words,
  openPlayer,
}: {
  item: RecordingItem;
  preview?: boolean;
  explore: (section: Section, title: string) => void;
  words: string[];
  openPlayer: () => void;
}) {
  const { p, l, index } = item;
  const [options, setOptions] = useState(false);
  function openGroup(field: 'author' | 'topic') {
    setOptions(false);
    explore(field, l[field]);
  }
  function listen() {
    setOptions(false);
    listenTo(item, openPlayer);
  }
  const saved = journal[keyFor(p, l)];
  const current = useRecordingTime(p, index);
  const time = current ?? saved?.seconds ?? 0;
  const done = !!saved?.done && (current === undefined || current >= l.seconds - 0.5);
  const duration = Math.round(l.seconds);
  const elapsed = Math.min(time, duration);
  const cover = (
    <span className="pod-preview">
      <img src={l.cover} loading="lazy" alt="" />
      <span className="pod-duration">{timeLabel(duration)}</span>
      {elapsed >= 1 && !done && <progress value={elapsed} max={duration} aria-label="Прослушано" />}
    </span>
  );
  if (preview) {
    return (
      <button type="button" className="pod-topic-lesson" onClick={listen}
        aria-label={`Слушать «${l.title}», ${l.author}, ${timeLabel(duration)}`}>
        {cover}
        <strong><Highlight text={l.title} words={words} /></strong>
      </button>
    );
  }
  return (
    <div className="pod-recording">
      <button className="pod-result" onClick={listen}>
        {cover}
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
          {(done || elapsed >= 1) && (
            <small className="pod-elapsed">{done ? 'Прослушано' : 'С ' + timeLabel(elapsed)}</small>
          )}
        </span>
      </button>
      <Button label={'Действия · ' + l.title} kind="pod-options" action={() => setOptions(true)}>
        <More size={21} />
      </Button>
      {options && (
        <Sheet title={l.title} close={() => setOptions(false)}>
          <button onClick={listen}>{elapsed >= 1 && !done ? 'Продолжить' : 'Слушать'}</button>
          <button onClick={() => openGroup('author')}>Автор · {l.author}</button>
          <button onClick={() => openGroup('topic')}>Тема · {l.topic}</button>
        </Sheet>
      )}
    </div>
  );
}

const sections = [
  { id: 'all', label: 'Все' },
  { id: 'topic', label: 'Темы' },
  { id: 'author', label: 'Авторы' },
] as const;
type Section = (typeof sections)[number]['id'];

// Keep each author's colour when filtering the catalogue.
const authorTones = new Map(
  podcastDirectory(recordings, 'author').map(({ title }, i) => [quickAuthor(title), i % 6]),
);

function AuthorSeal({ title }: { title: string }) {
  const words = title.replace(/^Шейх\s+/i, '').trim().split(/\s+/);
  const initials = words[0].slice(0, 1) + (words.length > 1 ? words[words.length - 1].slice(0, 1) : '');
  return (
    <span className="pod-seal" aria-hidden="true">
      <svg viewBox="-50 -50 100 100" stroke="currentColor" strokeWidth=".8" fill="none">
        {[0, 22.5, 45, 67.5].map((angle) => (
          <rect key={angle} x="-33" y="-33" width="66" height="66" rx="4" opacity=".65"
            transform={`rotate(${angle})`} />
        ))}
        <circle r="29" fill="currentColor" fillOpacity=".045" strokeOpacity=".4" />
      </svg>
      {initials.toUpperCase()}
    </span>
  );
}

function totalDuration(items: typeof recordings) {
  const minutes = Math.round(items.reduce((sum, { l }) => sum + l.seconds, 0) / 60);
  const h = Math.floor(minutes / 60);
  return [h && h + ' ч', minutes % 60 && (minutes % 60) + ' мин'].filter(Boolean).join(' ') || 'меньше минуты';
}

export function Podcasts({ openPlayer }: { openPlayer: () => void }) {
  const [selected, select] = useState<Podcast>();
  const [section, setSection] = useState<Section>('all');
  const [topicList, setTopicList] = useState(false);
  const [entry, setEntry] = useState<string>();
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const tabsId = useId();
  const panel = useRef<HTMLDivElement>(null);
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
  const searching = !!(words.length || filtered || files || quick || entry);
  const matches = recordings.filter(
    ({ l, text }) =>
      (!quick || (quick.field === 'topic' ? quickTopics(l.topic) : quickAuthor(l.author)) === quick.label) &&
      (!topic || l.topic === topic) &&
      (!author || l.author === author) &&
      (!length || durationGroup(l.seconds) === length) &&
      (!files || offline(l)) &&
      words.every((w) => text.includes(w)),
  );
  const directory = section === 'all' ? [] : podcastDirectory(matches, section);
  const browsing = section !== 'all' && !entry;
  const selectedRows = entry
    ? (directory.find((g) =>
        section === 'author' ? quickAuthor(g.title) === quickAuthor(entry) : g.title === entry,
      )?.items ?? [])
    : matches;
  const feed = catalogFeed(selectedRows, searching);
  function chooseEntry(title?: string) {
    setEntry(title);
    scrollTabToTop('podcasts');
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  }
  function switchSection(next: Section) {
    if (next === section && !entry) return;
    setSection(next);
    const page = panel.current?.closest<HTMLElement>('[data-tab-scroller]');
    if (page) page.scrollTop = 0;
    setEntry(undefined);
    setQuick(undefined);
  }
  const resetFilters = () => {
    setAuthor('');
    setTopic('');
    setLength('');
  };
  function explore(next: Section, title: string) {
    setFiles(false);
    setQuick(undefined);
    search('');
    setShowSearch(false);
    setFilters(false);
    resetFilters();
    setSection(next);
    chooseEntry(title);
  }
  return (
    <div
      className="pod pod-library"
      onTouchStart={(event) => {
        swipe.current = null;
        const touch = event.touches[0];
        if (event.touches.length !== 1 || !(event.target instanceof Element)) return;
        // У кромки работает системный жест, у фильтров своя горизонтальная прокрутка.
        if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
        if (event.target.closest('header, dialog, .pod-chips, .pod-find, .pod-filters, input, select')) return;
        swipe.current = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
      }}
      onTouchMove={(event) => {
        const start = swipe.current;
        if (!start) return;
        const touch = event.touches[0];
        const dy = Math.abs(touch.clientY - start.y);
        if (event.touches.length !== 1 || (dy > 12 && dy > Math.abs(touch.clientX - start.x))) {
          swipe.current = null;
        }
      }}
      onTouchCancel={() => { swipe.current = null; }}
      onTouchEnd={(event) => {
        const start = swipe.current;
        swipe.current = null;
        const end = event.changedTouches[0];
        if (!start || event.touches.length || end.identifier !== start.id) return;
        const step = podcastSwipe(end.clientX - start.x, end.clientY - start.y);
        const next = sections[sections.findIndex((s) => s.id === section) + step];
        if (step && next) switchSection(next.id);
      }}
    >
      <header>
        <h1>{files ? 'Загрузки' : 'Лекции'}</h1>
        {browsing && section === 'topic' && (
          <Button label={topicList ? 'Темы плитками' : 'Темы списком'} action={() => setTopicList(!topicList)}>
            {topicList ? (
              <svg aria-hidden="true" width="21" height="21" viewBox="0 0 20 20" fill="currentColor">
                <rect width="8.5" height="8.5" rx="2" /><rect x="11.5" width="8.5" height="8.5" rx="2" />
                <rect y="11.5" width="8.5" height="8.5" rx="2" /><rect x="11.5" y="11.5" width="8.5" height="8.5" rx="2" />
              </svg>
            ) : <ListBullet size={23} />}
          </Button>
        )}
        <Button label={files ? 'Все лекции' : 'Загрузки'} action={() => setFiles(!files)}>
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
      <div className="pod-tabs" role="tablist" aria-label="Разделы лекций">
        {sections.map(({ id, label }, index) => (
          <button
            key={id}
            role="tab"
            type="button"
            id={tabsId + '-' + id}
            aria-selected={section === id}
            aria-controls={tabsId}
            tabIndex={section === id ? 0 : -1}
            onClick={() => switchSection(id)}
            onKeyDown={(e) => {
              const count = sections.length;
              const next = {
                ArrowLeft: (index + count - 1) % count,
                ArrowRight: (index + 1) % count,
                Home: 0,
                End: count - 1,
              }[e.key];
              if (next === undefined) return;
              e.preventDefault();
              const target = sections[next].id;
              switchSection(target);
              document.getElementById(tabsId + '-' + target)?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div ref={panel} role="tabpanel" id={tabsId} aria-labelledby={tabsId + '-' + section} tabIndex={-1}>
        {section === 'all' && (
          <div className="pod-chips" role="group" aria-label="Быстрые фильтры">
            {quick && (
              <button
                onClick={() => {
                  setQuick(undefined);
                  resetFilters();
                }}
              >
                Сбросить
              </button>
            )}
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
        )}
        {showSearch && (
          <div className="pod-find">
            <label>
              <Search size={21} />
              <input
                type="search"
                autoFocus
                aria-label="Поиск лекций"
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
        {browsing && directory.length > 0 && (
          <div className={section === 'author' ? 'pod-directory pod-authors' : 'pod-directory'}>
            {directory.map(({ title, items }) => {
              const open = () => chooseEntry(title);
              if (section === 'author') {
                return (
                  <button key={title} type="button" className="pod-author"
                    data-tone={authorTones.get(quickAuthor(title))} onClick={open}>
                    <AuthorSeal title={title} />
                    <strong>{title}</strong>
                    <small>{lessonCount(items.length)} · {totalDuration(items)}</small>
                  </button>
                );
              }
              if (topicList) {
                const authors = new Set(items.map(({ l }) => quickAuthor(l.author)));
                return (
                  <PlaylistRow
                    key={title}
                    title={title}
                    subtitle={
                      <>
                        {authors.size === 1 ? items[0].l.author : 'Разные авторы'}
                        <br />{totalDuration(items)}
                      </>
                    }
                    lessons={items.map(({ l }) => l)}
                    open={open}
                    listen={() => listenTo(items[0], openPlayer)}
                  />
                );
              }
              return (
                <section key={title} className="pod-topic">
                  <h2>
                    <button type="button" onClick={open}>
                      <span>{title}</span>
                      <small>{lessonCount(items.length)}<ChevronRight size={16} /></small>
                    </button>
                  </h2>
                  <div className="pod-topic-lessons">
                    {items.slice(0, 2).map((item) => (
                      <Recording key={item.l.id} preview item={item} words={words}
                        explore={explore} openPlayer={openPlayer} />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
        {entry && (
          <button
            className="pod-directory-back"
            type="button"
            aria-label={section === 'topic' ? 'Назад к темам' : 'Назад к авторам'}
            onClick={() => chooseEntry()}
          >
            <ChevronLeft size={19} /> {entry}
          </button>
        )}
        {searching && (!browsing || !directory.length) && (
          <p className="pod-matches" role="status">
            {feed.length
              ? 'Найдено записей: ' + feed.length
              : files && !words.length && !filtered && !quick
                ? 'Здесь появятся скачанные уроки.'
                : 'Ничего не найдено. Попробуйте другие слова или измените фильтры.'}
          </p>
        )}
        {!browsing && (
          <div className={searching ? 'pod-hits' : 'pod-feed'}>
            {feed.map((item) =>
              'lessons' in item ? (
                <SeriesCard key={item.id} course={item} show={show} openPlayer={openPlayer} />
              ) : (
                <Recording
                  key={item.p.id + '/' + item.l.id}
                  item={item}
                  explore={explore}
                  words={words}
                  openPlayer={openPlayer}
                />
              ),
            )}
          </div>
        )}
        {!podcasts.length && <p className="pod-note">Скоро здесь появятся аудиоуроки на ингушском языке.</p>}
      </div>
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
          <Button label="К лекциям" action={back}>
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
            label={active ? 'Пауза' : 'Слушать серию'}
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
        <Button
          label={`Скорость ${s.speed}×. Переключить на ${nextPodcastSpeed(s.speed)}×`}
          action={cyclePodcastSpeed}
        >
          <b aria-live="polite">{s.speed}×</b>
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
                Закрыть лекцию и вернуться к Корану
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
