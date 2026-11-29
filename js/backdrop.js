// The 2D embroidered backdrop behind the 3D friends.
// Every section has its own hand-sewn picture (satin-stitch hills and clouds, running-stitch paths,
// cross-stitch stars) painted once on a canvas, and its own theme colour. While you scroll from one
// section to the next, the two pictures cross-fade, so the colour of the page shifts like a gradient.
// The rain and lightning of the story live here too (a light canvas drawn only while it rains).
// Only Bông, Len, the beds and the things they touch stay 3D (js/3d/world.js draws them on a clear canvas).
import { $, $$, clamp, lerp, reduced, on, emit } from './core.js';

/* ------------------------------------------------------------------ */
/* themes: sky (top → bottom), ground, deep floss (headings), accent   */
/* ------------------------------------------------------------------ */
export const THEMES = {
  home: { sky: ['#86C9EE', '#DDF1FB'], ground: '#B7DFB4', deep: '#2563A8', art: 'meadow' },
  story: { sky: ['#4D5A80', '#9AA6C2'], ground: '#6F7C9C', deep: '#34406A', art: 'storm' },
  workshop: { sky: ['#F3B9CE', '#FBE2EB'], ground: '#E8C49E', deep: '#B0325F', art: 'workshop' },
  bed: { sky: ['#97D6E8', '#E4F5EE'], ground: '#9BD196', deep: '#2D6A3F', art: 'yard' },
  impact: { sky: ['#FFC65E', '#FFF0C9'], ground: '#FFE0A0', deep: '#A84E14', art: 'party' },
  journey: { sky: ['#8ED6CC', '#E1F6F2'], ground: '#BDE8DF', deep: '#17656D', art: 'path' },
  'fabric-guide': { sky: ['#BDB0EE', '#EDE8FB'], ground: '#D8CFF6', deep: '#4F3F96', art: 'sewing' },
  team: { sky: ['#F5AF9B', '#FFEDE6'], ground: '#F9CDBF', deep: '#A93B26', art: 'hearts' },
  contact: { sky: ['#A4C1EA', '#E8F0FA'], ground: '#C6D8F2', deep: '#24487C', art: 'letters' },
  play: { sky: ['#EFAACD', '#FDEAF3'], ground: '#F7CFE2', deep: '#8A2F6B', art: 'play' },
  ending: { sky: ['#3B3C7A', '#B884C4', '#F4C38C'], ground: '#8C6FA8', deep: '#4A4C8E', art: 'dusk' }
};
const ORDER = Object.keys(THEMES);

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function shade(c, k) { const [r, g, b] = hex(c); const f = (v) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)); return `rgb(${f(r)},${f(g)},${f(b)})`; }
function mix(a, b, t) { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join(''); }

let linenImg = null;
export const linenReady = new Promise((res) => { const im = new Image(); im.onload = () => { linenImg = im; res(); }; im.onerror = () => res(); im.src = 'images/tex/linen.webp'; });

