import { useListens } from '../lib/lectureListens';
import { periods, listenCount, rankLessons, type Period } from '../lib/listenModel';
import { Button, Sheet } from '../components/LectureSheet';
import { LectureHome } from './LectureHome';
import { newestFirst, recommendationTopics, subject } from '../lib/lectureRecommendations';
import { PlayerPanel, SettingsSheet } from '../components/ReadingSettings';
import { useState, useRef, useEffect, useId, useMemo, type ReactNode } from 'react';
import { SectionTabs } from '../components/SectionTabs';
import { useLectureSwipe } from '../hooks/useLectureSwipe';
import { LargeTitleHeader } from '../components/ScreenHeader';
import type { TabFrame } from '../components/TabPager';
import { library, useLibrary } from '../lib/podcastLibrary';
import {
  nextPodcastSpeed,
  durationGroup,
  PODCAST_JUMP,
  keyFor,
  lessonCount,
  catalogFeed,
  remainingTopics,
  collectionButtons,
  matchesLecture,
  type SearchButton,
  podcastDirectory,
  foldSearch,
  quickAuthor,
  quickTopics,
  searchWords,
  summary,
  timeLabel,
  type Podcast,
  type Lesson,
} from '../lib/podcastModel';
import { useFiles, offline, downloading, downloadLesson, removeFile } from '../lib/podcastFiles';
import {
  useJournalRevision,
  playingRecording,
  useRecordingTime,
  useCurrentLessonId,
  useLessonFinished,
  usePodcast,
  lecturePreview,
  journal,
  recent,
  playLesson,
  togglePodcast,
  skipPodcast,
  stepPodcast,
  stopPodcast,
  seekPodcast,
  cyclePodcastSpeed,
} from '../lib/podcastPlayer';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  SeekBack10,
  SeekForward10,
  Close,
  Download,
  Headphones,
  ListBullet,
  More,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
} from '../components/icons';
import { Track } from '../components/PlayerMode';
import { scrollTabToTop } from '../components/TabPager';
import '../styles/podcasts.css';

