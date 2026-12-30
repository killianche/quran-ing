import { waterLifetime } from '../lib/tasbihWater';
import { useLayoutEffect, useRef } from 'react';
import { createNaturePainter, natureLifetime } from '../lib/tasbihNature';
import { isJadeLook, isNatureLook, isJewelLook, type Look } from '../lib/tasbih';
import { createPainter } from '../lib/tasbihPaint';
import { createJewelPainter, jewelLifetime } from '../lib/tasbihJewels';

const lifetime = {
  ...natureLifetime,
  ...jewelLifetime,
  jade: 1.5,
  'jade-night': 1.5,
  water: waterLifetime,
  lanterns: 4.25,
  astrolabe: 0.65,
  ink: 2.5,
};

type Point = { x: number; y: number };
type Props = { count: number; look: Look; undo: boolean; point: React.RefObject<Point> };
export function TasbihScene({ count, look, undo, point }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const update = useRef<(value: number, undo: boolean) => void>();

  useLayoutEffect(() => {
    const node = canvas.current!;
    const context = node.getContext('2d');
    if (!context) return;
    const jewel = isJewelLook(look) ? createJewelPainter(context, look) : null;
    const nature = isNatureLook(look) ? createNaturePainter(context, look) : null;
    const duration = lifetime[look];
    const recent = new Map<number, Point>();
    const mechanical = jewel !== null || isJadeLook(look) || look === 'astrolabe';
    const draw = jewel || nature ? null : createPainter(context);
    let position = count;
    let from = count;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let current: number | undefined;
    let taps: { time: number; count: number; rewind?: number; point?: Point }[] = [];
    let frame = 0;

    function paint() {
      cancelAnimationFrame(frame);
      const now = performance.now();
      const ageOf = (tap: (typeof taps)[number]) => {
        const elapsed = (now - tap.time) / 1000;
        if (nature) return tap.rewind == null ? elapsed : tap.rewind - elapsed;
        return tap.rewind == null || mechanical ? elapsed : tap.rewind * (1 - elapsed / 0.64);
      };
      taps = taps.filter((tap) => {
        if (nature) return now - tap.time < (tap.rewind ?? duration) * 1000;
        const seconds = tap.rewind == null || mechanical ? lifetime[look] : 0.64;
        return now - tap.time < seconds * 1000;
      });
      if (nature) {
        nature(
          current ?? count,
          taps.map((tap) => ({
            ...tap.point!,
            step: tap.count,
            phase: Math.max(0, Math.min(1, ageOf(tap) / duration)),
            reverse: tap.rewind != null,
          })),
        );
      } else if (jewel) {
        const tap = taps[0];
        const t = tap ? Math.min(1, ageOf(tap) / lifetime[look]) : 1;
        const target = current ?? count;
        // Keep the live position through rapid taps, including a change of direction.
        const progress = 1 - (1 + 8 * t) * Math.exp(-8 * t) + 9 * Math.exp(-8) * t;
        position = t === 1 ? target : from + (target - from) * progress;
        jewel(target, position, t);
      } else if (draw && !isJewelLook(look) && !isNatureLook(look))
        draw(
          look,
          current ?? 0,
          taps.map((tap) => ({
            count: tap.count,
            age: ageOf(tap),
            reverse: tap.rewind != null,
          })),
        );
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
      if (jewel) {
        const unit = Math.min(node.clientWidth / 390, node.clientHeight / 740);
        node.style.backgroundSize = (look === 'steel' ? 427 : 390) * unit + 'px ' + 844 * unit + 'px';
      }
      paint();
    }
    update.current = (value, undo) => {
      // Первое появление и смена вида не имитируют нажатие.
      if (current !== undefined && (value > current || undo) && !reduced.matches && !document.hidden) {
        const time = performance.now();
        if (nature) {
          // Remember each contact so an undo retraces its own path, even in a burst.
          const step = undo ? current : value;
          const previous = taps.find((t) => t.count === step);
          const elapsed = previous ? (time - previous.time) / 1000 : 0;
          taps = taps.filter((t) => t !== previous).slice(-4);
          const bounds = node.getBoundingClientRect();
          const contact = point.current;
          const coords = previous?.point ??
            (undo
              ? recent.get(step)
              : contact && {
                  x: ((contact.x - bounds.left) * 390) / bounds.width,
                  y: ((contact.y - bounds.top) * 844) / bounds.height,
                }) ?? { x: 195, y: 510 };
          if (!undo) {
            recent.set(step, coords);
            if (recent.size > 100) recent.delete(recent.keys().next().value!);
          }
          const phase = previous
            ? Math.max(0, Math.min(duration, previous.rewind == null ? elapsed : previous.rewind - elapsed))
            : undo
              ? duration
              : 0;
          taps.push({
            count: step,
            point: coords,
            time: undo ? time : time - 1000 * phase,
            rewind: undo ? phase : undefined,
          });
        } else if (jewel) {
          from = position;
          taps = [{ time, count: value }];
        } else if (undo) {
          // Reverse the last moving object in place. An older tap starts at the far end.
          const previous = mechanical ? -1 : taps.findIndex((t) => t.count === current && t.rewind == null);
          const rewind = previous < 0 ? lifetime[look] : (time - taps.splice(previous, 1)[0].time) / 1000;
          taps.push({ time, count: current, rewind });
        } else taps.push({ time, count: value });
        if (taps.length > 16) taps.shift();
      } else {
        taps = [];
        if (!value) recent.clear();
      }
      current = value;
      paint();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    if (jewel || nature) {
      node.dataset.numerals = 'true';
      void document.fonts
        .load('500 120px "EB Garamond"', '0123456789')
        .then(() => {
          if (node.isConnected) paint();
        })
        .catch(() => {
          /* The fallback serif remains readable offline. */
        });
    }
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
  useLayoutEffect(() => update.current?.(count, undo), [count, look, undo]);
  return <canvas ref={canvas} className="tasbih-art" aria-hidden />;
}
