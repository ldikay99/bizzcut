// vendor/fx.py card effects: orbit (reels circling your head), carousel-spin (a 3D carousel that slows to a stop),
// lineup (numbered tiles in an arc). Cards are the clip's images, or 10 frames of the cut each with its own look
// (fx.card / fx.vary) when it has none.
import type { Fx } from '../anim';
import { clamp, easeBack, easeOut, num } from '../anim';
import { F } from '../fonts';
import type { Frame, State } from '../frame';
import { register } from '../frame';
import type { Img } from '../raster';
import { Img as RImg, alphaComposite, roundedRect, rrect, shadowed, textImg } from '../raster';
import { items } from './cards';

const CREAM = [244, 233, 216] as const;
const NAMES = ['The Noise', 'The Lineup', 'Locked On', 'Orbit', 'Lean-In', 'Backdrop Word', 'Spotlight', 'The Bill',
  'Moody', 'Swipe', 'The To-Do', 'Comment Box', 'The Tap', 'Pause & Point', 'Uninstall', 'Reel Frame',
  'Shortcut Rain', 'Reject Stamp', 'Countdown Flip', 'Rabbit Hole', 'Cover Star', 'Scribble'];

const isImage = (p: string) => /\.(png|jpe?g|webp)$/i.test(p);
const isVideo = (p: string) => /\.(mp4|mov|m4v|webm)$/i.test(p);
const noImages = (v: unknown) => v === undefined || v === null || String(v).trim() === '';
/** images the preview can fetch: none (frames of the cut), '@t' grabs, clips and image files (folders: engine only) */
export const cardsDrawable = (o: Record<string, unknown>) => noImages(o.images) || items(o.images).every((it) => it.kind !== 'path' || isImage(it.path) || isVideo(it.path));

/**
 * The card sources of fx.load_cards / render._thumbs: the images param (resolve_refs grabs '@t' frames of the cut,
 * ungraded; videos give their frame at 1 s), else 10 frames of the cut at (j + 0.5) / 10. Null until all loaded.
 */
function sources(C: Frame, e: Fx): ImageBitmap[] | null {
  const out: ImageBitmap[] = [];
  let missing = false;
  if (noImages(e.o.images)) {
    const url = C.S.cutUrl;
    if (!url) return null;
    const n = C.S.meta.n;
    for (let j = 0; j < 10; j++) {
      const idx = Math.trunc((n * (j + 0.5)) / 10);
      const b = C.S.bitmap(`thumb:${idx}`, url, (idx + 0.5) / C.fps);
      if (b) out.push(b);
      else missing = true;
    }
  } else {
    for (const it of items(e.o.images)) {
      const url = it.kind === 'own' ? C.S.cutUrl : C.S.mediaUrl(it.kind === 'clip' ? it.src : it.path);
      if (!url) continue;
      const b = it.kind === 'path' ? C.S.bitmap(`still:${it.raw}`, url, isVideo(it.path) ? 1.0 : undefined) : C.S.bitmap(`still:${it.raw}`, url, it.t);
      if (b) out.push(b);
      else missing = true;
    }
  }
  if (missing) {
    C.S.pending('card images');
    return null;
  }
  return out;
}

const KINDS = ['pop', 'bw', 'warm', 'cool', 'moody'] as const;

/** fx.grade on a straight-alpha RGBA buffer (fx.vary gives each card one of these looks) */
function gradePixels(p: Uint8ClampedArray, kind: (typeof KINDS)[number]) {
  const cl = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
  for (let i = 0; i < p.length; i += 4) {
    let r = p[i] / 255;
    let g = p[i + 1] / 255;
    let b = p[i + 2] / 255;
    const l = r * 0.299 + g * 0.587 + b * 0.114;
    if (kind === 'bw') r = g = b = cl((l - 0.5) * 1.25 + 0.5);
    else if (kind === 'warm') [r, g, b] = [cl(r * 1.08 + 0.02), cl(g + 0.02), cl(b * 0.86 + 0.02)];
    else if (kind === 'cool') [r, g, b] = [cl(r * 0.9), cl(g), cl(b * 1.1)];
    else if (kind === 'pop') {
      const f = (v: number) => cl((l + (v - l) * 1.35 - 0.5) * 1.12 + 0.5);
      [r, g, b] = [f(r), f(g), f(b)];
    } else {
      const f = (v: number, sh: number, hi: number) => cl((cl(l + (v - l) * 0.6) ** 1.3 * 0.88 + (1 - l) * sh + l * hi - 0.42) * 1.12 + 0.42);
      [r, g, b] = [f(r, -0.03, 0.05), f(g, 0.035, 0.015), f(b, 0.065, -0.04)];
    }
    p[i] = Math.trunc(r * 255);
    p[i + 1] = Math.trunc(g * 255);
    p[i + 2] = Math.trunc(b * 255);
  }
}

