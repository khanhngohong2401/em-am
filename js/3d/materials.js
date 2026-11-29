// Clay / plush / felt materials and procedurally painted fabric textures.
// Fabric looks follow real close-ups: jersey = rows of tiny V loops, denim = 3x1 diagonal twill
// (indigo front, white back), ripstop = fine weave + raised reinforcement grid with a soft sheen.
import * as THREE from 'three';

let LOW = false;
export const setLowQuality = (v) => { LOW = v; };
export const isLow = () => LOW;

const cache = new Map();

/* tiny tileable felt texture (matted fibres), shared by every matte piece */
let feltTex;
function feltBump() {
  if (feltTex) return feltTex;
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
  let sd = 11; const r = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 3200; i++) {
    const x = r() * n, y = r() * n, a = r() * Math.PI * 2, l = 3 + r() * 12;
    g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.28)'; g.lineWidth = 0.6 + r() * 0.7;
    for (const [dx, dy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { // draw wrapped so the tile has no seams
      g.beginPath(); g.moveTo(x + dx, y + dy); g.quadraticCurveTo(x + dx + Math.cos(a + 1.2) * l * 0.5, y + dy + Math.sin(a + 1.2) * l * 0.5, x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l); g.stroke();
    }
  }
  feltTex = new THREE.CanvasTexture(c); feltTex.wrapS = feltTex.wrapT = THREE.RepeatWrapping; feltTex.repeat.set(3, 3);
  return feltTex;
}

/** Soft material. Matte pieces read as felt / cotton (fibre bump + cloth sheen); glossy ones stay smooth. */
export function clay(hex, o = {}) {
  const key = 'c|' + hex + '|' + JSON.stringify(o);
  if (cache.has(key)) return cache.get(key);
  const felt = o.felt ?? (!o.coat && !o.metal && !o.map && !o.bump && !o.vc && !o.emissive && (o.rough ?? 0.6) >= 0.5 && o.opacity === undefined);
  if (felt) o = { ...o, bump: feltBump(), bumpScale: o.bumpScale ?? 1.4, rough: Math.max(o.rough ?? 0.9, 0.85), sheen: o.sheen ?? 0.8 };
  const base = {
    color: new THREE.Color(hex), roughness: o.rough ?? 0.6, metalness: o.metal ?? 0,
    emissive: new THREE.Color(o.emissive ?? '#000000'), emissiveIntensity: o.ei ?? 1,
    envMapIntensity: o.env ?? 0.8, transparent: o.opacity !== undefined, opacity: o.opacity ?? 1,
    side: o.side ?? THREE.FrontSide, vertexColors: !!o.vc, map: o.map ?? null, bumpMap: o.bump ?? null, bumpScale: o.bumpScale ?? 1,
    depthWrite: o.depthWrite ?? true
  };
  let m;
  if (LOW || o.standard) m = new THREE.MeshStandardMaterial(base);
  else m = new THREE.MeshPhysicalMaterial({ ...base, sheen: o.sheen ?? 0.35, sheenRoughness: felt ? 0.75 : 0.55, sheenColor: new THREE.Color(o.sheenColor ?? '#ffffff'), clearcoat: o.coat ?? 0, clearcoatRoughness: o.coatRough ?? 0.25 });
  cache.set(key, m);
  return m;
}
export const glossy = (hex, o = {}) => clay(hex, { rough: 0.18, coat: 1, sheen: 0, env: 1.2, ...o });
export const glow = (hex, ei = 1.6) => clay(hex, { emissive: hex, ei, rough: 0.45, sheen: 0, standard: true });
export const metal = (hex) => clay(hex, { metal: 0.85, rough: 0.28, sheen: 0, env: 1.4, standard: true });

