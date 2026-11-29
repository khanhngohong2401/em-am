// Clay props: beds, spools, yarn, islands, houses, fences, clouds, balloons, sewing tools...
import * as THREE from 'three';
import { cushionStage, feltMaterial } from './textile.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clay, glossy, glow, fabric, metal, patchworkFabric } from './materials.js';

const TAU = Math.PI * 2;
export const SPH = new THREE.SphereGeometry(1, 24, 16);
export function M(geo, mat, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.scale.set(...s); m.rotation.set(...r);
  m.castShadow = shadow; m.receiveShadow = true; return m;
}
export const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const rnd = (seed = 1) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

/* ---------------- pet bed: a small rectangular patchwork cushion ----------------
   Like the real beds in our Week 10 photo: a puffy rectangle sewn from fabric squares, pinched thin at the
   edge seam (with piping), and tufted with little buttons where the squares meet. */
const pillowCache = new Map();
export function pillowGeometry(w, h, d, tufts) {
  const key = [w, h, d].map((v) => v.toFixed(3)).join('|') + '|' + tufts.map((t) => t.join(',')).join(';');
  if (pillowCache.has(key)) return pillowCache.get(key);
  const geo = new THREE.BoxGeometry(w, h, d, 30, 2, 22), pos = geo.attributes.position;
  const sig = Math.min(w, d) * 0.085, dep = h * 0.2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = Math.min(1, Math.abs(x) / (w / 2)), v = Math.min(1, Math.abs(z) / (d / 2));
    const e = (1 - Math.pow(u, 4)) * (1 - Math.pow(v, 4));
    // puffy in the middle, pinched to a thin seam at the edge; the sides bulge out a little
    let ny = y * (0.16 + 0.84 * Math.pow(Math.max(0, e), 0.42));
    const bul = 1 + 0.03 * (1 - Math.pow((2 * y) / h, 2)) * (1 - e);
    if (y !== 0) {
      let dip = 0;
      for (const [tx, tz] of tufts) { const r2 = (x - tx) ** 2 + (z - tz) ** 2; dip += Math.exp(-r2 / (2 * sig * sig)); }
      ny -= Math.sign(y) * dep * Math.min(1, dip) * (y > 0 ? 1 : 0.5);
    }
    pos.setXYZ(i, x * bul, ny, z * bul);
  }
  geo.computeVertexNormals();
  pillowCache.set(key, geo);
  return geo;
}
function roundRectCurve(w, d, r, y = 0) {
  const pts = [], n = 6;
  const corner = (cx, cz, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * Math.PI / 2; pts.push(new THREE.Vector3(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r)); } };
  corner(w / 2 - r, d / 2 - r, 0); corner(-w / 2 + r, d / 2 - r, Math.PI / 2); corner(-w / 2 + r, -d / 2 + r, Math.PI); corner(w / 2 - r, -d / 2 + r, Math.PI * 1.5);
  return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.2);
}
const BTN = new THREE.SphereGeometry(1, 14, 8);
export function cushion(o = {}) {
  const { w = 1.2, d = 0.9, h = 0.24, cols = 2, rows = 2, patches = ['gingham-mint', 'dots-pink', 'stripe-butter', 'denim'], piping = '#FFFDF6', button = '#F278A0', seed = 1 } = o;
  const g = new THREE.Group(); g.name = 'cushion';
  const tufts = [];
  for (let y = 1; y < rows; y++) for (let x = 1; x < cols; x++) tufts.push([-w / 2 + (x * w) / cols, -d / 2 + (y * d) / rows]);
  const geo = pillowGeometry(w, h, d, tufts);
  const body = M(geo, patchworkFabric(patches, { cols, rows, aspect: w / d, seed }), [0, h / 2, 0]);
  const pipe = M(new THREE.TubeGeometry(roundRectCurve(w * 1.005, d * 1.005, Math.min(w, d) * 0.08), 120, Math.max(0.012, h * 0.075), 6, true), clay(piping, { sheen: 0.8 }), [0, h / 2, 0]);
  const btnMat = clay(button, { sheen: 0.4 });
  const buttons = tufts.map(([x, z]) => { const b = M(BTN, btnMat, [x, 0, z], [h * 0.13, h * 0.06, h * 0.13], [0, 0, 0], false); g.add(b); return b; });
  g.add(body, pipe);
  // f: 0 = an empty flat cover, 1 = fully stuffed
  const setFill = (f) => {
    const sy = 0.12 + 0.88 * f;
    body.scale.y = sy; body.position.y = (h / 2) * sy;
    pipe.position.y = (h / 2) * sy;
    buttons.forEach((b) => { b.position.y = h * sy * (1 - 0.2) + 0.004; });
    g.userData.top = h * sy * 0.9;
  };
  g.userData = { body, pipe, buttons, w, d, h, setFill, top: h * 0.9 };
  setFill(1);
  return g;
}

