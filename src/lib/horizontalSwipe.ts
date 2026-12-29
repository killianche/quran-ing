import { podcastSwipe } from './podcastSwipe.ts';

export type Start = { id: number; x: number; y: number };
type Point = Pick<Touch, 'identifier' | 'clientX' | 'clientY'>;

export function startSwipe(point: Point, width: number): Start | null {
  const { identifier: id, clientX: x, clientY: y } = point;
  return x >= 24 && x <= width - 24 ? { id, x, y } : null;
}

export function keepSwipe(start: Start, point: Point) {
  const dy = Math.abs(point.clientY - start.y);
  return point.identifier === start.id && !(dy > 12 && dy > Math.abs(point.clientX - start.x));
}

export function swipeStep(start: Start, point: Point) {
  if (!keepSwipe(start, point)) return 0;
  return podcastSwipe(point.clientX - start.x, point.clientY - start.y);
}
