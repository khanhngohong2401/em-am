// Bông the puppy and Len the kitten: one continuous skinned body each (soft primitives on a joint rig,
// meshed with marching cubes, see anatomy.js) wearing a skinned shell-fur coat (fur.js).
// No GLB models are used. Every pose is the sum of spring-smoothed state targets,
// a distance-driven gait cycle, idle noise and one-shot "actions" (jump, sniff, yawn, bat, ...).
//
// State machine: idle -> curious -> walk -> run -> play -> happy -> sleep (+ sit / lie helpers).
import * as THREE from 'three';
import { clay, glossy, textSprite } from './materials.js';
import { grow, growSkinned } from './fur.js';
import { bodyGeometry, skin } from './anatomy.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bell = (u) => Math.sin(clamp(u) * Math.PI);

/** Damped spring. Low damping = wobbly (squash & stretch), critical = smooth. */
export class Spring {
  constructor(v = 0, k = 120, d) { this.v = v; this.t = v; this.vel = 0; this.k = k; this.d = d ?? 2 * Math.sqrt(k); }
  step(dt) {
    const n = dt > 1 / 50 ? 3 : 1, h = dt / n;
    for (let i = 0; i < n; i++) { const a = this.k * (this.t - this.v) - this.d * this.vel; this.vel += a * h; this.v += this.vel * h; }
    return this.v;
  }
  snap(v) { this.v = this.t = v; this.vel = 0; }
}

const SPH = new Map();
const sph = (seg = 20) => { if (!SPH.has(seg)) SPH.set(seg, new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7))); return SPH.get(seg); };
function M(geo, mat, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.scale.set(...s); m.rotation.set(...r);
  m.castShadow = true; return m;
}
const ball = (mat, r, p, s = [1, 1, 1], seg = 20) => M(sph(seg), mat, p, [r * s[0], r * s[1], r * s[2]]);

