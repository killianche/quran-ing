import type { Pulse } from './tasbih';

type Art = 'girih' | 'astrolabe' | 'ink';
type Pen = CanvasRenderingContext2D;
const { PI, cos, sin, min, max } = Math;
const turn = 2 * PI;

function disc(c: Pen, x: number, y: number, r: number, fill: string | CanvasGradient) {
  c.beginPath();
  c.arc(x, y, r, 0, turn);
  c.fillStyle = fill;
  c.fill();
}

function ring(c: Pen, radius: number, stroke: string | CanvasGradient, width = 1) {
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.beginPath();
  c.arc(0, 0, radius, 0, turn);
  c.stroke();
}

// Each petal shares two tips with its neighbours.
function rosette(c: Pen, x: number, y: number, size: number, angle = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size / 100, size / 100);
  for (let i = 0; i < 12; i++) {
    c.rotate(PI / 6);
    c.beginPath();
    c.moveTo(0, 22);
    c.lineTo(-16, 60);
    c.lineTo(0, 98);
    c.lineTo(16, 60);
    c.closePath();
    c.fillStyle = i % 2 ? '#0e7984' : '#138d87';
    c.fill();
    c.strokeStyle = '#f3d087';
    c.lineWidth = 1.4;
    c.stroke();
    c.beginPath();
    c.moveTo(0, 98);
    c.lineTo(0, 46);
    c.lineTo(10, 62);
    c.closePath();
    c.fillStyle = '#034855';
    c.fill();
    c.beginPath();
    c.moveTo(-26, 97);
    c.lineTo(0, 78);
    c.lineTo(26, 97);
    c.stroke();
    disc(c, 0, 61, 2.5, '#ffe6a9');
  }
  ring(c, 24, '#fad490', 2);
  disc(c, 0, 0, 12, '#ffdda1');
  c.restore();
}

function lattice(c: Pen) {
  const bg = c.createRadialGradient(195, 380, 0, 195, 380, 455);
  bg.addColorStop(0, '#106160');
  bg.addColorStop(1, '#012432');
  c.fillStyle = bg;
  c.fillRect(0, 0, 390, 844);
  for (let row = -1; row <= 8; row++) {
    for (let col = -1; col <= 4; col++) {
      const x = 195 + (col - 2) * 112 + (row % 2) * 56, y = 538 + (row - 5) * 98;
      c.globalAlpha = max(.035, min(.46, (Math.hypot(x - 195, y - 325) - 70) / 500));
      rosette(c, x, y, 58);
    }
  }
  c.globalAlpha = 1;
  disc(c, 195, 538, 110, '#033942');
  rosette(c, 195, 538, 110);
  rosette(c, 195, 538, 46, PI / 12);
}

function heavens(c: Pen) {
  const sky = c.createRadialGradient(195, 520, 40, 195, 520, 460);
  sky.addColorStop(0, '#24416a');
  sky.addColorStop(.6, '#101e3b');
  sky.addColorStop(1, '#070d21');
  c.fillStyle = sky;
  c.fillRect(0, 0, 390, 844);
  for (let i = 1; i < 520; i++) {
    const x = 195 + sin(i * 38) * 195, y = i * 337 % 844;
    disc(c, x, y, .25 + (i % 7) / 12, i % 8 ? '#adcaff73' : '#fff4bf');
    if (i % 31 === 0) {
      c.fillRect(x - 3, y, 6, .7);
      c.fillRect(x, y - 3, .7, 6);
    }
  }
}

function dial(c: Pen, count: number, pulses: Pulse[]) {
  c.save();
  c.translate(195, 523);
  const brass = c.createLinearGradient(-110, -110, 110, 110);
  ['#a77643', '#ffdfa0', '#a4723d', '#fff3c2', '#b28349'].forEach((v, i) => brass.addColorStop(i / 4, v));
  const phase = pulses.reduce((n, p) =>
    n - (p.reverse ? -1 : 1) * (1 - min(1, p.age / .65)) ** 3, count % 60);
  ring(c, 148, brass, 2);
  ring(c, 143, brass, .6);
  ring(c, 125, brass, 3);
  for (let i = 0; i < 120; i++) {
    c.rotate(turn / 120);
    c.fillStyle = brass;
    c.fillRect(-.6, 129, 1.2, i % 10 === 0 ? 12 : i % 2 ? 4 : 8);
    if (i % 10 === 0) disc(c, 0, 115, 2.4, brass);
  }
  c.rotate(phase * turn / 60);
  for (const side of [-1, 1]) {
    c.save();
    c.rotate(side * .64);
    c.translate(side * 40, 0);
    ring(c, 81, brass, 1.1);
    ring(c, 72, '#ead19969', .7);
    c.restore();
  }
  ring(c, 87, brass, 1.5);
  ring(c, 62, brass, .65);
  c.rotate(phase * turn / 12);
  c.fillStyle = brass;
  c.fillRect(-1, -123, 2, 246);
  for (let i = 0; i < 4; i++) {
    c.rotate(PI / 2);
    disc(c, 0, 87, i === 1 ? 11 : 5, brass);
    disc(c, 0, 87, i === 1 ? 8 : 3, i === 1 ? '#68bfc9' : '#152240');
    c.beginPath();
    c.moveTo(-11, 0);
    c.lineTo(0, 55);
    c.lineTo(11, 0);
    c.fillStyle = brass;
    c.fill();
  }
  disc(c, 0, 0, 15, '#102137');
  disc(c, 0, 0, 8, brass);
  c.restore();
}