/* old name kept for callers: a dog-sized cushion (r ≈ the old round bed's radius) */
export function bed(o = {}) {
  const { r = 0.72, rim = 'gingham-mint', cushion: c2 = 'cotton', h, cols = 2, rows = 2, button, seed } = o;
  const ids = [rim, c2, c2 === 'cotton' ? 'stripe-butter' : 'cotton', rim === 'denim' ? 'dots-pink' : 'denim'];
  return cushion({ w: r * 1.7, d: r * 1.28, h: h ?? 0.2 + r * 0.06, cols, rows, patches: ids, button, seed: seed ?? Math.round(r * 100) });
}

/* ---------------- sewing spool ---------------- */
export function spool(o = {}) {
  const { h = 1, r = 0.38, color = '#F278A0', wood = '#F2C27E' } = o;
  const g = new THREE.Group();
  const wm = clay(wood, { sheen: 0.2, rough: 0.55 });
  g.add(M(new THREE.CylinderGeometry(r * 1.35, r * 1.35, h * 0.12, 32), wm, [0, h * 0.06, 0]));
  g.add(M(new THREE.CylinderGeometry(r * 1.35, r * 1.35, h * 0.12, 32), wm, [0, h * 0.94, 0]));
  const thread = M(new THREE.CylinderGeometry(r * 1.12, r * 1.12, h * 0.78, 32, 1), fabric(o.yarn || 'yarn-pink', { repeat: 2 }), [0, h * 0.5, 0]);
  thread.material = thread.material.clone(); thread.material.color = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.3);
  g.add(thread);
  g.add(M(new THREE.CylinderGeometry(r * 0.3, r * 0.3, h * 1.02, 16), clay('#E0A860'), [0, h * 0.5, 0]));
  g.userData.top = h * 1.0;
  return g;
}

/* ---------------- yarn ball ---------------- */
export function yarnBall(o = {}) {
  const { r = 0.22, id = 'yarn-butter' } = o;
  const g = new THREE.Group();
  const ball = M(SPH, fabric(id, { repeat: 2 }), [0, 0, 0], [r, r, r]);
  g.add(ball);
  const wrapMat = clay(id === 'yarn-butter' ? '#F5C92E' : '#FF6FAE', { sheen: 0.9, rough: 0.9 });
  for (let i = 0; i < 4; i++) { const t = M(new THREE.TorusGeometry(r * 1.0, r * 0.06, 6, 40), wrapMat, [0, 0, 0], [1, 1, 1], [i * 0.8, i * 1.3, i * 0.4]); g.add(t); }
  g.userData = { r, ball };
  return g;
}

