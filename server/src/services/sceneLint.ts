// Scene lint: a built scene laid out and photographed in the server's headless Chrome (CPU only), checked for what
// makes a take look broken or amateur, each problem with the moment, the element, the measured value, a severity and
// the param to change. Two modes:
//  - geometry: the DOM at 4 samples per second (no pixels) - text out of its box or the frame, elements cut by the
//    frame edge, text under the apps' interface (9:16), text under the project's captions, nothing moving for too
//    long, too many text blocks at once. Runs at the end of every build_scene.
//  - full: geometry + stills at the beats (two screenshots each: as is and with the text made transparent) for the
//    WCAG contrast of every text against the pixels actually behind it.
// Results only: the client gets issues and hints, never the page code, the template or this file.
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { ChromePipe, FAKE_ORIGIN, findChrome } from './chromePipe.js';
import { PROBE_JS } from './sceneLintProbe.js';

export type Severity = 'error' | 'warn' | 'info';
export type LintMode = 'full' | 'geometry';
export const LINT_CHECKS = ['text_outside_frame', 'text_overflow', 'edge_cut', 'safe_zone', 'caption_clash', 'low_contrast', 'static', 'text_density'] as const;
export type LintCheck = (typeof LINT_CHECKS)[number];

export interface LintIssue {
  check: LintCheck;
  severity: Severity;
  /** local seconds of the scene (0 = its first frame): from t to until */
  t: number;
  until?: number;
  /** what it is, in words: the text it shows and where it sits (px of the frame) */
  element: string;
  measured: string;
  value: number;
  /** the param whose text this is (`title`, `items[2]`), when it comes from one */
  param?: string;
  /** the beat the moment belongs to */
  beat?: string;
  hint: string;
}

type Rect = [number, number, number, number];

export interface TextSample {
  id: number;
  text: string;
  chars: number;
  r: Rect;
  box: Rect;
  clip: Rect | null;
  clipId: number;
  /** the part of the text every box that clips it lets through (null: none of it can be drawn) */
  vis?: Rect | null;
  lines: number;
  px: number;
  weight: number;
  color: [number, number, number, number] | null;
  stroke: [number, number, number, number] | null;
  shadow: boolean;
  clipText: boolean;
  ellipsis: boolean;
  op: number;
  /** inside the box that clips it and not covered by something above it */
  shown: boolean;
  /** under a blur filter (a layer pushed into the background on purpose) */
  blurred: boolean;
  /** inside a layer bigger than the frame (a camera zoom over a desktop): cropped on purpose */
  zoomed: boolean;
  caption: boolean;
  inStage: boolean;
}

export interface Sample {
  t: number;
  texts: TextSample[];
  cut: { id: number; edges: string; r: Rect; outside: number; text: string; kind: string }[];
  sig: string[];
}

export interface Zone {
  name: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface ZonesData {
  reference: [number, number];
  aspect: { min: number; max: number };
  platforms: Record<string, { label: string; zones: Zone[] }>;
}

export interface LintContext {
  W: number;
  H: number;
  duration: number;
  beats?: number[];
  beatNames?: string[];
  /** the template's own params (texts), for the hints */
  params?: Record<string, unknown>;
  /** the project's caption band (px of the frame) and its chunks (local s), when it captions the stretch over the scene */
  band?: { top: number; bottom: number } | null;
  chunks?: { s: number; e: number; text: string }[];
  /** the scene's colours by name (paletteColours) and the palette param they come from */
  colors?: Record<string, string>;
  palette?: { bg: string; accent: string; accent2: string };
  zones?: ZonesData | null;
  /** which apps' interface to check (default all in the zones file) */
  platforms?: string[];
}

/** A text's colour sample at a still: the measured contrast, before it is turned into an issue */
export interface ContrastSample {
  t: number;
  text: TextSample;
  ratio: number;
  median: number;
  fg: [number, number, number];
  bg: [number, number, number];
  need: number;
}

export interface LintReport {
  mode: LintMode;
  ok: boolean;
  duration: number;
  size: { width: number; height: number };
  checked: { geometry_samples: number; stills: number[]; checks: string[] };
  counts: { error: number; warn: number; info: number };
  issues: LintIssue[];
  more?: number;
  ms: { total: number; browser: number; geometry: number; pixels: number };
  page_errors?: string[];
}

// ---------------------------------------------------------------------------------------------------------------
// thresholds (frame fractions or seconds)
// ---------------------------------------------------------------------------------------------------------------
export const LINT_LIMITS = {
  /** a geometry problem counts when it lasts at least this long (s): entrances and exits pass through */
  persist: 0.4,
  /** a hold with nothing moving longer than this inside the scene (s); at the very end a calm tail is expected */
  staticMid: 2.0,
  staticEnd: 3.0,
  /** readable text blocks (two or more words, at least 2 % of the frame width high) on screen at once: both over the
   * limit is a warning, one of them a note */
  maxBlocks: 8,
  maxWords: 40,
  /** text under an app's interface: share of the text box inside a zone (warn / info) */
  zoneWarn: 0.5,
  zoneInfo: 0.15,
  /** WCAG 2 ratios; "large" text: at least 5 % of the frame width, or 4 % in bold */
  contrastNormal: 4.5,
  contrastLarge: 3,
  maxIssues: 40,
};

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const clip = (s: string, n = 48) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const where = (r: Rect) => `x ${Math.round(r[0])}-${Math.round(r[2])}, y ${Math.round(r[1])}-${Math.round(r[3])}`;
const describe = (t: { text: string; r: Rect }) => `text "${clip(t.text)}" (${where(t.r)})`;

// ---------------------------------------------------------------------------------------------------------------
// hints: which param a text comes from, which beat a moment belongs to
// ---------------------------------------------------------------------------------------------------------------
const norm = (s: string) => s.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();

/** The param (`key` or `key[i]`) whose text a block shows, and that param's length. */
export function paramFor(text: string, params: Record<string, unknown> | undefined): { key: string; len: number } | null {
  if (!params) return null;
  const t = norm(text);
  if (t.length < 2) return null;
  let best: { key: string; len: number; score: number } | null = null;
  const consider = (key: string, v: string) => {
    const p = norm(v);
    if (!p) return;
    let score = 0;
    if (p === t) score = 3;
    else if (p.includes(t) && t.length >= 3) score = 2 - (p.length - t.length) / (p.length + 1);
    else if (t.includes(p) && p.length >= 3) score = 1 - (t.length - p.length) / (t.length + 1);
    if (score > 0 && (!best || score > best.score)) best = { key, len: v.length, score };
  };
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string') consider(k, v);
    else if (Array.isArray(v)) v.forEach((x, i) => typeof x === 'string' && consider(`${k}[${i}]`, x));
  }
  const b = best as { key: string; len: number } | null;
  return b ? { key: b.key, len: b.len } : null;
}

