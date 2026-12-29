import type { Pulse } from './tasbih';

const impact = 0.23;
const decay = 2.9;
export const waterLifetime = impact + decay;

// Плоскость озера в координатах иллюстрации. Проекция и мелкая неровность
// поверхности постоянны. На кадр рассчитываем один профиль, общий для всех капель.
function createSurface() {
  const buffer = document.createElement('canvas');
  const width = buffer.width = 640;
  const height = buffer.height = 360;
  const ctx = buffer.getContext('2d');
  if (!ctx) return;
  const image = ctx.createImageData(width, height);
  const pixels = image.data;
  const radius = new Uint16Array(width * height);
  const reflection = new Float32Array(width * height);
  const slope = new Float32Array(1600);

  for (let i = 0; i < radius.length; i++) {
    const x = (i % width + 0.5) * 400 / width - 200;
    const y = (Math.floor(i / width) + 0.5) * 225 / height - 75;
    const depth = 1 + y / 208;
    const r = Math.hypot(x, y / 0.31);
    const noise = Math.sin(x * 0.17 + y * 0.49) + Math.sin(x * 0.06 - y * 1.6);
    const edge = Math.min(1, (200 - Math.abs(x)) / 22, (150 - y) / 35);
    radius[i] = Math.min(slope.length - 1, Math.round(4 * r / depth * (1 + 0.004 * noise)));
    reflection[i] = edge * (0.45 + 0.64 * Math.abs(y * 3.22 + x * 0.24) / (1 + r))
      * (1 + noise * 0.09 + Math.sin(x * 0.4 + y * 1.8) * 0.04);
  }

  return (c: CanvasRenderingContext2D, pulses: Pulse[]) => {
    slope.fill(0);
    let active = false;
    for (const { age } of pulses) {
      const t = age - impact;
      if (t < 0) continue;
      active = true;
      const front = 216 * t / (1 + 0.29 * t);
      const amplitude = Math.min(1, t * 18) * (1 - t / decay) ** 2;
      const spacing = 3.3 + t * 1.8;
      for (let j = 0; j < slope.length; j++) {
        const d = (front - j / 4) / spacing;
        if (d < -4 || d > 24) continue;
        // Короткий передний гребень и более частая, затухающая рябь за ним.
        const envelope = Math.exp(-d * d / (d < 0 ? 3 : 125));
        slope[j] += amplitude * envelope * Math.cos(d + 0.031 * d * d);
      }
    }
    if (!active) return;
    for (let i = 0; i < radius.length; i++) {
      const light = slope[radius[i]] * reflection[i];
      const j = i * 4;
      const value = Math.min(1, Math.abs(light));
      const shine = value * value;
      const specular = Math.min(1, shine * shine * 1.56);
      pixels[j] = light > 0 ? 39 + 209 * specular : 1;
      pixels[j + 1] = light > 0 ? 181 + 74 * specular : 24;
      pixels[j + 2] = light > 0 ? 207 + 48 * specular : 43;
      pixels[j + 3] = value * 183 + specular * 72;
    }
    ctx.putImageData(image, 0, 0);
    c.drawImage(buffer, -5, 459, 400, 225);
  };
}

function drop(c: CanvasRenderingContext2D, x: number, y: number, radius: number, stretch = 1) {
  c.save();
  c.translate(x, y);
  c.scale(radius, radius * stretch);
  const color = c.createRadialGradient(-0.25, -0.55, 0.03, 0, 0, 1);
  color.addColorStop(0, '#fbffff');
  color.addColorStop(0.22, '#b0f5ff');
  color.addColorStop(0.58, '#2486a8');
  color.addColorStop(0.8, '#075374');
  color.addColorStop(1, '#9defff');
  c.fillStyle = color;
  c.beginPath();
  c.arc(0, 0, 1, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function splash(c: CanvasRenderingContext2D, t: number, count: number) {
  if (t < 0) {
    const fall = 1 + t / impact;
    drop(c, 195, 346 + 183 * fall * fall, 4.3 * Math.min(1, fall * 6), 1 + fall * 0.6);
    return;
  }

  c.save();
  c.translate(195, 534);
  // Выброс воды, сужающийся столбик и отделяющаяся капля.
  const h = 33 * Math.sin(Math.PI * Math.min(1, t / 0.36)) ** 1.5;
  if (h > 0.01) {
    const rim = 8 + t * 48;
    const w = 2 + 2 * Math.cos(Math.PI * t / 0.36);
    const lean = Math.sin(count * 7) * h * 0.08;
    const color = c.createLinearGradient(-rim, -h * 0.14, rim, -h * 0.28);
    color.addColorStop(0, '#187f9a00');
    color.addColorStop(0.22, '#71cadd');
    color.addColorStop(0.39, '#0b6682');
    color.addColorStop(0.51, '#42abc6');
    color.addColorStop(0.65, '#a3f0fc');
    color.addColorStop(0.8, '#116283');
    color.addColorStop(1, '#10769800');
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-rim, 1);
    c.bezierCurveTo(-rim * 0.47, 0, lean - w, -h * 0.62, lean - w, -h);
    c.quadraticCurveTo(lean, -h - w, lean + w, -h);
    c.bezierCurveTo(lean + w * 0.55, -h * 0.51, rim * 0.68, 2, rim, 2);
    c.quadraticCurveTo(0, 6, -rim, 1);
    c.fill();
    c.save();
    c.clip();
    const glint = c.createLinearGradient(0, -h, 0, 4);
    glint.addColorStop(0, '#c8faff');
    glint.addColorStop(0.38, '#8ad8ff00');
    glint.addColorStop(0.79, '#08496f63');
    glint.addColorStop(1, '#78dbf1b0');
    c.fillStyle = glint;
    c.fillRect(-rim, -h - 3, rim * 2, h + 10);
    c.restore();
  }
  if (t >= 0.105 && t < 0.592) {
    const y = -49 + 449 * (t - 0.262) ** 2 + 19 * Math.exp(-35 * (t - 0.105));
    drop(c, Math.sin(count * 7) * t * 12, y, Math.min(4, 1 + (t - 0.105) * 65), 1.15);
  }
  for (let i = 1; i <= 12; i++) {
    const a = i * 2.4 + count % 6;
    const y = t * (585 * t - 168 - 158 * Math.abs(Math.sin(i * 31)) + 37 * Math.sin(a));
    if (y < 0) drop(c, Math.cos(a) * t * 163, y, 0.63 + 1.1 * Math.abs(Math.cos(i)), 1.18);
  }
  c.restore();
}

export function createWater() {
  const surface = createSurface();
  return (c: CanvasRenderingContext2D, pulses: Pulse[]) => {
    surface?.(c, pulses);
    for (const { age, count } of pulses) {
      if (age < 0.65 + impact) splash(c, age - impact, count);
    }
  };
}