/* ---------------- star / heart / paw ---------------- */
let starGeo, heartGeo, pawGeo;
export function starGeometry() {
  if (starGeo) return starGeo;
  const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.42 : 1, a = (i / 10) * TAU + Math.PI / 2; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  starGeo = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.16, bevelSegments: 4, curveSegments: 4 }); starGeo.center();
  return starGeo;
}
export function heartGeometry() {
  if (heartGeo) return heartGeo;
  const s = new THREE.Shape();
  s.moveTo(0, -0.9); s.bezierCurveTo(-0.3, -0.6, -1, -0.2, -1, 0.3); s.bezierCurveTo(-1, 0.8, -0.4, 1.0, 0, 0.55);
  s.bezierCurveTo(0.4, 1.0, 1, 0.8, 1, 0.3); s.bezierCurveTo(1, -0.2, 0.3, -0.6, 0, -0.9);
  heartGeo = new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: true, bevelSize: 0.18, bevelThickness: 0.2, bevelSegments: 5, curveSegments: 12 }); heartGeo.center();
  return heartGeo;
}
export function pawGeometry() {
  if (pawGeo) return pawGeo;
  const parts = [];
  const pad = new THREE.CircleGeometry(0.5, 20); pad.scale(1.1, 0.9, 1); pad.translate(0, -0.25, 0); parts.push(pad);
  [[-0.62, 0.3], [-0.22, 0.62], [0.22, 0.62], [0.62, 0.3]].forEach(([x, y]) => { const c = new THREE.CircleGeometry(0.22, 14); c.translate(x, y, 0); parts.push(c); });
  pawGeo = mergeSimple(parts); pawGeo.rotateX(-Math.PI / 2);
  return pawGeo;
}
function mergeSimple(geos) {
  const pos = [], nor = [], idx = []; let off = 0;
  for (const g of geos) { const ng = g.index ? g : g; const p = ng.attributes.position, n = ng.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); } const ix = ng.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i] + off); off += p.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx); return out;
}
// little stuffed felt shapes (used for the flying hearts / sparkles)
export const star = (color = '#F6C34D', s = 0.3) => M(starGeometry(), feltMaterial(color), [0, 0, 0], [s, s, s]);
export const heart = (color = '#F278A0', s = 0.2) => M(heartGeometry(), feltMaterial(color), [0, 0, 0], [s, s, s]);

/* ---------------- cloud ---------------- */
export function cloud(s = 1, seed = 1) {
  const g = new THREE.Group(), r = rnd(seed), mat = clay('#FFFFFF', { sheen: 0.8, rough: 0.9, emissive: '#EEF0FF', ei: 0.25 });
  const n = 5 + ((r() * 3) | 0);
  for (let i = 0; i < n; i++) { const k = 0.45 + r() * 0.55; g.add(M(SPH, mat, [(i - n / 2) * 0.55 + r() * 0.2, r() * 0.25 + (1 - Math.abs(i - n / 2) / n) * 0.35, r() * 0.4 - 0.2], [k, k * 0.85, k], [0, 0, 0], false)); }
  g.scale.setScalar(s);
  return g;
}

/* ---------------- floating island (lathe) ---------------- */
export function island(o = {}) {
  // a big quilted cushion on a stack of folded quilts (the walkable meadow of the bed scene)
  const { r = 6, depth = 3.2, seed = 5 } = o;
  const g = new THREE.Group();
  g.add(cushionStage({ r, seed, piping: '#F278A0' }));
  const layers = ['gingham-mint', 'dots-pink', 'stripe-butter', 'gingham-lilac'];
  let y = -0.42;
  layers.forEach((id, i) => {
    const h = depth / layers.length * 0.8, rr = r * (0.97 - i * 0.07);
    const band = M(new THREE.CylinderGeometry(rr, rr * 0.985, h, 64, 1, true), fabric(id, { repeat: 6 }), [0, y - h / 2, 0], [1, 1, 1], [0, i * 0.7, 0], false);
    band.material.side = THREE.DoubleSide; g.add(band);
    const roll = M(new THREE.TorusGeometry(rr, h * 0.5, 12, 72), fabric(id, { repeat: 4 }), [0, y - h / 2, 0], [1, 1, 0.9], [Math.PI / 2, 0, 0], false); g.add(roll);
    y -= h * 0.92;
  });
  g.userData.r = r;
  return g;
}

