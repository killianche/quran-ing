import { useLayoutEffect, useRef, type MouseEvent, type TouchEvent } from 'react';
import { keepSwipe, startSwipe, swipeStep, type Start } from '../lib/horizontalSwipe';

const excluded = 'header,dialog,input,select,textarea,a,[role=slider],[data-reading-sheet],.dusk-track,.pod-chips,.pod-periods,.pod-find,.pod-filters,.qa-topics';
const blocked = () => document.hidden || document.querySelector('[data-reading-sheet],dialog[open],[aria-modal=true]');

// Recognize one step on release. Buttons still receive ordinary taps and keyboard clicks.
export function useHorizontalSwipe(active: boolean, index: number, step: (direction: 1 | -1) => void,
  drag?: { move: (dx: number) => void; cancel: () => void }) {
  const start = useRef<Start | null>(null);
  const moved = useRef(false);
  const suppressUntil = useRef(0);
  function cancel() {
    if (moved.current) drag?.cancel();
    start.current = null;
    moved.current = false;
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
  }, [active, index]);

  return {
    onTouchStart(e: TouchEvent) {
      cancel();
      suppressUntil.current = 0;
      if (!active || e.touches.length !== 1 || !(e.target instanceof Element) ||
          !e.currentTarget.contains(e.target) || e.target.closest(excluded) || blocked()) return;
      start.current = startSwipe(e.touches[0], window.innerWidth);
    },
    onTouchMove(e: TouchEvent) {
      const origin = start.current;
      if (!origin) return;
      if (e.touches.length !== 1 || !keepSwipe(origin, e.touches[0])) return cancel();
      const dx = e.touches[0].clientX - origin.x;
      if (Math.abs(dx) > 10) moved.current = true;
      if (moved.current && (Math.abs(dx) >= 1.6 * Math.abs(e.touches[0].clientY - origin.y) || Math.abs(dx) < 10)) {
        drag?.move(dx);
      }
    },
    onTouchCancel: cancel,
    onTouchEnd(e: TouchEvent) {
      const origin = start.current;
      if (!origin || e.touches.length || e.changedTouches.length !== 1 || blocked()) return cancel();
      const direction = swipeStep(origin, e.changedTouches[0]);
      // Even if the finger went back to its starting point, this was no tap.
      if (moved.current || direction) {
        if (e.cancelable) e.preventDefault();
        suppressUntil.current = performance.now() + 350;
      }
      if (!direction) return cancel();
      start.current = null;
      moved.current = false;
      step(direction);
    },
    onClickCapture(e: MouseEvent) {
      if (e.detail && performance.now() < suppressUntil.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
