// "Em Ấm — A Little Universe of Love": one clear WebGL canvas over a 2D embroidered backdrop (js/backdrop.js).
// Only the friends, their beds and the things they touch are 3D; sky, clouds and scenery are hand-sewn 2D pictures.
// Each [data-scene] section maps to a camera path. Moving from one section to the next flies the camera
// along an arc between places (through the clouds), so the story feels like one continuous shot.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { $$, clamp, lerp, reduced, isMobile, on, emit, toast } from '../core.js';
import { clay, glossy, glow, fabric, skyDome, setLowQuality, isLow } from './materials.js';
import { Dog, Cat } from './creatures.js';
import { Cloth } from './cloth.js';
import { StitchWord } from './stitchword.js';
import * as T from './textile.js';
import { setFurShells, FUR } from './fur.js';
import * as S from './sky.js';
import * as P from './props.js';
import { Kit, shade, linenReady } from '../backdrop.js';

const TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const seg = (p, a, b) => clamp((p - a) / (b - a));
const bell = (u) => Math.sin(clamp(u) * Math.PI);

// sky per place: top / middle / horizon colours, stars, sun direction, sun glow, fog near/far
// (the sky is a dyed cotton weave: Sky Thread Blue → Baby Blue → Soft White; the ending is dusk floss)
const SKY = {
  welcome: { top: '#3FA7E0', mid: '#8CCDF0', bot: '#EAF6FC', stars: 0, sun: [0.45, 0.42, -0.78], glow: 0.8, fog: [26, 120] },
  fabric: { top: '#4F8FC4', mid: '#9AC9E8', bot: '#DCEEF8', stars: 0, sun: [-0.5, 0.5, -0.7], glow: 0.5, fog: [18, 90] },
  workshop: { top: '#56B7E8', mid: '#BCE4F5', bot: '#FCEFF3', stars: 0, sun: [0.4, 0.5, -0.75], glow: 0.7, fog: [24, 120] },
  bed: { top: '#3FA7E0', mid: '#8CCDF0', bot: '#EEF8FC', stars: 0, sun: [0.55, 0.45, -0.7], glow: 0.8, fog: [26, 130] },
  impact: { top: '#3A93CF', mid: '#56B7E8', bot: '#BCE4F5', stars: 0, sun: [-0.4, 0.5, -0.75], glow: 0.9, fog: [26, 130] },
  sky: { top: '#3FA7E0', mid: '#8CCDF0', bot: '#E3F3FB', stars: 0, sun: [0.3, 0.5, -0.8], glow: 0.8, fog: [30, 150] },
  ending: { top: '#4A4C8E', mid: '#C28BC9', bot: '#F6C890', stars: 1, sun: [0.2, 0.06, -1], glow: 1.1, fog: [22, 110] }
};
const SHIFT = { welcome: 0, fabric: (p) => (p > 0.31 && p < 0.65 ? -0.2 : 0.2), workshop: 0.2, bed: (p) => (p > 0.31 && p < 0.68 ? -0.17 : 0.17), impact: 0.2, sky: 0, ending: 0 };
const shiftOf = (key, p) => { const v = SHIFT[key]; return typeof v === 'function' ? v(p) : v ?? 0; };
const BUILD = { welcome: 'buildWelcome', fabric: 'buildFabric', workshop: 'buildWorkshop', bed: 'buildBed', impact: 'buildImpact', sky: 'buildSky', ending: 'buildEnding' };
const ORDER_3D = ['welcome', 'fabric', 'workshop', 'bed', 'impact', 'sky', 'ending'];
const ORIGIN = { welcome: V(0, 0, 0), fabric: V(0, 0, -60), workshop: V(60, 0, -60), bed: V(120, 0, -60), impact: V(120, 0, -140), sky: V(60, 40, -220), ending: V(0, 0, -300) };

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.mobile = isMobile();
    setLowQuality(this.mobile);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.mobile, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    r.setClearColor(0x000000, 0); // the 2D embroidered backdrop shows through
    // resolution adapts to the device: it starts a little under the screen's density and steps down
    // (or back up) to hold ~50+ fps. The scenes are fill-rate bound, so pixels are the main cost.
    this.dprMax = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.25 : 1.5);
    this.dpr = this.dprMax; this.perf = { acc: 0, n: 0, t: 0 };
    r.setPixelRatio(this.dpr);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
    r.shadowMap.enabled = !this.mobile; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false; this.frameN = 0; // shadows are redrawn every other frame (see frame())
    setFurShells(r.capabilities.isWebGL2 ? (this.mobile ? 5 : 10) : 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900);
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.sky = skyDome(); // kept for its colour uniforms only (not drawn: the sky is the 2D backdrop now)
    this.fog = new THREE.Fog('#D6F0FD', 26, 120); // not attached: a flat sewn picture has no haze

    // cinematic three-point light: warm key (sun), cool sky fill, cool back rim
    this.hemi = new THREE.HemisphereLight('#CDEBFF', '#FFD9E8', 1.0); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#FFF4E2', 2.3);
    this.sun.castShadow = !this.mobile; this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -9; sc.right = sc.top = 9; sc.near = 1; sc.far = 50;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.02; this.sun.shadow.radius = 4;
    this.rim = new THREE.DirectionalLight('#BEE6FF', 1.6);
    this.scene.add(this.sun, this.sun.target, this.rim, this.rim.target);

    this.places = {}; this.creatures = []; this.updaters = [];
    this.mouse = new THREE.Vector2(); this.mouseS = new THREE.Vector2(); this.ray = new THREE.Raycaster();
    this.clock = new THREE.Clock(); this.time = 0; this.scrollV = 0; this.lastY = window.scrollY;
    this.camPos = V(0, 3, 9); this.camLook = V(0, 1, 0); this.camPosS = this.camPos.clone(); this.camLookS = this.camLook.clone();
    this.calm = reduced();
    this.snap = /[?&]snap/.test(location.search); // test helper: no camera smoothing
    this.mats = {
      rainCloud: S.cloudMaterial({ lit: '#D3DCEC', shade: '#7083AE', rim: '#AFC2DD', glow: 0.15 }),
      dusk: S.cloudMaterial({ lit: '#FFE6CC', shade: '#D58AB6', rim: '#FFC2D6', glow: 1.2 }),
      cloud: S.cloudMaterial()
    };

    // Only the first scene is built now (each scene costs ~0.3 s of main-thread work). The others are built
    // one by one while the browser is idle (idleBuild), or at once if you scroll to one before that (ensure).
    // (the first scene itself is built by init(), in small steps)
  }
  /**
   * Build the first scene in small steps. Between steps the browser gets a moment to scroll, react to clicks
   * and paint, so the page never freezes for more than a fraction of a second while the 3D world is made.
   */
  async init() {
    const pause = () => new Promise((r) => setTimeout(r, 0));
    await pause();
    await this.buildWelcome(pause);
    this.buildFx();
    this.measure();
    this.bind();
    this.resize();
    this.setCalm(this.calm);
    this.flashT = 9; on('lightning', () => { this.flashT = 0; });
    linenReady.then(() => this.rugs.forEach((f) => f()));
  }

  /* ================================================================ */
  /* helpers                                                          */
  /* ================================================================ */
  place(key) {
    const g = new THREE.Group(); g.name = key; g.position.copy(ORIGIN[key]); this.scene.add(g);
    this.places[key] = { group: g, cam: null, update: null, creatures: [], visible: true, p: 0 };
    return this.places[key];
  }
  addCreature(pl, c) { pl.group.add(c.root); pl.creatures.push(c); this.creatures.push(c); c.place = pl; c.calm = !!this.calm; return c; }
  /** Build a scene the first time it is needed. */
  ensure(key) {
    if (!this.places[key] && BUILD[key]) {
      this[BUILD[key]]();
      const pl = this.places[key]; if (pl) pl.group.visible = false;
      this.creatures.forEach((c) => { c.calm = !!this.calm; });
    }
    return this.places[key];
  }
  /** Build (and compile the shaders of) the remaining scenes in story order, one per idle moment. */
  idleBuild() {
    if (this._idleB) return; this._idleB = true;
    const r = this.renderer;
    const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 150));
    const next = () => {
      const key = ORDER_3D.find((k) => !this.places[k] || !this.places[k].compiled);
      if (!key) return;
      const pl = this.ensure(key); pl.compiled = true;
      const was = pl.group.visible; pl.group.visible = true;
      let job; try { job = r.compileAsync ? r.compileAsync(pl.group, this.camera, this.scene) : null; } catch (e) { job = null; }
      pl.group.visible = was;
      Promise.resolve(job).catch(() => {}).then(() => idle(next));
    };
    idle(next);
  }
  /** Before the very first frame: compile the first scene's shaders in parallel (the page stays responsive). */
  prepare() {
    const r = this.renderer;
    if (!r.compileAsync) return Promise.resolve();
    let job; try { job = r.compileAsync(this.scene, this.camera); } catch (e) { return Promise.resolve(); }
    return Promise.race([Promise.resolve(job).catch(() => {}), new Promise((res) => setTimeout(res, 4000))]);
  }
  local(pl, v) { return v.clone().add(pl.group.position); }
  cloud(g, x, y, z, o = {}) { const c = S.cloud3d({ material: this.mats.cloud, ...o }); c.position.set(x, y, z); g.add(c); return c; }
  far(g, list) { list.forEach(([x, y, z, s, seed, op]) => { const f = S.farCloud(seed, s, op ?? 1); f.position.set(x, y, z); g.add(f); }); }
  shadowCatcher(g, r = 4, opacity = 0.2) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.2, r * 1.6), new THREE.ShadowMaterial({ color: '#2E2440', opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.receiveShadow = true; g.add(m); return m;
  }
  /**
   * A flat, hand-sewn rug on the floor: painted with the same 2D embroidery kit as the backdrop
   * (linen, satin border, running-stitch quilting), unlit so it reads as a picture, not a 3D object.
   * The 3D friends stand on it; a shadow layer on top keeps them grounded.
   */
  rug(g, w, d, c, o = {}) {
    this.rugs = this.rugs || [];
    const W = 1024, H = Math.round(1024 * d / w), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const paint = () => {
      const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H);
      const K = new Kit(ctx, W, H, (o.seed || 1) * 131), u = K.u, R = 46 * u;
      K.rect(6 * u, 6 * u, W - 12 * u, H - 12 * u, c.border, { r: 46, angle: 0.8, gap: 3 });
      ctx.save(); ctx.beginPath(); ctx.roundRect(40 * u, 40 * u, W - 80 * u, H - 80 * u, R * 0.6); ctx.clip();
      K.cloth([shade(c.base, 0.1), c.base]); ctx.restore();
      K.run((x) => { x.beginPath(); x.roundRect(40 * u, 40 * u, W - 80 * u, H - 80 * u, R * 0.6); }, c.edge || '#FFFFFF', { w: 5, len: 16, gap: 9 });
      K.run((x) => { x.beginPath(); x.roundRect(20 * u, 20 * u, W - 40 * u, H - 40 * u, R * 0.8); }, '#FFFFFF', { w: 4, len: 12, gap: 8 });
      const n = o.quilt ?? 4; // quilting lines: a soft grid of running stitches
      for (let i = 1; i < n; i++) { const x = 40 * u + (W - 80 * u) * i / n, y = 40 * u + (H - 80 * u) * i / n;
        K.run((q) => { q.beginPath(); q.moveTo(x, 50 * u); q.lineTo(x, H - 50 * u); }, c.line, { w: 3, len: 12, gap: 10 });
        K.run((q) => { q.beginPath(); q.moveTo(50 * u, y); q.lineTo(W - 50 * u, y); }, c.line, { w: 3, len: 12, gap: 10 }); }
      for (let i = 0; i < (o.dots ?? 10); i++) K.cross(80 * u + K.r() * (W - 160 * u), 80 * u + K.r() * (H - 160 * u), 7, c.line);
      if (o.extra) o.extra(K, W, H);
      tex.needsUpdate = true;
    };
    paint(); this.rugs.push(paint);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(o.x || 0, 0.004, o.z || 0); g.add(m);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.98, d * 0.98), new THREE.ShadowMaterial({ color: '#2E2440', opacity: o.shadow ?? 0.24, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(o.x || 0, 0.014, o.z || 0); sh.receiveShadow = true; g.add(sh);
    return m;
  }
  /** An embroidered patch (star / heart / flower) on felt backing. Built once per look, then cloned. */
  orn(kind, color, size) {
    this._orn = this._orn || new Map();
    const key = kind + color + size.toFixed(2);
    if (!this._orn.has(key)) { const o = T.ornament(kind, { size, color, seed: this._orn.size + 3 }); o.userData.reveal(1); this._orn.set(key, o); }
    return this._orn.get(key).clone();
  }
  candy(g, list) {
    // embroidered stars, hearts and flowers hanging in the air at many depths; returns floaters
    return list.map(([kind, x, y, z, c, s], i) => {
      const o = this.orn(kind === 'h' ? 'heart' : kind === 'f' ? 'flower' : 'star', c === '#FFFFFF' ? '#BCE4F5' : c, s * 2.8);
      o.position.set(x, y, z); o.rotation.y = (i % 2 ? -1 : 1) * 0.3; g.add(o);
      return { o, y, sp: 0.6 + (i % 5) * 0.13, rot: 0.3 + (i % 4) * 0.12, ph: i * 1.7 };
    });
  }
  floatAll(list, dt, t) {
    if (this.calm) return;
    list.forEach((f) => {
      f.o.position.y = f.y + Math.sin(t * f.sp + f.ph) * 0.14;
      // patches sway on their hanging thread instead of spinning (fabric has a front and a back)
      if (f.rot) { f.o.rotation.y = Math.sin(t * f.rot + f.ph) * 0.55; f.o.rotation.z = Math.sin(t * 0.5 + f.ph) * 0.12; }
    });
  }

  /* ================================================================ */
  /* 01 WELCOME — a cloud stage, the balloon logo, Bông & Len          */
  /* ================================================================ */
  async buildWelcome(pause = () => null) {
    const pl = this.place('welcome'), g = pl.group;
    // stage: a walkable cloud, with a sea of clouds far below
    // a picnic quilt to sit on (the sky, sun and hills behind are the 2D embroidered backdrop)
    this.rug(g, 8.8, 6.6, { base: '#FFF4DF', border: '#56B7E8', line: '#F278A0', edge: '#2563A8' }, { z: 0.4, seed: 1 });
    await pause();

    // Bông's bed and Len's tower of folded fabric
    const HS = this.heroScale = 1.3; // the hero friends sit closest to the camera: a touch bigger
    const bd = P.patchBed({ r: 0.74 }); bd.position.set(-1.0, 0, 0.55); bd.scale.setScalar(HS); g.add(bd);
    await pause();
    const stack = P.fabricStack(); stack.position.set(1.3, 0, 0.15); stack.rotation.y = -0.3; stack.scale.setScalar(HS); stack.userData.top *= HS; g.add(stack);
    await pause();
    const sp = P.spool({ h: 0.8, r: 0.24, color: '#F278A0' }); sp.position.set(2.15, 0, -0.45); g.add(sp);
    const sp2 = P.spool({ h: 0.48, r: 0.2, color: '#81BE88', yarn: 'yarn-mint' }); sp2.position.set(-2.4, 0, -0.2); g.add(sp2);
    const yarn = P.yarnBall({ r: 0.22 }); yarn.position.set(0.3, 0.22, 1.6); g.add(yarn);
    this.yarn = { o: yarn, vel: V(), drag: false, r: 0.22, home: V(0.3, 0.22, 1.6), spoolTop: V(2.15, 0.5, -0.45), R: 3.4 };
    this.yarnThread = new THREE.Mesh(new THREE.BufferGeometry(), clay('#F6C34D', { sheen: 0.8 })); this.yarnThread.castShadow = true; g.add(this.yarnThread);

    await pause();
    const dog = this.addCreature(pl, new Dog()); dog.setPos(-1.0, bd.userData.top * HS, 0.55); dog.setHeading(0.3); dog.setState('sit'); dog.rest = 'sit'; dog.root.scale.setScalar(HS);
    await pause();
    const cat = this.addCreature(pl, new Cat()); cat.setPos(1.3, stack.userData.top, 0.15); cat.setHeading(-0.45); cat.setState('sit'); cat.rest = 'sit'; cat.root.scale.setScalar(HS);
    this.wDog = dog; this.wCat = cat; this.wStack = stack; this.wBed = bd;
    this.yarnChase = 0; this.pops = 0;
    // opening film: if the page opens at the top, Bông and Len are not there yet: they walk in while the logo
    // is stitched (see wakeIntro). Buttons work at once; reduced motion skips straight to the finished scene.
    this.introPending = !this.calm && window.scrollY < 60;
    if (this.introPending) {
      dog.setPos(-4.9, 0, 1.55); dog.setHeading(Math.PI / 2); dog.setState('idle'); dog.rest = 'idle'; dog.autonomous = false;
      cat.setPos(4.7, 0, 0.9); cat.setHeading(-Math.PI / 2); cat.setState('idle'); cat.rest = 'idle'; cat.autonomous = false;
    }

    // the balloon logo (built once the Coiny font is ready)
    this.logo = null; this.logoShown = 0; this.logoT = -1;
    const makeLogo = () => {
      if (this.logo) return;
      const w = new StitchWord('EM ẤM', { font: 'Coiny', size: 1, colors: ['#F278A0', '#F6C34D', '#81BE88', '#56B7E8'], speed: 1.6 });
      w.group.position.set(0, 2.6, -1.6); this.logoBase = V(0, 2.6, -1.6);
      g.add(w.group); requestAnimationFrame(() => this.fitLogo()); this.logo = w; this.logoT = -1;
      // the page already shows a 2D logo that starts sewing at once (index.html). This one waits, hidden, until
      // that one is finished, then takes over already sewn. Its shaders compile now, so there is no hitch later.
      try { const job = this.renderer.compileAsync && this.renderer.compileAsync(w.group, this.camera, this.scene); if (job) job.catch(() => {}); } catch (e) { /* drawn on first use instead */ }
      w.group.visible = false;
    };
    const fonts = document.fonts && document.fonts.load ? document.fonts.load('400 220px "Coiny"', 'Em Ấm') : Promise.resolve();
    Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]).then(makeLogo, makeLogo);

    // atmosphere: soap bubbles, ribbons, candy, a friendly star, drifting fabric
    this.bubbles = new S.Bubbles({ count: this.mobile ? 12 : 22, box: [[-5.5, 5.5], [-0.3, 6.2], [-3.5, 2.2]], size: [0.12, 0.36], seed: 7 });
    g.add(this.bubbles.mesh);
    this.ribbons = [];
    const candies = [];
    const scraps = [].map((id, i) => {
      const c = new Cloth({ w: 0.55, h: 0.5, nx: 7, ny: 7, material: fabric(id), stiffness: 0.85, gravity: 0.5, mass: 0.8 });
      const pins = c.corners(); pins.forEach((k) => c.pin(k)); g.add(c.mesh);
      return { c, pins, a: i * 2.1, r: 5.2 + i * 0.6, y: 1.6 + i * 1.2 };
    });

    pl.cam = (p) => {
      const a = ease(p);
      return { pos: V(lerp(0, 0.5, a), lerp(2.2, 1.2, a), lerp(7.8, 5.2, a)), look: V(lerp(0, 0.3, a), lerp(2.22, 0.85, a), lerp(-0.3, -0.6, a)) };
    };
    pl.update = (dt, t, p) => {
      this.floatAll(candies, dt, t);
      this.ribbons.forEach((r) => { r.material.uniforms.uTime.value = this.calm ? 2 : t; r.material.uniforms.uShow.value = clamp(this.logoShown); });
      this.bubbles.update(dt, t, this.calm);
      scraps.forEach((s, i) => {
        const a = s.a + (this.calm ? 0 : t * 0.08);
        const cx = Math.cos(a) * s.r, cz = Math.sin(a) * s.r * 0.5 - 2.4, cy = s.y + Math.sin(t * 0.6 + i) * 0.3;
        s.pins.forEach((pi, j) => { const v = s.c.pins.get(pi); v.set(cx + (j ? 0.27 : -0.27) * Math.cos(a + 1.5), cy + Math.sin(t * 1.3 + j + i) * 0.05, cz + (j ? 0.27 : -0.27) * Math.sin(a + 1.5)); });
        s.c.step(dt, { wind: V(Math.sin(t * 0.7 + i) * 1.2, 1.6, Math.cos(t * 0.5 + i) * 1.2).multiplyScalar(this.calm ? 0 : 1), windGain: 1 });
      });
      if (this.logo && this.logoT < 0 && (this.calm || document.documentElement.classList.contains('logo-sewn'))) {
        this.logo.finish(); this.logo.group.visible = true; this.logoT = 2; document.documentElement.classList.add('logo-3d');
      }
      if (this.introPending && this.logo && this.logoT > 0.25) { this.introPending = false; this.wakeIntro(); }
      // logo: inflate in, breathe, lean to the pointer
      if (this.logo) {
        if (this.logoT >= 0) this.logoT += dt;
        this.logoShown = this.calm ? 2 : clamp((this.logoT - 0.35) * 1.4, 0, 2);
        this.logo.update(dt, t, { shown: this.logoShown, pointer: this.mouseS, calm: this.calm });
        this.logo.group.position.y = this.logoBase.y + (this.calm ? 0 : Math.sin(t * 0.8) * 0.05);
      }
      this.updateYarn(dt, t);
      this.catBubbles(dt, t);
    };
  }

  /** The opening: Bông trots in from the left, sniffs her bed and hops up; Len strolls in from the right,
   *  spots the yarn and bats it. The yarn rolls, she chases it (updateYarn), then climbs home to her tower. */
  wakeIntro() {
    const d = this.wDog, c = this.wCat, HS = this.heroScale, bed = this.wBed.position, top = this.wBed.userData.top * HS;
    const T = (ms, fn) => setTimeout(() => { if (!this.calm) fn(); }, ms);
    T(350, () => d.goTo(bed.x - 0.62, bed.z + 0.95, { onArrive: () => {
      d.sp.heading.t = d.unwrapTo(0.6); d.act('sniff');
      T(950, () => d.jumpTo(bed.x, top, bed.z, () => { d.setState('sit'); d.rest = 'sit'; d.sp.heading.t = d.unwrapTo(0.3); d.act('wiggle'); d.emote('happy', 1.4); d.autonomous = true; }));
    } }));
    T(1500, () => c.goTo(1.15, 1.25, { onArrive: () => {
      const y = this.yarn.o.position; c.lookAt(this.local(this.places.welcome, y), 1); c.emote('curious', 1);
      T(700, () => c.goTo(y.x + 0.42, y.z + 0.05, { onArrive: () => {
        c.sp.heading.t = c.unwrapTo(-Math.PI / 2); c.act('bat', { side: -1 });
        T(260, () => { this.yarn.vel.set(-1.7, 0, -0.5); c.autonomous = true; });
      } }));
    } }));
    // whatever happens (a click, a scroll), nobody stays stuck half-way
    setTimeout(() => { d.autonomous = true; c.autonomous = true; if (!this.yarn.drag && this.yarnChase <= 0 && c.groundY < 0.1) this.catHome(); }, 11000);
    emit('world:awake', 1);
  }

  /** Len watches the bubbles drifting past her tower and swats the close ones. */
  catBubbles(dt, t) {
    const cat = this.wCat, B = this.bubbles;
    if (this.calm || this.yarn.drag || this.yarnChase > 0 || cat.busy() || cat.groundY < 0.1) { this._catBub = null; return; }
    const head = cat.root.position.clone().add(V(0, 0.62, 0));
    let best = null, bd = 1.6;
    B.items.forEach((b, i) => { if (b.popping) return; const d = b.pos.distanceTo(head); if (d < bd && b.pos.y > head.y - 0.2) { bd = d; best = i; } });
    this._catBub = best;
    if (best === null) return;
    const b = B.items[best];
    if (bd < 0.72 && !cat.actions.some((a) => a.name === 'reach')) {
      const side = b.pos.x > cat.root.position.x ? 1 : -1;
      cat.act('reach', { side, onHit: () => { if (!b.popping && b.pos.distanceTo(head) < 0.95) { B.pop(best); this.onPop(b.pos); } } });
    }
  }
  onPop(localPos) {
    this.pops++;
    this.sparkles(this.local(this.places.welcome, localPos), 7);
    if (this.pops % 5 === 0) { const d = this.wDog; d.act('jump'); d.emote('happy', 2); this.hearts(this.local(this.places.welcome, d.root.position.clone().add(V(0, 1, 0))), 5); toast('Pop, pop! Bông loves bubbles.'); }
  }

  updateYarn(dt, t) {
    const Y = this.yarn, o = Y.o, cat = this.wCat, R = Y.R;
    if (!Y.drag) {
      Y.vel.multiplyScalar(Math.pow(0.35, dt));
      o.position.addScaledVector(Y.vel, dt);
      const d = Math.hypot(o.position.x, o.position.z);
      if (d > R) { const nx = o.position.x / d, nz = o.position.z / d; o.position.x = nx * R; o.position.z = nz * R; const vn = Y.vel.x * nx + Y.vel.z * nz; Y.vel.x -= 1.8 * vn * nx; Y.vel.z -= 1.8 * vn * nz; }
      o.position.y = Y.r;
    }
    const sp = Y.vel.length();
    if (sp > 0.01) { const ax = V(Y.vel.z, 0, -Y.vel.x).normalize(); o.rotateOnWorldAxis(ax, (sp * dt) / Y.r); }
    const a = Y.spoolTop, b = o.position, mid = a.clone().lerp(b, 0.5); mid.y = Math.min(a.y, b.y) - 0.05;
    if (this.places.welcome.group.visible) { this.yarnThread.geometry.dispose(); this.yarnThread.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 22, 0.012, 4); }
    const moving = Y.drag || sp > 0.25;
    const home = this.wStack.position;
    if (moving && !this.calm && !cat.busy() && !this._catHome) {
      if (cat.groundY > 0.1) { cat.jumpTo(lerp(home.x, b.x, 0.4), 0, lerp(home.z, b.z, 0.4) + 0.4, () => cat.setState('play')); cat.rest = 'idle'; }
      else {
        const d = Math.hypot(b.x - cat.root.position.x, b.z - cat.root.position.z);
        if (d > 0.5) { cat.goTo(b.x, b.z, { run: d > 1.2, onArrive: () => cat.act('bat', { side: Math.random() < 0.5 ? 1 : -1 }) }); if (cat.state !== 'play') cat.setState('play'); }
        else { cat.stop(); cat.act('bat', { side: 1 }); }
      }
      this.yarnChase = 2.5;
      if (!this.wDog.busy() && this.wDog.state !== 'curious') this.wDog.emote('curious', 1.5);
    } else if (this.yarnChase > 0) {
      this.yarnChase -= dt;
      if (this.yarnChase <= 0 && cat.groundY < 0.1) {
        cat.setState('happy', 1.5); cat.rest = 'idle'; this.hearts(this.local(this.places.welcome, cat.root.position.clone().add(V(0, 0.8, 0))), 4);
        setTimeout(() => this.catHome(), 1600);
      }
    }
    if (moving || this.yarnChase > 0) cat.lookAt(this.local(this.places.welcome, b), 1);
  }
  catHome() {
    const cat = this.wCat, h = this.wStack.position; if (this.yarn.drag || this.yarnChase > 0 || cat.groundY > 0.1) return;
    cat.goTo(h.x, h.z + 0.55, { onArrive: () => cat.jumpTo(h.x, this.wStack.userData.top, h.z, () => { cat.setState('sit'); cat.rest = 'sit'; cat.sp.heading.t = cat.unwrapTo(-0.45); if (Math.random() < 0.6) setTimeout(() => cat.act('groom'), 900); }) });
  }
  /** Bông hops off the bed, picks up a fabric scrap in her mouth, carries it home and lays it on the bed. */
  fetchCloth() {
    const d = this.wDog, pl = d.root.parent, HS = this.heroScale, bed = this.wBed.position, top = this.wBed.userData.top * HS;
    if (!this.scrap) {
      const g = new THREE.Group();
      const geo = new THREE.PlaneGeometry(0.26, 0.2, 8, 6), pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); pos.setZ(i, Math.sin(x * 14) * 0.012 + Math.cos(y * 17) * 0.008); }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, fabric('gingham-mint', { repeat: 0.6 })); m.castShadow = true; g.add(m);
      g.userData.home = V(bed.x + 1.55, 0.012, bed.z + 0.85);
      this.scrap = g;
    }
    const sc = this.scrap, home = sc.userData.home;
    pl.add(sc); sc.position.copy(home); sc.rotation.set(-Math.PI / 2, 0, 0.4); sc.scale.setScalar(HS);
    this._fetch = true; d.autonomous = false; d.stop();
    d.actions = d.actions.filter((a) => a.name !== 'jump'); d.setState('idle'); // a poke may still be mid-hop
    const done = () => { this._fetch = false; d.autonomous = true; };
    const walkTo = () => d.goTo(home.x - 0.32 * HS, home.z, { onArrive: () => {
      d.setHeading(Math.PI / 2); d.act('sniff');
      setTimeout(() => {
        // into the mouth: the scrap hangs from the jaw while she trots back
        if (d.jaw) { d.jaw.add(sc); sc.position.set(0, -0.06, 0.1); sc.rotation.set(-1.25, 0, 0); sc.scale.setScalar(0.75); }
        d.emote('happy', 1.2);
        d.goTo(bed.x - 0.2, bed.z + 0.95, { onArrive: () => d.jumpTo(bed.x, top, bed.z, () => {
          d.setState('sit'); d.rest = 'sit';
          setTimeout(() => { // put it down on the bed, a little blanket
            pl.add(sc); sc.position.set(bed.x + 0.12 * HS, top + 0.02, bed.z + 0.18 * HS); sc.rotation.set(-Math.PI / 2, 0, -0.5); sc.scale.setScalar(HS);
            this.hearts(this.local(this.places.welcome, d.root.position.clone().add(V(0, 0.9, 0))), 6); done();
          }, 700);
        }) });
      }, 800);
    } });
    if (d.groundY > 0.05) d.jumpTo(bed.x - 0.45, 0, bed.z + 0.75, walkTo); else walkTo();
    setTimeout(() => { if (this._fetch) done(); }, 15000); // never get stuck
  }
  /** Len hops back up onto her cushion tower. */
  catToCushion() {
    const c = this.wCat, st = this.wStack.position, top = this.wStack.userData.top;
    this.yarn.vel.set(0, 0, 0); this.yarnChase = 0; this._catHome = true; // the yarn settles; no more chasing on the way up
    c.autonomous = false; c.stop(); c.actions = c.actions.filter((a) => a.name !== 'jump'); c.setState('idle');
    const home = () => { c.setState('sit'); c.rest = 'sit'; c.setHeading(-0.45); c.emote('happy', 1.2); c.autonomous = true; this._catHome = false; };
    c.goTo(st.x - 0.25, st.z + 0.6, { onArrive: () => c.jumpTo(st.x, top, st.z, home) });
    setTimeout(() => { this._catHome = false; }, 9000);
  }

  tossYarn() {
    const Y = this.yarn; const a = Math.random() * TAU;
    Y.vel.set(Math.cos(a) * 3.0, 0, Math.sin(a) * 2.2 + 1);
    if (this.wCat.groundY > 0.1 && !this.calm) this.wCat.jumpTo(this.wStack.position.x - 0.3, 0, this.wStack.position.z + 0.7, () => this.wCat.setState('play'));
  }

  /* ================================================================ */
  /* 02 FORGOTTEN FABRIC — a wardrobe on a cloud, floating clothes      */
  /* ================================================================ */
  buildFabric() {
    const pl = this.place('fabric'), g = pl.group;
    this.rug(g, 11, 7, { base: '#8C99B8', border: '#34406A', line: '#C9D3EA', edge: '#F6C34D' }, { x: 0.4, z: -0.2, seed: 2, shadow: 0.3 });
    const wd = P.wardrobe(); wd.position.set(-2.2, 0, -1.4); wd.rotation.y = 0.35; g.add(wd);
    const bk = P.basket({ r: 0.7, h: 0.45 }); bk.position.set(0.2, 0, 0.9); g.add(bk);
    const drift = [];
    // flying clothes (Verlet cloth, pinned at the shoulders)
    const ids = ['tee-peach', 'tee-mint', 'tee-butter', 'denim', 'scraps', 'gingham-lilac', 'dots-pink', 'flannel'];
    const count = this.mobile ? 5 : 8;
    this.clothes = [];
    for (let i = 0; i < count; i++) {
      const tee = ids[i].startsWith('tee');
      const c = new Cloth({ w: tee ? 0.9 : 0.75, h: tee ? 0.9 : 0.7, nx: this.mobile ? 8 : 11, ny: this.mobile ? 8 : 11, material: fabric(ids[i]), stiffness: ids[i] === 'denim' ? 1 : 0.85, gravity: 2.2, mass: ids[i] === 'denim' ? 1.6 : 1 });
      const pins = c.corners(); pins.forEach((k) => c.pin(k));
      g.add(c.mesh);
      this.clothes.push({ c, pins, i, home: V(-2.2 + (i % 4 - 1.5) * 0.4, 2.6, -1.3), a0: (i / count) * TAU });
    }
    // the cold dog in the rain
    const slab = P.slab(); slab.position.set(3, 0, -0.6); g.add(slab);
    const dog = this.addCreature(pl, new Dog()); dog.setPos(3, 0.16, -0.6); dog.setHeading(-0.6); dog.setState('lie'); dog.rest = 'lie'; dog.autonomous = false;
    const cat = this.addCreature(pl, new Cat()); cat.setPos(-2.05, 0.06, -1.15); cat.setHeading(0.4); cat.autonomous = false;
    // rain: thin glassy streaks (instanced, so they have real thickness, unlike 1-px lines), slanted by the wind
    const rainN = this.mobile ? 300 : 760, WIND = 0.2;
    // each drop is a tapered streak (thin head, fuller tail); drops right in front of the lens are hidden,
    // because up close a streak only reads as a white plank
    const rain = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0018, 0.0068, 1, 4, 1, true), new THREE.MeshBasicMaterial({ color: '#EAF2FF', transparent: true, opacity: 0.8, depthWrite: false, fog: false }), rainN);
    rain.frustumCulled = false; g.add(rain);
    const drops = Array.from({ length: rainN }, () => ({ x: 2.2 + (Math.random() - 0.5) * 8.5, y: Math.random() * 5.2, z: -0.6 + (Math.random() - 0.5) * 5, s: 8 + Math.random() * 3, l: 0.38 + Math.random() * 0.3 }));
    const splN = 110, spl = new THREE.InstancedMesh(new THREE.RingGeometry(0.6, 1, 16), new THREE.MeshBasicMaterial({ color: '#F2F8FF', transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }), splN);
    spl.frustumCulled = false; g.add(spl);
    const splash = Array.from({ length: splN }, () => ({ t: 1, x: 0, y: 0, z: 0 })); let splI = 0;
    const rq = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), WIND), fq = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2), rm = new THREE.Matrix4(), rs = V(), rpv = V();
    const onSlab = (x, z) => Math.abs(x - 3) < 0.9 && Math.abs(z + 0.6) < 0.6;
    const rainCloud = new THREE.Group(); // the storm clouds are sewn into the 2D backdrop
    // the yellow thread that connects basket and dog
    const thCurve = new THREE.CatmullRomCurve3([V(0.2, 0.5, 0.9), V(0.9, 1.6, 0.8), V(1.8, 1.4, 0.2), V(2.5, 0.9, -0.2), V(2.95, 0.6, -0.45)]);
    const thread = new THREE.Mesh(new THREE.TubeGeometry(thCurve, 120, 0.03, 8), flossMat(thCurve.getLength(), 0.03)); thread.castShadow = true; g.add(thread); // the Thread of Love
    const needle = P.M(new THREE.CylinderGeometry(0.02, 0.004, 0.36, 8), clay('#E8EEF6', { metal: 0.8, rough: 0.2 }), [0, 0, 0]); g.add(needle);
    const idxCount = thread.geometry.index.count;
    const sparkle = P.star('#F6D98A', 0.12); sparkle.material = glossy('#F6D98A', { emissive: '#F6C34D', ei: 0.6 }); g.add(sparkle);
    const tmp = V(), tmp2 = V();

    pl.cam = (p) => {
      const a1 = ease(seg(p, 0, 0.3)), a2 = ease(seg(p, 0.29, 0.42)), a3 = ease(seg(p, 0.63, 0.78));
      const pos = V(lerp(-0.6, 0.5, a1), lerp(2.6, 2.4, a1), lerp(6.2, 6.6, a1));
      pos.lerp(V(6.0, 1.9, 2.6), a2); pos.lerp(V(1.0, 3.3, 7.6), a3);
      const look = V(-1.6, 1.8, -1.2).lerp(V(2.6, 0.7, -0.6), a2).lerp(V(1.0, 0.9, 0), a3);
      return { pos, look };
    };
    pl.update = (dt, t, p) => {
      const open = ease(seg(p, 0.04, 0.2));
      wd.userData.doors[0].rotation.y = -open * 1.9; wd.userData.doors[1].rotation.y = open * 1.9;
      const peek = seg(p, 0.08, 0.2);
      if (p < 0.3) { cat.placeAt(lerp(-2.05, -1.75, peek), 0.06, lerp(-1.15, -0.55, peek), 0.4); if (cat.state !== 'curious' && peek > 0.5) cat.setState('curious'); }
      else { cat.placeAt(-1.6, 0, -0.1, 0.9); cat.setState(p > 0.66 ? 'happy' : 'sit'); }
      cat.lookAt(p < 0.33 ? this.camera.position : p < 0.66 ? this.local(pl, V(3, 0.5, -0.6)) : this.local(pl, V(1.2, 1.4, 0.4)), 1);
      const swirl = seg(p, 0.12, 0.34), settle = ease(seg(p, 0.66, 0.9));
      this.clothes.forEach((cl, i) => {
        const k = clamp(swirl * 1.4 - i * 0.05);
        const ang = cl.a0 + t * 0.4 + k * 1.2;
        const orbit = V(Math.cos(ang) * (1.2 + (i % 3) * 0.35) - 1.2, 2.3 + Math.sin(t * 0.7 + i) * 0.5 + (i % 2) * 0.7, Math.sin(ang) * 1.0 - 0.4);
        const start = cl.home.clone(); start.y = 2.4 + Math.sin(i) * 0.1;
        const basketPos = V(0.2 + Math.cos(i * 2.4) * 0.25, 0.55 + i * 0.03, 0.9 + Math.sin(i * 2.4) * 0.22);
        const target = start.lerp(orbit, ease(k)).lerp(basketPos, settle);
        const half = 0.4 * (1 - settle * 0.4);
        const dir = V(Math.cos(ang + 1.57), 0, Math.sin(ang + 1.57)).normalize();
        cl.pins.forEach((pi, j) => {
          const off = (j ? 1 : -1) * half, pv = cl.c.pins.get(pi);
          const gx = target.x + dir.x * off, gy = target.y + Math.sin(t * 2 + i + j) * 0.05 * (1 - settle), gz = target.z + dir.z * off;
          const f = this.calm ? 1 : clamp(dt * 5);
          pv.set(lerp(pv.x, gx, f), lerp(pv.y, gy, f), lerp(pv.z, gz, f));
        });
        const wind = V(Math.sin(t * 0.8 + i) * 2.5, 1.4 * (1 - settle), Math.cos(t * 0.7 + i) * 2.5).multiplyScalar(this.calm ? 0 : 1 - settle * 0.8);
        if (settle > 0) {
          if (!cl.fold) { cl.fold = new Float32Array(cl.c.n * 3); const r = cl.c.rest; for (let q = 0; q < cl.c.n; q++) { const rx = r[q * 3], ry = r[q * 3 + 1]; cl.fold[q * 3] = basketPos.x + rx * 0.42; cl.fold[q * 3 + 1] = basketPos.y + 0.02 + Math.abs(Math.sin(rx * 9 + ry * 7)) * 0.05; cl.fold[q * 3 + 2] = basketPos.z + ry * 0.42; } }
          cl.c.setTarget(cl.fold, settle * settle * 0.35);
        } else cl.c.setTarget(null, 0);
        cl.c.step(dt, { wind, windGain: 1, floor: settle > 0.5 ? 0.3 : -5 });
      });
      const raining = p > 0.28 && p < 0.72;
      this.storm = bell(seg(p, 0.24, 0.76)) > 0.01 ? Math.min(1, bell(seg(p, 0.24, 0.76)) * 1.6) : 0; // frame() darkens the sky with this
      rain.visible = raining; spl.visible = raining && !this.calm; rainCloud.visible = p > 0.25 && p < 0.75;
      if (raining) {
        const camL = tmp.copy(this.camera.position).sub(g.position);
        for (let i = 0; i < rainN; i++) {
          const d = drops[i];
          if (!this.calm) { d.y -= d.s * dt; d.x -= d.s * dt * Math.tan(WIND); }
          const floor = onSlab(d.x, d.z) ? 0.17 : 0.02;
          if (d.y < floor) {
            const S2 = splash[splI = (splI + 1) % splN]; if (i % 2 === 0) { S2.t = 0; S2.x = d.x; S2.y = floor + 0.005; S2.z = d.z; }
            d.y = 4.8 + Math.random() * 0.5; d.x = 2.2 + (Math.random() - 0.5) * 8.5 + 0.8;
          }
          rpv.set(d.x, d.y + d.l / 2, d.z);
          const near = clamp((rpv.distanceTo(camL) - 2.2) / 1.2); // fade out (shrink) inside ~3 m of the camera
          rs.set(near, d.l * Math.max(near, 0.001), near);
          rain.setMatrixAt(i, rm.compose(rpv, rq, rs));
        }
        rain.instanceMatrix.needsUpdate = true;
        for (let i = 0; i < splN; i++) {
          const S2 = splash[i]; if (S2.t < 1) S2.t += dt / 0.35;
          const k = S2.t < 1 ? 0.02 + S2.t * 0.09 : 0;
          rpv.set(S2.x, S2.y, S2.z); rs.set(k, k, k);
          spl.setMatrixAt(i, rm.compose(rpv, fq, rs));
        }
        spl.instanceMatrix.needsUpdate = true;
      }
      const cold = p > 0.3 && p < 0.72;
      dog.shiver = cold && !this.calm ? 1 : 0;
      dog.mod = cold ? { perk: -0.8, tailLift: -0.5, eye: 0.55, wag: 0 } : null;
      if (cold) dog.setState('lie');
      else if (p >= 0.72) dog.setState(p > 0.85 ? 'happy' : 'sit');
      else dog.setState('lie');
      dog.lookAt(p >= 0.72 ? this.local(pl, V(1.5, 1.3, 0.3)) : this.camera.position, p >= 0.72 ? 1 : 0.3);
      const draw = ease(seg(p, 0.7, 0.95));
      thread.geometry.setDrawRange(0, Math.floor(idxCount * draw / 3) * 3);
      thread.visible = draw > 0.001;
      thCurve.getPointAt(Math.max(0.001, draw), tmp); thCurve.getTangentAt(Math.max(0.001, draw), tmp2);
      needle.position.copy(tmp); needle.quaternion.setFromUnitVectors(V(0, -1, 0), tmp2.normalize()); needle.visible = draw > 0.001 && draw < 0.999;
      sparkle.position.copy(tmp).add(V(0, 0.25, 0)); sparkle.rotation.y += dt * 3; sparkle.visible = draw > 0.01;
      if (draw > 0.98 && !this._fabricHeart) { this._fabricHeart = true; this.hearts(this.local(pl, V(3, 1.2, -0.6)), 5); }
      if (draw < 0.5) this._fabricHeart = false;
    };
  }

  /* ================================================================ */
  /* 03 LITTLE WORKSHOP — a candy-coloured felt room on a cloud         */
  /* ================================================================ */
  buildWorkshop() {
    const pl = this.place('workshop'), g = pl.group;
    this.rug(g, 14.5, 8.4, { base: '#F3D9BE', border: '#B0325F', line: '#FFFFFF', edge: '#24487C' }, { z: -0.8, seed: 3, quilt: 6, dots: 18 });
    const shelf = (x, y) => { g.add(P.M(P.rbox(3, 0.12, 0.6, 0.04), fabric('wood'), [x, y, -4.9])); };
    shelf(-4.5, 3.2); shelf(-4.5, 2.1); shelf(4.6, 3.6);
    const spCols = ['#F278A0', '#F6C34D', '#81BE88', '#56B7E8', '#F7B6CB', '#BFE3C2'];
    for (let i = 0; i < 6; i++) { const s = P.spool({ h: 0.42, r: 0.14, color: spCols[i] }); s.position.set(-5.6 + i * 0.45, 3.26, -4.9); g.add(s); }
    for (let i = 0; i < 5; i++) { const s = P.spool({ h: 0.42, r: 0.14, color: spCols[(i + 2) % 6] }); s.position.set(-5.4 + i * 0.5, 2.16, -4.9); g.add(s); }
    const tableTop = 1.2;
    g.add(P.M(P.rbox(11, 0.18, 2.6, 0.08), fabric('wood'), [0, tableTop - 0.09, -1.6]));
    [[-5.2, -2.7], [5.2, -2.7], [-5.2, -0.5], [5.2, -0.5]].forEach(([x, z]) => g.add(P.M(P.rbox(0.22, tableTop - 0.18, 0.22, 0.06), clay('#F7B6CB'), [x, (tableTop - 0.18) / 2, z])));
    // a stage spotlight that slides to the station of the step you are reading; the rest of the room dims (frame())
    const spot = new THREE.SpotLight('#FFF1D6', this.mobile ? 11 : 14, 16, 0.3, 0.5, 1.1); spot.position.set(0, 7, 0.8); g.add(spot, spot.target);
    const beamCv = document.createElement('canvas'); beamCv.width = 4; beamCv.height = 128; { const bg = beamCv.getContext('2d'), gr = bg.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#fff'); gr.addColorStop(0.55, '#888'); gr.addColorStop(1, '#222'); bg.fillStyle = gr; bg.fillRect(0, 0, 4, 128); }
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#FFE6A8', alphaMap: new THREE.CanvasTexture(beamCv), transparent: true, opacity: this.mobile ? 0.11 : 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    beam.geometry.translate(0, -0.5, 0); g.add(beam); // apex at the lamp, opening downwards
    const lampHead = P.M(new THREE.CylinderGeometry(0.16, 0.26, 0.3, 20), clay('#2E2440', { coat: 0.4 }), [0, 0, 0]); g.add(lampHead);
    const lampGlow = P.M(new THREE.CircleGeometry(0.24, 24), new THREE.MeshBasicMaterial({ color: '#FFF4C8', toneMapped: false }), [0, 0, 0], [1, 1, 1], [Math.PI / 2, 0, 0], false); g.add(lampGlow);
    const SX = [-4.4, -2.6, -0.8, 1.0, 2.8, 4.5];
    const T = tableTop;
    const bkt = P.basket({ r: 0.6, h: 0.45 }); bkt.position.set(SX[0], 0, 0.2); g.add(bkt);
    const pieceIds = ['tee-peach', 'denim', 'gingham-mint', 'dots-pink', 'flannel', 'stripe-butter', 'tee-mint', 'gingham-lilac', 'scraps'];
    const pieces = pieceIds.map((id, i) => { const m = P.M(P.rbox(0.42, 0.04, 0.42, 0.02), fabric(id, { repeat: 0.5 }), [0, 0, 0]); g.add(m); return { m, i, id }; });
    const piles = [V(SX[1] - 0.5, T, -1.4), V(SX[1] + 0.05, T, -1.9), V(SX[1] + 0.6, T, -1.3)];
    const tb = P.tub(); tb.position.set(SX[2] - 0.2, 0, 0.3); g.add(tb);
    const suds = { mesh: { visible: false } }; // soap foam sits on the water instead (see foam)
    const foam = Array.from({ length: 10 }, (_, i) => { const m = P.M(P.SPH, clay('#FFFFFF', { sheen: 1, rough: 0.9 }), [SX[2] - 0.2 + Math.cos(i * 2.1) * 0.4, tb.userData.waterY + 0.04, 0.3 + Math.sin(i * 2.1) * 0.28], [0.11, 0.06, 0.11], [0, 0, 0], false); g.add(m); return m; });
    const dripN = 24, drips = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), clay('#5FB8F0', { coat: 1, rough: 0.1 }), dripN); drips.frustumCulled = false; g.add(drips);
    const drip = Array.from({ length: dripN }, (_, i) => ({ c: i % 3, y: Math.random(), x: (Math.random() - 0.5) * 0.5 }));
    const lineA = V(SX[2] - 1.15, 2.6, 0.05), lineB = V(SX[2] + 1.3, 2.65, 0.05);
    g.add(P.M(new THREE.TubeGeometry(new THREE.LineCurve3(lineA, lineB), 4, 0.015, 4), clay('#FFFFFF')));
    [lineA, lineB].forEach((v) => g.add(P.M(new THREE.CylinderGeometry(0.05, 0.06, v.y, 8), clay('#FFFFFF'), [v.x, v.y / 2, v.z])));
    const washIds = ['tee-peach', 'gingham-mint', 'denim'];
    this.lineCloths = washIds.map((id, i) => {
      const c = new Cloth({ w: 0.7, h: 0.7, nx: 8, ny: 8, material: fabric(id), gravity: 3, stiffness: 0.9, mass: id === 'denim' ? 1.5 : 1 });
      const x = lerp(lineA.x, lineB.x, 0.2 + i * 0.3) - 0.35, y = lerp(lineA.y, lineB.y, 0.2 + i * 0.3);
      c.teleport(x + 0.35, y, lineA.z);
      c.topRow().forEach((k) => c.pin(k));
      g.add(c.mesh);
      const pegs = [0, 1].map((j) => { const pg = P.M(P.rbox(0.05, 0.14, 0.06, 0.015), clay(['#B0325F', '#C9971A', '#2D6A3F'][i]), [x + 0.1 + j * 0.5, y - 0.02, lineA.z + 0.02]); g.add(pg); return pg; });
      // the same fabric as a wet square: first it swirls in the basin, then it flies up to its pegs
      const wet = P.M(P.rbox(0.5, 0.03, 0.5, 0.012), fabric(id, { repeat: 0.6 }), [0, 0, 0]); g.add(wet);
      return { c, pegs, wet, hang: V(x + 0.35, y - 0.3, lineA.z) };
    });
    g.add(P.M(P.rbox(1.6, 0.03, 1.2, 0.01), fabric('grid'), [SX[3], T + 0.015, -1.5]));
    const tape = P.tapeMeasure(); tape.position.set(SX[3] - 0.95, T, -0.75); g.add(tape);
    const sc = P.scissors(); sc.position.set(SX[3], T + 0.07, -1.5); g.add(sc);
    const quads = [0, 1, 2, 3].map((k) => { const m = P.M(P.rbox(0.48, 0.03, 0.48, 0.01), fabric('flannel', { repeat: 0.5 }), [SX[3] + (k % 2 ? 0.25 : -0.25), T + 0.04, -1.5 + (k > 1 ? 0.25 : -0.25)]); g.add(m); return m; });
    const sm = P.sewingMachine(); sm.position.set(SX[4], T, -1.8); g.add(sm);
    const sewCloth = P.M(P.rbox(1.0, 0.02, 0.5, 0.01), fabric('gingham-lilac', { repeat: 0.7 }), [SX[4] - 0.55, T + 0.23, -1.75]); g.add(sewCloth);
    const stitchN = 28, stitches = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.012, 0.012), clay('#F278A0'), stitchN); g.add(stitches);
    const m4 = new THREE.Matrix4();
    const bd = P.bed({ r: 0.62, rim: 'gingham-mint', cushion: 'cotton' }); bd.position.set(SX[5], T, -1.4); bd.rotation.y = -0.12; g.add(bd);
    const cottonBag = P.M(P.SPH, clay('#FFFFFF', { sheen: 1, rough: 1 }), [SX[5] + 0.9, T + 0.35, -2.2], [0.4, 0.35, 0.4]); g.add(cottonBag);
    const puffs = Array.from({ length: 9 }, () => { const m = P.M(P.SPH, clay('#FFFFFF', { sheen: 1, rough: 1 }), [0, 0, 0], [0.12, 0.1, 0.12]); g.add(m); return m; });
    const cat = this.addCreature(pl, new Cat()); cat.setPos(-4.8, 2.16, -4.75); cat.setHeading(0.2); cat.autonomous = false;
    const dog = this.addCreature(pl, new Dog()); dog.autonomous = false; dog.setHeading(-2.4); dog.setState('sleep'); dog.rest = 'sleep';
    const dogBed = P.bed({ r: 0.7, rim: 'dots-pink', cushion: 'flannel' }); dogBed.position.set(5.6, 0, 1.3); dogBed.rotation.y = 0.2; g.add(dogBed); dog.setPos(5.6, dogBed.userData.top, 1.3);

    // one clear shot per station: the camera holds on a station while you read its step, then glides on
    const ST = [[SX[0], 0.8, 0.2], [SX[1], T + 0.2, -1.6], [SX[2] - 0.05, 1.3, 0.15], [SX[3], T + 0.1, -1.4], [SX[4], T + 0.35, -1.75], [SX[5], T + 0.25, -1.4]];
    const spotAt = (p) => { // the station in the light: same hold-then-glide timing as the camera
      const f = clamp(p * 6 - 0.5, 0, 5), i = Math.floor(f), u = ease(clamp((f - i - 0.35) / 0.65));
      const A = ST[i], B = ST[Math.min(5, i + 1)];
      return V(lerp(A[0], B[0], u), lerp(A[1], B[1], u), lerp(A[2], B[2], u));
    };
    pl.cam = (p) => {
      const f = clamp(p * 6 - 0.5, 0, 5), i = Math.floor(f), r = f - i;
      const u = ease(clamp((r - 0.35) / 0.65)); // hold for the first third of each step
      const A = ST[i], B = ST[Math.min(5, i + 1)];
      const lx = lerp(A[0], B[0], u), ly = lerp(A[1], B[1], u), lz = lerp(A[2], B[2], u);
      const lift = Math.sin(u * Math.PI) * 0.3;
      return { pos: V(lx + 0.75, ly + 2.05 + lift, lz + 4.5), look: V(lx, ly, lz) };
    };
    pl.update = (dt, t, p) => {
      const sv = Math.min(1, Math.abs(this.scrollV) / 1500);
      const tg = spotAt(p), top = V(tg.x + 0.6, 6.6, tg.z + 1.4);
      spot.position.copy(top); spot.target.position.copy(tg);
      const len = top.distanceTo(tg) + 0.2, rad = Math.tan(spot.angle) * len * 0.9;
      beam.position.copy(top); beam.scale.set(rad, len, rad); beam.quaternion.setFromUnitVectors(V(0, -1, 0), tg.clone().sub(top).normalize());
      lampHead.position.copy(top); lampHead.quaternion.copy(beam.quaternion); lampGlow.position.copy(top).add(tg.clone().sub(top).normalize().multiplyScalar(0.16)); lampGlow.quaternion.setFromUnitVectors(V(0, 0, 1), tg.clone().sub(top).normalize());
      const collect = seg(p, 0.0, 0.15), sort = seg(p, 0.18, 0.32);
      pieces.forEach((pc, i) => {
        const k = clamp(collect * 1.6 - i * 0.07);
        const from = V(SX[0] + Math.sin(i * 2) * 0.4, 4.2 + i * 0.12, 0.2 + Math.cos(i) * 0.3);
        const inB = V(SX[0] + Math.cos(i * 2.4) * 0.22, 0.12 + i * 0.045, 0.2 + Math.sin(i * 2.4) * 0.2);
        const pos = from.clone().lerp(inB, k * k);
        const ks = ease(clamp(sort * 1.5 - i * 0.05));
        const pile = piles[i % 3].clone().add(V(0, 0.03 + Math.floor(i / 3) * 0.045, 0));
        if (ks > 0) { pos.copy(inB).lerp(pile, ks); pos.y += Math.sin(ks * Math.PI) * 1.4; }
        pc.m.position.copy(pos);
        pc.m.rotation.set((1 - k) * (t * 2 + i) * (k < 1 ? 1 : 0) + (ks > 0 && ks < 1 ? ks * TAU : 0), i * 0.7 * (1 - ks), Math.sin(i) * 0.2 * (1 - ks));
        pc.m.visible = p < 0.5;
      });
      // wash (0.33 → 0.43): the three pieces drop into the basin and swirl in soapy water
      // dry  (0.43 → 0.5):  one by one they fly up to the line, pegs on, and drip dry
      const wash = seg(p, 0.33, 0.43), dry = seg(p, 0.43, 0.5), wet = p > 0.33 && p < 0.62;
      const wy = tb.userData.waterY, bx = SX[2] - 0.2;
      tb.userData.water.position.y = wy + (this.calm || wash <= 0 || wash >= 1 ? 0 : Math.sin(t * 7) * 0.012);
      foam.forEach((f, i) => { f.visible = wash > 0 && dry < 0.5; f.scale.setScalar(0.06 + 0.06 * Math.min(1, wash * 3) * (1 + Math.sin(t * 3 + i) * 0.15)); f.scale.y *= 0.55; });
      this.lineCloths.forEach((lc, i) => {
        const kd = clamp(dry * 1.7 - i * 0.3); // this piece's flight to the line
        const a = (this.calm ? 0 : t * 2.2) + i * 2.1, swirl = V(bx + Math.cos(a) * 0.32, wy + 0.03 + Math.sin(t * 5 + i) * 0.015, 0.3 + Math.sin(a) * 0.22);
        const drop = ease(clamp(wash * 3 - i * 0.25));
        const from = V(bx + (i - 1) * 0.4, 2.4, 0.3);
        const pos = drop < 1 ? from.clone().lerp(swirl, drop) : swirl.clone();
        if (kd > 0) { pos.copy(swirl).lerp(lc.hang, ease(kd)); pos.y += Math.sin(kd * Math.PI) * 0.9; }
        lc.wet.position.copy(pos);
        lc.wet.rotation.set(kd > 0 ? -kd * Math.PI / 2 : 0, a * 0.5, Math.sin(t * 4 + i) * 0.1 * (1 - kd));
        lc.wet.visible = wash > 0 && kd < 1;
        const hung = kd >= 1 || p >= 0.5;
        lc.c.mesh.visible = hung; lc.pegs.forEach((pg) => (pg.visible = hung));
        lc.c.step(dt, { wind: V(Math.sin(t * 0.9 + i) * 2 + 1.5, 0, 2.5 + Math.sin(t * 1.4 + i) * 2).multiplyScalar(this.calm ? 0 : 1), floor: T });
      });
      // drips fall from the wet cloth for a while after it is hung
      drips.visible = wet && dry > 0.3;
      if (drips.visible) {
        for (let i = 0; i < dripN; i++) { const d = drip[i], lc = this.lineCloths[d.c]; if (!this.calm) d.y += dt * 1.6; if (d.y > 1) { d.y = 0; d.x = (Math.random() - 0.5) * 0.5; }
          m4.makeTranslation(lc.hang.x + d.x, lc.hang.y - 0.4 - d.y * (lc.hang.y - 0.45), lc.hang.z); drips.setMatrixAt(i, m4); }
        drips.instanceMatrix.needsUpdate = true;
      }
      const cut = seg(p, 0.5, 0.66);
      tape.userData.tape.scale.x = 0.05 + ease(seg(cut, 0, 0.35)) * 1.6; tape.userData.tape.position.x = tape.userData.tape.scale.x / 2;
      const sk = seg(cut, 0.35, 0.8);
      sc.position.set(SX[3] - 0.7 + sk * 1.4, T + 0.07, sk < 0.5 ? -1.5 : lerp(-2.2, -0.8, (sk - 0.5) * 2));
      sc.rotation.y = sk < 0.5 ? Math.PI / 2 : 0;
      const snip = Math.abs(Math.sin(t * 14)) * (sk > 0 && sk < 1 ? 0.35 : 0.08);
      sc.userData.a.rotation.y = snip; sc.userData.b.rotation.y = -snip;
      const split = ease(seg(cut, 0.75, 1));
      quads.forEach((q, k) => { q.position.x = SX[3] + (k % 2 ? 1 : -1) * (0.25 + split * 0.12); q.position.z = -1.5 + (k > 1 ? 1 : -1) * (0.25 + split * 0.12); q.rotation.y = split * (k - 1.5) * 0.15; });
      const sew = seg(p, 0.66, 0.83);
      const speed = (sew > 0 && sew < 1 ? 0.25 : 0) + sv * 3;
      this._needle = (this._needle || 0) + dt * (4 + speed * 30) * (sew > 0 && sew < 1 ? 1 : 0.1);
      sm.userData.needleBar.position.y = 0.6 + Math.sin(this._needle) * 0.06;
      sm.userData.wheel.rotation.x = this._needle;
      sewCloth.position.x = SX[4] - 0.75 + sew * 0.6;
      const shown = Math.floor(sew * stitchN);
      for (let i = 0; i < stitchN; i++) { m4.makeTranslation(i < shown ? SX[4] - 0.55 - (shown - i) * 0.03 + sew * 0.6 - 0.25 : 0, i < shown ? T + 0.245 : -50, -1.75); stitches.setMatrixAt(i, m4); }
      stitches.instanceMatrix.needsUpdate = true;
      const fill = seg(p, 0.83, 1);
      puffs.forEach((pf, i) => { const k = clamp(fill * 1.8 - i * 0.08); const a = V(SX[5] + 0.9, T + 0.45, -2.2), b = V(SX[5] + Math.cos(i) * 0.25, T + 0.25, -1.4 + Math.sin(i) * 0.2); pf.position.copy(a.lerp(b, k)); pf.position.y += Math.sin(k * Math.PI) * 0.7; pf.visible = k > 0 && k < 1; });
      const puff = ease(fill);
      bd.userData.setFill(puff * (1 + (this.calm ? 0 : Math.sin(t * 6) * 0.015)));
      const cs = [[-4.8, 2.16, -4.75], [SX[1] + 0.2, T, -2.3], [SX[2] + 1.0, T, -2.0], [SX[3] - 0.6, T, -0.45], [SX[4] - 0.4, T, -1.15], [SX[5], bd.userData.top + T - 0.02, -1.4]];
      const cf = clamp(p * 6 - 0.3, 0, 5), ci = Math.floor(cf), cu = clamp((cf - ci - 0.55) / 0.45);
      const A = cs[ci], B = cs[Math.min(5, ci + 1)];
      const hop = Math.abs(A[1] - B[1]) > 0.2 ? Math.sin(cu * Math.PI) * 0.6 : 0;
      const still = cu <= 0 || cu >= 1;
      cat.placeAt(lerp(A[0], B[0], cu), lerp(A[1], B[1], ease(cu)) + hop, lerp(A[2], B[2], cu), still ? [0.2, 0.3, 0.5, -0.9, 0.4, 0.5][Math.min(5, cu >= 1 ? ci + 1 : ci)] : undefined);
      if (still) {
        cat.speed *= 0.8;
        const st = ci === 5 && fill > 0.6 ? 'sleep' : ci === 0 ? 'sit' : ci === 3 ? 'play' : 'curious';
        if (cat.state !== st) cat.setState(st);
        if (ci === 3 && Math.random() < dt * 1.5) cat.act('bat', { side: 1 });
        if (ci === 2 && wash > 0 && wash < 1 && Math.random() < dt * 1.2) cat.act('reach', { side: 1 });
        cat.lookAt(ci === 4 ? this.local(pl, V(SX[4] - 0.55, T + 0.4, -1.75)) : ci === 3 ? this.local(pl, tape.position.clone().add(V(tape.userData.tape.scale.x, 0, 0))) : ci === 2 ? this.local(pl, V(SX[2] - 0.2, 1.4, 0.3)) : this.camera.position, 1);
      }
    };
  }

  /* ================================================================ */
  /* 04 A BED COMES TO LIFE — patches join, cotton fills, Bông settles  */
  /* ================================================================ */
  buildBed() {
    const pl = this.place('bed'), g = pl.group;
    this.rug(g, 12.5, 9.5, { base: '#A9DBA2', border: '#2D6A3F', line: '#FFFFFF', edge: '#F6C34D' }, { seed: 4, quilt: 5, dots: 20,
      extra: (K, W, H) => K.rect(W * 0.38, H * 0.37, W * 0.24, H * 0.26, '#FFF6E6', { r: 18, angle: 0.4, outlineCol: '#C9A27A' }) });
    const fpts = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * (0.08 + i / 12 * 0.84); fpts.push(V(Math.cos(a) * 5.6, 0, -Math.sin(a) * 4.2 + 0.6)); }
    const fc = P.fence(fpts, { color: '#FFFFFF', h: 0.72 }); g.add(fc); // Len walks along it
    const bd = P.patchBed({ r: 0.78 }); g.add(bd);
    const Q = bd.userData.quarters, BW = bd.userData.w, BD = bd.userData.d;
    // a little cotton cloud that rains fluff into the bed
    const cottonCloud = S.cloud3d({ w: 1.8, h: 0.8, seed: 61, material: this.mats.cloud, puffs: 9 }); g.add(cottonCloud);
    const fluff = Array.from({ length: 14 }, () => { const m = P.M(P.SPH, clay('#FFFFFF', { sheen: 1, rough: 1 }), [0, 0, 0], [0.11, 0.09, 0.11]); g.add(m); return m; });
    const seams = Q.map((q) => { const s = P.M(P.rectFrame(0.34, 0.26, 0.035), glow('#F6D98A', 1.4).clone(), [0, 0, 0], [1, 1, 1], [-Math.PI / 2, 0, 0], false); s.material.side = THREE.DoubleSide; s.material.transparent = true; g.add(s); return s; });
    const dog = this.addCreature(pl, new Dog()); dog.autonomous = false;
    const cat = this.addCreature(pl, new Cat()); cat.autonomous = false;
    const runPath = new THREE.CatmullRomCurve3([V(-5.6, 0, 3.0), V(-3.6, 0, 2.6), V(-1.6, 0, 1.7), V(-1.15, 0, 0.55)]);
    const circle = (u) => { const a = Math.PI * 0.75 + u * TAU; return V(Math.cos(a) * 1.25, 0, Math.sin(a) * 1.25); };
    const fenceCurve = fc.userData.curve;
    const pawsMat = new THREE.MeshBasicMaterial({ color: '#4CA86A', transparent: true, opacity: 0.32, depthWrite: false });
    const pawPrints = new THREE.InstancedMesh(P.pawGeometry(), pawsMat, 40); pawPrints.count = 0; g.add(pawPrints);
    this.bedState = { slept: false, joined: false };
    const tmp = V();

    pl.cam = (p) => {
      const a = ease(seg(p, 0, 0.34)), b = seg(p, 0.34, 0.7), c = ease(seg(p, 0.7, 1));
      const ang = lerp(0.2, -0.55, ease(b)) + c * 0.25;
      const r = lerp(lerp(7.0, 7.4, a), 4.6, c);
      return { pos: V(Math.sin(ang) * r, lerp(lerp(3.2, 3.4, a), 2.5, c), Math.cos(ang) * r), look: V(0, lerp(lerp(1.5, 0.7, a), 0.35, c), 0) };
    };
    pl.update = (dt, t, p) => {
      // 1) four patches fly in and join (0 → 0.2)
      let joined = true;
      Q.forEach((q, i) => {
        const k = ease(seg(p, 0.02 + i * 0.03, 0.12 + i * 0.03)); if (k < 1) joined = false;
        const dir = V(Math.cos(q.a), 0, -Math.sin(q.a));
        q.pivot.position.set(dir.x * (1 - k) * 3.4, (1 - k) * 2.6 + Math.sin(k * Math.PI) * 0.5, dir.z * (1 - k) * 3.4);
        q.pivot.rotation.set((1 - k) * 2.2, (1 - k) * 3.0 * (i % 2 ? 1 : -1), (1 - k) * 1.2);
        q.pivot.visible = (p > 0.005 + i * 0.03 || k > 0) && p < 0.2;
      });
      seams.forEach((s, i) => { const k = seg(p, 0.15, 0.24); s.position.set(i === 0 ? BW / 4 : i === 2 ? -BW / 4 : 0, 0.06, i === 1 ? -BD / 4 : i === 3 ? BD / 4 : 0); s.scale.setScalar(0.4 + k * 1.8); s.material.opacity = bell(k); s.visible = k > 0 && k < 1; });
      if (joined && !this.bedState.joined && p < 0.3) { this.bedState.joined = true; this.sparkles(this.local(pl, V(0, 0.5, 0)), 10); }
      if (p < 0.1) this.bedState.joined = false;
      // 2) the cotton cloud fills it (0.2 → 0.34): flat → puffy
      const fill = ease(seg(p, 0.2, 0.34));
      cottonCloud.position.set(0, 3.4 + (1 - bell(seg(p, 0.15, 0.4))) * 3, 0); cottonCloud.visible = p > 0.12 && p < 0.42;
      fluff.forEach((f, i) => { const k = clamp(seg(p, 0.2, 0.34) * 1.7 - i * 0.05); f.position.set(Math.cos(i * 2.4) * 0.35 * (1 - k * 0.3), lerp(3.1, 0.25, k * k), Math.sin(i * 2.4) * 0.35); f.visible = k > 0 && k < 1; });
      bd.userData.setFill(fill * (1 + (this.calm ? 0 : Math.sin(t * 5) * 0.012)));
      bd.userData.cushion.visible = p >= 0.2;
      const land = seg(p, 0.32, 0.36); bd.scale.set(1 + bell(land) * 0.08, 1 - bell(land) * 0.1, 1 + bell(land) * 0.08);
      // 3) Bông comes, sniffs, circles, hops on, sleeps (scroll-scrubbed, fully reversible)
      const top = bd.userData.top;
      let pos, y = 0, st = 'idle', look = null;
      if (p < 0.34) { pos = runPath.getPointAt(0); st = 'idle'; }
      else if (p < 0.44) { pos = runPath.getPointAt(ease(seg(p, 0.34, 0.44))); st = 'happy'; }
      else if (p < 0.5) { pos = runPath.getPointAt(1); st = 'curious'; look = V(0, 0.2, 0); if (Math.random() < dt * 2) dog.act('sniff'); }
      else if (p < 0.66) { pos = circle(seg(p, 0.5, 0.66)); st = 'curious'; look = V(0, 0.2, 0); if (Math.random() < dt * 0.8) dog.act('sniff'); }
      else if (p < 0.74) { const k = seg(p, 0.66, 0.74); pos = circle(1).lerp(V(0, 0, 0), ease(k)); y = top * ease(k) + Math.sin(k * Math.PI) * 0.6; st = 'happy'; }
      else { pos = V(0, 0, 0); y = top; st = p > 0.84 ? 'sleep' : 'lie'; }
      // once in the bed, Bông turns its face toward us (a 3/4 view reads better than its back)
      let faceH;
      if (p >= 0.74) { const cl = pl.group.worldToLocal(this.camera.position.clone()); faceH = Math.atan2(cl.x, cl.z) - (0.35 + 0.7 * dog.sp.curl.v); } // the sleepy curl turns the head ~1.2 rad left: undo most of it
      dog.placeAt(pos.x, y, pos.z, faceH);
      if (dog.state !== st) dog.setState(st);
      dog.lookAt(look ? this.local(pl, look) : this.camera.position, look ? 1 : 0.6);
      dog.root.visible = p > 0.26;
      const nPaw = Math.floor(seg(p, 0.34, 0.66) * 40);
      if (nPaw !== pawPrints.count) {
        for (let i = 0; i < nPaw; i++) {
          const u = i / 40, pp = u < 0.45 ? runPath.getPointAt(u / 0.45) : circle((u - 0.45) / 0.55);
          const side = i % 2 ? 0.08 : -0.08;
          const tng = u < 0.45 ? runPath.getTangentAt(u / 0.45) : V(-Math.sin(Math.PI * 0.75 + (u - 0.45) / 0.55 * TAU), 0, Math.cos(Math.PI * 0.75 + (u - 0.45) / 0.55 * TAU));
          const ang = Math.atan2(tng.x, tng.z), q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), ang);
          pawPrints.setMatrixAt(i, new THREE.Matrix4().compose(V(pp.x + Math.cos(ang) * side, 0.07, pp.z - Math.sin(ang) * side), q, V(0.09, 0.09, 0.09)));
        }
        pawPrints.count = nPaw; pawPrints.instanceMatrix.needsUpdate = true;
      }
      fenceCurve.getPointAt(clamp(0.15 + p * 0.7), tmp);
      cat.placeAt(tmp.x, fc.userData.h + 0.14, tmp.z);
      cat.setState(p > 0.9 ? 'sit' : 'idle');
      cat.lookAt(p < 0.34 ? this.local(pl, V(0, 1.2, 0)) : this.local(pl, dog.root.position.clone().add(V(0, 0.4, 0))), 1);
      if (p > 0.86 && !this.bedState.slept) { this.bedState.slept = true; this.hearts(this.local(pl, V(0, 1.2, 0)), 4); }
      if (p < 0.8) this.bedState.slept = false;
    };
  }

  /* ================================================================ */
  /* 05 OUR IMPACT — a big balloon "9", a spring tower of 9 beds        */
  /* ================================================================ */
  buildImpact() {
    const pl = this.place('impact'), g = pl.group;
    this.rug(g, 9.5, 7.4, { base: '#FFE7AE', border: '#A84E14', line: '#B0325F', edge: '#FFFFFF' }, { x: 0.3, seed: 5, quilt: 5, dots: 14 });
    const rims = ['gingham-mint', 'dots-pink', 'stripe-butter', 'denim', 'gingham-lilac', 'flannel', 'cotton', 'scraps', 'parachute'];
    let stackY = 0.01;
    const beds = rims.map((rim, i) => { const b = P.bed({ r: 0.72 - i * 0.018, rim, cushion: i % 2 ? 'flannel' : 'cotton', seed: 20 + i }); b.position.x = 0.6; g.add(b); const y = stackY; stackY += b.userData.h * 0.86; return { b, y }; });
    const rings = [0, 1, 2].map((i) => { const r = P.M(P.rectFrame(1.7, 1.3, 0.05), glow(['#F6C34D', '#F278A0', '#81BE88'][i], 1).clone(), [0.6, 0.06, 0], [1, 1, 1], [-Math.PI / 2, 0, 0], false); r.material.side = THREE.DoubleSide; r.material.transparent = true; g.add(r); return r; });
    const spools = [[-2.9, 1.4, '#F278A0'], [3.0, -0.4, '#F6C34D'], [-1.5, -2.0, '#81BE88'], [2.4, 2.0, '#56B7E8']].map(([x, z, c]) => { const s = P.spool({ h: 0.7, r: 0.22, color: c }); s.position.set(x, 0, z); g.add(s); return s; });
    const cottons = [];
    this.bubblesI = new S.Bubbles({ count: this.mobile ? 6 : 12, box: [[-5, 5], [0, 6], [-3, 1.5]], size: [0.12, 0.3], seed: 11 }); g.add(this.bubblesI.mesh);
    // the giant balloon number, tied to a spool with a ribbon string
    let nine = null; const string = new THREE.Mesh(new THREE.BufferGeometry(), clay('#FFFFFF', { sheen: 0 })); g.add(string);
    const mk = () => { if (nine) return; nine = new StitchWord('9', { font: 'Coiny', size: 1.0, colors: ['#F278A0'], speed: 2 }); nine.group.position.set(-1.35, 3.45, -1.7); g.add(nine.group); };
    const fonts = document.fonts && document.fonts.load ? document.fonts.load('400 220px "Coiny"', '9') : Promise.resolve();
    Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]).then(mk, mk);
    const dog = this.addCreature(pl, new Dog()); dog.setPos(2.3, 0, 0.6); dog.setHeading(-0.5); dog.autonomous = true;
    const cat = this.addCreature(pl, new Cat()); cat.autonomous = false;
    this.iDog = dog;
    on('impact:done', () => { if (!this.calm) { dog.act('jump'); dog.emote('happy', 3); setTimeout(() => dog.act('spin'), 900); this.hearts(this.local(pl, V(2.3, 1, 0.6)), 6); if (nine) nine.letters.forEach((L) => nine.poke(L, 0.5)); } });
    pl.cam = (p) => {
      const a = ease(p);
      return { pos: V(lerp(-3.0, 3.4, a), lerp(2.8, 4.0, a), lerp(8.4, 7.4, a)), look: V(lerp(-0.6, 0.2, a), lerp(1.6, 2.2, a), 0) };
    };
    pl.update = (dt, t, p) => {
      beds.forEach((B, i) => {
        const target = p > 0.04 + i * 0.07 ? B.y : B.y + 8;
        B.v = (B.v || 0) + ((target - (B.cur ?? target)) * 90 - (B.v || 0) * 11) * dt;
        B.cur = (B.cur ?? target) + B.v * dt;
        B.b.position.set(0.6 + Math.sin(i * 1.7) * 0.06, B.cur, Math.cos(i * 1.3) * 0.06);
        B.b.rotation.y = Math.sin(i * 2.3) * 0.22 + Math.sin(t * 0.6 + i) * 0.02;
        const sq = clamp(-B.v * 0.02, -0.15, 0.2);
        B.b.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
        B.b.visible = B.cur < 7.5;
      });
      if (nine) {
        nine.group.visible = !this.narrow; // phones: the big 9 in the stat card is enough
        nine.update(dt, t, { shown: p > 0.03 ? 2 : 0, pointer: this.mouseS, calm: this.calm });
        nine.group.position.y = 3.45 + (this.calm ? 0 : Math.sin(t * 0.9) * 0.12); nine.group.rotation.z = this.calm ? 0 : Math.sin(t * 0.6) * 0.05;
        // the hoop hangs from a thread like a decoration
        const a = V(-1.35, nine.group.position.y + nine.ry + 0.2, -1.7), b = V(-1.35 + Math.sin(t * 0.6) * 0.05, 12, -1.7), mid = a.clone().lerp(b, 0.5);
        string.geometry.dispose(); string.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 8, 0.012, 4); string.visible = true;
      }
      const topY = (beds[8].cur ?? 10) + beds[8].b.userData.h * 0.86;
      cat.placeAt(0.6, Math.min(topY, 3.5), 0, 0.5);
      cat.root.visible = p > 0.72;
      cat.setState(p > 0.9 ? 'sleep' : 'sit');
      cat.lookAt(this.camera.position, 1);
      rings.forEach((r, i) => { const k = ((t * 0.25 + i / 3) % 1); const s = 1 + k * 4 * seg(p, 0.6, 0.75); r.scale.set(s, s, 1); r.material.opacity = 1 - k; r.visible = p > 0.6; });
      cottons.forEach((c, i) => { c.position.y = 1 + (i % 3) * 1.5 + Math.sin(t * 0.5 + i) * 0.2; });
      spools.forEach((s, i) => { s.rotation.y += dt * (0.5 + i * 0.1); });
      this.bubblesI.update(dt, t, this.calm);
      dog.lookAt(this.camera.position, 0.8);
    };
  }

  /* ================================================================ */
  /* 06 SKY — the open sky behind the reading sections + companions     */
  /* ================================================================ */
  buildSky() {
    const pl = this.place('sky'), g = pl.group;
    const dog = new Dog(), cat = new Cat();
    this.comp = { dog, cat, group: new THREE.Group(), lastY: window.scrollY, still: 0, x: 0 };
    this.scene.add(this.comp.group); this.comp.group.add(dog.root, cat.root);
    dog.autonomous = false; cat.autonomous = false;
    this.creatures.push(dog, cat);
    pl.creatures.push(dog, cat);
    pl.cam = (p) => ({ pos: V(Math.sin(p * 3) * 2, 1 + Math.sin(p * 5) * 1.2, 8 - p * 90), look: V(Math.sin(p * 3 + 0.3) * 2, 0.5, -p * 90) });
    pl.update = () => {};
  }

  updateCompanions(dt, t, active) {
    const C = this.comp, cam = this.camera;
    C.group.visible = active;
    if (!active) return;
    C.group.position.copy(cam.position); C.group.quaternion.copy(cam.quaternion);
    const D = 6;
    const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * D, halfW = halfH * cam.aspect;
    const toLocal = (nx, ny) => V(nx * halfW, ny * halfH, -D);
    let best = null; const vh = window.innerHeight, vw = window.innerWidth;
    for (const el of $$('[data-peek]')) { const r = el.getBoundingClientRect(); if (r.top > vh * 0.15 && r.top < vh * 0.85 && r.width > 120) { if (!best || Math.abs(r.top - vh * 0.45) < Math.abs(best.r.top - vh * 0.45)) best = { el, r, kind: el.dataset.peek }; } }
    const cat = C.cat, dog = C.dog;
    if (best && best.kind === 'cat') {
      const r = best.r, nx = ((r.right - 70) / vw) * 2 - 1, ny = -(((r.top + 6) / vh) * 2 - 1);
      const tp = toLocal(nx, ny); tp.y -= 0.72;
      if (!C.catOn) { cat.setPos(tp.x, tp.y - 0.6, tp.z); C.catOn = true; cat.setState('curious'); }
      cat.placeAt(lerp(cat.root.position.x, tp.x, clamp(dt * 3)), lerp(cat.groundY, tp.y, clamp(dt * 4)), tp.z, 0);
      cat.root.visible = true;
      cat.lookAt(this.pointerWorld(cam, 4), 1);
      if (Math.random() < dt * 0.25) cat.act(['tilt', 'pawTap', 'groom'][(Math.random() * 3) | 0], { side: 1 });
    } else {
      C.catOn = false;
      const hide = toLocal(0.9, -1.6);
      cat.placeAt(lerp(cat.root.position.x, hide.x, clamp(dt * 3)), lerp(cat.groundY, hide.y, clamp(dt * 3)), hide.z, 0);
      cat.root.visible = cat.groundY > hide.y + 0.05;
    }
    const sy = window.scrollY, dy = sy - C.lastY; C.lastY = sy;
    C.x = clamp(C.x + dy * 0.0016 * (C.dir || 1), -0.82, 0.82);
    if (Math.abs(C.x) >= 0.82) C.dir = -(C.dir || 1), C.x = Math.sign(C.x) * 0.81;
    const base = toLocal(C.x, -0.98); base.y -= 0.05;
    const moving = Math.abs(dy) > 0.5;
    C.still = moving ? 0 : C.still + dt;
    const head = (C.dir || 1) * (dy >= 0 ? 1 : -1) > 0 ? Math.PI / 2 : -Math.PI / 2;
    dog.placeAt(base.x, base.y, base.z, moving ? head : 0);
    if (C.still > 0.4 && dog.state !== 'sit') dog.setState('sit');
    if (moving && dog.state === 'sit') dog.setState('idle');
    dog.lookAt(this.pointerWorld(cam, 4), C.still > 0.4 ? 1 : 0);
    dog.root.visible = !this.mobile || !best;
  }

  pointerWorld(cam, dist) {
    this.ray.setFromCamera(this.mouseS, cam);
    return this.ray.ray.origin.clone().addScaledVector(this.ray.ray.direction, dist);
  }

  /* ================================================================ */
  /* 07 A WARM ENDING — cotton-candy sunset, two beds, sleepy friends   */
  /* ================================================================ */
  buildEnding() {
    const pl = this.place('ending'), g = pl.group;
    this.rug(g, 8.4, 5.8, { base: '#C2A6D6', border: '#4A4C8E', line: '#FFE6A0', edge: '#F7B6CB' }, { z: 0.2, seed: 7, quilt: 4, dots: 10 });
    const b1 = P.bed({ r: 0.72, rim: 'gingham-mint', cushion: 'cotton' }); b1.position.set(-0.7, 0, 0.3); b1.rotation.y = 0.18; g.add(b1);
    const b2 = P.bed({ r: 0.58, rim: 'dots-pink', cushion: 'flannel' }); b2.position.set(0.95, 0, 0.6); b2.rotation.y = -0.22; g.add(b2);
    const stack = P.fabricStack(['stripe-butter', 'gingham-lilac', 'dots-pink']); stack.position.set(-2.3, 0, -0.8); stack.rotation.y = 0.4; g.add(stack);
    const dog = this.addCreature(pl, new Dog()), cat = this.addCreature(pl, new Cat());
    dog.autonomous = false; cat.autonomous = false;
    // the last stitch: a heart of real twisted floss, sewn in the air above the two beds once both friends sleep
    const hC = V(0.12, 1.12, 0.25), hS = 0.3;
    const hPts = [];
    for (let i = 0; i <= 64; i++) { const a = (i / 64) * TAU; const x = 16 * Math.pow(Math.sin(a), 3), y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); hPts.push(V(hC.x + (x / 17) * hS, hC.y + (y / 17) * hS, hC.z + Math.sin(a * 2) * 0.04)); }
    const hCurve = new THREE.CatmullRomCurve3(hPts, true);
    const heart = new THREE.Mesh(new THREE.TubeGeometry(hCurve, 260, 0.026, 8, true), flossMat(hCurve.getLength())); heart.castShadow = true; g.add(heart);
    const hIdx = heart.geometry.index.count;
    const hNeedle = P.M(new THREE.CylinderGeometry(0.016, 0.003, 0.32, 8), clay('#E8EEF6', { metal: 0.8, rough: 0.2 }), [0, 0, 0]); g.add(hNeedle);
    const hTmp = V(), hTan = V();
    /* The ending is a short film that plays once you arrive: Bông walks in, sniffs her bed, circles it and
       lies down; Len strolls over, stretches, hops up and curls up; then the thread sews one last heart.
       Reduced motion: everyone is already asleep and the heart is already sewn. */
    const E = this.endFilm = { on: false, t: 0, dogDown: false, catDown: false, heart: 0, done: false };
    const timers = [];
    const later = (ms, fn) => timers.push(setTimeout(fn, ms));
    const asleep = () => {
      dog.setPos(-0.7, b1.userData.top, 0.3); dog.setHeading(-0.75); dog.setState('sleep'); dog.rest = 'sleep';
      cat.setPos(0.9, b2.userData.top, 0.6); cat.setHeading(-0.9); cat.setState('sleep'); cat.rest = 'sleep';
      E.dogDown = E.catDown = true; E.heart = 1;
    };
    const reset = () => {
      timers.splice(0).forEach(clearTimeout);
      dog.actions = []; cat.actions = []; dog.stop(); cat.stop();
      dog.setPos(-3.9, 0, 1.15); dog.setHeading(Math.PI / 2); dog.setState('idle'); dog.rest = 'idle';
      cat.setPos(3.7, 0, 1.35); cat.setHeading(-Math.PI / 2); cat.setState('idle'); cat.rest = 'idle';
      Object.assign(E, { on: false, t: 0, dogDown: false, catDown: false, heart: 0, done: false });
    };
    const play = () => {
      E.on = true;
      if (this.calm) { asleep(); return; }
      const top1 = b1.userData.top, top2 = b2.userData.top;
      // Bông: walk in → sniff → one slow circle round the bed → hop up → turn → lie down → sleep
      dog.goTo(-1.7, 1.05, { onArrive: () => {
        dog.sp.heading.t = dog.unwrapTo(Math.atan2(-0.7 + 1.7, 0.3 - 1.05)); dog.act('sniff'); dog.emote('curious', 1.6);
        later(1500, () => dog.goTo(-0.7, 1.3, { speed: 0.7, onArrive: () => dog.goTo(0.12, 0.62, { speed: 0.7, onArrive: () => {
          dog.jumpTo(-0.7, top1, 0.3, () => {
            dog.sp.heading.t = dog.unwrapTo(-0.75); dog.setState('lie'); dog.rest = 'lie';
            later(1600, () => { dog.act('yawn'); later(1500, () => { dog.setState('sleep'); dog.rest = 'sleep'; E.dogDown = true; }); });
          });
        } }) }));
      } });
      // Len: a little later, from the other side → stretch → hop up → groom → curl up
      later(1700, () => cat.goTo(1.75, 1.3, { onArrive: () => {
        cat.sp.heading.t = cat.unwrapTo(-2.2); cat.act('stretch');
        later(2500, () => cat.jumpTo(0.9, top2, 0.6, () => {
          cat.setState('sit'); cat.rest = 'sit'; cat.sp.heading.t = cat.unwrapTo(-0.9);
          later(700, () => cat.act('groom'));
          later(3600, () => { cat.setState('sleep'); cat.rest = 'sleep'; E.catDown = true; });
        }));
      } }));
      later(16000, () => { if (!E.dogDown || !E.catDown) asleep(); }); // never leave the film half-way
    };
    reset(); E.reset = reset;
    const sl = P.stringLights(V(-2.6, 2.3, -1.4), V(2.8, 2.6, -1.4), { sag: 0.6, colors: ['#F6D98A', '#F7B6CB', '#BFE3C2', '#F6C34D'] }); g.add(sl);
    [[-2.6, -1.4], [2.8, -1.4]].forEach(([x, z]) => g.add(P.M(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 8), clay('#FFFFFF'), [x, 1.3, z])));
    const warm = new THREE.PointLight('#FFC98A', this.mobile ? 2 : 4, 6, 1.6); warm.position.set(0, 1.6, 1); g.add(warm);
    const fn = this.mobile ? 24 : 50, fp = new Float32Array(fn * 3);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    const ff = new THREE.Points(fg, new THREE.PointsMaterial({ color: '#FFF1B0', size: 0.12, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, map: dotTex() }));
    g.add(ff);
    const flies = Array.from({ length: fn }, () => ({ a: Math.random() * TAU, r: 1 + Math.random() * 3.5, y: 0.4 + Math.random() * 2.6, s: 0.2 + Math.random() * 0.4 }));
    const candies = this.candy(g, [['s', -4.2, 3.6, -3, '#F6D98A', 0.22], ['h', 4.4, 3.2, -2.6, '#F278A0', 0.2], ['s', 2.8, 5, -6, '#FFFFFF', 0.16]]);
    // camera: close on the two beds while the film plays, then a slow pull-back that shows the whole sewn world
    // (the look point sits low, so the beds ride in the upper half of the screen, above the closing words)
    pl.cam = (p) => { const a = ease(p); return { pos: V(lerp(-0.3, 0.3, a), lerp(2.2, 4.6, a), lerp(5.8, 11.2, a)), look: V(lerp(0.0, 0.1, a), lerp(0.42, -0.1, a), 0.35) }; };
    pl.update = (dt, tt) => {
      // start the film when the ending is (mostly) on screen; rewind it if you scroll far away
      const vis = this.endVis || 0;
      if (!E.on && vis > 0.6) play();
      if (E.on && this.calm && !E.done && (!E.dogDown || !E.catDown)) asleep();
      if (E.on && E.dogDown && E.catDown && E.heart < 1) E.heart = Math.min(1, E.heart + dt / 2.6);
      const hk = ease(E.heart);
      heart.visible = hk > 0.002;
      heart.geometry.setDrawRange(0, Math.floor((hIdx * hk) / 3) * 3);
      hCurve.getPointAt(Math.min(0.999, hk), hTmp); hCurve.getTangentAt(Math.min(0.999, hk), hTan);
      hNeedle.visible = hk > 0.002 && hk < 0.999; hNeedle.position.copy(hTmp).addScaledVector(hTan, 0.12);
      hNeedle.quaternion.setFromUnitVectors(V(0, -1, 0), hTan.normalize());
      if (hk >= 0.999 && !E.done) { E.done = true; if (!this.calm) this.hearts(this.local(pl, hC.clone()), 6); emit('ending:heart', 1); }
      heart.scale.setScalar(E.done && !this.calm ? 1 + Math.sin(tt * 1.6) * 0.025 : 1); // a slow heartbeat
      heart.position.copy(hC).multiplyScalar(1 - heart.scale.x);
      flies.forEach((f, i) => { const a = f.a + tt * f.s * (this.calm ? 0 : 1); fp[i * 3] = Math.cos(a) * f.r; fp[i * 3 + 1] = f.y + Math.sin(tt * 1.3 + i) * 0.2; fp[i * 3 + 2] = Math.sin(a) * f.r * 0.6; });
      fg.attributes.position.needsUpdate = true;
      ff.material.opacity = 0.6 + Math.sin(tt * 3) * 0.3;
      sl.userData.bulbs.forEach((b, i) => { b.material.emissiveIntensity = 1.6 + Math.sin(tt * 2 + i) * 0.8; });
      this.floatAll(candies, dt, tt);
    };
  }

  /* clouds along the flight paths: the camera flies close past them, like diving through a cloud sea */
  buildTravel() {}

  /* ================================================================ */
  /* FX: hearts and sparkles                                           */
  /* ================================================================ */
  buildFx() {
    this.heartPool = [];
    const cols = ['#F278A0', '#F6C34D', '#F7B6CB', '#81BE88'];
    for (let i = 0; i < 24; i++) { const h = P.heart(cols[i % 4], 0.14); h.visible = false; this.scene.add(h); this.heartPool.push({ h, t: 1, v: V() }); }
    this.sparkPool = [];
    const sg = P.starGeometry();
    for (let i = 0; i < 30; i++) { const s = new THREE.Mesh(sg, T.feltMaterial(['#F6C34D', '#FFFDF6', '#F278A0', '#81BE88'][i % 4])); s.visible = false; this.scene.add(s); this.sparkPool.push({ o: s, t: 1, v: V() }); }
    on('celebrate', (d) => {
      const el = d && d.el; if (!el) return;
      const r = el.getBoundingClientRect();
      const nx = ((r.left + r.width / 2) / window.innerWidth) * 2 - 1, ny = -(((r.top + r.height / 2) / window.innerHeight) * 2 - 1);
      this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
      this.hearts(this.ray.ray.origin.clone().addScaledVector(this.ray.ray.direction, 5), 8);
      if (this.comp && this.comp.group.visible) { this.comp.dog.act('jump'); this.comp.dog.emote('happy', 2); }
    });
  }
  hearts(pos, n = 6) {
    if (this.calm) return;
    let k = 0;
    for (const H of this.heartPool) {
      if (H.t < 1) continue;
      H.t = 0; H.h.visible = true; H.h.position.copy(pos);
      H.v.set((Math.random() - 0.5) * 2.2, 2 + Math.random() * 1.6, (Math.random() - 0.5) * 1.2);
      H.spin = (Math.random() - 0.5) * 6;
      if (++k >= n) break;
    }
  }
  sparkles(pos, n = 8) {
    if (this.calm) return;
    let k = 0;
    for (const S2 of this.sparkPool) {
      if (S2.t < 1) continue;
      const a = Math.random() * TAU, e = Math.random() * 1.2 - 0.3;
      S2.t = 0; S2.o.visible = true; S2.o.position.copy(pos); S2.v.set(Math.cos(a) * 1.6, 1.2 + e, Math.sin(a) * 1.6);
      if (++k >= n) break;
    }
  }
  updateFx(dt) {
    for (const H of this.heartPool) {
      if (H.t >= 1) continue;
      H.t += dt / 1.6;
      H.v.y -= 2.2 * dt; H.h.position.addScaledVector(H.v, dt);
      H.h.rotation.y += H.spin * dt; H.h.rotation.z = Math.sin(H.t * 9) * 0.25;
      const s = 0.14 * Math.min(1, H.t * 8) * (1 - Math.max(0, H.t - 0.75) * 4);
      H.h.scale.setScalar(Math.max(0.001, s));
      if (H.t >= 1) H.h.visible = false;
    }
    for (const S2 of this.sparkPool) {
      if (S2.t >= 1) continue;
      S2.t += dt / 0.7; S2.v.multiplyScalar(Math.pow(0.05, dt)); S2.o.position.addScaledVector(S2.v, dt);
      S2.o.rotation.z += dt * 6; S2.o.rotation.y += dt * 4;
      S2.o.scale.setScalar(Math.max(0.001, 0.07 * bell(S2.t)));
      if (S2.t >= 1) S2.o.visible = false;
    }
  }

  /** Hero framing without pointer parallax (phones step back a little). */
  heroAdjust(pos, look) { if (this.narrow) { pos.z += 2.6; pos.y += 0.9; look.y += 0.35; } }
  /** Put the balloon logo exactly where the page reserves room for the title, at any screen size. */
  fitLogo() {
    const el = document.querySelector('.hero-logo'), st = el && el.closest('.sticky');
    if (!el || !st || !this.logo || !this.places.welcome) return;
    const r = el.getBoundingClientRect(), sr = st.getBoundingClientRect();
    if (r.height < 10) return;
    const W = window.innerWidth, H = window.innerHeight;
    const cam = this.camera.clone(); const c = this.places.welcome.cam(0);
    this.heroAdjust(c.pos, c.look);
    cam.position.copy(c.pos); cam.lookAt(c.look);
    const shY = this.narrow ? -0.02 : 0;
    if (shY) cam.setViewOffset(W, H, 0, shY * H, W, H); else cam.clearViewOffset();
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const z = this.logoBase.z, ray = new THREE.Raycaster();
    const yAt = (sy) => { ray.setFromCamera(new THREE.Vector2(0, -((sy / H) * 2 - 1)), cam); const t = (z - ray.ray.origin.z) / ray.ray.direction.z; return ray.ray.origin.y + ray.ray.direction.y * t; };
    const top = r.top - sr.top, yTop = yAt(top), yBot = yAt(top + r.height);
    const dist = cam.position.z - z, visW = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist * cam.aspect;
    const sc = Math.min((yTop - yBot) * 0.96 / this.logo.height, visW * 0.86 / this.logo.width);
    this.logo.group.scale.setScalar(sc);
    this.logoBase.y = (yTop + yBot) / 2; // StitchWord is centred on the hoop
    this.logo.group.position.y = this.logoBase.y;
  }

  /* ================================================================ */
  /* scroll → camera                                                   */
  /* ================================================================ */
  measure() {
    const segs = [];
    for (const el of $$('[data-scene]')) {
      const key = el.dataset.scene, last = segs[segs.length - 1];
      if (last && last.key === key) last.els.push(el); else segs.push({ key, els: [el] });
    }
    const y = window.scrollY;
    segs.forEach((s) => { const a = s.els[0].getBoundingClientRect(), b = s.els[s.els.length - 1].getBoundingClientRect(); s.top = a.top + y; s.bottom = b.bottom + y; s.h = s.bottom - s.top; });
    this.segs = segs;
  }

  computeCamera() {
    const y = window.scrollY, vh = window.innerHeight, Sg = this.segs;
    let i = 0; for (let k = 0; k < Sg.length; k++) if (Sg[k].top <= y + 2) i = k;
    const cur = Sg[i], next = Sg[i + 1];
    const pCur = clamp((y - cur.top) / Math.max(1, cur.h - vh));
    const tr = next ? clamp((y + vh - next.top) / vh) : 0;
    const A = this.ensure(cur.key);
    A.p = pCur;
    const ca = A.cam(pCur), pos = ca.pos.add(A.group.position), look = ca.look.add(A.group.position);
    let k = 0, keyB = null;
    if (next && tr > 0) {
      const B = this.ensure(next.key);
      B.p = 0; keyB = next.key;
      const cb = B.cam(0), pb = cb.pos.add(B.group.position), lb = cb.look.add(B.group.position);
      k = this.calm ? (tr > 0.5 ? 1 : 0) : ease(tr);
      const lift = Math.sin(k * Math.PI) * Math.min(7, pos.distanceTo(pb) * 0.08);
      const kl = this.calm ? k : ease(clamp(tr * 1.8));
      pos.lerp(pb, k); pos.y += lift; look.lerp(lb, kl); look.y += lift * 0.2;
    }
    return { pos, look, cur: cur.key, next: keyB, k, skyA: SKY[cur.key], skyB: keyB ? SKY[keyB] : SKY[cur.key], tr };
  }

  /* ================================================================ */
  /* input                                                             */
  /* ================================================================ */
  bind() {
    window.addEventListener('resize', () => { this.resize(); this.measure(); this.fitLogo(); });
    document.fonts && document.fonts.ready.then(() => this.fitLogo());
    window.addEventListener('load', () => this.measure());
    setInterval(() => this.measure(), 1500);
    const isWorldTarget = (e) => { const t = e.target; return t === this.canvas || t === document.body || t === document.documentElement || t.tagName === 'MAIN' || t.classList?.contains('scene') || t.classList?.contains('sticky'); };
    window.addEventListener('pointermove', (e) => {
      this.mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      if (this.yarn.drag) { this.dragYarn(); return; }
      if (isWorldTarget(e) && e.pointerType === 'mouse') {
        const hit = this.pick();
        document.body.style.cursor = hit ? (hit.kind === 'yarn' ? 'grab' : 'pointer') : '';
        if (hit && hit.kind === 'cloth') hit.cloth.poke(hit.local, 0.03, 0.25);
        if (hit && hit.kind === 'creature') hit.c.hoverT = this.time;
        if (hit && hit.kind === 'letter' && !hit.L.hov) { hit.L.hov = true; this.logo.poke(hit.L, 0.08); setTimeout(() => { hit.L.hov = false; }, 600); }
      } else if (document.body.style.cursor) document.body.style.cursor = '';
    }, { passive: true });
    window.addEventListener('pointerdown', (e) => {
      if (!isWorldTarget(e)) return;
      this.mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      this.mouseS.copy(this.mouse);
      const hit = this.pick(); if (!hit) return;
      if (hit.kind === 'yarn') { this.yarn.drag = true; document.body.style.cursor = 'grabbing'; e.preventDefault(); }
      else if (hit.kind === 'creature') { hit.c.poke(); this.hearts(hit.point, 5); emit('pet:hit', hit.c.kind); }
      else if (hit.kind === 'cloth') hit.cloth.poke(hit.local, 0.18, 0.35);
      else if (hit.kind === 'letter') { this.logo.poke(hit.L, 0.34); this.sparkles(hit.point, 6); this.wDog.lookAt(hit.point, 1); if (!this.wDog.busy()) this.wDog.act('tilt'); }
      else if (hit.kind === 'bubble') { const b = this.bubbles.pop(hit.i); if (b) this.onPop(b.pos); }
    });
    window.addEventListener('pointerup', () => { if (!this.yarn.drag) return; this.yarn.drag = false; document.body.style.cursor = ''; });
    on('pet', (who) => {
      if (who === 'dog') {
        this._petN = (this._petN || 0) + 1;
        if (!this.calm && this._petN % 2 === 0 && !this._fetch) this.fetchCloth();
        else { this.wDog.poke(); this.hearts(this.local(this.places.welcome, this.wDog.root.position.clone().add(V(0, 0.9, 0))), 6); }
      }
      if (who === 'cat') {
        const c = this.wCat;
        if (c.groundY > 0.1) c.act(Math.random() < 0.5 ? 'stretch' : 'groom');
        else if (!this.calm) this.catToCushion();
        else c.poke();
        setTimeout(() => this.hearts(this.local(this.places.welcome, c.root.position.clone().add(V(0, c.groundY > 0.1 ? 0.6 : 0.8, 0))), 5), 600);
      }
      if (who === 'yarn') this.tossYarn();
      if (who === 'bubble') { const i = this.bubbles.items.findIndex((b) => !b.popping && b.pos.y > 0.5); if (i >= 0) { const b = this.bubbles.pop(i); this.onPop(b.pos); } }
    });
    on('motion', (r) => this.setCalm(r));
    // build the other scenes later: after the opening film (so Bông and Len walk in smoothly), or as soon as
    // you start scrolling, or almost at once when the page opens further down
    const later = () => this.idleBuild();
    setTimeout(later, window.scrollY > 60 || this.calm ? 600 : 8500);
    addEventListener('scroll', later, { once: true, passive: true });
    document.addEventListener('visibilitychange', () => { this.clock.getDelta(); });
  }

  pick() {
    this.ray.setFromCamera(this.mouse, this.camera);
    const W = this.places.welcome;
    if (W.group.visible) {
      const yh = this.ray.intersectObject(this.yarn.o, true)[0];
      if (yh) return { kind: 'yarn', point: yh.point };
    }
    const list = this.creatures.filter((c) => c.root.visible && c.place && c.place.group.visible && c.kind);
    let best = null;
    for (const c of list) { const h = this.ray.intersectObject(c.root, true)[0]; if (h && h.object !== c.shadow && (!best || h.distance < best.point.distance)) best = { kind: 'creature', c, point: h }; }
    if (best) return { kind: 'creature', c: best.c, point: best.point.point };
    if (W.group.visible) {
      if (this.logo && this.logo.group.visible) { const lh = this.ray.intersectObject(this.logo.group, true).find((h) => h.object.userData.letter); if (lh) return { kind: 'letter', L: lh.object.userData.letter, point: lh.point }; } // the hoop itself is not a letter
      const bi = this.bubbles.hit(this.ray.ray, (v) => v.add(W.group.position));
      if (bi >= 0) return { kind: 'bubble', i: bi };
    }
    if (this.places.fabric && this.places.fabric.group.visible && this.clothes) {
      for (const cl of this.clothes) { const h = this.ray.intersectObject(cl.c.mesh, false)[0]; if (h) return { kind: 'cloth', cloth: cl.c, local: cl.c.mesh.worldToLocal(h.point.clone()) }; }
    }
    return null;
  }

  dragYarn() {
    this.ray.setFromCamera(this.mouse, this.camera);
    const W = this.places.welcome.group;
    const plane = new THREE.Plane(V(0, 1, 0), -(W.position.y + this.yarn.r));
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(plane, hit)) return;
    hit.sub(W.position);
    const R = this.yarn.R, d = Math.hypot(hit.x, hit.z); if (d > R) { hit.x *= R / d; hit.z *= R / d; }
    const o = this.yarn.o.position;
    const dt = Math.max(1 / 120, this._dt || 1 / 60);
    this.yarn.vel.set((hit.x - o.x) / dt, 0, (hit.z - o.z) / dt).clampLength(0, 6);
    o.set(hit.x, this.yarn.r, hit.z);
  }

  /** Compile the shaders of every place in the background, one place at a time while the browser is idle,
   *  so the first scroll into a new scene does not stutter. (frame() sets place visibility every frame.) */
  warmUp() {
    const r = this.renderer; if (!r.compileAsync || this._warm) return; this._warm = true;
    const keys = Object.keys(this.places);
    const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));
    const next = () => {
      const key = keys.shift(); if (!key) return;
      const pl = this.places[key], was = pl.group.visible;
      pl.group.visible = true;
      let job; try { job = r.compileAsync(pl.group, this.camera, this.scene); } catch (e) { job = Promise.resolve(); }
      pl.group.visible = was;
      Promise.resolve(job).catch(() => {}).then(() => idle(next)); // compile only: a warm-up render can block for seconds on ANGLE/D3D11
    };
    idle(next);
  }

  /** Watch real frame times; lower the resolution when frames are slow, raise it again when there is room. */
  adaptQuality() {
    const now = performance.now(), P = this.perf;
    if (P.last) { const ms = now - P.last; if (ms < 200) { P.acc += ms; P.n++; } }
    P.last = now;
    if (P.n < 45) return;
    const avg = P.acc / P.n; P.acc = 0; P.n = 0;
    let d = this.dpr;
    if (avg > 21) d = Math.max(this.mobile ? 0.75 : 0.85, d - 0.2);
    else if (avg < 13.5 && d < this.dprMax) d = Math.min(this.dprMax, d + 0.1);
    if (Math.abs(d - this.dpr) > 0.01) { this.dpr = d; this.renderer.setPixelRatio(d); this.renderer.setSize(window.innerWidth, window.innerHeight, false); }
  }

  setCalm(r) {
    this.calm = r; this.creatures.forEach((c) => { c.calm = r; });
    if (r && this.wDog && (this.introPending || this.wDog.groundY < 0.05 && Math.abs(this.wDog.root.position.x) > 3)) this.introSnap();
  }
  /** Motion turned off during the opening: everyone is simply in their place. */
  introSnap() {
    this.introPending = false;
    const d = this.wDog, c = this.wCat, HS = this.heroScale, bed = this.wBed.position, st = this.wStack.position;
    d.stop(); c.stop(); d.actions = []; c.actions = [];
    d.setPos(bed.x, this.wBed.userData.top * HS, bed.z); d.setHeading(0.3); d.setState('sit'); d.rest = 'sit'; d.autonomous = true;
    c.setPos(st.x, this.wStack.userData.top, st.z); c.setHeading(-0.45); c.setState('sit'); c.rest = 'sit'; c.autonomous = true;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < 760 ? 52 : 40;
    this.camera.updateProjectionMatrix();
    this.narrow = w < 900;
  }

  /* ================================================================ */
  /* loop                                                              */
  /* ================================================================ */
  start() {
    const loop = () => { this.raf = requestAnimationFrame(loop); if (document.hidden) return; this.frame(); };
    loop();
  }
  frame() {
    const dt = Math.min(this.clock.getDelta(), 1 / 20); this._dt = dt;
    this.time += dt; const t = this.time;
    const sy = window.scrollY; this.scrollV = lerp(this.scrollV, (sy - this.lastY) / Math.max(dt, 1e-3), 0.2); this.lastY = sy;
    this.mouseS.lerp(this.mouse, this.calm ? 1 : clamp(dt * 6));

    const C = this.computeCamera(), k = C.k;
    for (const key in this.places) this.places[key].group.visible = key === C.cur || key === C.next;
    this.endVis = C.cur === 'ending' ? 1 : C.next === 'ending' ? C.k : 0;
    if (!this.endVis && this.endFilm && this.endFilm.on) this.endFilm.reset(); // scrolled away: the film plays again next time
    // camera: smoothed, plus a hand-held parallax that follows the pointer
    const par = this.calm ? 0 : 1;
    const right = V(1, 0, 0).applyQuaternion(this.camera.quaternion);
    C.pos.addScaledVector(right, this.mouseS.x * 0.4 * par).addScaledVector(V(0, 1, 0), this.mouseS.y * 0.22 * par);
    if (C.cur === 'welcome') { const kk = 1 - k; const a = C.pos.clone(), b = C.look.clone(); this.heroAdjust(a, b); C.pos.lerp(a, kk); C.look.lerp(b, kk); }
    // the very first frame starts exactly in place (no glide from a default spot: the logo must not jump)
    if (!this._camInit) { this._camInit = true; this.camPosS.copy(C.pos); this.camLookS.copy(C.look); }
    const sm = this.calm || this.snap ? 1 : 1 - Math.exp(-dt * 4.2); // frame-rate independent smoothing
    this.camPosS.lerp(C.pos, sm); this.camLookS.lerp(C.look, sm);
    if (this.camPosS.distanceTo(C.pos) > 60) { this.camPosS.copy(C.pos); this.camLookS.copy(C.look); }
    this.camera.position.copy(this.camPosS);
    this.camera.lookAt(this.camLookS);
    const pc = this.places[C.cur].p;
    const shT = this.narrow ? 0 : lerp(shiftOf(C.cur, pc), C.next ? shiftOf(C.next, 0) : shiftOf(C.cur, pc), k);
    const yOf = (key) => (key === 'sky' ? 0 : this.narrow ? (key === 'welcome' ? -0.02 : 0.14) : key === 'ending' ? 0.16 : 0);
    const shY = lerp(yOf(C.cur), C.next ? yOf(C.next) : yOf(C.cur), k);
    const f = this.calm || this.snap ? 1 : clamp(dt * 4);
    this.shift = lerp(this.shift ?? shT, shT, f); this.shiftY = lerp(this.shiftY ?? shY, shY, f);
    const W = window.innerWidth, H = window.innerHeight;
    if (Math.abs(this.shift) > 0.002 || Math.abs(this.shiftY) > 0.002) this.camera.setViewOffset(W, H, -this.shift * W, this.shiftY * H, W, H); else if (this.camera.view) this.camera.clearViewOffset();
    if (!this.calm) this.camera.rotation.z += Math.sin(t * 0.3) * 0.004;
    this.camera.updateMatrixWorld();

    // sky, fog, sun direction blend between places
    const A = C.skyA, B = C.skyB, U = this.sky.material.uniforms;
    U.top.value.set(A.top).lerp(this._c1 = (this._c1 || new THREE.Color()).set(B.top), k);
    U.mid.value.set(A.mid).lerp(this._c1.set(B.mid), k);
    U.bottom.value.set(A.bot).lerp(this._c1.set(B.bot), k);
    const storm = (C.cur === 'fabric' ? 1 - k : C.next === 'fabric' ? k : 0) * (this.storm || 0);
    if (storm > 0.001) { U.top.value.lerp(this._c1.set('#3E4D6B'), storm * 0.85); U.mid.value.lerp(this._c1.set('#6F7F9E'), storm * 0.8); U.bottom.value.lerp(this._c1.set('#A9B6CB'), storm * 0.7); }
    U.stars.value = lerp(A.stars, B.stars, k); U.time.value = t; U.sunGlow.value = lerp(A.glow, B.glow, k);
    U.sunDir.value.set(...A.sun).lerp(V(...B.sun), k).normalize();
    this.fog.color.copy(U.bottom.value); this.fog.near = lerp(A.fog[0], B.fog[0], k); this.fog.far = lerp(A.fog[1], B.fog[1], k);
    const dusk = lerp(C.cur === 'ending' ? 1 : 0, C.next === 'ending' ? 1 : 0, k);
    const wsF = C.cur === 'workshop' ? 1 - k : C.next === 'workshop' ? k : 0; // the workshop is a dim room with one spotlight
    this.flashT += dt; const ft = this.flashT, fl = (C.cur === 'fabric' || C.next === 'fabric') && !this.calm ? (ft < 0.09 ? 1 : ft < 0.16 ? 0.25 : ft < 0.26 ? 0.9 : Math.max(0, 1 - (ft - 0.26) / 0.35)) : 0;
    this.hemi.intensity = lerp(1.0, 0.55, dusk) * (1 - storm * 0.3) * (1 - wsF * 0.5) + fl * 1.6; this.sun.intensity = lerp(2.3, 1.5, dusk) * (1 - storm * 0.5) * (1 - wsF * 0.55) + fl * 2.2;
    this.sun.color.set('#FFF4E2').lerp(this._c1.set('#FFB27A'), dusk);
    this.hemi.color.set('#CDEBFF').lerp(this._c1.set('#F7B6CB'), dusk);
    this.scene.environmentIntensity = lerp(1, 0.6, dusk) * (1 - wsF * 0.45);
    const focus = this.places[k > 0.5 && C.next ? C.next : C.cur].group.position;
    S.SUN.dir.set(0.45, 0.8, 0.4).lerp(V(0.3, 0.35, -0.9), dusk).normalize();
    this.sun.position.copy(focus).addScaledVector(S.SUN.dir, 16); this.sun.target.position.copy(focus);
    this.rim.position.copy(focus).add(V(-6, 5, -9)); this.rim.target.position.copy(focus);
    FUR.uSunDir.value.copy(S.SUN.dir).transformDirection(this.camera.matrixWorldInverse);
    FUR.uSky.value.copy(this.hemi.color); FUR.uGround.value.copy(this.hemi.groundColor); FUR.uSunCol.value.copy(this.sun.color);
    FUR.uLight.value = lerp(1.05, 0.85, dusk);

    for (const key in this.places) {
      const pl = this.places[key];
      if (!pl.group.visible) continue;
      pl.update && pl.update(dt, t, pl.p);
      for (const c of pl.creatures) if (!this.comp || (c !== this.comp.dog && c !== this.comp.cat)) {
        if (!c.look && c.autonomous) c.lookAt(this.pointerWorld(this.camera, this.camera.position.distanceTo(c.root.getWorldPosition(V()))), 0.8);
        // hovering near a friend makes it curious
        if (c.hoverT && this.time - c.hoverT < 0.15 && !c.busy() && !['happy', 'sleep', 'curious', 'play'].includes(c.state) && !c.driven) c.emote('curious', 1.2);
        c.update(dt);
      }
    }
    if (this.places.welcome.group.visible) {
      const pw = this.pointerWorld(this.camera, this.camera.position.distanceTo(this.places.welcome.group.position) - 1.5);
      this.wDog.lookAt(pw, this.wDog.state === 'sleep' ? 0 : 1);
      if (!this.yarn.drag && this.yarnChase <= 0) {
        const bi = this._catBub;
        if (bi !== null && bi !== undefined && this.mouse.distanceTo(this.mouseS) < 0.01) this.wCat.lookAt(this.local(this.places.welcome, this.bubbles.items[bi].pos), 1);
        else this.wCat.lookAt(pw, 1);
      }
    }
    const compOn = C.cur === 'sky' && (C.k < 0.5 || !C.next) || (C.next === 'sky' && C.k > 0.7);
    if (this.comp) { this.updateCompanions(dt, t, compOn); if (compOn) { this.comp.dog.update(dt); this.comp.cat.update(dt); } }
    this.updateFx(dt);
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = (this.frameN++ % 2) === 0;
    this.renderer.render(this.scene, this.camera);
    this.adaptQuality();
  }
}

