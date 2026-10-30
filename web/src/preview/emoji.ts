// Our own emoji and sticker library (docs/EMOJI.md) in the browser: the drawings of the items in use, fetched a few
// at a time from /api/emojis/draw (never the whole set), and drawn with Canvas 2D from the same nodes the engine
// rasterises (studio/emoji.py): even-odd fills and round strokes of M / L / C / Z paths on a 128 grid, solid colours
// or linear / radial gradients, opacity and clips; colour tokens resolve with the engine's arithmetic.
import { NotReady } from './fonts';
import { Img } from './raster';

export type Paint = string | { t: 'l' | 'r'; x: [number, number, number, number]; s: [number, string, number][] };
export interface EmojiNode {
  d: string;
  f?: Paint;
  s?: string;
  w?: number;
  o?: number;
  c?: number;
}
export interface EmojiDrawing {
  name: string;
  colors: { p: string; s: string; a: string };
  flat: EmojiNode[];
  volume: EmojiNode[];
}
export type RGB = readonly [number, number, number];

const BASE = (import.meta.env?.VITE_API_BASE as string | undefined) ?? '';
export const INK: RGB = [0x2b, 0x23, 0x20];
const WHITE: RGB = [255, 255, 255];
const TOKEN = /^(#[0-9a-fA-F]{6}|[psakw])([+-]\d+)?$/;

const drawings = new Map<string, EmojiDrawing>();
const missing = new Set<string>();
const queued = new Set<string>();
let flushing: Promise<void> | null = null;
const waiters = new Set<() => void>();

export const hexRgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** a colour token -> [r, g, b] (studio/emoji.py resolve: same order of operations, so the same rounding) */
export function resolve(tok: string, cols: Record<string, RGB>): RGB {
  const m = TOKEN.exec(tok);
  if (!m) return INK;
  const b = m[1];
  const base: RGB = b === 'k' ? INK : b === 'w' ? WHITE : b[0] === '#' ? hexRgb(b) : (cols[b] ?? INK);
  const k = m[2] ? parseInt(m[2], 10) : 0;
  const v = k > 0 ? base.map((c) => c + ((255 - c) * k) / 100) : k < 0 ? base.map((c) => c * (1 + k / 100)) : [...base];
  return v.map((c) => Math.floor(c + 0.5)) as unknown as RGB;
}

/** the item's p / s / a with overrides (the effect's colour params) */
export function itemColors(dr: EmojiDrawing, over: Partial<Record<'p' | 's' | 'a', RGB>> = {}): Record<string, RGB> {
  return { p: over.p ?? hexRgb(dr.colors.p), s: over.s ?? hexRgb(dr.colors.s), a: over.a ?? hexRgb(dr.colors.a) };
}

/** called when drawings arrive (the compositor redraws) */
export function onEmojis(fn: () => void): () => void {
  waiters.add(fn);
  return () => waiters.delete(fn);
}

async function flush(): Promise<void> {
  await Promise.resolve();
  const names = [...queued].slice(0, 24);
  for (const n of names) queued.delete(n);
  if (names.length) {
    try {
      const r = await fetch(`${BASE}/api/emojis/draw?names=${encodeURIComponent(names.join(','))}`);
      const j = r.ok ? ((await r.json()) as { items: EmojiDrawing[] }) : { items: [] };
      for (const it of j.items ?? []) drawings.set(it.name, it);
      for (const n of names) if (!drawings.has(n)) missing.add(n);
    } catch {
      for (const n of names) missing.add(n);
    }
    for (const f of waiters) f();
  }
  flushing = null;
  if (queued.size) flushing = flush();
}

/** ask for drawings (they arrive in batches; onEmojis listeners run when they do) */
export function prefetchEmojis(names: Iterable<string>): Promise<void> {
  for (const n of names) if (n && !drawings.has(n) && !missing.has(n)) queued.add(n);
  if (queued.size && !flushing) flushing = flush();
  return flushing ?? Promise.resolve();
}

/** the drawing of an item; an unknown name gives the question mark; NotReady until it has arrived */
export function emojiDrawing(name: string): EmojiDrawing {
  const d = drawings.get(name);
  if (d) return d;
  if (missing.has(name)) {
    if (name !== 'question') return emojiDrawing('question');
    throw new NotReady('emoji question');
  }
  void prefetchEmojis([name]);
  throw new NotReady(`emoji ${name}`);
}

export function emojiLoaded(name: string): EmojiDrawing | null {
  return drawings.get(name) ?? null;
}

/** put drawings in directly (tests, the library panel) */
export function addEmojiDrawings(items: EmojiDrawing[]) {
  for (const it of items) drawings.set(it.name, it);
}

const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const paths = new Map<string, Path2D>();
function path2d(d: string): Path2D {
  let p = paths.get(d);
  if (!p) {
    if (paths.size > 4000) paths.clear();
    p = new Path2D(d);
    paths.set(d, p);
  }
  return p;
}

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function gradient(g: Ctx, v: Exclude<Paint, string>, cols: Record<string, RGB>, cx = 0, cy = 0, r = 0): CanvasGradient {
  const gr = v.t === 'l' ? g.createLinearGradient(v.x[0], v.x[1], v.x[2], v.x[3]) : g.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [o, c, a] of v.s) gr.addColorStop(Math.min(1, Math.max(0, o)), css(resolve(c, cols), a));
  return gr;
}