/* ---------------- house ---------------- */
export function house(o = {}) {
  const { wall = '#FFF1DC', roof = '#FF7FA9', door = '#A89ADA', s = 1 } = o;
  const g = new THREE.Group();
  g.add(M(rbox(1.4, 1.1, 1.2, 0.12), clay(wall), [0, 0.55, 0]));
  const roofG = new THREE.CylinderGeometry(0.01, 1.05, 0.8, 4, 1); roofG.rotateY(Math.PI / 4);
  g.add(M(roofG, clay(roof, { coat: 0.3 }), [0, 1.48, 0], [1.08, 1, 0.96]));
  g.add(M(rbox(0.36, 0.6, 0.06, 0.05), clay(door, { coat: 0.4 }), [0, 0.32, 0.61]));
  g.add(M(SPH, clay('#F6C34D', { metal: 0.5 }), [0.11, 0.33, 0.65], [0.03, 0.03, 0.03]));
  [-1, 1].forEach((x) => { g.add(M(rbox(0.28, 0.28, 0.06, 0.05), glow('#FFE6A0', 0.7), [x * 0.45, 0.72, 0.61])); });
  g.add(M(rbox(0.2, 0.45, 0.2, 0.05), clay('#FFB27E'), [0.42, 1.6, -0.1]));
  g.scale.setScalar(s);
  return g;
}

/* ---------------- fence (instanced pickets) ---------------- */
export function fence(points, o = {}) {
  const { color = '#FFFFFF', h = 0.7, gap = 0.28 } = o;
  const curve = new THREE.CatmullRomCurve3(points);
  const len = curve.getLength(), n = Math.floor(len / gap);
  const geo = rbox(0.16, h, 0.06, 0.05); geo.translate(0, h / 2, 0);
  const tip = new THREE.ConeGeometry(0.1, 0.14, 4); tip.rotateY(Math.PI / 4); tip.translate(0, h + 0.05, 0);
  const mat = clay(color, { sheen: 0.3 });
  const pick = new THREE.InstancedMesh(geo, mat, n), tips = new THREE.InstancedMesh(tip, mat, n);
  pick.castShadow = tips.castShadow = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const u = i / Math.max(1, n - 1), p = curve.getPointAt(u), tg = curve.getTangentAt(u);
    q.setFromAxisAngle(up, Math.atan2(tg.x, tg.z) + Math.PI / 2);
    m4.compose(p, q, new THREE.Vector3(1, 0.9 + Math.sin(i * 1.7) * 0.08, 1)); pick.setMatrixAt(i, m4); tips.setMatrixAt(i, m4);
  }
  const g = new THREE.Group(); g.add(pick, tips);
  // two rails
  const railPts = curve.getSpacedPoints(40);
  [0.22, 0.5].forEach((y) => { const rc = new THREE.CatmullRomCurve3(railPts.map((p) => p.clone().setY(p.y + y * h / 0.7))); g.add(M(new THREE.TubeGeometry(rc, 60, 0.035, 6), mat, [0, 0, 0], [1, 1, 1], [0, 0, 0])); });
  g.userData.curve = curve; g.userData.h = h;
  return g;
}

/* ---------------- flower / tree / bush ---------------- */
export function flower(color = '#FF8EC0', s = 1) {
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.02, 0.025, 0.36, 6), clay('#56C27A'), [0, 0.18, 0]));
  const pm = clay(color, { sheen: 0.6 });
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.add(M(SPH, pm, [Math.cos(a) * 0.075, 0.38, Math.sin(a) * 0.075], [0.06, 0.03, 0.06])); }
  g.add(M(SPH, clay('#F6C34D', { sheen: 0.5 }), [0, 0.39, 0], [0.045, 0.035, 0.045]));
  g.scale.setScalar(s);
  return g;
}
export function tree(o = {}) {
  const { s = 1, leaf = '#7FD99A' } = o;
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.1, 0.16, 1, 10), clay('#C98A55'), [0, 0.5, 0]));
  const lm = clay(leaf, { sheen: 0.6, rough: 0.85 });
  [[0, 1.25, 0, 0.6], [0.3, 1.05, 0.1, 0.42], [-0.32, 1.1, -0.05, 0.45], [0.05, 1.6, 0, 0.42]].forEach(([x, y, z, r]) => g.add(M(SPH, lm, [x, y, z], [r, r * 0.92, r])));
  g.scale.setScalar(s);
  return g;
}
export function bush(color = '#6FD08E', s = 1) {
  const g = new THREE.Group(), m = clay(color, { sheen: 0.6 });
  [[0, 0.22, 0, 0.3], [0.28, 0.17, 0.05, 0.22], [-0.27, 0.16, 0, 0.24]].forEach(([x, y, z, r]) => g.add(M(SPH, m, [x, y, z], [r, r, r])));
  g.scale.setScalar(s); return g;
}

