// vendor/fx.py text / title graphics: headline-box, split-headline, reject-stamp, backdrop-word, countdown-flip,
// cover-star (+ look=editorial), red-collage, led-sign, pastel-word, headline-wall.
// Rasters (text, boxes, stamps) are built once per clip params in `st` and only placed per frame.
import type { Fx } from '../anim';
import { clamp, easeBack, easeInout, easeOut, num, rgb, txt } from '../anim';
import { F } from '../fonts';
import type { Frame } from '../frame';
import { register } from '../frame';
import type { Img } from '../raster';
import { Img as RImg, alphaComposite, css, ellipse, fitText, line, polygon, roundedRect, rrect, shadowed, textImg, wordImg } from '../raster';
import { faceChip } from './social';
import { NpRandom, PyRandom } from '../pyrandom';
import { INK } from './util';
import { popDraw, pushInto } from './push';

const GREEN = [34, 197, 94] as const;
const CREAM = [244, 233, 216] as const;

/** fx.fade */
const fade = (C: Frame, e: Fx, t = 0.2) => clamp((e.d - C.lt) / t);
/** fx.pop */
const pop = (C: Frame, t0: number, dur = 0.3) => (C.lt > t0 ? easeBack((C.lt - t0) / dur) : 0);

/** fx.lines_fit */
function linesFit(lines: string[], maxW: number, kind: Parameters<typeof F>[0], start: number): number {
  let size = start;
  while (size > 10 && Math.max(...lines.map((l) => F(kind, size).getlength(l))) > maxW) size = Math.trunc(size * 0.94);
  return size;
}

function cached<T>(st: Map<string, unknown>, key: string, fn: () => T): T {
  let v = st.get(key) as T | undefined;
  if (v === undefined) st.set(key, (v = fn()));
  return v;
}

// ---------- headline-box ----------
register({
  name: 'headline-box',
  draw(C, e, st) {
    C.faceCam(1 + (num(e, 'zoom', 1.2) - 1) * easeOut(C.lt / 0.22), 0.45);
    const W = C.W;
    const al = fade(C, e);
    const lines = txt(e, 'text', 'How I edit|my reels in minutes.').split('|');
    const S = cached(st, 'sz', () => linesFit(lines, W * 0.84, 'uib', Math.trunc(W * 0.085)));
    let y = Math.max(C.H * 0.06, C.fy - C.fw * 1.3 - S * 1.3 * lines.length);
    lines.forEach((ln, j) => {
      const kj = clamp((C.lt - 0.1 - 0.12 * j) / 0.18);
      if (kj <= 0) {
        y += S * 1.3;
        return;
      }
      const boxed = j === lines.length - 1;
      const t = cached(st, `t:${j}`, () => textImg(ln, S, 'uib', boxed ? [16, 16, 18] : [255, 255, 255], 0, INK, boxed ? 0 : 9));
      if (boxed) {
        const bx = cached(st, `bx:${j}`, () => rrect(t.w - S * 0.15, S * 1.22, S * 0.08, [255, 255, 255, 255]));
        const wk = easeOut(kj);
        C.comp(bx, W / 2 - (t.w - S * 0.15) / 2, y, al, false, true, [0, 0, Math.max(1, Math.trunc(bx.w * wk)), bx.h]);
      }
      C.place(t, W / 2, y + S * 0.6, 0.92 + 0.08 * easeOut(kj), 0, al * kj, false, true);
      y += S * 1.3;
    });
  },
});

// ---------- split-headline ----------
interface SplitItem {
  x: number;
  s: string;
  /** 0 ink, 1 the highlighted word, 2 accent (a sentence's full stop) */
  kind: 0 | 1 | 2;
  wl: number;
}

