// Media clips (CONTRACT "Media clips", engine: studio/media_clip.py): another video, photo or sound of the project on
// a video row. This is the geometry both the live preview and the stage editor use - the same maths as the engine,
// value for value (box, crop, cover / contain, corners, border, shadow, the split that makes room, the person matte),
// plus the timing (file time of an edit time, synced clips following the cut) and the edits the editor makes.
import type { Clip, CutTimeline, ParamValue } from '../api/types';

export const MEDIA_FX = 'media';
/** the row new media clips go on (CONTRACT "Rows": the lowest video row) */
export const MEDIA_ROW = 'video-2';
export const LAYOUTS = ['custom', 'full', 'pip-br', 'pip-bl', 'pip-tr', 'pip-tl', 'top', 'bottom', 'left', 'right'] as const;
export type Layout = (typeof LAYOUTS)[number];
export const SPLITS: readonly Layout[] = ['top', 'bottom', 'left', 'right'];
/** the frame choice tolerance (s): the frame shown at t is the last one whose timestamp is <= t + EPS_T */
export const EPS_T = 5e-4;

export const isMediaClip = (c: { fx: string } | null | undefined): boolean => !!c && c.fx === MEDIA_FX;
/** a video row id (video-2, video-3 ...) */
export const isVideoRow = (t: unknown): boolean => typeof t === 'string' && /^video-[1-9]\d*$/.test(t) && t !== 'video-1';

const IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;
const AUDIO = /\.(mp3|wav|m4a|aac|flac|ogg|opus|wma)$/i;
export function mediaKind(path: string): 'image' | 'audio' | 'video' {
  return IMAGE.test(path) ? 'image' : AUDIO.test(path) ? 'audio' : 'video';
}

function num(v: unknown, d: number): number {
  if (v === null || v === undefined || v === '') return d;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : d;
}
const on = (v: unknown, d = false) => (v === null || v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).trim().toLowerCase()));
/** round half up, as the engine's rnd() */
export const rnd = (x: number) => Math.floor(x + 0.5);

export type Rect = [number, number, number, number];

export function cropOf(o: Record<string, unknown>): [number, number, number, number] {
  let [l, t, r, b] = ['crop_l', 'crop_t', 'crop_r', 'crop_b'].map((k) => Math.max(0, Math.min(0.95, num(o[k], 0))));
  if (l + r > 0.95) {
    const s = 0.95 / (l + r);
    l *= s;
    r *= s;
  }
  if (t + b > 0.95) {
    const s = 0.95 / (t + b);
    t *= s;
    b *= s;
  }
  return [l, t, r, b];
}

/** (cx, cy, w, h) fractions of a layout for a picture of aw x ah px (after crop) on a W x H frame */
export function layoutBox(layout: string, W: number, H: number, aw: number, ah: number): [number, number, number, number] {
  const a = Math.max(1e-3, aw / Math.max(1e-3, ah));
  const portrait = W < H;
  if (layout === 'top' || layout === 'bottom') return [0.5, layout === 'top' ? 0.25 : 0.75, 1, 0.5];
  if (layout === 'left' || layout === 'right') return [layout === 'left' ? 0.25 : 0.75, 0.5, 0.5, 1];
  if (layout.startsWith('pip-')) {
    let pw = (portrait ? 0.36 : 0.26) * W;
    let ph = pw / a;
    if (ph > 0.42 * H) {
      ph = 0.42 * H;
      pw = ph * a;
    }
    const m = 0.045 * Math.min(W, H);
    const [top, bottom] = portrait ? [0.08 * H, 0.8 * H] : [m, H - m];
    const x0 = layout.endsWith('l') ? m : W - m - pw;
    const y0 = layout[4] === 't' ? top : bottom - ph;
    return [(x0 + pw / 2) / W, (y0 + ph / 2) / H, pw / W, ph / H];
  }
  return [0.5, 0.5, 1, 1];
}

export function layoutOf(o: Record<string, unknown>): Layout {
  const l = String(o.layout ?? 'custom');
  return (LAYOUTS as readonly string[]).includes(l) ? (l as Layout) : 'custom';
}