export function beatAt(t: number, ctx: LintContext): { i: number; name: string } | null {
  const b = ctx.beats;
  if (!b?.length) return null;
  let i = -1;
  for (let k = 0; k < b.length; k++) if (b[k]! <= t + 0.05) i = k;
  if (i < 0) return null;
  return { i, name: ctx.beatNames?.[i] ?? `beat ${i + 1}` };
}

// ---------------------------------------------------------------------------------------------------------------
// colour
// ---------------------------------------------------------------------------------------------------------------
type RGB = [number, number, number];
const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
export const luminance = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export const contrastRatio = (a: RGB, b: RGB) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
};
const hex = (c: RGB) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const fromHex = (h: string): RGB => {
  const n = parseInt(h.replace('#', '').slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The colour moved toward white or black, whichever needs the smaller change, until it reaches `need` against
 * `other`; null when neither gets there. */
export function fixColour(c: RGB, other: RGB, need: number): RGB | null {
  let best: { t: number; m: RGB } | null = null;
  for (const target of [[255, 255, 255], [0, 0, 0]] as RGB[]) {
    for (let k = 0; k <= 40; k++) {
      const t = k / 40;
      const m = [c[0] + (target[0] - c[0]) * t, c[1] + (target[1] - c[1]) * t, c[2] + (target[2] - c[2]) * t].map(Math.round) as RGB;
      if (contrastRatio(m, other) >= need) {
        if (!best || t < best.t) best = { t, m };
        break;
      }
    }
  }
  return best?.m ?? null;
}

/** The palette param ("palette.accent") a scene colour comes from (paletteColours names), or null. */
function paletteKeyOf(c: RGB, ctx: LintContext): { key: string; name: string } | null {
  if (!ctx.colors) return null;
  let best: { name: string; d: number } | null = null;
  for (const [name, h] of Object.entries(ctx.colors)) {
    if (typeof h !== 'string' || !/^#[0-9a-f]{6}/i.test(h)) continue;
    const d = dist(c, fromHex(h));
    if (d < 36 && (!best || d < best.d)) best = { name, d };
  }
  if (!best) return null;
  const n = best.name;
  const key = /^bg|^bubbleIn/.test(n) ? 'bg' : /^accent2/.test(n) ? 'accent2' : /^accent/.test(n) ? 'accent' : null;
  return key ? { key: `palette.${key}`, name: n } : null;
}

// ---------------------------------------------------------------------------------------------------------------
// PNG (Chrome's screenshots: 8-bit RGB / RGBA, not interlaced)
// ---------------------------------------------------------------------------------------------------------------
export function decodePng(buf: Buffer): { w: number; h: number; ch: number; px: Uint8Array } {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let o = 8;
  let w = 0, h = 0, ch = 0;
  const idat: Buffer[] = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o);
    const type = buf.toString('latin1', o + 4, o + 8);
    const data = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      const depth = data[8], ct = data[9], il = data[12];
      if (depth !== 8 || il !== 0 || (ct !== 2 && ct !== 6)) throw new Error(`PNG kind not handled (depth ${depth}, colour ${ct}, interlace ${il})`);
      ch = ct === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const px = new Uint8Array(w * h * ch);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch]! : 0;
      const b = y ? px[dst - stride + x]! : 0;
      const c = x >= ch && y ? px[dst - stride + x - ch]! : 0;
      const v = raw[src + x]!;
      let r: number;
      if (f === 0) r = v;
      else if (f === 1) r = v + a;
      else if (f === 2) r = v + b;
      else if (f === 3) r = v + ((a + b) >> 1);
      else {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      px[dst + x] = r & 255;
    }
  }
  return { w, h, ch, px };
}

/** The WCAG contrast of one text at a still: its colour against the pixels behind it (the 10th percentile = the
 * worst tenth of its background) and the median. `shot` is the frame, `bare` the same frame with the text hidden. */
