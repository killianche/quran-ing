import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { feedback, hasVibration, VibrationIcon } from '../components/CounterVibration';
import { TasbihScene } from '../components/TasbihScene';
import { ChevronLeft } from '../components/icons';
import { syncStatusBarToTheme } from '../lib/nativeStatusBar';
import type { Theme } from '../hooks/useTheme';
import { TasbihLookSheet } from '../components/TasbihLookSheet';
import { isNatureLook, isJewelLook, lookLabels, insidePad, isTap, loadTasbih, storageKey, type TouchStart } from '../lib/tasbih';
import '../styles/azkar.css';

export default function TasbihScreen({ onBack, theme }: { onBack: () => void; theme: Theme }) {
  const [state, setState] = useState(loadTasbih);
  const { count, vibration, look } = state;
  useEffect(() => {
    void syncStatusBarToTheme(look === 'jade' || look === 'ink' || look === 'pearl' ? 'light' : 'dark');
  }, [look]);
  useEffect(() => () => { void syncStatusBarToTheme(theme); }, [theme]);
  const [undo, setUndo] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const start = useRef<TouchStart | null>(null);
  const point = useRef<{x:number;y:number} | null>(null);
  const ripple = useRef<HTMLSpanElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      setUnsaved(false);
    } catch { setUnsaved(true); }
  }, [state]);

  // Второй палец отменяет жест, даже если он коснулся края вне кнопки.
  useEffect(() => {
    const cancel = () => { start.current = null; };
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  function increment(tap: {x:number;y:number} | null = null) {
    point.current = tap;
    if (count >= Number.MAX_SAFE_INTEGER) return;
    setUndo(false);
    setState(s => ({ ...s, count: Math.min(Number.MAX_SAFE_INTEGER, s.count + 1) }));
    if (vibration) feedback();
  }

  function inside(e: PointerEvent<HTMLButtonElement>) {
    return insidePad(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect(), innerWidth, innerHeight);
  }
  function begin(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0 || !inside(e)) return;
    start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function track(e: PointerEvent<HTMLButtonElement>) {
    const p = start.current;
    if (!p || p.id !== e.pointerId) return;
    if (!inside(e) || !isTap(p, e.clientX, e.clientY, e.timeStamp)) {
      start.current = null;
    } else if (e.type === 'pointerup') {
      start.current = null;
      const ring = ripple.current;
      if (ring && count < Number.MAX_SAFE_INTEGER && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const bounds = e.currentTarget.getBoundingClientRect();
        ring.style.left = e.clientX - bounds.left + 'px';
        ring.style.top = e.clientY - bounds.top + 'px';
        ring.getAnimations().forEach(animation => animation.cancel());
        ring.animate([
          { opacity: 0.7, transform: 'translate(-50%, -50%) scale(.25)' },
          { opacity: 0, transform: 'translate(-50%, -50%) scale(1)' },
        ], { duration: 480, easing: 'ease-out' });
      }
      increment({x:e.clientX, y:e.clientY});
    }
  }

  return (
    <main className="tasbih" data-look={look} data-jewel={isJewelLook(look) || undefined} data-nature={isNatureLook(look) || undefined}>
      <TasbihScene key={look} count={count} look={look} undo={undo} point={point} />
      <header className="tasbih-head">
        <button aria-label="Назад" onClick={onBack}><ChevronLeft size={22} /></button>
        <h1>Тасбих</h1>
        {hasVibration &&
          <button aria-label="Вибрация" aria-pressed={vibration} onClick={() => {
            setState(s => ({ ...s, vibration: !s.vibration }));
            if (!vibration) feedback();
          }}>
            <VibrationIcon enabled={vibration} />
          </button>}
      </header>
      <button className="tasbih-pad" aria-label={count + ", добавить одно повторение"}
        onPointerDown={begin} onPointerMove={track} onPointerUp={track}
        onPointerCancel={() => { start.current = null; }}
        onLostPointerCapture={() => { start.current = null; }}
        onContextMenu={e => e.preventDefault()}
        onKeyDown={e => { if (e.repeat) e.preventDefault(); }}
        onClick={e => { if (e.detail === 0) increment(); }}>
        {isJewelLook(look) && <span ref={ripple} className="tasbih-ripple" aria-hidden />}
        <span className="az-digits" data-undo={undo} key={count} aria-hidden
          style={{ fontSize: 'min(30vw, 14svh, ' + 135 / String(count).length + 'vw)' }}>{count}</span>
      </button>
      <span role="status" className="az-sr">{lookLabels[look]}, {count}</span>
      {unsaved && <small role="alert">Не удалось сохранить счёт на устройстве</small>}
      <div className="az-corrections">
        <button className="tasbih-look" aria-label="Выбрать оформление" aria-haspopup="dialog"
          onClick={() => picker.current?.showModal()}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
            <rect x="2" y="3" width="20" height="18" rx="5" />
            <circle cx="8" cy="9" r="2" />
            <path d="m3 18 5-4 3 2 5-6 6 7" />
          </svg>
        </button>
        <button className="tasbih-reset" aria-label="Сбросить счёт" disabled={!count} onClick={() => dialog.current?.showModal()}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 5v6h6M3.4 11a9 9 0 1 1 2.1 7" />
          </svg>
        </button>
        <button disabled={!count} aria-label="Убавить на один"
          onClick={() => {
            setUndo(true);
            setState(s => ({ ...s, count: Math.max(0, s.count - 1) }));
            if (vibration) feedback();
          }}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M4 12h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
        </button>
      </div>
      <TasbihLookSheet dialog={picker} selected={look} onSelect={next => {
        setState(s => ({ ...s, look: next }));
      }} />
      <dialog ref={dialog} aria-labelledby="tasbih-reset">
        <h2 id="tasbih-reset">Обнулить счёт?</h2>
        <p>Сейчас на счётчике {count}.</p>
        <form method="dialog">
          <button>Отмена</button>
          <button onClick={() => { setUndo(false); setState(s => ({ ...s, count: 0 })); }}>Обнулить</button>
        </form>
      </dialog>
    </main>
  );
}
