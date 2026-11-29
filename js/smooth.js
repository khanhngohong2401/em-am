// Smooth scrolling for mouse wheels and in-page links (no library).
// The wheel sets a target; every frame the page glides a fraction of the way there
// (frame-rate independent). Touch screens keep their native momentum scrolling.
// Reduced motion = plain native scrolling.
import { $, reduced, clamp } from './core.js';

const html = document.documentElement;
let target = window.scrollY, current = window.scrollY, running = false, last = 0, anim = null;
const go = (y) => window.scrollTo({ top: y, left: 0, behavior: 'instant' });
const maxY = () => Math.max(0, html.scrollHeight - window.innerHeight);

function canScrollInside(el, dy) {
  for (let n = el; n && n !== document.body && n !== html; n = n.parentElement) {
    if (!(n instanceof Element)) continue;
    const s = getComputedStyle(n);
    if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) {
      if ((dy > 0 && n.scrollTop + n.clientHeight < n.scrollHeight - 1) || (dy < 0 && n.scrollTop > 0)) return true;
    }
    if (n.tagName === 'DIALOG' || n.tagName === 'IFRAME') return true;
  }
  return false;
}

function tick(now) {
  if (!running) { last = 0; return; }
  const dt = Math.min(0.05, (now - (last || now)) / 1000 || 1 / 60); last = now;
  if (anim) { // link animation: eased tween
    anim.t += dt / anim.dur; const u = clamp(anim.t);
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    current = anim.from + (anim.to - anim.from) * e; target = current;
    go(current);
    if (u >= 1) { anim = null; running = false; last = 0; return; }
  } else {
    current += (target - current) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - current) < 0.4) { current = target; go(current); running = false; last = 0; return; }
    go(current);
  }
  requestAnimationFrame(tick);
}
const run = () => { if (!running) { running = true; last = 0; requestAnimationFrame(tick); } };

window.addEventListener('wheel', (e) => {
  if (reduced() || e.ctrlKey || e.defaultPrevented) return;
  const dy = e.deltaY * (e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? window.innerHeight : 1);
  if (Math.abs(e.deltaX) > Math.abs(dy)) return;
  if (canScrollInside(e.target, dy)) return;
  e.preventDefault();
  if (!running) { current = window.scrollY; target = current; }
  anim = null;
  target = clamp(target + dy, 0, maxY());
  run();
}, { passive: false });

// keyboard, scrollbar dragging, touch and find-in-page move the page natively: follow them
window.addEventListener('scroll', () => { if (!running) { current = target = window.scrollY; } }, { passive: true });
const stop = () => { running = false; anim = null; current = target = window.scrollY; };
window.addEventListener('keydown', (e) => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) stop(); });
window.addEventListener('touchstart', stop, { passive: true });
window.addEventListener('mousedown', (e) => { if (e.clientX >= html.clientWidth) stop(); }, { passive: true }); // scrollbar

/** Glide to a y position (used by in-page links). */
export function scrollToY(y) {
  y = clamp(y, 0, maxY());
  if (reduced()) { go(y); return; }
  const dist = Math.abs(y - window.scrollY);
  anim = { from: window.scrollY, to: y, t: 0, dur: clamp(0.6 + dist / 4000, 0.6, 1.8) };
  current = window.scrollY; run();
}

document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
  const id = a.getAttribute('href').slice(1); if (!id) return;
  const el = document.getElementById(id); if (!el) return;
  e.preventDefault();
  const pad = parseFloat(getComputedStyle(html).scrollPaddingTop) || 0;
  scrollToY(el.getBoundingClientRect().top + window.scrollY - (el.classList.contains('scene') ? 0 : pad));
  history.pushState(null, '', '#' + id);
  setTimeout(() => { if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }, 50);
});

html.classList.add('has-smooth');
export default { scrollToY };
void $;