/* ---------------- hot-air balloon with fabric gores ---------------- */
export function balloon(o = {}) {
  const { colors = ['#F278A0', '#F6C34D', '#81BE88', '#A89ADA', '#E97850', '#FFFFFF'], s = 1 } = o;
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(1, 36, 24), pos = geo.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const a = (Math.atan2(z, x) + Math.PI) / TAU; c.set(colors[Math.floor(a * 12) % colors.length]); col.push(c.r, c.g, c.b);
    if (y < 0) { const k = 1 + y * 0.55; pos.setX(i, x * k); pos.setZ(i, z * k); }
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  g.add(M(geo, clay('#ffffff', { vc: true, sheen: 0.4, coat: 0.2 }), [0, 1.2, 0], [1, 1.12, 1]));
  const basket = M(new THREE.CylinderGeometry(0.26, 0.22, 0.28, 16), fabric('basket'), [0, -0.25, 0]);
  g.add(basket);
  const rope = clay('#C98A55');
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => { const r = M(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 4), rope, [x * 0.2, 0.2, z * 0.2], [1, 1, 1], [z * 0.2, 0, -x * 0.2]); g.add(r); });
  g.scale.setScalar(s);
  g.userData.basket = basket;
  return g;
}

/* ---------------- rainbow ---------------- */
export function rainbow(o = {}) {
  const { r = 3, colors = ['#F278A0', '#FF9A4A', '#F6C34D', '#81BE88', '#5BB8F0', '#A98BFF'], tube = 0.22 } = o;
  const g = new THREE.Group();
  colors.forEach((cc, i) => g.add(M(new THREE.TorusGeometry(r - i * tube * 1.9, tube, 14, 60, Math.PI), clay(cc, { sheen: 0.5 }), [0, 0, 0], [1, 1, 0.8], [0, 0, 0], false)));
  [-1, 1].forEach((s) => g.add(cloud(0.9, s + 5).translateX(s * (r - tube * 4.5)).translateY(0.05)));
  return g;
}

/* ---------------- bunting (triangle flags on a sagging string) ---------------- */
export function bunting(a, b, o = {}) {
  const { n = 11, sag = 0.6, colors = ['#F278A0', '#F6C34D', '#81BE88', '#A89ADA', '#E97850'] } = o;
  const g = new THREE.Group(); const pts = [];
  for (let i = 0; i <= 30; i++) { const u = i / 30; const p = a.clone().lerp(b, u); p.y -= Math.sin(u * Math.PI) * sag; pts.push(p); }
  const curve = new THREE.CatmullRomCurve3(pts);
  g.add(M(new THREE.TubeGeometry(curve, 40, 0.015, 5), clay('#FFFFFF'), [0, 0, 0], [1, 1, 1], [0, 0, 0], false));
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.16, 0, 0, 0.16, 0, 0, 0, -0.32, 0], 3)); tri.computeVertexNormals();
  const flags = [];
  for (let i = 1; i < n; i++) { const p = curve.getPointAt(i / n); const f = new THREE.Mesh(tri, clay(colors[i % colors.length], { side: THREE.DoubleSide, sheen: 0.6 })); f.position.copy(p); f.castShadow = true; g.add(f); flags.push(f); }
  g.userData.flags = flags;
  return g;
}

