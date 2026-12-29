import { createContext, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, Microphone } from './icons';
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe';
import '../styles/dusk.css';

export const InPlayer = createContext(false);
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Keep the outgoing page mounted only while the selected mode animates in.
export function PlayerMode({ podcast, active, onSwitch, quran, lectures }: {
  podcast: boolean;
  active: boolean;
  onSwitch: (next: boolean) => void;
  quran: ReactNode;
  lectures: ReactNode;
}) {
  const modes = useRef<HTMLDivElement>(null);
  const [moving, setMoving] = useState(false);
  const timer = useRef<number>();
  const swipe = useHorizontalSwipe(active, Number(podcast), direction => select(direction === 1));

  function finish() {
    window.clearTimeout(timer.current);
    setMoving(false);
  }

  function select(next: boolean) {
    if (next === podcast || !active) return;
    modes.current?.querySelectorAll('button')[Number(next)]?.focus({ preventScroll: true });
    if (!reducedMotion()) {
      setMoving(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(finish, 360);
    }
    onSwitch(next);
  }

  useLayoutEffect(() => {
    if (!active) finish();
    return () => window.clearTimeout(timer.current);
  }, [active]);

  return (
    <InPlayer.Provider value>
      <div className="dusk" data-lectures={podcast} {...swipe}>
        <div className="dusk-switch" ref={modes} role="group" aria-label="Режим плеера">
          <span className="dusk-thumb" aria-hidden="true" />
          <button aria-pressed={!podcast} onClick={() => select(false)}><BookOpen size={18} /> Коран</button>
          <button aria-pressed={podcast} onClick={() => select(true)}><Microphone size={18} /> Лекции</button>
        </div>
        <div className="dusk-window">
          <div className="dusk-strip" onTransitionEnd={e => {
            if (e.target === e.currentTarget && e.propertyName === 'transform') finish();
          }}>
            {[quran, lectures].map((page, i) => {
              const hidden = i !== Number(podcast);
              return (
                <div key={i} className="dusk-page" aria-hidden={hidden} {...(hidden ? { inert: '' } : {})}>
                  {(!hidden || moving) && <Suspense fallback={null}>{page}</Suspense>}
                </div>
              );
            })}
          </div>
        </div>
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
              fill={i < levels.length * played ? 'var(--gold)' : 'var(--wave-rest)'} />;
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
