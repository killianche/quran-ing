import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Close, Search } from '../components/icons';
import { LargeTitleHeader } from '../components/ScreenHeader';
import { SectionTabs, useSectionSwipe } from '../components/SectionTabs';
import type { TabFrame } from '../components/TabPager';
import { ask, feed, inbox, loadVoice, randomId, type Answer } from '../lib/questions';
import { useAudioActions, useAudioState } from '../hooks/AudioProvider';
import { pausePodcast, usePodcastActive } from '../lib/podcastPlayer';
import '../styles/questions.css';

const sections = [{ id: 'all', label: 'Все ответы' }, { id: 'mine', label: 'Мои вопросы' }] as const;
type Section = typeof sections[number]['id'];
const date = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' });
const normalize = (value: string) => value.toLowerCase().replace(/ё/g, 'е').trim();

function VoiceReply({ id, mine, label }: { id: number; mine: boolean; label: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const { pause } = useAudioActions();
  const { audioState } = useAudioState();
  const podcast = usePodcastActive();
  useEffect(() => {
    const player = audio.current;
    return () => {
      player?.pause();
      if (player?.src) URL.revokeObjectURL(player.src);
    };
  }, []);
  const play = async () => {
    const player = audio.current;
    if (!player) return;
    setState('loading');
    try {
      const clip = await loadVoice(id, mine);
      if (!player.isConnected) return;
      if (player.src) URL.revokeObjectURL(player.src);
      player.src = URL.createObjectURL(clip);
      setState('ready');
      player.focus();
      await player.play().catch(() => { /* iOS can require a tap on the native player. */ });
    } catch {
      if (player.isConnected) setState('error');
    }
  };
  return <div className="qa-voice">
    {state !== 'ready' && <button type="button" disabled={state === 'loading'} onClick={play}>
      <span aria-hidden="true">▶</span>{state === 'loading' ? 'Загружаем…' : state === 'error' ?
        'Повторить загрузку' : 'Слушать голосовой ответ' + label.slice('Голосовой ответ'.length)}
    </button>}
    {state === 'error' && <p role="alert">Не удалось открыть запись.</p>}
    <audio ref={audio} controls controlsList="nodownload" hidden={state !== 'ready'} aria-label={label}
      onError={() => setState('error')} onPlay={e => {
        if (podcast) pausePodcast();
        if (audioState === 'playing' || audioState === 'loading') pause();
        document.querySelectorAll<HTMLAudioElement>('.qa-voice audio').forEach(a => {
          if (a !== e.currentTarget) a.pause();
        });
      }} />
  </div>;
}

function Entry({ item, mine, active }: { item: Answer; mine: boolean; active: boolean }) {
  const [open, expand] = useState(false);
  const id = useId();
  const replies = item.replies?.length ? item.replies : item.answer ? [{ answer: item.answer, signature: item.signature, voiceId: undefined }] : [];
  const stamp = new Date(item.published ?? (item.created ?? 0) * 1000);
  return <article className="qa-entry">
    <div className="qa-meta"><span>{item.topic}</span><time dateTime={stamp.toISOString()}>{date.format(stamp)}</time></div>
    {replies.length ? <>
      <h2><button type="button" aria-expanded={open} aria-controls={id} onClick={() => expand(!open)}>
        <span>{item.question}</span><ChevronDown size={18} />
      </button></h2>
      <p className="qa-sign" hidden={open}>{replies.length > 1 ? replies.length + ' · ' : ''}{replies.map(reply => reply.signature).join(', ')}</p>
      <div hidden={!open} id={id}>{replies.map((reply, index) =>
        <div key={reply.voiceId ? `voice-${reply.voiceId}` : index} className="qa-reply">
          <strong className="qa-sign">{reply.signature}</strong>
          {reply.voiceId && open && active ?
            <VoiceReply id={reply.voiceId} mine={mine} label={reply.answer} /> :
            <p className="qa-answer">{reply.answer}</p>}
        </div>)}</div>
    </> : <>
      <h2>{item.question}</h2>
      <p className="qa-sign">№{item.id} · {item.closed ? 'Закрыт без ответа' : item.taken ? 'Шейх готовит ответ' : 'Ожидает ответа'}</p>
    </>}
  </article>;
}

export default function Questions({ active, frame }: { active: boolean; frame: TabFrame | null }) {
  const [section, select] = useState<Section>('all');
  const [published, setFeed] = useState<Answer[]>();
  const [personal, setMine] = useState<Answer[]>();
  const [topics, setTopics] = useState<string[]>([]);
  const [search, find] = useState(false);
  const [query, type] = useState('');
  const [filter, choose] = useState('');
  const [writing, compose] = useState(false);
  const [topic, assign] = useState('');
  const [text, write] = useState('');
  const [busy, sending] = useState(false);
  const [notice, notify] = useState('');
  const [error, fail] = useState('');
  const [problem, warn] = useState('');
  const [revision, reload] = useState(0);
  const pending = useRef<{ body: string; requestId: string }>();
  const panelId = useId();
  const action = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const topicInput = useRef<HTMLSelectElement>(null);
  const mine = section === 'mine';
  const top = () => frame?.scroller.scrollTo({ top: 0 });
  const tabs = { items: sections, selected: section, change: (next: Section) => {
    select(next); type(''); choose(''); notify(''); top();
  } };
  const swipe = useSectionSwipe(tabs, active && !writing);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let refreshing = false;
    const update = async () => {
      if (cancelled || refreshing || document.hidden) return;
      refreshing = true;
      try {
        if (mine && !writing) {
          const data = await inbox();
          if (!cancelled) setMine(data);
        } else {
          const data = await feed();
          if (!cancelled) { setFeed(data.items); setTopics(data.topics); }
        }
        if (!cancelled) fail('');
      } catch (e) {
        if (!cancelled) fail((e as Error).message);
      } finally {
        refreshing = false;
      }
    };
    void update();
    const timer = window.setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('online', update);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('online', update);
    };
  }, [active, mine, revision, writing]);

  const closeForm = () => {
    if (busy) return;
    compose(false); warn(''); top();
    requestAnimationFrame(() => action.current?.focus({ preventScroll: true }));
  };
  const items = mine ? personal : published;
  const available = topics.filter(t => t === filter || published?.some(item => item.topic === t));
  const words = normalize(query).split(/\s+/);
  const results = items?.filter(item => {
    if (filter && item.topic !== filter) return false;
    const haystack = normalize([item.question,item.answer,item.signature,item.topic,...(item.replies ?? []).flatMap(reply => [reply.answer,reply.signature])].join(' '));
    return words.every(word => haystack.includes(word));
  });
  const send = async () => {
    if (busy || !topic || text.trim().length < 8) return;
    sending(true); warn('');
    try {
      const body = JSON.stringify([topic,text.trim()]);
      if (pending.current?.body !== body) pending.current = { body, requestId: randomId() };
      const result = await ask(topic, text.trim(), pending.current.requestId);
      pending.current = undefined;
      write(''); assign(''); compose(false); find(false); tabs.change('mine');
      notify('Вопрос №' + result.id + ' отправлен. Ответ появится здесь.');
      reload(n => n + 1);
    } catch (e) { warn((e as Error).message); }
    finally { sending(false); }
  };

  return <main className="qa" {...swipe} onKeyDown={e => {
    if (e.key === 'Escape') {
      if (writing) closeForm();
      else { find(false); type(''); }
    }
  }}>
    <div className="qa-wrap">
      <LargeTitleHeader title={writing ? 'Задать вопрос' : 'Вопрос-ответ'} active={active} frame={frame}
        actions={writing ? [{ key: 'close', label: 'Закрыть форму', icon: <Close />, onClick: closeForm }] :
          [{ key: 'search', label: search ? 'Закрыть поиск' : 'Поиск по вопросам', icon: search ? <Close /> : <Search />,
            onClick: () => { find(!search); type(''); if (!search) requestAnimationFrame(() => input.current?.focus()); } }]} />
      {error && <div className="qa-warning" role="alert">{error}
        <button onClick={() => reload(n => n+1)}>Повторить</button></div>}
      {writing ? <form onSubmit={e => { e.preventDefault(); void send(); }}>
        <label htmlFor={panelId + '-topic'}>Тема</label>
        <select id={panelId + '-topic'} ref={topicInput} className="qa-search" value={topic} required
          disabled={busy || !topics.length} onChange={e => assign(e.target.value)}>
          <option value="" disabled>Выберите тему</option>
          {topics.map(t => <option key={t}>{t}</option>)}
        </select>
        <label htmlFor={panelId + '-question'}>Ваш вопрос</label>
        <div className="qa-field">
          <textarea id={panelId + '-question'} required minLength={8} maxLength={1200} rows={5}
            aria-describedby={panelId + '-privacy'} value={text} disabled={busy} onChange={e => write(e.target.value)}
            placeholder="Опишите ситуацию без имён и контактов" />
          <span>От 8 символов · {text.length} / 1200</span>
        </div>
        <p className="qa-note" id={panelId + '-privacy'}>Вопрос увидят редактор и шейхи. Личный ответ появится в «Моих вопросах» на этом устройстве. Публикация возможна только анонимно.</p>
        {problem && <p role="alert" className="qa-warning">{problem}</p>}
        <button className="qa-primary" disabled={!topic || text.trim().length < 8 || busy}>
          {busy ? 'Отправляем…' : 'Отправить вопрос'}
        </button>
      </form> : <>
        <SectionTabs {...tabs} label="Вопросы и ответы" panelId={panelId} />
        <div id={panelId} role="tabpanel" aria-labelledby={panelId + '-' + section} tabIndex={-1}>
          {search && <input ref={input} className="qa-search" type="search" aria-label="Поиск по вопросам" placeholder="Вопрос, ответ или шейх"
            value={query} onChange={e => type(e.target.value)} />}
          {!mine && available.length > 0 && <div className="qa-topics" role="group" aria-label="Темы">
            {['',...available].map(t => <button key={t} aria-pressed={filter===t} onClick={e => {
              choose(t);
              e.currentTarget.scrollIntoView({ block:'nearest', inline:'nearest' });
            }}>{t || 'Все'}</button>)}
          </div>}
          {notice && <p className="qa-note" role="status">{notice}</p>}
          {mine && !notice && <p className="qa-note">Только ваши вопросы с этого устройства. После очистки данных приложения доступ к ним пропадёт.</p>}
          {!items && !error && <p role="status" className="qa-note">Загружаем…</p>}
          {results && results.length > 4 && <button className="qa-end" onClick={() => {
            const scroller = frame?.scroller;
            scroller?.scrollTo({ top:scroller.scrollHeight });
            scroller?.querySelector<HTMLButtonElement>('.qa-entry:last-of-type button')?.focus({ preventScroll:true });
          }}>К новым ↓</button>}
          {results?.map(item => <Entry key={section + item.id} item={item} mine={mine} active={active} />)}
          {results?.length === 0 && !error && !notice && <div className="qa-empty">
            <h2>{query || filter ? 'Ничего не найдено' : mine ? 'Вы ещё не задавали вопросов' : 'Здесь появятся ответы шейхов'}</h2>
            <p>{filter || query ? 'Выберите другую тему или измените запрос.' : 'Выберите тему и задайте свой вопрос без имени.'}</p>
          </div>}
        </div>
      </>}
    </div>
    {!writing && <div className="qa-dock">
      <button className="qa-primary" ref={action} onClick={() => {
        compose(true); top(); if (!text) assign(filter);
        requestAnimationFrame(() => topicInput.current?.focus({preventScroll:true}));
      }}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
          <path d="M3 21l5-1 13-13a2.8 2.8 0 0 0-4-4L4 16l-1 5Zm11-15 4 4M11 21h10" />
        </svg>{text ? 'Продолжить вопрос' : 'Задать вопрос'}
      </button>
    </div>}
  </main>;
}