/* ------------------------------------------------------------------ */
/* Canvas painting helpers                                             */
/* ------------------------------------------------------------------ */
function rnd(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// texture canvases are drawn once and uploaded: keep them CPU-backed, so the browser never has to evict them from GPU memory
function makeCanvas(n, m = n) { const c = document.createElement('canvas'); c.width = n; c.height = m; c.getContext('2d', { willReadFrequently: true }); return c; }
function toTex(c, { srgb = true, repeat = 1 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
function speckle(g, n, count, colors, a, seed, size = 1.5) {
  const r = rnd(seed);
  for (let i = 0; i < count; i++) { g.globalAlpha = a * (0.4 + r() * 0.6); g.fillStyle = colors[(r() * colors.length) | 0]; g.fillRect(r() * n, r() * n, size, size); }
  g.globalAlpha = 1;
}

/* Each painter returns { color: canvas, height: canvas } */
const painters = {
  jersey(n, base = '#FFB27E', loop = '#E98F5B') {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, n, n); k.fillStyle = '#000'; k.fillRect(0, 0, n, n);
    const sx = n / 64, sy = n / 48;
    g.lineWidth = sx * 0.55; k.lineWidth = sx * 0.7; g.lineCap = k.lineCap = 'round';
    for (let y = 0; y < 48; y++) for (let x = 0; x < 64; x++) {
      const px = x * sx, py = y * sy;
      g.strokeStyle = loop; g.globalAlpha = 0.45;
      g.beginPath(); g.moveTo(px + sx * 0.1, py); g.lineTo(px + sx * 0.5, py + sy * 0.9); g.lineTo(px + sx * 0.9, py); g.stroke();
      g.strokeStyle = '#fff'; g.globalAlpha = 0.25;
      g.beginPath(); g.moveTo(px + sx * 0.18, py + sy * 0.05); g.lineTo(px + sx * 0.5, py + sy * 0.7); g.stroke();
      k.strokeStyle = '#fff'; k.globalAlpha = 0.9;
      k.beginPath(); k.moveTo(px + sx * 0.1, py); k.lineTo(px + sx * 0.5, py + sy * 0.9); k.lineTo(px + sx * 0.9, py); k.stroke();
    }
    g.globalAlpha = 1; speckle(g, n, 2600, ['#fff', loop], 0.18, 7); // heathered look
    return { color: c, height: h };
  },
  denim(n, back = false) {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = back ? '#E6E9F3' : '#2C4785'; g.fillRect(0, 0, n, n);
    k.fillStyle = '#000'; k.fillRect(0, 0, n, n);
    const step = n / 64;
    for (let i = -n; i < n * 2; i += step) {
      g.strokeStyle = back ? 'rgba(60,90,160,.28)' : 'rgba(110,140,205,.55)'; g.lineWidth = step * 0.45;
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + n, n); g.stroke();
      g.strokeStyle = back ? 'rgba(255,255,255,.5)' : 'rgba(20,30,70,.45)'; g.lineWidth = step * 0.25;
      g.beginPath(); g.moveTo(i + step * 0.6, 0); g.lineTo(i + n + step * 0.6, n); g.stroke();
      k.strokeStyle = '#fff'; k.lineWidth = step * 0.5; k.beginPath(); k.moveTo(i, 0); k.lineTo(i + n, n); k.stroke();
    }
    if (!back) {
      speckle(g, n, 3200, ['#E8EEFF', '#9FB6E8'], 0.35, 11, 1.2); // white weft peeking through
      const r = rnd(5); g.globalAlpha = 0.08; for (let i = 0; i < 18; i++) { g.fillStyle = '#C8D6FF'; g.fillRect(r() * n, 0, 2 + r() * 8, n); } // slub streaks
      g.globalAlpha = 1;
    }
    return { color: c, height: h };
  },
  ripstop(n, base = '#5BB8F0') {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, n, n); k.fillStyle = '#222'; k.fillRect(0, 0, n, n);
    const fine = n / 128, big = n / 8;
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
    for (let i = 0; i < n; i += fine * 2) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, n); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(n, i); g.stroke(); }
    g.strokeStyle = 'rgba(220,245,255,.55)'; g.lineWidth = fine * 1.6; k.strokeStyle = '#fff'; k.lineWidth = fine * 2;
    for (let i = 0; i <= n; i += big) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, n); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(n, i); g.stroke();
      k.beginPath(); k.moveTo(i, 0); k.lineTo(i, n); k.stroke(); k.beginPath(); k.moveTo(0, i); k.lineTo(n, i); k.stroke();
    }
    return { color: c, height: h };
  },
  gingham(n, col = '#A98BFF', base = '#FFFFFF') {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, n, n);
    const cell = n / 8; g.fillStyle = col;
    for (let i = 0; i < 8; i += 2) { g.globalAlpha = 0.5; g.fillRect(i * cell, 0, cell, n); g.fillRect(0, i * cell, n, cell); }
    g.globalAlpha = 1; weave(g, n, 'rgba(0,0,0,.05)'); weaveH(k, n);
    return { color: c, height: h };
  },
  dots(n, base = '#FF9FCB', dot = '#FFFFFF') {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, n, n);
    const s = n / 8; g.fillStyle = dot;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.beginPath(); g.arc(x * s + (y % 2 ? s / 2 : 0) + s / 4, y * s + s / 2, s * 0.17, 0, 7); g.fill(); }
    weave(g, n, 'rgba(0,0,0,.05)'); weaveH(k, n);
    return { color: c, height: h };
  },
  stripes(n, col = '#FFD84A', base = '#FFF8DC') {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, n, n); g.fillStyle = col;
    const s = n / 10; for (let i = 0; i < 10; i += 2) g.fillRect(i * s, 0, s * 1.1, n);
    weave(g, n, 'rgba(0,0,0,.05)'); weaveH(k, n);
    return { color: c, height: h };
  },
  flannel(n) {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = '#FFE6C9'; g.fillRect(0, 0, n, n);
    const bands = [['#FF7A2F', 0.0, 0.18], ['#FF5A4E', 0.32, 0.06], ['#FFD84A', 0.5, 0.05], ['#FF7A2F', 0.62, 0.18], ['#C2216F', 0.86, 0.04]];
    for (const [col, at, w] of bands) { g.globalAlpha = 0.55; g.fillStyle = col; g.fillRect(at * n, 0, w * n, n); g.fillRect(0, at * n, n, w * n); }
    g.globalAlpha = 1; speckle(g, n, 3000, ['#fff', '#C25A20'], 0.15, 3); weaveH(k, n);
    return { color: c, height: h };
  },
  felt(n, base = '#F7A8CB') {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, n, n); k.fillStyle = '#777'; k.fillRect(0, 0, n, n);
    const r = rnd(9); g.lineWidth = 1; k.lineWidth = 1;
    for (let i = 0; i < 5200; i++) {
      const x = r() * n, y = r() * n, a = r() * 6.28, l = 2 + r() * 6;
      g.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(120,40,80,.10)';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      k.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.35)';
      k.beginPath(); k.moveTo(x, y); k.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); k.stroke();
    }
    return { color: c, height: h };
  },
  wood(n) {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    const r = rnd(21), planks = 6, w = n / planks;
    k.fillStyle = '#999'; k.fillRect(0, 0, n, n);
    for (let i = 0; i < planks; i++) {
      const l = 82 + r() * 8; g.fillStyle = 'hsl(32,62%,' + l + '%)'; g.fillRect(i * w, 0, w, n);
      g.strokeStyle = 'rgba(150,90,40,.18)'; for (let j = 0; j < 9; j++) { g.beginPath(); const x0 = i * w + r() * w; g.moveTo(x0, 0); g.bezierCurveTo(x0 + 6, n * 0.3, x0 - 6, n * 0.7, x0 + 3, n); g.stroke(); }
      g.fillStyle = 'rgba(120,70,30,.35)'; g.fillRect(i * w, 0, 2, n); k.fillStyle = '#222'; k.fillRect(i * w, 0, 3, n);
    }
    return { color: c, height: h };
  },
  yarn(n, col = '#FFD84A') {
    const c = makeCanvas(n), g = c.getContext('2d');
    g.fillStyle = col; g.fillRect(0, 0, n, n);
    g.lineWidth = n / 64;
    for (let i = -n; i < n * 2; i += n / 22) {
      g.strokeStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.moveTo(i, 0); g.quadraticCurveTo(i + n / 3, n / 2, i - n / 6, n); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.moveTo(i + 3, 0); g.quadraticCurveTo(i + n / 3 + 3, n / 2, i - n / 6 + 3, n); g.stroke();
    }
    return { color: c, height: c };
  },
  basket(n) {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = '#C98A4B'; g.fillRect(0, 0, n, n); k.fillStyle = '#000'; k.fillRect(0, 0, n, n);
    const s = n / 12;
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
      const on = (x + y) % 2; g.fillStyle = on ? '#D99C5C' : '#B47538'; g.fillRect(x * s + 1, y * s + 1, s - 2, s - 2);
      const gr = k.createLinearGradient(x * s, y * s, on ? x * s + s : x * s, on ? y * s : y * s + s); gr.addColorStop(0, '#333'); gr.addColorStop(0.5, '#fff'); gr.addColorStop(1, '#333');
      k.fillStyle = gr; k.fillRect(x * s, y * s, s, s);
    }
    return { color: c, height: h };
  },
  tiles(n, base = '#FFD97A') {
    const c = makeCanvas(n), h = makeCanvas(n), g = c.getContext('2d'), k = h.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, n, n); k.fillStyle = '#fff'; k.fillRect(0, 0, n, n);
    g.strokeStyle = 'rgba(200,140,40,.35)'; g.lineWidth = n / 120; k.strokeStyle = '#000'; k.lineWidth = n / 60;
    for (let i = 0; i <= 4; i++) { const p = i * n / 4; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, n); g.moveTo(0, p); g.lineTo(n, p); g.stroke(); k.beginPath(); k.moveTo(p, 0); k.lineTo(p, n); k.moveTo(0, p); k.lineTo(n, p); k.stroke(); }
    speckle(g, n, 900, ['#fff'], 0.25, 4, 2);
    return { color: c, height: h };
  },
  grid(n) {
    const c = makeCanvas(n), g = c.getContext('2d');
    g.fillStyle = '#5BC89C'; g.fillRect(0, 0, n, n);
    for (let i = 0; i <= 16; i++) { const p = i * n / 16; g.strokeStyle = i % 4 ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.8)'; g.lineWidth = i % 4 ? 1 : 2; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, n); g.moveTo(0, p); g.lineTo(n, p); g.stroke(); }
    return { color: c, height: c };
  }
};
function weave(g, n, col) { g.fillStyle = col; const s = n / 128; for (let y = 0; y < 128; y++) for (let x = (y % 2); x < 128; x += 2) g.fillRect(x * s, y * s, s * 0.6, s * 0.6); }
function weaveH(k, n) { k.fillStyle = '#000'; k.fillRect(0, 0, n, n); k.fillStyle = '#fff'; const s = n / 128; for (let y = 0; y < 128; y++) for (let x = (y % 2); x < 128; x += 2) k.fillRect(x * s, y * s, s * 0.7, s * 0.7); }

