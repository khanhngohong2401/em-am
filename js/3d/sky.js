// The atmosphere of the stitched world: carded-wool clouds, quilted cushion islands, felt appliqué
// far clouds, felted pom-poms and satin ribbons. All procedural, no downloaded textures.
import * as THREE from 'three';
import { isLow } from './materials.js';
import { cushionStage } from './textile.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const rng = (seed = 1) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

/* shared light direction for everything that is shaded by hand */
export const SUN = { dir: new THREE.Vector3(0.45, 0.8, 0.4).normalize() };

/* ------------------------------------------------------------------ */
/* 3D clouds: displaced puffs, wrap lighting, sky-tinted soft edges     */
/* ------------------------------------------------------------------ */
let puffGeos;
function puffGeometries() {
  if (puffGeos) return puffGeos;
  puffGeos = [1, 2, 3].map((seed) => {
    let g = new THREE.IcosahedronGeometry(1, isLow() ? 3 : 4);
    g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const n = Math.sin(v.x * 4.1 + seed) * Math.sin(v.y * 3.7 + seed * 2) * Math.sin(v.z * 4.3 + seed * 3) * 0.08
        + Math.sin(v.x * 9.3 + seed * 5) * Math.sin(v.y * 8.1) * Math.sin(v.z * 9.7 + seed) * 0.035;
      v.multiplyScalar(1 + n); if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.35; // flatter bottoms
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
  return puffGeos;
}


const NOISE = `
  float hh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hh(i), hh(i+vec3(1,0,0)), f.x), mix(hh(i+vec3(0,1,0)), hh(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hh(i+vec3(0,0,1)), hh(i+vec3(1,0,1)), f.x), mix(hh(i+vec3(0,1,1)), hh(i+vec3(1,1,1)), f.x), f.y), f.z); }
  // carded wool: long curly fibres lying in a few directions
  float fibres(vec3 q){
    float a = sin(dot(q, vec3(5.1, 2.3, 3.7)) * 3.0 + n3(q * 0.9) * 7.0);
    float b = sin(dot(q, vec3(-2.9, 4.6, 1.8)) * 3.4 + n3(q * 1.1 + 7.0) * 7.0);
    float c = sin(dot(q, vec3(1.7, -3.3, 5.2)) * 2.7 + n3(q * 0.7 + 3.0) * 6.0);
    return smoothstep(0.55, 1.0, a) * 0.5 + smoothstep(0.6, 1.0, b) * 0.35 + smoothstep(0.6, 1.0, c) * 0.3;
  }`;
export function cloudMaterial({ lit = '#FFFDF6', shade = '#BCD3E6', rim = '#E8F4FC', glow = 0.6 } = {}) {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uLit: { value: new THREE.Color(lit) }, uShade: { value: new THREE.Color(shade) }, uRim: { value: new THREE.Color(rim) },
      uSun: { value: SUN.dir }, uGlow: { value: glow }
    }]),
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      varying vec3 vN; varying vec3 vW; varying float vH;
      void main(){
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0);
        vN = normalize(mat3(m) * normal); vW = wp.xyz; vH = position.y;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uRim; uniform vec3 uSun; uniform float uGlow;
      varying vec3 vN; varying vec3 vW; varying float vH;
      ${NOISE}
      void main(){
        vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
        float px = length(fwidth(vW));
        float detail = 1.0 - smoothstep(0.02, 0.09, px);           // fibres fade out far away (no shimmer)
        float f = fibres(vW * 5.0) * detail;
        float edge = 1.0 - clamp(dot(N, V), 0.0, 1.0);
        // fuzzy wool silhouette: loose fibres break up the edge
        float wisp = n3(vW * 16.0) * 0.6 + f * 0.6;
        if (edge > 0.62 && wisp * detail + (1.0 - detail) * 0.9 < (edge - 0.62) * 3.2) discard;
        float wrapL = smoothstep(-0.55, 0.9, dot(N, uSun));
        vec3 col = mix(uShade, uLit, wrapL);
        col *= mix(0.88, 1.0, smoothstep(-0.6, 0.6, vH));            // denser, darker bellies
        col *= 0.9 + f * 0.16 + n3(vW * 2.2) * 0.06;                 // fibre highlights, felted lumps
        float fr = pow(edge, 2.2);
        col = mix(col, uRim, fr * 0.45);
        float back = pow(clamp(dot(-V, uSun), 0.0, 1.0), 4.0);
        col += vec3(1.0, 0.97, 0.9) * fr * (0.18 + back) * uGlow;      // light caught in the loose fibres
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
}

