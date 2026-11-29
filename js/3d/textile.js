// The textile toolkit: everything in the world is sewn.
//
// - threadMaterial(): a real thread shader. Plied twist (two plies you can see), tiny fibers,
//   and a Kajiya-Kay highlight that runs ALONG the thread, the way embroidery floss shines.
// - stitchArt(): turns any canvas drawing (letters, a flower, a star, the number 9) into raised
//   embroidery. Each region is filled with satin/tatami strands and finished with a satin border.
//   Every strand knows its place in the sewing order, so a needle can "stitch it into existence".
// - hoop(), weave textures, woolCloud(), quiltHill(), threadTube(), needle().
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isLow, clay } from './materials.js';
import { FUR, grow } from './fur.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const rnd = (seed = 1) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

/* ================================================================== */
/* Distance transform (Felzenszwalb & Huttenlocher), used for puff     */
/* ================================================================== */
const INF = 1e20;
function edt1d(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
export function edt2d(g, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; edt1d(f, h, d, v, z); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; edt1d(f, w, d, v, z); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; }
}

/* ================================================================== */
/* Thread shader                                                       */
/* ================================================================== */
const THREAD_VS = `
  #include <common>
  #include <fog_pars_vertex>
  attribute float aOrd; attribute float aLen; attribute vec3 aCol;
  uniform float uReveal, uFeather;
  varying vec3 vN; varying vec3 vT; varying vec3 vV; varying vec3 vCol; varying vec2 vUv; varying float vLen; varying float vK;
  void main(){
    #ifdef TUBE
      float k = 1.0;
    #else
      float k = clamp((uReveal - aOrd) / uFeather, 0.0, 1.0);
    #endif
    vec3 p = position; p.x *= k;
    #ifdef USE_INSTANCING
      mat4 mm = modelMatrix * instanceMatrix;
    #else
      mat4 mm = modelMatrix;
    #endif
    mat3 m3 = mat3(mm);
    vec4 wp = mm * vec4(p, 1.0);
    vN = normalize((viewMatrix * vec4(normalize(transpose(inverse(m3)) * normal), 0.0)).xyz);
    vT = normalize((viewMatrix * vec4(m3 * vec3(1.0, 0.0, 0.0), 0.0)).xyz);
    vec4 mvPosition = viewMatrix * wp;
    vV = -mvPosition.xyz; vUv = uv; vK = k;
    #ifdef TUBE
      vLen = 1.0; vCol = vec3(1.0);
    #else
      vLen = aLen; vCol = aCol;
    #endif
    gl_Position = projectionMatrix * mvPosition;
    if (k <= 0.0) gl_Position = vec4(3.0, 3.0, 3.0, 1.0); // not sewn yet: outside the screen
    #include <fog_vertex>
  }`;
