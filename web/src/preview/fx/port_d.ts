// vendor/fx.py card effects: orbit (reels circling your head), carousel-spin (a 3D carousel that slows to a stop),
// lineup (numbered tiles in an arc). Cards are the clip's images, or 10 frames of the cut each with its own look
// (fx.card / fx.vary) when it has none.
import type { Fx } from '../anim';
import type { RGB } from '../anim';
import { clamp, easeBack, easeInout, easeOut, num, rgb } from '../anim';
import { F } from '../fonts';
import type { Frame, State } from '../frame';
import type { Mat3 } from '../gl';
import { mul } from '../gl';
import { register } from '../frame';
import type { Img } from '../raster';
import type { RGBA } from '../raster';
import { Img as RImg, alphaComposite, ellipse, line, polygon, rect, roundedRect, rrect, shadowed, textImg } from '../raster';
import { faceChip } from './social';
import { arrowPts } from './draw';
import { PyRandom } from '../pyrandom';
import { items } from './cards';
import { pushInto } from './push';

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
export function sources(C: Frame, e: Fx): ImageBitmap[] | null {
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

export const KINDS = ['pop', 'bw', 'warm', 'cool', 'moody'] as const;

/** fx.grade on a straight-alpha RGBA buffer (fx.vary gives each card one of these looks) */
export function gradePixels(p: Uint8ClampedArray, kind: (typeof KINDS)[number]) {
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
export function cardsOf(C: Frame, e: Fx, st: State, cw: number): Img[] | null {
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

// ---------- phone-fan ----------
/** fx.lines_fit: shrink by 6% steps until the widest line fits */
function linesFit(lines: string[], maxW: number, kind: 'uib', start: number): number {
  let size = start;
  while (size > 10 && Math.max(...lines.map((l) => F(kind, size).getlength(l))) > maxW) size = Math.trunc(size * 0.94);
  return size;
}

function phoneImg(card: Img, pw: number, ph: number): Img {
  const im = rrect(pw, ph, pw * 0.16, [14, 14, 16, 255]);
  // scr.crop of the centred (pw - 10) x (ph - 10) window, 6 px above centre
  const x0 = Math.trunc((card.w - (pw - 10)) / 2);
  const y0 = Math.trunc((card.h - (ph - 10)) / 2) - 6;
  im.g.save();
  im.g.beginPath();
  im.g.rect(5, 5, pw - 10, ph - 10);
  im.g.clip();
  im.g.drawImage(card.c, 5 - x0, 5 - y0);
  im.g.restore();
  roundedRect(im.g, [pw * 0.36, ph * 0.025, pw * 0.64, ph * 0.045], pw * 0.03, [0, 0, 0, 255]);
  return shadowed(im, 14, 8, 120);
}

register({
  name: 'phone-fan',
  supports: cardsDrawable,
  draw(C, e, st) {
    const { W, H } = C;
    const al = clamp((e.d - C.lt) / 0.2);
    const lines = (e.o.text !== undefined && e.o.text !== null ? String(e.o.text) : '22 effects.|zero editing apps.').split('|');
    let S = st.get('sz') as number | undefined;
    if (S === undefined) st.set('sz', (S = linesFit(lines, W * 0.84, 'uib', Math.trunc(W * 0.08))));
    let y = Math.max(H * 0.06, C.fy - C.fw * 1.3 - S * 1.3 * lines.length);
    lines.forEach((ln, j) => {
      const kj = clamp((C.lt - 0.05 - 0.1 * j) / 0.18);
      const last = j === lines.length - 1;
      let t = st.get(`t${j}`) as Img | undefined;
      if (!t) st.set(`t${j}`, (t = textImg(ln, S!, 'uib', last ? [16, 16, 18] : [255, 255, 255], 0, [22, 22, 24], last ? 0 : 9)));
      if (last) {
        let box = st.get('box') as Img | undefined;
        if (!box) st.set('box', (box = rrect(t.w - S! * 0.15, S! * 1.22, S! * 0.08, [255, 255, 255, 255])));
        C.comp(box, W / 2 - (t.w - S! * 0.15) / 2, y, al * kj, false, true);
      }
      C.place(t, W / 2, y + S! * 0.6, 1, 0, al * kj, false, true);
      y += S! * 1.3;
    });
    const pw = Math.trunc(W * 0.23);
    const ph = Math.trunc(pw * 2.0);
    let phones = st.get('ph') as Img[] | undefined;
    if (!phones) {
      const cards = cardsOf(C, e, st, pw - 10);
      if (!cards) return;
      st.set('ph', (phones = [0, 1, 2, 3].map((i) => phoneImg(cards[i % cards.length], pw, ph))));
    }
    const cx = (W / 2) * 0.5 + C.fx * 0.5;
    const cy = Math.min(Math.max(C.fy + C.fw * 1.1 + ph / 2, H * 0.62), H - ph * 0.42);
    [-1.5, -0.5, 0.5, 1.5].forEach((o, i) => {
      const q = easeBack((C.lt - 0.2 - 0.06 * i) / 0.4);
      C.place(phones![i], cx + o * W * 0.19 * q, cy + o * o * W * 0.025 * q, 0.9, -o * 11 * q, al * clamp((C.lt - 0.2) / 0.1), false, true);
    });
  },
});

// ---------- shortcut-rain ----------
function keyCap(k: string, ks: number): Img {
  const f = F('mono', ks * 0.36);
  const w = Math.max(ks, Math.trunc(f.getlength(k) + ks * 0.5));
  const im = rrect(w, ks, ks * 0.18, [190, 190, 198, 255]);
  alphaComposite(im, rrect(w - 8, ks - 14, ks * 0.16, [246, 246, 248, 255]), 4, 3);
  f.draw(im.g, w / 2, ks * 0.44, k, 'rgb(22,22,24)', 'mm');
  return shadowed(im, 8, 6, 100);
}

register({
  name: 'shortcut-rain',
  draw(C, e, st) {
    const keys = (e.o.text !== undefined && e.o.text !== null ? String(e.o.text) : 'cmd|/|C|V|Z|esc|tab|shift|enter|opt').split('|');
    const ks = Math.trunc(C.W * 0.1);
    let caps = st.get('caps') as Img[] | undefined;
    if (!caps) st.set('caps', (caps = keys.map((k) => keyCap(k, ks))));
    let parts = st.get('p') as [number, number, number, number, number][] | undefined;
    if (!parts) {
      parts = [];
      const n = Math.trunc(num(e, 'count', 26));
      for (let i = 0; i < n; i++)
        parts.push([new PyRandom(i).random(), new PyRandom(i + 99).random() * Math.max(0.1, e.d - 0.8), 0.45 + 0.4 * new PyRandom(i + 7).random(), new PyRandom(i + 3).uniform(-25, 25), new PyRandom(i + 5).uniform(-60, 60)]);
      st.set('p', parts);
    }
    const a = clamp((e.d - C.lt) / 0.2);
    parts.forEach(([x, t0, v, r0, w], i) => {
      if (C.lt < t0) return;
      const y = -ks + (C.lt - t0) * v * C.H;
      C.place(caps![i % caps!.length], C.W * (0.04 + 0.92 * x), y, 0.75 + 0.35 * v, r0 + w * (C.lt - t0), a, true);
    });
  },
});

// ---------- broll-split ----------
const pop = (C: Frame, t0: number, dur = 0.3) => (C.lt > t0 ? easeBack((C.lt - t0) / dur) : 0);

function priceTag(s: string, W: number): Img {
  const tag = textImg(s, W * 0.06, 'uib', [16, 16, 18]);
  const tw = Math.trunc(tag.w + W * 0.11);
  const th = Math.trunc(tag.h * 1.25);
  const im = new RImg(tw, th);
  const n = th * 0.5;
  polygon(im.g, [[0, th / 2], [n, 0], [tw, 0], [tw, th], [n, th]], [255, 255, 255, 255]);
  ellipse(im.g, [n * 0.55, th / 2 - n * 0.16, n * 0.87, th / 2 + n * 0.16], [200, 200, 205, 255]);
  alphaComposite(im, tag, Math.trunc(n * 1.05), Math.trunc((th - tag.h) / 2));
  return shadowed(im, 12, 6, 110);
}

register({
  name: 'broll-split',
  supports: cardsDrawable,
  draw(C, e, st) {
    const { W, H } = C;
    const k = easeOut(C.lt / 0.3) * clamp((e.d - C.lt) / 0.2);
    const al = clamp((e.d - C.lt) / 0.2);
    const hb = H * clamp(num(e, 'height', 0.5), 0.2, 0.8);
    pushInto(C, e, st, [0, hb, W, H], k);
    const sh = Math.trunc(hb * k);
    const half = Math.trunc(hb);
    if (sh > 2) {
      let pic = st.get('pic') as Img | undefined;
      if (!pic) {
        const src = sources(C, e);
        if (src && src.length) {
          const b = src[Math.trunc(num(e, 'pick', 0)) % src.length];
          pic = new RImg(b.width, b.height);
          pic.g.drawImage(b, 0, 0);
          st.set('pic', pic);
        }
      }
      if (pic) {
        const z = 1.0 + 0.06 * clamp(C.lt / e.d);
        const tw = Math.trunc(W * z);
        const th = Math.trunc(hb * z);
        const s = Math.max(tw / pic.w, th / pic.h);
        const iw = Math.trunc(pic.w * s) + 1;
        const ih = Math.trunc(pic.h * s) + 1;
        const l = Math.trunc((iw - W) / 2);
        const t = Math.trunc((ih - hb) * 0.35);
        // the bottom `sh` rows of the half-frame crop slide in from the top
        C.quad(C.S.texOf(pic), [W, 0, 0, 0, sh, 0], { UV: [W / iw, 0, l / iw, 0, sh / ih, (t + half - sh) / ih] });
      }
      const m = C.matte;
      m.rect = [m.rect[0], Math.max(m.rect[1], sh), m.rect[2], m.rect[3]];
      C.fill(0, Math.max(0, sh - 3), W, sh + 3, [255, 255, 255]);
    }
    let tag = st.get('tag') as Img | undefined;
    if (!tag) st.set('tag', (tag = priceTag(e.o.text !== undefined && e.o.text !== null ? String(e.o.text) : '4 hrs  →  4 min', W)));
    C.place(tag, W * 0.66, hb * 0.78 * k, 0.5 + 0.5 * pop(C, 0.3), 8, al * clamp((C.lt - 0.3) / 0.08));
  },
});

// ---------- scribble ----------
type P = [number, number];
const YELLOW: RGB = [255, 214, 10];

/** fx.hand_path: the first frac of a polyline */
function handPath(g: OffscreenCanvasRenderingContext2D, pts: P[], color: RGBA, width: number, frac: number) {
  const n = Math.max(2, Math.trunc(pts.length * clamp(frac)));
  if (frac > 0) line(g, pts.slice(0, n), color, width, 'curve');
}

function arrowHead(g: OffscreenCanvasRenderingContext2D, pts: P[], color: RGBA, width: number, size: number) {
  const [xa, ya] = pts[pts.length - 4];
  const [xb, yb] = pts[pts.length - 1];
  const a = Math.atan2(yb - ya, xb - xa);
  for (const s of [2.6, -2.6]) line(g, [[xb, yb], [xb + size * Math.cos(a + s), yb + size * Math.sin(a + s)]], color, width, null);
}

register({
  name: 'scribble',
  draw(C, e, st) {
    const { W, H, fx, fy, fw } = C;
    const c = rgb(e.o.color, YELLOW);
    const col: RGBA = [c[0], c[1], c[2], 255];
    const wd = Math.max(6, Math.trunc(W / 130));
    // one full-frame layer reused every frame (the doodles follow the face)
    let lay = st.get('lay') as Img | undefined;
    if (!lay || lay.w !== W || lay.h !== H) st.set('lay', (lay = new RImg(W, H)));
    const g = lay.g;
    g.clearRect(0, 0, W, H);
    lay.version++;
    const rx = fw * 1.0;
    const ry = fw * 1.3;
    const ring: P[] = [];
    for (let j = 0; j < 70; j++) {
      const a = -1.9 + (2 * Math.PI * 1.08 * j) / 69;
      ring.push([fx + rx * (1 + 0.04 * Math.sin(3 * a)) * Math.cos(a), fy + ry * (1 + 0.04 * Math.cos(2 * a)) * Math.sin(a)]);
    }
    handPath(g, ring, col, wd, easeInout(C.lt / 0.5));
    const lx = clamp(fx + fw * 2.3, W * 0.2, W * 0.8);
    const ly = Math.max(H * 0.08, fy - fw * 2.4);
    const pts = arrowPts(lx - fw * 0.3, ly + fw * 0.5, fx + rx * 0.85, fy - ry * 0.75, -0.3);
    const k2 = easeOut((C.lt - 0.45) / 0.35);
    if (k2 > 0) handPath(g, pts, col, wd, k2);
    if (k2 >= 0.99) arrowHead(g, pts, col, wd, W * 0.035);
    const spots: P[] = [[fx - fw * 1.9, fy - fw * 1.2], [fx - fw * 1.5, fy + fw * 0.6], [fx + fw * 1.6, fy + fw * 0.3]];
    spots.forEach(([sx, sy], j) => {
      const ks = easeBack((C.lt - 0.8 - 0.1 * j) / 0.25) * fw * 0.28;
      if (ks > 0) {
        line(g, [[sx - ks, sy], [sx + ks, sy]], col, wd, null);
        line(g, [[sx, sy - ks], [sx, sy + ks]], col, wd, null);
      }
    });
    C.comp(lay, 0, 0, clamp((e.d - C.lt) / 0.2));
  },
});

// ---------- check-pills ----------
/** fx.thumb_grid: cols x rows of 4:5 cover-cropped rounded thumbs (look = fx.vary per index) */
function thumbGrid(src: ImageBitmap[], cols: number, rows: number, cell: number, gap: number, i0 = 0, look = true): Img {
  const ch = Math.trunc(cell * 1.25);
  const im = new RImg(cols * cell + (cols - 1) * gap, rows * ch + (rows - 1) * gap);
  for (let k = 0; k < cols * rows; k++) {
    const b = src[(i0 + k) % src.length];
    const s = Math.max(cell / b.width, ch / b.height);
    const rw = Math.max(cell, Math.trunc(b.width * s));
    const rh = Math.max(ch, Math.trunc(b.height * s));
    const l = Math.trunc((rw - cell) / 2);
    const tp = Math.trunc((rh - ch) * 0.3);
    const t = new RImg(cell, ch);
    t.g.drawImage(b, (l * b.width) / rw, (tp * b.height) / rh, (cell * b.width) / rw, (ch * b.height) / rh, 0, 0, cell, ch);
    if (look) {
      const d = t.g.getImageData(0, 0, cell, ch);
      gradePixels(d.data, KINDS[(i0 + k) % 5]);
      t.g.putImageData(d, 0, 0);
    }
    t.g.globalCompositeOperation = 'destination-in';
    roundedRect(t.g, [0, 0, cell - 1, ch - 1], Math.max(4, Math.trunc(cell / 12)), [0, 0, 0, 255]);
    alphaComposite(im, t, (k % cols) * (cell + gap), Math.trunc(k / cols) * (ch + gap));
  }
  return im;
}

/** fx.cursor: a white arrow pointer with a dark outline */
function cursorImg(s: number): Img {
  const im = new RImg(Math.trunc(s * 0.95), Math.trunc(s * 1.45));
  const pts: P[] = [[3, 3], [3, s * 1.12], [s * 0.3, s * 0.87], [s * 0.5, s * 1.33], [s * 0.66, s * 1.26], [s * 0.46, s * 0.8], [s * 0.82, s * 0.8]];
  polygon(im.g, pts, [255, 255, 255, 255]);
  line(im.g, [...pts, pts[0]], [0, 0, 0, 255], Math.max(2, Math.trunc(s / 14)), 'curve');
  return shadowed(im, 6, 3, 110);
}

/** fx.tick */
function tick(g: OffscreenCanvasRenderingContext2D, x: number, y: number, s: number, color: RGBA = [255, 255, 255, 255], w?: number) {
  line(g, [[x, y + s * 0.5], [x + s * 0.36, y + s * 0.85], [x + s, y + s * 0.1]], color, w ?? Math.max(3, Math.trunc(s / 5)), 'curve');
}

const GRIDPAPER = `
uniform sampler2D u_src;
uniform float u_k;
uniform float u_step;
uniform float u_lw;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 p = floor(v_px);
  bool ln = mod(p.x, u_step) < u_lw || mod(p.y, u_step) < u_lw;
  vec3 g = ln ? vec3(0.86, 0.875, 0.9) : vec3(0.935, 0.945, 0.96);
  float m = matteAt(v_px);
  o = vec4(s.rgb * (1.0 - u_k) + (s.rgb * m + g * (1.0 - m)) * u_k, s.a);
}`;

function board(src: ImageBitmap[], i: number, title: string, W: number): Img {
  const bw = Math.trunc(W * 0.44);
  const im = rrect(bw, Math.trunc(bw * 1.12), bw * 0.07, [255, 255, 255, 255]);
  ellipse(im.g, [bw * 0.06, bw * 0.055, bw * 0.06 + bw * 0.09, bw * 0.145], [255, 160, 140, 255]);
  F('uib', bw * 0.06).draw(im.g, bw * 0.19, bw * 0.1, title, 'rgb(20,20,22)', 'lm');
  const gr = thumbGrid(src, 3, 3, Math.trunc(bw * 0.28), Math.trunc(bw * 0.025), i * 3);
  alphaComposite(im, gr, Math.trunc((bw - gr.w) / 2), Math.trunc(bw * 0.2));
  return shadowed(im, 16, 8, 70);
}

register({
  name: 'check-pills',
  supports: cardsDrawable,
  draw(C, e, st) {
    const { W, H } = C;
    const k = clamp(C.lt / 0.15);
    const al = clamp((e.d - C.lt) / 0.2);
    if (k > 0) C.filter(C.gl.fx('gridpaper', GRIDPAPER), { u_k: k, u_step: Math.max(20, Math.trunc(W / 20)), u_lw: Math.max(1, Math.trunc(W / 700)) }, true);
    let boards = st.get('boards') as [Img, Img] | undefined;
    if (!boards) {
      const src = sources(C, e);
      if (src && src.length) {
        const s = (key: string, d: string) => (e.o[key] !== undefined && e.o[key] !== null ? String(e.o[key]) : d);
        st.set('boards', (boards = [board(src, 0, s('handle', '@yourhandle'), W), board(src, 1, s('board', 'Reels  ·  22 effects'), W)]));
      }
    }
    const by = Math.max(H * 0.17, C.fy - C.fw * 0.9);
    if (boards) {
      C.place(boards[0], W * 0.25, by, 0.6 + 0.4 * pop(C, 0.0), 8, al * clamp(C.lt / 0.1), true);
      C.place(boards[1], W * 0.76, by - W * 0.02, 0.6 + 0.4 * pop(C, 0.1), -8, al * clamp((C.lt - 0.1) / 0.1), true);
    }
    const names = (e.o.text !== undefined && e.o.text !== null ? String(e.o.text) : 'Hook|Captions|Cuts|B-roll').split('|');
    const spots: P[] = [[-0.95, 2.35], [0.55, 2.0], [-0.35, 2.95], [0.95, 2.75], [0.1, 3.45], [-1.1, 3.3]];
    const ph = W * 0.078;
    let cu = st.get('cur') as Img | undefined;
    if (!cu) st.set('cur', (cu = cursorImg(W * 0.055)));
    const pos: [number, number, number][] = [];
    names.forEach((n, i) => {
      const [sx, sy] = spots[i % spots.length];
      const x = clamp(C.fx + sx * C.fw * 1.6, W * 0.16, W * 0.84);
      const y = clamp(C.fy + sy * C.fw, H * 0.3, H * 0.9);
      const t0 = 0.22 + 0.2 * i;
      pos.push([x, y, t0]);
      if (C.lt < t0) return;
      const clicked = C.lt >= t0 + 0.12;
      const key = `pill${i}:${clicked ? 1 : 0}`;
      let pill = st.get(key) as Img | undefined;
      if (!pill) {
        const t = textImg(n, ph * 0.42, 'uib', [255, 255, 255]);
        const pw = Math.trunc(t.w + ph * (clicked ? 0.75 : 0.35));
        const p = rrect(pw, ph, ph / 2, [10, 132, 255, 255]);
        alphaComposite(p, t, Math.trunc(ph * 0.18), Math.trunc((ph - t.h) / 2));
        if (clicked) tick(p.g, pw - ph * 0.55, ph * 0.33, ph * 0.33);
        st.set(key, (pill = shadowed(p, 10, 5, 90)));
      }
      const sq = 1 - 0.1 * Math.sin(Math.PI * clamp((C.lt - t0 - 0.12) / 0.2));
      C.place(pill, x, y, (0.5 + 0.5 * pop(C, t0, 0.25)) * sq, 0, al, false, true);
    });
    if (pos.length && C.lt > pos[0][2] - 0.1) {
      const seg = pos.filter((p) => p[2] <= C.lt + 0.1);
      const [tx, ty, t0] = seg[seg.length - 1];
      const prev = seg.length > 1 ? pos[seg.length - 2] : null;
      const [px, py] = prev ? [prev[0], prev[1]] : [W * 0.9, H * 0.95];
      const q = easeInout((C.lt - (t0 - 0.12)) / 0.2);
      C.place(cu, px + (tx - px) * q + ph * 0.3 + cu.w / 2, py + (ty - py) * q + ph * 0.1 + cu.h / 2, 1, 0, al);
    }
  },
});

// ---------- profile-wall ----------
/** fx.glass (liquid): light blur of what is behind, refraction at the rim, red/blue fringe, top-left specular edge */
const LIQUID = `
uniform sampler2D u_blur;
uniform vec2 u_size;
uniform vec2 u_org;
uniform float u_r;
uniform float u_u;
uniform float u_amt;
uniform float u_dark;
uniform vec3 u_tint;
uniform float u_alpha;
uniform vec3 u_face;
void main() {
  vec2 p = v_q * u_size - 0.5;
  vec2 h = u_size * 0.5;
  vec2 q = abs(p - h) - (h - u_r);
  float sdf = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_r;
  float d = max(-sdf, 0.0) / u_u;
  vec2 nv = p - h;
  vec2 n = nv / (length(nv) + 1e-3);
  float k = (70.0 * exp(-d / 14.0) + 34.0 * exp(-d / 70.0) + 10.0 * exp(-d / 260.0)) * u_u;
  vec3 c;
  c.r = texture(u_blur, (u_org + p + n * k * 1.10) / u_eng).r;
  c.g = texture(u_blur, (u_org + p + n * k) / u_eng).g;
  c.b = texture(u_blur, (u_org + p + n * k * 0.90) / u_eng).b;
  c = c * (1.0 - u_dark * 0.3) * 0.9 + u_tint * u_amt * 0.25 + 0.05 * (1.0 - 0.30 * (p.y / u_size.y)) - 0.04;
  float spec = exp(-d / 5.0) * clamp(0.55 - 0.45 * (n.x * 0.6 + n.y * 0.8), 0.0, 1.0);
  c = clamp(c + spec * 0.85 + exp(-d / 30.0) * 0.10, 0.0, 1.0);
  float a = clamp(0.5 - sdf, 0.0, 1.0) * (240.0 / 255.0) * u_alpha;
  vec2 fd = (v_px - u_face.xy) / vec2(u_face.z * 0.95, u_face.z * 1.35);
  a *= 1.0 - clamp((1.2 - dot(fd, fd)) / 0.3, 0.0, 1.0) * matteAt(v_px);
  o = vec4(c * a, a);
}`;

/** liquid glass panel of w x h made from the picture around (cx, cy), drawn at (cx, cy + dy) with a face guard */
function liquidGlass(C: Frame, w: number, h: number, r: number, cx: number, cy: number, dy: number, alpha: number, tint: readonly number[], amt: number) {
  w = Math.trunc(w);
  h = Math.trunc(h);
  const x0 = Math.trunc(cx - w / 2);
  const y0 = Math.trunc(cy - h / 2);
  const blur = Math.max(8, Math.trunc(C.W / 40));
  const X = Math.round(cx - w / 2);
  const Y = Math.round(cy + dy - h / 2);
  // the clip's layer transform: drawn moved / scaled, made from what is under it there at its shown size (fx.glass
  // with c.xf); then the face guard and the matte are read where it lands
  const xf = C.xf;
  const k = xf ? xf[0] : 1;
  const M: Mat3 = xf ? mul(xf, [w, 0, X, 0, h, Y]) : [w, 0, X, 0, h, Y];
  const ox = xf ? Math.trunc(cx * k + xf[2] - (w * k) / 2) : x0;
  const oy = xf ? Math.trunc(cy * k + xf[5] - (h * k) / 2) : y0;
  if (C.rec) C.record(M);
  // only the blur the panel reads: under the picture it is made from and under itself, out to the furthest refraction
  const reach = 126 * (C.W / 2160) * k + 4;
  const [mx, my, mw, mh] = [M[2], M[5], M[0], M[4]];
  const bl = C.blurred(Math.max(3.0, blur * 0.3), 2, undefined, [Math.min(ox, mx) - reach, Math.min(oy, my) - reach, Math.max(ox + w * k, mx + mw) + reach, Math.max(oy + h * k, my + mh) + reach]);
  const gl = C.gl;
  const cur = C.materialize();
  const hasMatte = C.hasMatte; // builds the matte (its own target) before ours is bound
  const mu = { u_matte: C.matteTex, u_mM: C.matte.M, u_mRect: C.matte.rect, u_mGain: hasMatte ? C.matte.gain : 0, u_mWrap: C.matte.wrap };
  gl.bindTarget(cur);
  gl.draw(
    gl.fx('liquid-glass', LIQUID),
    { u_blur: bl.tex, u_size: [w * k, h * k], u_org: [ox, oy], u_r: Math.max(2, r) * k, u_u: (C.W / 2160) * k, u_amt: amt, u_dark: 0, u_tint: [tint[0] / 255, tint[1] / 255, tint[2] / 255], u_alpha: alpha, u_face: [C.fx, C.fy, C.fw], ...mu },
    M,
    undefined,
    'over',
  );
  C.release(bl);
}

function profileWallImg(src: ImageBitmap[], W: number, H: number): Img {
  const pw = Math.trunc(W * 0.92);
  const ph = Math.trunc(H * 0.36);
  const im = rrect(pw, ph, W * 0.035, [16, 16, 18, 240]);
  const f = F('uim', W * 0.032);
  ['Posts', 'Reels', 'Tagged'].forEach((tb, j) => {
    const x = pw * (0.2 + 0.3 * j);
    f.draw(im.g, x, ph * 0.06, tb, j === 1 ? 'rgb(255,255,255)' : 'rgb(130,130,136)', 'mm');
    if (j === 1) rect(im.g, [x - pw * 0.08, ph * 0.1, x + pw * 0.08, ph * 0.1 + 4], [255, 255, 255, 255]);
  });
  const gr = thumbGrid(src, 4, 2, Math.trunc(pw * 0.225), Math.trunc(pw * 0.012), 0, false);
  alphaComposite(im, gr, Math.trunc((pw - gr.w) / 2), Math.trunc(ph * 0.14));
  return shadowed(im, 20, 10, 110);
}

register({
  name: 'profile-wall',
  supports: cardsDrawable,
  draw(C, e, st) {
    const { W, H } = C;
    const al = clamp((e.d - C.lt) / 0.2);
    let wl = st.get('wall') as Img | undefined;
    if (!wl) {
      const src = sources(C, e);
      if (src && src.length) st.set('wall', (wl = profileWallImg(src, W, H)));
    }
    if (wl) C.place(wl, W / 2, H * 0.04 + wl.h / 2, 0.94 + 0.06 * easeOut(C.lt / 0.35), 0, al * clamp(C.lt / 0.15), true);
    const cw = Math.trunc(W * 0.76);
    const chh = Math.trunc(W * 0.25);
    const cy = Math.min(H * 0.86, C.fy + C.fw * 2.6);
    const dy = (1 - easeOut((C.lt - 0.05) / 0.3)) * H * 0.1;
    const a = al * clamp((C.lt - 0.05) / 0.12);
    if (a <= 0) return;
    liquidGlass(C, cw, chh, chh * 0.18, W / 2, cy, dy, a, [12, 12, 14], 0.5);
    // the panel's text, avatar and button (redrawn only when the counter, the swap or the button change)
    const target = Math.trunc(num(e, 'count', 197000));
    const n = Math.trunc(target * easeOut((C.lt - 0.2) / 0.8));
    const swap = clamp((C.lt - 1.15) / 0.2);
    const on = C.lt >= e.d * 0.7;
    const key = `${n}|${swap.toFixed(3)}|${on}`;
    let ov = st.get('ov') as Img | undefined;
    if (!ov || st.get('ovk') !== key) {
      const av = faceChip(C, e, st, chh * 0.3);
      if (!ov) ov = new RImg(cw, chh);
      const g = ov.g;
      g.clearRect(0, 0, cw, chh);
      ov.version++;
      const big = F('uib', chh * 0.3);
      const s = (k: string, d: string) => (e.o[k] !== undefined && e.o[k] !== null ? String(e.o[k]) : d);
      if (swap < 1) big.draw(g, cw / 2, chh * 0.33, n.toLocaleString('en-US'), `rgba(255,255,255,${(Math.trunc(255 * (1 - swap)) / 255).toFixed(4)})`, 'mm');
      if (swap > 0) big.draw(g, cw / 2, chh * 0.33, s('label', 'views'), `rgba(255,255,255,${(Math.trunc(255 * swap) / 255).toFixed(4)})`, 'mm');
      if (av) alphaComposite(ov, av, Math.trunc(chh * 0.14), Math.trunc(chh * 0.58));
      F('uib', chh * 0.09).draw(g, chh * 0.52, chh * 0.68, s('name', 'yourhandle'), 'rgb(255,255,255)', 'lm');
      F('uim', chh * 0.075).draw(g, chh * 0.52, chh * 0.8, s('sub', 'top reel'), 'rgb(170,170,176)', 'lm');
      roundedRect(g, [cw - chh * 0.95, chh * 0.62, cw - chh * 0.14, chh * 0.86], chh * 0.12, on ? [60, 60, 66, 255] : [255, 255, 255, 255]);
      F('uib', chh * 0.08).draw(g, cw - chh * 0.545, chh * 0.74, on ? 'Following' : 'Follow', on ? 'rgb(255,255,255)' : 'rgb(16,16,18)', 'mm');
      st.set('ov', ov);
      st.set('ovk', av ? key : '');
    }
    C.place(ov, W / 2, cy + dy, 1, 0, a, false, true);
  },
});
