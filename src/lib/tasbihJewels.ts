import { createTasbihTools } from './tasbihTools';
import type { JewelLook } from './tasbih';

export const jewelLifetime = { chronometer: 0.73, steel: 0.72, pearl: 1.01, eclipse: 0.9 };
const { cos, sin, PI, sqrt, pow, abs, min, max, floor, exp, atan2, hypot } = Math,
  T = 2 * PI;
const clamp = (x: number) => min(1, max(0, x));
const jewelMaps: HTMLCanvasElement[] = [];

// Physical coordinates follow the 390 × 844 dial. Keep the optical axis fixed on resize.
export function createJewelPainter(ctx: CanvasRenderingContext2D, look: JewelLook) {
  let c = ctx,
    seed = 17,
    dpr = 1;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const { paint, lin, vert, rad, circ, box, poly, ln, shadow, clearShadow, local, star, txt, arc } =
    createTasbihTools(c, () => dpr);
  const gold = ['#e6a161', '#fff5cd', '#efb371', '#fff0b5', '#d69254'];
  function glint(x: number, y: number, r: number, f = '#ffe4a5') {
    if (r <= 0) return;
    circ(x, y, 3 * r, rad(x, y, 3 * r, f + 'b0', f + '00'));
    star(x, y, r, 4, '#fffbe4', null, 1, 0.16);
  }
  function watch(n: number, s: number, k: number, t: number) {
    // A jumping peripheral indicator leaves the entire center readable.
    let x = 194,
      y = 414,
      a = (s * T) / 60 - PI / 2;
    arc(x, y, 113, -PI / 2, PI * 1.5, '#e3b36b55', 0.52);
    arc(x, y, 113, -PI / 2, ((s % 60) * T) / 60 - PI / 2, '#ffc783', 1.45);
    for (let i = 0; i < 60; i++)
      local(x, y, (i * T) / 60, () => ln(0, -109, 0, i % 5 ? -107 : -103, '#ffe1a4bc', i % 5 ? 0.55 : 1));
    local(x, y, a, () => {
      shadow('#0a0907', 4, 1, 1);
      poly(
        [
          [102, 0],
          [124, -5],
          [161, 0],
          [124, 5],
        ],
        lin(0, -5, 0, 5, ...gold),
        '#663c1d',
        0.5,
      );
      clearShadow();
      poly(
        [
          [110, 0],
          [124, -2.5],
          [144, 0],
          [124, 2.5],
        ],
        '#ae192a',
      );
      glint(151, 0, 12 * k);
    });
    local(194, 548, 0, () => {
      for (let j = 0; j < 2; j++) {
        let radius = 31 - 4 * j;
        arc(0, 0, radius, s * 0.57 + j * PI, s * 0.57 + j * PI + PI * 0.9, lin(-27, 0, 27, 0, ...gold), 1.5);
      }
      for (let j = 0; j < 3; j++)
        local(0, 0, s * 0.57 + (j * T) / 3, () => {
          circ(0, 30, 2.4, '#9a102e', '#ffde8f', 1);
          glint(0, 30, k * 4);
        });
    });
    shadow('#020704', 3, 0, 2);
    txt(n, x, y - 6, 183, 127, vert(-50, 50, ...gold), 500, undefined, 1 + 0.03 * k);
    clearShadow();
    for (let j of [0, PI]) {
      let v = j + 1.6 + t * 1.4;
      glint(x + 199 * cos(v), y + 199 * sin(v), 15 * k);
    }
  }
  const cycle = (s: number) => (s === 0 ? 0 : s % 33 || 33);
  function enamel(n: number, s: number, k: number, t: number) {
    let x = 194.5,
      y = 388,
      blue = '#0b2b55',
      copper = '#9c622d',
      a = (T * s) / 33;
    local(x, y, 0, () => {
      for (let i = 0; i < 33; i++)
        local(0, 0, (i * T) / 33, () => {
          let done = clamp(cycle(s) - i);
          ln(0, -101, 0, i % 11 ? -98 : -93, i % 11 ? '#795c4088' : blue, 0.84);
          if (done) circ(0, -101, done * 1.65, blue);
        });
      circ(0, 0, 104, null, '#623d2094', 0.65);
      circ(0, 0, 108, null, '#66696d61', 0.46);
      local(0, 0, a, () => {
        shadow('#3318006b', 2, 1, 2);
        poly(
          [
            [-1, -158],
            [-3, -120],
            [0, -88],
            [3, -120],
          ],
          lin(-3, 0, 3, 0, ...gold),
          copper,
          0.54,
        );
        clearShadow();
        circ(0, -120, 5.6, vert(-126, -115, ...gold), copper, 0.6);
        circ(0, -120, 3.2, blue);
        glint(0, -131, k * 8);
      });
      local(0, 70, 0, () => {
        circ(0, 0, 25, lin(-24, -24, 24, 24, ...gold), copper, 0.6);
        circ(0, 0, 23, rad(-6, -5, 29, '#fffdf4', '#eee6d7', '#c3ab91'), blue, 0.6);
        for (let i = 0; i < 12; i++)
          local(0, 0, (i * T) / 12, () => ln(0, -21, 0, i % 3 ? -19 : -16, blue, i % 3 ? 0.7 : 1.3));
        local(0, 0, a * 3, () => {
          poly(
            [
              [-1.6, 4],
              [0, -19],
              [1.6, 4],
              [0, 8],
            ],
            blue,
          );
          circ(0, 0, 2.7, copper);
        });
      });
      for (let i = -1; i <= 1; i++) {
        let active = floor(s / 33) % 3;
        circ(i * 13, -77, 3.7, i <= active - 1 ? blue : null, copper, 0.9);
      }
      txt(n, 0, -14, 161, 121, vert(-44, 46, '#102d57', '#071b33', '#1d4788'), 500, undefined, 1 + 0.028 * k);
      glint(185 * cos(2.9 + 1.5 * t), 185 * sin(2.9 + 1.5 * t), 14 * k);
    });
  }
  function material(id: number) {
    if (jewelMaps[id]) return jewelMaps[id];
    const tile = document.createElement('canvas'),
      N = 128;
    tile.width = tile.height = N;
    const g = tile.getContext('2d')!,
      buf = g.createImageData(N, N),
      out = buf.data;
    for (let i = 0; i < N * N; i++) {
      let x = (((i % N) + 0.5) * 2) / N - 1,
        y = ((floor(i / N) + 0.5) * 2) / N - 1,
        h = 1 - x * x - y * y;
      if (h < 0) continue;
      let z = sqrt(h),
        u = 2 * x * z,
        v = 2 * y * z,
        w = 2 * h - 1,
        edge = pow(1 - z, 3);
      let soft = clamp(0.49 - 0.26 * x - 0.42 * y + 0.17 * z),
        stripe = sin(12 * x + 7 * sin(y * 4 + z * 6) + z * 6);
      let panel =
        clamp(28 * (0.39 - abs(v + 0.63))) * clamp(24 * (0.64 - abs(u + 0.34))) * clamp(10 * (w + 0.18));
      let strip =
        clamp(45 * (0.06 - abs(u * 0.91 + v * 0.32 - 0.77))) * clamp((0.46 - v) * 6) * clamp(w * 8 + 1.3);
      let pin = exp(-85 * ((u + 0.37) ** 2 + (v + 0.52) ** 2)) * clamp(w * 5);
      let f = exp(-3.1 * ((x + 0.34) ** 2 + (y + 0.38) ** 2)),
        b = exp(-8 * ((x - 0.31) ** 2 + (y - 0.6) ** 2)),
        rim = exp(-52 * (z - 0.38) ** 2);
      let base, light;
      if (id === 0) {
        let m =
          0.68 +
          0.11 * stripe +
          0.12 * cos(18 * y + 12 * x + stripe * 2) +
          0.05 * cos(43 * x + 24 * sin(y + z)) +
          random() * 0.09;
        let q = (0.14 + f * 0.94 + 1.33 * b + 0.52 * rim) * m;
        base = [2 + 16 * q, 12 + 144 * q, 9 + 115 * q];
        light = panel * 0.42 + pin + 0.26 * strip + 0.43 * edge;
      } else if (id === 1) {
        let wash = sin(12 * z + 3 * y + 5 * x + 0.4 * stripe);
        let q = 112 + 44 * soft + 99 * f + 67 * b + 54 * rim + 8 * wash + random() * 5;
        base = [q + 13 + 7 * wash, q - 2 + 4 * sin(x * 8 + z * 3), q - 13 - 10 * wash + 13 * x];
        light = panel * 0.12 + pin * 0.43 + 0.13 * strip + 0.44 * edge;
      } else if (id === 2) {
        let q = 5 + 19 * f + 54 * rim + 18 * b + 14 * pow(soft, 7);
        base = [q + 82 * b, q + 21 * b, q * 0.97];
        light = panel * 0.37 + pin + 0.31 * strip + 0.49 * edge;
      } else {
        let q =
          17 +
          135 * clamp(0.58 - w * 0.8) +
          61 * (sin(10 * u + 8 * v) * 0.5 + 0.5) +
          88 * clamp(1 - abs(v + 0.1) * 9) +
          50 * soft;
        base = [q * 1.18 + 16, q * 0.84, q * 0.54];
        light = panel * 0.72 + pin + 0.59 * strip + 0.4 * edge;
      }
      for (let l = 0; l < 3; l++) out[4 * i + l] = base[l] + light * 238;
      out[i * 4 + 3] = 255 * clamp(h * N * 0.33);
    }
    g.putImageData(buf, 0, 0);
    return (jewelMaps[id] = tile);
  }
  function jewel(x: number, y: number, r: number, id: number, tilt = 0) {
    local(x, y, tilt, () => {
      c.drawImage(material(id), -r, -r, r * 2, r * 2);
    });
  }
  function twine(n: number, s: number, k: number) {
    const dark = look === 'eclipse',
      cy = 389;
    let q = s % 33 || (s ? 33 : 0);
    let balls = [],
      a0 = -PI / 2;
    function curve(a: number, j: number) {
      let phase = j * PI + s * 0.27,
        r,
        dx,
        dy,
        z;
      if (!dark) {
        let w = 2 * a + phase;
        r = 140 + 21 * sin(w);
        dx = cos(a) * r + 4 * cos(w + 0.3);
        dy = sin(a) * (219 + 23 * sin(w)) + 7 * k * cos(3 * a);
        z = 108 * cos(w);
      } else {
        let w = a + s * 0.115;
        let tilt = (j ? -0.82 : 0.71) + 0.16 * cos(0.45 * s + j);
        let h = 155 * cos(w),
          v = (j ? 121 : 111) * sin(w);
        dx = h * cos(tilt) - v * sin(tilt);
        dy = (h * sin(tilt) + v * cos(tilt)) * 1.45;
        z = (j ? 94 : -89) * sin(w);
      }
      let mag = 820 / (850 - 0.84 * z);
      return [195 + dx * mag, cy + dy * mag, mag, z];
    }
    for (let j = 0; j < 2; j++) {
      let m = j ? (!dark ? 66 : 99) : 33;
      const size = (a: number) => {
        if (j) return !dark ? 6.7 : 5.7;
        if (!dark) return 11.8 + 2.34 * (1 + cos(a - PI * 0.5));
        return 13.3 + 1.3 * cos(a * 3);
      };
      // Integrate projected distance in local bead diameters, then invert by bisection.
      let pts = new Path2D(),
        cum = [0],
        total = 0,
        last: number[] = [];
      for (let i = 0; i <= 264; i++) {
        let a = a0 + (T * i) / 264,
          p = curve(a, j);
        pts.lineTo(p[0], p[1]);
        if (i) {
          let w = hypot(p[0] - last[0], p[1] - last[1]) / (p[2] * size(a));
          total += w;
          cum.push(total);
        }
        last = p;
      }
      paint(pts, null, !dark ? '#9c6c35b0' : '#ffcc7eca', 1.23);
      for (let i = 0; i < m; i++) {
        let target = (total * ((((i + (j ? -s : s)) % m) + m) % m)) / m;
        let left = 0,
          right = 264;
        while (right > left + 1) {
          let mid = (left + right) >> 1;
          if (cum[mid] <= target) left = mid;
          else right = mid;
        }
        let f = (target - cum[left]) / (cum[right] - cum[left]),
          a = a0 + (T * (left + f)) / 264;
        let [x, y, sc, z] = curve(a, j);
        let r = size(a);
        if (j) r = !dark ? (i % 2 ? 3.25 : 6.7) : i % 3 ? 2.1 : 5.7;
        else r *= min(1.09, total / (m * 2.37));
        let [u, v] = curve(a + 0.005, j);
        let axis = atan2(v - y, u - x);
        balls.push({ x, y, r: r * sc, z, j, i, axis, a });
      }
    }
    balls.sort((a, b) => a.z - b.z);

    for (let { x, y, r, z, j, i, axis, a } of balls) {
      let metal = j ? dark || i % 2 : i % 11 === 0;
      if (r >= 4) {
        c.save();
        c.globalAlpha = !dark ? 0.28 : 0.48;
        circ(
          x + r * 0.2,
          y + 0.41 * r,
          r * 1.5,
          rad(x + r * 0.2, y + 0.41 * r, r * 1.5, '#160d03eb', '#160d0399', '#160d0300'),
        );
        c.restore();
      }
      if (!j)
        local(x, y, axis, () => {
          for (let side of [-1, 1]) {
            if (metal) box(r * side - 2, -r * 0.48, 4, r * 0.96, 1, vert(-r * 0.5, r * 0.5, ...gold));
            jewel(side * (r + 1.5), 0, metal ? 2.35 : 1.68, 3);
          }
        });
      jewel(x, y, r, metal ? 3 : dark ? 2 : 1, 0.24 * sin(a + s * 0.39));
      if (!j && metal) {
        local(x, y, axis, () => {
          let g = vert(-r, r, ...gold);
          circ(0, 0, r * 0.8, null, '#5f320e', 0.8);
          star(0, 0, r * 0.77, 10, '#6d360c', g, 1, 0.65);
          circ(0, 0, r * 0.44, g);
          jewel(0, 0, r * 0.35, dark ? 2 : 0);
        });
        glint(x - r * 0.52, y - r * 0.5, 3.2 + k * 7);
      }
      if (!j && z < 0) {
        circ(x, y, r, !dark ? '#9367371a' : '#03070833');
      }
      if (!j && i === 0) {
        glint(x - r * 0.27, y - r * 0.32, 5 + 9 * k);
      }
    }
    let leaf = !dark ? '#795338' : '#ffc286';
    for (let i = 0; i < 33; i++) {
      let a = (i - 16) * 0.078,
        h = clamp(q - i),
        r = dark ? 75 : 80;
      local(195, cy, PI / 2 - a, () => {
        c.globalAlpha = 0.36 + h * 0.64;
        if (h) jewel(r, 0, i % 11 === 10 ? 3.15 : 2.25, 3);
        else circ(r, 0, 1.25, leaf);
      });
    }
    if (dark) {
      for (let j = 0; j < 4; j++) {
        let a = s * 0.37 + j * PI * 0.5;
        arc(195, cy, 95 + k * j * 2, a, a + 0.36, leaf + '77', 1);
      }
      for (let i = 0; i < 2; i++)
        glint(195 + cos(s * 0.37 + i * PI) * 95, cy + sin(s * 0.37 + i * PI) * 95, 3 + 7 * k, '#ffb768');
    }
    let ink = !dark ? '#503523' : vert(-43, 46, ...gold);
    txt(n, 195, cy - 6, 141, 118, ink, 500, undefined, 1 + k * 0.038);
  }
  function eclipse(context: CanvasRenderingContext2D) {
    const { rect, rad, ln, local, shadow, clearShadow, circ } = createTasbihTools(context, () => 2);
    rect(0, 0, 390, 844, rad(195, 389, 446, '#402519', '#1b1718', '#0b0d10', '#070809'));
    for (let i = 0; i < 1750; i++) circ(390 * random(), 844 * random(), 0.18 + random() ** 6, '#ffd7a976');
    local(195, 389, 0, () => {
      for (let i = 0; i < 1600; i++) {
        let a = random() * T,
          d = 94 + random() ** 4 * (20 + 81 * pow(abs(cos(a - 0.94)), 9));
        ln(94 * cos(a), 94 * sin(a), d * cos(a), d * sin(a), '#ffa4551b', 0.6);
      }
      shadow('#ffa14d', 35);
      circ(0, 0, 95, '#000', '#ffdba5', 2.15);
      shadow('#ff9b49', 8);
      circ(0, 0, 94, rad(-20, -24, 154, '#131516', '#090c10', '#030406'), '#ffbc69', 1.7);
      clearShadow();
    });
  }

  // Render the corona once. Only the beads and highlights move on subsequent frames.
  let sky: HTMLCanvasElement | undefined;
  if (look === 'eclipse') {
    sky = document.createElement('canvas');
    sky.width = 780;
    sky.height = 1688;
    const layer = sky.getContext('2d')!;
    layer.scale(2, 2);
    eclipse(layer);
  }
  const paintLook = look === 'chronometer' ? watch : look === 'steel' ? enamel : twine;
  return (count: number, position: number, t: number) => {
    const node = ctx.canvas;
    const scale = Math.min(node.width / 390, node.height / 740);
    const cx = (node.width - 390 * scale) / 2,
      cy = (node.height - 844 * scale) / 2;
    dpr = scale;
    ctx.resetTransform();
    ctx.clearRect(0, 0, node.width, node.height);
    ctx.setTransform(scale, 0, 0, scale, cx, cy);
    if (sky) ctx.drawImage(sky, 0, 0, 390, 844);
    paintLook(count, position, t === 1 ? 0 : sin(t * PI), t);
  };
}
