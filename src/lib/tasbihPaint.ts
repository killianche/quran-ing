import { createArtwork } from './tasbihArt';
import { createWater } from './tasbihWater';
import { isJadeLook, type Look, type Pulse, type JewelLook, type NatureLook } from './tasbih';
const { sin, cos, min, max, abs, floor, PI: pi, exp } = Math,
  T = 2 * pi;
const clamp = (n: number) => min(1, max(0, n)),
  ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
type Paint = string | CanvasGradient | 0 | null;

// Координаты макетов T2, T3 и T5 — 390 × 844. Статические фоны лежат под прозрачным холстом.
export function createPainter(c: CanvasRenderingContext2D) {
  const gradient = (g: CanvasGradient, colors: string[]) => {
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  };
  const lin = (x: number, y: number, u: number, v: number, ...colors: string[]) =>
    gradient(c.createLinearGradient(x, y, u, v), colors);
  const rad = (x: number, y: number, r: number, ...colors: string[]) =>
    gradient(c.createRadialGradient(x, y, 0, x, y, r), colors);
  function shape(p: Path2D, col: Paint, w = 1, stroke?: string) {
    if (col) {
      c.fillStyle = col;
      c.fill(p);
    }
    if (stroke && w) {
      c.lineWidth = w;
      c.strokeStyle = stroke;
      c.stroke(p);
    }
  }
  const path = (d: string, f: Paint, w = 1, s?: string) => shape(new Path2D(d), f, w, s);
  function line(x: number, y: number, u: number, v: number, s: string, w = 1) {
    path('M' + x + ' ' + y + ' L' + u + ' ' + v, 0, w, s);
  }
  function dot(x: number, y: number, r: number, col: Paint, s?: string, w = 1) {
    let p = new Path2D();
    p.arc(x, y, r, 0, T);
    shape(p, col, w, s);
  }
  function oval(x: number, y: number, rx: number, ry: number, col: Paint, s?: string, w = 1) {
    let p = new Path2D();
    p.ellipse(x, y, rx, ry, 0, 0, T);
    shape(p, col, w, s);
  }
  function arc(x: number, y: number, r: number, a: number, b: number, color: string, w = 1) {
    let p = new Path2D();
    p.arc(x, y, r, a, b);
    shape(p, null, w, color);
  }
  function loc(x: number, y: number, angle: number, fn: () => void, z = 1) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(z, z);
    fn();
    c.restore();
  }
  function alpha(a: number, fn: () => void) {
    c.save();
    c.globalAlpha *= clamp(a);
    fn();
    c.restore();
  }
  function pearl(x: number, y: number, r: number, type = 0, roll = 0) {
    const colors = [
      ['#faffdf', '#fff5c6', '#cea264', '#774125', '#b98948'],
      ['#e2ffff', '#72b9ad', '#176563', '#04201f', '#327477'],
      ['#fff', '#fffdf6', '#e1d1b9', '#998066', '#d2b993'],
      ['#a69aea', '#5962b3', '#212462', '#09072d', '#3e4178'],
      ['#ffe4ce', '#ff936b', '#ce533c', '#752437', '#ec6d64'],
    ][type];
    loc(
      x,
      y,
      0,
      () => {
        dot(0, 0, 1, rad(-0.35, -0.47, 1.65, ...colors));
        c.save();
        c.beginPath();
        c.arc(0, 0, 0.995, 0, T);
        c.clip();
        loc(0, 0, roll, () => {
          for (let i = 0; i < 8; i++) {
            const v = 0.54 - i * 0.15;
            path('M-1.2 ' + v + ' q1 -.5 2.5 -.1', null, 0.028, i % 2 ? '#fff1' : '#110f2110');
          }
        });
        c.restore();
        oval(-0.36, -0.49, 0.21, 0.11, '#ffffffaf');
        dot(-0.1, -0.6, 0.037, '#fff');
        arc(0, 0, 0.91, 0.52, 1.21, '#fff5', 0.03);
        arc(0, 0, 0.965, 3.1, 4.8, '#ffffff47', 0.025);
      },
      r,
    );
  }

  function jade(count: number, pulses: Pulse[], night: boolean) {
    // Рисунок повторяется через 20 бусин. Ограничение сохраняет точность при длинном счёте.
    let f = count % 20,
      d = 0;
    for (const { age: u, reverse } of pulses) {
      const direction = reverse ? -1 : 1;
      f -= direction * exp(-12 * u) * (cos(13 * u) + 0.64 * sin(13 * u));
      d += direction * sin(15 * u) * exp(-4 * u) * 24;
    }
    const gold = night ? '#e5be80' : '#996c36';
    const rule = night ? '#bb965e' : '#a68250';
    path('M195 339 L200 345 L195 351 L190 345 Z', night ? gold : '#906e3c');
    line(128, 345, 180, 345, rule, 0.7);
    line(210, 345, 262, 345, rule, 0.7);
    let items = [];
    for (let i = floor(f) - 6; i <= floor(f) + 6; i++) {
      const a = (i - f) * 0.44,
        x = 195 + 244 * sin(a),
        y = 417 + 113 * cos(a) - 52 * sin(a) + d * (0.4 + cos(a) * 0.6);
      if (abs(a) < 1.55) items.push({ a, i, x, y, r: 28 + 23 * cos(a) });
    }
    for (let it of items) {
      let { x, y, r } = it;
      oval(
        x + 7,
        y + 17,
        r * 1.4,
        r * 1.39,
        night
          ? rad(x + 7, y + 17, r * 1.4, '#000e', '#0007', '#0000')
          : rad(x + 7, y + 17, r * 1.4, '#3118077d', '#4328143a', '#43281400'),
      );
    }
    for (let i = 1; i < items.length; i++)
      line(items[i - 1].x, items[i - 1].y, items[i].x, items[i].y, '#916428', 6);
    for (let { x, y, r, i, a } of items.sort((a, b) => abs(b.a) - abs(a.a))) {
      const col = (i + 1) % 5 === 0 ? 0 : i % 4 === 0 ? 2 : 1;
      pearl(x, y, r, col, -f * (1 + T / 10) + i);
      if (night) arc(x, y, r - 0.55, 2.9, 5.95, col === 1 ? '#a7fae3a8' : '#fff0b9aa', 1.1);
      loc(x, y, -0.22 - a * 0.6, () => {
        if (col === 0) {
          c.save();
          c.beginPath();
          c.arc(0, 0, r, 0, T);
          c.clip();
          for (let j = -7; j <= 7; j++) {
            let v = r * sin(j * 0.205);
            path('M' + v + ' ' + -r + ' Q' + v * 1.45 + ' 0 ' + v + ' ' + r, 0, 1.1, '#59340e83');
            path(
              'M' + (v + 1.6) + ' ' + -r + ' Q' + (v * 1.45 + 1.6) + ' 0 ' + (v + 1.6) + ' ' + r,
              0,
              1.2,
              '#fff8d687',
            );
          }
          c.restore();
        }
        for (let side of [-1, 1]) {
          let q = side * r * 0.94;
          oval(q, 0, 3, r * 0.295, lin(0, -14, 0, 14, '#774729', '#ffedbc', '#b88540', '#59300e', '#e1c195'));
        }
      });
    }
    for (let i = 0; i < 2; i++)
      loc(195, 530 + d, pi * i, () => arc(0, 0, 62, -pi * 0.64, -pi * 0.36, gold, 1.6));
  }

  let water: ReturnType<typeof createWater> | undefined;

  function lamp(x: number, y: number, z: number, a: number) {
    loc(
      x,
      y,
      a,
      () => {
        dot(0, 0, 74, rad(0, 0, 74, '#ffd472ba', '#ff922e48', '#fc352000'));
        path('M-13 17L-19 -19Q0 -29 19 -19L13 17Z', rad(0, 13, 37, '#fffee0', '#ffbc39', '#fa432c'));
        path('M-13 17L-19 -19L-11 -20L-8 18', '#d432206b');
        path('M12 17L15 -20L19 -19L13 17', '#bf301e73');
        line(-10, -20, -8, 16, '#fff4af87', 0.75);
        line(11, -20, 8, 16, '#fff3b25a', 0.7);
        oval(0, 17, 13, 4, '#fff8b3', '#fa8e42', 1);
        oval(0, 17, 10, 1.6, '#ffb136');
        dot(0, 15, 3, '#fffede');
      },
      z,
    );
  }

  function lanterns(pulses: Pulse[]) {
    for (let i = 0; i < 13; i++) {
      let x = (i % 2 ? 330 : 52) + 42 * sin(i * 36),
        y = 525 - ((i * 73) % 455);
      alpha(ease((y - 103) / 70), () => lamp(x, y, 0.13 + (0.19 * (i % 3)) / 2, sin(i) * 0.18));
    }

    lamp(313, 316, 0.81, -0.06);
    lamp(51, 397, 0.46, 0.14);
    for (const { age: u, count } of pulses) {
      const side = count % 2 ? 1 : -1,
        a = count % 16;
      let x = 195 + side * min(131, 136 * ease(u * 0.65)) + 16 * sin(u * 1.5) * cos(a * 3);
      let y = 557 - 109 * u + 7 * sin(u * 4);
      alpha(ease(u / 0.09) * ease((y - 112) / 55), () =>
        lamp(x, y, (1.35 - 0.214 * u) * (0.5 + 0.5 * ease(u / 0.26)), 0.17 * sin(u * 3 + a * 6)),
      );
    }
    for (let i = 0; i < 28; i++)
      dot(195 + 128 * sin(i * 9.4), 570 - ((i * 97) % 173), 0.45 + (i % 4) * 0.27, '#ffe691b5');
  }

  const artwork = createArtwork(c);
  return (look: Exclude<Look, JewelLook | NatureLook>, count: number, pulses: Pulse[]) => {
    const { width, height } = c.canvas;
    c.resetTransform();
    c.clearRect(0, 0, width, height);
    if (look === 'ink' || look === 'astrolabe') return artwork(look, count, pulses);
    const sx = width / 390,
      sy = height / 844;
    const scale = isJadeLook(look) ? min(sx, sy * 1.36) : min(sx, sy * 1.15);
    c.setTransform(scale, 0, 0, scale, width / 2 - scale * 195, (sy - scale) * 534);
    c.lineCap = c.lineJoin = 'round';
    if (isJadeLook(look)) jade(count, pulses, look === 'jade-night');
    else if (look === 'water') {
      water ??= createWater();
      water(c, pulses);
    } else lanterns(pulses);
  };
}