/** Patchwork made of four real fabric looks with stitched seams. */
function patchwork(n) {
  const c = makeCanvas(n), g = c.getContext('2d'), h = makeCanvas(n), k = h.getContext('2d');
  const parts = [painters.gingham(n / 2, '#A98BFF'), painters.dots(n / 2), painters.stripes(n / 2), painters.flannel(n / 2)];
  parts.forEach((p, i) => { g.drawImage(p.color, (i % 2) * n / 2, ((i / 2) | 0) * n / 2); k.drawImage(p.height, (i % 2) * n / 2, ((i / 2) | 0) * n / 2); });
  g.setLineDash([n / 40, n / 60]); g.strokeStyle = '#FF7A2F'; g.lineWidth = n / 120;
  g.beginPath(); g.moveTo(n / 2, 0); g.lineTo(n / 2, n); g.moveTo(0, n / 2); g.lineTo(n, n / 2); g.stroke();
  return { color: c, height: h };
}

/** A T-shirt cut-out (transparent outside the shirt) for floating clothes. */
function teeCut(src, n) {
  const c = makeCanvas(n), g = c.getContext('2d');
  g.drawImage(src, 0, 0, n, n);
  g.globalCompositeOperation = 'destination-in';
  g.beginPath();
  g.moveTo(n * 0.33, n * 0.06); g.quadraticCurveTo(n * 0.5, n * 0.2, n * 0.67, n * 0.06);
  g.lineTo(n * 0.98, n * 0.24); g.lineTo(n * 0.86, n * 0.44); g.lineTo(n * 0.76, n * 0.38);
  g.lineTo(n * 0.78, n * 0.97); g.lineTo(n * 0.22, n * 0.97); g.lineTo(n * 0.24, n * 0.38);
  g.lineTo(n * 0.14, n * 0.44); g.lineTo(n * 0.02, n * 0.24); g.closePath(); g.fill();
  g.globalCompositeOperation = 'source-over';
  g.setLineDash([n / 50, n / 70]); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = n / 140; g.stroke();
  return c;
}

