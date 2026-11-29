// Starts the 3D layer. If WebGL or the three.js CDN is not available, the page keeps working as a normal site.
import { $, emit, emitOnce, root } from '../core.js';

// Only a cheap check here: making a test WebGL context costs as much as the real one (up to ~0.7 s).
// If the real one cannot be made, World throws and the page switches to the 2D look (fail below).
function webglOK() { return !!(window.WebGLRenderingContext || window.WebGL2RenderingContext); }

// Let the 2D logo sew first: building the 3D world keeps the page busy for a moment, which would make the
// needle stutter. Scrolling (or a slow font) never makes anyone wait long.
function logoSewn() {
  const r = document.documentElement;
  return new Promise((res) => {
    if (r.classList.contains('logo-sewn') || window.scrollY > 60) return res();
    const mo = new MutationObserver(() => { if (r.classList.contains('logo-sewn')) { mo.disconnect(); res(); } });
    mo.observe(r, { attributes: true, attributeFilter: ['class'] });
    addEventListener('scroll', res, { once: true, passive: true });
    setTimeout(res, 3800);
  });
}

function fail(err) {
  console.warn('[Em Ấm] 3D is off:', err);
  root.classList.add('no-3d');
  emit('world:fail', String(err));
}

async function start() {
  if (!webglOK()) return fail('WebGL not supported');
  await logoSewn();
  let World;
  try { ({ World } = await import('./world.js')); }
  catch (e) { return fail(e); }
  const canvas = $('#world');
  let world;
  try {
    const mark = (n) => performance.mark && performance.mark('emam:' + n); // timing marks (DevTools → Performance)
    mark('build'); world = new World(canvas); await world.init(); mark('built');
    window.__emam = world; // handy for debugging in the console
    // compile the first scene's shaders in parallel before drawing: no frozen page while the GPU prepares
    await world.prepare(); mark('compiled');
    world.frame(); mark('first-frame');
    world.start();
  } catch (e) { return fail(e); }
  requestAnimationFrame(() => emitOnce('world:ready'));

  // Lazy: the 360° viewer and the game only load when you scroll near them.
  const lazy = (sel, loader) => {
    const el = $(sel); if (!el) return;
    const io = new IntersectionObserver(async (es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      try { await loader(el); } catch (e) { console.warn('[Em Ấm] could not start', sel, e); el.closest('.viewer, .game')?.classList.add('is-fallback'); }
    }, { rootMargin: '600px 0px' });
    io.observe(el);
  };
  lazy('#fabricCanvas', async (el) => { const { FabricViewer } = await import('./fabric360.js'); window.__emamViewer = new FabricViewer(el); });
  lazy('#gameCanvas', async (el) => { const { SewGame } = await import('./sewgame.js'); window.__emamGame = new SewGame(el); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
