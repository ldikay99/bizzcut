// The engine's fonts, loaded as the same files the engine draws with, and text metrics that follow Pillow exactly
// the way the engine sees them (vendor/fx.py font(), vendor/textlayout.py ChainFont):
//   * a font is a bundled kind (static instances of vendor/fx.py FONT / WGHT from /api/preview/fonts/<kind>), a
//     family of the free catalogue ("Roboto:700", /api/fonts/file) or a font uploaded to the project ("user:<name>")
//   * plain text the face covers follows Pillow's BASIC layout: every glyph advance is hinted (rounded to whole
//     pixels), no kerning, no ligatures; getlength(s) = sum of rounded advances; ascender = ceil(hhea.ascender *
//     size / upem), descender = floor(hhea.descender * size / upem) (FreeType); getbbox(s) (anchor 'la') from
//     min(0, ink left) to max(advance, ink right), ink top to ink bottom, grown by the stroke width. Glyphs are drawn
//     one by one at their integer pen positions so canvas text lands where Pillow puts it
//   * any other text (characters the face lacks, scripts that need shaping, right-to-left) is laid out in runs like
//     textlayout.ChainFont (textruns.ts holds the shared algorithm): each cluster takes the first face that has it
//     (the primary, the fallback of its script, the base Noto fallback at the primary's weight, Noto Emoji); runs in
//     visual order at whole-pixel pen positions; a shaped run is drawn and measured whole by the browser's shaper
//     (HarfBuzz, like libraqm in the engine), a BASIC run glyph by glyph as above
//
// Fonts load on demand (the first text that needs one) and in the background (prefetchFonts); until a font has
// arrived, text is drawn with a system stand-in of the same build, and the frame is redrawn once it is there.
import { Slots } from '../lib/slots';
import type { Build } from './textruns';
import { IGNORABLE, KINDS, SHAPE, chars, clusters, direction, fallbackRefs, hanFamily, resolveDirs, visualOrder } from './textruns';

export type BundledKind =
  | 'bold' | 'serif' | 'mono' | 'hand' | 'ui' | 'uim' | 'uib' | 'anton' | 'mont' | 'monts' | 'montb' | 'didone' | 'didoneb' | 'didonei';
/** a bundled kind, a catalogue ref ("Roboto:700") or a user font ("user:<name>") */
// eslint-disable-next-line @typescript-eslint/ban-types
export type FontKind = BundledKind | (string & {});

export const FONT_KINDS: BundledKind[] = ['bold', 'serif', 'mono', 'hand', 'ui', 'uim', 'uib', 'anton', 'mont', 'monts', 'montb', 'didone', 'didoneb', 'didonei'];
const KIND_SET = new Set<string>(FONT_KINDS);
export const isKind = (r: string): r is BundledKind => KIND_SET.has(r);

interface FaceInfo {
  /** CSS font-family value: the quoted family of the loaded face, or a list of system stand-ins */
  family: string;
  upem: number;
  asc: number;
  desc: number;
  /** a stand-in while the font downloads (close metrics and shapes, not exact) */
  fallback?: boolean;
  /** code points the face maps (null for a stand-in) */
  cmap: Set<number> | null;
  weight: number;
  italic: boolean;
  build: Build;
  /** a fallback face the server could not provide (it is skipped, as the engine skips it) */
  missing?: boolean;
}

const faces = new Map<string, FaceInfo>();
const loading = new Map<string, Promise<void>>();
const failed = new Set<string>();
/** when a font last failed to load (no retry storm while the server cannot provide it) */
const failedAt = new Map<string, number>();
/** fonts something was drawn with a stand-in for: their arrival invalidates cached rasters */
const fellBack = new Set<string>();
let usedFallback = false;
let epoch = 0;
const listeners = new Set<() => void>();
let base = '';
let project: string | null = null;
let lang: string | null = null;

/** API base (same origin by default) */
export function setFontBase(b: string) {
  base = b;
}

