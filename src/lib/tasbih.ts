export const looks = ['jade', 'water', 'lanterns', 'girih', 'astrolabe', 'ink'] as const;
export type Look = typeof looks[number];
export const lookLabels = { jade: 'Нефрит', water: 'Вода', lanterns: 'Фонарики', girih: 'Гирих', astrolabe: 'Астролябия', ink: 'Тушь' };
export const nextLook = (look: Look) => looks[(looks.indexOf(look) + 1) % looks.length];
export type Tasbih = { look: Look; count: number; vibration: boolean };
export const storageKey = 'azkar.tasbih.v1';

export function loadTasbih(): Tasbih {
  const initial: Tasbih = { look: 'jade', count: 0, vibration: true };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    return {
      look: looks.find(v => v === saved?.look) ?? initial.look,
      count: Number.isSafeInteger(saved?.count) && saved.count >= 0 ? saved.count : 0,
      vibration: typeof saved?.vibration === 'boolean' ? saved.vibration : true,
    };
  } catch { return initial; }
}

export type TapPoint = { x: number; y: number };
export type Pulse = { point?: TapPoint; age: number; count: number; reverse: boolean };
export type TouchStart = { id: number; x: number; y: number; time: number };

export function insidePad(x: number, y: number, bounds: DOMRect, width: number, height: number) {
  // Защита остаётся даже при прокрутке и в альбомной ориентации.
  return x >= Math.max(28, bounds.left) && x < Math.min(width - 28, bounds.right)
    && y >= Math.max(28, bounds.top) && y < Math.min(height - 28, bounds.bottom);
}

export function isTap(start: TouchStart, x: number, y: number, time: number) {
  return time - start.time <= 650 && Math.hypot(x - start.x, y - start.y) <= 12;
}