/* ------------------------------------------------------------------ */
/* the embroidery kit (all sizes in "u" = 1/1000 of the shorter side)  */
/* ------------------------------------------------------------------ */
export class Kit {
  constructor(g, W, H, seed) { this.g = g; this.W = W; this.H = H; this.u = Math.min(W, H) / 1000; this.r = rng(seed); }
  /** dyed linen: a soft gradient with the real linen weave multiplied on top */
  cloth(stops) {
    const { g, W, H } = this;
    const gr = g.createLinearGradient(0, 0, 0, H);
    stops.forEach((c, i) => gr.addColorStop(i / Math.max(1, stops.length - 1), c));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    if (linenImg) {
      g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.5;
      const p = g.createPattern(linenImg, 'repeat'); const s = this.u * 1.6; p.setTransform && p.setTransform(new DOMMatrix().scale(s, s));
      g.fillStyle = p; g.fillRect(0, 0, W, H); g.restore();
      g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.35; g.fillStyle = g.createPattern(linenImg, 'repeat'); g.fillRect(0, 0, W, H); g.restore();
    }
  }
  /**
   * Satin stitch: the shape is filled with long parallel threads that catch the light,
   * edged with a split-stitch outline, and lifted off the cloth by a soft shadow (padded satin).
   */
  satin(path, col, box, o = {}) {
    const { g, u } = this, ang = o.angle ?? -0.6, gap = (o.gap ?? 3.4) * u;
    g.save();
    g.shadowColor = o.shadow ?? 'rgba(40,28,64,.32)'; g.shadowBlur = 10 * u; g.shadowOffsetY = 4 * u;
    path(g); g.fillStyle = col; g.fill();
    g.restore();
    if (o.outline !== false) { // outline sits under the satin, so only its outer half shows (like couched thread)
      g.save(); path(g); g.lineJoin = 'round'; g.setLineDash([7 * u, 2.5 * u]); g.lineWidth = (o.edge ?? 6) * u;
      g.strokeStyle = o.outlineCol ?? shade(col, -0.38); g.stroke(); g.restore();
      g.save(); path(g); g.fillStyle = col; g.fill(); g.restore();
    }
    g.save(); path(g); g.clip();
    const [x, y, w, h] = box, cx = x + w / 2, cy = y + h / 2, R = Math.hypot(w, h) / 2 + 4 * u;
    const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
    const hi = shade(col, 0.32), lo = shade(col, -0.16);
    for (let d = -R; d < R; d += gap) {
      const j = (this.r() - 0.5) * gap * 0.35;
      const px = cx + nx * (d + j), py = cy + ny * (d + j);
      g.beginPath(); g.moveTo(px - dx * R, py - dy * R); g.lineTo(px + dx * R, py + dy * R);
      g.strokeStyle = hi; g.globalAlpha = 0.42; g.lineWidth = gap * 0.42; g.stroke();
      g.beginPath(); g.moveTo(px + nx * gap * 0.5 - dx * R, py + ny * gap * 0.5 - dy * R); g.lineTo(px + nx * gap * 0.5 + dx * R, py + ny * gap * 0.5 + dy * R);
      g.strokeStyle = lo; g.globalAlpha = 0.32; g.lineWidth = gap * 0.28; g.stroke();
    }
    g.globalAlpha = 1;
    const sh = g.createLinearGradient(x, y, x, y + h); sh.addColorStop(0, 'rgba(255,255,255,.28)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(40,28,64,.14)');
    g.fillStyle = sh; g.fillRect(x - 2, y - 2, w + 4, h + 4);
    g.restore();
  }
  /** Running stitch along a path: dashes of thread with a little shadow and a twist highlight. */
  run(path, col, o = {}) {
    const { g, u } = this, w = (o.w ?? 4) * u, len = (o.len ?? 14) * u, gap = (o.gap ?? 8) * u;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash([len, gap]);
    g.translate(0.8 * u, 1.6 * u); path(g); g.strokeStyle = 'rgba(30,20,50,.28)'; g.lineWidth = w; g.stroke();
    g.translate(-0.8 * u, -1.6 * u); path(g); g.strokeStyle = col; g.lineWidth = w; g.stroke();
    g.translate(-0.5 * u, -0.6 * u); path(g); g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = w * 0.32; g.stroke();
    g.restore();
  }
  cross(x, y, s, col) {
    const { g, u } = this; s *= u;
    const draw = (dx, dy, c, w) => { g.beginPath(); g.moveTo(x - s + dx, y - s + dy); g.lineTo(x + s + dx, y + s + dy); g.moveTo(x + s + dx, y - s + dy); g.lineTo(x - s + dx, y + s + dy); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
    g.save(); g.lineCap = 'round'; draw(0.8 * u, 1.4 * u, 'rgba(30,20,50,.25)', s * 0.55); draw(0, 0, col, s * 0.55); draw(-0.4 * u, -0.5 * u, 'rgba(255,255,255,.35)', s * 0.18); g.restore();
  }
  knot(x, y, r, col) {
    const { g, u } = this; r *= u;
    g.save(); g.shadowColor = 'rgba(30,20,50,.3)'; g.shadowBlur = 3 * u; g.shadowOffsetY = 1.5 * u;
    const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r); gr.addColorStop(0, shade(col, 0.45)); gr.addColorStop(1, shade(col, -0.15));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.restore();
  }
  /* ---- shapes ---- */
  cloud(x, y, w, col, o = {}) {
    const h = w * 0.42, b = [[0.18, 0.62, 0.2], [0.38, 0.42, 0.27], [0.62, 0.38, 0.25], [0.82, 0.6, 0.19], [0.5, 0.66, 0.24]];
    const path = (g) => { g.beginPath(); b.forEach(([bx, by, br]) => { g.moveTo(x + bx * w + br * w, y + by * h); g.arc(x + bx * w, y + by * h, br * w, 0, Math.PI * 2); }); g.rect(x + 0.14 * w, y + 0.6 * h, 0.72 * w, 0.36 * h); };
    this.satin(path, col, [x - 0.05 * w, y - 0.2 * h, w * 1.1, h * 1.4], { angle: -0.25, outlineCol: o.outline ?? shade(col, -0.3), ...o });
  }
  hill(y0, amp, col, o = {}) {
    const { W, H } = this, ph = o.ph ?? 0, f = o.f ?? 1.6;
    const top = (x) => y0 - Math.sin((x / W) * Math.PI * f + ph) * amp - Math.sin((x / W) * Math.PI * f * 2.3 + ph * 1.7) * amp * 0.25;
    const path = (g) => { g.beginPath(); g.moveTo(-10, H + 10); for (let x = -10; x <= W + 10; x += 12) g.lineTo(x, top(x)); g.lineTo(W + 10, H + 10); g.closePath(); };
    this.satin(path, col, [0, y0 - amp * 1.3, W, H - y0 + amp * 1.3], { angle: o.angle ?? -0.15, ...o });
    return top;
  }
  heartPath(x, y, s) { return (g) => { g.beginPath(); g.moveTo(x, y + s * 0.35); g.bezierCurveTo(x - s * 0.9, y - s * 0.25, x - s * 0.45, y - s * 0.95, x, y - s * 0.42); g.bezierCurveTo(x + s * 0.45, y - s * 0.95, x + s * 0.9, y - s * 0.25, x, y + s * 0.35); g.closePath(); }; }
  heart(x, y, s, col) { s *= this.u; this.satin(this.heartPath(x, y, s), col, [x - s, y - s, s * 2, s * 1.5], { angle: 0.9, gap: 2.6 }); }
  starPath(x, y, s, n = 5) { return (g) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, r = i % 2 ? s * 0.45 : s; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }; }
  star(x, y, s, col) { s *= this.u; this.satin(this.starPath(x, y, s), col, [x - s, y - s, s * 2, s * 2], { angle: 1.2, gap: 2.4, edge: 4 }); }
  rect(x, y, w, h, col, o = {}) { const r = (o.r ?? 10) * this.u; this.satin((g) => { g.beginPath(); g.roundRect(x, y, w, h, r); }, col, [x, y, w, h], o); }
  tri(pts, col, o = {}) { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); this.satin((g) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); }, col, [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)], o); }
  sun(x, y, r, col) {
    const { u } = this; r *= u;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; this.run((g) => { g.beginPath(); g.moveTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25); g.lineTo(x + Math.cos(a) * r * 1.75, y + Math.sin(a) * r * 1.75); }, shade(col, -0.1), { w: 5, len: 12, gap: 6 }); }
    this.satin((g) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); }, col, [x - r, y - r, r * 2, r * 2], { angle: 0.7 });
  }
  /** scatter small cross-stitch stars and french knots in the open sky */
  sprinkle(n, cols, y0 = 0, y1 = 0.55) {
    const { W, H, r } = this;
    for (let i = 0; i < n; i++) { const x = r() * W, y = (y0 + r() * (y1 - y0)) * H, c = cols[i % cols.length]; if (i % 3) this.cross(x, y, 5 + r() * 4, c); else this.knot(x, y, 4 + r() * 3, c); }
  }
  bunting(y, cols, sag = 40) {
    const { W, u } = this; const n = Math.round(W / (70 * u)), pts = [];
    const yAt = (x) => y + Math.sin((x / W) * Math.PI) * sag * u;
    this.run((g) => { g.beginPath(); for (let x = 0; x <= W; x += 10) g.lineTo(x, yAt(x)); }, '#FFFFFF', { w: 3, len: 30, gap: 3 });
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * (W / n), yy = yAt(x), s = 26 * u; pts.push(x); this.tri([[x - s, yy], [x + s, yy], [x, yy + s * 1.9]], cols[i % cols.length], { gap: 2.6, edge: 4 }); }
  }
}