/** the project whose user fonts "user:<name>" names, and its language (picks the Han fallback: ja, ko, zh-TW) */
export function setFontContext(projectId: string | null, language: string | null) {
  const l = language ? language.toLowerCase() : null;
  if (projectId === project && l === lang) return;
  const userFonts = projectId !== project;
  project = projectId;
  lang = l;
  if (userFonts) for (const k of [...faces.keys()]) if (k.startsWith('user:')) faces.delete(k);
  fontCache.clear();
  epoch++;
  listeners.forEach((f) => f());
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

function tables(v: DataView): Map<string, number> {
  const n = v.getUint16(4);
  const out = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    const tag = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    out.set(tag, v.getUint32(o + 8));
  }
  return out;
}

function parseHhea(buf: ArrayBuffer): { upem: number; asc: number; desc: number } {
  const v = new DataView(buf);
  const t = tables(v);
  const head = t.get('head');
  const hhea = t.get('hhea');
  if (head === undefined || hhea === undefined) throw new Error('font without head/hhea');
  return { upem: v.getUint16(head + 18), asc: v.getInt16(hhea + 4), desc: v.getInt16(hhea + 6) };
}

/** the code points a font maps (cmap formats 4 and 12, the Unicode subtables fontTools' getBestCmap reads) */
export function parseCmap(buf: ArrayBuffer): Set<number> {
  const v = new DataView(buf);
  const cmap = tables(v).get('cmap');
  const out = new Set<number>();
  if (cmap === undefined) return out;
  const n = v.getUint16(cmap + 2);
  let best = -1;
  let bestRank = -1;
  for (let i = 0; i < n; i++) {
    const pid = v.getUint16(cmap + 4 + i * 8);
    const eid = v.getUint16(cmap + 6 + i * 8);
    const off = v.getUint32(cmap + 8 + i * 8);
    const fmt = v.getUint16(cmap + off);
    // full Unicode (format 12) first, then the BMP (format 4), like getBestCmap
    const rank = fmt === 12 && ((pid === 3 && eid === 10) || pid === 0) ? 3 : fmt === 4 && ((pid === 3 && eid === 1) || pid === 0) ? 2 : -1;
    if (rank > bestRank) {
      bestRank = rank;
      best = cmap + off;
    }
  }
  if (best < 0) return out;
  const fmt = v.getUint16(best);
  if (fmt === 4) {
    const segX2 = v.getUint16(best + 6);
    const ends = best + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const ranges = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = v.getUint16(ends + s * 2);
      const start = v.getUint16(starts + s * 2);
      const delta = v.getInt16(deltas + s * 2);
      const ro = v.getUint16(ranges + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g: number;
        if (ro === 0) g = (c + delta) & 0xffff;
        else {
          const gi = ranges + s * 2 + ro + (c - start) * 2;
          g = v.getUint16(gi);
          if (g) g = (g + delta) & 0xffff;
        }
        if (g) out.add(c);
      }
    }
  } else if (fmt === 12) {
    const groups = v.getUint32(best + 12);
    for (let i = 0; i < groups; i++) {
      const o = best + 16 + i * 12;
      const start = v.getUint32(o);
      const end = v.getUint32(o + 4);
      const g0 = v.getUint32(o + 8);
      for (let c = start; c <= end; c++) if (g0 + (c - start)) out.add(c);
    }
  }
  return out;
}

/** the server is still building these (first use on a machine): a background prefetch asks again later */
class Deferred extends Error {}

/** fonts whose in-flight request is a background prefetch (it may come back "still building") */
const prefetching = new Set<string>();
let faceSeq = 0;

function fontUrl(ref: string, prefetch: boolean): string | null {
  // one URL for the background prefetch and the real use (the prefetch is a header): the browser keeps ONE copy, so a
  // font prefetched earlier is never downloaded again when something draws with it, nor after a reload
  void prefetch;
  if (isKind(ref)) return `${base}/api/preview/fonts/${ref}`;
  if (ref.startsWith('user:')) return project ? `${base}/api/projects/${encodeURIComponent(project)}/fonts/file?ref=${encodeURIComponent(ref)}` : null;
  return `${base}/api/fonts/file?ref=${encodeURIComponent(ref)}`;
}

