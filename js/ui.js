// HTML-side interactions. Works on its own: if the 3D world can't load, the story is still complete.
import { $, $$, root, clamp, progress, reduced, emit, on, hasFired, toast, finePointer } from './core.js';
import { initBackdrop } from './backdrop.js';

/* ---------------- Split text into letters for animated typography ---------------- */
function initSplit() {
  $$('[data-split]').forEach((el) => {
    const text = el.textContent.trim().normalize('NFC');
    el.setAttribute('aria-label', text);
    el.textContent = '';
    let i = 0;
    text.split(/(\s+)/).forEach((word) => {
      if (/^\s+$/.test(word)) { el.appendChild(document.createTextNode(' ')); return; }
      // whole words, never single letters: Vietnamese marks stay on their letters and kerning stays intact
      const w = document.createElement('span'); w.className = 'w'; w.setAttribute('aria-hidden', 'true');
      w.textContent = word; w.style.setProperty('--i', i++);
      el.appendChild(w);
    });
  });
  // Headings outside sticky scenes animate once when they enter the view
  const outside = $$('[data-split]').filter((el) => !el.closest('.beat'));
  if (!('IntersectionObserver' in window)) { outside.forEach((e) => e.classList.add('is-in')); return; }
  const io = new IntersectionObserver((en) => en.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: 0.3 });
  outside.forEach((el) => io.observe(el));
}

/* ---------------- Real running stitches on cards and buttons ----------------
   Each seam is an SVG drawn just inside the element's edge: a soft shadow thread, the floss itself and a
   highlight along its twist, with tiny needle holes at the ends of every stitch. It is redrawn when the
   element changes size, and on hover the thread slides along like it is being pulled through. */
const SVGNS = 'http://www.w3.org/2000/svg';
function seamPath(w, h, inset, r) {
  r = Math.max(0, Math.min(r - inset * 0.6, w / 2 - inset, h / 2 - inset));
  const a = inset, b = w - inset, c = inset, d = h - inset;
  return `M${a + r},${c}H${b - r}A${r},${r} 0 0 1 ${b},${c + r}V${d - r}A${r},${r} 0 0 1 ${b - r},${d}H${a + r}A${r},${r} 0 0 1 ${a},${d - r}V${c + r}A${r},${r} 0 0 1 ${a + r},${c}Z`;
}
function stitchify() {
  const els = $$('[data-stitch], .card, .sh-tools, .sec-head, .beat, .impact-head, .ws-step, .nav-menu a, .btn, .ftab, .patch, .chip, .fp-warn, .g-slots button, .impact-photo, .quilt');
  if (!els.length) return;
  const draw = (el) => {
    const svg = el._seam; if (!svg) return;
    const w = el.offsetWidth, h = el.offsetHeight; if (!w || !h) return;
    const cs = getComputedStyle(el);
    const small = h < 64;
    const inset = parseFloat(cs.getPropertyValue('--seam-inset')) || (small ? 5 : 10);
    const rad = parseFloat(cs.borderTopLeftRadius) || 0;
    const len = small ? 7 : 11, gap = small ? 5 : 7, per = len + gap;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const dpath = seamPath(w, h, inset, rad);
    svg.querySelectorAll('path').forEach((p) => p.setAttribute('d', dpath));
    const [hole, sh, th, hi] = svg.querySelectorAll('path');
    // needle holes: a tiny dark dot just past each end of every stitch (where the thread goes into the cloth)
    const o = 1.9;
    hole.style.strokeDasharray = `0.01 ${len + o * 2} 0.01 ${gap - o * 2}`;
    hole.style.setProperty('--o0', o + 'px');
    sh.style.strokeDasharray = th.style.strokeDasharray = `${len} ${gap}`;
    // two-ply twist: the light catches two short slanted bits of each stitch
    const a = len * 0.28, b = len * 0.14;
    hi.style.strokeDasharray = `${a} ${b} ${a} ${per - 2 * a - b}`;
    hi.style.setProperty('--o0', (-len * 0.1).toFixed(2) + 'px');
    svg.style.setProperty('--per', per + 'px');
  };
  const ro = 'ResizeObserver' in window ? new ResizeObserver((en) => en.forEach((e) => draw(e.target))) : null;
  els.forEach((el) => {
    if (el._seam || el.closest('.no-stitch')) return;
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'seam'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    ['seam-hole', 'seam-shadow', 'seam-thread', 'seam-hi'].forEach((c) => { const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('class', c); svg.appendChild(p); });
    el._seam = svg; el.appendChild(svg); el.classList.add('has-seam');
    draw(el); if (ro) ro.observe(el);
  });
  if (!ro) addEventListener('resize', () => els.forEach(draw));
}