/* ---------------- workshop tools ---------------- */
/** A rectangular woven crate (our beds and baskets are rectangles, not rounds). r ≈ half the width. */
export function basket(o = {}) {
  const { r = 0.55, h = 0.4 } = o;
  const w = r * 2, d = r * 1.45, t = 0.05, g = new THREE.Group();
  const weave = fabric('basket'), rim = clay('#9A5F2C', { coat: 0.3 });
  g.add(M(rbox(w, t, d, 0.02), weave, [0, t / 2, 0]));
  [[0, -d / 2 + t / 2, w, t], [0, d / 2 - t / 2, w, t]].forEach(([x, z, ww, dd]) => g.add(M(rbox(ww, h, dd, 0.02), weave, [x, h / 2, z])));
  [[-w / 2 + t / 2, 0], [w / 2 - t / 2, 0]].forEach(([x, z]) => g.add(M(rbox(t, h, d, 0.02), weave, [x, h / 2, z])));
  // a stitched rim on top
  [[0, -d / 2, w + 0.04, 0.07], [0, d / 2, w + 0.04, 0.07]].forEach(([x, z, ww, dd]) => g.add(M(rbox(ww, 0.06, dd, 0.025), rim, [x, h, z])));
  [[-w / 2, 0], [w / 2, 0]].forEach(([x, z]) => g.add(M(rbox(0.07, 0.06, d + 0.04, 0.025), rim, [x, h, z])));
  g.userData = { r, h, w, d };
  return g;
}
export function sewingMachine() {
  const g = new THREE.Group(), mint = clay('#8FE6C8', { coat: 0.5, sheen: 0.2 }), cream = clay('#FFF6E6');
  g.add(M(rbox(1.5, 0.22, 0.6, 0.08), mint, [0, 0.11, 0]));
  g.add(M(rbox(0.32, 0.9, 0.5, 0.12), mint, [0.55, 0.62, 0]));
  g.add(M(rbox(1.3, 0.3, 0.46, 0.12), mint, [0.05, 1.0, 0]));
  g.add(M(rbox(0.22, 0.36, 0.36, 0.06), mint, [-0.55, 0.78, 0]));
  g.add(M(rbox(0.5, 0.12, 0.47, 0.04), cream, [0.05, 1.0, 0.02]));
  const wheel = M(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 24), clay('#FF7FA9', { coat: 0.4 }), [0.78, 0.95, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
  wheel.add(M(new THREE.BoxGeometry(0.4, 0.09, 0.05), clay('#FFFFFF'), [0, 0, 0], [1, 1, 1], [0, 0, 0]));
  g.add(wheel);
  const needleBar = new THREE.Group(); needleBar.position.set(-0.55, 0.6, 0.05); g.add(needleBar);
  needleBar.add(M(new THREE.CylinderGeometry(0.025, 0.025, 0.3, 8), metal('#D8DEE8'), [0, 0, 0]));
  needleBar.add(M(new THREE.CylinderGeometry(0.008, 0.003, 0.16, 6), metal('#F0F4FA'), [0, -0.22, 0]));
  g.add(M(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 12), clay('#F278A0'), [0.2, 1.25, 0]));
  g.add(M(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 16), clay('#F2C27E'), [0.2, 1.36, 0]));
  g.userData = { wheel, needleBar };
  return g;
}
export function scissors() {
  const g = new THREE.Group(), blade = metal('#E8EEF6'), handle = clay('#E97850', { coat: 0.5 });
  const a = new THREE.Group(), b = new THREE.Group(); g.add(a, b);
  [a, b].forEach((h, i) => {
    const s = i ? 1 : -1;
    h.add(M(rbox(0.06, 0.02, 0.5, 0.01), blade, [0, 0, 0.25]));
    h.add(M(new THREE.TorusGeometry(0.09, 0.03, 8, 20), handle, [s * 0.08, 0, -0.14], [1, 1, 1], [Math.PI / 2, 0, 0]));
  });
  g.userData = { a, b };
  return g;
}
export function tapeMeasure() {
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 24), clay('#F6C34D', { coat: 0.5 }), [0, 0.05, 0]));
  const tape = M(new THREE.BoxGeometry(1, 0.01, 0.07), clay('#FFF2A8'), [0.5, 0.012, 0]);
  tape.geometry.translate(0, 0, 0); g.add(tape);
  g.userData.tape = tape;
  return g;
}
export function wardrobe() {
  const g = new THREE.Group(), wood = fabric('wood'), trim = clay('#FFB27E');
  g.add(M(rbox(2.2, 3, 1, 0.12), wood, [0, 1.5, 0]));
  g.add(M(rbox(2.05, 2.75, 0.9, 0.08), clay('#5A3E8A', { sheen: 0 }), [0, 1.52, 0.08]));
  g.add(M(rbox(2.4, 0.2, 1.15, 0.08), trim, [0, 3.05, 0]));
  g.add(M(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 8), metal('#E0E4EE'), [0, 2.55, 0.15], [1, 1, 1], [0, 0, Math.PI / 2]));
  const doors = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(s * 1.08, 1.5, 0.52); g.add(pivot);
    pivot.add(M(rbox(1.06, 2.78, 0.1, 0.06), wood, [-s * 0.53, 0, 0]));
    pivot.add(M(rbox(0.8, 2.3, 0.04, 0.03), clay('#FFE3C4'), [-s * 0.53, 0, 0.05]));
    pivot.add(M(SPH, clay('#F6C34D', { metal: 0.5, coat: 1 }), [-s * 0.95, 0, 0.1], [0.06, 0.06, 0.06]));
    return pivot;
  });
  [-1, 1].forEach((s) => g.add(M(new THREE.CylinderGeometry(0.08, 0.1, 0.2, 10), trim, [s * 0.9, -0.08, 0.3])));
  g.userData.doors = doors;
  return g;
}
/** A rectangular wash basin with soapy water (userData.water bobs a little while washing). */
export function tub() {
  const g = new THREE.Group(), w = 1.3, d = 0.95, h = 0.55, t = 0.06;
  const wall = clay('#2F7FC1', { coat: 0.6 }), rim = clay('#FFFFFF', { coat: 0.6 });
  g.add(M(rbox(w, t, d, 0.03), wall, [0, t / 2, 0]));
  g.add(M(rbox(w, h, t, 0.03), wall, [0, h / 2, -d / 2 + t / 2]), M(rbox(w, h, t, 0.03), wall, [0, h / 2, d / 2 - t / 2]));
  g.add(M(rbox(t, h, d, 0.03), wall, [-w / 2 + t / 2, h / 2, 0]), M(rbox(t, h, d, 0.03), wall, [w / 2 - t / 2, h / 2, 0]));
  g.add(M(rbox(w + 0.08, 0.06, 0.1, 0.03), rim, [0, h, -d / 2]), M(rbox(w + 0.08, 0.06, 0.1, 0.03), rim, [0, h, d / 2]));
  g.add(M(rbox(0.1, 0.06, d + 0.08, 0.03), rim, [-w / 2, h, 0]), M(rbox(0.1, 0.06, d + 0.08, 0.03), rim, [w / 2, h, 0]));
  const water = M(rbox(w - 0.12, 0.03, d - 0.12, 0.01), clay('#8FD8FF', { opacity: 0.88, coat: 1, rough: 0.08 }), [0, h - 0.12, 0], [1, 1, 1], [0, 0, 0], false);
  g.add(water);
  g.userData = { water, w, d, h, waterY: h - 0.12 };
  return g;
}
export function lamp(color = '#FFE6A0') {
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.01, 0.01, 1.2, 4), clay('#5A3E8A'), [0, 0.6, 0]));
  g.add(M(new THREE.ConeGeometry(0.3, 0.3, 24, 1, true), clay('#FF7FA9', { side: THREE.DoubleSide }), [0, -0.05, 0]));
  g.add(M(SPH, glow(color, 2.4), [0, -0.15, 0], [0.11, 0.11, 0.11], [0, 0, 0], false));
  return g;
}
export function moon() {
  const g = new THREE.Group();
  g.add(M(SPH, glow('#FFF2B8', 1.4), [0, 0, 0], [1, 1, 1], [0, 0, 0], false));
  [[0.3, 0.2, 0.8, 0.16], [-0.35, -0.25, 0.85, 0.12], [0.05, -0.45, 0.85, 0.09]].forEach(([x, y, z, r]) => g.add(M(SPH, glow('#F5DD8A', 1.1), [x, y, z], [r, r, r * 0.4], [0, 0, 0], false)));
  return g;
}
export function stringLights(a, b, o = {}) {
  const { n = 14, sag = 0.5, colors = ['#FFE6A0', '#FF9FCB', '#9FF0D6', '#F6C34D'] } = o;
  const g = new THREE.Group(); const pts = [];
  for (let i = 0; i <= 24; i++) { const u = i / 24; const p = a.clone().lerp(b, u); p.y -= Math.sin(u * Math.PI) * sag; pts.push(p); }
  const curve = new THREE.CatmullRomCurve3(pts);
  g.add(M(new THREE.TubeGeometry(curve, 30, 0.012, 4), clay('#3A2E7A'), [0, 0, 0], [1, 1, 1], [0, 0, 0], false));
  const bulbs = [];
  for (let i = 1; i < n; i++) { const b2 = M(SPH, glow(colors[i % colors.length], 2.2).clone(), [0, 0, 0], [0.06, 0.075, 0.06], [0, 0, 0], false); b2.position.copy(curve.getPointAt(i / n)).add(new THREE.Vector3(0, -0.06, 0)); g.add(b2); bulbs.push(b2); }
  g.userData.bulbs = bulbs;
  return g;
}
export function slab() {
  return M(rbox(1.8, 0.16, 1.2, 0.06), clay('#8C93B8', { rough: 0.9, sheen: 0 }), [0, 0.08, 0]);
}