/** primaries that cannot be had draw as the engine draws them: with its default face (uib) */
async function aliasToDefault(ref: string) {
  await ensureFont('uib');
  const u = faces.get('uib')!;
  faces.set(ref, { ...u });
}

/**
 * Font files downloading at once (a few hundred KB each). On HTTP/1.1 the browser has 6 connections per host: a
 * burst of every font took them all, and the project's own requests (brand, soundtrack, clips, the matte worker)
 * waited behind megabytes of fonts for as long as a slow link needed (30 s through an SSH tunnel). Fonts something
 * draws with go first; background prefetches wait for a free slot.
 */
const fontSlots = new Slots(2);

/** a font file, read whole inside its download slot */
interface FontFile {
  status: number;
  ok: boolean;
  headers: Headers;
  buf: ArrayBuffer | null;
}

function download(ref: string, url: string, prefetch: boolean): Promise<FontFile> {
  return fontSlots.run(ref, prefetch ? 'later' : 'now', async () => {
    const res = await fetch(url, prefetch ? { priority: 'low', headers: { 'X-Reel-Prefetch': '1' } } : undefined);
    const buf = res.ok && res.status !== 202 ? await res.arrayBuffer() : null;
    return { status: res.status, ok: res.ok, headers: res.headers, buf };
  });
}

export function ensureFont(ref: FontKind, prefetch = false, asFallback = false): Promise<void> {
  if (faces.has(ref)) return Promise.resolve();
  let p = loading.get(ref);
  // something needs this font now: a queued prefetch goes first, and one told "still building" turns into a real request
  if (p && !prefetch && prefetching.has(ref)) {
    fontSlots.promote(ref);
    return p.catch((e) => (e instanceof Deferred ? ensureFont(ref) : Promise.reject(e)));
  }
  if (p) return p;
  const at = failedAt.get(ref);
  if (at !== undefined && performance.now() - at < 10000) return Promise.reject(new Error(`font ${ref}: retry later`));
  p = (async () => {
    const url = fontUrl(ref, prefetch);
    const res = url ? await download(ref, url, prefetch) : null;
    if (res && res.status === 202) throw new Deferred(`font ${ref}: being built`);
    const sub = res?.headers.get('X-Reel-Font-Substitute') ?? null;
    if (!res || !res.ok || !res.buf || (asFallback && sub)) {
      if (res && res.status >= 500) throw new Error(`font ${ref}: ${res.status}`);
      // the engine skips a fallback it cannot have, and draws an unknown primary with its default face
      if (asFallback) faces.set(ref, { family: 'sans-serif', upem: 1000, asc: 900, desc: -220, cmap: new Set(), weight: 400, italic: false, build: 'sans', missing: true });
      else await aliasToDefault(ref);
    } else {
      const buf = res.buf;
      const m = parseHhea(buf);
      const family = isKind(ref) ? `RS-${ref}` : `RSF-${++faceSeq}`;
      const ff = new FontFace(family, buf);
      await ff.load();
      document.fonts.add(ff);
      const k = KINDS[isKind(ref) ? ref : (sub ?? '')];
      const h = (name: string) => res.headers.get(name);
      faces.set(ref, {
        family: `"${family}"`,
        ...m,
        cmap: parseCmap(buf),
        weight: k ? k.weight : Number(h('X-Reel-Font-Weight') ?? 400) || 400,
        italic: k ? k.italic : h('X-Reel-Font-Italic') === '1',
        build: k ? k.build : ((h('X-Reel-Font-Build') ?? 'sans') as Build),
      });
    }
    failed.delete(ref);
    if (fellBack.delete(ref)) {
      fontCache.clear();
      epoch++;
      listeners.forEach((f) => f());
    }
  })();
  if (prefetch) prefetching.add(ref);
  void p.finally(() => prefetching.delete(ref)).catch(() => {});
  p.catch((e) => {
    loading.delete(ref);
    if (e instanceof Deferred) return;
    failed.add(ref);
    failedAt.set(ref, performance.now());
  });
  loading.set(ref, p);
  return p;
}