/** (cx, cy, w, h) of the clip: its layout's box, or x / y / w / h */
export function boxOf(o: Record<string, unknown>, W: number, H: number, aw: number, ah: number): [number, number, number, number] {
  const lay = layoutOf(o);
  if (lay !== 'custom') return layoutBox(lay, W, H, aw, ah);
  return [num(o.x, 0.5), num(o.y, 0.5), Math.max(0.01, num(o.w, 1)), Math.max(0.01, num(o.h, 1))];
}

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Geometry {
  box: Rect;
  /** where the picture is drawn (the box for cover) */
  rect: Rect;
  /** source px the rect shows */
  win: Rect;
  /** the shape with corners / border / shadow: the box when a background shows, else the rect */
  R: Rect;
  r: number;
  bw: number;
  bgA: number;
  /** degrees, counter-clockwise, -180..180 (0 = not turned): the shape turns about c */
  angle: number;
  /** the box centre (engine px) */
  c: [number, number];
}

/** the clip's turn in degrees (counter-clockwise), wrapped to -180..180; 0 when too small to see (media_clip.angle_of) */
export function angleOf(o: Record<string, unknown>): number {
  const a = num(o.angle, 0);
  if (!Number.isFinite(a)) return 0;
  const w = ((((a + 180) % 360) + 360) % 360) - 180;
  return Math.abs(w) < 1e-3 ? 0 : w;
}

