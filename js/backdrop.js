// The 2D embroidered backdrop behind the 3D friends.
// Every section has its own hand-sewn picture (satin-stitch hills and clouds, running-stitch paths,
// cross-stitch stars) painted once on a canvas, and its own theme colour. While you scroll from one
// section to the next, the two pictures cross-fade, so the colour of the page shifts like a gradient.
// The rain and lightning of the story live here too (a light canvas drawn only while it rains).
// Only Bông, Len, the beds and the things they touch stay 3D (js/3d/world.js draws them on a clear canvas).
import { $, $$, clamp, reduced, on, emit } from './core.js';
import { THEMES, ORDER, Kit, ART, shade, setLinen } from './stitchart.js';
export { THEMES, Kit, shade };

export const linenReady = new Promise((res) => { const im = new Image(); im.onload = () => { setLinen(im); res(); }; im.onerror = () => res(); im.src = 'images/tex/linen.webp'; });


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
    this.src = {}; this.cur = null; this.next = null; // id → decoded JPEG of that section's picture
    this.secs = []; this.measure();
    this.size = this.pickSize();
    this.drops = []; this.bolt = null; this.flashV = 0; this.nextBolt = 2;
    this.last = performance.now();
    window.addEventListener('resize', () => { clearTimeout(this._rt); this._rt = setTimeout(() => { this.measure(); const s = this.pickSize(); if (Math.abs(s.w / s.h - this.size.w / this.size.h) > 0.25) { this.size = s; this.src = {}; this.need = null; this.sizeLayers(); this.update(true); } this.sizeWeather(); }, 250); });
    setInterval(() => this.measure(), 1500);
    this.sizeWeather(); this.sizeLayers();
    this.startPainter();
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
  /**
   * The pictures are painted one at a time in a worker (OffscreenCanvas), so the page stays free: the stitched
   * logo sews smoothly and links work from the first moment. The section you look at goes first, then the rest
   * in story order. Browsers without OffscreenCanvas paint on the page instead, one picture per idle moment.
   */
  startPainter() {
    this.busy = null; this.need = null;
    let w = null;
    try { if (window.Worker && window.OffscreenCanvas && OffscreenCanvas.prototype.convertToBlob) w = new Worker(new URL('./backdrop-worker.js', import.meta.url), { type: 'module' }); } catch (e) { w = null; }
    this.worker = w;
    if (w) {
      w.onmessage = (e) => {
        const { id, key, blob } = e.data; this.busy = null;
        if (!blob) { if (e.data.err) console.warn('backdrop', id, e.data.err); this.src[id] = this.src[id] || 'failed'; this.pump(); return; }
        if (key !== this.key()) { this.pump(); return; } // the window changed shape meanwhile
        const img = new Image(); img.src = URL.createObjectURL(blob);
        (img.decode ? img.decode() : new Promise((r, j) => { img.onload = r; img.onerror = j; }))
          .then(() => { if (key === this.key()) { this.src[id] = img; this.reveal(); this.update(true); } })
          .catch(() => {}).finally(() => this.pump());
      };
      w.onerror = () => { this.worker = null; this.busy = null; this.pump(); }; // e.g. no module workers: paint here
    }
    this.pump();
  }
  key() { return this.size.w + 'x' + this.size.h; }
  pump() {
    if (this.busy) return;
    const id = (this.need && !this.src[this.need]) ? this.need : ORDER.find((k) => !this.src[k]);
    if (!id) return;
    this.busy = id;
    if (this.worker) {
      const { w, h } = this.size;
      this.worker.postMessage({ id, key: this.key(), w, h, seed: ORDER.indexOf(id) * 977 + 13 });
    } else {
      const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 120));
      linenReady.then(() => idle(() => { this.busy = null; this.paint(id); this.reveal(); this.update(true); this.pump(); }));
    }
  }
  /** the first picture fades in over the plain sky colour */
  reveal() {
    if (this._shown) return; this._shown = true;
    this.el.classList.add('bd-fade'); setTimeout(() => this.el.classList.remove('bd-fade'), 1200);
  }
  setLayer(L, id) {
    if (L.dataset.id === id) return true;
    const src = this.src[id];
    if (!src || src === 'failed') { if (!src) { this.need = id; this.pump(); } return false; }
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
    if (!okA && this._bg !== cur.id) { this._bg = cur.id; const T = THEMES[cur.id]; this.el.style.background = `linear-gradient(${T.sky.join(', ')} 62%, ${T.ground})`; }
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