const THREAD_FS = `
  #include <common>
  #include <fog_pars_fragment>
  uniform vec3 uSunDir, uSunCol, uSky, uGround, uColor; uniform float uLight, uPitch, uReveal, uLen, uShine;
  varying vec3 vN; varying vec3 vT; varying vec3 vV; varying vec3 vCol; varying vec2 vUv; varying float vLen; varying float vK;
  float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){
    #ifdef TUBE
      if (vUv.x > uReveal) discard;
      vec3 base = uColor; float L = vUv.x * uLen;
    #else
      vec3 base = vCol; float L = vUv.x * vLen;
    #endif
    float tw = fract(L / uPitch + vUv.y * 2.0);           // two plies wind around the thread
    float ply = sin(tw * 6.2831853);
    float groove = smoothstep(0.0, 0.35, abs(cos(tw * 3.14159265)));
    vec3 N = normalize(vN), T = normalize(vT), V = normalize(vV);
    vec3 Np = normalize(N + T * ply * 0.28);
    float fib = hh(vec2(floor(L * 1400.0), floor(vUv.y * 24.0)));
    float diff = clamp((dot(Np, uSunDir) + 0.45) / 1.45, 0.0, 1.0);
    vec3 amb = mix(uGround, uSky, Np.y * 0.5 + 0.5);
    vec3 H = normalize(uSunDir + V);
    vec3 Tp = normalize(T + N * 0.55 * sign(ply));          // the shine follows the twisted ply
    float th = dot(Tp, H); float spec = pow(sqrt(max(0.0, 1.0 - th * th)), 42.0);
    #ifdef TUBE
      float ends = 1.0;
    #else
      float ends = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);
    #endif
    vec3 col = base * (amb * 0.58 + uSunCol * diff * 0.74) * mix(0.78, 1.0, groove) * (0.92 + fib * 0.14) * mix(0.62, 1.0, ends);
    col += uSunCol * spec * uShine * groove * (0.4 + diff * 0.6);
    col *= uLight;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;
/** Thread material. tube:true for a single long thread (TubeGeometry), revealed along its length. */
export function threadMaterial({ tube = false, color = '#F278A0', pitch = 0.035, shine = 0.3, length = 1 } = {}) {
  // every artwork gets its own material (own uReveal); the light uniforms are shared by reference
  const m = new THREE.ShaderMaterial({
    fog: true, defines: tube ? { TUBE: '' } : {},
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uReveal: { value: 1 }, uFeather: { value: 0.02 }, uColor: { value: new THREE.Color(color) },
      uPitch: { value: pitch }, uLen: { value: length }, uShine: { value: shine }
    }]),
    vertexShader: THREAD_VS, fragmentShader: THREAD_FS
  });
  Object.assign(m.uniforms, { uSunDir: FUR.uSunDir, uSunCol: FUR.uSunCol, uSky: FUR.uSky, uGround: FUR.uGround, uLight: FUR.uLight });
  return m;
}

/** One strand: a plied tube along +x from 0 to 1, radius 0.5, gently arched up (+z) in the middle. */
let STRAND;
function strandGeometry() {
  if (STRAND) return STRAND;
  const nx = isLow() ? 4 : 6, na = isLow() ? 4 : 5, pos = [], nor = [], uv = [], idx = []; // 60 tris a stitch (40 on low)
  for (let i = 0; i <= nx; i++) {
    const u = i / nx, arch = 0.42 * Math.sin(Math.PI * u), pinch = 0.75 + 0.25 * Math.sin(Math.PI * u);
    for (let j = 0; j <= na; j++) {
      const a = (j / na) * TAU, cy = Math.cos(a), cz = Math.sin(a);
      pos.push(u, cy * 0.5 * pinch, cz * 0.5 * pinch + arch); nor.push(0, cy, cz); uv.push(u, j / na);
    }
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < na; j++) {
    const a = i * (na + 1) + j, b = a + na + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  STRAND = new THREE.BufferGeometry();
  STRAND.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  STRAND.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  STRAND.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  STRAND.setIndex(idx);
  return STRAND;
}

/**
 * A batch of straight thread strands as ONE draw call.
 * strands: [{ a: Vector3, b: Vector3, w, h, color: Color, ord }]
 */
export function strandMesh(strands, { pitch = 0.03, shine = 0.3 } = {}) {
  const n = strands.length, geo = strandGeometry();
  const mesh = new THREE.InstancedMesh(geo, threadMaterial({ pitch, shine }), Math.max(1, n));
  const ord = new Float32Array(n), len = new Float32Array(n), col = new Float32Array(n * 3);
  const m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  strands.forEach((s, i) => {
    X.subVectors(s.b, s.a); const L = X.length() || 1e-4; X.divideScalar(L);
    const nz = s.up || up;
    Z.copy(nz).addScaledVector(X, -X.dot(nz)); if (Z.lengthSq() < 1e-6) Z.set(0, 1, 0); Z.normalize();
    Y.crossVectors(Z, X);
    m.set(X.x * L, Y.x * s.w, Z.x * s.h, s.a.x, X.y * L, Y.y * s.w, Z.y * s.h, s.a.y, X.z * L, Y.z * s.w, Z.z * s.h, s.a.z, 0, 0, 0, 1);
    mesh.setMatrixAt(i, m);
    ord[i] = s.ord ?? 0; len[i] = L; col[i * 3] = s.color.r; col[i * 3 + 1] = s.color.g; col[i * 3 + 2] = s.color.b;
  });
  // per-instance data lives on this mesh's own geometry view (the strand shape buffers are shared)
  const g2 = new THREE.BufferGeometry(); g2.index = geo.index;
  for (const k of ['position', 'normal', 'uv']) g2.setAttribute(k, geo.getAttribute(k));
  g2.setAttribute('aOrd', new THREE.InstancedBufferAttribute(ord, 1));
  g2.setAttribute('aLen', new THREE.InstancedBufferAttribute(len, 1));
  g2.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
  mesh.geometry = g2; mesh.count = n;
  mesh.frustumCulled = false; mesh.castShadow = false; // the padded backing casts the shadow; thousands of strands in the shadow pass cost too much
  return mesh;
}

/* ================================================================== */
/* stitchArt: a canvas drawing becomes raised embroidery               */
/* ================================================================== */
/**
 * draw(g, W, H): paint coloured shapes on a transparent canvas. Each colour is one thread region.
 * w = artwork width in world units (height follows the canvas aspect: aspect = W/H).
 * Returns a Group with .userData = { reveal(v), needleAt(v) -> {pos, dir}, width, height, strands }.
 */
export function stitchArt(draw, {
  w = 2, aspect = 2, px = 640, thread = 0.022, maxLen = 0.24, puff = 0.07, puffR = 0.12, base = 0.004,
  border = 0.045, borderColor = null, angle = 0.5, backing = null, margin = 0.05, order = 'x', shine = 0.3, seed = 7
} = {}) {
  if (isLow()) { thread *= 1.35; px = Math.round(px * 0.75); }
  const W = px, H = Math.round(px / aspect);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); draw(g, W, H);
  const img = g.getImageData(0, 0, W, H).data;
  const N = W * H, k = w / W, h = H * k, R = rnd(seed);
  // region id per pixel: quantised colour
  const reg = new Int32Array(N).fill(-1), colors = [], cmap = new Map();
  for (let i = 0; i < N; i++) {
    if (img[i * 4 + 3] < 128) continue;
    const key = ((img[i * 4] >> 3) << 10) | ((img[i * 4 + 1] >> 3) << 5) | (img[i * 4 + 2] >> 3);
    if (!cmap.has(key)) { cmap.set(key, colors.length); colors.push(new THREE.Color(`rgb(${img[i * 4]},${img[i * 4 + 1]},${img[i * 4 + 2]})`)); }
    reg[i] = cmap.get(key);
  }
  // distance to the outside of the whole artwork (for the puffy dome) and of each region (for borders)
  const dIn = new Float64Array(N), dReg = new Float64Array(N);
  for (let i = 0; i < N; i++) { dIn[i] = reg[i] >= 0 ? INF : 0; }
  edt2d(dIn, W, H);
  // region edges: a pixel next to a different region counts as "outside" for its region
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, r = reg[i];
    let edge = r < 0;
    if (!edge) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H || reg[yy * W + xx] !== r) { edge = true; break; } }
    dReg[i] = edge ? 0 : INF;
  }
  edt2d(dReg, W, H);
  const toW = (x, y) => [(x - W / 2) * k, (H / 2 - y) * k];
  const prof = (x, y) => {
    const i = (Math.min(H - 1, Math.max(0, y | 0))) * W + Math.min(W - 1, Math.max(0, x | 0));
    const d = Math.sqrt(dIn[i]) * k, u = clamp(d / puffR);
    return base + puff * Math.sqrt(u * (2 - u));
  };
  const at = (x, y) => { x |= 0; y |= 0; return x < 0 || y < 0 || x >= W || y >= H ? -1 : reg[y * W + x]; };
  const strands = [];
  const ordOf = (x, y) => order === 'x' ? x / W : order === 'radial' ? Math.hypot(x - W / 2, y - H / 2) / Math.hypot(W / 2, H / 2) : (y / H);

  /* 1) satin / tatami fill, one angle per region (like real embroidery, each patch has its own direction) */
  const sp = thread * 0.8 / k; // scanline spacing in px
  for (let r = 0; r < colors.length; r++) {
    const th = angle + (r % 3) * 0.55 - 0.55, cs = Math.cos(th), sn = Math.sin(th);
    const reach = Math.hypot(W, H);
    let line = 0;
    for (let s = -reach / 2; s < reach / 2; s += sp, line++) {
      // scanline: points p(t) = center + n*s + d*t, with d along the stitch direction
      const cx = W / 2 - sn * s, cy = H / 2 + cs * s;
      let run = null;
      for (let t = -reach / 2; t <= reach / 2 + 1; t += 1) {
        const x = cx + cs * t, y = cy + sn * t;
        const ok = at(x, y) === r && dReg[(y | 0) * W + (x | 0)] * 1 > (border / k * 0.55) ** 2;
        if (ok && run === null) run = t;
        if ((!ok || t >= reach / 2) && run !== null) {
          const t0 = run, t1 = t - 1; run = null;
          const Lpx = t1 - t0; if (Lpx < 1.5) continue;
          const maxPx = maxLen / k, nSeg = Math.max(1, Math.ceil(Lpx / maxPx));
          const stagger = ((line % 3) / 3) * (Lpx / nSeg);
          const cuts = [t0];
          for (let q = 1; q < nSeg; q++) cuts.push(Math.min(t1, t0 + q * (Lpx / nSeg) + (nSeg > 1 ? stagger - Lpx / nSeg / 2 : 0)));
          cuts.push(t1);
          for (let q = 0; q < cuts.length - 1; q++) {
            const a0 = cuts[q], a1 = cuts[q + 1]; if (a1 - a0 < 1) continue;
            const xa = cx + cs * a0, ya = cy + sn * a0, xb = cx + cs * a1, yb = cy + sn * a1;
            const [wxa, wya] = toW(xa, ya), [wxb, wyb] = toW(xb, yb);
            const jit = (R() - 0.5) * 0.08;
            strands.push({
              a: new THREE.Vector3(wxa, wya, prof(xa, ya)), b: new THREE.Vector3(wxb, wyb, prof(xb, yb)),
              w: thread * 1.18, h: thread * 0.8, color: colors[r].clone().offsetHSL(0, 0, jit), ord: ordOf((xa + xb) / 2, (ya + yb) / 2) + R() * 0.004
            });
          }
        }
      }
    }
  }

  /* 2) satin border: short strands across every region edge, the raised "rope" edge of an embroidered patch */
  if (border > 0) {
    const cell = thread * 0.75 / k, grid = new Map();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (reg[i] < 0 || dReg[i] > 1.01) continue;
      const key = ((x / cell) | 0) + ',' + ((y / cell) | 0);
      if (!grid.has(key)) grid.set(key, [x, y, reg[i]]);
    }
    const bw = border / k;
    for (const [x, y, r] of grid.values()) {
      // inward normal from the region distance gradient
      const S = (xx, yy) => Math.sqrt(dReg[Math.min(H - 1, Math.max(0, yy)) * W + Math.min(W - 1, Math.max(0, xx))]);
      let gx = S(x + 2, y) - S(x - 2, y), gy = S(x, y + 2) - S(x, y - 2); const l = Math.hypot(gx, gy) || 1; gx /= l; gy /= l;
      const xo = x - gx * 0.6, yo = y - gy * 0.6, xi = x + gx * bw, yi = y + gy * bw;
      const [wxo, wyo] = toW(xo, yo), [wxi, wyi] = toW(xi, yi);
      const col = (borderColor ? new THREE.Color(borderColor) : colors[r].clone().offsetHSL(0, 0.04, -0.12)).offsetHSL(0, 0, (R() - 0.5) * 0.06);
      const zz = prof(xi, yi) + thread * 0.35;
      strands.push({ a: new THREE.Vector3(wxo, wyo, prof(xo, yo) + thread * 0.2), b: new THREE.Vector3(wxi, wyi, zz), w: thread * 1.05, h: thread * 0.95, color: col, ord: ordOf(x, y) + 0.01 });
    }
  }

  const group = new THREE.Group();
  const mesh = strandMesh(strands, { pitch: thread * 3.2, shine }); group.add(mesh);
  // optional felt backing (a thin patch slightly larger than the art), so floating ornaments look real
  if (backing) {
    const mg = Math.round(margin / k), dOut = new Float64Array(N);
    for (let i = 0; i < N; i++) dOut[i] = reg[i] >= 0 ? 0 : INF;
    edt2d(dOut, W, H);
    const step = Math.max(3, Math.round(W / 120)), nx = Math.floor(W / step) + 1, ny = Math.floor(H / step) + 1;
    const pos = [], uv = [], idx = [], map = new Int32Array(nx * ny).fill(-1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = Math.min(W - 1, i * step), y = Math.min(H - 1, j * step);
      if (dOut[y * W + x] > mg * mg) continue;
      map[j * nx + i] = pos.length / 3; const [wx, wy] = toW(x, y); pos.push(wx, wy, -0.002); uv.push(wx * 1.4, wy * 1.4);
    }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = map[j * nx + i], b = map[j * nx + i + 1], cc = map[(j + 1) * nx + i], d = map[(j + 1) * nx + i + 1];
      if (a >= 0 && b >= 0 && cc >= 0) idx.push(a, cc, b);
      if (b >= 0 && d >= 0 && cc >= 0) idx.push(b, cc, d);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    bg.setIndex(idx); bg.computeVertexNormals();
    const plate = new THREE.Mesh(bg, feltMaterial(backing)); plate.castShadow = true; plate.receiveShadow = true;
    const back = plate.clone(); back.position.z = -0.012; plate.add(back);
    group.add(plate);
  }
  // sewing order for the needle
  const seq = strands.map((s) => [s.ord, s.b]).sort((p, q) => p[0] - q[0]);
  const ordMin = seq.length ? seq[0][0] : 0, ordMax = seq.length ? seq[seq.length - 1][0] : 1;
  const span = ordMax - ordMin || 1;
  const reveal = (v) => { mesh.material.uniforms.uReveal.value = ordMin + v * (span + 0.03); };
  const needleAt = (v) => {
    const target = ordMin + v * span; let lo = 0, hi = seq.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (seq[mid][0] <= target) lo = mid; else hi = mid - 1; }
    return seq[lo] ? seq[lo][1] : new THREE.Vector3();
  };
  group.userData = { reveal, needleAt, width: w, height: h, strands: strands.length, mesh };
  return group;
}

/* ================================================================== */
/* Woven fabric texture (plain weave, every thread shaded round)        */
/* ================================================================== */
const weaveCache = new Map();
export function weaveTexture({ warp = '#F8F1E5', weft = '#EFE4D0', gap = '#CDBFA8', n = 512, count = 48, slub = 0.18, seed = 3 } = {}) {
  const key = [warp, weft, n, count, seed].join('|');
  if (weaveCache.has(key)) return weaveCache.get(key);
  const c = document.createElement('canvas'), h = document.createElement('canvas'); c.width = c.height = h.width = h.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }), k = h.getContext('2d', { willReadFrequently: true }), s = n / count, R = rnd(seed);
  g.fillStyle = gap; g.fillRect(0, 0, n, n); k.fillStyle = '#000'; k.fillRect(0, 0, n, n);
  const tone = Array.from({ length: count * 2 }, () => (R() - 0.5) * slub);
  const shade = (base, t) => new THREE.Color(base).offsetHSL(0, 0, t).getStyle();
  for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
    const over = (i + j) % 2 === 0, x = i * s, y = j * s;
    const col = over ? shade(warp, tone[i]) : shade(weft, tone[count + j]);
    const gr = over ? g.createLinearGradient(x, 0, x + s, 0) : g.createLinearGradient(0, y, 0, y + s);
    gr.addColorStop(0, shade(col, -0.16)); gr.addColorStop(0.5, shade(col, 0.06)); gr.addColorStop(1, shade(col, -0.16));
    g.fillStyle = gr;
    const hr = over ? k.createLinearGradient(x, 0, x + s, 0) : k.createLinearGradient(0, y, 0, y + s);
    hr.addColorStop(0, '#333'); hr.addColorStop(0.5, '#fff'); hr.addColorStop(1, '#333'); k.fillStyle = hr;
    const inset = s * 0.08;
    if (over) { g.fillRect(x + inset, y - s * 0.1, s - inset * 2, s * 1.2); k.fillRect(x + inset, y - s * 0.1, s - inset * 2, s * 1.2); }
    else { g.fillRect(x - s * 0.1, y + inset, s * 1.2, s - inset * 2); k.fillRect(x - s * 0.1, y + inset, s * 1.2, s - inset * 2); }
  }
  // fuzz: tiny fibres lying on top
  g.globalAlpha = 0.18; g.strokeStyle = '#ffffff'; g.lineWidth = 0.6;
  for (let i = 0; i < n * 1.2; i++) { const x = R() * n, y = R() * n, a = R() * TAU, l = 2 + R() * 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  g.globalAlpha = 1;
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(h); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.anisotropy = 8;
  const out = { map, bump };
  weaveCache.set(key, out);
  return out;
}
export function wovenMaterial(opts = {}, repeat = 4) {
  const t = weaveTexture(opts);
  const map = t.map.clone(), bump = t.bump.clone(); map.repeat.set(repeat, repeat); bump.repeat.set(repeat, repeat);
  map.needsUpdate = bump.needsUpdate = true;
  return new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 1.6, roughness: 0.92, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide });
}

/* Felt: matted fibres, no weave */
const feltCache = new Map();
export function feltMaterial(color = '#F278A0') {
  if (feltCache.has(color)) return feltCache.get(color);
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }), R = rnd(9);
  g.fillStyle = color; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 2600; i++) {
    const x = R() * n, y = R() * n, a = R() * TAU, l = 2 + R() * 9;
    g.strokeStyle = new THREE.Color(color).offsetHSL(0, 0, (R() - 0.5) * 0.18).getStyle(); g.globalAlpha = 0.5; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 1) * l * 0.5, y + Math.sin(a + 1) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 1;
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const m = new THREE.MeshPhysicalMaterial({ map, bumpMap: map, bumpScale: 0.8, roughness: 1, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide });
  feltCache.set(color, m);
  return m;
}

/* ================================================================== */
/* Embroidery hoop with stretched woven fabric                          */
/* ================================================================== */
export function hoop({ rx = 2.6, ry = 1.5, fabric = { warp: '#FFFDF6', weft: '#F8F1E5', gap: '#E4D6BF' }, repeat = 9 } = {}) {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); shape.absellipse(0, 0, rx, ry, 0, TAU, false, 0);
  const cloth = new THREE.Mesh(new THREE.ShapeGeometry(shape, 96), wovenMaterial(fabric, 1));
  // world-scaled UVs so the weave is the same size everywhere
  const uv = cloth.geometry.attributes.uv, p = cloth.geometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / (2 * rx) * repeat * (rx / ry), p.getY(i) / (2 * ry) * repeat);
  cloth.receiveShadow = true; g.add(cloth);
  const wood = clay('#E7C08C', { rough: 0.55, sheen: 0.1, coat: 0.35 });
  const ringGeo = (r) => { const t = new THREE.TorusGeometry(1, r, 14, 120); return t; };
  [[0.07, 0.035], [0.075, -0.03]].forEach(([r, z]) => {
    const ring = new THREE.Mesh(ringGeo(r / Math.min(rx, ry)), wood); ring.scale.set(rx + r * 0.6, ry + r * 0.6, Math.min(rx, ry)); ring.position.z = z;
    ring.castShadow = true; g.add(ring);
  });
  // brass screw clamp on top
  const brass = clay('#E8B84A', { metal: 0.8, rough: 0.3, coat: 0.6, sheen: 0 });
  const clampG = new THREE.Group(); clampG.position.set(0, ry + 0.06, 0); g.add(clampG);
  [-0.07, 0.07].forEach((x) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.2), wood); b.position.set(x, 0.06, 0); b.castShadow = true; clampG.add(b); });
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 12), brass); screw.rotation.z = Math.PI / 2; screw.position.y = 0.09; clampG.add(screw);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), brass); knob.position.set(0.21, 0.09, 0); clampG.add(knob);
  g.userData.cloth = cloth;
  return g;
}

/* ================================================================== */
/* A single long thread (tube) that can be sewn along its path         */
/* ================================================================== */
export function threadTube(curve, { radius = 0.018, color = '#F278A0', segs = 600, radial = 6, pitch = 0.05 } = {}) {
  const geo = new THREE.TubeGeometry(curve, segs, radius, radial, false);
  const mat = threadMaterial({ tube: true, color, pitch, length: curve.getLength(), shine: 0.35 });
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.frustumCulled = false;
  m.userData.reveal = (v) => { mat.uniforms.uReveal.value = v; };
  return m;
}

/** A sewing needle with an eye; points along +y. */
export function needle(len = 0.42) {
  const g = new THREE.Group();
  const steel = clay('#E6ECF5', { metal: 0.9, rough: 0.18, sheen: 0, env: 1.6, coat: 0.6 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, len * 0.8, 10), steel); body.position.y = len * 0.4; g.add(body);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.009, len * 0.2, 10), steel); tip.rotation.x = Math.PI; tip.position.y = -len * 0.1; g.add(tip);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.004, 6, 14), steel); eye.position.y = len * 0.82; g.add(eye);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/* ================================================================== */
/* Wool clouds (needle-felted look: soft lumps + wispy fibres)          */
/* ================================================================== */
const woolMat = new Map();
export function woolCloud({ w = 3, h = 1.2, seed = 1, color = '#FFFDF6', tint = '#EAF5FC', fibres = true } = {}) {
  const R = rnd(seed), geos = [], n = Math.round(5 + w * 1.6);
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0.5 : i / (n - 1);
    const r = (0.35 + R() * 0.3 + Math.sin(u * Math.PI) * 0.35) * h * 0.75;
    const geo = new THREE.IcosahedronGeometry(1, isLow() ? 2 : 3); geo.deleteAttribute('uv');
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) { // lumpy wool, flatter underside
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), nn = 1 + Math.sin(x * 5.3 + seed) * Math.sin(y * 4.1 + i) * 0.06;
      p.setXYZ(k, x * nn, (y < 0 ? y * 0.55 : y) * nn, z * nn);
    }
    geo.scale(r * (1.1 + R() * 0.3), r, r * (0.9 + R() * 0.3));
    geo.translate((u - 0.5) * w, Math.sin(u * Math.PI) * h * 0.25 + (R() - 0.5) * h * 0.15, (R() - 0.5) * h * 0.4);
    geos.push(geo);
  }
  const merged = mergeGeometries(geos); merged.computeVertexNormals();
  const key = color + tint;
  if (!woolMat.has(key)) woolMat.set(key, new THREE.MeshPhysicalMaterial({ color, roughness: 1, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(tint), envMapIntensity: 0.6 }));
  const m = new THREE.Mesh(merged, woolMat.get(key)); m.castShadow = false; m.receiveShadow = false;
  if (fibres) grow(m, { color: '#F7FAFC', tip: '#FFFFFF', len: 0.045 * Math.min(1.6, h), spacing: 0.012, grav: 0.05, curl: 1 });
  return m;
}

/* ================================================================== */
/* Patchwork quilt hills: pillowed patches joined by running stitches   */
/* ================================================================== */
const PATCH_COLORS = ['#81BE88', '#F6C34D', '#F278A0', '#A89ADA', '#56B7E8', '#BCE4F5', '#E97850', '#F8F1E5', '#9BD7A3', '#FFD3E1'];
function patchCanvas(cols, rows, seed) {
  const S = 128, n = cols * S, m = rows * S, c = document.createElement('canvas'); c.width = n; c.height = m;
  const g = c.getContext('2d', { willReadFrequently: true }), R = rnd(seed);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = i * S, y = j * S, col = PATCH_COLORS[(R() * PATCH_COLORS.length) | 0], kind = (R() * 6) | 0;
    g.fillStyle = col; g.fillRect(x, y, S, S);
    const dk = new THREE.Color(col).offsetHSL(0, 0.05, -0.12).getStyle(), lt = new THREE.Color(col).offsetHSL(0, 0, 0.14).getStyle();
    g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip();
    if (kind === 0) { g.fillStyle = lt; for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) if ((a + b) % 2) g.fillRect(x + a * 16, y + b * 16, 16, 16); } // gingham
    else if (kind === 1) { g.fillStyle = '#FFFDF6'; for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) { g.beginPath(); g.arc(x + 11 + a * 21 + (b % 2) * 10, y + 11 + b * 21, 4, 0, TAU); g.fill(); } } // dots
    else if (kind === 2) { g.fillStyle = lt; for (let a = 0; a < 8; a++) g.fillRect(x + a * 16, y, 7, S); } // stripes
    else if (kind === 3) { // cross-stitch flower
      g.strokeStyle = '#FFFDF6'; g.lineWidth = 2.2;
      const X = (cx, cy) => { g.beginPath(); g.moveTo(cx - 4, cy - 4); g.lineTo(cx + 4, cy + 4); g.moveTo(cx + 4, cy - 4); g.lineTo(cx - 4, cy + 4); g.stroke(); };
      [[0, -2], [-2, 0], [2, 0], [0, 2], [0, 0], [-1, -1], [1, 1], [1, -1], [-1, 1]].forEach(([a, b]) => X(x + 64 + a * 10, y + 64 + b * 10));
    }
    else if (kind === 4) { g.strokeStyle = dk; g.globalAlpha = 0.35; g.lineWidth = 1.2; for (let a = -S; a < S * 2; a += 7) { g.beginPath(); g.moveTo(x + a, y); g.lineTo(x + a + S, y + S); g.stroke(); } g.globalAlpha = 1; } // twill
    g.restore();
    // running-stitch seam around each patch (individual shaded stitches)
    g.lineCap = 'round';
    const stitch = (x0, y0, x1, y1) => {
      const L = Math.hypot(x1 - x0, y1 - y0), nS = Math.floor(L / 12);
      for (let q = 0; q < nS; q++) {
        const u0 = (q + 0.18) / nS, u1 = (q + 0.72) / nS;
        const ax = x0 + (x1 - x0) * u0, ay = y0 + (y1 - y0) * u0, bx = x0 + (x1 - x0) * u1, by = y0 + (y1 - y0) * u1;
        g.strokeStyle = 'rgba(60,40,30,.35)'; g.lineWidth = 3.6; g.beginPath(); g.moveTo(ax + 0.8, ay + 1); g.lineTo(bx + 0.8, by + 1); g.stroke();
        g.strokeStyle = '#FFFDF6'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(ax, ay - 0.6); g.lineTo(bx, by - 0.6); g.stroke();
      }
    };
    stitch(x + 6, y + 6, x + S - 6, y + 6); stitch(x + S - 6, y + 6, x + S - 6, y + S - 6);
    stitch(x + S - 6, y + S - 6, x + 6, y + S - 6); stitch(x + 6, y + S - 6, x + 6, y + 6);
    // seam shadow line
    g.strokeStyle = 'rgba(40,30,20,.28)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, S - 2, S - 2);
  }
  return c;
}
/** A soft quilted hill. Patches are laid out on a flat grid seen from above, each one pillowed. */
export function quiltHill({ r = 4, h = 1.2, patch = 0.9, seed = 2, seg = isLow() ? 64 : 110 } = {}) {
  const geo = new THREE.CircleGeometry(r, seg, 0, TAU); // radial disc → dome
  const plane = new THREE.PlaneGeometry(r * 2, r * 2, seg, seg); plane.rotateX(-Math.PI / 2);
  const p = plane.attributes.position, uv = plane.attributes.uv;
  const cols = Math.ceil((2 * r) / patch);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / r;
    const dome = d < 1 ? h * Math.pow(Math.cos(d * Math.PI / 2), 1.6) : -0.3 * (d - 1);
    const fu = ((x + r) / patch) % 1, fv = ((z + r) / patch) % 1;
    const pillow = Math.sin(Math.PI * fu) * Math.sin(Math.PI * fv) * patch * 0.07 * (d < 1 ? 1 : 0);
    p.setY(i, dome + pillow);
    uv.setXY(i, (x + r) / (cols * patch), 1 - (z + r) / (cols * patch));
  }
  plane.computeVertexNormals(); geo.dispose();
  const tex = new THREE.CanvasTexture(patchCanvas(cols, cols, seed)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const weave = weaveTexture({ n: 256, count: 32 }).bump.clone(); weave.repeat.set(cols * 6, cols * 6); weave.needsUpdate = true;
  const mat = new THREE.MeshPhysicalMaterial({ map: tex, bumpMap: weave, bumpScale: 0.9, roughness: 0.95, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color('#FFF6E8'), envMapIntensity: 0.5 });
  const m = new THREE.Mesh(plane, mat); m.receiveShadow = true;
  // round the edge away: hide the square corners below the floor
  m.userData.height = (x, z) => { const d = Math.hypot(x, z) / r; return d < 1 ? h * Math.pow(Math.cos(d * Math.PI / 2), 1.6) : 0; };
  return m;
}

/* ================================================================== */
/* A round quilted cushion: the walkable "islands" of the world          */
/* ================================================================== */
/**
 * Top at y ≈ 0 (a gentle dome + pillowed patches), a rounded rim that tucks under, a twisted piping
 * cord along the top seam, a ring of hand running stitches and tufting buttons at patch corners.
 */
export function cushionStage({ r = 4.5, seed = 3, patch = 0.9, dome = 0.08, piping = '#56B7E8', stitch = '#FFFDF6' } = {}) {
  const g = new THREE.Group();
  const seg = isLow() ? 72 : 128, half = r * 1.45;
  const plane = new THREE.PlaneGeometry(half * 2, half * 2, seg, seg); plane.rotateX(-Math.PI / 2);
  const p = plane.attributes.position, uv = plane.attributes.uv;
  const cols = Math.ceil((2 * half) / patch), span = cols * patch, RB = Math.min(0.32, r * 0.075);
  const top = (x, z) => {
    const u = Math.hypot(x, z) / r, fu = ((x + span / 2) / patch) % 1, fv = ((z + span / 2) / patch) % 1;
    const pillow = Math.sin(Math.PI * fu) * Math.sin(Math.PI * fv) * patch * 0.06;
    return dome * Math.pow(Math.cos(Math.min(1, u) * Math.PI / 2), 1.4) + pillow * clamp((1 - u) / 0.1);
  };
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i); const d = Math.hypot(x, z) || 1e-6, ox = x, oz = z;
    let y;
    if (d <= r) y = top(x, z);
    else { // the rim rolls over and tucks under like a stuffed cushion
      const k = clamp((d - r) / (half - r)), phi = k * Math.PI * 0.92, rad = r + RB * Math.sin(phi);
      y = RB * (Math.cos(phi) - 1) - k * k * 0.3; x = (x / d) * rad; z = (z / d) * rad;
    }
    p.setXYZ(i, x, y, z);
    uv.setXY(i, (ox + span / 2) / span, 1 - (oz + span / 2) / span);
  }
  plane.computeVertexNormals();
  const tex = new THREE.CanvasTexture(patchCanvas(cols, cols, seed)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const weave = weaveTexture({ n: 256, count: 32 }).bump.clone(); weave.repeat.set(cols * 6, cols * 6); weave.needsUpdate = true;
  const mat = new THREE.MeshPhysicalMaterial({ map: tex, bumpMap: weave, bumpScale: 0.9, roughness: 0.95, sheen: 0.3, sheenRoughness: 0.6, sheenColor: new THREE.Color('#FFF6E8'), envMapIntensity: 0.5 });
  const m = new THREE.Mesh(plane, mat); m.receiveShadow = true; m.castShadow = true; g.add(m);
  // twisted piping cord along the top seam
  const ring = (rad, y, n = 160) => new THREE.CatmullRomCurve3(Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU; return new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad); }), true);
  const cord = threadTube(ring(r + RB * 0.35, -RB * 0.12), { radius: Math.min(0.05, r * 0.011), color: piping, segs: isLow() ? 300 : 600, radial: 8, pitch: 0.09 });
  cord.userData.reveal(1); g.add(cord);
  // a ring of big hand running stitches inside the edge
  const strands = [], R = rnd(seed + 5), sr = r * 0.9, n = Math.floor((TAU * sr) / 0.16), col = new THREE.Color(stitch), upv = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU + R() * 0.004, a1 = a0 + (TAU / n) * 0.62;
    const A = new THREE.Vector3(Math.cos(a0) * sr, 0, Math.sin(a0) * sr), B = new THREE.Vector3(Math.cos(a1) * sr, 0, Math.sin(a1) * sr);
    A.y = top(A.x, A.z) + 0.006; B.y = top(B.x, B.z) + 0.006;
    strands.push({ a: A, b: B, w: 0.026, h: 0.012, color: col, ord: 0, up: upv });
  }
  const st = strandMesh(strands, { pitch: 0.03, shine: 0.3 }); g.add(st);
  // tufting buttons on every other patch corner
  const pts = [];
  for (let j = 0; j <= cols; j++) for (let i = 0; i <= cols; i++) {
    if ((i + j) % 2) continue;
    const x = -span / 2 + i * patch, z = -span / 2 + j * patch;
    if (Math.hypot(x, z) < r * 0.82) pts.push([x, top(x, z), z]);
  }
  if (pts.length) {
    const bt = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.055, 0.025, 14), clay('#FFFDF6', { rough: 0.5, coat: 0.4, sheen: 0 }), pts.length);
    const M4 = new THREE.Matrix4();
    pts.forEach(([x, y, z], i) => { M4.makeTranslation(x, y + 0.008, z); bt.setMatrixAt(i, M4); });
    bt.castShadow = true; g.add(bt);
  }
  g.userData = { r, top };
  return g;
}

/* ================================================================== */
/* Ready-made embroidered ornaments                                     */
/* ================================================================== */
export function drawStar(g, W, H, { color = '#F6C34D', center = '#FFFDF6', points = 5 } = {}) {
  const cx = W / 2, cy = H / 2, R1 = Math.min(W, H) * 0.46, R2 = R1 * 0.5;
  g.fillStyle = color; g.beginPath();
  for (let i = 0; i < points * 2; i++) { const r = i % 2 ? R2 : R1, a = (i / (points * 2)) * TAU - Math.PI / 2; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.closePath(); g.fill();
  if (center) { g.fillStyle = center; g.beginPath(); g.arc(cx, cy, R2 * 0.38, 0, TAU); g.fill(); }
}
export function drawFlower(g, W, H, { petals = 6, color = '#F278A0', center = '#F6C34D', leaf = null } = {}) {
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.47;
  g.fillStyle = color;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * TAU; g.save(); g.translate(cx, cy); g.rotate(a);
    g.beginPath(); g.ellipse(0, -R * 0.55, R * 0.28, R * 0.45, 0, 0, TAU); g.fill(); g.restore();
  }
  g.fillStyle = center; g.beginPath(); g.arc(cx, cy, R * 0.26, 0, TAU); g.fill();
  if (leaf) void leaf;
}
export function drawHeart(g, W, H, { color = '#F278A0' } = {}) {
  const s = Math.min(W, H) / 2.2, cx = W / 2, cy = H / 2 + s * 0.1;
  g.fillStyle = color; g.beginPath(); g.moveTo(cx, cy + s * 0.9);
  g.bezierCurveTo(cx - s * 1.5, cy, cx - s * 0.75, cy - s * 1.15, cx, cy - s * 0.45);
  g.bezierCurveTo(cx + s * 0.75, cy - s * 1.15, cx + s * 1.5, cy, cx, cy + s * 0.9); g.fill();
}
/** Embroidered ornament with a felt backing: kind = 'star' | 'flower' | 'heart'. */
export function ornament(kind, { size = 0.6, color, center, backing = '#FFFDF6', seed = 3, petals } = {}) {
  const draw = kind === 'star' ? (g, W, H) => drawStar(g, W, H, { color: color || '#F6C34D', center }) :
    kind === 'heart' ? (g, W, H) => drawHeart(g, W, H, { color: color || '#F278A0' }) :
      (g, W, H) => drawFlower(g, W, H, { color: color || '#F278A0', center: center || '#F6C34D', petals: petals || 6 });
  return stitchArt(draw, { w: size, aspect: 1, px: 220, thread: size * 0.035, maxLen: size * 0.4, puff: size * 0.07, puffR: size * 0.14, border: size * 0.05, backing, margin: size * 0.045, order: 'radial', seed });
}
