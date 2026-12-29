export const goals = [33, 99, 100, 0] as const;
export type Goal = typeof goals[number];
export type Tasbih = { goal: Goal; count: number; vibration: boolean };
export const storageKey = 'azkar.tasbih.v1';

export function loadTasbih(): Tasbih {
  const initial: Tasbih = { goal: 33, count: 0, vibration: true };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    return {
      goal: goals.find(g => g === saved?.goal) ?? initial.goal,
      count: Number.isSafeInteger(saved?.count) && saved.count >= 0 ? saved.count : 0,
      vibration: typeof saved?.vibration === 'boolean' ? saved.vibration : true,
    };
  } catch { return initial; }
}

export type TouchStart = { id: number; x: number; y: number; time: number };

export function insidePad(x: number, y: number, bounds: DOMRect, width: number, height: number) {
  // Защита остаётся даже при прокрутке и в альбомной ориентации.
  return x >= Math.max(28, bounds.left) && x < Math.min(width - 28, bounds.right)
    && y >= Math.max(28, bounds.top) && y < Math.min(height - 28, bounds.bottom);
}

export function isTap(start: TouchStart, x: number, y: number, time: number) {
  return time - start.time <= 650 && Math.hypot(x - start.x, y - start.y) <= 12;
}