/** fx.card: a 9:16 rounded card (cover-cropped), thin dark rim, soft shadow; look = fx.vary's grade */
export function reelCard(src: ImageBitmap, w: number, look: number | null, radius = 0.07): Img {
  w = Math.max(2, Math.trunc(w));
  const h = Math.trunc((w * 16) / 9);
  const sw = src.width;
  const sh = src.height;
  const s = Math.max(w / sw, h / sh);
  const rw = Math.max(w, Math.trunc(sw * s));
  const rh = Math.max(h, Math.trunc(sh * s));
  const l = Math.trunc((rw - w) / 2);
  const t = Math.trunc((rh - h) / 2);
  const im = new RImg(w, h);
  im.g.drawImage(src, (l * sw) / rw, (t * sh) / rh, (w * sw) / rw, (h * sh) / rh, 0, 0, w, h);
  if (look !== null) {
    const d = im.g.getImageData(0, 0, w, h);
    gradePixels(d.data, KINDS[look % 5]);
    im.g.putImageData(d, 0, 0);
  }
  const r = Math.trunc(w * radius);
  im.g.globalCompositeOperation = 'destination-in';
  roundedRect(im.g, [0, 0, w - 1, h - 1], r, [0, 0, 0, 255]);
  im.g.globalCompositeOperation = 'source-over';
  roundedRect(im.g, [0, 0, w - 1, h - 1], r, null, [0, 0, 0, 70], 2);
  return shadowed(im, Math.max(6, Math.trunc(w / 16)), Math.trunc(w / 22), 150);
}

/** the clip's cards at width cw (cached per clip; built once every source has loaded) */
function cardsOf(C: Frame, e: Fx, st: State, cw: number): Img[] | null {
  const key = `cards:${cw}`;
  const hit = st.get(key) as Img[] | undefined;
  if (hit) return hit;
  const src = sources(C, e);
  if (!src || !src.length) return null;
  const look = noImages(e.o.images);
  const cards = src.map((b, i) => reelCard(b, cw, look ? i : null));
  st.set(key, cards);
  return cards;
}

// ---------- orbit ----------
register({
  name: 'orbit',
  supports: cardsDrawable,
  draw(C, e, st) {
    const K = Math.trunc(num(e, 'count', 6));
    const cw = Math.trunc(C.W * num(e, 'size', 0.2));
    const cards = cardsOf(C, e, st, cw);
    if (!cards || K <= 0) return;
    const intro = easeOut(C.lt / 0.4);
    const out = clamp((e.d - C.lt) / 0.25);
    const rx = C.W * 0.38 * intro;
    const ry = Math.max(C.fw * 1.5, C.H * 0.1);
    const oy = C.fy + C.fw * 0.9;
    const speed = num(e, 'speed', 1.9);
    const its: [number, number, number][] = [];
    for (let i = 0; i < K; i++) {
      const th = (i * 2 * Math.PI) / K + C.lt * speed;
      its.push([Math.sin(th), th, i]);
    }
    its.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    for (const [depth, th, i] of its) {
      C.place(cards[i % cards.length], C.fx + rx * Math.cos(th), oy + ry * Math.sin(th), (0.78 + (0.24 * (depth + 1)) / 2) * (0.5 + 0.5 * intro), -6 * Math.cos(th), out * clamp(C.lt / 0.15), depth < 0, depth >= 0);
    }
  },
});

// ---------- carousel-spin ----------
const DIM = `
uniform sampler2D u_src;
uniform vec3 u_face;
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 p = v_px - 0.5;
  float d = pow((p.x - u_face.x) / (u_eng.x * 0.55), 2.0) + pow((p.y - (u_face.y + u_eng.y * 0.15)) / (u_eng.y * 0.5), 2.0);
  float dim = 1.0 - u_k * 0.5 * clamp(d, 0.0, 1.0) - u_k * 0.12;
  float m = matteAt(v_px);
  o = vec4(s.rgb * (dim * (1.0 - m) + m), s.a);
}`;

