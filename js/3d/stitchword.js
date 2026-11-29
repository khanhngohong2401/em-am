// Embroidered lettering in a wooden hoop (replaces the old balloon letters).
// Every letter is its own piece of raised satin/tatami embroidery (stitchArt), so the needle can sew
// the word in, letter by letter, stitch by stitch; and a tap on one letter makes just that letter puff.
// Same small API as before: .group, .letters, .width, .height, update(dt, t, opts), poke(L, amount).
import * as THREE from 'three';
import { stitchArt, hoop as makeHoop, needle as makeNeedle } from './textile.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const noRay = () => {};

export class StitchWord {
  /**
   * text: the word ("EM ẤM", "9"). size: cap height in world units. colors: one floss colour per letter.
   * hoop: wrap the word in an embroidery hoop (oval for words, round for a single glyph).
   */
  constructor(text, { font = 'Coiny', size = 1, colors = ['#F278A0'], hoop = true, gap = 0.08, speed = 1 } = {}) {
    this.group = new THREE.Group();
    this.inner = new THREE.Group(); this.group.add(this.inner);
    this.letters = []; this.speed = speed; this.prog = 0; this.started = false; this.done = false;
    const ctx = document.createElement('canvas').getContext('2d');
    const F = 300; ctx.font = `400 ${F}px "${font}", "Baloo 2", sans-serif`;
    // one shared canvas height that fits stacked Vietnamese marks (Ấ = circumflex + acute)
    const asc = Math.max(...[...text].map((ch) => ctx.measureText(ch).actualBoundingBoxAscent || F * 0.8), F * 0.8);
    const desc = Math.max(...[...text].map((ch) => ctx.measureText(ch).actualBoundingBoxDescent || 0), 0);
    const capH = ctx.measureText('M').actualBoundingBoxAscent || F * 0.7;
    const k = size / capH; // world units per canvas pixel
    const pad = F * 0.06, Hc = asc + desc + pad * 2;
    const chars = [...text]; let x = 0, ci = 0;
    const placed = [];
    let inkTop = 0, inkBot = 0; // real ink extent above / below the baseline (stacked marks included)
    chars.forEach((ch) => {
      if (ch === ' ') { x += ctx.measureText(' ').width * k * 0.75; return; }
      const m = ctx.measureText(ch);
      inkTop = Math.max(inkTop, (m.actualBoundingBoxAscent || capH) * k);
      inkBot = Math.max(inkBot, (m.actualBoundingBoxDescent || 0) * k);
      const left = m.actualBoundingBoxLeft || 0, right = m.actualBoundingBoxRight || m.width;
      const Wc = left + right + pad * 2;
      const col = colors[ci % colors.length];
      const art = stitchArt((g, W, H) => {
        const s = W / Wc; g.scale(s, s);
        g.font = ctx.font; g.textBaseline = 'alphabetic'; g.fillStyle = col;
        g.fillText(ch, pad + left, pad + asc);
      }, { w: Wc * k, aspect: Wc / Hc, px: Math.round(Math.min(900, 360 * (Wc / Hc))), thread: size * 0.0125, maxLen: size * 0.13, puff: size * 0.032, puffR: size * 0.06, border: size * 0.024, margin: 0.02, order: 'x', seed: 11 + ci * 7 });
      art.traverse((o) => { if (o.isMesh) o.raycast = noRay; });
      const pivot = new THREE.Group(); pivot.add(art);
      // baseline of every letter on the same line: the canvas puts the baseline at (pad + asc) from the top
      const yBase = (Hc / 2 - (pad + asc)) * k; // art is centred, so shift it so its baseline sits at y = 0
      art.position.y = -yBase;
      const wW = Wc * k;
      pivot.position.x = x + wW / 2; x += wW + gap * size;
      // an invisible hit card per letter (cheap picking instead of ray-testing thousands of stitches)
      const hit = new THREE.Mesh(new THREE.PlaneGeometry(wW * 0.9, size * 1.25), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = size * 0.55; pivot.add(hit);
      const L = { pivot, art, mesh: hit, ch, i: ci, squash: 0, sv: 0, h: size, w: wW };
      hit.userData.letter = L;
      this.letters.push(L); placed.push(pivot); ci++;
    });
    const total = x - gap * size;
    // centre the capital letters in the hoop (the eye reads the letter bodies, not the marks above them);
    // the hoop then grows tall enough that stacked marks like the circumflex + acute on Ấ still sit inside it
    const baseY = -size / 2, halfInk = Math.max(inkTop - size / 2, size / 2 + inkBot);
    placed.forEach((p) => { p.position.x -= total / 2; p.position.y = baseY; this.inner.add(p); });
    this.letters.forEach((L) => { L.home = L.pivot.position.clone(); L.mesh.geometry.dispose(); L.mesh.geometry = new THREE.PlaneGeometry(L.w * 0.9, inkTop + inkBot); L.mesh.position.y = (inkTop - inkBot) / 2; });
    // the hoop
    const single = this.letters.length === 1;
    const ry = Math.max(size * 0.95, halfInk + size * 0.26);
    const rx = single ? ry : total / 2 + size * 0.5;
    if (hoop) {
      this.hoop = makeHoop({ rx, ry, repeat: single ? 7 : 10 });
      this.hoop.position.z = -0.012; this.inner.add(this.hoop);
      const cl = this.hoop.userData.cloth; this.hoopL = { hoop: true, squash: 0, sv: 0 };
      cl.userData.letter = this.hoopL;
    }
    // the needle with its working thread
    this.needle = makeNeedle(size * 0.42); this.inner.add(this.needle);
    this.tailCol = colors[0];
    this.width = (hoop ? rx * 2 + 0.16 : total); this.height = (hoop ? ry * 2 + 0.3 : size * 1.4);
    this.rx = rx; this.ry = ry; this.size = size;
    this.lean = new THREE.Vector2(); this.wob = 0; this.wv = 0;
    this.letters.forEach((L) => L.art.userData.reveal(0));
    this.parkNeedle();
  }

  parkNeedle() { // stuck through the cloth near the clamp, the way you leave it between sessions
    const n = this.needle; n.position.set(this.rx * 0.62, this.ry * 0.62, 0.02); n.rotation.set(0.5, 0, -0.75);
  }

  /** shown: 0 = blank cloth, > 0 = sew (once started it keeps going), calm = everything at once. */
  update(dt, t, { shown = 1, pointer = null, calm = false } = {}) {
    const n = this.letters.length;
    if (shown > 0) this.started = true;
    if (calm && this.started) this.prog = n;
    else if (this.started && this.prog < n) this.prog = Math.min(n, this.prog + dt * 0.55 * this.speed);
    const work = this.prog;
    this.letters.forEach((L, i) => {
      const v = clamp(work - i);
      L.art.userData.reveal(v);
      L.sv += (-L.squash * 220 - L.sv * 9) * dt; L.squash += L.sv * dt;
      const s = 1 + L.squash;
      L.pivot.scale.set(1 - L.squash * 0.25, 1 - L.squash * 0.2, s * s); // the padding puffs up out of the cloth
      L.pivot.position.copy(L.home);
    });
    // needle: follows the stitches while sewing, then parks
    const cur = Math.floor(Math.min(work, n - 0.001)), u = work - cur;
    if (this.started && work < n && !calm) {
      const L = this.letters[cur], p = L.art.userData.needleAt(clamp(u));
      const w = L.art.localToWorld(p.clone()); this.inner.worldToLocal(w);
      const dip = Math.sin(t * 22) * 0.5 + 0.5; // in and out of the cloth
      this.needle.position.set(w.x, w.y, 0.02 + dip * this.size * 0.12);
      this.needle.rotation.set(-0.25 - dip * 0.2, 0.2, 0.35);
      this.needle.visible = true;
    } else { this.parkNeedle(); this.needle.visible = this.started || !calm; }
    // the whole hoop leans toward the pointer a little and springs when tapped
    const px = pointer ? pointer.x : 0, py = pointer ? pointer.y : 0;
    this.lean.x += (px * 0.18 - this.lean.x) * Math.min(1, dt * 3);
    this.lean.y += (-py * 0.1 - this.lean.y) * Math.min(1, dt * 3);
    if (this.hoopL) { this.hoopL.sv += (-this.hoopL.squash * 160 - this.hoopL.sv * 6) * dt; this.hoopL.squash += this.hoopL.sv * dt; }
    const hw = this.hoopL ? this.hoopL.squash : 0;
    this.inner.rotation.set(this.lean.y + (calm ? 0 : Math.sin(t * 0.7) * 0.02) + hw * 0.4, this.lean.x + (calm ? 0 : Math.sin(t * 0.5) * 0.04), (calm ? 0 : Math.sin(t * 0.6) * 0.015) + hw * 0.15);
  }
  /** Jump to the end: every letter fully sewn, needle parked (the 2D logo in the page already did the sewing). */
  finish() { this.started = true; this.prog = this.letters.length; this.letters.forEach((L) => L.art.userData.reveal(1)); this.parkNeedle(); }
  get finished() { return this.prog >= this.letters.length; }
  poke(L, amt = 0.28) { if (!L) return; L.sv -= amt * 9; }
}