export function measureContrast(text: TextSample, shot: ReturnType<typeof decodePng>, bare: ReturnType<typeof decodePng>, scale: number, W: number, origin: [number, number] = [0, 0]): Omit<ContrastSample, 't' | 'text'> | null {
  const [x0, y0, x1, y1] = [(text.r[0] - origin[0]) * scale, (text.r[1] - origin[1]) * scale, (text.r[2] - origin[0]) * scale, (text.r[3] - origin[1]) * scale];
  const ax = Math.max(0, Math.floor(x0)), ay = Math.max(0, Math.floor(y0)), bx = Math.min(shot.w, Math.ceil(x1)), by = Math.min(shot.h, Math.ceil(y1));
  if (bx - ax < 2 || by - ay < 2) return null;
  const at = (img: typeof shot, x: number, y: number): RGB => {
    const i = (y * img.w + x) * img.ch;
    return [img.px[i]!, img.px[i + 1]!, img.px[i + 2]!];
  };
  // the text's colour as drawn: the most changed glyph pixels (their cores: an overlay, a blend mode or the opacity of
  // a parent is in them)
  const glyphs: { c: RGB; d: number }[] = [];
  const bgs: RGB[] = [];
  const step = Math.max(1, Math.floor(Math.sqrt(((bx - ax) * (by - ay)) / 4000)));
  for (let y = ay; y < by; y += step)
    for (let x = ax; x < bx; x += step) {
      const a = at(shot, x, y), b = at(bare, x, y);
      bgs.push(b);
      const d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      if (d > 12) glyphs.push({ c: a, d }); // the two shots differ only where the text is drawn
    }
  if (!bgs.length) return null;
  const median = (list: RGB[]): RGB => [0, 1, 2].map((k) => list.map((c) => c[k]!).sort((p, q) => p - q)[list.length >> 1]!) as RGB;
  const bgMed = median(bgs);
  // hardly any glyph pixels: the text is not really drawn here (covered, clipped, faded by something): not judged
  if (glyphs.length < Math.max(6, bgs.length * 0.02)) return null;
  let fg = median(glyphs.sort((p, q) => q.d - p.d).slice(0, Math.max(3, Math.ceil(glyphs.length * 0.3))).map((g) => g.c));
  // thin type in a half-scale still never covers a whole pixel: its glyph pixels are blends of the text's colour and
  // the ground. When the measured colour lies on the way from the ground to the text's own colour (its style colour at
  // its opacity), it is that colour, partly drawn; anything else (an overlay, a blend mode, a filter) keeps the pixels.
  if (text.color && !text.clipText) {
    const a = Math.max(0, Math.min(1, text.color[3] * text.op));
    const decl = [0, 1, 2].map((k) => text.color![k]! * a + bgMed[k]! * (1 - a)) as RGB;
    const dg = [0, 1, 2].map((k) => decl[k]! - bgMed[k]!), mg = [0, 1, 2].map((k) => fg[k]! - bgMed[k]!);
    const L2 = dg[0]! ** 2 + dg[1]! ** 2 + dg[2]! ** 2;
    if (L2 > 100) {
      const t = (mg[0]! * dg[0]! + mg[1]! * dg[1]! + mg[2]! * dg[2]!) / L2;
      const resid = Math.hypot(mg[0]! - t * dg[0]!, mg[1]! - t * dg[1]!, mg[2]! - t * dg[2]!);
      if (t > 0.15 && t < 1.15 && resid < 30) fg = decl;
    }
  }
  const alpha = 1;
  const blend = (c: RGB, b: RGB): RGB => [c[0] * alpha + b[0] * (1 - alpha), c[1] * alpha + b[1] * (1 - alpha), c[2] * alpha + b[2] * (1 - alpha)];
  const ratios = bgs.map((b) => contrastRatio(blend(fg!, b), b)).sort((p, q) => p - q);
  let ratio = ratios[Math.floor(ratios.length * 0.1)]!;
  let med = ratios[ratios.length >> 1]!;
  // an outline in another colour carries the contrast itself
  if (text.stroke && text.stroke[3] > 0.5) {
    const s = contrastRatio(fg, [text.stroke[0], text.stroke[1], text.stroke[2]]);
    ratio = Math.max(ratio, s);
    med = Math.max(med, s);
  }
  const large = text.px >= W * 0.05 || (text.weight >= 700 && text.px >= W * 0.04);
  return { ratio: r2(ratio), median: r2(med), fg: fg.map(Math.round) as RGB, bg: bgMed, need: large ? LINT_LIMITS.contrastLarge : LINT_LIMITS.contrastNormal };
}

// ---------------------------------------------------------------------------------------------------------------
// analysis (pure: samples in, issues out)
// ---------------------------------------------------------------------------------------------------------------
interface Hit {
  sev: Severity;
  value: number;
  measured: string;
  element: string;
  text?: string;
  r?: Rect;
  hint: (from: number, to: number) => string;
}