register({
  name: 'carousel-spin',
  supports: cardsDrawable,
  draw(C, e, st) {
    const cw = Math.trunc(C.W * num(e, 'size', 0.3));
    const k = clamp(C.lt / 0.3) * clamp((e.d - C.lt) / 0.25);
    if (k > 0) C.filter(C.gl.fx('carousel-dim', DIM), { u_face: [C.fx, C.fy, C.fw], u_k: k }, true);
    const cards = cardsOf(C, e, st, cw);
    if (!cards) return;
    const n = cards.length;
    const K = Math.trunc(num(e, 'count', Math.max(6, Math.min(12, n))));
    if (K <= 0) return;
    const p = clamp(C.lt / e.d);
    const spin = num(e, 'turns', 1.1) * 2 * Math.PI * (1 - (1 - p) ** 2.4);
    const intro = easeOut(C.lt / 0.45);
    const out = clamp((e.d - C.lt) / 0.25);
    const R = C.W * 0.56 * intro;
    const ry = C.H * 0.07;
    const cy = C.fy + C.fw * 1.8;
    const its: [number, number, number][] = [];
    for (let i = 0; i < K; i++) its.push([Math.cos((i * 2 * Math.PI) / K + spin), (i * 2 * Math.PI) / K + spin, i]);
    its.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    for (const [depth, th, i] of its) {
      const src = cards[(i * (n % 3 ? 3 : 2)) % n]; // spread similar covers apart
      const sx = Math.max(0.06, Math.abs(Math.cos(th)) ** 0.6);
      const s = (0.72 + (0.34 * (depth + 1)) / 2) * (0.5 + 0.5 * intro);
      const w2 = Math.max(2, Math.trunc(src.w * s * sx));
      const h2 = Math.max(2, Math.trunc(src.h * s));
      const a = out * clamp(C.lt / 0.12) * (0.85 + 0.15 * depth);
      if (a <= 0) continue;
      const X = Math.round(C.fx + R * Math.sin(th) - w2 / 2);
      const Y = Math.round(cy + ry * depth - h2 / 2);
      // the far side is the darkened copy (rgb * 0.55)
      const dk = depth < 0 ? 0.55 : 1;
      C.quad(C.S.texOf(src), [w2, 0, X, 0, h2, Y], { alpha: a, mode: depth < 0 ? 1 : 2, color: [dk, dk, dk, 1] });
    }
  },
});

// ---------- lineup ----------
function lineupTile(i: number, name: string, tw: number): Img {
  const im = rrect(tw, Math.trunc(tw * 1.25), tw * 0.16, [24, 24, 28, 225], [255, 255, 255, 60], 2);
  const nm = textImg(String(i + 1).padStart(2, '0'), tw * 0.42, 'serif', CREAM);
  alphaComposite(im, nm, Math.trunc((tw - nm.w) / 2), Math.trunc(tw * 0.04));
  const words = name.split(' ');
  const half = Math.trunc(words.length / 2) || 1;
  const lines = name.length > 10 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [name];
  const f = F('ui', tw * 0.15);
  lines.filter((l) => l).forEach((ln, j) => f.draw(im.g, tw / 2, tw * (0.78 + 0.19 * j), ln, 'rgba(255,255,255,0.9216)', 'mm'));
  return shadowed(im, 8, 5, 90);
}

register({
  name: 'lineup',
  draw(C, e, st) {
    const names = (e.o.text !== undefined && e.o.text !== null ? String(e.o.text) : NAMES.join('|')).split('|');
    const tw = Math.trunc(C.W * 0.105);
    let tiles = st.get('tiles') as Img[] | undefined;
    if (!tiles) st.set('tiles', (tiles = names.map((n, i) => lineupTile(i, n, tw))));
    const n = tiles.length;
    const outer = Math.ceil(n / 2 + 0.5);
    const inner = n - outer;
    const cx = (C.W / 2) * 0.6 + C.fx * 0.4;
    const cy = C.fy + C.fw * 0.3;
    const slots: [number, number, number][] = [];
    for (const [cnt, R] of [[outer, C.W * 0.47], [inner, C.W * 0.33]] as [number, number][]) {
      for (let k = 0; k < cnt; k++) {
        const a = Math.PI * (0.94 - (0.88 * k) / Math.max(1, cnt - 1));
        slots.push([cx + R * Math.cos(a), cy - R * Math.sin(a) * 1.05, ((a - Math.PI / 2) * 180 * 0.3) / Math.PI]);
      }
    }
    const out = clamp((e.d - C.lt) / 0.2);
    slots.slice(0, n).forEach(([x, y, r], i) => {
      const t0 = 0.035 * i;
      if (C.lt < t0) return;
      const k = easeBack((C.lt - t0) / 0.3);
      C.place(tiles![i], x, y + (1 - k) * 40, 0.5 + 0.5 * k, r, clamp((C.lt - t0) / 0.1) * out, true);
    });
  },
});
