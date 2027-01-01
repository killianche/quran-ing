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

// Drag and settle on the same scroll axis. Moving the scroll position by an
// entire page and compensating with separate transforms can flash in WebKit.
export function usePageSwipe(ref: RefObject<HTMLElement>, select: (index:number)=>void, enabled = true, mode: SwipeMode = 'standard') {
  const latest = useRef(select);
  useLayoutEffect(() => { latest.current = select; });
  useLayoutEffect(() => {
    if (!enabled || !ref.current) return;
    const host = ref.current;
    const snap = host.style.scrollSnapType;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let origin = 0;
    let page = 0;
    let dragging = false;
    const clamp = (index:number) => Math.max(0, Math.min(host.children.length - 1, index));

    function begin() {
      if (dragging) return;
      const interrupted = frame !== 0;
      cancelAnimationFrame(frame);
      frame = 0;
      dragging = true;
      origin = host.scrollLeft;
      page = clamp(Math.round(origin / host.clientWidth));
      // A second swipe may begin before the first one has settled. Prepare
      // neighbours of the card actually under the finger, without snapping.
      if (interrupted) latest.current(page);
      host.dataset.moving = '';
      host.style.scrollSnapType = 'none';
    }
    function finish(index:number) {
      frame = 0;
      host.scrollLeft = index * host.clientWidth;
      host.style.scrollSnapType = snap;
      delete host.dataset.moving;
      latest.current(index);
    }
    function settle(step:Step | 0) {
      begin();
      dragging = false;
      const index = clamp(page + step);
      const from = host.scrollLeft;
      const distance = index * host.clientWidth - from;
      if (reduced.matches || Math.abs(distance) < 1) return finish(index);
      const duration = 140 + Math.min(1, Math.abs(distance) / host.clientWidth) * 165;
      let elapsed = 0;
      let last = performance.now();
      const tick = (now:number) => {
        // Do not skip most of the travel if a frame arrives late.
        elapsed += Math.max(0, Math.min(24, now - last));
        last = now;
        if (elapsed >= duration) return finish(index);
        const t = elapsed / duration;
        host.scrollLeft = from + distance * (1 - (1 - t) ** 2);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    const dispose = bindPageSwipe(host, settle, (dx, step) => {
      if (step === 0) return settle(0);
      if (step !== null) return; // bindPageSwipe hands the committed step to settle.
      begin();
      if (!reduced.matches) {
        const width = host.clientWidth;
        host.scrollLeft = Math.max((page - 1) * width, Math.min((page + 1) * width, origin - dx));
      }
    }, mode);
    return () => {
      dispose();
      cancelAnimationFrame(frame);
      delete host.dataset.moving;
      host.style.scrollSnapType = snap;
    };
  }, [ref, enabled, mode]);
}