/* ---------------- Thread of Love ----------------
   One long twisted thread runs behind the whole story. It sews itself as you scroll, swinging from side to
   side between the sections, and at the "Say hi" section it loops into a heart. */
let love = null;
function initLoveThread() {
  const main = $('#main'), end = $('#contact');
  if (!main || !end) return;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'love-thread'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  const mk = (c) => { const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('class', c); svg.appendChild(p); return p; };
  // the twist highlight only shows on thread that is already sewn: masked by a copy of the sewn path
  const defs = document.createElementNS(SVGNS, 'defs'), mask = document.createElementNS(SVGNS, 'mask');
  mask.setAttribute('id', 'ltMask'); mask.setAttribute('maskUnits', 'userSpaceOnUse');
  const mp = document.createElementNS(SVGNS, 'path'); mp.setAttribute('class', 'lt-mask'); mask.appendChild(mp); defs.appendChild(mask); svg.appendChild(defs);
  const shadow = mk('lt-shadow'), base = mk('lt-base'), twist = mk('lt-twist');
  twist.setAttribute('mask', 'url(#ltMask)');
  // the needle that pulls the thread: a steel shaft with an eye, pointing the way the seam goes
  const knot = document.createElementNS(SVGNS, 'g'); knot.setAttribute('class', 'lt-needle');
  knot.innerHTML = '<path class="ln-shadow" d="M-6 0 L30 0"/><path class="ln-steel" d="M-6 0 L30 0"/><ellipse class="ln-eye" cx="-1" cy="0" rx="3.2" ry="1.1"/><path class="ln-shine" d="M3 -0.8 L24 -0.6"/>';
  svg.appendChild(knot);
  main.prepend(svg);
  love = { svg, paths: [shadow, base, twist, mp], mask, knot, len: 0, endY: 0 };
  const build = () => {
    const W = main.clientWidth, H = main.offsetHeight, mob = W < 760;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    ['x', 'y'].forEach((a) => mask.setAttribute(a, '-20')); mask.setAttribute('width', W + 40); mask.setAttribute('height', H + 40);
    const top = (el) => { let y = 0; for (let n = el; n && n !== main; n = n.offsetParent) y += n.offsetTop; return y; };
    const secs = $$('#main > section').filter((s) => s.offsetTop < end.offsetTop && s.offsetHeight > 0);
    const edge = mob ? 14 : Math.max(26, W * 0.05);
    // the heart sits just above the "Say hi" card
    const hx = W / 2, hy = top(end) - (mob ? 10 : 20), hs = mob ? 30 : 46;
    // through the 3D scenes the thread runs down the left edge (it never crosses the pictures);
    // between the content sections it swings from side to side, mostly hidden behind the cards
    const L = edge, R = W - edge, pts = [];
    let side = L;
    secs.slice(1).forEach((s) => {
      const t0 = top(s), h = s.offsetHeight;
      if (s.classList.contains('scene')) {
        // through a 3D scene it sews a soft wavy seam down the edge (a straight line read as a stray mark)
        side = L; const a = t0 + Math.min(140, h * 0.1), b = t0 + h - Math.min(140, h * 0.1), amp = mob ? 6 : 16;
        const n = Math.max(2, Math.round((b - a) / (mob ? 260 : 320)));
        for (let k = 0; k <= n; k++) pts.push([L + (k % 2 ? amp : -amp * 0.4), a + ((b - a) * k) / n]);
      }
      else { side = side === L ? R : L; pts.push([side, t0 + Math.min(h * 0.5, 600)]); }
    });
    let [px, py] = [L, top(secs[0]) + secs[0].offsetHeight * 0.8];
    let d = `M${px},${py}`;
    pts.forEach(([x, y]) => { const my = (py + y) / 2; d += ` C${px},${my} ${x},${my} ${x},${y}`; px = x; py = y; });
    // swing in to the bottom point of the heart, then sew its two lobes and close
    const by = hy + hs * 0.9;
    d += ` C${px},${(py + by) / 2} ${hx},${by - hs * 2} ${hx},${by}`;
    d += ` C${hx - hs * 1.9},${by - hs * 1.05} ${hx - hs * 0.9},${by - hs * 2.4} ${hx},${by - hs * 1.45}`;
    d += ` C${hx + hs * 0.9},${by - hs * 2.4} ${hx + hs * 1.9},${by - hs * 1.05} ${hx},${by}`;
    love.paths.forEach((p) => p.setAttribute('d', d));
    love.len = base.getTotalLength(); love.endY = by;
    [shadow, base, mp].forEach((p) => { p.style.strokeDasharray = love.len + ' ' + love.len; });
    drawLove();
  };
  love.build = build;
  build();
  if ('ResizeObserver' in window) { let raf = 0; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(build); }).observe(main); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(build);
}
function drawLove() {
  if (!love || !love.len) return;
  const r = love.svg.getBoundingClientRect(), vh = window.innerHeight;
  // how far down the page the needle has sewn: just below the middle of the screen
  const yNow = vh * 0.62 - r.top;
  const done = reduced() ? 1 : clamp(yNow / love.endY);
  // find the length along the path whose point is at that height (the path always goes down, so bisect)
  let lo = 0, hi = love.len;
  if (done >= 1) lo = hi; else for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (love.paths[1].getPointAtLength(m).y < yNow) lo = m; else hi = m; }
  const L = done >= 1 ? love.len : lo;
  const off = (love.len - L).toFixed(1);
  [0, 1, 3].forEach((k) => { love.paths[k].style.strokeDashoffset = off; });
  const p = love.paths[1].getPointAtLength(L), q = love.paths[1].getPointAtLength(Math.max(0, L - 6));
  const ang = (Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI;
  love.knot.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${ang.toFixed(1)})`);
  love.svg.classList.toggle('is-heart', L >= love.len - 2);
}

/* ---------------- Nav ---------------- */
const NAV_MAP = { home: 'home', story: 'story', workshop: 'workshop', bed: 'workshop', impact: 'impact', journey: 'journey', 'fabric-guide': 'fabric-guide', team: 'team', contact: 'contact', play: 'contact', ending: 'contact' };
let navLinks = [], navSecs = [], navCur = '';
function initNav() {
  const nav = $('#nav'), burger = $('#navBurger');
  navLinks = $$('[data-nav]');
  navSecs = Object.keys(NAV_MAP).map((id) => document.getElementById(id)).filter(Boolean);
  burger.addEventListener('click', () => {
    const o = !nav.classList.contains('is-open'); nav.classList.toggle('is-open', o);
    burger.setAttribute('aria-expanded', o); burger.setAttribute('aria-label', o ? 'Close menu' : 'Open menu');
  });
  $$('#navMenu a').forEach((a) => a.addEventListener('click', () => { nav.classList.remove('is-open'); burger.setAttribute('aria-expanded', 'false'); }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { nav.classList.remove('is-open'); burger.focus(); } });
}
function updateNav() {
  const mid = window.innerHeight * 0.45;
  let id = 'home';
  for (const s of navSecs) if (s.getBoundingClientRect().top <= mid) id = NAV_MAP[s.id];
  if (id !== navCur) {
    navCur = id;
    navLinks.forEach((a) => { const on = a.dataset.nav === id; a.classList.toggle('is-active', on); if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
  }
  const max = document.documentElement.scrollHeight - window.innerHeight;
  $('#navProgress').style.transform = 'scaleX(' + (max > 0 ? window.scrollY / max : 0).toFixed(4) + ')';
}

/* ---------------- Motion ----------------
   Motion is always on; there is no on/off button. The only exception is a visitor whose device asks for
   reduced motion (an accessibility setting): then the calm version shows, and it follows the setting live. */
function initMotion() {
  const mq = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  if (!mq) return;
  const apply = () => { const r = mq.matches; if (r === reduced()) return; root.classList.toggle('reduce-motion', r); emit('motion', r); };
  if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply);
}

/* ---------------- Scroll-driven scene text (beats, workshop steps, impact) ---------------- */
let beatScenes = [], wsSec, wsSteps = [], wsMeter, wsNow, wsCur = -1, impactSec, stats = [], thanks, impactDone = false;
function initScenes() {
  beatScenes = $$('.scene').map((sec) => ({ sec, beats: $$('[data-beat]', sec).map((el) => ({ el, r: el.dataset.beat.split(',').map(Number), on: false })) }));
  wsSec = $('#workshop'); wsSteps = $$('.ws-step'); wsMeter = $('#wsMeter'); wsNow = $('#wsNow');
  impactSec = $('#impact'); stats = $$('.stat'); thanks = $('.impact-thanks');
  $$('.odo').forEach(buildOdo);
}
function updateScenes() {
  for (const { sec, beats } of beatScenes) {
    if (!beats.length) continue;
    const p = progress(sec);
    const r = sec.getBoundingClientRect();
    const live = r.bottom > 0 && r.top < window.innerHeight;
    for (const b of beats) {
      const on = live && p >= b.r[0] && p < b.r[1];
      if (on !== b.on) {
        b.on = on; b.el.classList.toggle('is-on', on);
        $$('[data-split]', b.el).forEach((s) => s.classList.toggle('is-in', on));
      }
    }
  }
  if (wsSec) {
    const p = progress(wsSec);
    const idx = Math.min(5, Math.floor(p * 6));
    if (idx !== wsCur) {
      wsCur = idx;
      wsSteps.forEach((s, i) => { s.classList.toggle('is-on', i === idx); s.classList.toggle('is-done', i < idx); if (i === idx) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current'); });
      if (wsNow) wsNow.textContent = 'Step ' + (idx + 1) + ' of 6';
    }
    wsMeter.style.transform = 'scaleX(' + p.toFixed(3) + ')';
  }
  if (impactSec) {
    const r = impactSec.getBoundingClientRect();
    const live = r.bottom > 0 && r.top < window.innerHeight;
    const p = progress(impactSec);
    stats.forEach((s) => {
      const on = live && p >= +s.dataset.at;
      if (on !== s.classList.contains('is-on')) { s.classList.toggle('is-on', on); rollOdo($('.odo', s), on); }
    });
    if (thanks) thanks.classList.toggle('is-on', live && p >= 0.82);
    const done = live && p >= 0.75;
    if (done && !impactDone) emit('impact:done');
    impactDone = done;
  }
}
function fmt(n) { return n.toLocaleString('en-US'); }
function buildOdo(el) {
  const to = +el.dataset.to, txt = fmt(to);
  el.setAttribute('aria-label', txt + (el.dataset.plus ? '+' : '') + (el.dataset.unit ? ' ' + el.dataset.unit : ''));
  el.innerHTML = '';
  for (const c of txt) {
    if (/\d/.test(c)) {
      const col = document.createElement('span'); col.className = 'odo-col'; col.setAttribute('aria-hidden', 'true');
      const strip = document.createElement('span'); strip.innerHTML = '<i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i>';
      strip.dataset.d = c; const size = document.createElement('span'); size.className = 'odo-size'; strip.className = 'odo-strip'; size.textContent = c; col.append(size, strip); el.appendChild(col);
    } else { const s = document.createElement('span'); s.className = 'odo-sep'; s.textContent = c; s.setAttribute('aria-hidden', 'true'); el.appendChild(s); }
  }
  if (el.dataset.plus) { const p = document.createElement('span'); p.className = 'odo-plus'; p.textContent = '+'; p.setAttribute('aria-hidden', 'true'); el.appendChild(p); }
  if (el.dataset.unit) { const u = document.createElement('span'); u.className = 'odo-unit'; u.textContent = el.dataset.unit; u.setAttribute('aria-hidden', 'true'); el.appendChild(u); }
  if (!root.classList.contains('js')) rollOdo(el, true);
}
function rollOdo(el, on) {
  if (!el) return;
  $$('.odo-strip', el).forEach((s, i) => {
    s.style.transitionDelay = (i * 0.12) + 's';
    s.style.transform = 'translateY(' + (on ? -(+s.dataset.d) * 1.05 : 0) + 'em)';
  });
}

/* ---------------- Journey: the thread draws itself as you scroll ---------------- */
let jSec, jPath, jLen = 0;
function initJourney() {
  jSec = $('#journey'); jPath = $('#journeyPath');
  if (jPath) { jLen = jPath.getTotalLength(); jPath.style.strokeDasharray = jLen; jPath.style.strokeDashoffset = jLen; }
  const items = $$('.week');
  if (!('IntersectionObserver' in window)) { items.forEach((i) => i.classList.add('is-in')); return; }
  const io = new IntersectionObserver((en) => en.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });
  items.forEach((i) => io.observe(i));
}
function updateJourney() {
  if (!jPath) return;
  const r = jSec.getBoundingClientRect(), vh = window.innerHeight;
  const p = clamp((vh * 0.7 - r.top) / r.height);
  jPath.style.strokeDashoffset = (jLen * (1 - p)).toFixed(1);
}

/* ---------------- Fabric guide (tabs) ---------------- */
function initGuide() {
  const tabs = $$('.ftab');
  const select = (t, focus) => {
    tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; const p = document.getElementById(x.getAttribute('aria-controls')); if (p) p.hidden = !on; });
    if (focus) t.focus();
    const id = t.dataset.fabric;
    const fb = $('#viewerFallback'); if (fb) fb.className = 'swatch-big sw-' + id;
    emit('fabric:select', id);
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (k) { e.preventDefault(); select(tabs[(i + k + tabs.length) % tabs.length], true); }
      if (e.key === 'Home') { e.preventDefault(); select(tabs[0], true); }
      if (e.key === 'End') { e.preventDefault(); select(tabs[tabs.length - 1], true); }
    });
  });
  $$('.tool').forEach((b) => b.addEventListener('click', () => emit('viewer:tool', b.dataset.tool)));

}

/* ---------------- Lazy YouTube (no autoplay until you click) ---------------- */
function initYT() {
  $$('.yt').forEach((box) => {
    const id = box.dataset.yt, shorts = box.dataset.shorts;
    if (shorts) box.classList.add('is-shorts');
    const b = document.createElement('button'); b.type = 'button';
    b.setAttribute('aria-label', 'Play video: ' + box.dataset.title);
    b.style.backgroundImage = 'url(https://i.ytimg.com/vi/' + id + '/hqdefault.jpg)';
    b.innerHTML = '<span class="yt-title">' + box.dataset.title + '</span>';
    b.addEventListener('click', () => {
      const f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0';
      f.title = box.dataset.title; f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.allowFullscreen = true;
      box.innerHTML = ''; box.appendChild(f);
    });
    box.appendChild(b);
  });
}

/* ---------------- Team quilt ---------------- */
function initTeam() {
  const patches = $$('.patch[data-member]');
  const select = (p, focus) => {
    patches.forEach((x) => x.setAttribute('aria-pressed', String(x === p)));
    $$('.member').forEach((m) => { m.hidden = m.id !== 'member-' + p.dataset.member; });
    if (focus) p.focus();
    emit('team:select', p.dataset.member);
  };
  patches.forEach((p, i) => {
    p.addEventListener('click', () => select(p));
    p.addEventListener('keydown', (e) => {
      const k = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key];
      if (k) { e.preventDefault(); select(patches[(i + k + patches.length) % patches.length], true); }
    });
    if (finePointer()) {
      p.addEventListener('pointermove', (e) => {
        if (reduced()) return;
        const r = p.getBoundingClientRect();
        p.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 22).toFixed(1) + 'deg');
        p.style.setProperty('--rx', (-((e.clientY - r.top) / r.height - 0.5) * 22).toFixed(1) + 'deg');
      });
      p.addEventListener('pointerleave', () => { p.style.setProperty('--rx', '0deg'); p.style.setProperty('--ry', '0deg'); });
    }
  });
  if (patches[0]) patches[0].setAttribute('aria-pressed', 'true');
}

/* ---------------- Share ---------------- */
function initShare() {
  const b = $('#shareBtn'); if (!b) return;
  b.addEventListener('click', async () => {
    const data = { title: 'Em Ấm · Soft beds for little friends', text: 'Gom chút cũ, may thành chút thương. Gather a little old, sew a little love: 9 handmade beds for rescue dogs.', url: location.href.split('#')[0] };
    try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(data.url); toast('Link copied! Thank you for sharing.'); }
    catch (e) { toast('Copy this link: ' + data.url); }
  });
}

/* ---------------- Pet buttons (keyboard-friendly way to play with the 3D friends) ---------------- */
function initPets() { $$('[data-pet]').forEach((b) => b.addEventListener('click', () => emit('pet', b.dataset.pet))); }

/* ---------------- Magnetic buttons ---------------- */
function initMagnetic() {
  if (!finePointer()) return;
  $$('.btn').forEach((b) => {
    b.addEventListener('pointermove', (e) => {
      if (reduced()) return;
      const r = b.getBoundingClientRect();
      b.style.setProperty('--mx', ((e.clientX - r.left - r.width / 2) * 0.22).toFixed(1) + 'px');
      b.style.setProperty('--my', ((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1) + 'px');
    });
    b.addEventListener('pointerleave', () => { b.style.setProperty('--mx', '0px'); b.style.setProperty('--my', '0px'); });
  });
}

/* ---------------- One scroll loop for the UI ---------------- */
let ticking = false;
function onScroll() { if (ticking) return; ticking = true; requestAnimationFrame(() => { ticking = false; updateNav(); updateScenes(); updateJourney(); drawLove(); }); }

/* ---------------- Heading cards rise into place when their section arrives ---------------- */
function initHeads() {
  const heads = $$('.sec-head, .impact-head');
  if (!('IntersectionObserver' in window) || reduced()) { heads.forEach((h) => h.classList.add('is-in')); return; }
  const io = new IntersectionObserver((en) => en.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: 0.2 });
  heads.forEach((h) => io.observe(h));
}

/* Opening: the sewn world starts pale, like plain linen, and fills with colour while the logo is stitched
   and Bông and Len walk in. Nothing waits for it: links and buttons work from the first moment. */
function initWake() {
  if (reduced() || window.scrollY > 60) return;
  root.classList.add('is-waking');
  let done = false;
  const go = () => { if (done) return; done = true; root.classList.add('is-awake'); setTimeout(() => root.classList.remove('is-waking', 'is-awake'), 3200); };
  on('world:awake', go); setTimeout(go, 1600); // never sit pale while the 3D is still loading
  addEventListener('scroll', go, { once: true, passive: true });
}

function init() {
  root.classList.add('intro-done');
  initBackdrop(); initHeads(); initWake();
  initSplit(); initNav(); initMotion(); initScenes(); initJourney(); initGuide(); initYT(); initTeam(); initShare(); initPets(); initMagnetic(); stitchify(); initLoveThread();
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();
  // If the 3D world never shows up (old browser, offline CDN), switch to the 2D look
  const fail = setTimeout(() => { if (!hasFired('world:ready')) root.classList.add('no-3d'); }, 9000);
  on('world:ready', () => { clearTimeout(fail); root.classList.remove('no-3d'); });
  on('world:fail', () => { clearTimeout(fail); root.classList.add('no-3d'); });
}
init();