/** Problems that last: per key, the runs of consecutive samples where it holds, at least `persist` long. */
function runs(samples: Sample[], dt: number, find: (s: Sample) => Map<string, Hit>, check: LintCheck, ctx: LintContext, persist = LINT_LIMITS.persist): LintIssue[] {
  const open = new Map<string, { from: number; to: number; worst: Hit; n: number }>();
  const out: LintIssue[] = [];
  const close = (k: string) => {
    const r = open.get(k)!;
    open.delete(k);
    if (r.to - r.from + dt < persist - 1e-6) return;
    const w = r.worst;
    const p = w.text ? paramFor(w.text, ctx.params) : null;
    const beat = beatAt(r.from, ctx);
    out.push({ check, severity: w.sev, t: r2(r.from), until: r2(Math.min(ctx.duration, r.to + dt)), element: w.element, measured: w.measured, value: w.value, ...(p ? { param: p.key } : {}), ...(beat ? { beat: beat.name } : {}), hint: w.hint(r.from, r.to + dt) });
  };
  for (const s of samples) {
    const hits = find(s);
    for (const k of [...open.keys()]) if (!hits.has(k)) close(k);
    for (const [k, h] of hits) {
      const r = open.get(k);
      if (!r) open.set(k, { from: s.t, to: s.t, worst: h, n: 1 });
      else {
        r.to = s.t;
        r.n++;
        const rank = (x: Hit) => (x.sev === 'error' ? 2 : x.sev === 'warn' ? 1 : 0);
        if (rank(h) > rank(r.worst) || (rank(h) === rank(r.worst) && h.value > r.worst.value)) r.worst = h;
      }
    }
  }
  for (const k of [...open.keys()]) close(k);
  return out;
}

const shorten = (p: { key: string; len: number } | null, fits: number, what: string) =>
  p ? `shorten ${p.key} (${p.len} characters) to about ${Math.max(1, Math.floor(p.len * fits))}${what}` : `use a shorter text${what}`;