/** One cumulus cloud = one instanced draw. opts: w (width), h (height), seed, flat (walkable top). */
export function cloud3d({ w = 3, h = 1.4, seed = 1, flat = false, material, puffs } = {}) {
  const r = rng(seed * 977 + 13), geos = puffGeometries();
  const list = [];
  const n = puffs ?? Math.round(isLow() ? 7 + w * 1.5 : 10 + w * 3);
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;                // -1..1 across the cloud
    const across = u * w * 0.5 + (r() - 0.5) * 0.3 * w / n * 3;
    const center = 1 - Math.abs(u);
    const s = (0.35 + center * 0.55 + r() * 0.25) * h * (flat ? 0.75 : 1);
    const y = flat ? -s * 0.55 : s * 0.25 + center * h * 0.35 * r();
    list.push([across, y, (r() - 0.5) * w * 0.35, s]);
  }
  // a few top puffs make the cauliflower shape
  if (!flat) for (let i = 0; i < Math.max(2, n / 4); i++) { const u = (r() - 0.5) * w * 0.55; list.push([u, h * (0.45 + r() * 0.3), (r() - 0.5) * w * 0.15, h * (0.45 + r() * 0.3)]); }
  const mesh = new THREE.InstancedMesh(geos[seed % 3], material || cloudMaterial(), list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  list.forEach(([x, y, z, s], i) => { e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s * (0.82 + r() * 0.2), s)); mesh.setMatrixAt(i, m4); });
  mesh.computeBoundingSphere();
  mesh.userData.seed = seed;
  return mesh;
}

/** A round, walkable quilted cushion (top near y = 0) resting on a bed of carded wool. */
export function cloudPlatform({ r = 4.5, seed = 3, material, depth = 1.6 } = {}) {
  const g = new THREE.Group();
  g.add(cushionStage({ r, seed }));
  const rand = rng(seed * 31 + 7), geos = puffGeometries(), list = [];
  for (let i = 0; i < (isLow() ? 10 : 16); i++) { const a = rand() * TAU, rr = (0.55 + rand() * 0.5) * r; const s = (0.9 + rand() * 0.7) * r / 4.5; list.push([Math.cos(a) * rr * 0.92, -0.55 - s * 0.55 - rand() * depth * 0.4, Math.sin(a) * rr * 0.85, s]); }
  for (let i = 0; i < (isLow() ? 6 : 10); i++) { const a = rand() * TAU, rr = rand() * r * 0.6; const s = (1.0 + rand() * 0.8) * r / 4.5; list.push([Math.cos(a) * rr, -depth * (0.6 + rand() * 0.5), Math.sin(a) * rr, s]); }
  const mesh = new THREE.InstancedMesh(geos[seed % 3], material || cloudMaterial(), list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  list.forEach(([x, y, z, s], i) => { e.set(rand() * 3, rand() * 3, rand() * 3); q.setFromEuler(e); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s * 0.8, s)); mesh.setMatrixAt(i, m4); });
  mesh.computeBoundingSphere(); g.add(mesh);
  return g;
}
const lerpN = (a, b, t) => a + (b - a) * t;

