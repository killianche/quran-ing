// Distance in CSS px, velocity in px/ms. A short flick needs a consistent direction.
export function destination(index: number, count: number, height: number, dy: number, velocity: number) {
  const fling = Math.abs(dy) >= 30 && velocity * Math.sign(dy) > .58;
  if (height <= 0 || (!fling && Math.abs(dy) < height * .23)) return index;
  return Math.max(0, Math.min(count - 1, index - Math.sign(dy)));
}

// A horizontal drag outside the slider consumes the gesture so it cannot
// become a tap, even if the finger returns to the starting point.
export function gestureAxis(dx: number, dy: number, startedOnSlider: boolean) {
  if (Math.hypot(dx, dy) <= 8) return undefined;
  if (Math.abs(dy) >= Math.abs(dx)) return 'y';
  return startedOnSlider ? 'x' : 'ignore';
}

export function seekPoint(duration: number, ratio: number) {
  return Math.min(duration, Math.max(0, duration * ratio));
}