register({
  name: 'split-headline',
  draw(C, e, st) {
    const lt = C.lt;
    const k = easeOut(lt / 0.38) * clamp((e.d - lt) / 0.25);
    const ch = C.H * num(e, 'height', 0.36);
    pushInto(C, e, st, [0, ch, C.W, C.H], k);
    const top = ch * k;
    const W = C.W;
    const colr = rgb(e.o.color, [...GREEN] as [number, number, number]);
    const ca = ((colr as readonly number[])[3] ?? 255) / 255;
    const lines = txt(e, 'text', 'Studio|edits my|reels.').split('|');
    const hl = txt(e, 'hl', 'edits');
    const S = cached(st, 'sz', () => linesFit(lines, W * 0.84, 'uib', Math.trunc(W * 0.135)));
    const f = F('uib', S);
    const items = cached(st, 'items', () =>
      lines.map((ln) => {
        const out: SplitItem[] = [];
        let x = W * 0.07;
        for (const word of ln.split(' ')) {
          const tail = word.endsWith('.') ? '.' : '';
          const core = tail ? word.slice(0, -1) : word;
          const wl = f.getlength(core);
          if (core) out.push({ x, s: core, kind: core === hl ? 1 : 0, wl });
          x += wl;
          if (tail) {
            out.push({ x, s: tail, kind: 2, wl: f.getlength(tail) });
            x += f.getlength(tail);
          }
          x += f.getlength(' ') + (core === hl ? S * 0.12 : 0);
        }
        return out;
      }),
    );
    const chi = Math.trunc(ch);
    const Yo = Math.round(top - ch);
    // the card: an opaque panel the size of the engine's layer, words on it, an accent bar at its bottom edge
    C.fill(0, Yo, W, Yo + chi, [244, 242, 236]);
    const y0 = ch * 0.13;
    lines.forEach((_, j) => {
      const kj = clamp((lt - 0.12 - 0.08 * j) / 0.18);
      if (kj <= 0) return;
      const y = y0 + j * S * 1.04 + (1 - easeOut(kj)) * S * 0.35;
      const a = Math.trunc(255 * kj) / 255;
      for (const it of items[j]) {
        let fill: readonly number[] = [20, 20, 22];
        let al = a;
        if (it.kind === 1) {
          const hk = easeOut((lt - 0.42) / 0.22);
          const pad = S * 0.12;
          if (hk > 0) {
            const bw = Math.max(1, Math.trunc((it.wl + 2 * pad) * hk) + 1);
            const bh = Math.trunc(S * 1.08) + 1;
            const key = `hlb:${bw}`;
            let bx = st.get(key) as Img | undefined;
            if (!bx) st.set(key, (bx = rrect(bw, bh, S * 0.16, [colr[0], colr[1], colr[2], 255])));
            C.comp(bx, it.x - pad, Yo + y + S * 0.02, a * ca);
          }
          if (hk > 0.55) fill = [255, 255, 255];
        } else if (it.kind === 2) {
          fill = colr;
          al = a * ca;
        }
        const w = wordImg(it.s, S, 'uib', fill);
        C.comp(w.im, it.x - w.ox, Yo + y - w.oy, al);
      }
    });
    const bar = Math.max(5, Math.trunc(W / 180));
    C.fill(0, Yo + Math.trunc(ch - bar), W, Yo + chi, colr, ca);
    popDraw(C, st); // pop_out: the top of the head over the card
    const pill = cached(st, 'pill', () => {
      const pt = textImg(txt(e, 'pill', 'in seconds →'), W * 0.034, 'uib', [255, 255, 255]);
      const p = rrect(pt.w + W * 0.02, pt.h * 0.95, pt.h * 0.47, [colr[0], colr[1], colr[2], Math.trunc(255 * ca)]);
      alphaComposite(p, pt, Math.trunc(W * 0.01), Math.trunc(-pt.h * 0.025));
      return [p.w, p.h, shadowed(p, 10, 4, 80)] as const;
    });
    C.place(pill[2], W * 0.93 - pill[0] / 2, top + pill[1] * 0.95, 0.6 + 0.4 * pop(C, 0.62), 0, clamp((lt - 0.62) / 0.1) * k, false, true);
  },
});

// ---------- reject-stamp ----------
// The engine roughens the stamp's alpha with numpy noise (default_rng(3), one draw per pixel) and shakes the frame
// with default_rng(t * 30): the same generator here (pyrandom.NpRandom).
register({
  name: 'reject-stamp',
  draw(C, e, st) {
    const W = C.W;
    const H = C.H;
    const lt = C.lt;
    const stamp = cached(st, 's', () => {
      const word = txt(e, 'text', 'REJECTED').toUpperCase();
      const colr = rgb(e.o.color, [214, 40, 40]);
      const t = fitText(word, W * 0.62, 'bold', 200, { fill: colr });
      const pad = Math.trunc(t.h * 0.12);
      const im = new RImg(t.w + 4 * pad, t.h + 2 * pad);
      roundedRect(im.g, [3, 3, im.w - 4, im.h - 4], 18, null, [colr[0], colr[1], colr[2], (colr as readonly number[])[3] ?? 255], Math.max(6, Math.trunc(pad / 2)));
      alphaComposite(im, t, 2 * pad, pad);
      // ink texture: alpha * clip(uniform(0.55, 1.6), 0, 1), once per stamp (not per frame)
      const d = im.g.getImageData(0, 0, im.w, im.h);
      const px = d.data;
      const rng = new NpRandom(3);
      for (let q = 3; q < px.length; q += 4) {
        const n = rng.uniform(0.55, 1.6);
        if (n < 1) px[q] = Math.trunc(px[q] * n);
      }
      im.g.putImageData(d, 0, 0);
      im.version++;
      return im;
    });
    const k = clamp(lt / 0.16);
    const sc = 2.3 - 1.3 * k * k;
    if (lt > 0.16 && lt < 0.45) {
      const a = ((0.45 - lt) / 0.29) * W * 0.012;
      const rnd = new NpRandom(Math.trunc(C.t * 30));
      const dx = rnd.uniform(-a, a);
      C.warp([1, 0, dx, 0, 1, rnd.uniform(-a, a)], 0);
    }
    const y = clamp(e.o.y !== undefined && e.o.y !== null && e.o.y !== '' ? num(e, 'y', 0.5) * H : C.fy + C.fw * 2.7, 0, H * 0.85);
    C.place(stamp, W / 2, y, sc, num(e, 'angle', 12), k * clamp((e.d - lt) / 0.2), false, true);
  },
});

// ---------- backdrop-word ----------
const KINDS = new Set(['bold', 'serif', 'mono', 'hand', 'ui', 'uim', 'uib', 'anton', 'mont', 'monts', 'montb', 'didone', 'didoneb', 'didonei']);

register({
  name: 'backdrop-word',
  supports: (o) => o.font === undefined || o.font === null || KINDS.has(String(o.font)),
  draw(C, e, st) {
    const im = cached(st, 'w', () =>
      fitText(txt(e, 'text', 'STUDIO'), C.W * 0.94, txt(e, 'font', 'bold') as Parameters<typeof F>[0], 400, { fill: rgb(e.o.color, [...CREAM] as [number, number, number]), shadow: 10 }),
    );
    const k = easeBack(C.lt / 0.42);
    const yEnd = C.fy - C.fw * 1.05;
    const y = -im.h + (yEnd + im.h) * k;
    C.place(im, (C.W / 2) * 0.6 + C.fx * 0.4, y, 1, 0, clamp((e.d - C.lt) / 0.2), true);
  },
});

