// Shared helpers + a tiny event bus that connects the HTML UI and the 3D world.
export const doc = document;
export const root = document.documentElement;
export const $ = (s, c = document) => c.querySelector(s);
export const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const remap = (v, a, b) => clamp((v - a) / (b - a));
export const reduced = () => root.classList.contains('reduce-motion');
export const isMobile = () => window.matchMedia('(max-width: 760px)').matches;
export const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Progress of a section: for tall sticky scenes 0→1 while pinned, otherwise 0→1 while crossing the viewport. */
export function progress(el) {
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  const travel = r.height - vh;
  if (travel > 40) return clamp(-r.top / travel);
  return clamp((vh - r.top) / (vh + r.height));
}

const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));
// Let late listeners know about one-time events (e.g. world ready)
const fired = new Set();
export const emitOnce = (name, detail) => { fired.add(name); emit(name, detail); };
export const hasFired = (name) => fired.has(name);

let toastT;
export function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), 2600);
}
