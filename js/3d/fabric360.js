// 360° fabric viewer: a real cloth simulation hanging from a rod you can spin all the way around.
// Each fabric has its own weight, stiffness and look (jersey loops, denim twill with a white back, ripstop grid).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { $, $$, clamp, lerp, on, emit, reduced, toast } from '../core.js';
import { clay, fabric, metal, glossy } from './materials.js';
import { Cloth } from './cloth.js';
import * as P from './props.js';

const FAB = {
  cotton: { mat: 'cotton', stiff: 0.82, mass: 1, grav: 3.0, wind: 1, label: 'Soft cotton jersey. Feel how it waves!' },
  parachute: { mat: 'parachute', stiff: 0.96, mass: 0.55, grav: 2.2, wind: 1.8, label: 'Light and shiny. It flies in the wind!' },
  denim: { mat: 'denim', back: true, stiff: 1, mass: 1.9, grav: 3.8, wind: 0.5, label: 'Heavy and strong. Flip it: the back is white!' },
  scraps: { mat: 'scraps', stiff: 0.85, mass: 1.1, grav: 3, wind: 1, label: 'Patchwork made from little scraps.' },
  metal: { mat: 'denim', back: true, stiff: 1, mass: 1.9, grav: 3.8, wind: 0.5, metal: true },
  damp: { mat: 'cotton-damp', stiff: 0.7, mass: 1.6, grav: 4.5, wind: 0.4, damp: true }
};