// ---------- countdown-flip ----------
// The engine pastes the halves and the falling flap into one tile per frame and shadows it; the tile's outline
// never changes, so the shadow (with the tile body) is built once and the halves are drawn as cropped quads.
register({
  name: 'countdown-flip',
  draw(C, e, st) {
    const W = C.W;
    const lt = C.lt;
    const n0 = Math.max(1, Math.trunc(num(e, 'from', 3)));
    const seg = e.d / n0;
    const i = Math.min(n0 - 1, Math.trunc(lt / seg));
    const cur = n0 - i;
    const prev = n0 - i + 1;
    const f = i > 0 ? clamp((lt - i * seg) / 0.3) : 1.0;
    const tw = Math.trunc(W * 0.3);
    const th = Math.trunc(W * 0.38);
    const h2 = Math.trunc(th / 2);
    const tile = (n: number) =>
      cached(st, `n:${n}`, () => {
        const im = rrect(tw, th, tw * 0.1, [30, 30, 34, 255]);
        F('bold', th * 0.62).draw(im.g, tw / 2, th / 2, String(n), css([...CREAM, 255]), 'mm');
        return im;
      });
    const base = cached(st, 'base', () => shadowed(rrect(tw, th, tw * 0.1, [30, 30, 34, 255]), 16, 10, 120));
    const y = Math.max(th / 2 + C.H * 0.05, C.fy - C.fw * 2.3);
    const cx = (W / 2) * 0.6 + C.fx * 0.4;
    const sc = 0.7 + 0.3 * easeBack(lt / 0.3);
    const al = clamp((e.d - lt) / 0.2);
    if (al <= 0) return;
    C.place(base, cx, y, sc, 0, al, true);
    const x0 = cx - (tw / 2) * sc;
    const y0 = y - (th / 2) * sc;
    // part of a tile (source rows sy..sy+sh) into tile rows dy..dy+dh
    const part = (im: Img, sy: number, sh: number, dy: number, dh: number) => {
      const t = C.S.texOf(im);
      C.quad(t, [tw * sc, 0, x0, 0, dh * sc, y0 + dy * sc], { alpha: al, mode: 1, UV: [1, 0, 0, 0, sh / t.h, sy / t.h] });
    };
    part(tile(cur), 0, h2, 0, h2);
    part(tile(f < 1 ? prev : cur), h2, th - h2, h2, th - h2);
    if (f < 0.5) {
      const h = Math.max(1, Math.trunc((th / 2) * (1 - 2 * f)));
      part(tile(prev), 0, h2, h2 - h, h);
    } else if (f < 1) {
      const h = Math.max(1, Math.trunc((th / 2) * (2 * f - 1)));
      part(tile(cur), h2, th - h2, h2, h);
    }
    C.quad(null, [tw * sc, 0, x0, 0, 4 * sc, y0 + (h2 - 2) * sc], { alpha: al, mode: 1, color: [0, 0, 0, 1] });
  },
});

// ---------- cover-star ----------
const YELLOW = [255, 214, 10] as const;

/** random.choice on the Python Mersenne Twister (_randbelow via getrandbits) */
function choice<T>(r: PyRandom, seq: readonly T[]): T {
  const n = seq.length;
  const k = Math.max(1, Math.ceil(Math.log2(n + 1)));
  const bits = () => (r as unknown as { genrand(): number }).genrand() >>> (32 - k);
  let v = bits();
  while (v >= n) v = bits();
  return seq[v];
}

/** fx.tracked: letter-spaced text */
function tracked(s: string, size: number, kind: Parameters<typeof F>[0], fill: readonly number[], spacing: number): Img {
  const f = F(kind, size);
  const chars = [...s];
  const w = chars.reduce((a, ch) => a + f.getlength(ch), 0) + spacing * Math.max(0, chars.length - 1);
  const bb = f.getbbox('Ag');
  const im = new RImg(Math.trunc(w) + 8, Math.trunc(bb[3] - bb[1] + size * 0.4));
  let x = 4;
  const c = css([fill[0], fill[1], fill[2], fill[3] ?? 255]);
  for (const ch of chars) {
    f.draw(im.g, x, -bb[1] + size * 0.2, ch, c, 'la');
    x += f.getlength(ch) + spacing;
  }
  return im;
}

const POP_MIX = `
uniform sampler2D u_src;
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  vec3 p = clamp((vec3(l) + (s.rgb - l) * 1.35 - 0.5) * 1.12 + 0.5, 0.0, 1.0);
  o = vec4(s.rgb * (1.0 - 0.6 * u_k) + p * 0.6 * u_k, s.a);
}`;

const THRESH = `
uniform sampler2D u_src;
void main() {
  vec4 s = texture(u_src, v_uv);
  o = vec4(clamp(s.rgb - 0.62, 0.0, 1.0), 1.0);
}`;