export function analyze(samples: Sample[], contrast: ContrastSample[], ctx: LintContext): LintIssue[] {
  const { W, H } = ctx;
  const dt = samples.length > 1 ? samples[1]!.t - samples[0]!.t : 0.25;
  const issues: LintIssue[] = [];
  const readable = (x: TextSample) => x.op >= 0.5 && x.shown && !x.blurred && !x.caption;

  // text out of the frame
  issues.push(
    ...runs(samples, dt, (s) => {
      const m = new Map<string, Hit>();
      for (const x of s.texts) {
        if (x.op < 0.3) continue;
        // what its own boxes let through: a chat scrolled up inside a phone is cut by the phone, not by the frame
        if (x.vis === null) continue;
        const [a, b, c, d] = x.vis ?? x.r;
        if (c <= 0 || a >= W || d <= 0 || b >= H) continue; // entirely off: on its way in or out
        const tol = Math.max(2, x.px * 0.1);
        const over = Math.max(0, -a, c - W, -b, d - H);
        if (over <= tol) continue;
        const horiz = Math.max(0, -a, c - W) >= Math.max(0, -b, d - H);
        const fits = horiz ? (W * 0.92) / Math.max(1, c - a) : 1;
        const p = paramFor(x.text, ctx.params);
        const edge = horiz ? (a < 0 ? 'left' : 'right') : b < 0 ? 'top' : 'bottom';
        m.set(`f${x.id}`, {
          sev: x.zoomed ? 'info' : 'error', value: Math.round(over), measured: `${Math.round(over)} px outside the ${edge} edge${x.zoomed ? ' (inside a zoomed-in layer)' : ''}`, element: describe(x), text: x.text,
          hint: () =>
            x.zoomed
              ? 'cropped by a camera move over a layer bigger than the frame: fine if nothing the viewer must read is cut'
              : horiz && fits < 1
                ? shorten(p, fits, ' so the line fits the frame')
                : horiz
                  ? `the text is short enough but placed past the ${edge} edge at this moment: ${p ? `a shorter ${p.key} moves it in only if it is centred; ` : ''}check the stills, it is a layout limit of the template here`
                  : `${p ? `shorten ${p.key}` : 'use a shorter text'} (fewer lines): it runs ${Math.round(over)} px past the ${edge}`,
        });
      }
      return m;
    }, 'text_outside_frame', ctx),
  );

  // text out of its own box: cut by the box that clips it, or spilling over its box
  issues.push(
    ...runs(samples, dt, (s) => {
      const m = new Map<string, Hit>();
      for (const x of s.texts) {
        if (x.op < 0.3) continue;
        const p = paramFor(x.text, ctx.params);
        const tol = Math.max(2, x.px * 0.08);
        if (x.ellipsis) {
          m.set(`o${x.id}`, { sev: 'warn', value: 1, measured: 'cut with an ellipsis', element: describe(x), text: x.text, hint: () => (p ? `shorten ${p.key} (${p.len} characters): its box shows it cut with "…"` : 'use a shorter text: its box cuts it with "…"') });
          continue;
        }
        if (x.clip) {
          const [cx0, cy0, cx1, cy1] = x.clip;
          const [a, b, c, d] = x.r;
          if (c <= cx0 || a >= cx1 || d <= cy0 || b >= cy1) continue; // scrolled away / not shown
          const side = Math.max(0, cx0 - a, c - cx1);
          const vert = Math.max(0, cy0 - b, d - cy1);
          if (side > tol) {
            const fits = (cx1 - cx0) / Math.max(1, c - a);
            m.set(`o${x.id}`, { sev: 'error', value: Math.round(side), measured: `${Math.round(side)} px of the line cut by its box (${Math.round(cx1 - cx0)} px wide, the text ${Math.round(c - a)} px)`, element: describe(x), text: x.text, hint: () => shorten(p, fits * 0.95, ' so it fits its box') });
          } else if (vert > Math.max(tol, x.px * 0.25) && vert < (d - b) * 0.9) {
            // (a line box is taller than its glyphs: a tight line height reads as a few px "cut" that cuts nothing)
            m.set(`o${x.id}`, { sev: 'warn', value: Math.round(vert), measured: `${Math.round(vert)} px of its lines cut by its box`, element: describe(x), text: x.text, hint: () => `${p ? `shorten ${p.key}` : 'a shorter text'} (fewer lines), or check that the cut is the intended scroll` });
          }
          continue;
        }
        const [bx0, , bx1] = x.box;
        const spill = Math.max(0, bx0 - x.r[0], x.r[2] - bx1);
        if (spill > Math.max(4, x.px * 0.15) && x.inStage) {
          m.set(`o${x.id}`, { sev: 'warn', value: Math.round(spill), measured: `${Math.round(spill)} px past its box`, element: describe(x), text: x.text, hint: () => shorten(p, (bx1 - bx0) / Math.max(1, x.r[2] - x.r[0]), ' so it stays in its box') });
        }
      }
      return m;
    }, 'text_overflow', ctx),
  );

  // elements cut by the frame edge
  issues.push(
    ...runs(samples, dt, (s) => {
      const m = new Map<string, Hit>();
      for (const c of s.cut) {
        if (c.outside < 0.03) continue;
        const p = c.text ? paramFor(c.text, ctx.params) : null;
        m.set(`e${c.id}`, {
          sev: c.outside > 0.25 ? 'warn' : 'info', value: r2(c.outside), measured: `${Math.round(c.outside * 100)} % of it past the ${c.edges} edge`,
          element: `${c.kind}${c.text ? ` with "${clip(c.text, 36)}"` : ''} (${where(c.r)})`, text: c.text || undefined, r: c.r,
          hint: () => (p ? `${p.key.includes('[') ? `fewer items in ${p.key.replace(/\[\d+\]$/, '')} or shorter texts` : `shorten ${p.key}`} keeps it inside; ignore it if the bleed is intended` : 'a layout limit of the template at this length: fewer items or shorter texts keep it inside; ignore it if the bleed is intended'),
        });
      }
      return m;
    }, 'edge_cut', ctx),
  );

  // text under the apps' interface (9:16 only)
  const zd = ctx.zones;
  const ar = W / H;
  if (zd && ar >= zd.aspect.min && ar <= zd.aspect.max) {
    const kx = W / zd.reference[0], ky = H / zd.reference[1];
    const plats = Object.entries(zd.platforms).filter(([k]) => !ctx.platforms?.length || ctx.platforms.includes(k));
    issues.push(
      ...runs(samples, dt, (s) => {
        const m = new Map<string, Hit>();
        for (const x of s.texts) {
          if (!readable(x) || !x.inStage) continue;
          const [a, b, c, d] = x.r;
          const area = Math.max(1, (c - a) * (d - b));
          const under: { label: string; zone: string; f: number }[] = [];
          for (const [, pl] of plats) {
            let best = { f: 0, zone: '' };
            for (const z of pl.zones) {
              const ix = Math.max(0, Math.min(c, z.x1 * kx) - Math.max(a, z.x0 * kx));
              const iy = Math.max(0, Math.min(d, z.y1 * ky) - Math.max(b, z.y0 * ky));
              const f = (ix * iy) / area;
              if (f > best.f) best = { f, zone: z.name };
            }
            if (best.f >= LINT_LIMITS.zoneInfo) under.push({ label: pl.label, zone: best.zone, f: best.f });
          }
          if (!under.length) continue;
          const worst = Math.max(...under.map((u) => u.f));
          const p = paramFor(x.text, ctx.params);
          m.set(`z${x.id}`, {
            // the target app is unknown unless the caller names it: small labels are a note, a headline under the UI a warning
            sev: worst >= LINT_LIMITS.zoneWarn && x.px >= W * (ctx.platforms?.length ? 0.03 : 0.035) ? 'warn' : 'info', value: r2(worst),
            measured: under.map((u) => `${Math.round(u.f * 100)} % under ${u.label} ${u.zone}`).join('; '), element: describe(x), text: x.text,
            hint: () => `if the take is posted there, the app draws over it: ${p ? `shorten ${p.key} or ` : ''}keep key text in the middle of the frame (y ${Math.round(0.15 * H)}-${Math.round(0.65 * H)}, x ${Math.round(0.06 * W)}-${Math.round(0.82 * W)})`,
          });
        }
        return m;
      }, 'safe_zone', ctx),
    );
  }

  // text under the project's captions while a caption chunk shows
  if (ctx.band && ctx.chunks?.length) {
    const band = ctx.band;
    issues.push(
      ...runs(samples, dt, (s) => {
        const m = new Map<string, Hit>();
        const ch = ctx.chunks!.find((c) => s.t >= c.s && s.t < c.e);
        if (!ch) return m;
        for (const x of s.texts) {
          if (x.op < 0.3 || x.caption || !x.shown) continue;
          const [a, b, c, d] = x.r;
          const iy = Math.min(d, band.bottom) - Math.max(b, band.top);
          if (iy <= Math.min(6, (d - b) * 0.2) || c < W * 0.07 || a > W * 0.93) continue;
          const p = paramFor(x.text, ctx.params);
          const beat = beatAt(s.t, ctx);
          m.set(`c${x.id}`, {
            sev: [...x.text.replace(/\s/g, '')].length < 3 ? 'warn' : 'error', value: Math.round(iy), measured: `${Math.round(iy)} px inside the caption band (y ${band.top}-${band.bottom}) while "${clip(ch.text, 30)}" shows`, element: describe(x), text: x.text,
            hint: (from, to) => {
              const free = freeGap(ctx.chunks!, from, ctx.duration);
              const ways = [
                ...(p ? [`shorten ${p.key} so it stays above y ${band.top}`] : []),
                ...(beat && ctx.beats && free !== null ? [`move beat "${beat.name}" (beats[${beat.i}]) to ${free} s (no caption then)`] : []),
                'remove the project\'s caption clip over this stretch and build with captions "baked"',
              ];
              return `the project's captions draw over it from ${r2(from)} to ${r2(to)} s: ${ways.join(', or ')}`;
            },
          });
        }
        return m;
      }, 'caption_clash', ctx, 0.3),
    );
  }

  // too many text blocks at once (readable ones: two or more words, at least 2 % of the frame width high)
  issues.push(
    ...runs(samples, dt, (s) => {
      const m = new Map<string, Hit>();
      const blocks = s.texts.filter((x) => readable(x) && x.px >= W * 0.02 && (x.text.split(' ').length >= 2 || x.chars >= 8));
      const words = blocks.reduce((n, x) => n + x.text.split(' ').length, 0);
      const many = blocks.length > LINT_LIMITS.maxBlocks, wordy = words > LINT_LIMITS.maxWords;
      if (!many && !wordy) return m;
      const lists = new Set(blocks.map((x) => paramFor(x.text, ctx.params)?.key).filter((k): k is string => !!k && k.includes('[')).map((k) => k.replace(/\[\d+\]$/, '')));
      m.set('d', {
        sev: many && wordy ? 'warn' : 'info', value: blocks.length, measured: `${blocks.length} text blocks, ${words} words on screen at once`,
        element: `the frame (${blocks.slice(0, 3).map((x) => `"${clip(x.text, 20)}"`).join(', ')}${blocks.length > 3 ? '...' : ''})`,
        hint: () => `more than a viewer reads in a take: ${lists.size ? `fewer items in ${[...lists].join(', ')}, ` : ''}shorter texts, or let earlier texts leave as new ones arrive; one element must stay the focus`,
      });
      return m;
    }, 'text_density', ctx, 0.75),
  );

  // nothing moving
  issues.push(...staticStretches(samples, dt, ctx));

  // contrast at the stills: the worst moment of each text, then texts with the same colours on the same ground merged
  const seen = new Map<number, ContrastSample>();
  for (const c of contrast) {
    if (c.ratio >= c.need) continue;
    const prev = seen.get(c.text.id);
    if (!prev || c.ratio < prev.ratio) seen.set(c.text.id, c);
  }
  const groups = new Map<string, ContrastSample[]>();
  for (const c of seen.values()) {
    const k = `${hex(c.fg)}|${c.bg.map((v) => v >> 4).join(',')}|${c.need}|${c.t}`;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  for (const list of groups.values()) {
    const c = list.reduce((a, b) => (b.ratio < a.ratio ? b : a));
    const p = paramFor(c.text.text, ctx.params);
    const pk = paletteKeyOf(c.fg, ctx);
    const bgk = paletteKeyOf(c.bg, ctx);
    const beat = beatAt(c.t, ctx);
    // the palette key that fixes it: the text's own colour first, else the ground it sits on
    const fixFg = pk ? fixColour(c.fg, c.bg, c.need) : null;
    const fixBg = !fixFg && bgk ? fixColour(c.bg, c.fg, c.need) : null;
    const hint = fixFg
      ? `set ${pk!.key} to about ${hex(fixFg)} (the text is ${hex(c.fg)}, the ground behind it about ${hex(c.bg)})`
      : fixBg
        ? `set ${bgk!.key} to about ${hex(fixBg)}: the text (${hex(c.fg)}) sits on ${bgk!.key}-coloured ground (${hex(c.bg)})`
        : `the text (${hex(c.fg)}) and the ground behind it (about ${hex(c.bg)}) are the template's own colours here: no palette change fixes it${c.ratio < 1.5 ? '; something may cover it at this moment (check the still)' : ''}`;
    // what a param cannot fix is a note, unless the text is all but invisible
    const fixable = !!(fixFg || fixBg);
    const sev: Severity = fixable ? (c.ratio < c.need * (2 / 3) ? 'error' : 'warn') : c.ratio < 1.5 ? 'warn' : 'info';
    issues.push({
      check: 'low_contrast', severity: sev, t: r2(c.t),
      element: describe(c.text) + (list.length > 1 ? ` and ${list.length - 1} more text${list.length > 2 ? 's' : ''} in the same colours` : ''),
      measured: `contrast ${c.ratio}:1 on its worst tenth (median ${c.median}:1), needs ${c.need}:1`, value: c.ratio,
      ...(p ? { param: p.key } : {}), ...(beat ? { beat: beat.name } : {}), hint,
    });
  }

  const rank = { error: 0, warn: 1, info: 2 } as const;
  return issues.sort((a, b) => rank[a.severity] - rank[b.severity] || a.t - b.t);
}

/** A local time in the scene when no caption chunk shows, near t (null when there is none). */
function freeGap(chunks: { s: number; e: number }[], t: number, dur: number): number | null {
  const busy = (x: number) => chunks.some((c) => x >= c.s - 0.05 && x < c.e + 0.05);
  for (let d = 0; d <= dur; d += 0.1) {
    for (const x of [t - d, t + d]) if (x >= 0.2 && x <= dur - 0.4 && !busy(x)) return r2(x);
  }
  return null;
}

/** Stretches where nothing in the content changes (position, size, opacity, colour, text, a line drawing itself). */
export function staticStretches(samples: Sample[], dt: number, ctx: LintContext): LintIssue[] {
  const out: LintIssue[] = [];
  if (samples.length < 3) return out;
  const key = (s: Sample) => s.sig.join(';');
  let from = 0;
  const flush = (a: number, b: number) => {
    const t0 = samples[a]!.t, t1 = samples[b]!.t;
    const len = t1 - t0;
    const atEnd = b === samples.length - 1;
    const limit = atEnd ? LINT_LIMITS.staticEnd : LINT_LIMITS.staticMid;
    if (len < limit - 1e-6) return;
    const nb = ctx.beats?.findIndex((x) => x > t0 + 0.05) ?? -1;
    const hint =
      nb >= 0 && ctx.beats
        ? `move beat "${ctx.beatNames?.[nb] ?? nb + 1}" (beats[${nb}], now ${ctx.beats[nb]} s) earlier, to about ${r2(t0 + 1.2)} s, or add a slow push-in; or make the stretch shorter`
        : atEnd
          ? `a calm end is fine for a cut, but ${r2(len)} s is long: end the scene sooner (end ${r2(len - 1.5)} s earlier) or spread the beats later`
          : 'spread the beats so something happens every 0.5-1.5 s, or make the stretch shorter';
    out.push({ check: 'static', severity: atEnd ? 'info' : 'warn', t: r2(t0), until: r2(t1), element: 'the whole scene', measured: `nothing moves for ${r2(len)} s`, value: r2(len), ...(beatAt(t0, ctx) ? { beat: beatAt(t0, ctx)!.name } : {}), hint });
  };
  for (let i = 1; i < samples.length; i++) {
    if (key(samples[i]!) !== key(samples[from]!)) {
      flush(from, i - 1);
      from = i;
    }
  }
  flush(from, samples.length - 1);
  void dt;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// the browser side
// ---------------------------------------------------------------------------------------------------------------
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };

/** The composition root's attributes (size, duration, fps) from the HTML. */
export function sceneAttrs(html: string): { W: number; H: number; duration: number; fps: number } | null {
  const tag = /<[a-z][^>]*\bdata-composition-id\b[^>]*>/i.exec(html)?.[0];
  if (!tag) return null;
  const a = (k: string) => {
    const m = new RegExp(`\\bdata-${k}\\s*=\\s*["']?([\\d.]+)`, 'i').exec(tag);
    return m ? Number(m[1]) : null;
  };
  const W = a('width'), H = a('height'), duration = a('duration');
  if (!W || !H || !duration) return null;
  return { W, H, duration, fps: a('fps') ?? 30 };
}

/** The moments to photograph: just after each beat has settled (or spread over the scene), at most 8. */
export function stillTimes(duration: number, beats?: number[]): number[] {
  const end = Math.max(0.1, duration - 0.35);
  const raw = beats?.length
    ? beats.map((b, i) => Math.min(b + 0.7, (beats[i + 1] ?? duration) - 0.1, end))
    : [0.15, 0.35, 0.55, 0.75, 0.95].map((f) => f * duration);
  const out: number[] = [];
  for (const t of raw.map((x) => r3(Math.max(0.2, Math.min(end, x)))).sort((a, b) => a - b)) if (!out.length || t - out[out.length - 1]! > 0.3) out.push(t);
  return out.slice(0, 8);
}

let running = 0;
const queue: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  const max = Math.max(1, Number(process.env.REEL_LINT_CONCURRENCY) || 1);
  if (running >= max) await new Promise<void>((r) => queue.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    queue.shift()?.();
  }
}

