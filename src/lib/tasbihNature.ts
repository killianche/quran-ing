import type { NatureLook } from './tasbih';
import { createTasbihTools, type Fill } from './tasbihTools';
const { min, max, sin, cos, PI, exp, sqrt, atan2 } = Math,
  T = PI * 2;
const clamp = (v: number) => max(0, min(1, v)),
  ease = (x: number) => 1 - (1 - clamp(x)) ** 3;
type XY = [number, number];
type Wave = { x: number; y: number; step: number; t: number; k: number };
export const natureLifetime = { polar: 1.9, forge: 1.61, jellyfish: 2.12 };
export function createNaturePainter(c: CanvasRenderingContext2D, look: NatureLook) {
  let dpr = 1,
    seed = 0;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const { rect, lin, vert, rad, paint, circ, box, poly, ln, shadow, clearShadow, local, star, txt, arc } =
    createTasbihTools(c, () => dpr);
  const path = (d: string, ...args: [Fill | null, Fill?, number?]) => paint(new Path2D(d), ...args);
  function trace(points: number[][], color: Fill, width = 1) {
    const line = new Path2D();
    for (const [x, y] of points) line.lineTo(x, y);
    paint(line, null, color, width);
  }
  const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t)),
    span = (t: number, a: number, b: number) => clamp((t - a) / (b - a)),
    sweep = (t: number, a: number, b: number) => smooth(span(t, a, b)),
    bell = (t: number, a: number, b: number) => {
      let q = span(t, a, b);
      return q <= 0 || q >= 1 ? 0 : sin(q * PI);
    };
  const alpha = (opacity: number, fn: () => void) => {
    if (opacity <= 0.0001) return;
    c.save();
    c.globalAlpha *= clamp(opacity);
    fn();
    c.restore();
  };
  const plus = (fn: () => void) => {
    c.save();
    c.globalCompositeOperation = 'lighter';
    fn();
    c.restore();
  };
  const oval = (x: number, y: number, rx: number, ry: number, f: Fill | null, s?: Fill, w = 1, a = 0) => {
    let p = new Path2D();
    p.ellipse(x, y, rx, ry, a, 0, T);
    paint(p, f, s, w);
  };
  const glow = (x: number, y: number, r: number, f: string) => {
    if (r > 0) circ(x, y, r, rad(x, y, r, f, f.slice(0, 7) + '00'));
  };
  const metal = ['#93551f', '#ffea95', '#ce7c1e', '#fffac1', '#edac38', '#804114'];
  const mix = (a: number, b: number, t: number) => a + (b - a) * t,
    seg = (a: XY, b: XY, d: XY, e: XY, f: [Fill, number]) => {
      let p = new Path2D();
      p.moveTo(...a);
      p.bezierCurveTo(...b, ...d, ...e);
      paint(p, null, ...f);
    };
  function digit(n: number, y: number, color: Fill, f = 0, size = 158) {
    local(195, y, 0, () => {
      c.scale(1 + f * 0.038, 1 + f * 0.038);
      c.scale(1.15, 0.81);
      glow(0, 0, 143, '#000512a6');
      c.scale(1 / 1.15, 1 / 0.81);
      shadow('#020813', 6, 0, 3);
      txt(n, 0, 0, 298, size, color, 520);
      clearShadow();
    });
  }
  function touchFlare(x: number, y: number, t: number, r: number, g: string) {
    let a = bell(t, 0, 0.35);
    if (!a) return;
    plus(() =>
      alpha(a, () => {
        glow(x, y, 47, g + '63');
        for (let j = 0; j < 22; j++) {
          let angle = j * 2.399,
            b = sin(j * 29) * 0.4 + 0.75,
            r0 = b * r * ease(t * 3);
          ln(
            x + r0 * cos(angle),
            y + r0 * sin(angle),
            x + r0 * 0.93 * cos(angle),
            y + r0 * 0.93 * sin(angle),
            g + 'bf',
            0.6 + 1.1 * b,
          );
        }
      }),
    );
  }
  // Weight overlapping taps by their current strength to avoid jumps.
  function focusPoint(waves: Wave[]) {
    let sum = 0,
      X = 0,
      Y = 0;
    for (let e of waves) {
      let w = e.k * e.k;
      sum += w;
      X += e.x * w;
      Y += e.y * w;
    }
    return sum ? { X: X / sum, Y: Y / sum } : { X: 195, Y: 440 };
  }
  // Two translucent curtains move independently above the still stars.
  function drape(s: number, q: number, tint: string, X: number, Y: number) {
    let angle = 0.43 * sin(s * 0.9 + q),
      phase = s * 0.95 + q * 2.3,
      l = 230;

    let brush = vert(
      0,
      -1,
      tint + '00',
      [0.06, tint + 'bc'],
      [0.15, tint + '77'],
      [0.48, tint + '35'],
      tint + '00',
    );
    for (let i = -36; i < 251; i++) {
      let x = i * 1.9,
        z = x * 0.016,
        p = z + phase,
        v = sin(p) * 0.68 + 0.19 * sin(p * 2.1 + 0.34) + 0.13 * sin(z * 6 + phase),
        fr = sin(2.1 * z - s * 0.47);
      let y = 195 + q * 22 + 44 * v + fr * 22 + Y * (0.3 + 0.7 * exp(-((x - X) ** 2) / 21000));
      let a = 0.42 + 0.49 * sin(p * 1.42 + 2) ** 2,
        h = l * (0.81 + 0.21 * fr + 0.17 * random()),
        rot = angle + 0.15 * sin(p * 0.75);

      c.save();
      c.translate(x, y);
      c.rotate(rot);
      c.scale(1, h);
      c.globalAlpha *= a * (0.25 + 0.7 * random());
      rect(-1.5, -1, 3, 1, brush);
      c.restore();
    }
  }
  function north(n: number, s: number, waves: Wave[], k: number) {
    let { X, Y } = focusPoint(waves);
    c.save();
    c.beginPath();
    c.rect(0, 0, 390, 561);
    c.clip();
    plus(() => {
      alpha(0.25 + 0.54 * k, () => drape(s, 0, '#15ed97', X, k * min(172, Y * 0.4)));
      alpha(0.16 + 0.4 * k, () => drape(-s * 0.8, 1, '#38bbb6', X, 125 * k));
    });
    c.restore();
    seed = 891;
    for (let i = 0; i < 310; i++) {
      let x = random() * 390,
        y = random() * 560,
        r = 0.24 + 0.87 * random() ** 4;
      circ(x, y, r, i % 3 === 0 ? '#fff7e6' : '#ecf7ffcb');
    }
    plus(() => {
      for (let { x, y, t, step, k: f } of waves) {
        seed = step * 97;
        for (let j = 0; j < 5; j++) {
          let g = span(t, 0.035 * j, 0.59 + 0.073 * j),
            u = x + (j === 0 ? 0 : random() * 364 - 182),
            v = min(525, y * 0.61 + 128) + random() * 61 - 33;
          let a = mix(u + 284, u - 121, g),
            b = mix(v - 396, v + 62, g),
            d = 98 + random() * 45;
          alpha(sin(PI * g) * (j ? 0.47 : 0.95), () => {
            ln(
              a,
              b,
              a + d,
              b - d * 1.13,
              lin(a, b, a + d, b - d * 1.13, '#fff', '#a4ffde76', '#76cfff00'),
              j ? 1.05 : 2.1,
            );
            for (let i = 0; i < 18; i++) {
              let l = random() * d;
              circ(a + l, b - l * 1.13 + random() * 3, random() * 0.8, '#ffffffa0');
            }
          });
        }
        alpha(f, () => {
          glow(79, 666, 77, '#ffac5059');
          glow(267, 594, 69, '#ffebb157');
        });
        let v = 670;
        alpha(f * 0.52, () => {
          for (let j = 0; j < 55; j++) {
            let a = (j / 55 + t) % 1,
              w = random() * 41,
              g = x + 65 * sin(a * 7 + t) + random() * 42 - 21;
            ln(g - w, v + a * 78, g + w, v + a * 78, '#30ffa769', 0.41 + random() * 1.15);
          }
          for (let j = 0; j < 4; j++) {
            let a = (j * 0.23 + t) % 1;
            oval(mix(x, 195, 0.43), v + 35, 143 * a, 24 * a, null, '#69ffe597', 0.69);
          }
        });
        touchFlare(x, y, t, 86, '#adffeb');
      }
    });
    let y = 372;
    digit(n, y, vert(-59, 55, '#ffffff', '#f6ffff', '#91f8d2'), k, 159);
  }
  function sparks(x: number, y: number, t: number, count: number, strength: number, offset = 0) {
    plus(() => {
      for (let i = 0; i < count; i++) {
        let start = random() * 0.17,
          dt = span(t, start, 1),
          a = PI * (0.04 + 0.92 * random()),
          v = (180 + random() ** 0.6 * 507) * strength;
        let vx = v * cos(a) + offset,
          vy = v * sin(a),
          r = 0.37 + random() ** 3 * 2.4;
        let h = dt * (1.17 + random() * 0.53),
          u = x + vx * h,
          vv = y - h * vy + 506 * h * h;
        if (h <= 0 || h > 1.29 || u < 0 || u > 390 || vv > 714) continue;
        let dx = vx * 0.032,
          dy = (1012 * h - vy) * 0.032;
        alpha(min(1, (1.29 - h) * 1.6) * min(1, dt * 24), () => {
          if (i % 4 === 0) glow(u, vv, r * 7, '#ff5e136e');
          ln(u - dx, vv - dy, u, vv, lin(u - dx, vv - dy, u, vv, '#ff350000', '#ff5a22b8', '#ffd579'), r);
          circ(u, vv, r * 0.85, i % 2 ? '#ffbf58' : '#fff297');
        });
      }
    });
  }
  function plume(x: number, y: number, t: number, w: number) {
    plus(() =>
      alpha(bell(t, 0.01, 1), () => {
        for (let i = 0; i < 14; i++) {
          let a = i * 2.4 + t * 8,
            l = sin(a) * w;
          let u = x + cos(i * 5) * w * 0.64,
            v = y - (44 + i * 8) * t;
          glow(u + l * 0.44, v, w * 0.79, '#efb8990e');
          seg(
            [u, y],
            [u + l, y - 51],
            [u - l * 1.4, v - 66],
            [u + l, v - 125],
            [vert(y, v - 125, '#ff722a51', '#beaa9515', '#fff0'), 2 + (i % 5)],
          );
        }
      }),
    );
  }
  // Pivot the hammer so its face meets the billet at y=620.
  function hammer(x: number, y: number, angle: number) {
    local(x, y, angle, () => {
      box(
        -7,
        -13,
        380,
        29,
        7,
        vert(-13, 16, '#311708', '#ab6938', '#5d3018', '#341606', '#c87124'),
        '#1d0e08',
        2,
      );
      for (let i = 0; i < 65; i++) {
        let u = 42 + random() * 201,
          v = random() * 25 - 11;
        ln(u, v, u + random() * 139, v + sin(i) * 1.8, '#f4b46641', 0.77);
      }
      let steel = lin(
        -50,
        0,
        51,
        0,
        '#1a1412',
        '#c4a077',
        '#5e5148',
        '#877568',
        '#382e29',
        '#231e1e',
        '#998475',
        '#403332',
      );
      for (let i = 0; i < 23; i++)
        local(171 + i * 8, 1, 0.24, () =>
          box(
            -4,
            -17,
            9,
            34,
            1.8,
            vert(-17, 17, '#d59e63', '#502815', '#1c0b04', '#502114', '#9a531b'),
            '#1a0d08',
            0.6,
          ),
        );
      for (let u of [53, 68, 158, 341]) box(u, -17, 11, 35, 2, vert(-17, 18, ...metal), '#2a1d12', 1);
      path(
        'M-48 -62L-36 -73 H34 L45 -63 V-41 L37 -28 V32 L46 53 V70 L40 77 H-42 L-49 67 V52 L-40 29 V-28 L-48 -43Z',
        steel,
        '#d3b387',
        0.94,
      );
      path(
        'M-39 -45L-30 -60H28 L39 -47L29 -25 V33 L36 47 H-39L-31 30V-29Z',
        vert(-60, 51, '#685b51', '#423830', '#30292b', '#5b3a27'),
        '#211916',
        1.3,
      );
      box(-46, -66, 89, 14, 2, vert(-66, -52, '#e0c696', '#95816a', '#32261a', '#655240'));
      for (let u of [-46, -39, 43, 35]) ln(u * 0.76, -29, u * 0.76, 27, '#e5d9c255', 0.87);
      for (let i = 0; i < 450; i++)
        circ(
          random() * 57 - 29,
          random() * 99 - 51,
          0.35 + random() * 0.8,
          i % 2 ? '#f0c99638' : '#09060354',
        );
      for (let j = 0; j < 3; j++)
        circ(0, 0, 27 - j * 3, j === 0 ? '#161417' : null, j % 2 ? '#6f4923' : '#c7a777', 1.28);
      for (let i = 0; i < 16; i++) circ(24 * cos((i * T) / 16), 24 * sin((i * T) / 16), 1.24, '#ffda91');
      star(0, 0, 19, 8, lin(-15, -17, 9, 21, ...metal), '#fdcc7c', 0.7, 0.65);
      star(0, 0, 13, 8, '#271812');
      circ(0, 0, 6, steel, '#efd69c');
      box(-48, 50, 93, 20, 2, vert(50, 70, '#342620', '#755036', '#311e18', '#b86d36', '#ffac51'));
      ln(-40, 76, 39, 76, '#fff6be', 1.6);
    });
  }
  function smith(n: number, s: number, waves: Wave[], k: number) {
    let z = waves[waves.length - 1],
      t = z?.t ?? 1,
      x = 205 + ((z?.x ?? 195) - 195) * 0.433,
      q = span(t, 0.087, 0.258),
      recoil = bell(t, 0.258, 0.56);
    x = mix(207, x, sweep(t, 0, 0.19) * (1 - sweep(t, 0.59, 1)));
    let a =
      0.455 + 0.148 * bell(t, 0, 0.12) - 0.455 * q ** 2 + 0.455 * ease(span(t, 0.268, 1)) + 0.045 * recoil;
    if (waves.length > 1) {
      let prev = waves[waves.length - 2],
        b = prev.t,
        u =
          0.455 +
          0.148 * bell(b, 0, 0.12) -
          0.455 * span(b, 0.087, 0.258) ** 2 +
          0.455 * ease(span(b, 0.268, 1)) +
          0.045 * bell(b, 0.258, 0.56);
      let px = mix(207, 205 + (prev.x - 195) * 0.433, sweep(b, 0, 0.19) * (1 - sweep(b, 0.59, 1)));
      let m = sweep(t, 0, 0.15) * sweep(1 - t, 0, 0.15);
      x = mix(px, x, m);
      a = mix(u, a, m);
    }
    let y = 543 - sin(a) * 243;
    plus(() => {
      glow(219, 630, 89 + 38 * k, '#ff47084e');
      for (let i = 0; i < 36; i++) {
        let u = random() * 390,
          v = 691 - ((random() * 411 + 87 * s) % 411);
        alpha((v - 280) / 412, () => ln(u, v, u + 2, v + random() * 8, '#ff973465', 1.4));
      }
    });
    for (let e of waves) {
      touchFlare(e.x, e.y, e.t, 83, '#ffae3f');
      let u = 205 + (e.x - 195) * 0.433,
        p = span(e.t, 0.25, 1);
      seed = 87 * e.step;
      if (p > 0) plume(u, 620, p, 64);
    }
    seed = 715;
    alpha(0.29 * bell(t, 0.14, 0.26), () => {
      for (let j = 0; j < 24; j++) {
        let r = 197 + random() * 89;
        arc(x + 243, 543, r, PI + a, PI + 0.68, '#ffb14f', random() * 2);
      }
    });
    hammer(x, y, a);
    for (let i = 0; i < 11; i++) {
      let d = clamp(((s % 11.001) - i) * 1.9);
      alpha(d * 0.76, () => star(126 + i * 19.5, 631, 6, 4, '#922605', '#ffb44e', 0.6, 0.49));
    }
    let punch = 0;
    for (let e of waves) {
      let u = 205 + (e.x - 195) * 0.433,
        p = span(e.t, 0.245, 1),
        hit = bell(p, 0, 0.27);
      seed = 993 * e.step;
      if (!p) continue;
      punch = max(punch, hit);
      plus(() => {
        alpha(hit * 0.86, () => {
          glow(u, 620, 194, '#ff6506ba');
          glow(u, 619, 74, '#ffdd85');
          oval(u, 621, 153, 3.6, '#ffbc67b3');
          for (let j = 0; j < 3; j++)
            oval(u, 621, 240 * ease(p * 3) + j * 9, 42 * ease(p * 3) + j * 3, null, '#ff9c565e', 1.3);
        });
      });
      sparks(u, 618, p, 218, 1.25 + 0.22 * (1 - e.y / 700), (u - 195) * 0.9);
    }
    digit(
      n,
      253 + punch * 8,
      vert(-60, 62, '#bca58b', '#fff3da', '#f9dac3', punch > 0.25 ? '#fe872b' : '#bc8b63'),
      punch,
      144,
    );
  }
  // Tentacle motion lags behind the bell, increasing towards each tip.
  function jelly(x: number, y: number, r: number, a: number, p: number, warm: boolean) {
    local(x, y, a, () => {
      c.scale(r, r);
      let gold = warm,
        hi = gold ? '#ffdd6a' : '#9effff',
        lo = gold ? '#ff8229' : '#0bc5fa',
        pulse = sin(p),
        w = 66 + 14 * pulse,
        h = 59 - 10 * pulse;
      plus(() => {
        glow(0, -10, 118, lo + '40');
        for (let j = -14; j <= 14; j++) {
          let length = (121 + sin(j * 12.84) * 67 + 34 * cos(j * 1.84)) * (1 - 0.08 * pulse),
            q = [],
            b = [];
          for (let i = 0; i <= 37; i++) {
            let u = i / 37,
              g = u * length,
              phase = 3 * p - u * 8 + j * 0.31,
              l =
                ((j * w) / 15) * (1 - u * 0.28) +
                u * (21 * sin(phase) + 17 * cos(phase * 0.52)) +
                8 * sin(g * 0.05 + j + p) * u;
            let y = 6 + g;
            q.push([l, y]);
            if (j % 4 === 0)
              b.push([l + (1 - u) * 13 * (0.6 + sin(phase * 2 + u * 28)), y + 4 * sin(phase * 3)]);
          }
          let ink = vert(0, length, hi + 'b7', lo + '91', lo + '00');
          if (b.length) {
            poly([...q, ...b.slice().reverse()], vert(0, length, lo + '7c', lo + '1c', lo + '00'));
            trace(b, ink, 1.2);
          }
          trace(q, ink, j % 2 === 0 ? 0.89 : 0.48);
        }
        local(0, 0, 0, () => {
          c.scale(w / 66, h / 59);
          let shell = 'M-66 2 C-65 -82 63 -82 66 2 Q0 25 -66 2Z';
          path(shell, rad(0, 3, 74, lo + '22', lo + '2c', lo + 'aa', hi + 'd2'), hi + 'c5', 1.15);
          for (let i = -16; i <= 16; i++) {
            let a = i / 16,
              u = 64 * a;
            seg(
              [0, -59],
              [u * 0.96, -58],
              [u * 1.07, -32],
              [u, 11 - 9 * a * a],
              [hi + (i % 4 ? '46' : 'ad'), i % 4 ? 0.62 : 1.18],
            );
          }
          c.save();
          c.clip(new Path2D(shell));
          let sd = seed;
          seed = 481;
          for (let i = 0; i < 272; i++) {
            let x = random() * 134 - 67,
              y = random() * 71 - 60;
            circ(x, y, random() * 1.36, hi + (i % 3 ? '74' : 'c3'));
          }
          seed = sd;
          c.restore();
          oval(0, 2, 66, 13, lo + '4d', hi + 'ca', 1.1);
          for (let i = -12; i <= 12; i++) {
            let u = i * 5,
              v = 12 * sqrt(1 - (u * u) / 4020);
            oval(u, v, 3.28, 2.3 + 2.1 * cos(i + 0.7 * p), lo + '6b', hi + 'ab', 0.78);
          }
          glow(0, -6, 31, gold ? '#ffac11db' : '#00ffc499');
          for (let j = -1; j < 3; j++)
            oval(13 * cos(j * PI * 0.5), -5 + 7 * sin(j * PI * 0.5), 9, 5, null, hi + 'ad', 1.8);
        });
      });
    });
  }
  function sea(n: number, s: number, waves: Wave[], k: number) {
    let { X, Y } = focusPoint(waves);
    plus(() => {
      for (let j = 0; j < 13; j++) {
        let x = 72,
          u = -60 + j * 42 + 41 * sin(s * 0.91 + j * 0.76) + 0.44 * (X - 195) * k;
        poly(
          [
            [x + j, 39],
            [u, 648],
            [u + 21 + 16 * k, 648],
          ],
          vert(
            41,
            648,
            '#43eaff18',
            '#069fd3' +
              Math.round(6 + 23 * k)
                .toString(16)
                .padStart(2, '0'),
            '#157dd600',
          ),
        );
      }
      for (let i = 0; i < 85; i++) {
        let m = random(),
          v = (m + s * 0.103) % 1,
          x = random() * 390 + sin(7 * v + i) * 17,
          y = 703 - 626 * v,
          r = 0.48 + random() ** 4 * 4;
        alpha(sin(v * PI) * 0.69, () => {
          circ(x, y, r, null, '#72c4ed81', 0.61);
          arc(x, y, r * 0.86, 3.6, 5.4, '#ceffffd7', 0.98);
        });
      }
      for (let { x, y, t, k: f, step } of waves) {
        seed = 117 + step * 21;
        touchFlare(x, y, t, 78, '#67ebff');
        alpha(f, () => {
          for (let j = 0; j < 3; j++) {
            let rad = 22 + 233 * t + j * 9,
              pts = [];
            for (let i = 0; i <= 106; i++) {
              let a = (i * T) / 106,
                r = rad + sin(7 * a + 14 * t + j * 0.57) * 8 + 5 * cos(a * 3 - t * 9);
              pts.push([x + r * cos(a), y + r * sin(a) * 0.72]);
            }
            trace(pts, '#5fe5ff4b', 1);
          }
          for (let i = 0; i < 106; i++) {
            let a = random() * T + 2.34 * t,
              r = 11 + random() * (42 + 248 * t),
              u = x + r * cos(a),
              v = y + r * sin(a) * 0.83 - 46 * t,
              f = '#56fafe';
            circ(u, v, random() * 1.6, f);
            if (i % 3 === 0) glow(u, v, 7, f + '82');
          }
        });
      }
    });
    seed = 558;
    for (let i = 0; i < 34; i++) {
      let a = s * 0.77 + 0.036 * i,
        u = 195 + 147 * sin(a) + random() * 53 - 26,
        v = 469 + 127 * cos(a) + random() * 47;
      local(u, v, atan2(-sin(a), cos(a)), () => {
        c.scale(0.38 + 0.72 * random(), 0.68);
        path('M10 0 Q3 -5 -7 0 Q3 5 10 0', vert(-2, 2, '#beffff', '#2385ac', '#052b49'));
        poly(
          [
            [-7, 0],
            [-12, -3.6 * sin(i + 11 * s)],
            [-12, 3.6 * sin(i + 11 * s)],
          ],
          '#9dfbffcc',
        );
      });
    }
    let dx = (X - 195) * 0.57 * k,
      dy = k * min(185, max(78, 584 - Y));
    for (let j = 0; j < 3; j++)
      jelly(
        186 + 127 * sin(s * 0.61 + j * 2),
        479 + 109 * cos(s * 0.81 + j * 2) - 87 * k,
        0.3 + 0.12 * cos(j + s),
        sin(s + j) * 0.52,
        5 * s + j,
        j !== 1,
      );
    jelly(
      192 + 43 * sin(s * 0.7) + dx * 0.83,
      553 + 17 * cos(s) - dy * 0.57,
      1.09 + 0.3 * k,
      0.17 * sin(2 * s) + 0.004 * dx,
      s * T + 0.5,
      false,
    );
    digit(n, 333, vert(-49, 57, '#ffffff', '#e8ffff', '#96f4ff'), k, 149);
  }

  const draw = look === 'polar' ? north : look === 'forge' ? smith : sea;
  return (count: number, taps: { x: number; y: number; step: number; phase: number; reverse: boolean }[]) => {
    const { width, height } = c.canvas;
    if (!width || !height) return;
    c.resetTransform();
    c.clearRect(0, 0, width, height);
    dpr = width / 390;
    c.save();
    c.scale(dpr, height / 844);
    seed = 1559;
    let position = count,
      energy = 0;
    const waves = taps.map(({ x, y, step, phase: t, reverse }) => {
      let k = bell(t, 0, 1);
      position += smooth(t) - (reverse ? 0 : 1);
      energy += k;
      return { x, y, step, t, k };
    });
    draw(count, position, waves, min(1, energy));
    c.restore();
  };
}