/* ------------------------------------------------------------------ */
/* one picture per section                                             */
/* ------------------------------------------------------------------ */
const ART = {
  meadow(K, T) {
    const { W, H } = K;
    K.cloth(T.sky);
    K.sun(W * 0.84, H * 0.2, 70, '#F6C34D');
    K.cloud(W * 0.05, H * 0.12, W * 0.2, '#FFFFFF'); K.cloud(W * 0.55, H * 0.08, W * 0.15, '#FFFFFF'); K.cloud(W * 0.3, H * 0.3, W * 0.12, '#F4FAFF');
    K.sprinkle(16, ['#FFFFFF', '#F278A0', '#F6C34D'], 0.03, 0.5);
    K.hill(H * 0.66, H * 0.06, '#8CCB95', { ph: 0.4 }); K.hill(H * 0.76, H * 0.05, '#B7DFB4', { ph: 2.2, f: 1.2 });
    for (let i = 0; i < 9; i++) K.knot(W * (0.06 + i * 0.11), H * (0.84 + (i % 2) * 0.05), 7, ['#F278A0', '#FFFFFF', '#F6C34D'][i % 3]);
  },
  storm(K, T) {
    const { W, H } = K;
    K.cloth(T.sky);
    K.cloud(-W * 0.06, H * 0.02, W * 0.36, '#3D4766', { outline: '#262D45' }); K.cloud(W * 0.3, -H * 0.04, W * 0.42, '#4A5578', { outline: '#2C3350' }); K.cloud(W * 0.7, H * 0.04, W * 0.36, '#3D4766', { outline: '#262D45' });
    K.cloud(W * 0.16, H * 0.2, W * 0.24, '#57638A', { outline: '#333B5C' }); K.cloud(W * 0.58, H * 0.22, W * 0.26, '#57638A', { outline: '#333B5C' });
    K.hill(H * 0.7, H * 0.05, '#4B5A7C', { ph: 1.1 }); K.hill(H * 0.8, H * 0.04, '#5F6E92', { ph: 0.3, f: 1.1 });
    for (let i = 0; i < 12; i++) K.run((g) => { g.beginPath(); g.ellipse(W * (0.05 + i * 0.085), H * (0.88 + (i % 3) * 0.03), 34 * K.u, 9 * K.u, 0, 0, Math.PI * 2); }, '#9FB2D6', { w: 3, len: 10, gap: 6 }); // puddles
  },
  workshop(K, T) {
    const { W, H, u } = K;
    K.cloth(T.sky);
    for (let x = W * 0.04; x < W; x += 90 * u) K.run((g) => { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H * 0.7); }, '#FFFFFF', { w: 3, len: 16, gap: 10 }); // striped wallpaper
    for (let i = 0; i < 22; i++) K.cross(K.r() * W, K.r() * H * 0.62, 6, ['#F278A0', '#FFFFFF', '#F6C34D'][i % 3]);
    // a rectangular window with sky
    const wx = W * 0.56, wy = H * 0.1, ww = W * 0.22, wh = H * 0.3;
    K.rect(wx - 14 * u, wy - 14 * u, ww + 28 * u, wh + 28 * u, '#FFFFFF', { r: 14 });
    K.rect(wx, wy, ww, wh, '#9AD4F2', { r: 6, outline: false, angle: -0.2 });
    K.cloud(wx + ww * 0.12, wy + wh * 0.3, ww * 0.5, '#FFFFFF');
    K.run((g) => { g.beginPath(); g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh); g.moveTo(wx, wy + wh / 2); g.lineTo(wx + ww, wy + wh / 2); }, '#FFFFFF', { w: 7, len: 40, gap: 0.01 });
    // pegboard with felt tools
    K.rect(W * 0.06, H * 0.12, W * 0.24, H * 0.32, '#F8E6C8', { r: 12, angle: 0.2 });
    for (let i = 0; i < 5; i++) K.rect(W * (0.08 + i * 0.043), H * 0.2, W * 0.028, H * 0.09, ['#F278A0', '#56B7E8', '#F6C34D', '#81BE88', '#A89ADA'][i], { r: 6, gap: 2.4, edge: 4 });
    K.bunting(H * 0.02, ['#24487C', '#F6C34D', '#FFFFFF', '#2D6A3F'], 30);
    // wooden floor
    K.rect(-20, H * 0.7, W + 40, H * 0.32, '#D9A877', { r: 0, angle: 0, gap: 4 });
    for (let y = H * 0.75; y < H; y += 40 * u) K.run((g) => { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); }, '#B57F4F', { w: 3, len: 50, gap: 10 });
  },
  yard(K, T) {
    const { W, H, u } = K;
    K.cloth(T.sky);
    K.sun(W * 0.12, H * 0.16, 56, '#F6C34D');
    K.cloud(W * 0.62, H * 0.08, W * 0.18, '#FFFFFF'); K.cloud(W * 0.3, H * 0.18, W * 0.12, '#FFFFFF');
    const top = K.hill(H * 0.56, H * 0.05, '#7FC07F', { ph: 0.9 });
    // little houses at the horizon (rectangles with a roof)
    [[0.2, '#FFF4F8', '#F278A0'], [0.74, '#FFFDF6', '#56B7E8'], [0.88, '#FFF6E2', '#A89ADA']].forEach(([fx, wall, roof]) => {
      const x = W * fx, b = top(x) + 8 * u, w = 90 * u, h = 70 * u;
      K.rect(x - w / 2, b - h, w, h, wall, { r: 4 });
      K.tri([[x - w * 0.62, b - h + 4 * u], [x + w * 0.62, b - h + 4 * u], [x, b - h - w * 0.5]], roof, { gap: 2.6 });
      K.rect(x - 12 * u, b - 34 * u, 24 * u, 34 * u, shade(roof, -0.2), { r: 3, gap: 2.4, edge: 3 });
    });
    [[0.05, '#5FA868'], [0.36, '#F7B6CB'], [0.6, '#5FA868'], [0.96, '#F7B6CB']].forEach(([fx, leaf]) => { const x = W * fx, b = top(x); K.rect(x - 7 * u, b - 70 * u, 14 * u, 74 * u, '#9A6A44', { r: 4, edge: 3 }); K.cloud(x - 55 * u, b - 150 * u, 110 * u, leaf); });
    K.hill(H * 0.7, H * 0.04, '#9BD196', { ph: 2.4, f: 1.1 });
    for (let i = 0; i < 26; i++) { const x = K.r() * W, y = H * (0.74 + K.r() * 0.24); for (let p = 0; p < 5; p++) { const a = (p / 5) * Math.PI * 2; K.run((g) => { g.beginPath(); g.ellipse(x + Math.cos(a) * 9 * u, y + Math.sin(a) * 9 * u, 8 * u, 4 * u, a, 0, Math.PI * 2); }, ['#FFFFFF', '#F278A0', '#F6C34D'][i % 3], { w: 3, len: 60, gap: 0.01 }); } K.knot(x, y, 4, '#F6C34D'); }
  },
  party(K, T) {
    const { W, H } = K;
    K.cloth(T.sky);
    const cx = W * 0.5, cy = H * 1.05;
    for (let i = 0; i < 18; i += 2) { const a0 = Math.PI + (i / 18) * Math.PI, a1 = Math.PI + ((i + 1) / 18) * Math.PI, R = Math.hypot(W, H);
      K.satin((g) => { g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R); g.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R); g.closePath(); }, '#FFE3A1', [0, 0, W, H], { outline: false, shadow: 'rgba(0,0,0,0)', gap: 5 }); }
    K.bunting(H * 0.03, ['#B0325F', '#24487C', '#2D6A3F', '#F278A0', '#FFFFFF'], 50);
    K.sprinkle(30, ['#B0325F', '#24487C', '#2D6A3F', '#FFFFFF'], 0.15, 0.7);
    for (let i = 0; i < 6; i++) K.star(K.r() * K.W, H * (0.2 + K.r() * 0.45), 18 + K.r() * 14, ['#FFFFFF', '#F278A0', '#56B7E8'][i % 3]);
    K.hill(H * 0.82, H * 0.03, '#F6B85A', { ph: 0.5, f: 1 });
  },
  path(K, T) {
    const { W, H, u } = K;
    K.cloth(T.sky);
    K.cloud(W * 0.04, H * 0.08, W * 0.16, '#FFFFFF'); K.cloud(W * 0.74, H * 0.16, W * 0.2, '#FFFFFF'); K.cloud(W * 0.42, H * 0.5, W * 0.1, '#F4FFFC');
    K.run((g) => { g.beginPath(); g.moveTo(-20, H * 0.9); g.bezierCurveTo(W * 0.3, H * 0.6, W * 0.2, H * 0.3, W * 0.55, H * 0.35); g.bezierCurveTo(W * 0.85, H * 0.4, W * 0.75, H * 0.75, W + 20, H * 0.6); }, '#17656D', { w: 6, len: 22, gap: 12 });
    [[0.18, 0.66], [0.55, 0.35], [0.86, 0.62]].forEach(([fx, fy], i) => { const x = W * fx, y = H * fy; K.rect(x - 3 * u, y - 70 * u, 6 * u, 70 * u, '#FFFFFF', { r: 2, edge: 2 }); K.tri([[x + 3 * u, y - 70 * u], [x + 60 * u, y - 55 * u], [x + 3 * u, y - 40 * u]], ['#E0457B', '#F6C34D', '#2563A8'][i], { gap: 2.4 }); });
    K.sprinkle(18, ['#FFFFFF', '#17656D', '#F6C34D'], 0.02, 0.95);
  },
  sewing(K, T) {
    const { W, H, u } = K;
    K.cloth(T.sky);
    // fabric swatches pinned up, cut lines and buttons
    [[0.06, 0.1, '#F7B6CB'], [0.8, 0.08, '#BFE3C2'], [0.84, 0.62, '#F6D98A'], [0.04, 0.6, '#BCE4F5']].forEach(([fx, fy, c], i) => {
      const x = W * fx, y = H * fy, w = 160 * u, h = 120 * u; K.rect(x, y, w, h, c, { r: 6, angle: i % 2 ? 0.8 : -0.8 }); K.run((g) => { g.beginPath(); g.roundRect(x + 12 * u, y + 12 * u, w - 24 * u, h - 24 * u, 4 * u); }, '#FFFFFF', { w: 3, len: 10, gap: 7 }); K.knot(x + w / 2, y + 8 * u, 7, '#4F3F96'); });
    K.run((g) => { g.beginPath(); g.moveTo(0, H * 0.45); g.bezierCurveTo(W * 0.3, H * 0.35, W * 0.7, H * 0.55, W, H * 0.42); }, '#4F3F96', { w: 4, len: 18, gap: 10 });
    K.sprinkle(20, ['#FFFFFF', '#4F3F96', '#F278A0'], 0.02, 0.98);
  },
  hearts(K, T) {
    const { W, H } = K;
    K.cloth(T.sky);
    for (let i = 0; i < 14; i++) K.heart(K.r() * W, H * (0.06 + K.r() * 0.88), 26 + K.r() * 30, ['#E0457B', '#FFFFFF', '#F6C34D', '#A93B26'][i % 4]);
    K.cloud(W * 0.62, H * 0.1, W * 0.16, '#FFFFFF'); K.cloud(W * 0.06, H * 0.7, W * 0.14, '#FFFFFF');
    K.sprinkle(16, ['#FFFFFF', '#A93B26'], 0.02, 0.98);
  },
  letters(K, T) {
    const { W, H, u } = K;
    K.cloth(T.sky);
    [[0.08, 0.14], [0.78, 0.62]].forEach(([fx, fy], i) => { const x = W * fx, y = H * fy, w = 190 * u, h = 125 * u; K.rect(x, y, w, h, '#FFFDF6', { r: 8, angle: 0.3 }); K.tri([[x + 6 * u, y + 6 * u], [x + w - 6 * u, y + 6 * u], [x + w / 2, y + h * 0.6]], i ? '#F278A0' : '#24487C', { gap: 2.6, edge: 4 }); K.heart(x + w / 2, y + h * 0.62, 16, '#E0457B'); });
    K.cloud(W * 0.55, H * 0.12, W * 0.16, '#FFFFFF'); K.cloud(W * 0.1, H * 0.66, W * 0.12, '#FFFFFF');
    K.sprinkle(18, ['#FFFFFF', '#24487C', '#E0457B'], 0.02, 0.98);
  },
  play(K, T) {
    const { W, H } = K;
    K.cloth(T.sky);
    for (let i = 0; i < 7; i++) K.star(K.r() * W, H * (0.05 + K.r() * 0.9), 20 + K.r() * 16, ['#FFFFFF', '#8A2F6B', '#F6C34D'][i % 3]);
    for (let i = 0; i < 5; i++) K.heart(K.r() * W, H * (0.05 + K.r() * 0.9), 22 + K.r() * 14, ['#E0457B', '#FFFFFF'][i % 2]);
    K.sprinkle(20, ['#FFFFFF', '#8A2F6B', '#2D6A3F'], 0.02, 0.98);
  },
  dusk(K, T) {
    const { W, H } = K;
    K.cloth(T.sky);
    K.sprinkle(40, ['#FFF2B8', '#FFFFFF', '#F7B6CB'], 0.02, 0.5);
    K.satin((g) => { g.beginPath(); g.arc(W * 0.16, H * 0.2, 60 * K.u, 0, Math.PI * 2); }, '#FFF2B8', [W * 0.16 - 60 * K.u, H * 0.2 - 60 * K.u, 120 * K.u, 120 * K.u], { angle: 0.6 });
    K.cloud(W * 0.58, H * 0.16, W * 0.2, '#F7C9DC', { outline: '#B884C4' }); K.cloud(W * 0.3, H * 0.34, W * 0.14, '#FFD9C2', { outline: '#C98AA8' });
    K.hill(H * 0.68, H * 0.05, '#6B5893', { ph: 0.8 }); K.hill(H * 0.78, H * 0.04, '#8C6FA8', { ph: 2.0, f: 1.2 });
  }
};