function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  const parts = text.split(/([\p{L}\p{N}]+(?:['’‘ʼ\x60´][\p{L}\p{N}]+)*)/gu);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 && words.some((word) => foldSearch(part).includes(word)) ? (
          <mark key={i}>{part}</mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

type Recordings = ReturnType<typeof library>['recordings'];
type RecordingItem = Recordings[number];

function listenTo({ p, index }: Pick<RecordingItem, 'p' | 'index'>, openPlayer: () => void) {
  if (!playingRecording(p, index)) playLesson(p, index);
  openPlayer();
}

const periodKeys = Object.keys(periods) as Period[];
const trendLabels: Record<Period, string> = {
  today: 'День', week: 'Неделя', month: 'Месяц', total: 'Всё время',
};

function ListenTotal({ lessons, period }: { lessons: Lesson[]; period?: Period }) {
  const { counts } = useListens();
  if (!counts) return null;
  const ids = [...new Set(lessons.map(l => l.id))];
  const sum = (field: Period) => ids.reduce((n,id) => n + (counts[id]?.[field] ?? 0),0);
  return <small className="pod-listens" aria-label={period && period !== 'total'
    ? periods[period] + ' — ' + listenCount(sum(period)) + ', всего ' + listenCount(sum('total')) : undefined}>
    <Headphones size={14} />
    <span>{period && period !== 'total'
      ? <><b>{sum(period).toLocaleString('ru-RU')}</b> · всего {sum('total').toLocaleString('ru-RU')}</>
      : listenCount(sum('total'))}</span>
  </small>;
}

function ListenDetails({ ids }: { ids: string[] }) {
  const { counts, unavailable } = useListens();
  if (!counts) return null;
  return <section className="pod-history" aria-label="Прослушивания">
    <strong>Прослушивания{unavailable && ' · последние данные'}</strong>
    <dl>{periodKeys.map(field => <div key={field}>
      <dt>{field === 'total' ? 'Всего' : periods[field]}</dt>
      <dd>{ids.reduce((n,id) => n + (counts[id]?.[field] ?? 0), 0).toLocaleString('ru-RU')}</dd>
    </div>)}</dl>
  </section>;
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
          <ListenTotal lessons={lessons} />
          {completed > 0 && <small className="pod-elapsed">{completed} из {lessons.length} пройдено</small>}
        </span>
      </button>
      <Button label={'Действия · ' + title} kind="pod-options" action={() => setOptions(true)}>
        <More size={21} />
      </Button>
      {options && (
        <Sheet title={title} close={() => setOptions(false)}>
          <ListenDetails ids={[...new Set(lessons.map(l => l.id))]} />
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
      subtitle={<>{p.author}<br />{totalDuration(p.lessons)}</>}
      lessons={p.lessons}
      completed={count}
      open={() => show(p)}
      listen={() => listenTo({ p, index }, openPlayer)}
    />
  );
}

function CurrentLecture({ item, openPlayer, explore, onVisible }: {
  onVisible?: (visible: boolean) => void;
  item: RecordingItem;
  openPlayer: () => void;
  explore: (section: 'author' | 'topic', title: string) => void;
}) {
  const { l } = item;
  const [options, setOptions] = useState(false);
  const { playing, loading, time, duration, course, index } = usePodcast();
  const playButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!onVisible) return;
    // Keep one set of playback controls visible when scrolling past the pinned row.
    const observer = new IntersectionObserver(
      ([entry]) => onVisible(entry.intersectionRatio >= 0.75),
      { rootMargin: '-96px 0px -96px', threshold: 0.75 },
    );
    observer.observe(playButton.current!);
    return () => {
      observer.disconnect();
      onVisible(false);
    };
  }, [onVisible]);
  const total = duration || l.seconds;
  const position = Math.max(0, Math.min(time, total));
  const percent = total > 0 ? 100 * position / total : 0;
  const active = playing || loading;
  const status = loading ? 'Загрузка…' : playing ? 'Играет · ' + timeLabel(position)
    : position > 0 ? 'Продолжить с ' + timeLabel(position) : 'В плеере';
  return (
    <section className="pod-current" aria-label="В плеере">
      <button className="pod-options" aria-label={'Действия · ' + l.title}
        aria-haspopup="dialog" onClick={() => setOptions(true)}>
        <img src={l.cover} alt="" />
      </button>
      <button className="pod-return" onClick={openPlayer}>
        <strong>{l.title}</strong>
        <small>{status}</small>
      </button>
      <button
        ref={playButton}
        className="pod-resume"
        aria-label={active ? 'Пауза' : 'Продолжить'}
        aria-description={l.author + ' · ' + timeLabel(position) + ' из ' + timeLabel(total)}
        onClick={togglePodcast}
      >
        <svg className="pod-ring" viewBox="0 0 24 24" width="40" height="40" fill="none" strokeWidth="1.35" aria-hidden="true">
          <circle cx="12" cy="12" r="10.7" stroke="currentColor" opacity=".19" />
          <circle cx="12" cy="12" r="10.7" stroke="var(--pc)" strokeLinecap="round"
            transform="rotate(-90 12 12)" pathLength="100" strokeDasharray={percent + ' 100'} opacity={percent ? 1 : 0} />
        </svg>
        {active ? <Pause size={21} /> : <Play size={21} />}
      </button>
      {options && (
        <Sheet title={l.title} close={() => setOptions(false)}>
          <ListenDetails ids={[l.id]} />
          <button onClick={() => { setOptions(false); openPlayer(); }}>Открыть плеер</button>
          <button onClick={() => explore('author', l.author)}>Автор · {l.author}</button>
          <button onClick={() => explore('topic', l.topic)}>Тема · {l.topic}</button>
          {index > 0 && <button onClick={() => stepPodcast(-1)}>Предыдущий урок</button>}
          {course?.lessons[index + 1] && <button onClick={() => stepPodcast(1)}>Следующий урок</button>}
          <button onClick={stopPodcast}>Закрыть запись</button>
        </Sheet>
      )}
    </section>
  );
}

function Recording({
  period, rank, recommendation,
  item,
  explore,
  words,
  openPlayer,
}: {
  period?: Period;
  rank?: number;
  recommendation?: (close: () => void) => ReactNode;
  item: RecordingItem;
  explore: (section: 'author' | 'topic', title: string) => void;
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
      {rank && <span className="pod-rank">{rank}</span>}
      <span className="pod-duration">{timeLabel(duration)}</span>
      {elapsed >= 1 && !done && <progress value={elapsed} max={duration} aria-label="Прослушано" />}
    </span>
  );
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
              {p.title} · Урок&nbsp;{index + 1}
            </small>
          )}
          <ListenTotal lessons={[l]} period={period} />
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
          <ListenDetails ids={[l.id]} />
          <button onClick={listen}>{elapsed >= 1 && !done ? 'Продолжить' : 'Слушать'}</button>
          <button onClick={() => openGroup('author')}>Автор · {l.author}</button>
          <button onClick={() => openGroup('topic')}>Тема · {l.topic}</button>
          {recommendation?.(() => setOptions(false))}
        </Sheet>
      )}
    </div>
  );
}