/* ------------------------------------------------------------------ */
/* far painted clouds (billboards) for deep atmospheric layers         */
/* ------------------------------------------------------------------ */
const farTex = [];
function farCloudTexture(seed) {
  if (farTex[seed]) return farTex[seed];
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }), r = rng(seed * 101 + 5);
  // the outline: a row of round bumps on a flat base, cut from felt
  const path = new Path2D(); const bumps = 4 + (seed % 3);
  path.moveTo(W * 0.1, H * 0.8);
  for (let i = 0; i < bumps; i++) {
    const u0 = 0.1 + (i / bumps) * 0.8, u1 = 0.1 + ((i + 1) / bumps) * 0.8, mid = 1 - Math.abs((u0 + u1) / 2 - 0.5) * 2;
    const top = H * (0.5 - mid * 0.42 - r() * 0.08);
    path.bezierCurveTo(W * (u0 + 0.01), top, W * (u1 - 0.01), top, W * u1, H * (0.72 - mid * 0.1));
  }
  path.lineTo(W * 0.9, H * 0.8); path.closePath();
  g.save(); g.translate(5, 7); g.fillStyle = 'rgba(64,123,189,.22)'; g.fill(path); g.restore();     // soft shadow under the felt
  g.fillStyle = '#FFFDF6'; g.fill(path);
  g.save(); g.clip(path);
  for (let i = 0; i < 2200; i++) { const x = r() * W, y = r() * H, a = r() * TAU, l = 3 + r() * 10; g.strokeStyle = r() < 0.5 ? 'rgba(188,228,245,.45)' : 'rgba(255,255,255,.7)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 1) * l * 0.5, y + Math.sin(a + 1) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  const sh = g.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.55, 'rgba(160,205,240,0)'); sh.addColorStop(1, 'rgba(120,175,225,.4)');
  g.fillStyle = sh; g.fillRect(0, 0, W, H); g.restore();
  // running stitch just inside the edge, in sky-blue floss (shadow, thread, highlight)
  g.save(); g.setLineDash([10, 8]); g.lineCap = 'round';
  g.translate(W / 2, H * 0.62); g.scale(0.9, 0.86); g.translate(-W / 2, -H * 0.62);
  g.strokeStyle = 'rgba(40,80,130,.35)'; g.lineWidth = 4.4; g.translate(1, 1.5); g.stroke(path); g.translate(-1, -1.5);
  g.strokeStyle = '#56B7E8'; g.lineWidth = 3.2; g.stroke(path);
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1; g.translate(0, -0.8); g.stroke(path);
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; farTex[seed] = t; return t;
}
export function farCloud(seed = 1, scale = 30, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: farCloudTexture(seed % 4), transparent: true, depthWrite: false, fog: true, opacity }));
  s.scale.set(scale, scale / 2, 1); s.renderOrder = -1;
  return s;
}

