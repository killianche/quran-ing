import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { SURAH_BY_NUMBER } from '../content/surahs';
import { ChevronDown } from './icons';
import { ayahWord } from './SurahPickerSheet';
import '../styles/surah-navigation.css';

const threshold = 72;

export function SurahPull({ current, onPick, onList }: {
  current: number;
  onPick: (number: number) => void;
  onList: () => void;
}) {
  const next = SURAH_BY_NUMBER[current + 1];
  const drag = useRef<{id: number; x: number; y: number} | null>(null);
  const moved = useRef(false);
  const pendingTap = useRef<number | undefined>(undefined);
  const cancelTap = () => window.clearTimeout(pendingTap.current);
  useEffect(() => cancelTap, [current]);
  const [ready, setReady] = useState(false);
  const open = () => next ? onPick(next.number) : onList();

  function move(e: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return false;
    const dx = Math.abs(e.clientX - start.x);
    const dy = start.y - e.clientY;
    if (Math.max(dx, Math.abs(dy)) > 8) moved.current = true;
    const lift = dy > dx ? dy : 0;
    e.currentTarget.style.setProperty('--lift', Math.min(92, lift * .75) + 'px');
    setReady(lift >= threshold);
    return lift >= threshold;
  }

  function reset(e: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    e.currentTarget.style.removeProperty('--lift');
    delete e.currentTarget.dataset.dragging;
    setReady(false);
  }

  return <button type="button" className="surah-pull"
    aria-label={next ? `Следующая сура, ${next.number}. ${next.transliteration}` : 'Открыть все суры'}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return;
      cancelTap();
      moved.current = false;
      drag.current = {id:e.pointerId, x:e.clientX, y:e.clientY};
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.dataset.dragging = '';
    }}
    onPointerMove={move}
    onPointerCancel={reset}
    onLostPointerCapture={reset}
    onPointerUp={e => {
      if (drag.current?.id !== e.pointerId) return;
      const commit = move(e);
      // A fast tap just after a swipe can deliver pointerup without click.
      const tap = e.pointerType === 'touch' && !moved.current;
      reset(e);
      if (commit) open();
      // Let click handle normal taps first. Opening a sheet during
      // pointerup would send that click to the new backdrop instead.
      if (tap) pendingTap.current = window.setTimeout(() => {
        moved.current = true;
        open();
      }, 350);
    }}
    onClick={e => {
      cancelTap();
      // Keep keyboard and assistive activation independent of pointer gestures.
      if (!moved.current || e.detail === 0) open();
    }}>
    <span>{next ? `Следующая сура · ${next.number}` : 'Последняя сура'}</span>
    <strong>{next?.transliteration ?? 'Все суры'}</strong>
    {next && <span>{next.russian} · {next.ayahs} {ayahWord(next.ayahs)}</span>}
    <span><ChevronDown size={18}/>{ready ? 'Отпустите' : 'Потяните вверх'}</span>
  </button>;
}
