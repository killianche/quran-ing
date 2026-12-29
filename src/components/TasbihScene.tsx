import { waterLifetime } from '../lib/tasbihWater';
import { useLayoutEffect, useRef } from 'react';
import type { Look } from '../lib/tasbih';
import { createPainter } from '../lib/tasbihPaint';

const lifetime = { jade: 1.5, water: waterLifetime, lanterns: 4.25 };

export function TasbihScene({ count, look }: { count: number; look: Look }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const update = useRef<(value: number) => void>();

  useLayoutEffect(() => {
    const node = canvas.current!;
    const context = node.getContext('2d');
    if (!context) return;
    const draw = createPainter(context);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let current: number | undefined;
    let taps: { time: number; count: number }[] = [];
    let frame = 0;

    function paint() {
      cancelAnimationFrame(frame);
      const now = performance.now();
      taps = taps.filter(tap => now - tap.time < lifetime[look] * 1000);
      draw(look, current ?? 0, taps.map(tap => ({ count: tap.count, age: (now - tap.time) / 1000 })));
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
    update.current = value => {
      // Первое появление и смена вида не имитируют нажатие.
      if (current !== undefined && value > current && !reduced.matches && !document.hidden) {
        taps.push({ time: performance.now(), count: value });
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
  useLayoutEffect(() => update.current?.(count), [count, look]);
  return <canvas ref={canvas} className="tasbih-art" aria-hidden />;
}
