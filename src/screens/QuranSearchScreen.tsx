import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Clock, Close, Search } from '../components/icons';
import { SURAH_BY_NUMBER } from '../content/surahs';
import { useQuranSources } from '../content/quran-sources-lazy';
import { searchQuran, snippet, visibleSearchLangs, warmSearchIndex, type AyahHit } from '../lib/search';
import '../styles/quran-search.css';

const RECENT_KEY = 'quran.search.recent';
const FIRST_PAGE = 3;
const PAGE = 20;
const initialLimits = { exact: FIRST_PAGE, forms: 0, partial: 0 };
type Group = keyof typeof initialLimits;
export type SearchPosition = {
  query: string;
  scroll: number;
  limits: typeof initialLimits;
  surahLimit: number;
};

type Props = {
  initial: SearchPosition | null;
  onCancel: () => void;
  onOpen: (number: number, ayah: number | undefined, position: SearchPosition) => void;
};

function readHistory(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    if (Array.isArray(value)) return value.filter(x => typeof x === 'string').slice(0, 8);
  } catch { /* При недоступном хранилище поиск остаётся рабочим. */ }
  return [];
}

function count(n: number) {
  const last = n % 10;
  const word = n % 100 >= 11 && n % 100 <= 14 ? 'аятов'
    : last === 1 ? 'аят' : last >= 2 && last <= 4 ? 'аята' : 'аятов';
  return n + ' ' + word;
}

function AyahRow({ hit, open }: { hit: AyahHit; open: () => void }) {
  const text = snippet(hit, 42);
  // Убираем обрывки соседних предложений на краях фрагмента.
  const before = text.before.replace(/^….*[.!?]\s+(?=\S)/u, '');
  const after = text.after.replace(/^([^.!?]*[.!?])\s+.*…$/u, '$1');
  return (
    <button className="qs-hit" onClick={open}>
      <span className="qs-ref">
        <b>{hit.surahTitle}</b><bdi dir="ltr">{hit.surah}:{hit.ayah}</bdi>
        <ChevronRight size={16} />
      </span>
      <span className="qs-text" lang={hit.lang} dir={hit.lang === 'ar' ? 'rtl' : 'ltr'}>
        {before}<mark>{text.match}</mark>{after}
      </span>
    </button>
  );
}