const EDITORIAL = `
uniform sampler2D u_src;
uniform sampler2D u_bloom;
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  vec3 soft = (s.rgb * 0.82 + l * 0.18) * 0.9 + vec3(252.0, 238.0, 228.0) / 255.0 * 0.1;
  vec3 b = texture(u_bloom, v_uv).rgb;
  o = vec4(s.rgb * (1.0 - u_k) + clamp(soft + b * 0.55, 0.0, 1.0) * u_k, s.a);
}`;

function coverEditorial(C: Frame, e: Fx, st: Map<string, unknown>) {
  const k = easeOut(C.lt / 0.35);
  const al = fade(C, e);
  const { W, H } = C;
  if (k > 0) {
    const gl = C.gl;
    const src = C.materialize();
    const thr = gl.target(C.rw, C.rh);
    gl.bindTarget(thr);
    gl.draw(gl.fx('cs-thresh', THRESH), { u_src: src.tex });
    const bl = C.blurred(W * 0.012, 4, thr);
    gl.release(thr);
    C.filter(gl.fx('cs-editorial', EDITORIAL), { u_bloom: bl.tex, u_k: k });
    C.release(bl);
  }
  const inkc = rgb(e.o.color, [26, 20, 22]);
  const rose = rgb(e.o.accent, [168, 70, 94]);
  const cream = [252, 244, 236] as const;
  const title = txt(e, 'text', 'EFFECTS').toUpperCase();
  const m = cached(st, 'm', () => {
    let size = Math.trunc(H * 0.16);
    while (size > 20 && F('didoneb', size).getlength(title) + size * 0.04 * title.length > W * 0.92) size = Math.trunc(size * 0.95);
    return tracked(title, size, 'didoneb', inkc, size * 0.04);
  });
  const s = 1.05 - 0.05 * easeOut(C.lt / 0.5);
  C.place(m, W / 2, H * 0.085 + m.h / 2, s, 0, al * k, true);
  const iss = cached(st, 'i', () => tracked(txt(e, 'issue', 'THE ONE-CLIP ISSUE  ·  NO. 42  ·  OCTOBER 2026'), Math.trunc(W * 0.022), 'ui', inkc, W * 0.006));
  C.place(iss, W / 2, H * 0.075, 1, 0, al * k, true);
  const rule = cached(st, 'r', () => rrect(W * 0.86, Math.max(3, Math.trunc(W / 600)), 1, [inkc[0], inkc[1], inkc[2], (inkc as readonly number[])[3] ?? 255]));
  C.place(rule, W / 2, H * 0.087 + m.h, 1, 0, al * k * 0.8, true);
  const lines = txt(e, 'lines', 'One clip,|42 looks.|NO EDITOR  ·  NO APPS').split('|');
  const styles: [Parameters<typeof F>[0], number, readonly number[]][] = [
    ['didonei', 0.085, inkc],
    ['didoneb', 0.105, rose],
    ['ui', 0.03, inkc],
  ];
  let y = H * num(e, 'lines_y', 0.575);
  lines.forEach((ln, j) => {
    const [kind, sz, colr] = styles[Math.min(j, 2)];
    const im = cached(st, `l:${j}`, () =>
      kind === 'ui' ? tracked(ln, Math.trunc(W * sz), kind, colr, W * 0.006) : textImg(ln, W * sz, kind, colr, 0, [22, 22, 24], 0, [cream, W * 0.012]),
    );
    const kj = easeOut((C.lt - 0.2 - 0.1 * j) / 0.35);
    C.comp(im, W * 0.05 - (1 - kj) * W * 0.03, y, al * kj);
    y += im.h * (kind !== 'ui' ? 0.82 : 1.6);
  });
  const right = txt(e, 'right', 'the art of the|effortless edit').split('|');
  y = H * num(e, 'right_y', 0.715);
  right.forEach((ln, j) => {
    const im = cached(st, `r:${j}`, () => textImg(ln, W * 0.058, 'didonei', inkc, 0, [22, 22, 24], 0, [cream, W * 0.01]));
    const kj = easeOut((C.lt - 0.45 - 0.1 * j) / 0.35);
    C.comp(im, W * 0.95 - im.w + (1 - kj) * W * 0.03, y, al * kj);
    y += im.h * 0.78;
  });
}

register({
  name: 'cover-star',
  draw(C, e, st) {
    if (e.o.look === 'editorial') return coverEditorial(C, e, st);
    const { W, H } = C;
    const lt = C.lt;
    const k = easeOut(lt / 0.35);
    const al = clamp((e.d - lt) / 0.2);
    if (k > 0) C.filter(C.gl.fx('cs-pop', POP_MIX), { u_k: k });
    const title = txt(e, 'text', 'VIBE').toUpperCase();
    const colr = rgb(e.o.color, [232, 36, 52]);
    const mast = cached(st, 'm', () => fitText(title, W * 0.92, 'bold', 600, { fill: colr }));
    const mastH = Math.min(mast.h, H * 0.24);
    C.place(mast, W / 2, H * 0.035 + mastH / 2 - (1 - k) * mastH, mastH / mast.h, 0, al * k, true);
    const iss = cached(st, 'i', () => textImg(txt(e, 'issue', 'THE CREATOR ISSUE  ·  2026'), W * 0.025, 'mono', [255, 255, 255], 0, [22, 22, 24], 3));
    C.place(iss, W / 2, H * 0.03, 1, 0, al * k, true);
    const lines = txt(e, 'lines', '22 effects|you can steal|no editor|needed').split('|');
    let y = H * 0.5;
    lines.forEach((ln, j) => {
      const big = j === 0;
      const im = cached(st, `l:${j}`, () => textImg(ln, W * (big ? 0.085 : 0.045), big ? 'serif' : 'bold', big ? YELLOW : [255, 255, 255], 0, [22, 22, 24], 5));
      const kj = easeOut((lt - 0.15 - 0.08 * j) / 0.3);
      C.comp(im, W * 0.05 - (1 - kj) * 60, y, al * kj, false, true);
      y += im.h * 0.86;
    });
    const bc = cached(st, 'b', () => {
      const rnd = new PyRandom(1);
      const bw = Math.trunc(W * 0.16);
      const bh = Math.trunc(W * 0.09);
      const im = new RImg(bw, bh);
      im.g.fillStyle = '#fff';
      im.g.fillRect(0, 0, bw, bh);
      im.g.fillStyle = '#000';
      let x = 8;
      while (x < bw - 8) {
        const w = choice(rnd, [2, 2, 3, 5]);
        const top = Math.max(1, Math.round(bh * 0.06));
        const bot = Math.max(top, bh - Math.max(2, Math.round(bh * 0.19)));
        im.g.fillRect(x, top, w, bot - top + 1);
        x += w + choice(rnd, [2, 3, 4]);
      }
      return im;
    });
    C.comp(bc, W * 0.95 - bc.w, H * 0.93 - bc.h, al * k, false, true);
  },
});

