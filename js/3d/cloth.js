// Small Verlet cloth: a grid of particles joined by distance constraints.
// Used for flying T-shirts, clothesline laundry and the 360° fabric viewer.
import * as THREE from 'three';

export class Cloth {
  /**
   * @param {object} o
   *  w,h: size; nx,ny: segments; material; stiffness (0..1); bend (bending constraints on/off)
   *  gravity, damping, iterations, mass (heavier = less wind)
   */
  constructor(o = {}) {
    const { w = 1, h = 1, nx = 12, ny = 12, material, stiffness = 0.9, bend = true, gravity = 3.2, damping = 0.985, iterations = 5, mass = 1, flat = false } = o;
    Object.assign(this, { w, h, nx, ny, stiffness, gravity, damping, iterations, mass });
    this.geo = new THREE.PlaneGeometry(w, h, nx, ny);
    if (flat) this.geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    const pos = this.geo.attributes.position;
    this.n = pos.count;
    this.p = new Float32Array(pos.array);
    this.prev = new Float32Array(pos.array);
    this.rest = new Float32Array(pos.array);
    this.target = null; this.anchorK = 0;
    this.pinned = new Uint8Array(this.n);
    this.pins = new Map(); // index -> THREE.Vector3 (target position)
    this.cons = [];
    const id = (x, y) => y * (nx + 1) + x;
    const add = (a, b, k) => { const dx = this.p[a * 3] - this.p[b * 3], dy = this.p[a * 3 + 1] - this.p[b * 3 + 1], dz = this.p[a * 3 + 2] - this.p[b * 3 + 2]; this.cons.push([a, b, Math.hypot(dx, dy, dz), k]); };
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
      if (x < nx) add(id(x, y), id(x + 1, y), 1);
      if (y < ny) add(id(x, y), id(x, y + 1), 1);
      if (x < nx && y < ny) { add(id(x, y), id(x + 1, y + 1), 0.5); add(id(x + 1, y), id(x, y + 1), 0.5); }
      if (bend && x < nx - 1) add(id(x, y), id(x + 2, y), 0.25 * stiffness);
      if (bend && y < ny - 1) add(id(x, y), id(x, y + 2), 0.25 * stiffness);
    }
    this.id = id; this.wind = new THREE.Vector3(); this.time = Math.random() * 10;
    this.grabbed = -1; this.grabPos = new THREE.Vector3();
  }
  topRow() { const r = []; for (let x = 0; x <= this.nx; x++) r.push(this.id(x, 0)); return r; }
  corners() { return [this.id(0, 0), this.id(this.nx, 0)]; }
  pin(i, v) { this.pinned[i] = 1; this.pins.set(i, v ? v.clone() : new THREE.Vector3(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2])); }
  unpin(i) { this.pinned[i] = 0; this.pins.delete(i); }
  unpinAll() { this.pins.forEach((_, i) => (this.pinned[i] = 0)); this.pins.clear(); }
  /** Move every pin by the same offset (carry the cloth). */
  movePins(fn) { this.pins.forEach((v, i) => fn(v, i)); }
  /** Pull the cloth toward a target shape (array like rest). k=0 free, k=1 locked. */
  setTarget(arr, k) { this.target = arr; this.anchorK = k; }
  restPos(i, out) { return out.set(this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2]); }
  teleport(dx, dy, dz) { for (let i = 0; i < this.n; i++) { this.p[i * 3] += dx; this.p[i * 3 + 1] += dy; this.p[i * 3 + 2] += dz; this.prev[i * 3] += dx; this.prev[i * 3 + 1] += dy; this.prev[i * 3 + 2] += dz; } }
  /** Push particles near a local point (a "poke": soft fabric dents and springs back). */
  poke(local, strength = 0.08, radius = 0.3, dir) {
    for (let i = 0; i < this.n; i++) {
      if (this.pinned[i]) continue;
      const dx = this.p[i * 3] - local.x, dy = this.p[i * 3 + 1] - local.y, dz = this.p[i * 3 + 2] - local.z;
      const d = Math.hypot(dx, dy, dz); if (d > radius) continue;
      const f = (1 - d / radius) ** 2 * strength / this.mass;
      const nx = dir ? dir.x : 0, ny = dir ? dir.y : 0, nz = dir ? dir.z : -1;
      this.prev[i * 3] -= nx * f; this.prev[i * 3 + 1] -= ny * f; this.prev[i * 3 + 2] -= nz * f;
    }
  }
  nearest(local) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < this.n; i++) { const d = (this.p[i * 3] - local.x) ** 2 + (this.p[i * 3 + 1] - local.y) ** 2 + (this.p[i * 3 + 2] - local.z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  grab(i) { this.grabbed = i; this.grabPos.set(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]); }
  drag(v) { this.grabPos.copy(v); }
  release() { this.grabbed = -1; }

  step(dt, o = {}) {
    dt = Math.min(dt, 1 / 30);
    this.time += dt;
    const p = this.p, prev = this.prev, n = this.n, t = this.time;
    const g = (o.gravity ?? this.gravity) * dt * dt;
    const w = o.wind || this.wind, wg = (o.windGain ?? 1) / this.mass;
    const damp = o.damping ?? this.damping;
    for (let i = 0; i < n; i++) {
      if (this.pinned[i]) continue;
      const ix = i * 3;
      const x = p[ix], y = p[ix + 1], z = p[ix + 2];
      const gust = (0.6 + 0.4 * Math.sin(t * 2.3 + x * 3.1 + y * 2.2)) * wg * dt * dt;
      p[ix] += (x - prev[ix]) * damp + w.x * gust;
      p[ix + 1] += (y - prev[ix + 1]) * damp - g + w.y * gust;
      p[ix + 2] += (z - prev[ix + 2]) * damp + w.z * gust * (0.7 + 0.6 * Math.sin(t * 3.7 + i * 0.37));
      prev[ix] = x; prev[ix + 1] = y; prev[ix + 2] = z;
    }
    if (this.target && this.anchorK > 0) {
      const tg = this.target, k = this.anchorK;
      for (let i = 0; i < n * 3; i++) p[i] += (tg[i] - p[i]) * k;
    }
    if (o.floor !== undefined) for (let i = 0; i < n; i++) if (p[i * 3 + 1] < o.floor) { p[i * 3 + 1] = o.floor; prev[i * 3 + 1] = o.floor + (prev[i * 3 + 1] - o.floor) * -0.2; }
    const cons = this.cons, s = this.stiffness;
    for (let it = 0; it < this.iterations; it++) {
      for (let c = 0; c < cons.length; c++) {
        const [a, b, rest, k] = cons[c];
        const ax = a * 3, bx = b * 3;
        const dx = p[bx] - p[ax], dy = p[bx + 1] - p[ax + 1], dz = p[bx + 2] - p[ax + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const diff = ((d - rest) / d) * 0.5 * k * s;
        const pa = this.pinned[a], pb = this.pinned[b];
        if (pa && pb) continue;
        const fa = pa ? 0 : pb ? 2 : 1, fb = pb ? 0 : pa ? 2 : 1;
        p[ax] += dx * diff * fa; p[ax + 1] += dy * diff * fa; p[ax + 2] += dz * diff * fa;
        p[bx] -= dx * diff * fb; p[bx + 1] -= dy * diff * fb; p[bx + 2] -= dz * diff * fb;
      }
      this.pins.forEach((v, i) => { p[i * 3] = v.x; p[i * 3 + 1] = v.y; p[i * 3 + 2] = v.z; });
      if (this.grabbed >= 0) { const i = this.grabbed; p[i * 3] = this.grabPos.x; p[i * 3 + 1] = this.grabPos.y; p[i * 3 + 2] = this.grabPos.z; }
    }
    if (o.collide) o.collide(p, n);
    this.sync();
  }
  sync() {
    const pos = this.geo.attributes.position;
    pos.array.set(this.p); pos.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
  }
}