let corneaMat;
const CORNEA = () => corneaMat || (corneaMat = glossy('#FFFFFF', { opacity: 0.16, rough: 0.02, env: 2.2, depthWrite: false }));
let blobTex;
export function blobShadow(size) {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(30,25,90,.42)'); gr.addColorStop(0.6, 'rgba(30,25,90,.16)'); gr.addColorStop(1, 'rgba(30,25,90,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.renderOrder = 2;
  return m;
}


class Creature {
  constructor(kind, dim, col) {
    this.kind = kind; this.dim = dim; this.col = col;
    this.root = new THREE.Group(); this.root.name = kind;
    const S = (v, k, d) => new Spring(v, k, d);
    this.sp = {
      sit: S(0, 50), lie: S(0, 32), curl: S(0, 24), crouch: S(0, 90), gaitRun: S(0, 16),
      yaw: S(0, 60), pitch: S(0, 60), tilt: S(0, 50), perk: S(0, 140, 9), flapL: S(0, 220, 5), flapR: S(0, 220, 5),
      wag: S(0, 30), wagFreq: S(6, 20), tailLift: S(0.5, 30), eye: S(1, 600), happy: S(0, 50), mouth: S(0, 90),
      squash: S(1, 300, 8), lean: S(0, 30), heading: S(0, 40), eyeX: S(0, 120), eyeY: S(0, 120)
    };
    this.state = 'idle'; this.stateT = 0; this.until = 0; this.rest = 'idle';
    this.speed = 0; this.phase = 0; this.dist = 0; this.groundY = 0; this.air = 0;
    this.target = null; this.driven = false; this.autonomous = true; this.calm = false;
    this.actions = []; this.look = null; this.lookW = 0; this.lookAround = 0;
    this.blinkT = 1 + Math.random() * 3; this.idleT = 0; this.nextIdle = 3 + Math.random() * 3;
    this.time = Math.random() * 10; this._pend = null; this._tmp = new THREE.Vector3();
    this.zzz = [];
  }

  /* ------------------------------ build ------------------------------ */
  /** The rig: joints only (no meshes). The visible body is ONE skinned mesh built in finishBody(). */
  buildBody() {
    const d = this.dim;
    this.shadow = blobShadow(d.bodyR * 4.2); this.root.add(this.shadow);
    this.mover = new THREE.Group(); this.root.add(this.mover);
    this.hips = new THREE.Group(); this.hips.position.y = d.legLen; this.mover.add(this.hips);
    this.torso = new THREE.Group(); this.torso.position.set(0, 0.03, 0); this.hips.add(this.torso); // breathing joint
    this.legs = [];
    [[-d.hipW, d.front, 1], [d.hipW, d.front, 1], [-d.hipW, d.rear, 0], [d.hipW, d.rear, 0]].forEach(([x, z, front], i) => {
      const pivot = new THREE.Group(); pivot.position.set(x, 0, z); this.hips.add(pivot);
      const knee = new THREE.Group(); knee.position.set(0, -d.legLen * 0.5, 0); pivot.add(knee);
      this.legs.push({ pivot, knee, front, side: x < 0 ? -1 : 1, i });
    });
    this.neck = new THREE.Group(); this.neck.position.set(...d.neck); this.hips.add(this.neck);
    this.head = new THREE.Group(); this.head.position.set(...d.headOff); this.neck.add(this.head);
    this.tail = [];
    let parent = this.hips;
    for (let i = 0; i < d.tailN; i++) {
      const g = new THREE.Group(); g.position.set(0, i === 0 ? 0.06 : 0, i === 0 ? d.rear - d.bodyR * 0.75 : -d.tailL); parent.add(g);
      this.tail.push(g); parent = g;
    }
  }

  /** Body parts as soft primitives on the joints → one skinned mesh + skinned fur coat. */
  finishBody(look) {
    const d = this.dim, L = d.legLen, half = L * 0.5;
    const bones = [this.hips, this.torso, this.neck, this.head, ...this.legs.map((l) => l.pivot), ...this.legs.map((l) => l.knee), ...this.tail];
    const B = d.bodyR, bs = d.bodyS;
    const parts = [
      { bone: this.torso, e: [0, 0, 0], r: [B * bs[0], B * bs[1], B * bs[2]] },
      { bone: this.torso, e: [0, 0.02, d.front * 0.85], r: [B * bs[0] * 0.92, B * bs[1] * 0.95, B * 0.7] },   // chest
      { bone: this.torso, e: [0, 0.0, d.rear * 0.85], r: [B * bs[0] * 0.9, B * bs[1] * 0.9, B * 0.65] },      // rump
      { bone: this.neck, a: [0, -d.neck[1] * 0.4, -0.04], b: [0, d.headOff[1] * 0.6, d.headOff[2] * 0.5], r1: d.neckR, r2: d.neckR * 0.85 },
      { bone: this.head, e: [0, 0, 0], r: [d.headR * d.headS[0], d.headR * d.headS[1], d.headR * d.headS[2]] },
      ...look.headParts.map((q) => ({ bone: this.head, ...q })),
      ...this.tail.map((tb, i) => ({ bone: tb, a: [0, 0, 0], b: [0, 0, -d.tailL * (i === this.tail.length - 1 ? 0.7 : 1)], r1: d.tailR * (1 - i / (d.tailN * 1.7)), r2: d.tailR * (1 - (i + 1) / (d.tailN * 1.7)), k: 0.02 }))
    ];
    this.legs.forEach((l) => {
      parts.push({ bone: l.pivot, a: [0, 0.03, 0], b: [0, -half, 0], r1: d.legR * (l.front ? 1.35 : 1.6), r2: d.legR * 1.02, k: 0.05 });
      parts.push({ bone: l.knee, a: [0, 0, 0], b: [0, -half + d.legR * 0.7, 0], r1: d.legR, r2: d.legR * 0.82, k: 0.025 });
      parts.push({ bone: l.knee, e: [0, -half + d.legR * 0.55, d.legR * 0.4], r: [d.legR * 1.12, d.legR * 0.7, d.legR * 1.45], k: 0.03 });
    });
    this.root.updateMatrixWorld(true);
    const headW = this.head.matrixWorld;
    const feats = look.bare.map(([x, y, z, r]) => [new THREE.Vector3(x, y, z).applyMatrix4(headW), r]);
    const toHead = headLocal(this);
    const furFn = (p) => {
      let k = look.furK(p, toHead(p), this);
      for (const [c, r] of feats) { const dd = p.distanceTo(c); if (dd < r) k *= Math.max(0, (dd - r * 0.55) / (r * 0.45)); }
      return k;
    };
    const geo = bodyGeometry(this.kind, this.root, bones, parts, { k: 0.05, furFn });
    this.body = skin(this.root, bones, geo, look.skin);
    const coat = growSkinned(this.body, look.fur);
    if (coat) this.root.add(coat);
  }

  makeEyes(xs, y, z, r, opts) {
    this.eyes = [];
    xs.forEach((x) => {
      const socket = new THREE.Group(); socket.position.set(x, y, z); socket.lookAt(x * 2.4, y + 0.02, z + 1.2); this.head.add(socket);
      const g = new THREE.Group(); socket.add(g);
      if (opts.iris) {
        g.add(ball(glossy(opts.iris, { rough: 0.25 }), r, [0, 0, 0], [1, 1.04, 0.72]));
        g.add(ball(glossy('#120C08'), r * 0.7, [0, 0, r * 0.42], [opts.slit ? 0.28 : 1, 0.95, 0.5])); // pupil (a slit for the cat)
      } else {
        g.add(ball(glossy('#1A100C', { rough: 0.2 }), r, [0, 0, 0], [1, 1.02, 0.78]));
        g.add(ball(glossy('#3A2216', { rough: 0.3 }), r * 0.72, [0, 0, r * 0.35], [1, 1, 0.5]));
      }
      g.add(ball(clay('#FFFFFF', { emissive: '#FFFFFF', ei: 0.4, sheen: 0 }), r * 0.11, [r * 0.28, r * 0.3, r * 0.7]));
      g.add(ball(CORNEA(), r * 1.04, [0, 0, r * 0.06], [1, 1.06, 0.8]));
      // eyelid rim (dark skin around the eye, like a real pet)
      const rim = M(new THREE.TorusGeometry(r * 1.0, r * 0.13, 8, 24), clay(opts.rim || '#2A1A14', { sheen: 0, rough: 0.8 }), [0, 0, r * 0.05]); socket.add(rim);
      this.eyes.push(g);
    });
  }

  makeZzz() { /* realistic sleep: no floating letters, just slow breathing */ }

  /* ------------------------------ API ------------------------------ */
  setState(s, secs = 0) {
    if (this.state === 'sleep' && s !== 'sleep') this.sp.eye.t = 1;
    if (s !== this.state) { this.state = s; this.stateT = 0; }
    this.until = secs ? secs : 0;
    return this;
  }
  emote(s, secs = 2.5) { this.setState(s, secs); }
  goTo(x, z, o = {}) {
    this.target = { x, z, run: !!o.run, onArrive: o.onArrive || null, face: o.face ?? null, speed: o.speed || 1 };
    this.driven = false;
    if (['sleep', 'lie', 'sit'].includes(this.state)) this.setState('idle');
  }
  stop() { this.target = null; }
  /** Scroll scrubbing: put the creature at a point; gait comes from how far it moved. */
  placeAt(x, y, z, heading) { this.driven = true; this.target = null; this._pend = { x, y, z, h: heading }; }
  release() { this.driven = false; }
  lookAt(v, w = 1) { if (v) { this.look = this.look || new THREE.Vector3(); this.look.copy(v); } this.lookW = v ? w : 0; }
  act(name, data = {}) {
    if (this.calm && name !== 'blink') return;
    if (this.actions.some((a) => a.name === name)) return;
    const dur = { groom: 2.8, reach: 0.75, headTilt: 1.4, jump: 0.9, sniff: 1.6, pawTap: 0.9, yawn: 1.8, stretch: 2.4, bat: 0.55, rub: 1.8, tilt: 1.3, spin: 1.1, shake: 1.0, wiggle: 1.2 }[name] || 1;
    this.actions.push({ name, t: 0, dur: data.dur || dur, data });
  }
  jumpTo(x, y, z, onDone) {
    const p = this.root.position;
    this.target = null; this.driven = false;
    this.sp.heading.t = Math.atan2(x - p.x, z - p.z);
    this.act('jump', { from: p.clone(), to: new THREE.Vector3(x, y, z), h: 0.35 + Math.max(0, y - p.y) * 1.1, onDone });
  }
  busy() { return this.actions.some((a) => a.name === 'jump'); }
  setHeading(h) { this.sp.heading.snap(h); this.root.rotation.y = h; }
  setPos(x, y, z) { this.root.position.set(x, y, z); this.groundY = y; this._last = null; }
  /** Tap reaction. */
  poke() {}

  /* ------------------------------ update ------------------------------ */
  update(dt, cam) {
    dt = Math.min(dt, 1 / 20);
    this.time += dt; this.stateT += dt;
    const sp = this.sp, d = this.dim, p = this.root.position;
    if (this.until && this.stateT > this.until) { this.until = 0; this.setState(this.rest); }

    /* ---- locomotion ---- */
    let moved = 0;
    if (this._pend) {
      const q = this._pend; this._pend = null;
      const dx = q.x - p.x, dz = q.z - p.z; moved = Math.hypot(dx, dz);
      if (moved > 2) moved = 0; // teleport (scene cut)
      if (q.h !== undefined && q.h !== null) sp.heading.t = q.h;
      else if (moved > 0.004) sp.heading.t = this.unwrapTo(Math.atan2(dx, dz));
      p.x = q.x; p.z = q.z; this.groundY = q.y;
      const inst = dt > 1e-5 ? moved / dt : 0; // dt can be 0 on a re-render: 0/0 would poison the rig with NaN
      this.speed = lerp(this.speed, inst, clamp(dt * 10));
      if (moved === 0 && Math.hypot(dx, dz) > 2) { this.speed = 0; sp.heading.snap(sp.heading.t); }
    } else if (this.target && !this.busy()) {
      const tg = this.target, dx = tg.x - p.x, dz = tg.z - p.z, dist = Math.hypot(dx, dz);
      const max = (tg.run ? d.runSpeed : d.walkSpeed) * tg.speed;
      const want = this.unwrapTo(Math.atan2(dx, dz));
      if (dist > 0.04) sp.heading.t = want;
      const ang = Math.abs(wrap(want - sp.heading.v));
      const desired = dist < 0.04 ? 0 : Math.min(max, dist * 2.6 + 0.15);
      this.speed = lerp(this.speed, desired * Math.max(0.25, Math.cos(Math.min(ang, 1.4))), clamp(dt * 5));
      moved = Math.min(this.speed * dt, dist);
      const h = sp.heading.v; p.x += Math.sin(h) * moved; p.z += Math.cos(h) * moved;
      if (dist < 0.05) {
        const cb = tg.onArrive; this.target = null; this.speed = 0;
        if (tg.face !== null) sp.heading.t = this.unwrapTo(tg.face);
        if (cb) cb(this);
      }
    } else if (!this.driven) this.speed = lerp(this.speed, 0, clamp(dt * 6));
    else this.speed = lerp(this.speed, 0, clamp(dt * 4));
    const runW = clamp((this.speed - d.walkSpeed * 0.9) / (d.runSpeed - d.walkSpeed * 0.9));
    sp.gaitRun.t = runW;
    const stride = lerp(d.strideW, d.strideR, sp.gaitRun.v);
    this.phase += (moved / stride) * TAU;
    const gaitW = clamp(this.speed / (d.walkSpeed * 0.35));
    if (gaitW > 0.3 && ['sleep', 'lie', 'sit'].includes(this.state)) this.setState('idle');

    /* ---- state targets ---- */
    const st = this.state, t = this.time;
    const T = { sit: 0, lie: 0, curl: 0, crouch: 0, wag: this.kind === 'dog' ? 0.35 : 0.15, wagFreq: this.kind === 'dog' ? 7 : 2.2, tailLift: 0.5, eye: 1, happy: 0, mouth: 0, perk: 0, tilt: 0 };
    if (st === 'curious') { T.perk = 1; T.tilt = 0.28 * Math.sin(this.stateT * 0.9 + 1); T.wag = 0.5; T.tailLift = 0.8; }
    else if (st === 'play') { T.crouch = 1; T.wag = 1; T.wagFreq = 11; T.happy = 0.4; T.mouth = 0.5; T.perk = 0.8; T.tailLift = 1; }
    else if (st === 'happy') { T.happy = 1; T.wag = 1.2; T.wagFreq = 13; T.mouth = 0.65; T.perk = 0.6; T.tailLift = 1; }
    else if (st === 'sit') { T.sit = 1; T.wag = this.kind === 'dog' ? 0.5 : 0.1; T.tailLift = 0.1; }
    else if (st === 'lie') { T.lie = 1; T.tailLift = -0.1; T.wag = 0.2; T.wagFreq = 3; }
    else if (st === 'sleep') { T.lie = 1; T.curl = 1; T.eye = 0; T.wag = 0; T.tailLift = -0.2; T.perk = -0.6; }
    if (gaitW > 0.1) {
      T.tailLift = this.kind === 'cat' ? 1.1 : 0.8; T.wag = this.kind === 'dog' ? 0.7 : 0.15; T.wagFreq = this.kind === 'dog' ? 9 : 2;
      if (runW > 0.5) { T.mouth = Math.max(T.mouth, 0.55); T.perk = -0.3; }
    }
    if (this.mod) Object.assign(T, this.mod);
    for (const k in T) if (sp[k] && !(k === 'eye' && this._blinking)) sp[k].t = T[k];

    /* ---- idle life ---- */
    if (st === 'idle' && !this.target && !this.driven && this.autonomous && !this.calm) {
      this.idleT += dt;
      if (this.idleT > this.nextIdle) {
        this.idleT = 0; this.nextIdle = 2.5 + Math.random() * 4;
        const r = Math.random();
        if (r < 0.35) this.lookAround = (Math.random() - 0.5) * 1.6;
        else if (r < 0.55) (Math.random() < 0.5 ? sp.flapL : sp.flapR).vel += 9;
        else if (r < 0.72) this.act(this.kind === 'dog' ? 'sniff' : 'pawTap');
        else if (r < 0.84) this.act('tilt');
        else if (r < 0.93) this.act(this.kind === 'cat' ? (Math.random() < 0.6 ? 'groom' : 'stretch') : (Math.random() < 0.5 ? 'shake' : 'sniff'));
        else this.act('yawn');
      }
    }
    // blinking
    if (st !== 'sleep') {
      this.blinkT -= dt;
      if (this.blinkT < 0) { this._blinking = 0.14; this.blinkT = 2 + Math.random() * 3.5; if (Math.random() < 0.2) this.blinkT = 0.25; }
      if (this._blinking) { this._blinking -= dt; sp.eye.t = 0.05; if (this._blinking <= 0) { this._blinking = 0; sp.eye.t = 1; } }
    }

    /* ---- look target ---- */
    let ly = this.lookAround * 0.8, lp = 0;
    if (this.look && this.lookW > 0 && st !== 'sleep') {
      this.root.updateMatrixWorld();
      const v = this.root.worldToLocal(this._tmp.copy(this.look));
      const hy = d.legLen + d.neck[1] + d.headOff[1];
      const yaw = Math.atan2(v.x, v.z - d.neck[2]);
      const pit = -Math.atan2(v.y - hy, Math.hypot(v.x, v.z - d.neck[2]));
      ly = lerp(ly, clamp(yaw, -1.1, 1.1), this.lookW); lp = lerp(0, clamp(pit, -0.45, 0.5), this.lookW);
      sp.eyeX.t = clamp(yaw * 0.6, -0.5, 0.5); sp.eyeY.t = clamp(-pit * 0.6, -0.4, 0.4);
    } else { sp.eyeX.t = 0; sp.eyeY.t = 0; }
    if (gaitW > 0.4) { ly *= 0.4; lp *= 0.4; }
    sp.yaw.t = ly; sp.pitch.t = lp;

    /* ---- actions (additive overlay) ---- */
    const A = { pitch: 0, roll: 0, hy: 0, hp: 0, ht: 0, legs: [0, 0, 0, 0], lift: [0, 0, 0, 0], mouth: 0, eyeClose: 0, happy: 0, crouch: 0, tail: 0, wag: 0, air: 0, nose: 0, spin: 0, shake: 0 };
    for (let i = this.actions.length - 1; i >= 0; i--) {
      const a = this.actions[i]; a.t += dt; const u = clamp(a.t / a.dur);
      this.applyAction(a, u, A, dt);
      if (a.t >= a.dur) { this.actions.splice(i, 1); this.endAction(a); }
    }

    /* ---- springs ---- */
    for (const k in sp) sp[k].step(dt);
    if (Math.abs(sp.heading.v) > 50) { const w = wrap(sp.heading.v); sp.heading.t += w - sp.heading.v; sp.heading.v = w; }

    /* ---- compose pose ---- */
    const sit = sp.sit.v, lie = sp.lie.v, curl = sp.curl.v, crouch = sp.crouch.v + A.crouch;
    const run = sp.gaitRun.v, gw = gaitW * (1 - lie);
    const offW = [0, Math.PI, Math.PI, 0], offR = [0, 0.45, Math.PI, Math.PI + 0.45];
    const amp = lerp(0.42, 0.95, run) * gw;
    let bob = 0, pitchG = 0;
    const legRot = [0, 0, 0, 0], lift = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const ph = this.phase + lerp(offW[i], offR[i], run);
      legRot[i] = Math.sin(ph) * amp; lift[i] = Math.max(0, Math.cos(ph)) * gw * lerp(0.18, 0.32, run);
    }
    bob = gw * (lerp(Math.abs(Math.sin(this.phase)) * 0.025, (0.5 + 0.5 * Math.sin(this.phase + 1.2)) * 0.09, run));
    pitchG = gw * run * Math.sin(this.phase + 0.4) * 0.14;
    const breathe = st === 'sleep' ? Math.sin(t * 1.7) * 0.045 : Math.sin(t * 2.6) * 0.015;

    const pitch = -sit * 0.55 + crouch * 0.38 + pitchG + A.pitch + run * gw * 0.04;
    const hipsY = lerp(lerp(d.legLen, d.legLen * 0.62, sit), d.lieY, lie) - crouch * d.legLen * 0.12 + bob;
    this.hips.position.y = hipsY;
    this.hips.rotation.x = pitch;
    this.hips.rotation.z = A.roll + (lie * curl) * 0.25 + A.shake * Math.sin(t * 38) * 0.18 + (this.shiver || 0) * Math.sin(t * 45) * 0.035;
    this.hips.rotation.y = -sp.yaw.v * 0.15 + curl * 0.25;
    const sq = sp.squash.v;
    this.hips.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.torso.scale.set(1 + breathe * 0.6, 1 + breathe, 1);
    this.mover.position.y = A.air;
    this.root.position.y = this.groundY;
    this.root.rotation.y = sp.heading.v + A.spin;
    this.shadow.scale.setScalar(1 - clamp(A.air) * 0.5);
    this.shadow.position.y = 0.012 - 0;

    for (const L of this.legs) {
      const i = L.i;
      let r;
      if (L.front) {
        r = (legRot[i] - pitch) * (1 - lie) + lie * (-1.35 + curl * 0.15 * L.side) - crouch * 0.55;
        r += A.legs[i];
      } else {
        r = legRot[i] * (1 - sit) * (1 - lie) - pitch * (1 - sit) * (1 - lie) + sit * -d.sitThigh + lie * (-1.05 + curl * 0.25) * (1 - sit) + A.legs[i];
      }
      L.pivot.rotation.x = r;
      L.pivot.rotation.z = lie * L.side * 0.12 * (L.front ? 1 : -1) + (L.front ? 0 : curl * 0.3 * L.side);
      // the knee (front: wrist, back: hock) folds the paw up and back while it swings forward
      const lf = clamp(lift[i] + A.lift[i], 0, 0.6);
      L.knee.rotation.x = L.front
        ? lf * 2.3 + lie * (0.05 + curl * 0.5)
        : lf * 1.9 + sit * d.sitKnee + lie * (2.2 - curl * 0.2) * (1 - sit);
    }

    // head
    const hp = sp.pitch.v + A.hp - pitch * 0.75 + lie * 0.25 + curl * 0.28 + Math.sin(t * 1.3) * 0.02 * (1 - gw);
    this.neck.rotation.set(hp * 0.4, sp.yaw.v * 0.35 + curl * 0.55, 0);
    this.head.rotation.set(hp * 0.6, sp.yaw.v * 0.65 + A.hy + curl * 0.4, sp.tilt.v + A.ht + curl * 0.35);
    this.head.position.z = d.headOff[2] + A.nose;
    // eyes
    // eyes: a happy pet squints softly (no cartoon arcs); fur eyelids come down to blink
    const happy = clamp(sp.happy.v + A.happy);
    const open = clamp(sp.eye.v - A.eyeClose) * (1 - happy * 0.42);
    for (let i = 0; i < this.eyes.length; i++) {
      const e = this.eyes[i];
      e.scale.set(1, this.lids ? 1 : Math.max(0.15, open), 1);
      e.position.set(sp.eyeX.v * d.headR * 0.08, sp.eyeY.v * d.headR * 0.06, 0);
      if (this.lids) this.lids[i].rotation.x = lerp(-1.35, Math.PI / 2 + 0.08, 1 - open);
    }
    // jaw: opens for panting / yawning; the tongue only shows when it is open
    const mo = clamp(sp.mouth.v + A.mouth);
    if (this.jaw) this.jaw.rotation.x = mo * this.jawOpen + Math.sin(t * 14) * 0.03 * clamp(mo - 0.4) * (this.kind === 'dog' ? 1 : 0);
    if (this.tongue) { this.tongue.visible = mo > 0.3; this.tongue.position.z = this.tongueZ + clamp(mo - 0.3) * this.tongueOut; }
    // ears
    this.updateEars(sp, A, gw, run, t);
    // tail
    const n = this.tail.length, wa = sp.wag.v + A.wag, wf = sp.wagFreq.v;
    for (let i = 0; i < n; i++) {
      const g = this.tail[i], k = (i + 1) / n;
      const lift = sp.tailLift.v + A.tail;
      g.rotation.x = i === 0 ? d.tailBase + lift * 0.6 - lie * 0.4 : d.tailCurl * (this.kind === 'cat' ? (i > n * 0.6 ? 1.6 : 0.4) : 1) * (0.4 + lift * 0.6) - lie * 0.12;
      g.rotation.y = Math.sin(t * wf - i * 0.7) * wa * 0.45 * k + curl * (i === 0 ? 0.9 : 0.42) * (1 - k * 0.3);
    }
    this.extra?.(dt, t, A, gw);
  }

  unwrapTo(a) { const cur = this.sp.heading.v; return cur + wrap(a - cur); }

  applyAction(a, u, A, dt) {
    const sp = this.sp;
    switch (a.name) {
      case 'jump': {
        const d = a.data, h = d.h ?? 0.45;
        if (u < 0.22) { sp.squash.t = 0.7; A.crouch += 0.2; }
        else if (u < 0.8) {
          if (!a.launched) { a.launched = true; sp.squash.t = 1; sp.squash.vel += 7; }
          const k = (u - 0.22) / 0.58;
          A.air = 4 * h * k * (1 - k);
          A.legs = [-0.6 * bell(k), -0.6 * bell(k), 0.7 * bell(k), 0.7 * bell(k)];
          A.pitch -= 0.25 * Math.cos(k * Math.PI);
          if (d.to) {
            const p = this.root.position; p.x = lerp(d.from.x, d.to.x, k); p.z = lerp(d.from.z, d.to.z, k);
            this.groundY = lerp(d.from.y, d.to.y, k * k * (3 - 2 * k)); A.air = 4 * h * k * (1 - k) * 0.8;
          }
        } else {
          if (!a.landed) { a.landed = true; sp.squash.v = 0.72; sp.squash.t = 1; if (d.to) this.groundY = d.to.y; }
          A.happy += 0.5;
        }
        A.mouth += 0.3; A.tail += 0.5;
        break;
      }
      case 'sniff': A.hp += 0.45 * bell(u * 1.2); A.nose = Math.sin(a.t * 32) * 0.008 * bell(u); A.hy += Math.sin(u * TAU) * 0.3; sp.perk.t = 0.7; break;
      case 'pawTap': { const k = bell(u); A.legs[a.data.side === 1 ? 1 : 0] -= 1.1 * k; A.lift[a.data.side === 1 ? 1 : 0] += 0.4 * k; A.hp += 0.3 * k; A.roll += 0.06 * k; break; }
      case 'yawn': { const k = bell(u); A.mouth += k * 1.0; A.eyeClose += k; A.hp -= 0.35 * k; A.ht += 0.1 * k; sp.flapL.t = sp.flapR.t = -0.3 * k; break; }
      case 'stretch': {
        const k = bell(clamp(u * 1.3)); A.crouch += 1.1 * k; A.legs[0] -= 0.6 * k; A.legs[1] -= 0.6 * k; A.tail += 0.8 * k; A.eyeClose += 0.7 * k;
        if (u > 0.55) { const y = bell((u - 0.55) / 0.45); A.mouth += y; A.hp -= 0.3 * y; }
        break;
      }
      case 'bat': { const k = bell(u); const s = a.data.side === -1 ? 0 : 1; A.legs[s] -= 1.4 * k; A.lift[s] += 0.5 * k; A.roll += 0.12 * k * (s ? -1 : 1); A.hp += 0.2 * k; A.crouch += 0.3 * k; break; }
      case 'rub': { const k = bell(u); A.ht += Math.sin(u * TAU * 2) * 0.35 * k; A.roll += Math.sin(u * TAU * 2) * 0.08 * k; A.happy += k; A.tail += 0.6 * k; break; }
      case 'tilt': { const k = bell(u); A.ht += (a.data.dir || (a.dir = a.dir || (Math.random() < 0.5 ? -1 : 1))) * 0.42 * k; sp.perk.t = 1; break; }
      case 'spin': A.spin = TAU * (u * u * (3 - 2 * u)); A.happy += bell(u); A.mouth += 0.4 * bell(u); break;
      case 'shake': A.shake = bell(u); sp.flapL.vel += Math.sin(a.t * 40) * 3; sp.flapR.vel -= Math.sin(a.t * 40) * 3; break;
      case 'wiggle': A.wag += 1.2 * bell(u); A.happy += bell(u); break;
      case 'groom': { // lift a front paw, lick it, wipe the face
        const k = bell(clamp(u * 1.12)), lick = Math.sin(a.t * 10) * 0.5 + 0.5;
        A.legs[1] -= 1.75 * k; A.lift[1] += 0.5 * k; A.hp += (0.42 + lick * 0.1) * k; A.hy -= 0.3 * k; A.ht += 0.12 * k;
        A.eyeClose += 0.85 * k; A.mouth += lick * 0.22 * k; A.tail += 0.2 * k; break;
      }
      case 'reach': { // stand tall and swat up at something (bubbles!)
        const k = bell(u), s = a.data.side === -1 ? 0 : 1;
        A.pitch -= 0.32 * k; A.legs[s] -= 2.3 * k; A.lift[s] += 0.6 * k; A.legs[1 - s] -= 0.5 * k; A.hp -= 0.55 * k; A.tail += 0.7 * k; A.air += 0.05 * k;
        if (!a.hit && u > 0.45) { a.hit = true; a.data.onHit?.(); } break;
      }
    }
  }
  endAction(a) { if (a.name === 'jump') { this.sp.squash.t = 1; a.data.onDone?.(this); } }
}