// ---------- red-collage ----------
const RED = [238, 34, 34] as const;

// black and white you, the room 0.62 darker, then fx.vignette(0.45 k)
const COLLAGE = `
uniform sampler2D u_src;
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  float g = clamp((l - 0.5) * 1.25 + 0.5, 0.0, 1.0);
  float m = matteAt(v_px);
  float bw = g * m + g * 0.62 * (1.0 - m);
  vec3 c = s.rgb * (1.0 - u_k) + vec3(bw) * u_k;
  vec2 q = (v_px - u_eng * 0.5) / (u_eng * vec2(0.75, 0.7));
  float d = clamp(dot(q, q), 0.0, 1.0);
  o = vec4(c * (1.0 - 0.45 * u_k * d), s.a);
}`;

register({
  name: 'red-collage',
  draw(C, e, st) {
    const { W, H } = C;
    const lt = C.lt;
    const k = clamp(lt / 0.15);
    if (k > 0) C.filter(C.gl.fx('red-collage', COLLAGE), { u_k: k }, true);
    const red = rgb(e.o.color, [...RED] as [number, number, number]);
    const al = fade(C, e);
    const w = cached(st, 'w', () => fitText(txt(e, 'text', 'EDIT').toUpperCase(), W * 0.98, 'uib', 700, { fill: red, glow: [red, 34] }));
    const s = 1.12 - 0.12 * easeOut(lt / 0.4);
    C.place(w, W / 2, Math.max(w.h * 0.42, C.fy - C.fw * 1.05), s, 0, clamp(lt / 0.12) * al, true);
    const lines = txt(e, 'lines', 'ONE CLIP.|22 EFFECTS.|ZERO APPS.').split('|');
    const size = cached(st, 'sz', () => linesFit(lines, W * 0.8, 'uib', Math.trunc(W * 0.14)));
    let y = Math.max(H * 0.5, C.fy + C.fw * 1.55);
    lines.forEach((ln, j) => {
      const im = cached(st, `l:${j}`, () => textImg(ln, size, 'uib', j === 1 ? red : [255, 255, 255], 0, [22, 22, 24], 8));
      const kk = clamp((lt - 0.18 - 0.13 * j) / 0.16);
      if (kk > 0) C.place(im, W * 0.05 + im.w / 2, y + im.h / 2, 1.4 - 0.4 * easeOut(kk), 0, kk * al, false, true);
      y += size;
    });
    const tag = cached(st, 'tag', () => textImg(txt(e, 'tag', 'REC  ·  RED COLLAGE'), W * 0.027, 'mono', red));
    const dot = cached(st, 'dot', () => {
      const n = Math.trunc(tag.h * 0.4);
      const im = new RImg(n, n);
      ellipse(im.g, [0, 0, n - 1, n - 1], [red[0], red[1], red[2], (red as readonly number[])[3] ?? 255]);
      return im;
    });
    const blink = Math.trunc(lt * 2.5) % 2 === 0 ? 1.0 : 0.35;
    C.place(dot, W * 0.07, H * 0.93, 1, 0, al * k * blink, false, true);
    C.place(tag, W * 0.07 + dot.w + tag.w / 2, H * 0.93, 1, 0, al * k, false, true);
  },
});

