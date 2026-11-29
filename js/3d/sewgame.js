// "Sew a little bed!": a pretend 3D sewing table. Pick fabric -> patch the bed -> hold to sew -> add cotton -> gift it.
// It's a playful demo of how the team made the beds. It never takes money and is not a real donation.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { $, $$, clamp, lerp, emit, reduced } from '../core.js';
import { clay, fabric, fabricPreview, fabricLabel, glossy, metal } from './materials.js';
import { Dog, Cat, Spring } from './creatures.js';
import * as P from './props.js';
import { stitchArt } from './textile.js';

const FABRICS = ['cotton', 'denim', 'gingham-mint', 'dots-pink', 'stripe-butter', 'flannel'];
const NAMES = { cotton: 'Cotton', denim: 'Denim', 'gingham-mint': 'Mint check', 'dots-pink': 'Pink dots', 'stripe-butter': 'Stripes', flannel: 'Flannel' };
const SLOT_NAMES = ['back left', 'back right', 'front left', 'front right'];
const TAU = Math.PI * 2;
// the pretend bed: one rectangular cushion, cut into four squares you can each dress in a fabric
const BW = 2.0, BD = 1.5, BH = 0.36;
function quarterGeos() {
  const full = P.pillowGeometry(BW, BH, BD, []).toNonIndexed();
  const pos = full.attributes.position, nor = full.attributes.normal, uv = full.attributes.uv;
  const out = [0, 1, 2, 3].map(() => ({ p: [], n: [], u: [] }));
  for (let t = 0; t < pos.count; t += 3) {
    let cx = 0, cz = 0; for (let k = 0; k < 3; k++) { cx += pos.getX(t + k); cz += pos.getZ(t + k); }
    const o = out[(cz > 0 ? 2 : 0) + (cx > 0 ? 1 : 0)]; // back-left, back-right, front-left, front-right
    for (let k = 0; k < 3; k++) { o.p.push(pos.getX(t + k), pos.getY(t + k), pos.getZ(t + k)); o.n.push(nor.getX(t + k), nor.getY(t + k), nor.getZ(t + k)); o.u.push(uv.getX(t + k), uv.getY(t + k)); }
  }
  full.dispose();
  return out.map((o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2)); return g; });
}
// a point (and direction) on the bed's outer seam, u = 0..1 around it
function seamAt(u) {
  const w = BW * 1.02, d = BD * 1.02, L = 2 * (w + d); let s = ((u % 1) + 1) % 1 * L;
  if (s < w) return [-w / 2 + s, -d / 2, 0]; s -= w;
  if (s < d) return [w / 2, -d / 2 + s, Math.PI / 2]; s -= d;
  if (s < w) return [w / 2 - s, d / 2, Math.PI]; s -= w;
  return [-w / 2, d / 2 - s, -Math.PI / 2];
}

