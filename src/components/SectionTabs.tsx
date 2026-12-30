import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe';
import '../styles/sectionTabs.css';

type Choice<T extends string> = { id: T; label: string; icon?: ReactNode };
type Props<T extends string> = {
  items: readonly Choice<T>[];
  selected: T;
  change: (next: T) => void;
};

export function SectionTabs<T extends string>({ items, selected, change, label, panelId, dragging = false }: Props<T> & {
  label: string; panelId: string; dragging?: boolean;
}) {
  const index = items.findIndex(item => item.id === selected);
  const bar = useRef<HTMLDivElement>(null);
  const previous = useRef({ index, dragging });
  useLayoutEffect(() => {
    const direction = Math.sign(index - previous.current.index);
    const alreadySliding = previous.current.dragging;
    previous.current = { index, dragging };
    if (alreadySliding || dragging) return;
    if (!direction || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const panel = document.getElementById(panelId);
    if (!panel) return;
    const offset = direction * Math.min(140, panel.clientWidth * 0.32);
    const animation = panel.animate([
      { transform: `translate3d(${offset}px,0,0)`, opacity: 0.2 },
      { transform: 'translate3d(0,0,0)', opacity: 1 },
    ], { duration: 300, easing: 'cubic-bezier(.2,.8,.25,1)' });
    return () => animation.cancel();
  }, [index, panelId, dragging]);

  // Compact tabs use the width of the label, including its icon.
  useLayoutEffect(() => {
    if (!bar.current) return;
    const line = bar.current.querySelector('span')!;
    const buttons = bar.current.querySelectorAll('button');
    const position = () => {
      line.style.width = buttons[index].offsetWidth + 'px';
      line.style.transform = 'translateX(' + buttons[index].offsetLeft + 'px)';
    };
    // The live underline has already reached its target on release.
    if (dragging) line.style.transition = 'none';
    position();
    if (!dragging && line.style.transition) {
      line.getBoundingClientRect();
      line.style.removeProperty('transition');
    }
    const observer = new ResizeObserver(position);
    observer.observe(bar.current);
    buttons.forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [index, items, dragging]);
  return <div ref={bar} className="section-tabs" role="tablist" aria-label={label}>
    <span aria-hidden />
    {items.map(({ id, label, icon }, i) => (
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
        {icon}{label}
      </button>
    ))}
  </div>;
}

export function useSectionSwipe<T extends string>({ items, selected, change }: Props<T>, active: boolean) {
  const index = items.findIndex(item => item.id === selected);
  return useHorizontalSwipe(active, index, direction => {
    const next = items[index + direction];
    if (next) change(next.id);
  });
}
