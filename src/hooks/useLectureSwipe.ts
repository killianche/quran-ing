import { useLayoutEffect, useRef, useState } from 'react';
import { useHorizontalSwipe } from './useHorizontalSwipe';

type Direction = 1 | -1;
type Drag = {
  direction: Direction;
  width: number;
  progress: number;
  frame: number;
  slide: Animation;
  underline: Animation;
};

// Mount just the incoming section. Scrub both animations from the same
// distance, without re-rendering the recording list on every touchmove.
export function useLectureSwipe<T extends string>(
  items: readonly { id: T }[], selected: T, change: (next: T) => void, active: boolean,
) {
  const index = items.findIndex(item => item.id === selected);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag>();
  const [preview, setPreview] = useState<Direction | 0>(0);

  function clear() {
    const d = drag.current;
    if (!d) return;
    cancelAnimationFrame(d.frame);
    d.slide.cancel();
    d.underline.cancel();
    drag.current = undefined;
  }

  useLayoutEffect(() => {
    function reset() {
      clear();
      setPreview(0);
    }
    reset();
    window.addEventListener('resize', reset);
    return () => {
      window.removeEventListener('resize', reset);
      clear();
    };
  }, [active, index]);

  function draw(d: Drag, fraction: number) {
    d.progress = fraction;
    d.slide.currentTime = d.underline.currentTime = 1000 * fraction;
  }

  function settle(step: Direction | 0) {
    const d = drag.current;
    if (!d) {
      if (step && items[index + step]) change(items[index + step].id);
      return;
    }
    if (d.frame) return;
    const complete = step === d.direction;
    const from = d.progress;
    const to = complete ? 1 : 0;
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 0 : 100 + 165 * Math.abs(to - from);
    const start = performance.now();
    function tick(now: number) {
      if (!d || d !== drag.current) return;
      const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      draw(d, from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) {
        d.frame = requestAnimationFrame(tick);
        return;
      }
      // Keep the final frame until React promotes the preview to the active panel.
      if (complete) change(items[index + step].id);
      else clear();
      setPreview(0);
    }
    tick(start);
  }

  function move(dx: number) {
    const node = track.current;
    if (!node || drag.current?.frame) return;
    const direction = dx < 0 ? 1 : -1;
    if (!items[index + direction] || !dx) {
      clear();
      setPreview(0);
      return;
    }
    if (drag.current?.direction !== direction) {
      clear();
      const bar = node.parentElement?.previousElementSibling;
      const tabs = bar?.querySelectorAll<HTMLElement>('[role=tab]');
      const line = bar?.querySelector('span');
      if (!tabs || !line) return;
      const width = node.clientWidth;
      const marker = (tab: HTMLElement) => ({
        transform: 'translateX(' + tab.offsetLeft + 'px)', width: tab.offsetWidth + 'px',
      });
      const slide = node.animate([
        { transform: 'translate3d(0,0,0)' },
        { transform: 'translate3d(' + (-direction * width) + 'px,0,0)' },
      ], { duration: 1000, fill: 'both' });
      const underline = line.animate([marker(tabs[index]), marker(tabs[index + direction])],
        { duration: 1000, fill: 'both' });
      slide.pause();
      underline.pause();
      drag.current = { direction, width, progress: 0, frame: 0, slide, underline };
      setPreview(direction);
    }
    draw(drag.current, Math.min(1, Math.abs(dx) / drag.current.width));
  }

  const swipe = useHorizontalSwipe(active, index, settle, { move, cancel: () => settle(0) });
  return { swipe, track, preview, neighbor: items[index + preview].id };
}