const sections = [
  { id: 'home', label: 'Главная' },
  { id: 'trends', label: 'Тренды', icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m2 17 7-7 5 5 8-9m-7 0h7v7" />
    </svg>
  ) },
  { id: 'new', label: 'Новинки' },
  { id: 'topic', label: 'Темы' },
  { id: 'author', label: 'Авторы' },
] as const;
type Section = (typeof sections)[number]['id'];

function directories(recordings: Recordings, buttons: SearchButton[]) {
  const authors = Array.from(new Set(recordings.map(({ l }) => l.author)));
  const topics = Array.from(new Set(recordings.map(({ l }) => l.topic)));

  const topicChips = [...new Set(topics.map(quickTopics).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'ru'),
  );
  const authorChips = [...new Set(authors.map(quickAuthor))];
  const chips = [
    ...collectionButtons(recordings, buttons).filter(b => {
      const terms = searchWords(b.query);
      return terms.length && recordings.some(row => matchesLecture(row.text, terms));
    }).map(({ label, query }) => ({ label, query, field: 'tag' as const })),
    ...topicChips.map((label) => ({ label, field: 'topic' as const })),
    ...authorChips.map((label) => ({ label, field: 'author' as const })),
  ];

  // Explicit catalog labels take precedence over automatic subjects, including renamed tags.
  const tags = chips.filter(c => c.field === 'tag');
  const used = new Set(buttons.map(b => foldSearch(b.query)));
  const labels = new Set<string>();
  const topicTags = [
    ...tags,
    ...recommendationTopics(recordings)
      .filter(label => !used.has(foldSearch(label)))
      .map(label => ({ label, field: 'subject' as const })),
  ].filter(({ label }) => {
    const key = foldSearch(label);
    if (!key || labels.has(key)) return false;
    labels.add(key);
    return true;
  });

  // Keep each author's colour when filtering the catalogue.
  const authorTones = new Map(
    podcastDirectory(recordings, 'author').map(({ title }, i) => [quickAuthor(title), i % 6]),
  );
  return { authors, topics, chips, topicTags, authorTones };
}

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

function totalDuration(items: Lesson[]) {
  const minutes = Math.round(items.reduce((sum, l) => sum + l.seconds, 0) / 60);
  const h = Math.floor(minutes / 60);
  return [h && h + ' ч', minutes % 60 && (minutes % 60) + ' мин'].filter(Boolean).join(' ') || 'меньше минуты';
}