// ---------- led-sign ----------
// A dot-matrix sign: the letter grid is built once (11 rows a line) and drawn by one shader that also dims the room
// around you. The glow (a gaussian of the dots) is summed analytically over the neighbouring cells; the flicker
// phases are numpy's default_rng(3).random (16 bits in the grid texture's green and blue).
const LED = `
uniform sampler2D u_src;
uniform sampler2D u_L;
uniform vec4 u_box;      // x0, y0, cell, dot area
uniform vec2 u_grid;     // cols, rows
uniform vec3 u_face;
uniform vec3 u_col;
uniform float u_k, u_kc, u_sweep, u_lt;
float bAt(int cx, int cy) {
  cx = clamp(cx, 0, int(u_grid.x) - 1);
  cy = clamp(cy, 0, int(u_grid.y) - 1);
  vec4 t = texelFetch(u_L, ivec2(cx, cy), 0);
  float lit = t.r * clamp((u_sweep - float(cx)) / 3.0, 0.0, 1.0);
  float ph = (floor(t.g * 255.0 + 0.5) * 256.0 + floor(t.b * 255.0 + 0.5)) / 65535.0;
  float flick = 0.82 + 0.18 * sin(ph * 50.0 + u_lt * 30.0);
  return max(lit * flick, 0.09);
}
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = matteAt(v_px);
  vec2 q = vec2((v_px.x - u_face.x) / (u_eng.x * 0.6), (v_px.y - (u_face.y + u_eng.y * 0.25)) / (u_eng.y * 0.55));
  float d = dot(q, q);
  float bright = 1.0 - u_k * (0.84 - 0.3 * clamp(1.0 - d, 0.0, 1.0));
  vec3 c = s.rgb * (bright * (1.0 - m) + m * (1.0 - 0.18 * u_k));
  float cell = u_box.z;
  vec2 p = v_px - u_box.xy;
  vec2 size = u_grid * cell;
  if (p.x >= 0.0 && p.y >= 0.0 && p.x < size.x && p.y < size.y) {
    ivec2 ci = ivec2(floor(p / cell));
    vec2 lp = p - vec2(ci) * cell;
    float dt = clamp(cell * 0.36 - length(lp - cell * 0.5) + 0.5, 0.0, 1.0);
    float pan = dt * bAt(ci.x, ci.y);
    float sg = cell * 0.9;
    float glow = 0.0;
    for (int dy = -3; dy <= 3; dy++)
      for (int dx = -3; dx <= 3; dx++) {
        vec2 ctr = (vec2(ci + ivec2(dx, dy)) + 0.5) * cell;
        vec2 r = p - ctr;
        glow += bAt(ci.x + dx, ci.y + dy) * exp(-dot(r, r) / (2.0 * sg * sg));
      }
    glow *= u_box.w / (6.2831853 * sg * sg);
    vec3 v = clamp(u_col * (pan + glow * 1.6), 0.0, 1.0);
    c = clamp(c + v * u_kc * (1.0 - m), 0.0, 1.0);
  }
  o = vec4(c, s.a);
}`;

interface LedGrid {
  im: Img;
  cols: number;
  rows: number;
  cell: number;
  area: number;
}

/** the letter grid of fx_led_sign's setup(): text at 40 px, cropped to its ink, box-resized to 11 rows, > 0.42 */
function ledGrid(C: Frame, lines: string[]): LedGrid {
  const mats: { w: number; h: number; v: Uint8Array }[] = [];
  for (const s of lines) {
    const f = F('uib', 40);
    const w = Math.trunc(f.getlength(s)) + 8;
    const im = new RImg(w, 56);
    f.draw(im.g, 4, 2, s, '#fff', 'la');
    const a = im.g.getImageData(0, 0, im.w, im.h).data;
    let x0 = im.w;
    let y0 = im.h;
    let x1 = 0;
    let y1 = 0;
    for (let y = 0; y < im.h; y++)
      for (let x = 0; x < im.w; x++)
        if (a[(y * im.w + x) * 4 + 3]) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x + 1);
          y1 = Math.max(y1, y + 1);
        }
    if (x1 <= x0) [x0, y0, x1, y1] = [0, 0, w, 56];
    const cw = x1 - x0;
    const chh = y1 - y0;
    const rows = 11;
    const cols = Math.max(1, Math.round((cw / chh) * rows));
    const v = new Uint8Array(rows * cols);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const ya = y0 + Math.floor((r * chh) / rows);
        const yb = Math.max(ya + 1, y0 + Math.floor(((r + 1) * chh) / rows));
        const xa = x0 + Math.floor((c * cw) / cols);
        const xb = Math.max(xa + 1, x0 + Math.floor(((c + 1) * cw) / cols));
        let sum = 0;
        for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) sum += a[(y * im.w + x) * 4 + 3];
        v[r * cols + c] = sum / ((yb - ya) * (xb - xa) * 255) > 0.42 ? 1 : 0;
      }
    mats.push({ w: cols, h: rows, v });
  }
  const cols = Math.max(...mats.map((m) => m.w)) + 2;
  const rows = mats.length * 12 - 1;
  const cell = Math.trunc(Math.min((C.W * 0.96) / cols, (C.H * 0.3) / (mats.length * 12)));
  const im = new RImg(cols, rows);
  const d = im.g.createImageData(cols, rows);
  const rnd = new NpRandom(3);
  mats.forEach((m, i) => {
    const o = Math.trunc((cols - m.w) / 2);
    for (let r = 0; r < m.h; r++) for (let c = 0; c < m.w; c++) d.data[((i * 12 + r) * cols + o + c) * 4] = m.v[r * m.w + c] * 255;
  });
  for (let q = 0; q < rows * cols; q++) {
    const v = Math.round(Math.fround(rnd.random()) * 65535);
    d.data[q * 4 + 1] = v >> 8;
    d.data[q * 4 + 2] = v & 255;
    d.data[q * 4 + 3] = 255;
  }
  im.g.putImageData(d, 0, 0);
  let area = 0;
  for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) area += clamp(cell * 0.36 - Math.hypot(x - cell / 2 + 0.5, y - cell / 2 + 0.5) + 0.5);
  return { im, cols, rows, cell, area };
}

