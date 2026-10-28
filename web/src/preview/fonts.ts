// The engine's fonts (vendor/fx.py FONT / WGHT), loaded as static instances from /api/preview/fonts/<kind>, and
// text metrics that follow Pillow's BASIC layout exactly the way the engine sees them:
//   * every glyph advance is hinted, i.e. rounded to whole pixels; no kerning, no ligatures
//   * getlength(s) = sum of rounded advances
//   * ascender = ceil(hhea.ascender * size / upem), descender = floor(hhea.descender * size / upem) (FreeType)
//   * getbbox(s) (anchor 'la', origin = top of the ascender): x from min(0, ink left) to max(advance, ink right),
//     y from the ink top to the ink bottom, all grown by the stroke width
// Glyphs are drawn one by one at their integer pen positions so canvas text lands where Pillow puts it.

export type FontKind =
  | 'bold' | 'serif' | 'mono' | 'hand' | 'ui' | 'uim' | 'uib' | 'anton' | 'mont' | 'monts' | 'montb' | 'didone' | 'didoneb' | 'didonei';

export const FONT_KINDS: FontKind[] = ['bold', 'serif', 'mono', 'hand', 'ui', 'uim', 'uib', 'anton', 'mont', 'monts', 'montb', 'didone', 'didoneb', 'didonei'];

interface FaceInfo {
  family: string;
  upem: number;
  asc: number;
  desc: number;
}

const faces = new Map<FontKind, FaceInfo>();
const loading = new Map<FontKind, Promise<void>>();
let epoch = 0;
const listeners = new Set<() => void>();
let base = '';

/** API base (same origin by default) */
export function setFontBase(b: string) {
  base = b;
}

/** increments whenever a font finished loading (raster caches key on it) */
export function fontEpoch() {
  return epoch;
}

export function onFontsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

function parseHhea(buf: ArrayBuffer): { upem: number; asc: number; desc: number } {
  const v = new DataView(buf);
  const n = v.getUint16(4);
  let head = -1;
  let hhea = -1;
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    const tag = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    if (tag === 'head') head = v.getUint32(o + 8);
    if (tag === 'hhea') hhea = v.getUint32(o + 8);
  }
  if (head < 0 || hhea < 0) throw new Error('font without head/hhea');
  return { upem: v.getUint16(head + 18), asc: v.getInt16(hhea + 4), desc: v.getInt16(hhea + 6) };
}

export function ensureFont(kind: FontKind): Promise<void> {
  if (faces.has(kind)) return Promise.resolve();
  let p = loading.get(kind);
  if (p) return p;
  p = (async () => {
    const res = await fetch(`${base}/api/preview/fonts/${kind}`);
    if (!res.ok) throw new Error(`font ${kind}: ${res.status}`);
    const buf = await res.arrayBuffer();
    const m = parseHhea(buf);
    const family = `RS-${kind}`;
    const ff = new FontFace(family, buf);
    await ff.load();
    document.fonts.add(ff);
    faces.set(kind, { family, ...m });
    epoch++;
    listeners.forEach((f) => f());
  })();
  p.catch(() => loading.delete(kind));
  loading.set(kind, p);
  return p;
}

export function fontReady(kind: FontKind): boolean {
  return faces.has(kind);
}

let mctx: OffscreenCanvasRenderingContext2D | null = null;
function measureCtx(): OffscreenCanvasRenderingContext2D {
  if (!mctx) {
    mctx = new OffscreenCanvas(4, 4).getContext('2d')!;
    mctx.textBaseline = 'alphabetic';
    mctx.textAlign = 'left';
  }
  return mctx;
}

interface Glyph {
  adv: number;
  /** ink box relative to the pen on the baseline: l (x min), r (x max), a (above baseline), d (below) */
  l: number;
  r: number;
  a: number;
  d: number;
  ink: boolean;
}

/** A Pillow ImageFont.truetype(kind, int(size)) look-alike. */
export class PFont {
  readonly size: number;
  readonly css: string;
  readonly asc: number;
  /** descender in pixels, negative (FreeType sign) */
  readonly desc: number;
  private glyphs = new Map<string, Glyph>();

  constructor(readonly kind: FontKind, size: number, info: FaceInfo) {
    this.size = Math.max(6, Math.trunc(size));
    this.css = `${this.size}px "${info.family}"`;
    this.asc = Math.ceil((info.asc * this.size) / info.upem - 1e-9);
    this.desc = Math.floor((info.desc * this.size) / info.upem + 1e-9);
  }

