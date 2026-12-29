import { waterLifetime } from '../lib/tasbihWater';
import { useLayoutEffect, useRef } from 'react';
import type { Look, TapPoint } from '../lib/tasbih';
import { createPainter } from '../lib/tasbihPaint';

const lifetime = { jade: 1.5, water: waterLifetime, lanterns: 4.25, girih: 1.25, astrolabe: 0.65, ink: 2.5 };

export function TasbihScene({ count, look, undo, point }: { point?: TapPoint; count: number; look: Look; undo: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const update = useRef<(value: number, undo: boolean, point?: TapPoint) => void>();

  useLayoutEffect(() => {
    const node = canvas.current!;
    const context = node.getContext('2d');
    if (!context) return;
    const mechanical = look === 'jade' || look === 'astrolabe';
    const draw = createPainter(context);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let current: number | undefined;
    let taps: { time: number; count: number; rewind?: number; point?: TapPoint }[] = [];
    let frame = 0;

    function paint() {
      cancelAnimationFrame(frame);
      const now = performance.now();
      const ageOf = (tap: typeof taps[number]) => {
        const elapsed = (now - tap.time) / 1000;
        return tap.rewind == null || mechanical
          ? elapsed : tap.rewind * (1 - elapsed / 0.64);
      };
      taps = taps.filter(tap => {
        const seconds = tap.rewind == null || mechanical ? lifetime[look] : 0.64;
        return now - tap.time < seconds * 1000;
      });
      draw(look, current ?? 0, taps.map(tap => ({
        point: tap.point, count: tap.count, age: ageOf(tap), reverse: tap.rewind != null,
      })));
      if (taps.length) frame = requestAnimationFrame(paint);
    }
    function settle() {
      taps = [];
      paint();
    }
    function resize() {
      const scale = Math.min(devicePixelRatio, 2);
      node.width = Math.round(node.clientWidth * scale);
      node.height = Math.round(node.clientHeight * scale);
      paint();
    }
    update.current = (value, undo, point) => {
      // Первое появление и смена вида не имитируют нажатие.
      if (current !== undefined && (value > current || undo) && !reduced.matches && !document.hidden) {
        const time = performance.now();
        if (undo) {
          // Reverse the last moving object in place. An older tap starts at the far end.
          const previous = mechanical ? -1 : taps.findIndex(t => t.count === current && t.rewind == null);
          const rewind = previous < 0 ? lifetime[look] : (time - taps.splice(previous, 1)[0].time) / 1000;
          taps.push({ time, count: current, rewind, point });
        } else taps.push({ time, count: value, point });
        if (taps.length > 16) taps.shift();
      } else {
        taps = [];
      }
      current = value;
      paint();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    resize();
    reduced.addEventListener('change', settle);
    document.addEventListener('visibilitychange', settle);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', settle);
      document.removeEventListener('visibilitychange', settle);
      update.current = undefined;
    };
  }, [look]);
  useLayoutEffect(() => update.current?.(count, undo, point), [count, look, undo, point]);
  return <canvas ref={canvas} className="tasbih-art" aria-hidden />;
}