export function QuranSearchScreen({ initial, onOpen, onCancel }: Props) {
  const [query, setQuery] = useState(initial?.query ?? '');
  const [recent, setRecent] = useState(readHistory);
  const [limits, setLimits] = useState(initial?.limits ?? initialLimits);
  const [surahLimit, setSurahLimit] = useState(initial?.surahLimit ?? 3);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLElement>(null);
  const sources = useQuranSources();
  const deferred = useDeferredValue(query.trim());
  const results = useMemo(() => searchQuran(deferred, visibleSearchLangs()), [deferred, sources]);

  useLayoutEffect(() => {
    const panel = screen.current!;
    const viewport = window.visualViewport;
    function resize() {
      if (!viewport) return;
      panel.style.height = viewport.height + 'px';
      panel.style.top = viewport.offsetTop + 'px';
    }
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    if (initial) list.current!.scrollTop = initial.scroll;
    else input.current?.focus({ preventScroll: true });
    return () => {
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
    };
  }, [initial]);

  useEffect(() => { warmSearchIndex(); }, []);

  function change(value: string) {
    setQuery(value);
    setLimits(initialLimits);
    setSurahLimit(3);
    list.current!.scrollTop = 0;
  }

  function save(items: string[]) {
    setRecent(items);
    try {
      if (items.length) localStorage.setItem(RECENT_KEY, JSON.stringify(items));
      else localStorage.removeItem(RECENT_KEY);
    } catch { /* Без хранилища сохраняем только на этом экране. */ }
  }

  function remember() {
    const q = query.trim();
    if (q) save([q, ...recent.filter(r => r.toLowerCase() !== q.toLowerCase())].slice(0, 8));
  }

  function open(number: number, ayah?: number) {
    remember();
    onOpen(number, ayah, { query, scroll: list.current!.scrollTop, limits, surahLimit });
  }

  function group(key: Group, title: string) {
    const hits = results[key];
    if (!hits.length) return null;
    const n = limits[key];
    const more = hits.length - n;
    const expand = (size: number) => setLimits(prev => ({ ...prev, [key]: size }));
    return (
      <section className="qs-group">
        {key === 'exact'
          ? <div className="qs-title"><h2>{title}</h2><span>{count(hits.length)}</span></div>
          : <button className="qs-expand" aria-expanded={n > 0} onClick={() => expand(n ? 0 : FIRST_PAGE)}>
              {title}<span>{count(hits.length)}</span><ChevronDown size={18} />
            </button>}
        {hits.slice(0, n).map(h =>
          <AyahRow key={h.surah + ':' + h.ayah} hit={h} open={() => open(h.surah, h.ayah)} />)}
        {n > 0 && more > 0 && (
          <button className="qs-more" onClick={() => expand(n + PAGE)}>
            Ещё {count(Math.min(more, PAGE))}<ChevronDown size={18} />
          </button>
        )}
      </section>
    );
  }

  const { surahs, address, invalidAddress, exact, forms, partial, notReady, tooShort } = results;
  const pending = query.trim() !== deferred;
  return (
    <main className="qs-screen" ref={screen} onKeyDown={e => {
      if (e.key === 'Escape' && !e.nativeEvent.isComposing) onCancel();
    }}>
      <form className="qs-bar" role="search" onSubmit={e => {
        e.preventDefault();
        remember();
        input.current?.blur();
      }}>
        <div className="qs-field">
          <Search size={21} />
          <input ref={input} value={query} dir="auto" enterKeyHint="search"
            aria-label="Поиск" placeholder="Сура, аят или слово" maxLength={200}
            autoComplete="off" autoCapitalize="none" spellCheck={false}
            onChange={e => change(e.currentTarget.value)} />
          {query && (
            <button type="button" className="qs-clear" aria-label="Очистить запрос"
              onClick={() => { change(''); input.current?.focus({ preventScroll: true }); }}>
              <Close size={18} />
            </button>
          )}
        </div>
        <button type="button" className="qs-cancel" onClick={onCancel}>Отмена</button>
      </form>
      <div className="qs-results" ref={list} aria-busy={pending || !!notReady}>
        <div className="qs-content">
          {!query.trim() ? (
            recent.length ? <>
              <div className="qs-title">
                <h2>Недавние запросы</h2>
                <button onClick={() => save([])}>Очистить</button>
              </div>
              {recent.map(q => (
                <button key={q} className="qs-recent" onClick={() => {
                  change(q);
                  input.current?.focus({ preventScroll: true });
                }}>
                  <Clock size={20} /><bdi>{q}</bdi><ArrowRight size={19} />
                </button>
              ))}
            </> : <p className="qs-note">Введите название суры, номер аята или слово. Например, «Аль-Бакара», «2:255» или «свет».</p>
          ) : !pending && <>
            {address && (
              <button className="qs-hit" onClick={() => open(address.surah, address.ayah)}>
                <span className="qs-ref"><b>{SURAH_BY_NUMBER[address.surah].transliteration}</b>
                  <bdi dir="ltr">{address.surah}:{address.ayah}</bdi><ChevronRight size={18} /></span>
                <span className="qs-text">Перейти к аяту {address.ayah}</span>
              </button>
            )}
            {surahs.length > 0 && <section>
              <div className="qs-title"><h2>{surahs.length === 1 ? 'Перейти к суре' : 'Суры'}</h2></div>
              {surahs.slice(0, surahLimit).map(s =>
                <button className="qs-cover" key={s.number} onClick={() => open(s.number)}>
                  <span className="qs-number">Сура {s.number}</span>
                  <span className="qs-name"><b>{s.transliteration}</b>{s.russian} · {count(s.ayahs)}</span>
                  <span lang="ar" dir="rtl">{s.arabic}</span><ChevronRight size={18} />
                </button>)}
              {surahs.length > surahLimit && <button className="qs-more" onClick={() => setSurahLimit(surahLimit + 5)}>
                Ещё суры <ChevronDown size={18} />
              </button>}
            </section>}
            <div role="status" className="qs-note">
              {invalidAddress ? 'Проверьте номер суры или аята.' : notReady ? 'Готовим текст…'
                : address || surahs.length || exact.length ? null
                : tooShort ? 'Введите хотя бы три буквы для поиска по переводу.'
                : forms.length || partial.length ? 'Точных совпадений нет.' : 'Ничего не найдено. Проверьте написание.'}
            </div>
            {group('exact', 'Точные совпадения')}
            {group('forms', 'Другие формы слова')}
            {group('partial', 'Внутри других слов')}
          </>}
        </div>
      </div>
    </main>
  );
}