/* shared face helpers ------------------------------------------------ */
const headLocal = (cr) => { const inv = cr.head.matrixWorld.clone().invert(); return (p) => p.clone().applyMatrix4(inv); };
function jawAndTongue(cr, o) {
  const h = cr.head;
  cr.jaw = new THREE.Group(); cr.jaw.position.set(0, o.y, o.z); h.add(cr.jaw); cr.jawOpen = o.open;
  // dark mouth inside (fixed to the head, only visible when the jaw drops)
  h.add(ball(clay('#4A1E22', { sheen: 0, rough: 0.9 }), o.r * 0.9, [0, o.y - o.r * 0.15, o.z + o.len * 0.45], [0.8, 0.45, 1.2]));
  const jaw = ball(o.skin, o.r, [0, -o.r * 0.35, o.len * 0.5], [0.85, 0.42, 1.25]); cr.jaw.add(jaw);
  grow(jaw, o.fur);
  cr.tongue = M(new THREE.CapsuleGeometry(o.r * 0.42, o.len * 0.5, 4, 10), clay('#F2788E', { sheen: 0.2, coat: 0.5, rough: 0.35 }), [0, -o.r * 0.12, o.len * 0.35], [1.25, 0.45, 1], [Math.PI / 2, 0, 0]);
  cr.tongueZ = o.len * 0.35; cr.tongueOut = o.len * 0.45; cr.jaw.add(cr.tongue);
}
function lids(cr, color, r) {
  // a fur-coloured cap hinged on the eyeball's centre: tucked up into the brow when open,
  // swung down over the cornea to blink, squint or sleep
  const mat = clay(color, { sheen: 0.8, rough: 0.9 });
  const geo = new THREE.SphereGeometry(r * 1.14, 22, 10, 0, TAU, 0, Math.PI / 2);
  cr.lids = cr.eyes.map((e) => { const lid = new THREE.Mesh(geo, mat); e.parent.add(lid); lid.userData.r = r; return lid; });
}

