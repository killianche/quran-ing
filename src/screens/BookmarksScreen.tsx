import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Bookmark, ChevronDown, ChevronLeft, Clock, Close, Search } from '../components/icons';
import { useQuranSources, type QuranSources } from '../content/quran-sources-lazy';
import { SURAH_BY_NUMBER } from '../content/surahs';
import { groupBookmarks, readDiary, removeBookmark, type DiaryEntry } from '../lib/bookmarks';
import { inhDisplayText, readShowInh } from '../lib/inhTranslation';
import { normalise, visibleSearchLangs } from '../lib/search';
import '../styles/bookmarks.css';

type Props = {
  onBack: () => void;
  onOpen: (surah: number, ayah: number) => void;
};

const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const weekdays = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

function ayahCount(n: number) {
  const last = n % 10;
  const word = n % 100 >= 11 && n % 100 <= 14 ? 'аятов'
    : last === 1 ? 'аят' : last >= 2 && last <= 4 ? 'аята' : 'аятов';
  return n + ' ' + word;
}

function filterEntries(entries: DiaryEntry[], sources: QuranSources | null, raw: string) {
  const query = normalise(raw.replace(/[٠-٩۰-۹]/g, ch => String(ch.charCodeAt(0) & 15)));
  const showInh = readShowInh();
  const showRu = visibleSearchLangs().includes('ru');
  const address = /^\d+ \d+$/.test(query);
  const matches = (value: string) => normalise(value).includes(query);
  return entries.flatMap(entry => {
    const meta = SURAH_BY_NUMBER[entry.surah];
    const source = sources?.[entry.key];
    const inh = showInh ? inhDisplayText(entry.key, k => sources?.[k]?.translations.inh) : undefined;
    const ru = source?.translations.ru;
    let useInh = !!inh;
    if (query) {
      if (address || /^\d+$/.test(query)) {
        if (query !== (address ? entry.key.replace(':', ' ') : String(entry.surah))) return [];
      } else if (![meta.transliteration, meta.arabic, meta.russian, source?.arabic, inh]
        .some(value => value && matches(value))) {
        if (!showRu || !ru || !matches(ru)) return [];
        useInh = false;
      }
    }
    return [{ ...entry, title: meta.transliteration, arabic: source?.arabic,
      translation: useInh ? inh : ru, lang: useInh ? 'inh' : 'ru' }];
  });
}

type Row = ReturnType<typeof filterEntries>[number];

function BookmarkRow({ entry, onOpen, onRemove }: {
  entry: Row;
  onOpen: Props['onOpen'];
  onRemove: () => void;
}) {
  return (
    <article className="bm-row">
      <button className="bm-open" onClick={() => onOpen(entry.surah, entry.ayah)}>
        <span className="bm-info">
          <b>{entry.title}</b>
          <span className="bm-ref"><span className="bm-prefix">Аят </span>{entry.key}</span>
          {entry.savedAt !== null && <time dateTime={new Date(entry.savedAt).toISOString()}>
            <Clock size={16} />{entry.time}
          </time>}
        </span>
        {entry.arabic && <span lang="ar" dir="rtl">{entry.arabic}</span>}
        {entry.translation && <span className="bm-translation" lang={entry.lang}>{entry.translation}</span>}
      </button>
      <button className="bm-remove" aria-label={`Убрать аят ${entry.key} из закладок`} onClick={onRemove}>
        <Bookmark size={24} isFilled />
      </button>
    </article>
  );
}

// Пересчитываем подписи и местное время также после возврата из фона.
function useDiary() {
  const [entries, setEntries] = useState(readDiary);
  useEffect(() => {
    let timer: number;
    function refresh() {
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime() + 50);
      setEntries(readDiary());
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.clearTimeout(timer);
    };
  }, []);
  return { entries, reload: () => setEntries(readDiary()) };
}

export function BookmarksScreen({ onBack, onOpen }: Props) {
  const { entries, reload } = useDiary();
  const sources = useQuranSources(entries.length > 0);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const days = useMemo(() => groupBookmarks(filterEntries(entries, sources, query)), [entries, sources, query]);

  function showSearch(show: boolean) {
    flushSync(() => {
      setSearch(show);
      setQuery('');
    });
    (show ? field.current : trigger.current)?.focus({ preventScroll: true });
    if (show) window.scrollTo(0, 0);
  }

  function remove(key: string) {
    try {
      removeBookmark(key);
      reload();
      setError(false);
    } catch {
      setError(true);
    }
  }

  return (
    <main className="bm-screen">
      <header className="bm-header">
        <div className="bm-bar">
          <button aria-label="Назад" onClick={onBack}><ChevronLeft size={23} /></button>
          {search ? (
            <input ref={field} type="search" dir="auto" aria-label="Поиск по закладкам"
              placeholder="Поиск по закладкам" autoComplete="off" spellCheck={false}
              value={query} maxLength={200}
              onKeyDown={e => { if (e.key === 'Escape') showSearch(false); }}
              onChange={e => { setQuery(e.currentTarget.value); window.scrollTo(0, 0); }} />
          ) : <h1>Закладки</h1>}
          <button ref={trigger} aria-label={search ? 'Закрыть поиск' : 'Поиск по закладкам'}
            onClick={() => showSearch(!search)}>
            {search ? <Close size={23} /> : <Search size={23} />}
          </button>
        </div>
      </header>
      <div className="bm-list">
        {error && <p role="alert">Не удалось удалить закладку. Попробуйте ещё раз.</p>}
        {!days.length && <div className="bm-empty" role="status">
          <Bookmark size={32} />
          {!entries.length ? 'Нажмите на закладку слева от кнопки воспроизведения под аятом, чтобы сохранить его здесь.'
            : !sources ? 'Загружаем аяты…' : 'В закладках ничего не найдено. Попробуйте другое слово или номер аята.'}
        </div>}
        {days.map(({ id, title, date, items }) => (
          <details key={id + (query ? '-search' : '')} className="bm-day" data-current={title === 'Сегодня'} open>
            <summary>
              <span className="bm-date" aria-hidden="true">
                {date ? <><b>{date.getDate()}</b>{months[date.getMonth()]}</> : <Bookmark size={24} />}
              </span>
              <span className="bm-label">
                <b>{title}</b>
                <span>{date && <><span className="bm-prefix">{date.toLocaleDateString('ru-RU')} </span>
                  {weekdays[date.getDay()]} · </>}{ayahCount(items.length)}</span>
              </span>
              <ChevronDown size={19} />
            </summary>
            <div className="bm-bundle">
              {items.map(entry => <BookmarkRow key={entry.key} entry={entry} onOpen={onOpen}
                onRemove={() => remove(entry.key)} />)}
            </div>
          </details>
        ))}
      </div>
    </main>
  );
}
