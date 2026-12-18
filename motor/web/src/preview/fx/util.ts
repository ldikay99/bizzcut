// Shared layout helpers from studio/motion.py (Block, text_anchor, anchor_point) and a glass/frosted panel shader.
import type { Fx } from '../anim';
import { num, txt } from '../anim';
import type { FontKind } from '../fonts';
import { F } from '../fonts';
import { hasRtl, wordLayout, wrapLine } from '../textruns';
import type { Mat3 } from '../gl';
import { mul as mulM } from '../gl';
import type { Frame } from '../frame';
import type { Word } from '../raster';

export const INK = [18, 18, 20] as const;
export const WHITE = [255, 255, 255] as const;
export const FONTS: Record<string, FontKind> = {
  montb: 'montb', anton: 'anton', inter: 'uib', uib: 'uib', archivo: 'bold', bold: 'bold', serif: 'serif',
  didone: 'didoneb', didoneb: 'didoneb', hand: 'hand', mono: 'mono', mont: 'mont',
};
/** motion.font_ref: the effect's aliases to bundled kinds; catalogue families and user fonts pass through */
export const fontRef = (v: string): FontKind => FONTS[v] ?? (v || 'montb');
export const fontOf = (e: Fx, d = 'montb'): FontKind => fontRef(txt(e, 'font', d));

export interface BWord {
  s: string;
  x: number;
  y: number;
  w: number;
  line: number;
  i: number;
  im?: Word;
  acc?: Word;
}

/** motion.Block: lines of words laid out once (x, y = text origin of each word inside the block) */
export class Block {
  size: number;
  lh: number;
  asc: number;
  top: number;
  bot: number;
  w: number;
  h: number;
  words: BWord[] = [];
  lines: [number, number, number, string][] = [];
  constructor(lines: string[], size: number, readonly kind: FontKind, maxW: number, align = 'center', lh = 1.16, fit = 'shrink') {
    // fit wrap: lines break between words at the asked size, which drops only for a word wider than maxW (motion.Block)
    if (fit === 'wrap') {
      const src = lines;
      const lay = (sz: number) => {
        const f = F(kind, sz);
        return src.flatMap((l) => wrapLine(l, (s) => f.getlength(s), maxW));
      };
      lines = lay(size);
      while (size > 12 && Math.max(...lines.map((l) => F(kind, size).getlength(l))) > maxW) {
        size = Math.trunc(size * 0.94);
        lines = lay(size);
      }
    }
    while (size > 12 && Math.max(...lines.map((l) => F(kind, size).getlength(l))) > maxW) size = Math.trunc(size * 0.94);
    this.size = size;
    const f = F(kind, size);
    const sp = f.getlength(' ');
    const [asc, desc] = f.metrics();
    this.lh = Math.trunc(size * lh);
    this.asc = asc;
    const bb = f.getbbox('Hg');
    this.top = bb[1];
    this.bot = bb[3];
    const widths = lines.map((l) => f.getlength(l));
    this.w = Math.trunc(Math.max(...widths) + 1);
    this.h = Math.trunc(this.lh * (lines.length - 1) + asc + desc * 0.6);
    lines.forEach((line, li) => {
      let x = align === 'left' ? 0 : align === 'right' ? this.w - widths[li] : (this.w - widths[li]) / 2;
      const y = li * this.lh;
      this.lines.push([x, y, widths[li], line]);
      if (hasRtl(line)) {
        // right-to-left: words run from the right (textlayout.word_layout)
        const ws = line.split(' ').filter((wd) => wd);
        const [xs] = wordLayout(ws, ws.map((wd) => f.getlength(wd)), sp);
        ws.forEach((wd, j) => this.words.push({ s: wd, x: x + xs[j], y, w: f.getlength(wd), line: li, i: 0 }));
        return;
      }
      for (const wd of line.split(' ')) {
        if (wd) this.words.push({ s: wd, x, y, w: f.getlength(wd), line: li, i: 0 });
        x += f.getlength(wd) + sp;
      }
    });
    this.words.forEach((w, j) => (w.i = j));
  }

  box(w: BWord, pad = 0.12): [number, number, number, number] {
    const p = this.size * pad;
    return [w.x - p, w.y + this.top - p * 0.75, w.x + w.w + p, w.y + this.bot + p * 0.25];
  }
}

/** motion.keep_inside: centre v of a block of this size moved so the block stays inside 0..full (centred if it cannot) */
export function keepInside(v: number, size: number, full: number, m: number): number {
  const lo = size / 2 + m;
  const hi = full - size / 2 - m;
  return lo > hi ? full / 2 : Math.min(Math.max(v, lo), hi);
}