register({
  name: 'led-sign',
  draw(C, e, st) {
    const lt = C.lt;
    const k = clamp(lt / 0.2) * clamp((e.d - lt) / 0.2);
    C.faceCam(1 + (num(e, 'push', 1.08) - 1) * easeInout(lt / e.d), 0.42);
    const lines = txt(e, 'text', 'STUDIO').toUpperCase().split('|');
    const colr = rgb(e.o.color, [255, 146, 48]);
    const g = cached(st, 'm', () => ledGrid(C, lines));
    const sweep = clamp((lt - 0.15) / 0.75) * (g.cols + 4);
    const pw = g.cols * g.cell;
    const ph = g.rows * g.cell;
    let x0 = Math.trunc(C.W / 2 - pw / 2);
    let y0 = Math.trunc(Math.max(C.H * 0.03, C.fy - C.fw * 0.75 - ph));
    // the clip's layer transform moves / scales the sign (the dimmed room stays): fx_led_sign with c.xf
    let s = 1;
    if (C.xf) {
      s = C.xf[0];
      x0 = Math.trunc(x0 * s + C.xf[2]);
      y0 = Math.trunc(y0 * s + C.xf[5]);
    }
    if (C.rec) C.record([pw * s, 0, x0, 0, ph * s, y0]);
    const tex = C.S.texOf(g.im);
    C.filter(
      C.gl.fx('led-sign', LED),
      {
        u_L: tex.tex,
        u_box: [x0, y0, g.cell * s, g.area * s * s],
        u_grid: [g.cols, g.rows],
        u_col: [colr[0] / 255, colr[1] / 255, colr[2] / 255],
        u_k: k,
        u_kc: k * (((colr as readonly number[])[3] ?? 255) / 255),
        u_sweep: sweep,
        u_lt: lt,
      },
      true,
    );
  },
});

// ---------- pastel-word ----------
const PURPLE = [124, 92, 255] as const;

const PASTEL = `
uniform sampler2D u_src;
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = matteAt(v_px);
  float t = clamp(v_px.y / u_eng.y * 0.8 + v_px.x / u_eng.x * 0.2, 0.0, 1.0);
  vec3 g = vec3(0.70, 0.67, 0.97) * (1.0 - t) + vec3(0.93, 0.90, 1.0) * t;
  float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  vec3 bg = g * (0.86 + 0.22 * l);
  vec3 you = clamp(s.rgb * 0.93 + 0.05, 0.0, 1.0);
  o = vec4(s.rgb * (1.0 - u_k) + (you * m + bg * (1.0 - m)) * u_k, s.a);
}`;

/** fx.cursor: a white arrow pointer with a dark rim, shadowed */
function cursorImg(size: number): Img {
  const s = size;
  const im = new RImg(s * 0.95, s * 1.45);
  const pts: [number, number][] = [[3, 3], [3, s * 1.12], [s * 0.3, s * 0.87], [s * 0.5, s * 1.33], [s * 0.66, s * 1.26], [s * 0.46, s * 0.8], [s * 0.82, s * 0.8]];
  polygon(im.g, pts, [255, 255, 255, 255]);
  line(im.g, [...pts, pts[0]], [0, 0, 0, 255], Math.max(2, Math.trunc(s / 14)), 'curve');
  return shadowed(im, 6, 3, 110);
}

register({
  name: 'pastel-word',
  draw(C, e, st) {
    const { W, H } = C;
    const lt = C.lt;
    const k = clamp(lt / 0.2);
    const al = fade(C, e);
    if (k > 0) C.filter(C.gl.fx('pastel-word', PASTEL), { u_k: k }, true);
    const word = cached(st, 'w', () => {
      const w = fitText(txt(e, 'text', 'REELS').toUpperCase(), W * 0.96, 'uib', 700, { fill: [255, 255, 255] });
      return [w.h, shadowed(w, 24, 12, 60)] as const;
    });
    const dk = easeOut(lt / 0.45);
    C.place(word[1], W / 2, Math.max(word[0] * 0.45, C.fy - C.fw * 1.2) - (1 - dk) * H * 0.06, 1, 0, al * clamp(lt / 0.15), true);
    const cw = W * 0.86;
    const chh = W * 0.15;
    const cy = H * 0.865 + (1 - easeOut((lt - 0.15) / 0.35)) * H * 0.2;
    const at = e.d * 0.6;
    const on = lt >= at;
    const key = `card:${on}`;
    let card = st.get(key) as Img | undefined;
    if (!card) {
      const c = rrect(cw, chh, chh * 0.3, [255, 255, 255, 248]);
      const av = faceChip(C, e, st, chh * 0.64);
      if (av) alphaComposite(c, av, Math.trunc(chh * 0.18), Math.trunc((chh - av.h) / 2));
      F('uib', chh * 0.22).draw(c.g, chh * 0.98, chh * 0.38, txt(e, 'name', 'Your Name'), 'rgb(20,20,22)', 'lm');
      const h1 = txt(e, 'handle', '@yourhandle  ·  ');
      const f = F('uim', chh * 0.15);
      f.draw(c.g, chh * 0.98, chh * 0.66, h1, 'rgb(140,140,150)', 'lm');
      f.draw(c.g, chh * 0.98 + f.getlength(h1), chh * 0.66, txt(e, 'role', 'creator'), css([...PURPLE, 255]), 'lm');
      F('uib', chh * 0.2).draw(c.g, cw - chh * 0.22, chh / 2, on ? 'Following' : 'Follow', on ? 'rgb(140,140,150)' : css([...PURPLE, 255]), 'rm');
      card = shadowed(c, 18, 8, 90);
      if (av) st.set(key, card);
      else C.S.pending('face chip');
    }
    const sq = on ? 1 - 0.06 * Math.sin(Math.PI * clamp((lt - at) / 0.25)) : 1;
    C.place(card, W / 2, cy, sq, 0, al * clamp((lt - 0.15) / 0.12), false, true);
    const cu = cached(st, 'cur', () => cursorImg(W * 0.06));
    const ck = easeInout((lt - 0.25) / Math.max(0.2, at - 0.3));
    const tx = W / 2 + cw / 2 - chh * 0.55;
    const ty = cy + chh * 0.12;
    const sx = W * 1.02;
    const sy = H * 1.02;
    C.place(cu, sx + (tx - sx) * ck + cu.w / 2, sy + (ty - sy) * ck + cu.h / 2, on && lt - at < 0.15 ? 0.85 : 1, 0, al * clamp((lt - 0.25) / 0.1));
  },
});