/* ------------------------------------------------------------------ */
/* felted wool pom-poms that drift up through the air (the cat bats them) */
/* ------------------------------------------------------------------ */
const POM = ['#F278A0', '#F6C34D', '#81BE88', '#A89ADA', '#56B7E8', '#E97850', '#FFFDF6', '#BCE4F5'];
export class Bubbles {
  constructor({ count = 20, box = [[-6, 6], [0, 6], [-4, 3]], size = [0.12, 0.38], seed = 2 } = {}) {
    this.box = box; this.sizeR = [size[0] * 0.55, size[1] * 0.55]; this.r = rng(seed);
    const geo = new THREE.IcosahedronGeometry(1, isLow() ? 3 : 4);
    this.attr = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    geo.setAttribute('aB', this.attr);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSun: { value: SUN.dir }, uPal: { value: POM.map((h) => new THREE.Color(h)) } },
      vertexShader: `
        attribute vec2 aB; varying vec3 vN; varying vec3 vW; varying vec3 vP; varying vec2 vB;
        void main(){
          mat4 m = modelMatrix * instanceMatrix;
          vec4 wp = m * vec4(position, 1.0);
          vN = normalize(mat3(m) * normal); vW = wp.xyz; vP = position; vB = aB;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uSun; uniform vec3 uPal[8]; varying vec3 vN; varying vec3 vW; varying vec3 vP; varying vec2 vB;
        ${NOISE}
        void main(){
          vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
          float f = fibres(vP * 9.0 + vB.x * 20.0);
          float edge = 1.0 - clamp(dot(N, V), 0.0, 1.0);
          if (edge > 0.5 && n3(vP * 26.0) * 0.7 + f * 0.5 < (edge - 0.5) * 3.0 + vB.y * 1.5) discard;
          if (vB.y > 0.0 && n3(vP * 14.0) < vB.y) discard;            // a tug: the pom-pom comes apart
          int k = int(floor(vB.x * 7.99)); vec3 base = uPal[0];
          for (int i = 0; i < 8; i++) if (i == k) base = uPal[i];
          float l = smoothstep(-0.6, 1.0, dot(N, uSun));
          vec3 col = base * (0.55 + 0.5 * l) * (0.9 + f * 0.2) + pow(edge, 2.5) * 0.18;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, count);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.items = Array.from({ length: count }, (_, i) => this.spawn({ i }, true));
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.sv = new THREE.Vector3(); this.ax = new THREE.Vector3(0.3, 1, 0.2).normalize();
  }
  spawn(b, anywhere) {
    const r = this.r, [X, Y, Z] = this.box;
    b.pos = new THREE.Vector3(X[0] + r() * (X[1] - X[0]), anywhere ? Y[0] + r() * (Y[1] - Y[0]) : Y[0] - 0.3, Z[0] + r() * (Z[1] - Z[0]));
    b.size = lerpN(this.sizeR[0], this.sizeR[1], r()); b.phase = r(); b.pop = 0; b.popping = false; b.vy = 0.15 + r() * 0.25; b.born = 0;
    return b;
  }
  /** returns index of the bubble under a ray, or -1 */
  hit(ray, toLocal) {
    let best = -1, bd = Infinity; const c = new THREE.Vector3();
    this.items.forEach((b, i) => { if (b.popping) return; c.copy(b.pos); toLocal && toLocal(c); const d = ray.distanceSqToPoint(c); if (d < b.size * b.size * 1.6) { const dist = ray.origin.distanceTo(c); if (dist < bd) { bd = dist; best = i; } } });
    return best;
  }
  pop(i) { const b = this.items[i]; if (b && !b.popping) { b.popping = true; b.pop = 0; return b; } return null; }
  update(dt, t, calm) {
    this.mat.uniforms.uTime.value = t;
    const [X, Y] = this.box;
    this.items.forEach((b, i) => {
      if (b.popping) { b.pop += dt / 0.16; if (b.pop >= 1) this.spawn(b); }
      else if (!calm) {
        b.pos.y += b.vy * dt; b.pos.x += Math.sin(t * 0.7 + b.phase * 20) * dt * 0.12;
        b.born = Math.min(1, b.born + dt * 1.5);
        if (b.pos.y > Y[1]) this.spawn(b);
      } else b.born = 1;
      const wob = 1 + Math.sin(t * 2 + b.phase * 30) * 0.02;
      const s = b.size * (b.popping ? 1 + b.pop * 0.25 : b.born);
      this.q.setFromAxisAngle(this.ax, t * 0.4 + b.phase * 9);
      this.sv.set(s * wob, s / wob, s);
      this.m4.compose(b.pos, this.q, this.sv); this.mesh.setMatrixAt(i, this.m4);
      this.attr.setXY(i, b.phase, b.popping ? b.pop : 0);
    });
    this.mesh.instanceMatrix.needsUpdate = true; this.attr.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/* a satin ribbon that flows through the air (bent in the shader), with a stitched selvage */
/* ------------------------------------------------------------------ */
export function ribbon({ len = 12, width = 0.5, amp = 1.2, seed = 0, opacity = 0.8, palette = 0 } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1, isLow() ? 90 : 180, 1);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uLen: { value: len }, uW: { value: width }, uAmp: { value: amp }, uSeed: { value: seed }, uOp: { value: opacity }, uPal: { value: palette }, uShow: { value: 1 } },
    vertexShader: `
      uniform float uTime, uLen, uW, uAmp, uSeed, uShow;
      varying float vU; varying float vV; varying vec3 vN; varying vec3 vWP;
      vec3 path(float u){
        float t = uTime;
        return vec3((u - 0.5) * uLen,
          sin(u * 4.6 + t * 0.55 + uSeed) * uAmp + sin(u * 9.0 - t * 0.8 + uSeed * 2.0) * uAmp * 0.2,
          cos(u * 3.2 + t * 0.4 + uSeed * 1.7) * uAmp * 1.3);
      }
      void main(){
        float u = position.x + 0.5; vU = u; vV = position.y;
        vec3 c = path(u), c2 = path(u + 0.004);
        vec3 T = normalize(c2 - c);
        vec3 s0 = normalize(cross(T, vec3(0.0, 0.0, 1.0)) + vec3(0.0, 0.0001, 0.0));
        vec3 b0 = cross(T, s0);
        float tw = u * 5.0 + uTime * 0.5 + uSeed;
        vec3 side = s0 * cos(tw) + b0 * sin(tw);
        float taper = pow(sin(clamp(u, 0.0, 1.0) * 3.14159), 0.6) * smoothstep(0.0, 1.0, uShow * 1.4 - u * 0.4);
        vec3 p = c + side * position.y * uW * taper;
        vN = normalize(mat3(modelMatrix) * cross(T, side));
        vec4 wp = modelMatrix * vec4(p, 1.0); vWP = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime, uOp, uPal, uLen; varying float vU; varying float vV; varying vec3 vN; varying vec3 vWP;
      void main(){
        vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vWP);
        float c = abs(dot(N, V));
        vec3 base = uPal < 0.3 ? vec3(0.337, 0.718, 0.910) : vec3(0.949, 0.471, 0.627);
        float rib = 0.97 + 0.03 * sin(vV * 140.0);                    // fine warp ribs of satin
        float sheen = pow(c, 6.0) * 0.3 + pow(c, 40.0) * 0.45;       // satin: one long soft highlight
        vec3 col = base * (0.55 + 0.45 * c) * rib + vec3(sheen);
        float sel = smoothstep(0.34, 0.37, abs(vV)) * (1.0 - smoothstep(0.42, 0.45, abs(vV)));
        float st = step(0.45, fract(vU * uLen * 5.0));                // running stitch along both edges
        col = mix(col, vec3(1.0, 0.99, 0.96) * (0.8 + 0.2 * c), sel * st);
        if (abs(vV) > 0.49 || uOp < 0.05) discard;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`
  });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 4;
  return m;
}

/* ------------------------------------------------------------------ */
/* glossy candy star with a face (the friendly sky guardian)            */
/* ------------------------------------------------------------------ */
export function faceStar(starGeo, mats) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(starGeo, mats.body); body.castShadow = true; g.add(body);
  const eyeG = new THREE.SphereGeometry(1, 20, 14);
  [-1, 1].forEach((s) => {
    const e = new THREE.Mesh(eyeG, mats.eye); e.position.set(s * 0.17, 0.08, 0.31); e.scale.set(0.075, 0.1, 0.05); g.add(e);
    const hl = new THREE.Mesh(eyeG, mats.white); hl.position.set(s * 0.17 + 0.025, 0.12, 0.36); hl.scale.setScalar(0.022); g.add(hl);
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 10, 24, Math.PI), mats.mouth);
  smile.position.set(0, -0.06, 0.32); smile.rotation.z = Math.PI; g.add(smile);
  g.userData.body = body;
  return g;
}