export function Podcasts({ openPlayer, frame, active, onInlinePlayer }: { onInlinePlayer: (visible: boolean) => void; openPlayer: () => void; frame: TabFrame | null; active: boolean }) {
  const { podcasts, recordings, searchButtons } = useLibrary();
  const { counts, unavailable } = useListens();
  const { authors, topics, chips, topicTags, authorTones } = useMemo(() => directories(recordings, searchButtons), [recordings, searchButtons]);
  const [selectedId, select] = useState<string>();
  const selected = podcasts.find(p => p.id === selectedId);
  const [section, setSection] = useState<Section>('home');
  const [trendPeriod, setTrendPeriod] = useState<Period>('month');
  const [currentTopic, setOpenTopic] = useState<string>();
  const tabs = { items: sections, selected: section, change: switchSection };
  const { swipe, preview, neighbor, track } = useLectureSwipe(sections, section, switchSection, active && !selected);
  const tabsId = useId();
  const panel = useRef<HTMLDivElement | null>(null);
  const [query, search] = useState('');
  const options = section === 'home' ? topicTags : chips;
  const [choice, setQuick] = useState<(typeof options)[number]>();
  const selectedQuick = options.find(c => c.field === choice?.field &&
    (c.field === 'tag' ? choice.field === 'tag' && c.query === choice.query : c.label === choice.label));
  const [showSearch, setShowSearch] = useState(false);
  const [filters, setFilters] = useState(false);
  const [author, setAuthor] = useState('');
  const [length, setLength] = useState('');
  const [topic, setTopic] = useState('');
  const [files, setFiles] = useState(false);
  useFiles();
  const allCourses = podcasts.filter(p => !p.single && p.lessons.length > 0);
  function show(p?: Podcast) {
    select(p?.id);
    scrollTabToTop('podcasts');
    requestAnimationFrame(() => {
      const target = p
        ? document.querySelector<HTMLElement>('.pod-course header button')
        : panel.current?.querySelectorAll<HTMLElement>('.pod-playlist .pod-row')[allCourses.findIndex(course => course.id === selectedId)];
      target?.focus({ preventScroll: !!p });
    });
  }
  useJournalRevision();
  const currentId = useCurrentLessonId();
  const currentTag = section === 'home' && (selectedQuick?.field === 'tag' || selectedQuick?.field === 'subject')
    ? selectedQuick : undefined;
  const onHome = section === 'home' && !showSearch && !selected && !currentTag;
  const current = currentId ? recordings.find(({ l }) => l.id === currentId) : undefined;
  const finished = useLessonFinished();
  const pinned = onHome && !finished ? current : undefined;
  useEffect(() => {
    if (active && pinned) scrollTabToTop('podcasts');
  }, [active, pinned?.l.id]);
  if (selected) return <Course course={selected} back={() => show()} openPlayer={openPlayer} />;
  function chooseTopic(title?: string) {
    setOpenTopic(title);
    scrollTabToTop('podcasts');
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  }
  function switchSection(next: Section) {
    if (next === section && !currentTopic) return;
    if (next === 'trends') setTrendPeriod('month');
    setSection(next);
    const page = panel.current?.closest<HTMLElement>('[data-tab-scroller]');
    if (page) page.scrollTop = 0;
    setOpenTopic(undefined);
    setQuick(undefined);
  }
  const resetFilters = () => {
    setAuthor('');
    setTopic('');
    setLength('');
    setFiles(false);
  };
  function clearSearch() {
    search('');
    setShowSearch(false);
    setFilters(false);
    resetFilters();
  }
  function openTag(tag: (typeof topicTags)[number]) {
    clearSearch();
    switchSection('home');
    setQuick(tag);
    requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>('.pod-tag-path [aria-pressed]')?.focus({ preventScroll: true }));
  }
  function explore(next: 'author' | 'topic', title: string) {
    clearSearch();
    if (next === 'author') {
      const label = quickAuthor(title);
      setSection('new');
      setOpenTopic(undefined);
      setQuick(chips.find((chip) => chip.field === 'author' && chip.label === label));
      const page = panel.current?.closest<HTMLElement>('[data-tab-scroller]');
      if (page) page.scrollTop = 0;
      requestAnimationFrame(() => {
        const row = panel.current?.querySelector<HTMLElement>('.pod-chips');
        if (row) row.scrollLeft = 0;
        row?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      });
    } else {
      setQuick(undefined);
      setSection('topic');
      chooseTopic(title);
    }
  }
  function renderPanel(section: Section, incoming: boolean) {
    // A swipe resets the quick filter and open group only on commit.
    const quick = incoming ? undefined : selectedQuick;
    const openTopic = incoming ? undefined : currentTopic;
    const homeTag = incoming ? undefined : currentTag;
    const home = incoming ? section === 'home' && !showSearch : onHome;
    const period = section === 'trends' ? (incoming ? 'month' : trendPeriod) : undefined;
    const words = searchWords(quick?.field === 'tag' ? quick.query + ' ' + query : query);
    const filtered = !!(topic || author || length);
    const searching = !!(words.length || filtered || files || quick || openTopic);
    const activeAuthor = quick?.field === 'author' ? quick : undefined;
    const selectedLabel = activeAuthor
      ? (authors.find((name) => quickAuthor(name) === activeAuthor.label) ?? activeAuthor.label)
      : quick?.label;
    const visibleChips = activeAuthor ? [activeAuthor, ...chips.filter((c) => c !== activeAuthor)] : chips;
    const matches = recordings.filter(
      ({ l, text }) =>
        (quick?.field !== 'subject' || subject(l) === quick.label) &&
        (quick?.field !== 'topic' || quickTopics(l.topic) === quick.label) &&
        (quick?.field !== 'author' || quickAuthor(l.author) === quick.label) &&
        (!topic || l.topic === topic) &&
        (!author || l.author === author) &&
        (!length || durationGroup(l.seconds) === length) &&
        (!files || offline(l)) &&
        matchesLecture(text, words),
    );
    const isDirectory = section === 'topic' || section === 'author';
    const directory = isDirectory ? podcastDirectory(matches, section) : [];
    const browsing = isDirectory && !openTopic;
    const courses = browsing && section === 'topic' && !searching ? allCourses : [];
    const groups = remainingTopics(directory, courses);
    const selectedRows = openTopic ? directory.find((group) => group.title === openTopic)?.items ?? [] : matches;
    const rows = catalogFeed(selectedRows, true);
    const feed = period ? rankLessons(selectedRows, counts ?? {}, period)
      : section === 'new' ? newestFirst(rows) : rows;
    return (
      <div key={section}
        ref={node => {
          if (node) node.inert = incoming;
          if (!incoming) panel.current = node;
        }}
        className={incoming ? 'pod-incoming' : undefined}
        style={incoming ? { left: preview * 100 + '%', top: frame?.scroller.scrollTop ?? 0 } : undefined}
        role={incoming ? undefined : 'tabpanel'} id={incoming ? undefined : tabsId}
        aria-hidden={incoming || undefined}
        aria-labelledby={incoming ? undefined : tabsId + '-' + section} tabIndex={-1}>
        {browsing && section === 'topic' && topicTags.length > 0 && (
          <div className="pod-chips pod-topic-tags" role="group" aria-label="Теги лекций">
            {topicTags.map(tag => (
              <button key={tag.label} type="button" onClick={() => openTag(tag)}>{tag.label}</button>
            ))}
          </div>
        )}
        {homeTag && (
          <div className="pod-chips pod-tag-path" role="group" aria-label="Выбранный тег">
            <button type="button" onClick={() => {
              clearSearch();
              switchSection('topic');
              requestAnimationFrame(() => {
                const tags = panel.current?.querySelectorAll<HTMLButtonElement>('.pod-topic-tags button');
                tags?.[topicTags.indexOf(homeTag)]?.focus();
              });
            }}>Темы</button>
            <ChevronRight size={15} />
            <button type="button" aria-pressed="true" aria-label={'Снять фильтр «' + homeTag.label + '»'}
              onClick={() => {
                setQuick(undefined);
                requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
              }}>
              {homeTag.label}<Close size={15} />
            </button>
          </div>
        )}
        {section === 'new' && (
          <div className="pod-chips" role="group" aria-label="Быстрые фильтры">
            {!activeAuthor && <button aria-pressed={!quick && !searching}
              onClick={() => { setQuick(undefined); search(''); resetFilters(); }}>Все</button>}
            {visibleChips.map((c) => (
              <button
                key={c.field + ':' + (c.field === 'tag' ? c.query : c.label)}
                aria-pressed={quick === c}
                aria-label={quick === c ? 'Снять фильтр «' + selectedLabel + '»' : undefined}
                onClick={(e) => {
                  setQuick(quick === c ? undefined : c);
                  if (c.field === 'tag') {
                    search('');
                    setShowSearch(false);
                    setFiles(false);
                    setFilters(false);
                    resetFilters();
                  } else if (c.field === 'topic') setTopic('');
                  else setAuthor('');
                  const row = e.currentTarget.parentElement!;
                  if (c.field === 'author') {
                    row.scrollLeft = 0;
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  row.scrollBy({
                    left: rect.left + rect.width / 2 - row.getBoundingClientRect().left - row.clientWidth / 2,
                  });
                }}
              >
                {quick === c ? selectedLabel : c.label}
                {quick === c && <Close size={15} />}
              </button>
            ))}
          </div>
        )}
        {period && (
          <div className="pod-periods" role="radiogroup" aria-label="Период рейтинга топ-10">
            <span aria-hidden="true" style={{ transform: 'translateX(' + periodKeys.indexOf(period) * 100 + '%)' }} />
            {periodKeys.map(field => (
              <label key={field} title={periods[field]}>
                <input type="radio" name={tabsId + '-period'} checked={period === field}
                  onChange={() => setTrendPeriod(field)} />
                {trendLabels[field]}
              </label>
            ))}
          </div>
        )}
        {showSearch && (
          <div className="pod-find">
            <label>
              <Search size={21} />
              <input
                type="search"
                autoFocus={!incoming}
                aria-label="Поиск лекций"
                placeholder="Название, автор или слова"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <Button label="Фильтры" kind={filtered || files ? 'applied' : ''} action={() => setFilters(!filters)}>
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
        {(filters || filtered || files) && (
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
            <label className="pod-downloaded">
              <input type="checkbox" checked={files} onChange={e => setFiles(e.target.checked)} />
              Только скачанные
            </label>
            {(filtered || files) && <button onClick={resetFilters}>Сбросить фильтры</button>}
          </div>
        )}
        {home && current && !finished && <CurrentLecture onVisible={incoming ? undefined : onInlinePlayer} key={current.l.id} item={current} openPlayer={openPlayer} explore={explore} />}
        {home && <LectureHome active={active && !incoming} rows={rows} currentId={currentId} finished={finished}
          renderRow={(item, menu) => <Recording key={item.l.id} item={item} words={[]}
            openPlayer={openPlayer} explore={explore} recommendation={menu} />}
          catalog={() => switchSection('new')} />}
        {browsing && directory.length > 0 && (
          <div className={section === 'author' ? 'pod-directory pod-authors' : 'pod-directory'}>
            {courses.map(course => (
              <SeriesCard key={'course:' + course.id} course={course} show={show} openPlayer={openPlayer} />
            ))}
            {groups.map(({ title, items }) => {
              if (section === 'author') {
                return (
                  <button key={title} type="button" className="pod-author"
                    data-tone={authorTones.get(quickAuthor(title))} onClick={() => explore('author', title)}>
                    <AuthorSeal title={title} />
                    <strong>{title}</strong>
                    <small>{lessonCount(items.length)} · {totalDuration(items.map(({ l }) => l))}</small>
                  </button>
                );
              }
              const sameAuthor = items.every(({ l }) => quickAuthor(l.author) === quickAuthor(items[0].l.author));
              return (
                <PlaylistRow
                  key={title}
                  title={title}
                  subtitle={
                    <>
                      {sameAuthor ? items[0].l.author : 'Разные авторы'}
                      <br />{totalDuration(items.map(({ l }) => l))}
                    </>
                  }
                  lessons={items.map(({ l }) => l)}
                  open={() => chooseTopic(title)}
                  listen={() => listenTo(items[0], openPlayer)}
                />
              );
            })}
          </div>
        )}
        {openTopic && (
          <button
            className="pod-directory-back"
            type="button"
            aria-label="Назад к темам"
            onClick={() => chooseTopic()}
          >
            <ChevronLeft size={19} /> {openTopic}
          </button>
        )}
        {period && (unavailable || !feed.length) && (
          <p className="pod-matches" role="status">
            {unavailable ? counts ? 'Показаны последние доступные данные.' : 'Рейтинг временно недоступен.'
              : !counts ? 'Загружаем рейтинг…' : !selectedRows.length ? 'Нет лекций по выбранным фильтрам.'
              : 'За этот период пока нет прослушиваний.'}
          </p>
        )}
        {!period && searching && (section !== 'new' || !feed.length) && (!browsing || !directory.length) && (
          <p className="pod-matches" role="status">
            {feed.length
              ? 'Найдено записей: ' + feed.length
              : files && !words.length && !filtered && !quick
                ? 'Здесь появятся скачанные уроки.'
                : 'Ничего не найдено. Попробуйте другие слова или измените фильтры.'}
          </p>
        )}
        {!home && !browsing && (
          <div className={searching ? 'pod-hits' : 'pod-feed'}
            role={period ? 'region' : undefined}
            aria-label={period ? 'Топ-10 лекций · ' + periods[period] : undefined}>
            {feed.map((item, position) => (
                <Recording
                  key={item.p.id + '/' + item.l.id}
                  rank={period ? position + 1 : undefined}
                  period={period}
                  item={item}
                  explore={explore}
                  words={words}
                  openPlayer={openPlayer}
                />
            ))}
          </div>
        )}
        {!podcasts.length && <p className="pod-note">Скоро здесь появятся аудиоуроки на ингушском языке.</p>}
      </div>
    );
  }

  return (
    <div
      className="pod pod-library"
      {...swipe}
    >
      <LargeTitleHeader frame={frame} active={active} title="Лекции" actions={[
        { key: 'search', label: showSearch ? 'Закрыть поиск' : 'Поиск', active: showSearch,
          icon: showSearch ? <Close /> : <Search size={22} />, onClick: () => {
            if (showSearch) {
              search('');
              setFilters(false);
              resetFilters();
            }
            setShowSearch(!showSearch);
          } },
      ]} />
      <SectionTabs {...tabs} dragging={!!preview} label="Разделы лекций" panelId={tabsId} />
      <div className="pod-page-window" data-sliding={preview ? '' : undefined}>
        <div className="pod-page-track" ref={track}>
          {renderPanel(section, false)}
          {preview !== 0 && renderPanel(neighbor, true)}
        </div>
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
  const playingId = s.course?.lessons[s.index].id;
  const playingIndex = s.course?.id === p.id ? p.lessons.findIndex(l => l.id === playingId) : -1;
  const current = !s.preview && playingIndex >= 0 ? playingIndex : index;
  function play(i: number) {
    if (playingIndex === i && !s.playing && !s.loading) togglePodcast();
    else if (playingIndex !== i) playLesson(p, i);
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
  const active = playingIndex >= 0 && (s.playing || s.loading);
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
        const now = !s.preview && playingIndex === i;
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
              <ListenTotal lessons={[l]} />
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
                busy || l.src.startsWith('/') || (offline(l) && l.id === playingId)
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

function Art({ lesson }: { lesson: Lesson }) {
  return <div className="dusk-art">
    {lesson.cover && <img key={lesson.cover} src={lesson.cover} alt="" draggable={false}
      onError={e => { e.currentTarget.hidden = true; }} />}
  </div>;
}

export function LessonPlayer({ active }: { active: boolean }) {
  const state = usePodcast();
  const s = state.course ? state : { ...state, ...lecturePreview() };
  const [list, setList] = useState(false);
  const [details, setDetails] = useState(false);
  const { counts } = useListens();
  const [failed, setFailed] = useState('');
  useFiles();
  const p = s.course;
  const lesson = p?.lessons[s.index];
  useEffect(() => { if (!active) { setList(false); setDetails(false); } }, [active]);
  if (!p || !lesson) return <p className="dusk-empty">В каталоге пока нет лекций</p>;
  const playing = s.playing || s.loading;
  const duration = s.duration > 0 ? timeLabel(s.duration) : '—';
  const progress = downloading(lesson);
  const downloaded = offline(lesson);
  const ended = s.duration > 0 && s.time >= s.duration;
  const status = s.loading ? 'Загрузка…' : ended ? 'Завершено' : !playing && !s.preview ? 'На паузе' : '';
  return (
    <>
      <div className="dusk-hero">
        <Art lesson={lesson} />
        <div key={lesson.id} className="dusk-details" data-single={!!p.single}>
          {!p.single && <small>{p.title} · Урок {s.index + 1} из {p.lessons.length}</small>}
          <h1>{lesson.title}</h1>
          <div>{lesson.author}</div>
          {counts && <button className="pod-open-stats" aria-haspopup="dialog"
            aria-label={'Статистика · ' + listenCount(counts[lesson.id]?.total ?? 0)}
            onClick={() => setDetails(true)}>
            <ListenTotal lessons={[lesson]} />
            <ChevronLeft size={13} />
          </button>}
          {lesson.narrator && <div>Озвучка · {lesson.narrator}</div>}
        </div>
      </div>
      <Track key={lesson.src} value={s.time} max={s.duration} label="Позиция урока" text={timeLabel(s.time) + ' из ' + duration}
        wave={lesson.wave} onSeek={seekPodcast}>
        <span>{timeLabel(s.time)}</span><span>{status}</span><span>{duration}</span>
      </Track>
      <div className="dusk-controls">
        {!p.single && <button aria-label="Предыдущий урок" disabled={!s.index} onClick={() => stepPodcast(-1)}>
          <SkipBack size={25} />
        </button>}
        <button aria-label="Назад на 10 секунд" onClick={() => skipPodcast(-PODCAST_JUMP)}><SeekBack10 size={32} /></button>
        <button className="dusk-play" aria-label={playing ? 'Пауза' : ended ? 'Заново' : 'Продолжить'} onClick={togglePodcast}>
          {playing ? <Pause size={32} /> : <Play size={32} />}
        </button>
        <button aria-label="Вперёд на 10 секунд" onClick={() => skipPodcast(PODCAST_JUMP)}><SeekForward10 size={32} /></button>
        {!p.single && <button aria-label="Следующий урок" disabled={!p.lessons[s.index+1]} onClick={() => stepPodcast(1)}>
          <SkipForward size={25} />
        </button>}
      </div>
      <div className="dusk-tools" data-single={!!p.single}>
        <button onClick={cyclePodcastSpeed} title={`Следующая скорость ${nextPodcastSpeed(s.speed)}×`}>
          <b key={s.speed}>{String(s.speed).replace('.', ',')}×</b><small>Скорость</small>
        </button>
        {!p.single && <button className="dusk-list" aria-haspopup="dialog" onClick={() => setList(true)}>
          <ListBullet size={19} /> Уроки <b>{p.lessons.length}</b>
        </button>}
        <button disabled={downloaded || progress !== undefined} onClick={async () => {
          setFailed('');
          try { await downloadLesson(lesson); } catch { setFailed(lesson.id); }
        }}>
          {downloaded ? <Check size={23} /> : <Download size={23} />}
          <small aria-live="polite">{downloaded ? 'Скачано' : progress !== undefined ? progress + '%'
            : failed === lesson.id ? 'Повторить' : 'Скачать'}</small>
        </button>
      </div>
      {failed === lesson.id && !downloaded && <p role="alert">Не удалось скачать запись. Проверьте соединение и свободное место.</p>}
      {s.error && <p role="alert">{s.error} <button onClick={togglePodcast}>Повторить</button></p>}
      <PlayerPanel show={details && active}>
        <SettingsSheet title={lesson.title} onClose={() => setDetails(false)}>
          <div className="pod-player-history"><ListenDetails ids={[lesson.id]} /></div>
        </SettingsSheet>
      </PlayerPanel>
      <PlayerPanel show={list && !p.single && active}>
        <SettingsSheet title="Уроки" onClose={() => setList(false)}>
          <div className="dusk-lessons">
            {p.lessons.map((item, i) => (
              <button key={item.id} aria-current={i === s.index} onClick={() => {
                setList(false);
                if (s.preview || s.index !== i) playLesson(p, i);
              }}>
                <Art lesson={item} />
                <span>{item.title}<small>Урок {i+1} · {item.seconds ? timeLabel(item.seconds) : '—'}</small></span>
                {i === s.index && <Check size={19} />}
              </button>
            ))}
          </div>
        </SettingsSheet>
      </PlayerPanel>
    </>
  );
}