// ---------- headline-wall ----------
const HW_TEXT =
  'Protect your personal data in 5 minutes::197K views|Easiest no-code scroll animation websites::124K views|' +
  'How to make your resume stand out::83K views|Same shot, two edits::61K views|' +
  'The tool that halved my editing time::40K views|Automate your inbox in 10 minutes::38K views|' +
  'Protect your personal data on the internet::140K views';
const HW_LOOKS: [readonly number[], readonly number[]][] = [
  [[255, 255, 255], [20, 20, 22]],
  [[22, 20, 24], [255, 255, 255]],
  [[246, 238, 226], [30, 24, 20]],
  [[255, 214, 10], [20, 20, 22]],
];

function hwCard(W: number, items: string[][], i: number): Img {
  const [title, meta] = [...items[i % items.length], ''].slice(0, 2);
  const [bg, fg] = HW_LOOKS[i % HW_LOOKS.length];
  const cw = Math.trunc(W * 0.5);
  const f = F('uib', cw * 0.085);
  const lines: string[] = [];
  let cur = '';
  for (const w of title.split(' ')) {
    const tst = `${cur} ${w}`.trim();
    if (f.getlength(tst) > cw * 0.84 && cur) {
      lines.push(cur);
      cur = w;
    } else cur = tst;
  }
  lines.push(cur);
  const lh = cw * 0.1;
  const chh = Math.trunc(cw * 0.1 + lh * lines.length + cw * 0.16);
  const im = rrect(cw, chh, cw * 0.04, [bg[0], bg[1], bg[2], 255]);
  lines.forEach((ln, j) => f.draw(im.g, cw * 0.08, cw * 0.07 + j * lh, ln, css([fg[0], fg[1], fg[2], 255]), 'la'));
  const my = chh - cw * 0.085;
  const s = cw * 0.04;
  polygon(im.g, [[cw * 0.08, my - s / 2], [cw * 0.08, my + s / 2], [cw * 0.08 + s * 0.9, my]], [255, 48, 64, 255]);
  F('uim', cw * 0.045).draw(im.g, cw * 0.08 + s * 1.5, my, meta ? `@yourhandle  ·  ${meta}` : '@yourhandle', css([fg[0], fg[1], fg[2], 170]), 'lm');
  return shadowed(im, 14, 8, 110);
}

register({
  name: 'headline-wall',
  draw(C, e, st) {
    const { W, H } = C;
    const u = W / 1080;
    const lt = C.lt;
    const al = fade(C, e);
    const items = txt(e, 'text', HW_TEXT).split('|').map((x) => x.split('::'));
    const N = Math.trunc(num(e, 'count', 13));
    const pos = cached(st, 'pos', () =>
      Array.from({ length: N }, (_, i) => [new PyRandom(i * 7 + 1).uniform(0.2, 0.8), new PyRandom(i * 7 + 2).uniform(0.07, 0.42), new PyRandom(i * 7 + 3).uniform(-9, 9)]),
    );
    const gap = num(e, 'gap', 0.09);
    for (let i = 0; i < N; i++) {
      const t0 = i * gap;
      if (lt < t0) break;
      const card = cached(st, `card:${i}`, () => hwCard(W, items, i));
      const [x, y, r] = pos[i];
      const kk = easeBack((lt - t0) / 0.22);
      C.place(card, x * W, y * H, 0.55 + 0.45 * kk, r, al * clamp((lt - t0) / 0.06), true);
    }
    const t1 = N * gap + 0.1;
    if (lt > t1) {
      const pill = cached(st, 'pill', () => {
        const a = textImg(txt(e, 'total', '672K'), 96 * u, 'anton', [255, 255, 255]);
        const b = textImg(txt(e, 'label', 'views from 7 reels'), 34 * u, 'uib', [255, 255, 255]);
        const pw = Math.trunc(a.w + b.w + 30 * u);
        const ph = Math.trunc(Math.max(a.h, b.h) + 10 * u);
        const p = rrect(pw, ph, ph * 0.28, [217, 119, 87, 245]);
        alphaComposite(p, a, Math.trunc(8 * u), Math.floor((ph - a.h) / 2));
        alphaComposite(p, b, Math.trunc(a.w + 8 * u), Math.floor((ph - b.h) / 2));
        return shadowed(p, 18, 8, 110);
      });
      C.place(pill, W / 2, Math.max(C.fy + C.fw * 1.8, H * 0.6), 0.6 + 0.4 * pop(C, t1, 0.3), -3, al * clamp((lt - t1) / 0.08), false, true);
    }
  },
});