/* ---------------- a cushion made of 4 fabric squares (for the "a bed comes to life" scene) ----------------
   The four squares fly in flat, meet in a 2 × 2 cover, then the cushion under them fills with cotton. */
export function patchBed(o = {}) {
  const { r = 0.78, fabrics = ['gingham-mint', 'dots-pink', 'stripe-butter', 'denim'] } = o;
  const w = r * 1.7, d = r * 1.28, h = 0.2 + r * 0.06;
  const g = new THREE.Group(); g.name = 'patchBed';
  // the cushion's grid runs row by row (top-left, top-right, bottom-left, bottom-right)
  const cush = cushion({ w, d, h, cols: 2, rows: 2, patches: fabrics, seed: 5 }); g.add(cush);
  const quarters = fabrics.map((id, i) => {
    const sx = i % 2 ? 1 : -1, sz = i > 1 ? 1 : -1;
    const pivot = new THREE.Group(); g.add(pivot);
    const holder = new THREE.Group(); holder.position.set(sx * w / 4, 0, sz * d / 4); pivot.add(holder);
    const mesh = M(rbox(w / 2 - 0.006, h * 0.12, d / 2 - 0.006, 0.01), fabric(id, { repeat: 0.7 }), [0, h * 0.06, 0]);
    holder.add(mesh);
    return { pivot, holder, mesh, sx, sz, a: Math.atan2(-sz, sx) };
  });
  g.userData = { quarters, cushion: cush, top: cush.userData.top, r, w, d, h, setFill: (f) => { cush.userData.setFill(f); g.userData.top = cush.userData.top; } };
  quarters.forEach((q) => { q.pivot.visible = false; });
  return g;
}

