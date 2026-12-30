export type Fill = string | CanvasGradient;
type Stop = string | [number, string];
const { PI, sin, cos, min } = Math,
  T = PI * 2;
export function createTasbihTools(c: CanvasRenderingContext2D, scale: () => number) {
  const rect = (x: number, y: number, w: number, h: number, f: Fill) => {
    c.fillStyle = f;
    c.fillRect(x, y, w, h);
  };
  const stops = (g: CanvasGradient, ps: Stop[]) => {
    ps.forEach((p, i) => (Array.isArray(p) ? g.addColorStop(...p) : g.addColorStop(i / (ps.length - 1), p)));
    return g;
  };
  const lin = (x: number, y: number, u: number, v: number, ...ps: Stop[]) =>
    stops(c.createLinearGradient(x, y, u, v), ps);
  const vert = (y: number, v: number, ...ps: Stop[]) => lin(0, y, 0, v, ...ps);
  const rad = (x: number, y: number, r: number, ...ps: Stop[]) =>
    stops(c.createRadialGradient(x, y, 0, x, y, r), ps);
  const paint = (p: Path2D, f: Fill | null, s?: Fill, w = 1) => {
    if (f) {
      c.fillStyle = f;
      c.fill(p);
    }
    if (s) {
      c.strokeStyle = s;
      c.lineWidth = w;
      c.stroke(p);
    }
    return p;
  };

  const circ = (x: number, y: number, r: number, ...a: [Fill | null, Fill?, number?]) => {
    let p = new Path2D();
    p.arc(x, y, r, 0, T);
    return paint(p, ...a);
  };
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    ...a: [Fill | null, Fill?, number?]
  ) => {
    let p = new Path2D();
    if (p.roundRect) p.roundRect(x, y, w, h, r);
    else p.rect(x, y, w, h);
    return paint(p, ...a);
  };
  const poly = (pts: number[][], ...a: [Fill | null, Fill?, number?]) => {
    let p = new Path2D();
    for (let [x, y] of pts) p.lineTo(x, y);
    p.closePath();
    return paint(p, ...a);
  };
  const ln = (x: number, y: number, u: number, v: number, s: Fill, w = 1) => {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.strokeStyle = s;
    c.lineWidth = w;
    c.stroke();
  };
  const shadow = (color: string, b = 0, x = 0, y = 0) => {
    c.shadowColor = color;
    c.shadowBlur = b * scale();
    c.shadowOffsetX = x * scale();
    c.shadowOffsetY = y * scale();
  };
  const clearShadow = () => shadow('transparent');
  const local = (x: number, y: number, angle: number, fn: () => void) => {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    fn();
    c.restore();
  };
  function star(
    x: number,
    y: number,
    r: number,
    n: number,
    f: Fill,
    s?: Fill | null,
    w = 1,
    r2 = 0.49,
    a = 0,
  ) {
    let pts = [];
    for (let i = 0; i < 2 * n; i++) {
      let t = (i * PI) / n + a,
        l = i % 2 ? r * r2 : r;
      pts.push([x + l * cos(t), y + l * sin(t)]);
    }
    return poly(pts, f, s ?? undefined, w);
  }
  function txt(
    n: number,
    x: number,
    y: number,
    maxw: number,
    h: number,
    color: Fill,
    weight = 500,
    family = '"EB Garamond"',
    scale = 1,
  ) {
    h = min(h, 470 / String(n).length);
    c.save();
    c.font = weight + ' ' + h + 'px ' + family;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    let m = c.measureText(String(n));
    c.translate(x, y);
    c.scale(min(1, maxw / m.width) * scale, scale);
    c.fillStyle = color;
    c.fillText(String(n), 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    c.restore();
  }
  function arc(x: number, y: number, r: number, a: number, b: number, col: Fill, w: number) {
    c.beginPath();
    c.arc(x, y, r, a, b);
    c.lineWidth = w;
    c.strokeStyle = col;
    c.stroke();
  }

  return { rect, lin, vert, rad, paint, circ, box, poly, ln, shadow, clearShadow, local, star, txt, arc };
}
