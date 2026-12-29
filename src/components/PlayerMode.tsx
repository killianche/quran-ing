import { createContext, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { LargeTitleHeader } from './ScreenHeader';
import type { TabFrame } from './TabPager';
import { BookOpen, Microphone } from './icons';
import { startPlayerSwipe, keepPlayerSwipe, changePlayer, type Start } from '../lib/playerSwipe';
import '../styles/dusk.css';

export const InPlayer = createContext(false);
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Drag = Start & { offset?: number; lastX: number; lastTime: number; speed: number };

// The two slots have fixed positions. Only mount the neighbouring view while
// crossing between them. Neither dragging nor cancelling changes playback.
export function PlayerMode({ frame, podcast, active, onSwitch, quran, lectures }: {
  frame: TabFrame | null;
  podcast: boolean;
  active: boolean;
  onSwitch: (next: boolean) => void;
  quran: ReactNode;
  lectures: ReactNode;
}) {
  const start = useRef<Drag | null>(null);
  const modes = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const suppress = useRef(0);
  const [moving, setMoving] = useState(false);
  const timer = useRef<number>();
  const blocked = () => !active || document.hidden || document.querySelector('[data-reading-sheet],dialog[open],[aria-modal=true]');

  function finish() {
    window.clearTimeout(timer.current);
    setMoving(false);
  }

  function settle(speed = 0) {
    const el = strip.current;
    start.current = null;
    if (!el) return;
    const instant = !active || document.hidden || reducedMotion();
    // A direct manipulation takes over from the computed position, including
    // when a new gesture interrupts the preceding transition.
    el.style.transitionDuration = instant ? '0ms' : speed ? Math.max(160, 290 - speed * 80) + 'ms' : '';
    el.style.transform = '';
    if (thumb.current) {
      thumb.current.style.transitionDuration = el.style.transitionDuration;
      thumb.current.style.transform = '';
      modes.current?.removeAttribute('data-preview');
    }
    if (instant) return finish();
    setMoving(true);
    window.clearTimeout(timer.current);
    // transitionend isn't emitted when no distance remains or the app hides.
    timer.current = window.setTimeout(finish, 360);
  }

  function cancel() {
    if (start.current?.offset != null) settle();
    else start.current = null;
  }

  function select(next: boolean, speed = 0) {
    if (next === podcast || blocked()) return cancel();
    modes.current?.querySelectorAll('button')[Number(next)]?.focus({ preventScroll: true });
    settle(speed);
    onSwitch(next);
  }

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
  useLayoutEffect(() => {
    if (!active) {
      cancel();
      finish();
    }
    return () => window.clearTimeout(timer.current);
  }, [active]);

  return (
    <InPlayer.Provider value>
      <div className="dusk" data-lectures={podcast}
        onTouchStart={e => {
          cancel();
          suppress.current = 0;
          const target = e.target as Element;
          if (blocked() || e.touches.length !== 1 || !e.currentTarget.contains(target) ||
              target.closest('button,input,select,a,textarea,[role=slider],.dusk-track,.dusk-switch,[data-reading-sheet]')) return;
          const point = startPlayerSwipe(e.touches[0], window.innerWidth);
          if (point) start.current = { ...point, lastX: point.x, lastTime: e.timeStamp, speed: 0 };
        }}
        onTouchMove={e => {
          const drag = start.current;
          if (!drag) return;
          const p = e.touches[0];
          if (e.touches.length !== 1 || !keepPlayerSwipe(drag, p) || blocked()) return cancel();
          const dx = p.clientX - drag.x;
          if (reducedMotion() || (drag.offset == null && Math.abs(dx) < Math.max(6, Math.abs(p.clientY - drag.y) * 1.2))) return;
          const el = strip.current!;
          const indicator = thumb.current!;
          if (drag.offset == null) {
            window.clearTimeout(timer.current);
            drag.offset = new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
            el.style.transitionDuration = indicator.style.transitionDuration = '0ms';
            setMoving(true);
          }
          const x = drag.offset + dx;
          const width = el.clientWidth;
          const edge = Math.min(0, Math.max(-width, x));
          const preview = edge < -width / 2 ? 'lectures' : 'quran';
          if (modes.current?.dataset.preview !== preview) modes.current!.dataset.preview = preview;
          indicator.style.transform = `translate3d(${-100 * edge / width}%, 0, 0)`;
          el.style.transform = `translate3d(${edge + (x - edge) * 0.12}px,0,0)`;
          drag.speed = Math.abs(p.clientX - drag.lastX) / Math.max(1, e.timeStamp - drag.lastTime);
          drag.lastX = p.clientX;
          drag.lastTime = e.timeStamp;
        }}
        onTouchCancel={cancel}
        onTouchEnd={e => {
          const origin = start.current;
          if (!origin || e.touches.length || e.changedTouches.length !== 1 || blocked()) return cancel();
          if (!changePlayer(origin, e.changedTouches[0], podcast)) return cancel();
          suppress.current = performance.now() + 350;
          select(!podcast, e.timeStamp - origin.lastTime < 90 ? origin.speed : 0);
        }}
        onClickCapture={e => {
          if (e.detail && performance.now() < suppress.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
      >
        <LargeTitleHeader title="Плеер" active={active} frame={frame} />
        <div className="dusk-switch" ref={modes} role="group" aria-label="Режим плеера">
          <span className="dusk-thumb" ref={thumb} aria-hidden="true" />
          <button aria-pressed={!podcast} onClick={() => select(false)}><BookOpen size={18} /> Коран</button>
          <button aria-pressed={podcast} onClick={() => select(true)}><Microphone size={18} /> Лекции</button>
        </div>
        <div className="dusk-window">
          <div ref={strip} className="dusk-strip" onTransitionEnd={e => {
            if (e.target === e.currentTarget && !start.current) finish();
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