/* ---------------- a stack of folded fabric (a cozy seat for Len) ---------------- */
export function fabricStack(ids = ['gingham-lilac', 'gingham-mint', 'dots-pink', 'stripe-butter']) {
  const g = new THREE.Group(); let y = 0;
  ids.forEach((id, i) => {
    const h = 0.13 + (i % 2) * 0.03, w = 0.82 - i * 0.04;
    g.add(M(rbox(w, h, 0.62 - i * 0.03, 0.06), fabric(id, { repeat: 0.8 }), [Math.sin(i * 2.1) * 0.04, y + h / 2, Math.cos(i * 1.7) * 0.03], [1, 1, 1], [0, Math.sin(i * 3) * 0.12, 0]));
    y += h;
  });
  g.userData.top = y;
  return g;
}

/** A flat rectangular frame (outline) lying in the XY plane; rotate it flat like a ring. */
export function rectFrame(w, h, t) {
  const sh = new THREE.Shape(); sh.moveTo(-w / 2, -h / 2); sh.lineTo(w / 2, -h / 2); sh.lineTo(w / 2, h / 2); sh.lineTo(-w / 2, h / 2); sh.closePath();
  const ho = new THREE.Path(); ho.moveTo(-w / 2 + t, -h / 2 + t); ho.lineTo(-w / 2 + t, h / 2 - t); ho.lineTo(w / 2 - t, h / 2 - t); ho.lineTo(w / 2 - t, -h / 2 + t); ho.closePath();
  sh.holes.push(ho);
  return new THREE.ShapeGeometry(sh);
}