/* small helpers */
/** The Thread of Love in 3D: candy-pink six-strand floss. A small canvas paints the twisted plies
 *  (light/dark diagonal bands); it repeats along the tube, so the twist keeps the same size on any length. */
let _floss;
function flossMat(len = 1, r = 0.026) {
  if (!_floss) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d');
    g.fillStyle = '#E8658F'; g.fillRect(0, 0, 64, 32);
    for (let i = -2; i < 6; i++) { // three plies, each a soft diagonal band with a sheen and a shadow edge
      const x = i * 16;
      const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, 'rgba(150,30,70,.55)'); gr.addColorStop(0.35, 'rgba(255,170,200,.0)'); gr.addColorStop(0.6, 'rgba(255,214,228,.75)'); gr.addColorStop(1, 'rgba(150,30,70,.25)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 32, 0); g.lineTo(x + 16, 0); g.closePath(); g.fill();
    }
    g.globalAlpha = 0.25; g.strokeStyle = '#fff'; g.lineWidth = 0.6; // stray fibres
    for (let i = 0; i < 26; i++) { const x = Math.random() * 64, y = Math.random() * 32; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3 + Math.random() * 4, y - 2 - Math.random() * 3); g.stroke(); }
    _floss = new THREE.CanvasTexture(c); _floss.colorSpace = THREE.SRGBColorSpace; _floss.wrapS = _floss.wrapT = THREE.RepeatWrapping; _floss.anisotropy = 4;
  }
  const t = _floss.clone(); t.needsUpdate = true;
  t.repeat.set(Math.max(1, len / (r * 9)), 1);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.62, metalness: 0, emissive: '#7A1E40', emissiveIntensity: 0.18 });
}
let _dot;
function dotTex() {
  if (_dot) return _dot;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,240,170,.8)'); gr.addColorStop(1, 'rgba(255,240,170,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); _dot = new THREE.CanvasTexture(c); return _dot;
}
void isLow;