/* ================================================================== */
/* Bông — a white, curly, Bichon-style puppy (after the dog reference)  */
/* ================================================================== */
export class Dog extends Creature {
  constructor() {
    super('dog', {
      legLen: 0.29, legR: 0.05, hipW: 0.105, front: 0.19, rear: -0.19, bodyR: 0.2, bodyS: [0.95, 0.98, 1.45], lieY: 0.2,
      neck: [0, 0.11, 0.25], headOff: [0, 0.13, 0.05], headR: 0.17, headS: [1.04, 1.0, 1.02], neckR: 0.095,
      walkSpeed: 0.95, runSpeed: 3.0, strideW: 0.55, strideR: 1.25, tailN: 4, tailL: 0.065, tailR: 0.038, tailBase: 1.25, tailCurl: 0.6,
      sitThigh: 1.15, sitKnee: 2.1
    });
    this.buildBody();
    this.buildFace();
    this.finishBody({
      skin: clay('#F1EBE3', { sheen: 1, rough: 0.9 }),
      headParts: [
        { a: [0, -0.055, 0.1], b: [0, -0.07, 0.205], r1: 0.085, r2: 0.066, k: 0.06 },   // muzzle
        { e: [0, 0.07, -0.02], r: [0.15, 0.12, 0.15], k: 0.06 }                          // round top knot
      ],
      bare: [[-0.07, 0.022, 0.16, 0.05], [0.07, 0.022, 0.16, 0.05], [0, -0.055, 0.26, 0.045]],
      furK: (p, hl, cr) => {
        const dh = hl.length();
        if (dh < 0.3) {
          if (hl.z > 0.1 && hl.y < -0.01) return 0.55;            // muzzle: short
          return 1.35;                                           // the famous Bichon "powder puff" head
        }
        if (p.z < cr.dim.rear - 0.12) return 1.5;                // plume tail
        return p.y < 0.13 ? 0.7 : 1;
      },
      fur: { color: '#E6DED4', tip: '#FFFFFF', len: 0.06, spacing: 0.0062, grav: 0.12, curl: 1 }
    });
  }
  buildFace() {
    const h = this.head;
    // black button nose + glossy round dark eyes
    h.add(ball(glossy('#16110F', { rough: 0.3 }), 0.027, [0, -0.052, 0.268], [1.3, 1, 0.9]));
    this.makeEyes([-0.07, 0.07], 0.022, 0.15, 0.027, { rim: '#1B1310' });
    lids(this, '#F2ECE4', 0.027);
    jawAndTongue(this, { y: -0.1, z: 0.1, r: 0.06, len: 0.13, open: 0.5, skin: clay('#EDE4DA', { sheen: 1 }), fur: { color: '#E6DED4', tip: '#FFFFFF', len: 0.02, spacing: 0.005, grav: 0.2, curl: 1 } });
    // long fluffy drop ears hidden in the head fur
    const earMat = clay('#EDE4DA', { sheen: 1 });
    this.ears = [-1, 1].map((s) => {
      const pv = new THREE.Group(); pv.position.set(s * 0.15, 0.06, -0.02); h.add(pv);
      const ear = ball(earMat, 0.07, [s * 0.025, -0.08, 0], [0.5, 1.3, 0.95]); pv.add(ear);
      grow(ear, { color: '#E6DED4', tip: '#FFFFFF', len: 0.05, spacing: 0.006, grav: 0.5, curl: 1 });
      return pv;
    });
    // hand-knitted sky-blue collar with a little brass tag
    const knit = clay('#56B7E8', { sheen: 1, rough: 0.95 });
    const collar = M(new THREE.TorusGeometry(0.12, 0.028, 10, 32), knit, [0, 0.06, 0.24], [1, 1, 1], [Math.PI / 2 - 0.6, 0, 0]);
    grow(collar, { color: '#4AA6D8', tip: '#9FD6F2', len: 0.006, spacing: 0.004, grav: 0 });
    this.hips.add(collar);
    const tag = M(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 18), clay('#F6C34D', { metal: 0.6, rough: 0.3, coat: 1 }), [0, -0.05, 0.345], [1, 1, 1], [Math.PI / 2 - 0.35, 0, 0]);
    this.hips.add(tag); this.tag = tag;
  }
  updateEars(sp, A, gw, run) {
    this.ears.forEach((e, i) => {
      const s = i ? 1 : -1, flap = i ? sp.flapR.v : sp.flapL.v;
      e.rotation.z = s * (0.12 + sp.perk.v * 0.2 + flap * 0.3 + gw * run * (0.3 + Math.sin(this.phase * 2 + i) * 0.3));
      e.rotation.x = -sp.perk.v * 0.12 + gw * run * 0.4;
    });
    this.tag.rotation.z = Math.sin(this.phase) * 0.3 * this.speed * 0.3;
  }
  poke() {
    if (this.state === 'sleep') { this.act('shake'); this.sp.eye.t = 1; this.setState('idle'); return; }
    this.act('wiggle'); this.act('jump'); this.emote('happy', 2.2); this.rest = 'idle';
    setTimeout(() => { if (this.state !== 'sleep' && !this.target && !this.driven) this.emote('sit', 3); }, 1400);
  }
}

