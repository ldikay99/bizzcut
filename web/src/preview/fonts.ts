// The engine's fonts (vendor/fx.py FONT / WGHT), loaded as static instances from /api/preview/fonts/<kind>, and
// text metrics that follow Pillow's BASIC layout exactly the way the engine sees them:
//   * every glyph advance is hinted, i.e. rounded to whole pixels; no kerning, no ligatures
//   * getlength(s) = sum of rounded advances
//   * ascender = ceil(hhea.ascender * size / upem), descender = floor(hhea.descender * size / upem) (FreeType)
//   * getbbox(s) (anchor 'la', origin = top of the ascender): x from min(0, ink left) to max(advance, ink right),
//     y from the ink top to the ink bottom, all grown by the stroke width
// Glyphs are drawn one by one at their integer pen positions so canvas text lands where Pillow puts it.
//
// Fonts load on demand (the first text that needs one) and in the background (prefetchFonts); until a font has
// arrived, text is drawn with a system stand-in of the same build, and the frame is redrawn once it is there.

export type FontKind =
  | 'bold' | 'serif' | 'mono' | 'hand' | 'ui' | 'uim' | 'uib' | 'anton' | 'mont' | 'monts' | 'montb' | 'didone' | 'didoneb' | 'didonei';

export const FONT_KINDS: FontKind[] = ['bold', 'serif', 'mono', 'hand', 'ui', 'uim', 'uib', 'anton', 'mont', 'monts', 'montb', 'didone', 'didoneb', 'didonei'];

interface FaceInfo {
  /** CSS font-family value: the quoted family of the loaded instance, or a list of system stand-ins */
  family: string;
  upem: number;
  asc: number;
  desc: number;
  /** a stand-in while the engine font downloads (close metrics and shapes, not exact) */
  fallback?: boolean;
}

const faces = new Map<FontKind, FaceInfo>();
const loading = new Map<FontKind, Promise<void>>();
const failed = new Set<FontKind>();
/** when a kind last failed to load (no retry storm while the server cannot provide it) */
const failedAt = new Map<FontKind, number>();
/** kinds something was drawn with a stand-in for: their arrival invalidates cached rasters */
const fellBack = new Set<FontKind>();
let usedFallback = false;
let epoch = 0;
const listeners = new Set<() => void>();
let base = '';

/** API base (same origin by default) */
export function setFontBase(b: string) {
  base = b;
}

/**
 * Increments when a font arrived that something had already been drawn without (raster caches key on it). Fonts
 * that arrive before anything needed them do not bump it: background loading never throws cached rasters away.
 */
export function fontEpoch() {
  return epoch;
}

/** a font arrived that something was drawn without: cached text rasters are stale */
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

/** the server is still building these (first use on a machine): a background prefetch asks again later */
class Deferred extends Error {}

/** kinds whose in-flight request is a background prefetch (it may come back "still building") */
const prefetching = new Set<FontKind>();

export function ensureFont(kind: FontKind, prefetch = false): Promise<void> {
  if (faces.has(kind)) return Promise.resolve();
  let p = loading.get(kind);
  // something needs this font now: a prefetch that is told "still building" turns into a real request
  if (p && !prefetch && prefetching.has(kind)) return p.catch((e) => (e instanceof Deferred ? ensureFont(kind) : Promise.reject(e)));
  if (p) return p;
  const at = failedAt.get(kind);
  if (at !== undefined && performance.now() - at < 10000) return Promise.reject(new Error(`font ${kind}: retry later`));
  p = (async () => {
    const res = await fetch(`${base}/api/preview/fonts/${kind}${prefetch ? '?prefetch=1' : ''}`);
    if (res.status === 202) throw new Deferred(`font ${kind}: being built`);
    if (!res.ok) throw new Error(`font ${kind}: ${res.status}`);
    const buf = await res.arrayBuffer();
    const m = parseHhea(buf);
    const family = `RS-${kind}`;
    const ff = new FontFace(family, buf);
    await ff.load();
    document.fonts.add(ff);
    faces.set(kind, { family: `"${family}"`, ...m });
    failed.delete(kind);
    if (fellBack.delete(kind)) {
      for (const k of [...fontCache.keys()]) if (k.startsWith(`${kind}:`)) fontCache.delete(k);
      epoch++;
      listeners.forEach((f) => f());
    }
  })();
  if (prefetch) prefetching.add(kind);
  void p.finally(() => prefetching.delete(kind)).catch(() => {});
  p.catch((e) => {
    loading.delete(kind);
    if (e instanceof Deferred) return;
    failed.add(kind);
    failedAt.set(kind, performance.now());
  });
  loading.set(kind, p);
  return p;
}

/**
 * Load fonts in the background, a couple at a time: the browser has few connections per host, and the preview's
 * own assets (meta, mattes, the video) must not queue behind fonts nothing uses yet.
 */
export function prefetchFonts(kinds: readonly FontKind[] = FONT_KINDS, parallel = 2): void {
  const todo = kinds.filter((k) => !faces.has(k) && !loading.has(k));
  const later: FontKind[] = [];
  let running = 0;
  const next = (): void => {
    const k = todo.shift();
    if (!k) {
      // fonts the server is still building (first use on this machine): ask again in a while
      if (--running === 0 && later.length) window.setTimeout(() => prefetchFonts(later, parallel), 10000);
      return;
    }
    void ensureFont(k, true)
      .catch((e) => {
        if (e instanceof Deferred) later.push(k);
      })
      .finally(next);
  };
  for (let i = 0; i < parallel; i++) {
    running++;
    next();
  }
}

