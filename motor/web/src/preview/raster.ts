// Pillow look-alikes on OffscreenCanvas, at ENGINE pixel size (1 raster pixel = 1 engine pixel), so the graphics
// helpers of vendor/fx.py and studio/motion.py port line by line:
//   Image.new / alpha_composite / resize / GaussianBlur, ImageDraw rounded_rectangle / ellipse / polygon / line,
//   fx.rrect, fx.shadowed, fx.text_img, fx.fit_text, motion.word_img.
// Pixel-centre convention: Pillow puts shape vertices on pixel centres, canvas on pixel corners, so geometric
// primitives here add 0.5 px; text origins are corners in both (FreeType), so text is not shifted.
import type { FontKind, PFont } from './fonts';
import { F, fontEpoch } from './fonts';

export type RGBA = readonly [number, number, number, number];

export const css = (c: readonly number[]) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${((c[3] ?? 255) / 255).toFixed(4)})`;

let IMG_ID = 1;

export class Img {
  readonly c: OffscreenCanvas;
  readonly g: OffscreenCanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  readonly id = IMG_ID++;
  /** bumped on every change after the first upload (GL texture cache) */
  version = 0;
  constructor(w: number, h: number) {
    this.w = Math.max(1, Math.trunc(w));
    this.h = Math.max(1, Math.trunc(h));
    this.c = new OffscreenCanvas(this.w, this.h);
    this.g = this.c.getContext('2d', { willReadFrequently: false })!;
    this.g.imageSmoothingQuality = 'high';
  }
  get width() {
    return this.w;
  }
  get height() {
    return this.h;
  }
  /** bytes this raster holds (memory accounting) */
  get bytes() {
    return this.w * this.h * 4;
  }
}

export function newImg(w: number, h: number, fill?: RGBA): Img {
  const im = new Img(w, h);
  if (fill && fill[3] > 0) {
    im.g.fillStyle = css(fill);
    im.g.fillRect(0, 0, im.w, im.h);
  }
  return im;
}

/** dst.alpha_composite(src, (x, y)) - Pillow wants integer offsets */
export function alphaComposite(dst: Img, src: Img | OffscreenCanvas, x = 0, y = 0) {
  const s = src instanceof Img ? src.c : src;
  dst.g.drawImage(s, Math.trunc(x), Math.trunc(y));
}

/** Image.resize((w, h)) */
export function resize(im: Img, w: number, h: number): Img {
  const out = new Img(w, h);
  out.g.imageSmoothingEnabled = true;
  out.g.imageSmoothingQuality = 'high';
  out.g.drawImage(im.c, 0, 0, out.w, out.h);
  return out;
}

/**
 * im.filter(ImageFilter.GaussianBlur(r)) (radius = standard deviation in both). Pillow blurs straight-alpha
 * channels separately, so a coloured layer on transparent black gets darker towards its soft edges (colour x
 * coverage); `pil` reproduces that (canvas filters blur premultiplied colour, which keeps the colour).
 */
export function blurImg(im: Img, r: number, pil = true): Img {
  if (r <= 0.05) return im;
  const out = new Img(im.w, im.h);
  out.g.filter = `blur(${r}px)`;
  out.g.drawImage(im.c, 0, 0);
  out.g.filter = 'none';
  if (pil) {
    const d = out.g.getImageData(0, 0, out.w, out.h);
    const p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const a = p[i + 3] / 255;
      if (a < 1) {
        p[i] *= a;
        p[i + 1] *= a;
        p[i + 2] *= a;
      }
    }
    out.g.putImageData(d, 0, 0);
  }
  return out;
}

// ---------- ImageDraw ----------
/** rounded_rectangle([x0, y0, x1, y1], r) path (inclusive pixel box) */
export function rrPath(g: OffscreenCanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, r: number) {
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.roundRect(x0, y0, w, h, rr);
}

export function roundedRect(g: OffscreenCanvasRenderingContext2D, box: [number, number, number, number], r: number, fill?: RGBA | null, outline?: RGBA | null, width = 1) {
  const [x0, y0, x1, y1] = box;
  if (fill) {
    rrPath(g, x0, y0, x1, y1, r);
    g.fillStyle = css(fill);
    g.fill();
  }
  if (outline && width > 0) {
    // Pillow draws the outline inside the box
    const hw = width / 2;
    rrPath(g, x0 + hw - 0.5, y0 + hw - 0.5, x1 - hw + 0.5, y1 - hw + 0.5, Math.max(0, r - hw));
    g.strokeStyle = css(outline);
    g.lineWidth = width;
    g.stroke();
  }
}

/** ellipse([x0, y0, x1, y1]) inclusive box */
export function ellipse(g: OffscreenCanvasRenderingContext2D, box: [number, number, number, number], fill?: RGBA | null, outline?: RGBA | null, width = 1) {
  const [x0, y0, x1, y1] = box;
  const cx = (x0 + x1) / 2 + 0.5;
  const cy = (y0 + y1) / 2 + 0.5;
  const rx = Math.max(0.01, (x1 - x0) / 2 + 0.5);
  const ry = Math.max(0.01, (y1 - y0) / 2 + 0.5);
  if (fill) {
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = css(fill);
    g.fill();
  }
  if (outline && width > 0) {
    g.beginPath();
    g.ellipse(cx, cy, Math.max(0.01, rx - width / 2), Math.max(0.01, ry - width / 2), 0, 0, Math.PI * 2);
    g.strokeStyle = css(outline);
    g.lineWidth = width;
    g.stroke();
  }
}

export function polygon(g: OffscreenCanvasRenderingContext2D, pts: [number, number][], fill: RGBA) {
  if (pts.length < 2) return;
  g.beginPath();
  g.moveTo(pts[0][0] + 0.5, pts[0][1] + 0.5);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] + 0.5, pts[i][1] + 0.5);
  g.closePath();
  g.fillStyle = css(fill);
  g.fill();
}

/** line(pts, fill, width, joint='curve'|None) */
export function line(g: OffscreenCanvasRenderingContext2D, pts: [number, number][], fill: RGBA, width: number, joint: 'curve' | null = 'curve') {
  if (pts.length < 2) return;
  g.beginPath();
  g.moveTo(pts[0][0] + 0.5, pts[0][1] + 0.5);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] + 0.5, pts[i][1] + 0.5);
  g.strokeStyle = css(fill);
  g.lineWidth = Math.max(1, width);
  g.lineJoin = joint === 'curve' ? 'round' : 'miter';
  g.lineCap = 'butt';
  g.stroke();
}

export function rect(g: OffscreenCanvasRenderingContext2D, box: [number, number, number, number], fill: RGBA) {
  g.fillStyle = css(fill);
  g.fillRect(box[0], box[1], box[2] - box[0] + 1, box[3] - box[1] + 1);
}

// ---------- vendor/fx.py helpers ----------
/** fx.rrect(w, h, r, fill, outline, width) */
export function rrect(w: number, h: number, r: number, fill: RGBA, outline?: RGBA | null, width = 0): Img {
  const im = new Img(w, h);
  roundedRect(im.g, [0, 0, im.w - 1, im.h - 1], Math.trunc(r), fill, outline ?? null, width);
  return im;
}

/** fx.shadowed: a soft drop shadow under the layer's alpha (Pillow pastes the shadow through its own alpha: a^2) */
export function shadowed(im: Img, blur = 18, dy = 10, alpha = 120): Img {
  const out = shadowOf(im, blur, dy, alpha);
  const pad = Math.trunc(blur * 2 + Math.abs(dy));
  out.g.drawImage(im.c, pad, pad);
  return out;
}

/** the soft shadow alone of fx.shadowed (same padding), without the layer on top */
export function shadowOf(im: Img, blur = 18, dy = 10, alpha = 120): Img {
  const pad = Math.trunc(blur * 2 + Math.abs(dy));
  const out = new Img(im.w + 2 * pad, im.h + 2 * pad);
  const sil = new Img(im.w, im.h);
  sil.g.drawImage(im.c, 0, 0);
  sil.g.globalCompositeOperation = 'source-in';
  sil.g.fillStyle = '#000';
  sil.g.fillRect(0, 0, im.w, im.h);
  const k = (alpha / 255) ** 2;
  out.g.save();
  out.g.globalAlpha = k;
  out.g.filter = blur > 0 ? `blur(${blur}px)` : 'none';
  out.g.drawImage(sil.c, pad, pad + Math.trunc(dy));
  out.g.restore();
  return out;
}

/** fx.text_img */
export function textImg(
  s: string,
  size: number,
  kind: FontKind = 'bold',
  fill: readonly number[] = [255, 255, 255],
  stroke = 0,
  strokeFill: readonly number[] = [22, 22, 24],
  shadow = 0,
  glow: [readonly number[], number] | null = null,
): Img {
  const f = F(kind, size);
  const bb = f.getbbox(s, stroke);
  const pad = Math.trunc(size * 0.2 + shadow * 2.5 + (glow ? glow[1] * 2.5 : 0)) + 4;
  const w = bb[2] - bb[0] + 2 * pad;
  const h = bb[3] - bb[1] + 2 * pad;
  const px = pad - bb[0];
  const py = pad - bb[1];
  const im = new Img(w, h);
  if (shadow) {
    const sh = new Img(w, h);
    f.draw(sh.g, px, py + shadow * 0.5, s, 'rgba(0,0,0,0.6275)', 'la', stroke, 'rgba(0,0,0,0.6275)');
    im.g.drawImage(blurImg(sh, shadow).c, 0, 0);
  }
  if (glow) {
    const gl = new Img(w, h);
    const gc = css([...glow[0], 255]);
    f.draw(gl.g, px, py, s, gc, 'la', Math.trunc(size * 0.04), gc);
    const b = blurImg(gl, glow[1]);
    im.g.drawImage(b.c, 0, 0);
    im.g.drawImage(b.c, 0, 0);
  }
  f.draw(im.g, px, py, s, css([...fill, 255]), 'la', stroke, css([...strokeFill, 255]));
  return im;
}

/** fx.fit_text: shrink by 8% steps until it fits max_w */
export function fitText(s: string, maxW: number, kind: FontKind = 'bold', start = 400, opts: { fill?: readonly number[]; shadow?: number; glow?: [readonly number[], number] | null; stroke?: number } = {}): Img {
  let size = start;
  while (size > 10 && F(kind, size).getlength(s) > maxW) size = Math.trunc(size * 0.92);
  return textImg(s, size, kind, opts.fill ?? [255, 255, 255], opts.stroke ?? 0, [22, 22, 24], opts.shadow ?? 0, opts.glow ?? null);
}

export interface Word {
  im: Img;
  ox: number;
  oy: number;
}

/**
 * Word rasters by their exact parameters (text, size, font face, colours, stroke, shadow). Typing in a title or
 * undoing a change rebuilds the clip's drawing, but every unchanged word comes from here instead of being drawn
 * again. Bounded by count and pixels; the rasters are never drawn into after creation.
 */
const wordCache = new Map<string, Word>();
let wordPixels = 0;
const WORD_CACHE_MAX = 192;
const WORD_CACHE_PIXELS = 12e6;

/** motion.word_img: a word as RGBA plus the offset of its text origin (left, ascender) inside the image */
/** blur radius (px) of the glow around a word of this size; 0 = none (studio/motion.py glow_radius) */
export function glowRadius(size: number, glow: number): number {
  return glow > 0 ? Math.max(1, Math.trunc(size * 0.22 * glow)) : 0;
}

export function wordImg(s: string, size: number, kind: FontKind, fill: readonly number[], stroke = 0, strokeFill: readonly number[] = [18, 18, 20], shadow = 0, glow = 0, glowFill: readonly number[] = [255, 214, 10]): Word {
  const f: PFont = F(kind, size);
  const key = `${f.css}|${fontEpoch()}|${size}|${s}|${fill.join(',')}|${stroke}|${strokeFill.join(',')}|${shadow}|${glow}|${glowFill.join(',')}`;
  const hit = wordCache.get(key);
  if (hit) {
    wordCache.delete(key);
    wordCache.set(key, hit);
    return hit;
  }
  const w = drawWord(f, s, size, fill, stroke, strokeFill, shadow, glow, glowFill);
  wordCache.set(key, w);
  wordPixels += w.im.w * w.im.h;
  while (wordCache.size > WORD_CACHE_MAX || (wordPixels > WORD_CACHE_PIXELS && wordCache.size > 1)) {
    const [k0, old] = wordCache.entries().next().value as [string, Word];
    wordCache.delete(k0);
    wordPixels -= old.im.w * old.im.h;
  }
  return w;
}

function drawWord(f: PFont, s: string, size: number, fill: readonly number[], stroke: number, strokeFill: readonly number[], shadow: number, glow = 0, glowFill: readonly number[] = [255, 214, 10]): Word {
  const bb = f.getbbox(s || ' ', stroke);
  const gr = glowRadius(size, glow);
  const pad = Math.trunc(size * 0.12 + shadow * 2.5 + stroke + gr * 2.5) + 4;
  const w = Math.max(1, bb[2] - bb[0]) + 2 * pad;
  const h = Math.max(1, bb[3] - bb[1]) + 2 * pad;
  const ox = pad - bb[0];
  const oy = pad - bb[1];
  const im = new Img(w, h);
  if (shadow) {
    const sh = new Img(w, h);
    f.draw(sh.g, ox, oy + shadow * 0.45, s, 'rgba(0,0,0,0.5882)', 'la', stroke, 'rgba(0,0,0,0.5882)');
    im.g.drawImage(blurImg(sh, shadow).c, 0, 0);
  }
  if (gr) {
    // a soft halo of glowFill under the letters (subtitles, small labels)
    const gl = new Img(w, h);
    const gw = Math.max(stroke, Math.trunc(size * 0.04));
    const ga = css([glowFill[0], glowFill[1], glowFill[2], Math.trunc(255 * Math.min(1, 0.45 + glow * 0.55))]);
    f.draw(gl.g, ox, oy, s, ga, 'la', gw, ga);
    im.g.drawImage(blurImg(gl, gr).c, 0, 0);
  }
  f.draw(im.g, ox, oy, s, css([...fill, 255]), 'la', stroke, css([...strokeFill, 255]));
  return { im, ox, oy };
}

/** multiply a raster's alpha by k (Pillow putalpha(alpha.point(v * k))) */
export function withAlpha(im: Img, k: number): Img {
  if (k >= 0.999) return im;
  const out = new Img(im.w, im.h);
  out.g.globalAlpha = Math.max(0, k);
  out.g.drawImage(im.c, 0, 0);
  return out;
}
