/** Влево — следующий раздел. Короткие и диагональные движения оставляем списку. */
export function podcastSwipe(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.6) return 0;
  return dx < 0 ? 1 : -1;
}