export function fontReady(kind: FontKind): boolean {
  return faces.has(kind);
}

/** an engine font that something was drawn without is still on its way */
export function fontsPending(): boolean {
  for (const k of fellBack) if (!failed.has(k)) return true;
  return false;
}

/** true when something was drawn with a stand-in font since the last call */
export function takeFallbackUse(): boolean {
  const u = usedFallback;
  usedFallback = false;
  return u;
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

/** system stand-ins of a similar build, used while an engine font loads */
const FALLBACK: Record<FontKind, string> = {
  bold: 'Arial, "Segoe UI", Helvetica, sans-serif',
  ui: '"Segoe UI", Arial, Helvetica, sans-serif',
  uim: '"Segoe UI", Arial, Helvetica, sans-serif',
  uib: '"Segoe UI", Arial, Helvetica, sans-serif',
  mont: 'Arial, Helvetica, sans-serif',
  monts: 'Arial, Helvetica, sans-serif',
  montb: '"Arial Black", Arial, Helvetica, sans-serif',
  anton: 'Impact, "Arial Narrow", sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  didone: '"Bodoni MT", Didot, Georgia, serif',
  didoneb: '"Bodoni MT", Didot, Georgia, serif',
  didonei: '"Bodoni MT", Didot, Georgia, serif',
  mono: 'Consolas, "Courier New", monospace',
  hand: '"Segoe Print", "Bradley Hand", cursive',
};

/**
 * Glyph metrics are measured once per family at a reference size and scaled. Canvas advances are linear in the size
 * (a scaled advance equals the at-size measurement but for rare rounding ties); measuring at every size cost about
 * 0.15 ms per glyph, so each new size (a slider drag) re-measured the whole alphabet.
 */
const REF = 1000;
interface RefGlyph {
  w: number;
  l: number;
  r: number;
  a: number;
  d: number;
  ink: boolean;
}
const refGlyphs = new Map<string, Map<string, RefGlyph>>();
function refGlyph(family: string, ch: string): RefGlyph {
  let m = refGlyphs.get(family);
  if (!m) refGlyphs.set(family, (m = new Map()));
  let g = m.get(ch);
  if (!g) {
    const c = measureCtx();
    c.font = `${REF}px ${family}`;
    const t = c.measureText(ch);
    g = {
      w: t.width,
      l: t.actualBoundingBoxLeft,
      r: t.actualBoundingBoxRight,
      a: t.actualBoundingBoxAscent,
      d: t.actualBoundingBoxDescent,
      ink: t.actualBoundingBoxRight + t.actualBoundingBoxLeft > 0.01 && t.actualBoundingBoxAscent + t.actualBoundingBoxDescent > 0.01,
    };
    m.set(ch, g);
  }
  return g;
}

const fallbackFaces = new Map<FontKind, FaceInfo>();
function fallbackFace(kind: FontKind): FaceInfo {
  let f = fallbackFaces.get(kind);
  if (!f) {
    const family = FALLBACK[kind];
    const c = measureCtx();
    c.font = `${REF}px ${family}`;
    const t = c.measureText('Hg');
    f = { family, upem: REF, asc: t.fontBoundingBoxAscent || REF * 0.9, desc: -(t.fontBoundingBoxDescent || REF * 0.22), fallback: true };
    fallbackFaces.set(kind, f);
  }
  return f;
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
  private readonly family: string;
  private glyphs = new Map<string, Glyph>();

  constructor(readonly kind: FontKind, size: number, info: FaceInfo) {
    this.size = Math.max(6, Math.trunc(size));
    this.family = info.family;
    this.css = `${this.size}px ${info.family}`;
    this.asc = Math.ceil((info.asc * this.size) / info.upem - 1e-9);
    this.desc = Math.floor((info.desc * this.size) / info.upem + 1e-9);
  }

  glyph(ch: string): Glyph {
    let g = this.glyphs.get(ch);
    if (!g) {
      const m = refGlyph(this.family, ch);
      const k = this.size / REF;
      g = {
        adv: Math.round(m.w * k),
        l: Math.floor(-m.l * k),
        r: Math.ceil(m.r * k),
        a: Math.ceil(m.a * k),
        d: Math.ceil(m.d * k),
        ink: m.ink,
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

/**
 * fx.font(kind, size). While the engine font is still loading (loading starts here) a system stand-in is returned,
 * so text shows at once; listeners of onFontsChanged redraw with the real font when it arrives. null only where no
 * canvas text is available.
 */
export function font(kind: FontKind, size: number): PFont | null {
  let info = faces.get(kind);
  if (!info) {
    void ensureFont(kind).catch(() => {});
    if (typeof OffscreenCanvas === 'undefined') return null;
    info = fallbackFace(kind);
    usedFallback = true;
    fellBack.add(kind);
  }
  const k = `${kind}:${Math.max(6, Math.trunc(size))}${info.fallback ? ':fb' : ''}`;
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
