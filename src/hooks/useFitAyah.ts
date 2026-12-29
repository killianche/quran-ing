import { useLayoutEffect, type RefObject } from 'react';

/** QCF renders a whole word as one glyph. Its final word and number must
 * stay together, even at 190%. Fit just the overflowing group, preserving
 * the glyphs, their order, the user's scale and the highlight targets.
 * Use one observer for the whole feed and finish all reads before writing. */
let observer: ResizeObserver | undefined;

function fitGroups(entries: ResizeObserverEntry[]) {
  const changes: [HTMLElement, string][] = [];
  for (const { target: line, contentRect } of entries) {
    if (contentRect.width <= 0) continue;
    if (line.scrollWidth <= line.clientWidth && !line.querySelector('[data-fitted]')) continue;
    const available = contentRect.width - 2;
    const requested = parseFloat(getComputedStyle(line).fontSize);
    for (const group of line.querySelectorAll<HTMLElement>(':scope > span[dir="rtl"]')) {
      const width = group.getBoundingClientRect().width;
      if (!width) continue;
      const current = parseFloat(group.style.fontSize) || requested;
      const limit = Math.floor(current * available / width);
      const next = limit < requested ? Math.max(1, limit) + 'px' : '';
      if (group.style.fontSize !== next) changes.push([group, next]);
    }
  }
  for (const [group, size] of changes) {
    group.style.fontSize = size;
    group.toggleAttribute('data-fitted', !!size);
  }
}

export function useFitAyah(ref: RefObject<HTMLDivElement>, fontSize: number, ready: boolean) {
  useLayoutEffect(() => {
    const line = ref.current;
    if (!line || !ready || typeof ResizeObserver === 'undefined') return;
    observer ??= new ResizeObserver(fitGroups);
    observer.observe(line);
    return () => observer?.unobserve(line);
  }, [ref, fontSize, ready]);
}