export class LintUnavailable extends Error {}

/**
 * Lint one scene file. `dir` is the folder it may load from (its own), `fontsDir` serves `fonts/<file>`.
 * Throws LintUnavailable when there is no browser on this machine.
 */
export async function lintSceneFile(opts: { file: string; fontsDir: string; ctx: Omit<LintContext, 'W' | 'H' | 'duration'>; mode: LintMode; limitMs?: number; chrome?: string | null }): Promise<LintReport> {
  const T0 = Date.now();
  const html = await fs.readFile(opts.file);
  const attrs = sceneAttrs(html.toString('utf8'));
  if (!attrs) throw new Error('not a scene: no [data-composition-id] root with data-width / data-height / data-duration');
  const exe = opts.chrome === undefined ? findChrome() : opts.chrome;
  if (!exe) throw new LintUnavailable('no Chrome / Chromium on this server (REEL_CHROME)');
  const ctx: LintContext = { ...opts.ctx, W: attrs.W, H: attrs.H, duration: attrs.duration };
  const dir = path.dirname(opts.file);
  const serve = async (url: string) => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return null;
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return null;
    }
    if (u.origin !== FAKE_ORIGIN) return null;
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    if (rel === 'scene.html') return { status: 200, type: MIME['.html']!, body: html };
    if (!rel || rel.includes('\0') || rel.includes('\\') || rel.split('/').some((p) => !p || p === '.' || p === '..')) return null;
    let f = path.resolve(dir, rel);
    if (!f.startsWith(path.resolve(dir) + path.sep)) return null;
    if (!existsSync(f) && rel.startsWith('fonts/') && !rel.slice(6).includes('/')) f = path.join(opts.fontsDir, rel.slice(6));
    const body = await fs.readFile(f).catch(() => null);
    return body ? { status: 200, type: MIME[path.extname(f).toLowerCase()] ?? 'application/octet-stream', body } : { status: 404, type: 'text/plain', body: Buffer.alloc(0) };
  };
  return slot(async () => {
    const tWait = Date.now();
    const c = await ChromePipe.launch(exe, { limitMs: opts.limitMs ?? 30000 });
    try {
      const page = await c.page(attrs.W, attrs.H, serve);
      await page.send('Page.navigate', { url: `${FAKE_ORIGIN}/scene.html` });
      const ready = await page.waitFor("(() => { const r = document.querySelector('[data-composition-id]'); return !!(r && window.__timelines && window.__timelines[r.dataset.compositionId] && document.fonts.status === 'loaded'); })()", 15000);
      if (!ready) throw new Error(`the scene never registered its timeline within 15 s${page.errors.length ? `: ${page.errors.slice(0, 2).join(' | ')}` : ''}`);
      await page.eval(PROBE_JS);
      const tBrowser = Date.now();
      const dt = Math.max(0.25, attrs.duration / 160);
      const times: number[] = [];
      for (let t = 0.05; t < attrs.duration - 0.02; t += dt) times.push(r3(t));
      const samples = await page.eval<Sample[]>(`window.__lint.samples(${JSON.stringify(times)})`);
      const tGeo = Date.now();
      const contrast: ContrastSample[] = [];
      const stills = opts.mode === 'full' ? stillTimes(attrs.duration, ctx.beats) : [];
      if (stills.length) {
        const scale = Math.min(1, 540 / attrs.W);
        // keys, initials and type too small to read anyway are not judged on colour
        const judged = (x: TextSample) => x.op >= 0.85 && x.shown && !x.blurred && x.px >= Math.max(6, attrs.W * 0.018) && [...x.text.replace(/\s/g, '')].length >= 3;
        await page.png(0, 0, 8, 8); // the first capture after loading can come out incomplete
        for (const t of stills) {
          const [s] = await page.eval<Sample[]>(`window.__lint.samples([${t}])`);
          const texts = s!.texts.filter(judged);
          if (!texts.length) continue;
          // only the region with text is painted and photographed (twice: as is, and with the text made transparent)
          const x0 = Math.max(0, Math.floor(Math.min(...texts.map((x) => x.r[0])) - 4)), y0 = Math.max(0, Math.floor(Math.min(...texts.map((x) => x.r[1])) - 4));
          const x1 = Math.min(attrs.W, Math.ceil(Math.max(...texts.map((x) => x.r[2])) + 4)), y1 = Math.min(attrs.H, Math.ceil(Math.max(...texts.map((x) => x.r[3])) + 4));
          if (x1 - x0 < 2 || y1 - y0 < 2) continue;
          const shotPng = await page.png(x0, y0, x1 - x0, y1 - y0, scale);
          await page.eval('window.__lint.hideText(true)');
          const barePng = await page.png(x0, y0, x1 - x0, y1 - y0, scale);
          await page.eval('window.__lint.hideText(false)');
          // REEL_LINT_SHOTS=<dir>: keep the stills (development: see what the check saw)
          if (process.env.REEL_LINT_SHOTS) {
            const stem = path.join(process.env.REEL_LINT_SHOTS, `${path.basename(opts.file, '.html')}_${t}`);
            await fs.mkdir(process.env.REEL_LINT_SHOTS, { recursive: true });
            await fs.writeFile(`${stem}.png`, shotPng);
            await fs.writeFile(`${stem}_bare.png`, barePng);
          }
          const shot = decodePng(shotPng);
          const bare = decodePng(barePng);
          for (const x of texts) {
            const m = measureContrast(x, shot, bare, scale, attrs.W, [x0, y0]);
            if (m) contrast.push({ t, text: x, ...m });
          }
        }
      }
      const tPix = Date.now();
      const all = analyze(samples, contrast, ctx);
      const counts = { error: 0, warn: 0, info: 0 };
      for (const i of all) counts[i.severity]++;
      const issues = all.slice(0, LINT_LIMITS.maxIssues);
      return {
        mode: opts.mode,
        ok: counts.error === 0,
        duration: attrs.duration,
        size: { width: attrs.W, height: attrs.H },
        checked: { geometry_samples: samples.length, stills, checks: LINT_CHECKS.filter((k) => (k === 'low_contrast' ? stills.length > 0 : k === 'caption_clash' ? !!(ctx.band && ctx.chunks?.length) : k === 'safe_zone' ? !!ctx.zones && attrs.W / attrs.H <= ctx.zones.aspect.max && attrs.W / attrs.H >= ctx.zones.aspect.min : true)) },
        counts,
        issues,
        ...(all.length > issues.length ? { more: all.length - issues.length } : {}),
        ms: { total: Date.now() - T0, browser: tBrowser - tWait, geometry: tGeo - tBrowser, pixels: tPix - tGeo },
        ...(page.errors.length ? { page_errors: page.errors.slice(0, 3) } : {}),
      };
    } finally {
      await c.close();
    }
  });
}

/** The platform zones (scenes/safe-zones.json), read once. */
let zonesCache: { file: string; data: ZonesData | null } | null = null;
export async function loadZones(repoRoot: string): Promise<ZonesData | null> {
  const file = path.join(repoRoot, 'scenes', 'safe-zones.json');
  if (zonesCache?.file === file) return zonesCache.data;
  const data = (await fs.readFile(file, 'utf8').then((t) => JSON.parse(t) as ZonesData).catch(() => null)) ?? null;
  zonesCache = { file, data };
  return data;
}