/* ------------------------------------------------------------------ */
/* the layer manager                                                   */
/* ------------------------------------------------------------------ */
export class Backdrop {
  constructor() {
    const el = this.el = document.createElement('div');
    el.className = 'backdrop'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<canvas class="bd-layer"></canvas><canvas class="bd-layer"></canvas><canvas class="bd-weather"></canvas><div class="bd-flash"></div>';
    const world = $('#world'); (world ? world.parentNode : document.body).insertBefore(el, world || document.body.firstChild);
    [this.A, this.B] = $$('.bd-layer', el); this.weather = $('.bd-weather', el); this.flash = $('.bd-flash', el);
    this.wg = this.weather.getContext('2d');
    this.src = {}; this.cur = null; this.next = null; // id → painted canvas, later swapped for a light decoded JPEG
    this.secs = []; this.measure();
    this.size = this.pickSize();
    this.drops = []; this.bolt = null; this.flashV = 0; this.nextBolt = 2;
    this.last = performance.now();
    window.addEventListener('resize', () => { clearTimeout(this._rt); this._rt = setTimeout(() => { this.measure(); const s = this.pickSize(); if (Math.abs(s.w / s.h - this.size.w / this.size.h) > 0.25) { this.size = s; this.src = {}; this.sizeLayers(); this.update(true); } this.sizeWeather(); }, 250); });
    setInterval(() => this.measure(), 1500);
    this.sizeWeather(); this.sizeLayers();
    linenReady.then(() => { this.update(true); this.idlePaint(); });
    const loop = () => { requestAnimationFrame(loop); if (!document.hidden) this.update(); };
    requestAnimationFrame(loop);
  }
  pickSize() {
    const vw = window.innerWidth, vh = window.innerHeight, a = vw / vh;
    const long = vw < 760 ? 1100 : 1700;
    return a >= 1 ? { w: long, h: Math.round(long / a) } : { w: Math.round(long * a), h: long };
  }
  sizeWeather() { const d = Math.min(1.5, window.devicePixelRatio || 1) * 0.75; this.weather.width = Math.round(innerWidth * d); this.weather.height = Math.round(innerHeight * d); this.ws = d; }
  measure() {
    const y = window.scrollY;
    this.secs = ORDER.map((id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return { id, top: r.top + y, h: r.height }; }).filter(Boolean);
  }
  sizeLayers() { [this.A, this.B].forEach((L) => { L.width = this.size.w; L.height = this.size.h; L.dataset.id = ''; }); }
  /**
   * Paint a section's picture now (so it can show at once), then keep only a compressed copy:
   * the full canvas is swapped for a decoded JPEG as soon as the browser has encoded it.
   */
  paint(id) {
    if (this.src[id]) return this.src[id];
    const T = THEMES[id]; const { w, h } = this.size;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const K = new Kit(c.getContext('2d'), w, h, ORDER.indexOf(id) * 977 + 13);
    try { ART[T.art](K, T); } catch (e) { console.warn('backdrop', id, e); }
    this.src[id] = c;
    if (c.toBlob) c.toBlob((b) => {
      if (!b || this.src[id] !== c) return;
      const img = new Image(); img.src = URL.createObjectURL(b);
      (img.decode ? img.decode() : Promise.resolve()).then(() => { if (this.src[id] === c) this.src[id] = img; }).catch(() => {});
    }, 'image/jpeg', 0.9);
    return c;
  }
  idlePaint() {
    const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 120));
    const step = () => { const id = ORDER.find((k) => !this.src[k]); if (!id) return; this.paint(id); idle(step); };
    idle(step);
  }
  setLayer(L, id) {
    if (L.dataset.id === id) return true;
    const src = this.paint(id);
    const g = L.getContext('2d'); g.drawImage(src, 0, 0, L.width, L.height);
    L.dataset.id = id; return true;
  }
  update(force) {
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const y = window.scrollY, vh = window.innerHeight, S = this.secs;
    if (!S.length) return;
    let i = 0; for (let k = 0; k < S.length; k++) if (S[k].top <= y + 2) i = k;
    const cur = S[i], nxt = S[i + 1];
    const k = nxt ? clamp((y + vh - nxt.top) / vh) : 0;
    const kk = k * k * (3 - 2 * k);
    // A = current section, B = next one fading in on top
    const okA = this.setLayer(this.A, cur.id);
    if (nxt && k > 0) this.setLayer(this.B, nxt.id);
    this.A.style.opacity = okA ? 1 : 0;
    this.B.style.opacity = nxt && k > 0 && this.B.dataset.id === nxt.id ? kk.toFixed(3) : 0;
    // gentle parallax: the cloth drifts a little as you read
    if (!reduced()) {
      const pCur = clamp((y - cur.top) / Math.max(1, cur.h)), pN = 0;
      this.A.style.transform = `translate3d(0, ${(1.1 - pCur * 2.2).toFixed(2)}%, 0) scale(1.05)`;
      this.B.style.transform = `translate3d(0, ${(pN + 1.1 + (1 - kk) * 1.5).toFixed(2)}%, 0) scale(1.05)`;
    } else { this.A.style.transform = this.B.style.transform = "scale(1.05)"; }
    if (cur.id === 'home') { const hk = this.hk || (this.hk = $('.hero-kicker')); if (hk) hk.style.opacity = (1 - clamp((y - cur.top) / (vh * 0.35))).toFixed(3); }
    // theme colour on <html> follows the section you are in (nav, progress, focus rings)
    const themeId = kk > 0.5 && nxt ? nxt.id : cur.id;
    if (themeId !== this.theme) { this.theme = themeId; document.documentElement.dataset.theme = themeId; emit('theme', themeId); }
    // storm: the middle of the story section (same timing as the 3D rain)
    let storm = 0;
    const st = S.find((s) => s.id === 'story');
    if (st) { const p = clamp((y - st.top) / Math.max(1, st.h - vh)); const b = Math.sin(clamp((p - 0.24) / 0.52) * Math.PI); storm = p > 0.24 && p < 0.76 ? Math.min(1, b * 1.6) : 0; if (cur.id !== 'story' && !(nxt && nxt.id === 'story')) storm = 0; }
    this.weatherStep(dt, storm, force);
  }
  weatherStep(dt, storm, force) {
    const g = this.wg, W = this.weather.width, H = this.weather.height, calm = reduced();
    const on = storm > 0.01;
    if (!on) { if (this._wOn || force) { g.clearRect(0, 0, W, H); this.flash.style.opacity = 0; this._wOn = false; } return; }
    this._wOn = true;
    const N = Math.round((innerWidth < 760 ? 90 : 170) * storm);
    while (this.drops.length < N) this.drops.push({ x: Math.random() * 1.2 - 0.1, y: Math.random(), v: 0.9 + Math.random() * 0.6, l: 0.035 + Math.random() * 0.03, z: Math.random() });
    g.clearRect(0, 0, W, H);
    g.lineCap = 'round';
    const slant = 0.22;
    for (let i = 0; i < N; i++) {
      const d = this.drops[i];
      if (!calm) { d.y += d.v * dt * 1.15; d.x -= d.v * dt * 1.15 * slant * (H / W); if (d.y > 1.05) { d.y = -0.08; d.x = Math.random() * 1.2 - 0.05; } }
      const x = d.x * W, y = d.y * H, len = d.l * H, wdt = (1.4 + d.z * 1.8) * this.ws;
      // a raindrop is a long satin stitch: dark edge + light thread
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - len * slant, y + len);
      g.strokeStyle = 'rgba(28,36,64,.35)'; g.lineWidth = wdt + 1.2 * this.ws; g.stroke();
      g.strokeStyle = `rgba(226,238,255,${(0.55 + d.z * 0.4) * storm})`; g.lineWidth = wdt; g.stroke();
    }
    // lightning: a stitched zig-zag bolt and a soft flash (never in reduced motion; at most one strike every ~2.5 s)
    if (!calm && storm > 0.55) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) { this.nextBolt = 2.6 + Math.random() * 3.2; this.strike(); }
    }
    if (this.bolt) {
      const B = this.bolt; B.t += dt;
      const a = B.t < 0.09 ? 1 : B.t < 0.16 ? 0.25 : B.t < 0.26 ? 0.9 : Math.max(0, 1 - (B.t - 0.26) / 0.35);
      if (a > 0.01) {
        g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
        const path = () => { g.beginPath(); B.pts.forEach(([px, py], j) => (j ? g.lineTo(px * W, py * H) : g.moveTo(px * W, py * H))); };
        g.shadowColor = 'rgba(255,240,170,.9)'; g.shadowBlur = 24 * this.ws;
        path(); g.strokeStyle = `rgba(255,236,150,${a})`; g.lineWidth = 9 * this.ws; g.stroke();
        g.shadowBlur = 0; g.setLineDash([12 * this.ws, 5 * this.ws]);
        path(); g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = 3.5 * this.ws; g.stroke();
        g.restore();
      }
      this.flash.style.opacity = (a * 0.42).toFixed(3);
      if (B.t > 0.7) { this.bolt = null; this.flash.style.opacity = 0; }
    }
  }
  strike() {
    const x0 = 0.15 + Math.random() * 0.7, pts = [[x0, 0]]; let x = x0, yy = 0;
    while (yy < 0.55) { yy += 0.06 + Math.random() * 0.07; x += (Math.random() - 0.5) * 0.08; pts.push([x, yy]); }
    this.bolt = { pts, t: 0 };
    emit('lightning', 1);
  }
}

export function initBackdrop() {
  if (window.__emamBackdrop) return window.__emamBackdrop;
  const b = new Backdrop(); window.__emamBackdrop = b;
  on('motion', () => b.update(true));
  return b;
}