/** unit square -> the clip's shape R on the frame, turned with it (what the stage grabs; Frame.record) */
export function shapeMatrix(g: Geometry): [number, number, number, number, number, number] {
  const [x0, y0, x1, y1] = g.R;
  const w = x1 - x0;
  const h = y1 - y0;
  if (!g.angle) return [w, 0, x0, 0, h, y0];
  const r = (g.angle * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const [cx, cy] = g.c;
  // p = c + Rot(p0 - c), Rot = [c s; -s c] (counter-clockwise on screen), p0 = (x0 + w u, y0 + h v)
  const ox = x0 - cx;
  const oy = y0 - cy;
  return [w * c, h * s, cx + ox * c + oy * s, -w * s, h * c, cy - ox * s + oy * c];
}

/** studio/media_clip.geometry, for a picture of iw x ih px; bgAlpha 0-255 of the bg colour */
export function geometry(o: Record<string, unknown>, W: number, H: number, iw: number, ih: number, bgAlpha = 0): Geometry {
  const [l, t, r, b] = cropOf(o);
  const sx0 = l * iw;
  const sy0 = t * ih;
  const sw = iw * (1 - l - r);
  const sh = ih * (1 - t - b);
  const [cx, cy, w, h] = boxOf(o, W, H, sw, sh);
  const bx0 = rnd((cx - w / 2) * W);
  const by0 = rnd((cy - h / 2) * H);
  const bx1 = Math.max(rnd((cx + w / 2) * W), bx0 + 1);
  const by1 = Math.max(rnd((cy + h / 2) * H), by0 + 1);
  const bw_ = bx1 - bx0;
  const bh_ = by1 - by0;
  let rect: Rect;
  let win: Rect;
  if (String(o.fit ?? 'cover') === 'contain') {
    const k = Math.min(bw_ / sw, bh_ / sh);
    const pw = Math.max(1, rnd(sw * k));
    const ph = Math.max(1, rnd(sh * k));
    const rx0 = bx0 + rnd((bw_ - pw) / 2);
    const ry0 = by0 + rnd((bh_ - ph) / 2);
    rect = [rx0, ry0, rx0 + pw, ry0 + ph];
    win = [sx0, sy0, sx0 + sw, sy0 + sh];
  } else {
    const k = Math.max(bw_ / sw, bh_ / sh);
    const vw = bw_ / k;
    const vh = bh_ / k;
    const u0 = sx0 + (sw - vw) / 2;
    const v0 = sy0 + (sh - vh) / 2;
    rect = [bx0, by0, bx1, by1];
    win = [u0, v0, u0 + vw, v0 + vh];
  }
  const box: Rect = [bx0, by0, bx1, by1];
  const R = bgAlpha > 0 ? box : rect;
  const rw = R[2] - R[0];
  const rh = R[3] - R[1];
  const rad = Math.max(0, Math.min(0.5, num(o.radius, 0))) * Math.min(rw, rh);
  const bwid = (Math.max(0, Math.min(80, num(o.border, 0))) * W) / 1080;
  return { box, rect, win, R, r: Math.min(rad, rw / 2, rh / 2), bw: bwid, bgA: bgAlpha, angle: angleOf(o), c: [(bx0 + bx1) / 2, (by0 + by1) / 2] };
}

/** (alpha, blur px, offset y px) of the drop shadow */
export function shadowParams(o: Record<string, unknown>, W: number): [number, number, number] {
  const s = Math.max(0, Math.min(1, num(o.shadow, 0)));
  return [s * 0.6, 0.03 * W, 0.012 * W];
}

/** the rect (px) the main picture is framed into in a split layout with push (the other half), else null (media_clip.push_area) */
export function pushArea(o: Record<string, unknown>, W: number, H: number): [number, number, number, number] | null {
  const lay = layoutOf(o);
  if (!SPLITS.includes(lay) || !on(o.push, true)) return null;
  const R: Record<string, [number, number, number, number]> = { top: [0, H / 2, W, H], bottom: [0, 0, W, H / 2], left: [W / 2, 0, W, H], right: [0, 0, W / 2, H] };
  return R[lay];
}

/** the clip's shape hides what is under it completely (only then does it change the person matte) */
export function shapeOpaque(g: Geometry, borderAlpha: number, picOpaque: boolean): boolean {
  if (g.r >= 0.5) return false;
  if (g.bw > 0 && borderAlpha < 255) return false;
  const same = g.R.every((v, i) => v === g.rect[i]);
  return g.bgA >= 255 || (same && picOpaque);
}

/** 'all' (covers the frame), [axis, lo, hi] the band that keeps the matte, or null (a PiP leaves it alone) */
export function matteClip(R: Rect, W: number, H: number, opaque: boolean): 'all' | ['x' | 'y', number, number] | null {
  if (!opaque) return null;
  const [x0, y0, x1, y1] = R;
  if (x0 <= 0 && y0 <= 0 && x1 >= W && y1 >= H) return 'all';
  if (x0 <= 0 && x1 >= W) {
    if (y0 <= 0) return ['y', y1, H];
    if (y1 >= H) return ['y', 0, y0];
  }
  if (y0 <= 0 && y1 >= H) {
    if (x0 <= 0) return ['x', x1, W];
    if (x1 >= W) return ['x', 0, x0];
  }
  return null;
}

// ---------- time ----------
/** source time shown at edit time t (the cut's timeline) */
export function sourceAt(tl: Pick<CutTimeline, 'segments'> | null | undefined, t: number): number {
  const segs = tl?.segments ?? [];
  if (!segs.length) return t;
  for (const s of segs) if (t < s.out_end) return s.src_start + Math.max(0, t - s.out_start);
  const s = segs[segs.length - 1];
  return s.src_start + (t - s.out_start);
}

export const isSynced = (o: Record<string, unknown>) => on(o.sync);

/** file time at clip-local time lt (edit time t): in + lt * speed, or source time + offset when synced */
export function fileTime(o: Record<string, unknown>, lt: number, t: number, srcAt: (t: number) => number): number {
  if (on(o.sync)) return srcAt(t) + num(o.offset, 0);
  return num(o.in, 0) + lt * Math.max(0.05, num(o.speed, 1));
}

// ---------- edits ----------
export type Patch = Record<string, ParamValue | undefined>;

/** the look a layout button gives (the box comes from the layout; a PiP looks like a card unless styled already) */
export function layoutPatch(c: Clip, layout: Layout): Patch {
  const p: Patch = { layout: layout === 'custom' ? undefined : layout, x: undefined, y: undefined, w: undefined, h: undefined };
  if (layout === 'custom') delete p.layout;
  if (layout.startsWith('pip-') && c.radius === undefined && c.shadow === undefined && c.border === undefined) {
    p.radius = 0.12;
    p.shadow = 0.5;
  }
  if (layout === 'full' || SPLITS.includes(layout)) {
    // full frame / halves: square corners, no shadow (they meet the frame's edges)
    if (c.radius !== undefined) p.radius = undefined;
    if (c.shadow !== undefined) p.shadow = undefined;
  }
  return p;
}

/** the custom box (fractions) a layout gives this clip now: what a drag on the stage starts from */
export function customBox(c: Clip, W: number, H: number, iw: number, ih: number): Patch {
  const o = c as unknown as Record<string, unknown>;
  const [l, t, r, b] = cropOf(o);
  const [cx, cy, w, h] = boxOf(o, W, H, iw * (1 - l - r), ih * (1 - t - b));
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  return { layout: undefined, x: r4(cx), y: r4(cy), w: r4(w), h: r4(h) };
}

/** a new media clip: the file from `start` for its length (stills 5 s), inside the video */
export function newMediaParams(path: string, opts: { layout?: Layout; sync?: { offset: number } | null; mute?: boolean } = {}): Record<string, ParamValue> {
  const layout = opts.layout ?? (mediaKind(path) === 'audio' ? 'custom' : 'pip-br');
  const p: Record<string, ParamValue> = { src: path };
  if (layout !== 'custom') p.layout = layout;
  if (layout.startsWith('pip-')) {
    p.radius = 0.12;
    p.shadow = 0.5;
  }
  if (opts.sync) {
    p.sync = '1';
    p.offset = Math.round(opts.sync.offset * 1000) / 1000;
    p.mute = '1';
  } else if (opts.mute) p.mute = '1';
  return p;
}

/**
 * A clip whose start moved by `delta` s (trimmed head, second half of a split): it keeps showing the same moment of the
 * file (`in` moves with it at the clip's speed; synced clips follow the edit already).
 */
export function rebaseMedia(c: Clip, delta: number): Clip {
  if (!isMediaClip(c) || !delta || on(c.sync)) return c;
  const o = c as unknown as Record<string, unknown>;
  const next = Math.max(0, num(o.in, 0) + delta * Math.max(0.05, num(o.speed, 1)));
  return { ...c, in: Math.round(next * 10000) / 10000 };
}

/** the file time where a (non-synced) clip stops showing its file: in + length on the timeline * speed */
export function mediaOut(c: Clip): number {
  const o = c as unknown as Record<string, unknown>;
  return Math.round((num(o.in, 0) + (c.end - c.start) * Math.max(0.05, num(o.speed, 1))) * 10000) / 10000;
}

/**
 * Set a media clip by its two ranges: `start` / `end` = where it is on the timeline (edit seconds), `in` / `out` =
 * the part of its file it shows (file seconds). The speed is kept: a new `out` (or `in`) changes the clip's END on the
 * timeline (end = start + (out - in) / speed); a new `start` moves the clip keeping its length, a new `end` changes its
 * length (and so its out). Returns the patch of start / end / in (out is never stored). `fileDuration` caps out.
 */
export function mediaRangePatch(c: Clip, want: { start?: number; end?: number; in?: number; out?: number }, fps = 30, fileDuration = Infinity): { start: number; end: number; in: number } {
  const o = c as unknown as Record<string, unknown>;
  const speed = Math.max(0.05, num(o.speed, 1));
  const min = 1 / fps;
  const f = (x: number) => Math.round(x * fps) / fps;
  const r = (x: number) => Math.round(x * 10000) / 10000;
  let start = c.start;
  let end = c.end;
  let inn = num(o.in, 0);
  let out = mediaOut(c);
  if (want.in !== undefined) inn = Math.max(0, Math.min(want.in, out - min * speed));
  if (want.out !== undefined) out = Math.max(inn + min * speed, Math.min(want.out, fileDuration));
  if (want.start !== undefined) {
    const len = end - start;
    start = Math.max(0, f(want.start));
    end = start + len;
  }
  if (want.in !== undefined || want.out !== undefined) end = start + Math.max(min, (out - inn) / speed);
  if (want.end !== undefined) end = Math.max(start + min, Math.min(want.end, start + Math.max(min, (fileDuration - inn) / speed)));
  return { start: r(start), end: r(f(end) > start ? f(end) : end), in: r(inn) };
}

/** the file time range a clip plays [from, to] (non-synced) - for the filmstrip and the waveform in the timeline */
export function clipFileRange(c: Clip, srcAt: (t: number) => number): [number, number] {
  const o = c as unknown as Record<string, unknown>;
  return [fileTime(o, 0, c.start, srcAt), fileTime(o, c.end - c.start, c.end, srcAt)];
}
