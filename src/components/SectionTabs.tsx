import { useRef, type TouchEvent } from 'react';
import { podcastSwipe } from '../lib/podcastSwipe';
import '../styles/sectionTabs.css';

type Choice<T extends string> = { id: T; label: string };
type Props<T extends string> = {
  items: readonly Choice<T>[];
  selected: T;
  change: (next: T) => void;
};

export function SectionTabs<T extends string>({ items, selected, change, label, panelId }: Props<T> & {
  label: string; panelId: string;
}) {
  const index = items.findIndex(item => item.id === selected);
  return <div className="section-tabs" role="tablist" aria-label={label}>
    <span aria-hidden style={{ width: 100 / items.length + '%', transform: 'translateX(' + index * 100 + '%)' }} />
    {items.map(({ id, label }, i) => (
      <button key={id} role="tab" type="button" id={panelId + '-' + id}
        aria-selected={selected === id} aria-controls={panelId} tabIndex={selected === id ? 0 : -1}
        onClick={() => change(id)}
        onKeyDown={e => {
          const count = items.length;
          const next = { ArrowLeft: (i + count - 1) % count, ArrowRight: (i + 1) % count, Home: 0, End: count - 1 }[e.key];
          if (next === undefined) return;
          e.preventDefault();
          change(items[next].id);
          document.getElementById(panelId + '-' + items[next].id)?.focus({ preventScroll: true });
        }}>
        {label}
      </button>
    ))}
  </div>;
}

export function useSectionSwipe<T extends string>({ items, selected, change }: Props<T>) {
  const drag = useRef<{ x: number; y: number; id: number; line: HTMLElement; width: number }>();
  const index = items.findIndex(item => item.id === selected);
  function reset() {
    const start = drag.current;
    drag.current = undefined;
    if (start) {
      start.line.style.removeProperty('transition');
      start.line.style.removeProperty('translate');
    }
    return start;
  }
  return {
    onTouchStart(event: TouchEvent) {
      reset();
      const t = event.touches[0];
      if (event.touches.length !== 1 || !(event.target instanceof Element)) return;
      if (t.clientX < 24 || t.clientX > innerWidth - 24 ||
          event.target.closest('header, dialog, .pod-chips, .pod-find, .pod-filters, input, select, textarea')) return;
      const line = event.currentTarget.querySelector<HTMLElement>('.section-tabs > span');
      if (line) drag.current = { x: t.clientX, y: t.clientY, id: t.identifier, line, width: event.currentTarget.clientWidth };
    },
    onTouchMove(event: TouchEvent) {
      const start = drag.current;
      if (!start) return;
      const t = event.touches[0];
      if (event.touches.length !== 1 || t.identifier !== start.id) { reset(); return; }
      const dx = t.clientX - start.x, dy = Math.abs(t.clientY - start.y);
      if (dy > 12 && dy > Math.abs(dx)) { reset(); return; }
      if (Math.abs(dx) < 6) return;
      const offset = items[index + Math.sign(-dx)] ? Math.min(1, 2 * Math.abs(dx) / start.width) : 0;
      start.line.style.transition = 'none';
      start.line.style.translate = -Math.sign(dx) * offset * 100 + '%';
    },
    onTouchCancel() { reset(); },
    onTouchEnd(event: TouchEvent) {
      const start = reset(), end = event.changedTouches[0];
      if (!start || event.touches.length || end.identifier !== start.id) return;
      const step = podcastSwipe(end.clientX - start.x, end.clientY - start.y);
      const next = items[index + step];
      if (step && next) change(next.id);
    },
  };
}