  glyph(ch: string): Glyph {
    let g = this.glyphs.get(ch);
    if (!g) {
      const c = measureCtx();
      c.font = this.css;
      const m = c.measureText(ch);
      const ink = m.actualBoundingBoxRight + m.actualBoundingBoxLeft > 0.01 && m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > 0.01;
      g = {
        adv: Math.round(m.width),
        l: Math.floor(-m.actualBoundingBoxLeft),
        r: Math.ceil(m.actualBoundingBoxRight),
        a: Math.ceil(m.actualBoundingBoxAscent),
        d: Math.ceil(m.actualBoundingBoxDescent),
        ink,
      };
      this.glyphs.set(ch, g);
    }
    return g;
  }

  /** (ascender, |descender|) like Pillow's getmetrics() */
  metrics(): [number, number] {
    return [this.asc, -this.desc];
  }

  getlength(s: string): number {
    let x = 0;
    for (const ch of s) x += this.glyph(ch).adv;
    return x;
  }

  /** Pillow getbbox(s, stroke_width) with anchor 'la': [left, top, right, bottom] */
  getbbox(s: string, stroke = 0): [number, number, number, number] {
    let x = 0;
    let l = 0;
    let r = 0;
    let top = Infinity;
    let bot = -Infinity;
    for (const ch of s) {
      const g = this.glyph(ch);
      if (g.ink) {
        l = Math.min(l, x + g.l);
        r = Math.max(r, x + g.r);
        top = Math.min(top, this.asc - g.a);
        bot = Math.max(bot, this.asc + g.d);
      }
      x += g.adv;
    }
    r = Math.max(r, x);
    if (top === Infinity) {
      top = this.asc;
      bot = this.asc;
    }
    return [l - stroke, top - stroke, r + stroke, bot + stroke];
  }

  /** offset from an anchor point to the top of the ascender line at the pen start (Pillow anchors) */
  anchorOffset(s: string, anchor: string): [number, number] {
    const h = anchor[0] ?? 'l';
    const v = anchor[1] ?? 'a';
    const w = this.getlength(s);
    const dx = h === 'm' ? -w / 2 : h === 'r' ? -w : 0;
    const dabs = -this.desc;
    const dy = v === 'm' ? -(this.asc + dabs) / 2 : v === 's' ? -this.asc : v === 'd' ? -(this.asc + dabs) : 0;
    return [dx, dy];
  }

  /**
   * Draw like ImageDraw.text(xy, s, font, fill, anchor, stroke_width, stroke_fill): glyph by glyph at Pillow's pen
   * positions; the stroke is drawn first, then the fill on top.
   */
  draw(g: OffscreenCanvasRenderingContext2D, x: number, y: number, s: string, fill: string, anchor = 'la', stroke = 0, strokeFill = '#000') {
    const [dx, dy] = this.anchorOffset(s, anchor);
    const bx = x + dx;
    const by = y + dy + this.asc;
    g.save();
    g.font = this.css;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    if (stroke > 0) {
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.lineWidth = stroke * 2;
      g.strokeStyle = strokeFill;
      let px = 0;
      for (const ch of s) {
        if (ch !== ' ') g.strokeText(ch, bx + px, by);
        px += this.glyph(ch).adv;
      }
    }
    g.fillStyle = fill;
    let px = 0;
    for (const ch of s) {
      if (ch !== ' ') {
        if (stroke > 0) g.strokeStyle = fill;
        g.fillText(ch, bx + px, by);
      }
      px += this.glyph(ch).adv;
    }
    g.restore();
  }
}

const fontCache = new Map<string, PFont>();

/** fx.font(kind, size); null while the font is still loading (loading starts here). */
export function font(kind: FontKind, size: number): PFont | null {
  const info = faces.get(kind);
  if (!info) {
    void ensureFont(kind).catch(() => {});
    return null;
  }
  const k = `${kind}:${Math.max(6, Math.trunc(size))}`;
  let f = fontCache.get(k);
  if (!f) {
    if (fontCache.size > 400) fontCache.clear();
    f = new PFont(kind, size, info);
    fontCache.set(k, f);
  }
  return f;
}

/** a font that must exist: throws a NotReady marker the compositor catches (the frame is redrawn when it loads) */
export class NotReady extends Error {
  constructor(what: string) {
    super(`not ready: ${what}`);
  }
}

export function F(kind: FontKind, size: number): PFont {
  const f = font(kind, size);
  if (!f) throw new NotReady(`font ${kind}`);
  return f;
}
