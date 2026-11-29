// Paints the big embroidered backdrop pictures off the main thread (see Backdrop.startPainter in backdrop.js).
// In: { id, key, w, h, seed }  →  Out: { id, key, blob } (a JPEG of the finished picture) or { id, key, err }.
import { Kit, ART, THEMES, setLinen } from './stitchart.js';

const linen = fetch(new URL('../images/tex/linen.webp', import.meta.url))
  .then((r) => r.blob()).then((b) => createImageBitmap(b)).then((bm) => setLinen(bm)).catch(() => {});

self.onmessage = async (e) => {
  const { id, key, w, h, seed } = e.data;
  try {
    await linen;
    const c = new OffscreenCanvas(w, h);
    const T = THEMES[id];
    ART[T.art](new Kit(c.getContext('2d'), w, h, seed), T);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    self.postMessage({ id, key, blob });
  } catch (err) {
    self.postMessage({ id, key, blob: null, err: String(err) });
  }
};
