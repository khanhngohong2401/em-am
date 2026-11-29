"""Generate the small tileable fabric textures used by the page UI (run once: python tools/make_textures.py).

Every texture is made from threads, not noise: each warp / weft thread is shaded round (light crown,
dark edges), threads vary a little in thickness and tone (slubs), and a few loose fibres lie on top.
Output: images/tex/*.webp (all tile seamlessly).
"""
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), '..', 'images', 'tex')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


def hexrgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32) / 255


def weave(n, count, warp, weft, gap, slub=0.07, twill=False, depth=0.34):
    """Plain (or 2/1 twill) weave. Returns float RGB n x n."""
    s = n / count
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) + 0.5
    i = np.floor(x / s).astype(int) % count
    j = np.floor(y / s).astype(int) % count
    fx = (x / s) % 1.0
    fy = (y / s) % 1.0
    if twill:
        over = ((i + j) % 3) != 0
    else:
        over = ((i + j) % 2) == 0
    tw = rng.normal(0, slub, count)          # per-thread tone
    tf = rng.normal(0, slub, count)
    prof_x = np.sin(np.clip(fx, 0, 1) * np.pi)   # round thread across its width
    prof_y = np.sin(np.clip(fy, 0, 1) * np.pi)
    crown = np.where(over, prof_x, prof_y)
    # along the thread it dips where it goes under the crossing thread
    along = np.where(over, 0.85 + 0.15 * np.sin(fy * np.pi), 0.85 + 0.15 * np.sin(fx * np.pi))
    tone = np.where(over, tw[i], tf[j])
    base = np.where(over[..., None], warp, weft)
    shade = (1.06 - depth + depth * crown * along + tone)[..., None]
    col = base * shade
    edge = np.minimum(np.where(over, fx, fy), 1 - np.where(over, fx, fy))
    col = np.where((edge < 0.07)[..., None], gap * (0.6 + depth) + col * (0.4 - depth), col)
    return col


def fibres(img, count, color, alpha, length=(4, 14)):
    n = img.shape[0]
    out = img.copy()
    for _ in range(count):
        x0, y0 = rng.uniform(0, n, 2)
        a = rng.uniform(0, np.pi * 2); L = rng.uniform(*length); bend = rng.uniform(-0.6, 0.6)
        for t in np.linspace(0, 1, int(L * 2)):
            ang = a + bend * t
            xx = int(x0 + np.cos(ang) * L * t) % n
            yy = int(y0 + np.sin(ang) * L * t) % n
            out[yy, xx] = out[yy, xx] * (1 - alpha) + color * alpha
    return out


def felt(n, color, var=0.06):
    c = hexrgb(color)
    img = np.ones((n, n, 3), np.float32) * c
    # matted fibres: many short curly strokes, lighter and darker
    img = fibres(img, n * 14, np.clip(c * 1.12, 0, 1), 0.35, (3, 10))
    img = fibres(img, n * 10, c * 0.86, 0.3, (3, 9))
    # soft cloudy density
    low = rng.normal(0, 1, (n // 16, n // 16))
    low = np.array(Image.fromarray(((low - low.min()) / (np.ptp(low) + 1e-6) * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC), np.float32) / 255
    img *= (1 - var + var * 2 * low)[..., None]
    return img


def satin(n, color):
    """Satin-stitch fill: long parallel floss strands at 45°, each one shaded round with a soft sheen."""
    c = hexrgb(color)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    period = n / 32
    u = ((x + y) / np.sqrt(2)) / period
    f = u % 1.0
    idx = np.floor(u).astype(int) % 64
    tone = rng.normal(0, 0.05, 64)[idx]
    prof = np.sin(f * np.pi)
    v = (x - y) / np.sqrt(2)
    # strands end and restart (staggered splits) so it reads as stitches, not stripes
    split = ((v / (n / 3.0) + idx * 0.37) % 1.0)
    gapm = np.clip(np.minimum(split, 1 - split) / 0.03, 0, 1)
    shade = 0.76 + 0.3 * prof * gapm + tone
    sheen = np.exp(-((f - 0.35) ** 2) / 0.01) * 0.18 * gapm
    return np.clip(c * shade[..., None] + sheen[..., None], 0, 1)


def save(name, img, q=86):
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, name), 'WEBP', quality=q, method=6)
    print('wrote', name)


# cream linen for cards and patches
lin = weave(256, 32, hexrgb('#FBF6EC'), hexrgb('#F3EAD9'), hexrgb('#E4D6BF'), 0.04, depth=0.18)
save('linen.webp', fibres(lin, 160, hexrgb('#FFFFFF'), 0.25))
# baby-blue cotton for the page background (when the 3D world is off) and sections
sky = weave(256, 40, hexrgb('#C9EAF8'), hexrgb('#BCE4F5'), hexrgb('#A3D3EA'), 0.03, depth=0.16)
save('cotton-sky.webp', fibres(sky, 120, hexrgb('#FFFFFF'), 0.22))
# soft white cotton for inputs and the nav
wh = weave(256, 44, hexrgb('#FFFEFA'), hexrgb('#FBF7EF'), hexrgb('#EDE5D6'), 0.025, depth=0.14)
save('cotton-white.webp', fibres(wh, 80, hexrgb('#FFFFFF'), 0.3))
# denim twill for the footer
den = weave(256, 40, hexrgb('#4A7FC0'), hexrgb('#E8EEF6'), hexrgb('#2D5A92'), 0.06, twill=True)
save('denim.webp', fibres(den, 140, hexrgb('#C9D9EE'), 0.25))
# grey felt (tinted by CSS colour with multiply) for fabric buttons and badges
save('felt.webp', felt(256, '#E9E9E9'))
# white satin floss (tinted by CSS) for embroidered display text
save('satin.webp', satin(256, '#FFFFFF'))