export class SewGame {
  constructor(canvas) {
    this.canvas = canvas; this.stage = canvas.parentElement; this.root = $('#game');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
    this.scene.add(new THREE.HemisphereLight('#FFFFFF', '#FFC7E0', 0.9));
    const key = new THREE.DirectionalLight('#FFF4E6', 2.1); key.position.set(2.5, 5, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    const ks = key.shadow.camera; ks.left = ks.bottom = -3; ks.right = ks.top = 3; key.shadow.bias = -0.001; this.scene.add(key);

    this.table = new THREE.Group(); this.scene.add(this.table);
    // a rectangular sewing table with a pink bound edge (no round shapes: our beds and tables are rectangles)
    this.table.add(P.M(P.rbox(4.8, 0.18, 3.6, 0.08), fabric('wood'), [0, -0.09, 0]));
    [[0, -1.8, 4.9, 0.1], [0, 1.8, 4.9, 0.1]].forEach(([x, z, w, d]) => this.table.add(P.M(P.rbox(w, 0.1, d, 0.04), clay('#F278A0'), [x, -0.02, z])));
    [[-2.4, 0], [2.4, 0]].forEach(([x, z]) => this.table.add(P.M(P.rbox(0.1, 0.1, 3.7, 0.04), clay('#F278A0'), [x, -0.02, z])));
    this.table.add(P.M(P.rbox(1.3, 0.02, 0.9, 0.01), fabric('grid'), [1.3, 0.01, -1.1], [1, 1, 1], [0, 0.5, 0]));
    const sp1 = P.spool({ h: 0.4, r: 0.13, color: '#F278A0' }); sp1.position.set(-1.6, 0, -0.9); this.table.add(sp1);
    const sp2 = P.spool({ h: 0.32, r: 0.11, color: '#81BE88', yarn: 'yarn-mint' }); sp2.position.set(-1.8, 0, -0.4); this.table.add(sp2);
    const sc = P.scissors(); sc.position.set(1.5, 0.03, 0.9); sc.rotation.y = 2.2; sc.scale.setScalar(0.8); this.table.add(sc);

    // the bed: a small rectangular cushion made of four fabric squares (like our real beds)
    this.bed = new THREE.Group(); this.table.add(this.bed);
    this.ghost = clay('#FFFFFF', { opacity: 0.55, sheen: 0, depthWrite: true });
    this.patches = quarterGeos().map((geo, i) => {
      const g = new THREE.Group(); this.bed.add(g);
      const m = P.M(geo, this.ghost, [0, BH / 2, 0]);
      m.userData.slot = i; g.add(m);
      return { g, m, fabric: null, pop: new Spring(1, 260, 7) };
    });
    this.fluff = new Spring(0, 120, 9);
    // stitches along the outer seam
    this.stitchN = 60;
    this.stitches = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.012, 0.05, 2, 4), clay('#F278A0'), this.stitchN);
    this.stitches.count = 0; this.seam = new THREE.Group(); this.bed.add(this.seam); this.seam.add(this.stitches);
    this.needle = new THREE.Group(); this.bed.add(this.needle);
    this.needle.add(P.M(new THREE.CylinderGeometry(0.018, 0.004, 0.5, 8), metal('#EEF2F8'), [0, 0.25, 0]));
    const thread = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 16), clay('#F278A0')); thread.position.y = 0.46; this.needle.add(thread);
    this.needle.visible = false;
    // cotton puffs to tap
    this.puffs = [0, 1, 2].map((i) => { const c = P.cloud(0.22, 60 + i); c.position.set(Math.cos(i * 2.1) * 1.6, 0.9 + i * 0.12, Math.sin(i * 2.1) * 1.2); c.userData.puff = i; c.visible = false; this.table.add(c); return { c, gone: false, fly: 0, from: c.position.clone() }; });
    // a friend who comes to try the bed
    this.friend = null;

    this.yaw = 0; this.yawV = 0; this.time = 0; this.visible = false;
    this.step = 1; this.sel = 'cotton'; this.sew = 0; this.sewing = false; this.puffLeft = 3;
    this.buildPalette(); this.bindUI(); this.bindCanvas();
    this.goStep(1);
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.stage);
    new IntersectionObserver((es) => { this.visible = es[0].isIntersecting; }, { rootMargin: '120px' }).observe(this.stage);
    this.clock = new THREE.Clock();
    const loop = () => { requestAnimationFrame(loop); if (this.visible && !document.hidden) this.frame(); else this.clock.getDelta(); };
    loop();
  }

  /* ---------------- UI wiring ---------------- */
  buildPalette() {
    const pal = $('#gPalette'); pal.innerHTML = '';
    this.fabBtns = FABRICS.map((id, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'g-fab'; b.setAttribute('role', 'radio'); b.dataset.fabric = id;
      b.setAttribute('aria-checked', i === 0 ? 'true' : 'false'); b.tabIndex = i === 0 ? 0 : -1;
      b.style.setProperty('--pat', `url(${fabricPreview(id, 140)})`);
      b.innerHTML = `<span>${NAMES[id]}</span>`;
      b.setAttribute('aria-label', NAMES[id] + ' fabric');
      pal.appendChild(b);
      b.addEventListener('click', () => this.pick(id));
      b.addEventListener('keydown', (e) => {
        const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (k) { e.preventDefault(); const n = FABRICS[(i + k + FABRICS.length) % FABRICS.length]; this.pick(n); this.fabBtns.find((x) => x.dataset.fabric === n).focus(); }
      });
      // drag a fabric onto the 3D bed
      b.addEventListener('pointerdown', (e) => {
        const sx = e.clientX, sy = e.clientY; let ghost = null;
        const move = (ev) => {
          if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) { ghost = document.createElement('div'); ghost.className = 'g-ghost'; ghost.style.backgroundImage = `url(${fabricPreview(id, 100)})`; document.body.appendChild(ghost); this.pick(id); }
          if (ghost) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; const h = this.hitPatch(ev); this.hover = h ? h.object.userData.slot : -1; }
        };
        const up = (ev) => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
          if (ghost) { ghost.remove(); const h = this.hitPatch(ev); if (h) this.apply(h.object.userData.slot, id); this.hover = -1; }
        };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      });
      return b;
    });
  }
  pick(id) {
    this.sel = id;
    this.fabBtns.forEach((b) => { const on = b.dataset.fabric === id; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
    this.say(NAMES[id] + ' picked! Now tap a patch.');
  }
  bindUI() {
    $$('#gSlots button').forEach((b) => b.addEventListener('click', () => this.apply(+b.dataset.slot, this.sel)));
    $('#gRandom').addEventListener('click', () => { this.patches.forEach((p, i) => setTimeout(() => this.apply(i, FABRICS[(Math.random() * FABRICS.length) | 0], true), i * 180)); });
    const sewBtn = $('#gSew');
    const start = (e) => { if (e) e.preventDefault(); this.sewing = true; sewBtn.classList.add('is-pressing'); };
    const stop = () => { this.sewing = false; sewBtn.classList.remove('is-pressing'); };
    sewBtn.addEventListener('pointerdown', start); window.addEventListener('pointerup', stop); sewBtn.addEventListener('pointerleave', stop);
    sewBtn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') start(e); });
    sewBtn.addEventListener('keyup', stop);
    sewBtn.addEventListener('click', () => { if (this.sew < 1 && !this.sewing) { this.sew = Math.min(1, this.sew + 0.12); } }); // tap fallback
    $('#gPuff').addEventListener('click', () => { const p = this.puffs.find((x) => !x.gone); if (p) this.takePuff(p); });
    $$('[data-gift]').forEach((b) => b.addEventListener('click', () => this.gift(b.dataset.gift)));
    $('#gAgain').addEventListener('click', () => this.reset());
  }
  bindCanvas() {
    const cv = this.canvas; let drag = false, lx = 0, moved = 0;
    cv.addEventListener('pointerdown', (e) => {
      drag = true; lx = e.clientX; moved = 0;
      if (this.step === 3) { const h = this.hitPuff(e); if (h) { this.takePuff(h); drag = false; return; } }
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (drag) { const dx = e.clientX - lx; lx = e.clientX; moved += Math.abs(dx); this.yaw += dx * 0.01; this.yawV = dx * 0.5; return; }
      const h = this.step === 1 ? this.hitPatch(e) : null; this.hover = h ? h.object.userData.slot : -1;
      cv.style.cursor = h || (this.step === 3 && this.hitPuff(e)) ? 'pointer' : 'grab';
    });
    cv.addEventListener('pointerup', (e) => {
      if (drag && moved < 6 && this.step === 1) { const h = this.hitPatch(e); if (h) this.apply(h.object.userData.slot, this.sel); }
      drag = false;
    });
  }
  ndc(e) { const r = this.canvas.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null; return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
  hitPatch(e) { const n = this.ndc(e); if (!n) return null; const ray = new THREE.Raycaster(); ray.setFromCamera(n, this.camera); return ray.intersectObjects(this.patches.map((p) => p.m), false)[0] || null; }
  hitPuff(e) { const n = this.ndc(e); if (!n) return null; const ray = new THREE.Raycaster(); ray.setFromCamera(n, this.camera); for (const p of this.puffs) if (!p.gone && p.c.visible && ray.intersectObject(p.c, true)[0]) return p; return null; }

  /* ---------------- game steps ---------------- */
  apply(slot, id, quiet) {
    if (this.step !== 1) return;
    const p = this.patches[slot];
    p.fabric = id; p.m.material = fabric(id, { repeat: 1.5 }); p.pop.v = 0.6; p.pop.vel = 6;
    const btn = $(`#gSlots [data-slot="${slot}"]`); if (btn) { btn.classList.add('is-filled'); btn.textContent = SLOT_NAMES[slot][0].toUpperCase() + SLOT_NAMES[slot].slice(1) + ': ' + NAMES[id]; }
    if (!quiet) this.say(`Nice! ${NAMES[id]} on the ${SLOT_NAMES[slot]}.`);
    if (this.patches.every((x) => x.fabric)) setTimeout(() => { this.say('All patches on! Time to sew.'); this.goStep(2); }, 500);
  }
  takePuff(p) {
    if (p.gone || this.step !== 3) return;
    p.gone = true; p.fly = 0.0001; this.puffLeft--;
    $('#gPuffLeft').textContent = this.puffLeft;
    this.fluff.t = (3 - this.puffLeft) / 3; this.fluff.vel += 3;
    this.say(this.puffLeft ? 'Fluffy! ' + this.puffLeft + ' more.' : 'So fluffy! Your bed is ready.');
    if (!this.puffLeft) { setTimeout(() => this.goStep(4), 700); $('#gPuff').disabled = true; }
  }
  /** The finish: the thread sews a heart onto the cushion, and Bông (the puppy) comes to lie on it. */
  gift() {
    if (this.step !== 4) return;
    this.goStep(5);
    const calm = reduced();
    // 1. the heart: raised satin embroidery on the top of the cushion, sewn stitch by stitch
    const art = stitchArt((g, W, H) => {
      g.fillStyle = '#F278A0'; g.beginPath();
      const x = W / 2, t = H * 0.26, b = H * 0.92, w = W * 0.46;
      g.moveTo(x, b);
      g.bezierCurveTo(x - w * 1.05, b - H * 0.38, x - w * 1.02, t - H * 0.2, x - w * 0.5, t - H * 0.17);
      g.bezierCurveTo(x - w * 0.15, t - H * 0.15, x, t - H * 0.02, x, t + H * 0.06);
      g.bezierCurveTo(x, t - H * 0.02, x + w * 0.15, t - H * 0.15, x + w * 0.5, t - H * 0.17);
      g.bezierCurveTo(x + w * 1.02, t - H * 0.2, x + w * 1.05, b - H * 0.38, x, b);
      g.fill();
    }, { w: 0.86, aspect: 1.05, px: 340, thread: 0.0085, maxLen: 0.06, puff: 0.018, puffR: 0.05, border: 0.014, margin: 0.06, order: 'y', seed: 23 });
    art.rotation.x = -Math.PI / 2; art.position.set(0, BH + 0.012, 0.02);
    art.userData.reveal(calm ? 1 : 0); this.bed.add(art);
    this.heart = art; this.heartT = calm ? 1 : 0;
    this.say('Stitch, stitch… a little heart!');
    // 2. Bông trots in once the heart is (nearly) sewn, sniffs, hops up and lies down on it
    const c = new Dog();
    c.calm = calm; c.autonomous = false;
    this.table.add(c.root); this.friend = c;
    c.setPos(2.6, 0, 1.2); c.setHeading(-2.1);
    const top = BH - 0.02;
    setTimeout(() => {
      if (this.friend !== c) return;
      if (calm) { c.setPos(0, top, 0); c.setHeading(-0.6); c.setState('sleep'); c.rest = 'sleep'; return; }
      // sniff → one turn on the spot (dogs circle before they lie down) → hop up → lie → sleep
      c.goTo(1.15, 0.5, { run: true, onArrive: () => { c.act('sniff'); setTimeout(() => c.goTo(1.0, -0.35, { speed: 0.7, onArrive: () => c.jumpTo(0, top, 0, () => { c.sp.heading.t = c.unwrapTo(-0.6); c.setState('lie'); c.emote('happy', 1.4); this.say('Bông loves it!'); setTimeout(() => { c.setState('sleep'); c.rest = 'sleep'; }, 1800); }) }), 1100); } });
    }, calm ? 0 : 1500);
    // 3. Len hears the fuss, strolls over from the other side, stretches and curls up next to the bed
    const k = new Cat();
    k.calm = calm; k.autonomous = false;
    this.table.add(k.root); this.friend2 = k;
    k.setPos(-2.7, 0, 1.3); k.setHeading(2.2);
    setTimeout(() => {
      if (this.friend2 !== k) return;
      if (calm) { k.setPos(-1.25, 0, 0.75); k.setHeading(0.9); k.setState('sleep'); k.rest = 'sleep'; return; }
      k.goTo(-1.3, 0.85, { onArrive: () => { k.sp.heading.t = k.unwrapTo(0.9); k.act('stretch'); setTimeout(() => { k.setState('sit'); k.rest = 'sit'; setTimeout(() => { k.setState('sleep'); k.rest = 'sleep'; }, 2600); }, 2500); } });
    }, calm ? 0 : 2600);
    emit('celebrate', { el: this.stage });
    $('#gLive').textContent = 'A heart is sewn on your bed. Bông lies down on it, and Len curls up next to it. Gom chút cũ, may thành chút thương: a little old, sewn into a little love. This is a pretend bed, not a real donation.';
  }
  reset() {
    this.patches.forEach((p, i) => { p.fabric = null; p.m.material = this.ghost; const b = $(`#gSlots [data-slot="${i}"]`); if (b) { b.classList.remove('is-filled'); b.textContent = SLOT_NAMES[i][0].toUpperCase() + SLOT_NAMES[i].slice(1); } });
    this.sew = 0; this.stitches.count = 0; this.puffLeft = 3; $('#gPuffLeft').textContent = 3; $('#gPuff').disabled = false;
    this.fluff.t = 0; this.puffs.forEach((p) => { p.gone = false; p.fly = 0; p.c.position.copy(p.from); p.c.scale.setScalar(1); });
    if (this.friend) { this.table.remove(this.friend.root); this.friend = null; }
    if (this.friend2) { this.table.remove(this.friend2.root); this.friend2 = null; }
    if (this.heart) { this.bed.remove(this.heart); this.heart.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.heart = null; }
    $('#gSewBar').style.width = '0%';
    this.goStep(1);
  }
  goStep(n) {
    this.step = n;
    $$('[data-gpanel]').forEach((s) => (s.hidden = +s.dataset.gpanel !== n));
    $$('.g-steps li').forEach((li) => { const k = +li.dataset.gstep; li.classList.toggle('is-on', k === Math.min(n, 4)); li.classList.toggle('is-done', k < n); });
    this.needle.visible = n === 2;
    this.puffs.forEach((p) => (p.c.visible = n === 3 && !p.gone));
    const live = $('#gLive');
    const msg = { 1: 'Step 1: pick fabric for the four patches.', 2: 'Step 2: press and hold the sew button.', 3: 'Step 3: add three cotton puffs.', 4: 'Step 4: choose who gets the bed.' }[n];
    if (msg && live) live.textContent = msg;
    if (n === 2) setTimeout(() => $('#gSew')?.focus({ preventScroll: true }), 50);
  }
  say(t) { const el = $('#gToast'); if (!el) return; el.textContent = t; el.classList.add('is-on'); clearTimeout(this._say); this._say = setTimeout(() => el.classList.remove('is-on'), 1800); }

  /* ---------------- loop ---------------- */
  frame() {
    const dt = Math.min(this.clock.getDelta(), 1 / 30); this.time += dt; const t = this.time;
    // turntable
    if (Math.abs(this.yawV) > 0.01) { this.yaw += this.yawV * dt * 0.02; this.yawV *= Math.pow(0.05, dt); }
    else if (!reduced() && this.step !== 5) this.yaw += dt * 0.08;
    this.table.rotation.y = this.yaw;
    // patches pop + hover glow
    this.patches.forEach((p, i) => { p.pop.t = this.hover === i ? 1.08 : 1; const s = p.pop.step(dt); p.g.scale.set(s, s, s); });
    // sewing
    if (this.step === 2) {
      if (this.sewing) this.sew = Math.min(1, this.sew + dt / 2.8);
      const [nx, nz] = seamAt(this.sew);
      this.needle.position.set(nx, this.seam.position.y + 0.04 + Math.abs(Math.sin(t * 30)) * (this.sewing ? 0.08 : 0), nz);
      const n = Math.floor(this.sew * this.stitchN);
      if (n !== this.stitches.count) {
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
        for (let i = 0; i < n; i++) { const [x, z, a] = seamAt((i + 0.5) / this.stitchN); q.setFromEuler(new THREE.Euler(0, -a, Math.PI / 2, 'YXZ')); m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1, 1, 1)); this.stitches.setMatrixAt(i, m4); }
        this.stitches.count = n; this.stitches.instanceMatrix.needsUpdate = true;
      }
      $('#gSewBar').style.width = (this.sew * 100).toFixed(0) + '%';
      if (this.sew >= 1) { this.say('All sewn up! Now add cotton.'); this.goStep(3); }
    }
    // cotton puffs float, then fly into the bed
    this.puffs.forEach((p, i) => {
      if (!p.gone) { p.c.position.y = p.from.y + Math.sin(t * 1.5 + i) * 0.08; p.c.rotation.y += dt * 0.4; return; }
      if (p.fly > 0 && p.fly < 1) { p.fly = Math.min(1, p.fly + dt * 1.6); const k = p.fly; p.c.position.lerpVectors(p.from, new THREE.Vector3(0, 0.3, 0), k); p.c.position.y += Math.sin(k * Math.PI) * 0.6; p.c.scale.setScalar(1 - k * 0.8); if (k >= 1) p.c.visible = false; }
    });
    const f = this.fluff.step(dt);
    const sy = 0.34 + 0.66 * clamp(f, 0, 1.15); // an empty cover lies flat; cotton puffs it up
    this.patches.forEach((p) => { p.m.scale.y = sy; p.m.position.y = (BH / 2) * sy; });
    this.seam.position.y = (BH / 2) * sy;
    this.topY = BH * sy;
    if (this.heart && this.heartT < 1) { this.heartT = Math.min(1, this.heartT + dt / 1.6); this.heart.userData.reveal(this.heartT); }
    if (this.friend) this.friend.update(dt);
    if (this.friend2) this.friend2.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
  resize() {
    const r = this.stage.getBoundingClientRect(); if (!r.width) return;
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    const far = r.width < 420 ? 6.4 : 5.2;
    this.camera.position.set(0, far * 0.62, far * 0.8); this.camera.lookAt(0, 0.2, 0);
    this.camera.updateProjectionMatrix();
  }
}
