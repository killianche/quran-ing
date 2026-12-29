import { useLayoutEffect, useRef, type RefObject } from 'react';

type Step = -1 | 1;
type ChangePage = (step: Step) => void;
type SwipeMode = 'standard' | 'azkar';
type Feedback = (distance: number, step: Step | 0 | null) => void;

export function shouldTurn(distance: number, velocity: number, width: number) {
  const speed = Math.sign(distance) * velocity;
  return speed > -.35 && (Math.abs(distance) >= width * .32 ||
    (Math.abs(distance) >= 18 && speed >= .55));
}

// A relaxed thumb sweep should page a card without having to flick it.
// Keep the longer threshold for a drag that stopped before release.
function turnAzkar(dx: number, velocity: number, width: number, idle: number) {
  const distance = Math.abs(dx);
  const speed = Math.sign(dx) * velocity;
  if (speed <= -.35) return false;
  if (idle > 135) return distance >= width * .32;
  const sweep = Math.min(52, Math.max(32, width * .10));
  return distance >= sweep || (distance >= 18 && speed >= .30);
}

// Keep the touch stream even when WKWebView cancels pointer events.
export function bindPageSwipe(el: HTMLElement, change: ChangePage, feedback?: Feedback, mode: SwipeMode = 'standard') {
  let start: { id: number; x: number; y: number; horizontal: boolean } | null = null;
  let samples: { x: number; time: number }[] = [];
  function reset() {
    if (start?.horizontal) feedback?.(0, 0);
    start = null;
  }
  function down(e: TouchEvent) {
    reset();
    if (e.touches.length !== 1 || e.defaultPrevented) return;
    const t = e.touches[0];
    if (t.clientX <= 24 || (e.target as Element).closest(
      'button,summary,a,input,textarea,select,[contenteditable=true],[role=button],[role=slider]'
    ) || el.ownerDocument?.getSelection()?.isCollapsed === false) return;
    start = { id:t.identifier, x:t.clientX, y:t.clientY, horizontal:false };
    samples = [{x:t.clientX,time:e.timeStamp}];
  }
  function move(e: TouchEvent) {
    if (!start || e.touches.length !== 1 || e.touches[0].identifier !== start.id) return reset();
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    if (!start.horizontal) {
      const dy = Math.abs(t.clientY - start.y);
      if (Math.max(Math.abs(dx),dy) < 7) return;
      // A slightly diagonal first sample isn't enough to decide the axis.
      if (mode === 'azkar' && Math.abs(dx) < dy * 1.3 && dy < Math.abs(dx) * 1.3 &&
          Math.max(Math.abs(dx), dy) < 14) return;
      if (Math.abs(dx) < dy * 1.3) return reset();
      start.horizontal = true;
    }
    if (e.cancelable) e.preventDefault();
    samples.push({x:t.clientX,time:e.timeStamp});
    while (samples.length > 2 && samples[0].time < e.timeStamp - 90) samples.shift();
    feedback?.(dx,null);
  }
  function up(e: TouchEvent) {
    const origin = start;
    const t = e.changedTouches[0];
    if (!origin || e.touches.length || t?.identifier !== origin.id) return reset();
    start = null;
    const dx = t.clientX - origin.x;
    if (!origin.horizontal && (Math.abs(dx) < 7 || Math.abs(dx) <= Math.abs(t.clientY - origin.y) * 1.3)) return;
    if (e.cancelable) e.preventDefault();
    const last = samples[samples.length - 1];
    // Give a deliberate last-moment reversal priority over the earlier flick.
    const from = samples.find(s => e.timeStamp - s.time <= 90) ?? last;
    const previous = samples[samples.length - 2];
    const reversing = previous && (last.x - previous.x) * dx < 0 &&
      Math.abs(last.x - previous.x) > Math.max(5, (last.time - previous.time) * .35);
    const velocity = e.timeStamp - last.time > 90 ? 0 : (t.clientX - from.x) / Math.max(1,e.timeStamp - from.time);
    const width = el.clientWidth || 390;
    const idle = e.timeStamp - last.time;
    const turn = mode === 'azkar'
      ? turnAzkar(dx, velocity, width, idle)
      : shouldTurn(dx, velocity, width);
    const step = turn && !(reversing && idle <= 90) ? dx < 0 ? 1 : -1 : 0;
    feedback?.(dx,step);
    if (step) change(step);
  }
  el.addEventListener('touchstart', down, { passive:true });
  el.addEventListener('touchmove', move, { passive:false });
  el.addEventListener('touchend', up, { passive:false });
  el.addEventListener('touchcancel', reset);
  el.ownerDocument?.defaultView?.addEventListener('resize',reset);
  return () => {
    el.removeEventListener('touchstart', down);
    el.removeEventListener('touchmove', move);
    el.removeEventListener('touchend', up);
    el.removeEventListener('touchcancel', reset);
    el.ownerDocument?.defaultView?.removeEventListener('resize',reset);
  };
}

// Only move the three visible panes. Commit immediately, so a new vertical
// gesture can scroll the destination while the horizontal animation settles.
export function usePageSwipe(ref: RefObject<HTMLElement>, change: ChangePage, enabled = true, mode: SwipeMode = 'standard') {
  const latest = useRef(change);
  useLayoutEffect(() => { latest.current = change; });
  useLayoutEffect(() => {
    const host = ref.current;
    if (!enabled || !host) return;
    const snap = host.style.scrollSnapType;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let animations: Animation[] = [];
    let panes: HTMLElement[] = [];
    let current: HTMLElement | null = null;
    let offset = 0, width = 0, carry = 0;
    function clear() {
      for (const animation of animations) animation.cancel();
      animations = [];
      for (const pane of panes) pane.style.transform = '';
      panes = [];
      current = null;
      if (host) delete host.dataset.moving;
      if (host && snap) host.style.scrollSnapType = snap;
    }
    const dispose = bindPageSwipe(host, step => latest.current(step), (dx, step) => {
      if (!current) {
        const active = host.querySelector<HTMLElement>(':scope > [aria-current=true]');
        if (!active || reduced.matches) return;
        const transform = getComputedStyle(active).transform;
        carry = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
        clear();
        host.dataset.moving = '';
        current = active;
        width = host.clientWidth;
        if (snap) host.style.scrollSnapType = 'none';
        panes = [active.previousElementSibling,active,active.nextElementSibling]
          .filter((p): p is HTMLElement => p instanceof HTMLElement);
        offset = 0;
      }
      const distance = dx + carry;
      const available = distance < 0 ? current.nextElementSibling : current.previousElementSibling;
      if (step === null) {
        offset = available ? Math.max(-width,Math.min(width,distance)) : distance * .16;
        for (const pane of panes) pane.style.transform = 'translate3d(' + offset + 'px,0,0)';
        return;
      }
      const commit = step > 0 ? current.nextElementSibling : step < 0 ? current.previousElementSibling : null;
      const remaining = offset + (commit ? step * width : 0);
      if (Math.abs(remaining) < 1 || reduced.matches) return clear();
      const duration = 145 + 160 * Math.min(1,Math.abs(remaining)/width);
      animations = panes.map(pane => {
        pane.style.transform = '';
        return pane.animate([{transform:'translate3d(' + remaining + 'px,0,0)'},{transform:'none'}],
          {duration,easing:'cubic-bezier(.2,.78,.25,1)'});
      });
      const batch = animations;
      batch[0].onfinish = () => { if (animations === batch) clear(); };
      current = null;
    }, mode);
    return () => { dispose(); clear(); };
  }, [ref, enabled, mode]);
}