export class FabricViewer {
  constructor(canvas) {
    this.canvas = canvas; this.stage = canvas.parentElement;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    this.scene.add(new THREE.HemisphereLight('#FFFFFF', '#FFC7E0', 0.9));
    const key = new THREE.DirectionalLight('#FFF6EA', 2.2); key.position.set(2, 4, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    const ks = key.shadow.camera; ks.left = ks.bottom = -2; ks.right = ks.top = 2; key.shadow.bias = -0.001;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#B9C6FF', 1.2); rim.position.set(-3, 2, -3); this.scene.add(rim);
    // floor shadow catcher + a little felt stand
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.ShadowMaterial({ opacity: 0.18 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.05; floor.receiveShadow = true; this.scene.add(floor);
    this.rig = new THREE.Group(); this.scene.add(this.rig);
    const wood = clay('#F2C27E', { rough: 0.5 });
    this.rig.add(P.M(new THREE.CylinderGeometry(0.035, 0.035, 2.0, 16), wood, [0, 0.9, 0], [1, 1, 1], [0, 0, Math.PI / 2]));
    [-1, 1].forEach((s) => this.rig.add(P.M(P.SPH, clay('#FF7FA9', { coat: 0.6 }), [s * 1.02, 0.9, 0], [0.07, 0.07, 0.07])));
    const hook = P.M(new THREE.TorusGeometry(0.12, 0.018, 8, 24, Math.PI * 1.4), metal('#E4E8F0'), [0, 1.08, 0], [1, 1, 1], [0, 0, -0.2]); this.rig.add(hook);
    this.rig.add(P.M(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 6), clay('#C9B6FF'), [0, 1.5, 0]));

    this.yaw = 0.5; this.yawV = 0; this.yawT = null; this.elev = 0.15; this.dist = 4.3; this.distT = 4.3;
    this.spin = !reduced(); this.windOn = false; this.time = 0; this.visible = false;
    this.parts = []; this.flying = []; this.drips = [];
    this.build('cotton');
    this.bindInput();
    on('fabric:select', (id) => this.build(id));
    on('viewer:tool', (t) => this.tool(t));
    on('motion', (r) => { if (r) { this.spin = false; this.setPressed('spin', false); } });
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.stage);
    new IntersectionObserver((es) => { this.visible = es[0].isIntersecting; }, { rootMargin: '100px' }).observe(this.stage);
    this.clock = new THREE.Clock();
    const loop = () => { requestAnimationFrame(loop); if (this.visible && !document.hidden) this.frame(); else this.clock.getDelta(); };
    loop();
  }

  build(id) {
    const f = FAB[id] || FAB.cotton; this.id = id; this.f = f;
    if (this.cloth) { this.scene.remove(this.cloth.mesh); if (this.backMesh) this.scene.remove(this.backMesh); this.cloth.geo.dispose(); }
    this.parts.forEach((p) => this.scene.remove(p.m)); this.parts = [];
    this.drips.forEach((d) => this.scene.remove(d.m)); this.drips = [];
    const front = f.back ? fabric(f.mat, { side: 'front' }) : fabric(f.mat, { side: 'double' });
    const c = this.cloth = new Cloth({ w: 1.7, h: 1.55, nx: 20, ny: 18, material: front, stiffness: f.stiff, mass: f.mass, gravity: f.grav, iterations: 6, damping: 0.982 });
    c.teleport(0, 0.9 - 0.775, 0);
    this.pinLocal = c.topRow().map((i) => { c.pin(i); return new THREE.Vector3(c.p[i * 3], 0.9, 0); });
    this.scene.add(c.mesh);
    this.backMesh = null;
    if (f.back) { this.backMesh = new THREE.Mesh(c.geo, fabric(f.mat, { side: 'back' })); this.backMesh.castShadow = true; this.scene.add(this.backMesh); }
    // give it a little shake when it appears
    c.poke(new THREE.Vector3(0, 0, 0), 0.25, 1.2, new THREE.Vector3(0.3, 0, 1));
    const task = $('#viewerTask'); const dry = $('[data-tool="dry"]');
    if (dry) dry.hidden = !f.damp;
    this.dried = false; this.drying = 0;
    if (f.metal) {
      // rivets + metal buttons + a zipper, attached to cloth particles
      const at = [[3, 3], [16, 3], [4, 14], [15, 14], [10, 6]];
      const rivet = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16);
      at.forEach(([x, y], k) => {
        const isBtn = k === 4;
        const m = new THREE.Mesh(isBtn ? new THREE.CylinderGeometry(0.075, 0.075, 0.035, 20) : rivet, metal(k % 2 ? '#C9A86A' : '#D8DEE8'));
        m.castShadow = true; this.scene.add(m); this.parts.push({ m, i: c.id(x, y), kind: isBtn ? 'button' : 'rivet' });
      });
      const zip = new THREE.Group(); const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.02), metal('#D8DEE8')); zip.add(teeth);
      const pull = new THREE.Mesh(P.rbox(0.07, 0.12, 0.025, 0.01), metal('#E8EEF6')); pull.position.set(0, 0.24, 0.02); zip.add(pull);
      this.scene.add(zip); this.parts.push({ m: zip, i: c.id(10, 12), kind: 'zipper' });
      this.metalLeft = this.parts.length;
      if (task) { task.hidden = false; task.textContent = 'Tap the 6 metal parts to take them off! (0/6)'; }
    } else if (f.damp) {
      if (task) { task.hidden = false; task.textContent = 'This fabric is damp. Press “Dry it in the sun”!'; }
      for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(P.SPH, glossy('#7FC4FF', { opacity: 0.85 })); m.scale.setScalar(0.025); this.scene.add(m); this.drips.push({ m, t: Math.random(), col: (Math.random() * 20) | 0 }); }
    } else if (task) task.hidden = true;
    const hint = $('#viewerHint'); if (hint) hint.textContent = (f.label ? f.label + ' · ' : '') + 'Drag to spin 360°';
    for (let k = 0; k < 40; k++) this.simulate(1 / 60, true);
  }

  tool(t) {
    if (t === 'spin') { this.spin = !this.spin; this.setPressed('spin', this.spin); }
    if (t === 'wind') { this.windOn = !this.windOn; this.setPressed('wind', this.windOn); }
    if (t === 'flip') { this.yawT = this.yaw + Math.PI; this.spin = false; this.setPressed('spin', false); }
    if (t === 'zoom') { this.distT = this.distT > 3.5 ? 2.5 : 4.3; }
    if (t === 'dry' && this.f.damp && !this.dried && !this.drying) { this.drying = 0.001; this.windOn = true; this.setPressed('wind', true); const task = $('#viewerTask'); if (task) task.textContent = 'Drying… ☀️'; }
  }
  setPressed(t, v) { const b = $(`[data-tool="${t}"]`); if (b) b.setAttribute('aria-pressed', v); }

  bindInput() {
    const cv = this.canvas, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let mode = null, sx = 0, sy = 0, lx = 0, moved = 0, plane = new THREE.Plane(), hitP = new THREE.Vector3();
    const setN = (e) => { const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, this.camera); };
    cv.addEventListener('pointerdown', (e) => {
      setN(e); sx = lx = e.clientX; sy = e.clientY; moved = 0; cv.setPointerCapture(e.pointerId);
      const ph = ray.intersectObjects(this.parts.map((p) => p.m), true)[0];
      if (ph) { mode = 'part'; this.popPart(ph.object); return; }
      const h = ray.intersectObject(this.cloth.mesh, false)[0] || (this.backMesh && ray.intersectObject(this.backMesh, false)[0]);
      if (h) { mode = 'cloth'; const i = this.cloth.nearest(h.point); this.cloth.grab(i); plane.setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new THREE.Vector3()).negate(), h.point); this.grabPoint = h.point.clone(); }
      else { mode = 'orbit'; this.yawT = null; }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!mode) { setN(e); const h = ray.intersectObject(this.cloth.mesh, false)[0]; cv.style.cursor = ray.intersectObjects(this.parts.map((p) => p.m), true)[0] ? 'pointer' : h ? 'grab' : ''; if (h && e.pointerType === 'mouse') this.cloth.poke(h.point, 0.01, 0.2, this.camera.getWorldDirection(new THREE.Vector3())); return; }
      moved += Math.abs(e.clientX - lx); const dx = e.clientX - lx; lx = e.clientX;
      if (mode === 'orbit') { this.yaw += dx * 0.012; this.yawV = dx * 0.6; this.elev = clamp(this.elev + e.movementY * 0.004, -0.3, 0.7); this.spin = false; this.setPressed('spin', false); }
      if (mode === 'cloth') { setN(e); if (ray.ray.intersectPlane(plane, hitP)) { const d = hitP.clone().sub(this.grabPoint); if (d.length() > 0.9) d.setLength(0.9); this.cloth.drag(this.grabPoint.clone().add(d)); } }
    });
    const end = (e) => {
      if (mode === 'cloth') { this.cloth.release(); if (moved < 6 && Math.abs(e.clientY - sy) < 6) { setN(e); const h = ray.intersectObject(this.cloth.mesh, false)[0]; if (h) this.cloth.poke(h.point, 0.12, 0.45, this.camera.getWorldDirection(new THREE.Vector3())); } }
      mode = null;
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { this.yawT = (this.yawT ?? this.yaw) - 0.5; e.preventDefault(); }
      if (e.key === 'ArrowRight') { this.yawT = (this.yawT ?? this.yaw) + 0.5; e.preventDefault(); }
      if (e.key === 'ArrowUp') { this.elev = clamp(this.elev + 0.1, -0.3, 0.7); e.preventDefault(); }
      if (e.key === 'ArrowDown') { this.elev = clamp(this.elev - 0.1, -0.3, 0.7); e.preventDefault(); }
      if (e.key === ' ' || e.key === 'Enter') { this.cloth.poke(new THREE.Vector3(0, 0.1, 0), 0.2, 0.8); e.preventDefault(); }
    });
  }

  popPart(obj) {
    const part = this.parts.find((p) => p.m === obj || p.m.children.includes(obj) || p.m === obj.parent);
    if (!part) return;
    this.parts.splice(this.parts.indexOf(part), 1);
    this.flying.push({ m: part.m, v: new THREE.Vector3((Math.random() - 0.5) * 2, 3, 2), spin: Math.random() * 10 - 5, t: 0 });
    this.cloth.poke(new THREE.Vector3(this.cloth.p[part.i * 3], this.cloth.p[part.i * 3 + 1], this.cloth.p[part.i * 3 + 2]), 0.08, 0.3);
    const done = 6 - this.parts.length;
    const task = $('#viewerTask');
    if (!this.parts.length) { if (task) task.textContent = 'All metal is off. Safe to sew! 🎉'; emit('celebrate', { el: this.stage }); toast('Great job! No metal inside the bed.'); }
    else if (task) task.textContent = `Tap the 6 metal parts to take them off! (${done}/6)`;
  }

  simulate(dt, warm) {
    const c = this.cloth, f = this.f;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    c.pins.forEach((v, i) => { const k = this.pinLocal[c.topRow().indexOf(i)]; if (!k) return; v.set(k.x * cy, k.y, -k.x * sy); });
    const t = this.time;
    const windDir = new THREE.Vector3(Math.sin(t * 0.4) * 0.6 + 1.2, 0.4, Math.cos(t * 0.3) * 0.8 + 1.4);
    const w = this.windOn ? windDir.multiplyScalar(4.5 * f.wind) : new THREE.Vector3(Math.sin(t * 0.7) * 0.4, 0, Math.cos(t * 0.5) * 0.4);
    c.step(dt, { wind: w, windGain: 1, floor: -1.04, gravity: f.grav * (this.drying ? 1 - clamp(this.drying) * 0.3 : 1) });
    if (warm) return;
  }

  frame() {
    const dt = Math.min(this.clock.getDelta(), 1 / 30); this.time += dt;
    if (this.yawT !== null) { this.yaw = lerp(this.yaw, this.yawT, clamp(dt * 4)); if (Math.abs(this.yaw - this.yawT) < 0.002) this.yawT = null; }
    else if (this.spin) this.yaw += dt * 0.55;
    else { this.yaw += this.yawV * dt * 0.02; this.yawV *= Math.pow(0.05, dt); }
    this.rig.rotation.y = this.yaw;
    this.simulate(dt);
    // drying: steam, colour shift, then swap to clean cotton
    if (this.drying) {
      this.drying += dt / 2.6;
      if (this.drying >= 1 && !this.dried) {
        this.dried = true; this.drying = 0; this.cloth.mesh.material = fabric('cotton');
        this.drips.forEach((d) => this.scene.remove(d.m)); this.drips = [];
        const task = $('#viewerTask'); if (task) task.textContent = 'All dry and clean. Ready to sew! ☀️';
        emit('celebrate', { el: this.stage }); this.windOn = false; this.setPressed('wind', false);
      }
    }
    // drips from the bottom edge of damp fabric
    const c = this.cloth;
    this.drips.forEach((d) => {
      d.t += dt * 0.9; if (d.t > 1) { d.t = 0; d.col = (Math.random() * 20) | 0; }
      const i = c.id(d.col, c.ny), x = c.p[i * 3], y = c.p[i * 3 + 1], z = c.p[i * 3 + 2];
      d.m.position.set(x, y - d.t * d.t * 1.6, z); d.m.scale.set(0.022, 0.03 + d.t * 0.02, 0.022);
      d.m.visible = y - d.t * d.t * 1.6 > -1.04;
    });
    // metal parts ride on the cloth surface
    const nrm = c.geo.attributes.normal, n = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    this.parts.forEach((p) => {
      n.fromBufferAttribute(nrm, p.i);
      p.m.position.set(c.p[p.i * 3], c.p[p.i * 3 + 1], c.p[p.i * 3 + 2]).addScaledVector(n, 0.02);
      if (p.kind === 'zipper') { q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); p.m.quaternion.copy(q); }
      else { q.setFromUnitVectors(up, n); p.m.quaternion.copy(q); }
    });
    this.flying = this.flying.filter((fl) => {
      fl.t += dt; fl.v.y -= 9 * dt; fl.m.position.addScaledVector(fl.v, dt); fl.m.rotation.x += fl.spin * dt; fl.m.scale.multiplyScalar(1 - dt * 0.8);
      if (fl.t > 1.6) { this.scene.remove(fl.m); return false; } return true;
    });
    // camera orbit
    this.dist = lerp(this.dist, this.distT, clamp(dt * 4));
    this.camera.position.set(0, 0.1 + Math.sin(this.elev) * this.dist, Math.cos(this.elev) * this.dist);
    this.camera.lookAt(0, 0.05, 0);
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const r = this.stage.getBoundingClientRect(); if (!r.width) return;
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height; this.camera.updateProjectionMatrix();
  }
}
