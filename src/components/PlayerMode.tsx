import { createContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, Microphone } from './icons';
import { startPlayerSwipe, keepPlayerSwipe, changePlayer, type Start } from '../lib/playerSwipe';
import '../styles/dusk.css';

export const InPlayer = createContext(false);

// One persistent switch. A swipe changes the view only, never the audio owner.
export function PlayerMode({ podcast, active, onSwitch, children }: {
  podcast: boolean;
  active: boolean;
  onSwitch: (next: boolean) => void;
  children: ReactNode;
}) {
  const start = useRef<Start | null>(null);
  const modes = useRef<HTMLDivElement>(null);
  const suppress = useRef(0);
  const blocked = () => !active || document.hidden || document.querySelector('[data-reading-sheet],dialog[open],[aria-modal=true]');
  const cancel = () => { start.current = null; };
  useLayoutEffect(() => {
    cancel();
    if (!active) return;
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
    };
  }, [active, podcast]);
  function select(next: boolean) {
    cancel();
    if (next === podcast || blocked()) return;
    modes.current?.querySelectorAll('button')[Number(next)]?.focus({ preventScroll: true });
    onSwitch(next);
  }
  return (
    <InPlayer.Provider value>
      <div className="dusk" data-lectures={podcast}
        onTouchStart={e => {
          cancel();
          suppress.current = 0;
          const target = e.target as Element;
          if (blocked() || e.touches.length !== 1 || !e.currentTarget.contains(target) ||
              target.closest('button,input,select,a,textarea,[role=slider],.dusk-track,.dusk-switch,[data-reading-sheet]')) return;
          start.current = startPlayerSwipe(e.touches[0], window.innerWidth);
        }}
        onTouchMove={e => {
          if (start.current && (e.touches.length !== 1 || !keepPlayerSwipe(start.current, e.touches[0]))) cancel();
        }}
        onTouchCancel={cancel}
        onTouchEnd={e => {
          const origin = start.current;
          cancel();
          if (!origin || e.touches.length || e.changedTouches.length !== 1 || blocked()) return;
          if (changePlayer(origin, e.changedTouches[0], podcast)) {
            suppress.current = performance.now() + 350;
            select(!podcast);
          }
        }}
        onClickCapture={e => {
          if (e.detail && performance.now() < suppress.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
      >
        <div className="dusk-switch" ref={modes} role="group" aria-label="Режим плеера">
          <button aria-pressed={!podcast} onClick={() => select(false)}><BookOpen size={18} /> Коран</button>
          <button aria-pressed={podcast} onClick={() => select(true)}><Microphone size={18} /> Лекции</button>
        </div>
        {children}
      </div>
    </InPlayer.Provider>
  );
}

export function Track({ value, min = 0, max, wave, label, text, onSeek, children }: {
  value: number; min?: number; max: number; wave?: number[]; label: string; text: string;
  onSeek?: (position: number) => void; children: ReactNode;
}) {
  // A scrub should trigger one audio seek, not start a new ayah on each pixel.
  const pointer = useRef<number | null>(null);
  const [draft, setDraft] = useState<number>();
  const current = draft ?? value;
  const count = min ? Math.min(100, Math.max(1, Math.round(max))) : 84;
  const levels = wave?.length ? wave : Array.from({ length: count }, (_, i) => i % 5 ? 4 : 7);
  const played = max > 0 ? Math.min(1, current / max) : 0;
  return (
    <div className="dusk-track">
      <div className="dusk-wave">
        <svg aria-hidden="true" viewBox={'0 0 ' + levels.length * 4 + ' 32'} preserveAspectRatio="none">
          {levels.map((level, i) => {
            const h = Math.min(15, Math.max(1, Math.abs(level) * 1.36));
            return <rect key={i} x={i * 4 + 1} width="2" rx="1" y={16-h} height={2*h}
              fill={i < levels.length * played ? '#ffda9a' : '#68868e'} />;
          })}
        </svg>
        <input type="range" aria-label={label} aria-valuetext={text}
          min={min} max={max || min} step={min ? 1 : 0.1} disabled={!onSeek || max <= min}
          value={Math.min(max || min, Math.max(current, min))}
          onPointerDown={e => {
            if (!e.isPrimary) return;
            pointer.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onChange={e => {
            if (pointer.current === null) onSeek?.(e.target.valueAsNumber);
            else setDraft(e.target.valueAsNumber);
          }}
          onPointerUp={e => {
            if (pointer.current !== e.pointerId) return;
            pointer.current = null;
            if (e.currentTarget.valueAsNumber !== value) onSeek?.(e.currentTarget.valueAsNumber);
            setDraft(undefined);
          }}
          onLostPointerCapture={() => { pointer.current = null; setDraft(undefined); }}
        />
      </div>
      <div className="dusk-time">{children}</div>
    </div>
  );
}