function mountains(c: Pen) {
  c.fillStyle = '#f5eddb';
  c.fillRect(0, 0, 390, 844);
  disc(c, 275, 431, 57, '#c44c34');
  const layers = ['#abbfba', '#819e99', '#50797b', '#305358', '#17393d'];
  layers.forEach((color, i) => {
    const base = 445 + i * 67;
    c.beginPath();
    c.moveTo(0, 844);
    for (let x = 0; x <= 390; x++) {
      const ridge = 42 * sin(x / 65 + i * 2) + 18 * sin(x / 19 - i) + 6 * cos(x / 7 + i);
      c.lineTo(x, base + ridge + 2 * sin(19 * x + i) + 3 * cos(x / 2));
    }
    c.lineTo(390, 844);
    const fog = c.createLinearGradient(0, base - 55, 0, base + 90);
    fog.addColorStop(0, color);
    fog.addColorStop(1, '#f5eddb');
    c.fillStyle = fog;
    c.fill();
  });
  for (let i = 0; i < 42; i++) {
    const x = i % 2 ? i * 2 : 390 - i * 2, h = 62 + 29 * sin(i * 43);
    const y = 662 + i * 1.9 + sin(i) * 10;
    c.fillStyle = '#143436ab';
    c.fillRect(x, y - h, 1, h);
    for (let j = 1; j <= 20; j++) {
      const r = h * .006 * j, top = y - h + h * j / 25;
      c.beginPath();
      c.moveTo(x, top - 8);
      c.lineTo(x + r, top + sin(j) * 4);
      c.lineTo(x - r, top + cos(j) * 4);
      c.fill();
    }
  }
  for (let i = 0; i < 18000; i++) {
    c.fillStyle = i % 2 ? '#70462913' : '#fff8e532';
    c.fillRect(195 + 195 * sin(i * 4), i * 343.37 % 844, 1.2, .7);
  }
}

function bird(c: Pen, x: number, y: number, size: number, flap: number) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.fillStyle = '#132c33';
  for (let i = 0; i < 2; i++) {
    c.scale(-1, 1);
    c.beginPath();
    c.moveTo(0, 2);
    c.quadraticCurveTo(4, -4, 14, flap);
    c.quadraticCurveTo(6, 0, 0, 5);
    c.fill();
  }
  c.restore();
}

const backdrops = { girih: lattice, astrolabe: heavens, ink: mountains };

export function createArtwork(c: Pen) {
  let backdrop: HTMLCanvasElement | undefined;
  return (art: Art, count: number, pulses: Pulse[]) => {
    const { width, height } = c.canvas;
    if (!width || !height) return;
    // The scene remounts on theme change. Cache only this theme's static artwork.
    if (!backdrop || backdrop.width !== width || backdrop.height !== height) {
      backdrop = document.createElement('canvas');
      backdrop.width = width;
      backdrop.height = height;
      const pen = backdrop.getContext('2d')!;
      pen.scale(width / 390, height / 844);
      backdrops[art](pen);
    }
    c.drawImage(backdrop, 0, 0);
    const scale = min(width / 390, height / 844);
    c.setTransform(scale, 0, 0, scale, width / 2 - 195 * scale, height * 523 / 844 - 523 * scale);
    if (art === 'astrolabe') return dial(c, count, pulses);
    if (art === 'ink') {
      bird(c, 124, 393, .74, -7);
      bird(c, 98, 407, .45, -3);
      bird(c, 151, 385, .53, -5);
    }
    for (const { point, age, count: n } of pulses) {
      c.save();
      if (art === 'girih') {
        const t = min(1, age / 1.25);
        const x = ((point?.x ?? .5) - .5) * width / scale + 195;
        const y = ((point?.y ?? .6) - 523 / 844) * height / scale + 523;
        c.globalAlpha = min(1, (1 - t) * 2);
        c.shadowColor = '#76ffdf';
        c.shadowBlur = 8;
        rosette(c, x, y, 7 + 77 * (1 - (1 - t) ** 3), t * .7);
      } else {
        const t = min(1, age / 2.5);
        c.globalAlpha = min(1, t * 8, (1 - t) * 4);
        const side = n % 2 ? 1 : -1;
        for (let i = 0; i < 3; i++) {
          bird(c, 195 + side * (155 * t + 15 * i + 18 * sin(t * 7 + n)),
            565 - 242 * t + 14 * sin(i + t * 8) - i * 12, (.65 + i * .18) * (1 - .6 * t), 10 * sin(t * 33 + i));
        }
      }
      c.restore();
    }
  };
}