/**
 * Load fonts in the background, a couple at a time and after any font something draws with (fontSlots): the browser
 * has few connections per host, and the preview's own assets (meta, mattes, the video) must not queue behind fonts
 * nothing uses yet.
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
    void ensureFont(k, isKind(k))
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

/** a font that something was drawn without is still on its way */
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

/** system stand-ins of a similar build, used while a font loads */
const STANDIN: Record<string, string> = {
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

const standins = new Map<string, FaceInfo>();
function standinFace(ref: string): FaceInfo {
  let f = standins.get(ref);
  if (!f) {
    const k = KINDS[ref];
    const build: Build = k ? k.build : 'sans';
    const family = STANDIN[ref] ?? (build === 'serif' ? 'Georgia, serif' : build === 'mono' ? 'monospace' : 'Arial, sans-serif');
    const c = measureCtx();
    c.font = `${REF}px ${family}`;
    const t = c.measureText('Hg');
    f = {
      family,
      upem: REF,
      asc: t.fontBoundingBoxAscent || REF * 0.9,
      desc: -(t.fontBoundingBoxDescent || REF * 0.22),
      fallback: true,
      cmap: null,
      weight: k ? k.weight : 400,
      italic: k ? k.italic : false,
      build,
    };
    standins.set(ref, f);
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

/** Python round(): half to even (the engine rounds shaped run advances with it) */
function pyRound(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** one run of a laid-out string (textlayout.Run) */
export interface Run {
  text: string;
  /** the face it is drawn with (the primary itself for its own runs) */
  font: PFont;
  dir: 'ltr' | 'rtl';
  shaped: boolean;
  x: number;
  adv: number;
  /** fallback ref, null for the primary */
  ref: string | null;
}

/** A Pillow ImageFont.truetype(kind, int(size)) look-alike, with textlayout.ChainFont's fallback runs. */
export class PFont {
  readonly size: number;
  readonly css: string;
  readonly asc: number;
  /** descender in pixels, negative (FreeType sign) */
  readonly desc: number;
  private readonly family: string;
  private glyphs = new Map<string, Glyph>();
  private runCache = new Map<string, Run[]>();

  constructor(
    readonly kind: FontKind,
    size: number,
    private readonly info: FaceInfo,
  ) {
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

  /** the primary face draws the string alone, the old way (a stand-in draws everything itself) */
  plain(s: string): boolean {
    const cm = this.info.cmap;
    if (!cm) return true;
    if (SHAPE.test(s)) return false;
    for (const ch of s) {
      if (ch === '\n' || ch === '\r') continue;
      if (!cm.has(ch.codePointAt(0)!)) return false;
    }
    return true;
  }

  // ---------- the old path (Pillow BASIC) ----------
  private basicLength(s: string): number {
    let x = 0;
    for (const ch of s) x += this.glyph(ch).adv;
    return x;
  }

  private basicBbox(s: string, stroke: number): [number, number, number, number] {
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

  /** glyph by glyph at Pillow's pen positions, pen origin (bx, by) on the baseline; stroke first, then the fill */
  private basicDraw(g: OffscreenCanvasRenderingContext2D, bx: number, by: number, s: string, fill: string, stroke: number, strokeFill: string) {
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

  // ---------- runs (textlayout.ChainFont.runs) ----------
  private pick(cs: string[], a: number, b: number, han: string): [PFont, string | null] {
    const cps = cs.slice(a, b).map((c) => c.codePointAt(0)!).filter((c) => !IGNORABLE(c));
    if (!cps.length) cps.push(cs[a].codePointAt(0)!);
    const pm = this.info.cmap!;
    if (cps.every((c) => pm.has(c))) return [this, null];
    const cands: [PFont, string, FaceInfo | null][] = [];
    for (const ref of fallbackRefs(this.info.weight, this.info.italic, this.info.build, cps[0], han)) {
      const fi = faces.get(ref);
      if (fi?.missing) continue;
      cands.push([font(ref, this.size, true)!, ref, fi ?? null]);
    }
    for (const [f, ref, fi] of cands) {
      if (!fi) return [f, ref]; // still loading: the first candidate in order stands in (redrawn once it is here)
      if (cps.every((c) => fi.cmap!.has(c))) return [f, ref];
    }
    if (pm.has(cps[0])) return [this, null];
    for (const [f, ref, fi] of cands) if (fi && fi.cmap!.has(cps[0])) return [f, ref];
    return [this, null];
  }

  runs(s: string): Run[] {
    const hit = this.runCache.get(s);
    if (hit) return hit;
    const cs = chars(s);
    const cl = clusters(cs);
    const han = hanFamily(s, lang);
    const picks = cl.map(([a, b]) => this.pick(cs, a, b, han));
    const dirs = cl.map(([a]) => direction(cs[a]));
    const para = (dirs.find((d) => d !== 'N') ?? 'L') as 'R' | 'L';
    const rd = resolveDirs(dirs, para);
    const groups: { parts: string[]; f: PFont; d: 'R' | 'L'; ref: string | null }[] = [];
    cl.forEach(([a, b], i) => {
      const [f, ref] = picks[i];
      const last = groups[groups.length - 1];
      const t = cs.slice(a, b).join('');
      if (last && last.f === f && last.d === rd[i]) last.parts.push(t);
      else groups.push({ parts: [t], f, d: rd[i], ref });
    });
    const out: Run[] = groups.map(({ parts, f, d, ref }) => {
      const text = parts.join('');
      const shaped = d === 'R' || SHAPE.test(text);
      const dir = d === 'R' ? 'rtl' : 'ltr';
      return { text, font: f, dir, shaped, x: 0, adv: text ? (shaped ? f.shapedLength(text, dir) : f.basicLength(text)) : 0, ref };
    });
    const order = visualOrder(out.map((r) => (r.dir === 'rtl' ? 'R' : 'L')), para);
    const vis = order.map((i) => out[i]);
    let x = 0;
    for (const r of vis) {
      r.x = x;
      x += r.adv;
    }
    if (this.runCache.size > 512) this.runCache.clear();
    this.runCache.set(s, vis);
    return vis;
  }

  /** a shaped run's advance: the browser's shaper, rounded like the engine rounds libraqm's */
  shapedLength(s: string, dir: 'ltr' | 'rtl'): number {
    const c = measureCtx();
    c.font = this.css;
    c.direction = dir;
    const w = c.measureText(s).width;
    c.direction = 'ltr';
    return pyRound(w);
  }

  /** ink box of a run relative to its pen origin on the baseline (Pillow getbbox(..., anchor='ls')) */
  private runBox(r: Run, stroke: number): [number, number, number, number] {
    if (!r.shaped) {
      const b = r.font.basicBbox(r.text, stroke);
      return [b[0], b[1] - r.font.asc, b[2], b[3] - r.font.asc];
    }
    const c = measureCtx();
    c.font = r.font.css;
    c.direction = r.dir;
    const t = c.measureText(r.text);
    c.direction = 'ltr';
    return [
      Math.min(0, Math.floor(-t.actualBoundingBoxLeft)) - stroke,
      Math.floor(-t.actualBoundingBoxAscent) - stroke,
      Math.max(r.adv, Math.ceil(t.actualBoundingBoxRight)) + stroke,
      Math.ceil(t.actualBoundingBoxDescent) + stroke,
    ];
  }

  /** textlayout.ChainFont._ink: the runs, their total advance and the union of their boxes (baseline origin) */
  private ink(s: string, stroke: number): [Run[], number, [number, number, number, number]] {
    const rs = this.runs(s);
    const total = rs.reduce((a, r) => a + r.adv, 0);
    let l = 0;
    let t = Infinity;
    let rt = total;
    let b = -Infinity;
    for (const r of rs) {
      if (!r.text.trim()) continue;
      const bb = this.runBox(r, stroke);
      l = Math.min(l, r.x + bb[0]);
      t = Math.min(t, bb[1]);
      rt = Math.max(rt, r.x + bb[2]);
      b = Math.max(b, bb[3]);
    }
    if (t === Infinity) t = b = 0;
    return [rs, total, [l - (l === 0 ? stroke : 0), t, rt + (rt === total ? stroke : 0), b]];
  }

  /** textlayout.ChainFont._baseline: pen origin (left end of the baseline) relative to the anchor point */
  private baseline(anchor: string, total: number, box: readonly number[]): [number, number] {
    const h = anchor[0] ?? 'l';
    const v = anchor[1] ?? 'a';
    const dx = h === 'm' ? -total / 2 : h === 'r' ? -total : 0;
    const asc = this.asc;
    const desc = -this.desc;
    const dy = v === 'a' ? asc : v === 's' ? 0 : v === 'd' ? -desc : v === 'm' ? (asc - desc) / 2 : v === 't' ? -box[1] : -box[3];
    return [dx, dy];
  }

  // ---------- the Pillow API the effects use ----------
  getlength(s: string): number {
    if (this.plain(s)) return this.basicLength(s);
    return this.runs(s).reduce((a, r) => a + r.adv, 0);
  }

  /** Pillow getbbox(s, stroke_width) with anchor 'la': [left, top, right, bottom] */
  getbbox(s: string, stroke = 0): [number, number, number, number] {
    if (this.plain(s)) return this.basicBbox(s, stroke);
    const [, total, box] = this.ink(s, stroke);
    const [dx, dy] = this.baseline('la', total, box);
    return [Math.floor(box[0] + dx), Math.floor(box[1] + dy), Math.ceil(box[2] + dx), Math.ceil(box[3] + dy)];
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
   * positions; the stroke is drawn first, then the fill on top. Text in runs: each run at its whole-pixel pen
   * position, a shaped run whole (the browser shapes it like libraqm).
   */
  draw(g: OffscreenCanvasRenderingContext2D, x: number, y: number, s: string, fill: string, anchor = 'la', stroke = 0, strokeFill = '#000') {
    if (this.plain(s)) {
      const [dx, dy] = this.anchorOffset(s, anchor);
      this.basicDraw(g, x + dx, y + dy + this.asc, s, fill, stroke, strokeFill);
      return;
    }
    const [rs, total, box] = this.ink(s, stroke);
    const [dx, dy] = this.baseline(anchor, total, box);
    const ox = x + Math.floor(dx);
    const by = y + Math.floor(dy);
    for (const r of rs) {
      if (!r.text.trim()) continue;
      if (!r.shaped) {
        r.font.basicDraw(g, ox + r.x, by, r.text, fill, stroke, strokeFill);
        continue;
      }
      g.save();
      g.font = r.font.css;
      g.direction = r.dir;
      g.textBaseline = 'alphabetic';
      g.textAlign = 'left';
      if (stroke > 0) {
        g.lineJoin = 'round';
        g.lineCap = 'round';
        g.lineWidth = stroke * 2;
        g.strokeStyle = strokeFill;
        g.strokeText(r.text, ox + r.x, by);
      }
      g.fillStyle = fill;
      g.fillText(r.text, ox + r.x, by);
      g.restore();
    }
  }
}

const fontCache = new Map<string, PFont>();

/**
 * fx.font(kind, size). While the font is still loading (loading starts here) a system stand-in is returned, so text
 * shows at once; listeners of onFontsChanged redraw with the real font when it arrives. null only where no canvas
 * text is available. `asFallback`: a script fallback of another font (skipped when the server cannot provide it).
 */
export function font(kind: FontKind, size: number, asFallback = false): PFont | null {
  const ref = kind || 'uib';
  let info = faces.get(ref);
  if (!info) {
    void ensureFont(ref, false, asFallback).catch(() => {});
    if (typeof OffscreenCanvas === 'undefined') return null;
    info = standinFace(ref);
    usedFallback = true;
    fellBack.add(ref);
  }
  const k = `${ref}:${Math.max(6, Math.trunc(size))}${info.fallback ? ':fb' : ''}`;
  let f = fontCache.get(k);
  if (!f) {
    if (fontCache.size > 400) fontCache.clear();
    f = new PFont(ref, size, info);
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
