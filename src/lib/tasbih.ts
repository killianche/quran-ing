export const jewelLooks = ['chronometer', 'steel', 'pearl', 'eclipse'] as const;
export type JewelLook = typeof jewelLooks[number];
export const natureLooks = ['polar', 'forge', 'jellyfish'] as const;
export type NatureLook = typeof natureLooks[number];
export const isNatureLook = (look: Look): look is NatureLook => natureLooks.some(id => id === look);
export const looks = ['jade', 'jade-night', 'water', 'lanterns', 'astrolabe', 'ink', ...jewelLooks, ...natureLooks] as const;
export type Look = typeof looks[number];
export const isJadeLook = (look: Look) => look === 'jade' || look === 'jade-night';
export const isJewelLook = (look: Look): look is JewelLook => jewelLooks.some(id => id === look);
export const lookLabels: Record<Look, string> = {
  jade: 'Нефрит', 'jade-night': 'Тёмный нефрит', water: 'Вода', lanterns: 'Фонарики', astrolabe: 'Астролябия', ink: 'Тушь',
  chronometer: 'Хронометр', steel: 'Синяя сталь', pearl: 'Жемчуг', eclipse: 'Затмение',
  polar: 'Звёздный перевал', forge: 'Огненный удар', jellyfish: 'Лунная медуза',
};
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

export type Pulse = { age: number; count: number; reverse: boolean };
export type TouchStart = { id: number; x: number; y: number; time: number };

export function insidePad(x: number, y: number, bounds: DOMRect, width: number, height: number) {
  // Защита остаётся даже при прокрутке и в альбомной ориентации.
  return x >= Math.max(28, bounds.left) && x < Math.min(width - 28, bounds.right)
    && y >= Math.max(28, bounds.top) && y < Math.min(height - 28, bounds.bottom);
}

export function isTap(start: TouchStart, x: number, y: number, time: number) {
  return time - start.time <= 650 && Math.hypot(x - start.x, y - start.y) <= 12;
}