/* ================================================================== */
/* Len — a ginger tabby kitten with a white chest (after the cat ref.)  */
/* ================================================================== */
export class Cat extends Creature {
  constructor() {
    super('cat', {
      legLen: 0.23, legR: 0.04, hipW: 0.085, front: 0.17, rear: -0.17, bodyR: 0.16, bodyS: [0.92, 1.0, 1.6], lieY: 0.15,
      neck: [0, 0.09, 0.21], headOff: [0, 0.11, 0.05], headR: 0.14, headS: [1.13, 0.98, 1.0], neckR: 0.07,
      walkSpeed: 0.8, runSpeed: 2.7, strideW: 0.46, strideR: 1.05, tailN: 7, tailL: 0.062, tailR: 0.03, tailBase: 0.5, tailCurl: 0.2,
      sitThigh: 1.2, sitKnee: 2.3
    });
    this.buildBody();
    this.buildFace();
    this.finishBody({
      skin: clay('#E8A05C', { sheen: 1, rough: 0.9 }),
      headParts: [
        { e: [0, -0.045, 0.1], r: [0.06, 0.042, 0.05], k: 0.04 },                         // little muzzle
        { e: [-0.042, -0.04, 0.09], r: [0.05, 0.042, 0.045], k: 0.03 },                   // whisker pads
        { e: [0.042, -0.04, 0.09], r: [0.05, 0.042, 0.045], k: 0.03 },
        { e: [-0.1, -0.02, 0.0], r: [0.06, 0.07, 0.08], k: 0.05 },                        // cheeks
        { e: [0.1, -0.02, 0.0], r: [0.06, 0.07, 0.08], k: 0.05 }
      ],
      bare: [[-0.054, 0.026, 0.13, 0.031], [0.054, 0.026, 0.13, 0.031], [0, -0.022, 0.15, 0.02]],
      furK: (p, hl) => {
        if (hl.length() < 0.24) {
          if (hl.z > 0.07 && hl.y < -0.0) return 0.6;
          if (Math.abs(hl.x) > 0.08 && hl.y < 0.02) return 1.5; // fluffy cheeks
          return 0.9;
        }
        return 1;
      },
      fur: { pattern: 'tabby', color: '#D7843F', tip: '#F4B56C', stripe: '#A9501C', white: '#FFF4E6', whiteY: 0.07, chestZ: 0.2, whiteTop: 0.37, stripeK: 62,
        len: 0.024, spacing: 0.0045, grav: 0.2 }
    });
  }
  buildFace() {
    const h = this.head;
    h.add(ball(glossy('#E08A86', { rough: 0.4 }), 0.016, [0, -0.02, 0.148], [1.35, 0.8, 0.8]));          // pink nose
    this.makeEyes([-0.054, 0.054], 0.026, 0.124, 0.025, { iris: '#D9A030', slit: true, rim: '#3A2216' });  // amber eyes
    lids(this, '#C9772F', 0.025);
    jawAndTongue(this, { y: -0.07, z: 0.06, r: 0.038, len: 0.075, open: 0.6, skin: clay('#FFF4E6', { sheen: 1 }), fur: { color: '#F6EBDD', tip: '#FFFFFF', len: 0.008, spacing: 0.004, grav: 0.1 } });
    // white whiskers
    const wm = clay('#FFFFFF', { sheen: 0, rough: 0.5 }), wg = new THREE.CylinderGeometry(0.0015, 0.0008, 0.15, 4);
    [-1, 1].forEach((s) => [-0.12, 0, 0.12].forEach((a) => h.add(M(wg, wm, [s * 0.1, -0.04 + a * 0.08, 0.11], [1, 1, 1], [0, -s * 0.35, Math.PI / 2 + a * s]))));
    // tall pointed ears with pink insides and fur tufts
    const cone = new THREE.ConeGeometry(1, 1, 20, 1, true);
    this.ears = [-1, 1].map((s) => {
      const pv = new THREE.Group(); pv.position.set(s * 0.085, 0.095, -0.01); pv.rotation.z = -s * 0.28; h.add(pv);
      const ec = M(new THREE.ConeGeometry(1, 1, 20), clay('#D7843F', { sheen: 1 }), [0, 0.05, 0], [0.055, 0.11, 0.03]); pv.add(ec);
      grow(ec, { pattern: 'tabby', color: '#C9752F', tip: '#F2B06A', len: 0.008, spacing: 0.004, grav: 0 });
      pv.add(M(cone, clay('#F1A7A0', { sheen: 0.4 }), [0, 0.045, 0.012], [0.04, 0.085, 0.018]));
      return pv;
    });
    // knitted mint collar + brass bell
    this.hips.add(M(new THREE.TorusGeometry(0.09, 0.018, 10, 30), clay('#81BE88', { sheen: 1, rough: 0.95 }), [0, 0.06, 0.2], [1, 1, 1], [Math.PI / 2 - 0.6, 0, 0]));
    this.bell = ball(clay('#F6C34D', { metal: 0.7, rough: 0.25, coat: 1 }), 0.022, [0, -0.015, 0.28]); this.hips.add(this.bell);
  }
  updateEars(sp, A, gw, run, t) {
    this.ears.forEach((e, i) => {
      const s = i ? 1 : -1, flap = i ? sp.flapR.v : sp.flapL.v;
      e.rotation.z = -s * (0.28 - sp.perk.v * 0.1 + Math.max(0, -sp.perk.v) * 0.5) + flap * 0.35 * s;
      e.rotation.x = -sp.perk.v * 0.2 + run * gw * 0.4 + Math.sin(t * 0.7 + i * 2) * 0.03;
    });
    this.bell.position.x = Math.sin(this.phase) * 0.01 * gw;
  }
  poke() {
    if (this.state === 'sleep') { this.sp.flapL.vel += 10; this.act('tilt'); return; }
    this.act('rub'); this.emote('happy', 2.2);
  }
}