/** motion.text_anchor: centre of a text block (custom x / y: a long block is kept inside the frame) */
export function textAnchor(C: Frame, e: Fx, bw: number, bh: number, def = 'auto'): [number, number] {
  const { W, H } = C;
  const pos = txt(e, 'pos', def);
  const m = H * 0.06;
  const hasXY = 'x' in e.o && 'y' in e.o && e.o.x !== null && e.o.x !== undefined && e.o.x !== '';
  if (pos === 'custom' || (hasXY && pos === 'auto')) return [keepInside(num(e, 'x', 0.5) * W, bw, W, W * 0.02), keepInside(num(e, 'y', 0.5) * H, bh, H, H * 0.02)];
  const headTop = C.fy - C.fw * 1.3;
  if (pos === 'top') return [W / 2, m * 1.6 + bh / 2];
  if (pos === 'middle') return [W / 2, H / 2];
  if (pos === 'bottom') return [W / 2, H * 0.8];
  if (pos === 'above-head' || (pos === 'auto' && headTop - m > bh * 0.8)) return [W / 2, Math.max(m + bh / 2, headTop - H * 0.02 - bh / 2)];
  return [W / 2, Math.min(H * 0.8, Math.max(C.fy + C.fw * 1.9, H * 0.66))];
}

/** motion.anchor_point: where a sticker / overlay goes */
export function anchorPoint(C: Frame, e: Fx, def = 'face-right'): [number, number] {
  const { W, H } = C;
  const a = txt(e, 'anchor', def);
  const m = W * 0.16;
  const set = (k: string) => e.o[k] !== null && e.o[k] !== undefined && e.o[k] !== '';
  if (a === 'custom' || (set('x') && set('y') && a === def)) return [num(e, 'x', 0.5) * W, num(e, 'y', 0.5) * H];
  const P: Record<string, [number, number]> = {
    'face-right': [Math.min(W - m, C.fx + C.fw * 1.55), C.fy - C.fw * 0.55],
    'face-left': [Math.max(m, C.fx - C.fw * 1.55), C.fy - C.fw * 0.55],
    'above-head': [C.fx, Math.max(m, C.fy - C.fw * 2.0)],
    'top-left': [m, H * 0.12],
    'top-right': [W - m, H * 0.12],
    'bottom-left': [m, H * 0.82],
    'bottom-right': [W - m, H * 0.82],
    center: [W / 2, H / 2],
  };
  return P[a] ?? [W / 2, H / 2];
}

/** frosted / creamy glass made from the frame behind it: blur(cur) * mul + tint * add + gradient, rounded mask */
const GLASS = `
uniform sampler2D u_blur;
uniform vec2 u_qsize;      // quad size in engine px
uniform float u_r;         // corner radius (engine px)
uniform float u_mul;
uniform vec3 u_add;
uniform float u_grad;      // + (1 - y) * grad (y 0..1 down the panel)
uniform float u_alpha;
uniform float u_maskA;     // mask opacity (fx rounded mask fill / 255)
void main() {
  vec3 b = texture(u_blur, v_px / u_eng).rgb;
  vec3 c = clamp(b * u_mul + u_add + (1.0 - v_q.y) * u_grad, 0.0, 1.0);
  vec2 p = v_q * u_qsize - u_qsize * 0.5;
  float d = sdRR(p, u_qsize * 0.5, u_r);
  float a = clamp(0.5 - d, 0.0, 1.0) * u_maskA * u_alpha;
  o = vec4(c * a, a);
}`;

export function glassQuad(C: Frame, blurTex: WebGLTexture, M: Mat3, qw: number, qh: number, r: number, mul: number, add: readonly number[], grad: number, alpha: number, maskA = 1) {
  const gl = C.gl;
  // the clip's layer transform: the panel moves (and samples the frame where it lands, like fx.xf_rect)
  if (C.xf) {
    const s = Math.hypot(C.xf[0], C.xf[3]);
    M = mulM(C.xf, M);
    qw *= s;
    qh *= s;
    r *= s;
  }
  if (C.rec) C.record(M);
  const cur = C.materialize();
  gl.bindTarget(cur);
  gl.draw(gl.fx('glass', GLASS), { u_blur: blurTex, u_qsize: [qw, qh], u_r: r, u_mul: mul, u_add: add as number[], u_grad: grad, u_alpha: alpha, u_maskA: maskA, u_mGain: 0 }, M, undefined, 'over');
}