/* Fabric registry: id -> recipe */
const FABRICS = {
  cotton: { label: 'Peach cotton', paint: (n) => painters.jersey(n), repeat: 2, sheen: 0.8, rough: 0.85 },
  'cotton-damp': { label: 'Damp cotton', paint: (n) => { const p = painters.jersey(n, '#C9AE9C', '#9C7E6C'); const g = p.color.getContext('2d'); const r = rnd(3); for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(70,60,90,.18)'; g.beginPath(); g.ellipse(r() * n, r() * n, 20 + r() * 60, 14 + r() * 40, r() * 3, 0, 7); g.fill(); } return p; }, repeat: 2, sheen: 0.2, rough: 0.55 },
  denim: { label: 'Blue denim', paint: (n) => painters.denim(n), back: (n) => painters.denim(n, true), repeat: 2, sheen: 0.25, rough: 0.8 },
  parachute: { label: 'Parachute', paint: (n) => painters.ripstop(n), repeat: 1.5, sheen: 0.1, rough: 0.32, coat: 0.6 },
  scraps: { label: 'Patchwork', paint: (n) => patchwork(n), repeat: 1, sheen: 0.5, rough: 0.8 },
  'gingham-lilac': { label: 'Lilac gingham', paint: (n) => painters.gingham(n, '#A98BFF'), repeat: 2, sheen: 0.5, rough: 0.8 },
  'gingham-mint': { label: 'Mint gingham', paint: (n) => painters.gingham(n, '#81BE88'), repeat: 2, sheen: 0.5, rough: 0.8 },
  'dots-pink': { label: 'Pink dots', paint: (n) => painters.dots(n), repeat: 2, sheen: 0.5, rough: 0.8 },
  'stripe-butter': { label: 'Butter stripes', paint: (n) => painters.stripes(n), repeat: 2, sheen: 0.5, rough: 0.8 },
  flannel: { label: 'Cozy flannel', paint: (n) => painters.flannel(n), repeat: 2, sheen: 0.7, rough: 0.9 },
  'tee-mint': { label: 'Mint T-shirt', paint: (n) => painters.jersey(n, '#8FE6C8', '#4FBF99'), repeat: 1, sheen: 0.8, rough: 0.85, tee: true },
  'tee-peach': { label: 'Peach T-shirt', paint: (n) => painters.jersey(n, '#FFB27E', '#E98F5B'), repeat: 1, sheen: 0.8, rough: 0.85, tee: true },
  'tee-butter': { label: 'Yellow T-shirt', paint: (n) => painters.jersey(n, '#FFE07A', '#E8B93A'), repeat: 1, sheen: 0.8, rough: 0.85, tee: true },
  felt: { label: 'Felt', paint: (n) => painters.felt(n), repeat: 1, sheen: 1, rough: 0.95 },
  'felt-lilac': { label: 'Felt', paint: (n) => painters.felt(n, '#C9B6FF'), repeat: 1, sheen: 1, rough: 0.95 },
  'felt-pink': { label: 'Felt', paint: (n) => painters.felt(n, '#FFB4CE'), repeat: 1, sheen: 1, rough: 0.95 },
  'felt-blue': { label: 'Felt', paint: (n) => painters.felt(n, '#9CDCFF'), repeat: 1, sheen: 1, rough: 0.95 },
  'felt-cloud': { label: 'Felt', paint: (n) => painters.felt(n, '#F4FBFF'), repeat: 1, sheen: 1, rough: 0.95 },
  wood: { label: 'Wood', paint: (n) => painters.wood(n), repeat: 1, sheen: 0, rough: 0.7 },
  basket: { label: 'Basket', paint: (n) => painters.basket(n), repeat: 3, sheen: 0, rough: 0.8 },
  tiles: { label: 'Tiles', paint: (n) => painters.tiles(n), repeat: 4, sheen: 0, rough: 0.65 },
  grid: { label: 'Cutting mat', paint: (n) => painters.grid(n), repeat: 1, sheen: 0, rough: 0.6 },
  'yarn-butter': { label: 'Yarn', paint: (n) => painters.yarn(n), repeat: 2, sheen: 0.9, rough: 0.9 },
  'yarn-pink': { label: 'Yarn', paint: (n) => painters.yarn(n, '#FF8EC0'), repeat: 2, sheen: 0.9, rough: 0.9 },
  'yarn-mint': { label: 'Yarn', paint: (n) => painters.yarn(n, '#6FE3C2'), repeat: 2, sheen: 0.9, rough: 0.9 }
};
export const fabricLabel = (id) => (FABRICS[id] ? FABRICS[id].label : id);

const texCache = new Map();
function paintOnce(id, n) {
  const key = id + '@' + n;
  if (!texCache.has(key)) texCache.set(key, FABRICS[id].paint(n));
  return texCache.get(key);
}

/** Fabric material. side: 'front' | 'back' | 'double'. */
export function fabric(id, { side = 'double', repeat, size } = {}) {
  const f = FABRICS[id] || FABRICS.cotton;
  const key = 'f|' + id + '|' + side + '|' + (repeat ?? '') + '|' + LOW;
  if (cache.has(key)) return cache.get(key);
  const n = size ?? (LOW ? 256 : 512);
  const painted = side === 'back' && f.back ? f.back(n) : paintOnce(id, n);
  let colorCanvas = painted.color;
  if (f.tee) colorCanvas = teeCut(painted.color, n);
  const rep = repeat ?? f.repeat;
  const map = toTex(colorCanvas, { repeat: f.tee ? 1 : rep });
  const bump = toTex(painted.height, { srgb: false, repeat: f.tee ? 1 : rep });
  const m = clay('#ffffff', {
    map, bump, bumpScale: LOW ? 0.6 : 1.4, rough: f.rough, sheen: f.sheen, coat: f.coat ?? 0, coatRough: 0.45,
    side: side === 'double' ? THREE.DoubleSide : side === 'back' ? THREE.BackSide : THREE.FrontSide, env: 0.7
  });
  if (f.tee) { m.alphaTest = 0.5; m.transparent = false; }
  cache.set(key, m);
  return m;
}

/** Patchwork cover for a rectangular cushion: real fabric squares sewn together in a cols × rows grid,
 *  with sunken seams and a running stitch along each one (like the beds in our Week 10 photo). */
export function patchworkFabric(ids, { cols = 2, rows = 2, aspect = 1.33, stitch = '#FFFDF6', seed = 1 } = {}) {
  const key = 'pw|' + ids.join(',') + '|' + cols + 'x' + rows + '|' + aspect.toFixed(2) + '|' + stitch + '|' + LOW;
  if (cache.has(key)) return cache.get(key);
  const W = LOW ? 320 : 512, H = Math.round(W / aspect);
  const c = makeCanvas(W, H), h = makeCanvas(W, H);
  const g = c.getContext('2d'), k = h.getContext('2d');
  const cw = W / cols, ch = H / rows, r = rnd(seed);
  k.fillStyle = '#fff'; k.fillRect(0, 0, W, H);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const id = ids[(y * cols + x) % ids.length], f = FABRICS[id] || FABRICS.cotton, p = paintOnce(id, 256);
    const tile = 256 / Math.max(1, (f.repeat || 1) * 0.8);
    g.save(); g.beginPath(); g.rect(x * cw, y * ch, cw, ch); g.clip();
    // each square is cut a little off-grain, so the patterns never line up perfectly
    g.translate(x * cw + cw / 2, y * ch + ch / 2); g.rotate((r() - 0.5) * 0.06); g.translate(-cw / 2, -ch / 2);
    for (let ty = -tile; ty < ch + tile; ty += tile) for (let tx = -tile; tx < cw + tile; tx += tile) g.drawImage(p.color, tx, ty, tile, tile);
    g.restore();
    k.save(); k.globalAlpha = 0.5; k.beginPath(); k.rect(x * cw, y * ch, cw, ch); k.clip();
    for (let ty = 0; ty < ch; ty += tile) for (let tx = 0; tx < cw; tx += tile) k.drawImage(p.height, x * cw + tx, y * ch + ty, tile, tile);
    k.restore();
  }
  // seams: a soft shadow groove, then a running stitch on top
  const seam = (x0, y0, x1, y1) => {
    g.setLineDash([]); g.lineCap = 'round';
    g.strokeStyle = 'rgba(60,40,30,.32)'; g.lineWidth = W / 90; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = W / 300; g.beginPath(); g.moveTo(x0 + 2, y0 + 2); g.lineTo(x1 + 2, y1 + 2); g.stroke();
    g.setLineDash([W / 70, W / 120]); g.strokeStyle = stitch; g.lineWidth = W / 260; g.beginPath(); g.moveTo(x0 + 5, y0 + 5); g.lineTo(x1 + 5, y1 + 5); g.stroke();
    k.setLineDash([]); k.strokeStyle = '#000'; k.lineWidth = W / 70; k.beginPath(); k.moveTo(x0, y0); k.lineTo(x1, y1); k.stroke();
  };
  for (let x = 1; x < cols; x++) seam(x * cw, 0, x * cw, H);
  for (let y = 1; y < rows; y++) seam(0, y * ch, W, y * ch);
  g.setLineDash([]);
  const map = toTex(c), bump = toTex(h, { srgb: false });
  map.wrapS = map.wrapT = bump.wrapS = bump.wrapT = THREE.ClampToEdgeWrapping;
  const m = clay('#ffffff', { map, bump, bumpScale: LOW ? 0.8 : 2, rough: 0.85, sheen: 0.7, env: 0.7 });
  cache.set(key, m);
  return m;
}

/** A small preview image (data URL) of a fabric for HTML buttons. */
export function fabricPreview(id, n = 160) {
  const f = FABRICS[id]; if (!f) return '';
  const p = paintOnce(id, 512);
  const c = makeCanvas(n), g = c.getContext('2d');
  const tile = n / (f.repeat || 1);
  for (let y = 0; y < n; y += tile) for (let x = 0; x < n; x += tile) g.drawImage(p.color, x, y, tile, tile);
  return c.toDataURL('image/png');
}

/** A text sprite (Montserrat) for "Zzz", labels, etc. */
export function textSprite(text, { color = '#18205E', bg = null, size = 128, font = '900 italic', w = 512, h = 192 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; const r = h / 2.4; g.beginPath(); g.roundRect ? g.roundRect(8, 8, w - 16, h - 16, r) : g.rect(8, 8, w - 16, h - 16); g.fill(); }
  g.font = font + ' ' + size + 'px Montserrat, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(w / h, 1, 1);
  return s;
}

/** The sky is a woven cotton cloth: a vertical gradient dyed into a plain weave, with cross-stitch stars. */
export function skyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#56B7E8') }, mid: { value: new THREE.Color('#8CCDF0') }, bottom: { value: new THREE.Color('#E6F4FB') }, stars: { value: 0 }, time: { value: 0 }, sunDir: { value: new THREE.Vector3(0.4, 0.35, -0.85).normalize() }, sunGlow: { value: 1 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform float stars; uniform float time; uniform vec3 sunDir; uniform float sunGlow; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec3 d = normalize(vP); float y = d.y;
        vec3 col = mix(bottom, mid, smoothstep(-0.15, 0.22, y));
        col = mix(col, top, smoothstep(0.18, 0.85, y));
        // dye is never perfectly even on cloth: soft cloudy mottling
        vec2 sp = vec2(atan(d.z, d.x), asin(clamp(y, -1.0, 1.0)));
        col *= 0.97 + 0.06 * vn(sp * vec2(6.0, 9.0));
        // plain weave: warp and weft threads, each one round (lighter crown, darker edges)
        vec2 w = sp * vec2(260.0, 260.0);
        vec2 fw = fwidth(w);
        float aa = 1.0 - smoothstep(0.35, 0.8, max(fw.x, fw.y));
        vec2 id = floor(w), c = fract(w);
        float over = mod(id.x + id.y, 2.0);
        float warp = sin(c.x * 3.14159), weft = sin(c.y * 3.14159);
        float crown = mix(weft, warp, over);
        float slub = (h(vec2(over > 0.5 ? id.x : id.y, over)) - 0.5) * 0.06;
        float gap = smoothstep(0.0, 0.12, min(min(c.x, 1.0 - c.x), min(c.y, 1.0 - c.y)));
        col *= mix(1.0, (0.86 + 0.16 * crown + slub) * mix(0.9, 1.0, gap), aa);
        float sd = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.96, 0.86) * (pow(sd, 6.0) * 0.16 + pow(sd, 60.0) * 0.32) * sunGlow;
        if (stars > 0.0) {
          // cross-stitch stars: little X's of cream floss on the night weave
          vec2 uv = sp * vec2(40.0, 40.0); vec2 sid = floor(uv); vec2 f = fract(uv) - 0.5;
          float r = h(sid);
          float on = step(0.93, r) * smoothstep(0.15, 0.55, y);
          vec2 q = f * (1.6 + r * 1.2);
          float x1 = abs(q.x - q.y), x2 = abs(q.x + q.y);
          float arm = smoothstep(0.09, 0.04, min(x1, x2)) * step(max(abs(q.x), abs(q.y)), 0.28);
          float tw = 0.75 + 0.25 * sin(time * 1.5 + r * 40.0);
          col = mix(col, vec3(1.0, 0.95, 0.8) * tw, arm * on * stars);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`
  });
  return new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), mat);
}