/** draw a drawing into a 2D context whose transform maps the 128 grid to the target (caller sets it) */
export function drawNodes(g: Ctx, nodes: EmojiNode[], cols: Record<string, RGB>) {
  for (const n of nodes) {
    if (n.f === undefined && n.s === undefined) continue;
    g.save();
    if (n.c !== undefined) g.clip(path2d(nodes[n.c].d), 'evenodd');
    g.globalAlpha = n.o ?? 1;
    const p = path2d(n.d);
    if (n.s !== undefined) {
      g.strokeStyle = css(resolve(n.s, cols));
      g.lineWidth = n.w ?? 1;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.stroke(p);
    } else if (typeof n.f === 'string') {
      g.fillStyle = css(resolve(n.f, cols));
      g.fill(p, 'evenodd');
    } else if (n.f) {
      const v = n.f;
      if (v.t === 'r' && Math.abs(v.x[3] - v.x[2]) > 1e-6) {
        // an elliptical gradient: draw in a space where it is round, with the path mapped back into it
        const [cx, cy, rx, ry] = v.x;
        g.translate(cx, cy);
        g.scale(1, ry / rx);
        const q = new Path2D();
        q.addPath(p, new DOMMatrix().scale(1, rx / ry).translate(-cx, -cy));
        g.fillStyle = gradient(g, v, cols, 0, 0, rx);
        g.fill(q, 'evenodd');
      } else {
        g.fillStyle = v.t === 'r' ? gradient(g, v, cols, v.x[0], v.x[1], v.x[2]) : gradient(g, v, cols);
        g.fill(p, 'evenodd');
      }
    }
    g.restore();
  }
}

const cache = new Map<string, Img>();

/** an item as a size x size raster (studio/emoji.image), cached */
export function emojiRaster(name: string, style: string, size: number, over: Partial<Record<'p' | 's' | 'a', RGB>> = {}): Img {
  const dr = emojiDrawing(name);
  const st = style === 'flat' ? 'flat' : 'volume';
  const sz = Math.max(4, Math.trunc(size));
  const cols = itemColors(dr, over);
  const key = `${dr.name}|${st}|${sz}|${cols.p}|${cols.s}|${cols.a}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const im = new Img(sz, sz);
  im.g.setTransform(sz / 128, 0, 0, sz / 128, 0, 0);
  drawNodes(im.g, dr[st], cols);
  im.g.setTransform(1, 0, 0, 1, 0, 0);
  if (cache.size > 96) cache.clear();
  cache.set(key, im);
  return im;
}
