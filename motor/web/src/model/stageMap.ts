// Direct manipulation on the player: per effect, what a drag on the stage may do (move / scale / rotate), where the
// effect is anchored, and how a gesture is written back into its own params. Each effect stores its position its own
// way (text pos=auto|top|...|custom + x/y, sticker anchor=...|custom, captions y only, highlight-box a rect, ...);
// effects with no position of their own get the layer transform (stageXf.ts, LAYER_FX). Coordinates here are
// fractions of the frame (0..1, y down) unless named px.
//
// A gesture is an affine map T of the screen: p' = pivot + s * R(rot) * (p - pivot) + d (sx / sy instead of s for a
// free-aspect rect). Writing it moves the effect's anchor through T and multiplies its size by s, so the result
// matches what the live preview showed while dragging (the clip drawn through T).
import type { Clip, EffectSpec, ParamValue } from '../api/types';
import { effectName, paramsAt, rowKind } from '../preview/anim';
import type { Affine } from './stageXf';
import { LAYER_FX, applyAffine, centreScale, mulAffine } from './stageXf';
import { layoutOf } from './mediaClip';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** the shape's corners as drawn (top-left, top-right, bottom-right, bottom-left; turned media clips), fractions */
  quad?: [number, number][];
}

/** what the stage knows about the frame being shown */
export interface StageCtx {
  /** engine size (px) */
  W: number;
  H: number;
  /** face centre x, y and width, fractions of W / H / W (as the effects saw it on this frame) */
  face: [number, number, number];
  /** clip-local time of the frame (keyframed params are read here) */
  lt: number;
}

export interface Caps {
  move: boolean;
  /** horizontal / vertical moves (captions and progress bars keep their own horizontal layout) */
  moveX: boolean;
  moveY: boolean;
  scale: boolean;
  /** corner handles change width and height independently (Shift keeps the aspect) */
  freeAspect: boolean;
  rotate: boolean;
  /** why it cannot be moved (tooltip) */
  why?: string;
  /** the drag preview needs the effect re-laid out with the new params (instead of drawing it through T) */
  live?: boolean;
  /** edge handles crop it (media clips) */
  crop?: boolean;
}

export interface Gesture {
  /** move, fractions of W / H */
  dx: number;
  dy: number;
  /** uniform scale about the pivot (sx / sy override it for free-aspect rects) */
  s: number;
  sx?: number;
  sy?: number;
  /** degrees, clockwise on screen, about the pivot */
  rot: number;
  /** fractions */
  pivot: [number, number];
}

export const IDENTITY: Gesture = { dx: 0, dy: 0, s: 1, rot: 0, pivot: [0.5, 0.5] };

export type Patch = Record<string, ParamValue | undefined>;

const NONE: Caps = { move: false, moveX: false, moveY: false, scale: false, freeAspect: false, rotate: false };

function num(v: unknown, d: number): number {
  if (v === null || v === undefined || v === '') return d;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : d;
}
const set = (o: Record<string, unknown>, k: string) => o[k] !== null && o[k] !== undefined && o[k] !== '';
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** the gesture as a matrix in a W x H space (px when W, H are the engine size; fractions with 1, 1) */
export function gestureMatrix(g: Gesture, W = 1, H = 1): Affine {
  const px = g.pivot[0] * W;
  const py = g.pivot[1] * H;
  const sx = g.sx ?? g.s;
  const sy = g.sy ?? g.s;
  const r = (g.rot * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  // screen y points down: a clockwise turn on screen is [c -s; s c] in these coordinates
  const a = c * sx;
  const b = -s * sy;
  const d = s * sx;
  const e = c * sy;
  return [a, b, px + g.dx * W - a * px - b * py, d, e, py + g.dy * H - d * px - e * py];
}

export function mapPoint(g: Gesture, x: number, y: number): [number, number] {
  return applyAffine(gestureMatrix(g), x, y);
}

/** the box through the gesture (axis-aligned bounds) */
export function mapBox(g: Gesture, b: Box): Box {
  const M = gestureMatrix(g);
  const pts = [applyAffine(M, b.x0, b.y0), applyAffine(M, b.x1, b.y0), applyAffine(M, b.x1, b.y1), applyAffine(M, b.x0, b.y1)];
  return {
    x0: Math.min(...pts.map((p) => p[0])),
    y0: Math.min(...pts.map((p) => p[1])),
    x1: Math.max(...pts.map((p) => p[0])),
    y1: Math.max(...pts.map((p) => p[1])),
  };
}

// ---------- per effect ----------
interface Mapping {
  caps: Caps;
  /** where the effect is anchored now (fractions); box = what was drawn, for anchors that depend on its size */
  anchor?(o: Record<string, unknown>, ctx: StageCtx, box: Box | null): [number, number];
  /** params for the anchor moved to `a`, scaled by s, turned by rot (clockwise degrees); a key set to undefined is
   *  removed from the clip (back to its default), keys left out stay as they are */
  write(o: Record<string, unknown>, a: [number, number], g: Gesture, ctx: StageCtx, box: Box | null, spec?: EffectSpec): Patch;
  /** a box for effects the live preview does not draw (the engine still shows them) */
  estimate?(o: Record<string, unknown>, ctx: StageCtx): Box;
  /** how far a gesture may scale / turn from the current params (their catalog ranges) */
  limits?(o: Record<string, unknown>, spec?: EffectSpec): { s?: [number, number]; rot?: [number, number] };
}

/** the catalog range of a param (min / max of the effect spec), else the given fallback */
export function specRange(spec: EffectSpec | undefined, key: string, lo: number, hi: number): [number, number] {
  const p = spec?.params.find((x) => x.key === key);
  const a = typeof p?.min === 'number' && Number.isFinite(p.min) ? p.min : lo;
  const b = typeof p?.max === 'number' && Number.isFinite(p.max) ? p.max : hi;
  return b > a ? [a, b] : [lo, hi];
}

/** scale range of a size param v inside [lo, hi] */
const sRange = (v: number, [lo, hi]: [number, number]): [number, number] => [lo / Math.max(1e-6, v), hi / Math.max(1e-6, v)];

const caps = (c: Partial<Caps>): Caps => ({ move: true, moveX: true, moveY: true, scale: false, freeAspect: false, rotate: false, ...c });

/** motion.keep_inside in fractions of the frame */
const keepInside = (v: number, size: number, m: number) => (size / 2 + m > 1 - size / 2 - m ? 0.5 : clamp(v, size / 2 + m, 1 - size / 2 - m));

/** motion.text_anchor (centre of the text block; custom x / y keep a long block inside the frame); bw / bh = block size, fractions */
function textAnchor(o: Record<string, unknown>, ctx: StageCtx, bh: number, bw = 0): [number, number] {
  const pos = String(o.pos ?? 'auto');
  const m = 0.06;
  if (pos === 'custom' || (set(o, 'x') && set(o, 'y') && pos === 'auto')) return [keepInside(num(o.x, 0.5), bw, 0.02), keepInside(num(o.y, 0.5), bh, 0.02)];
  const [, fy, fw] = ctx.face;
  const ar = ctx.W / ctx.H;
  const headTop = fy - fw * 1.3 * ar;
  if (pos === 'top') return [0.5, m * 1.6 + bh / 2];
  if (pos === 'middle') return [0.5, 0.5];
  if (pos === 'bottom') return [0.5, 0.8];
  if (pos === 'above-head' || (pos === 'auto' && headTop - m > bh * 0.8)) return [0.5, Math.max(m + bh / 2, headTop - 0.02 - bh / 2)];
  return [0.5, Math.min(0.8, Math.max(fy + fw * 1.9 * ar, 0.66))];
}

/** motion.anchor_point (sticker centre) */
function anchorPoint(o: Record<string, unknown>, ctx: StageCtx): [number, number] {
  const a = String(o.anchor ?? 'face-right');
  if (a === 'custom' || (set(o, 'x') && set(o, 'y') && a === 'face-right')) return [num(o.x, 0.5), num(o.y, 0.5)];
  const [fx, fy, fw] = ctx.face;
  const ar = ctx.W / ctx.H;
  const m = 0.16;
  const P: Record<string, [number, number]> = {
    'face-right': [Math.min(1 - m, fx + fw * 1.55), fy - fw * 0.55 * ar],
    'face-left': [Math.max(m, fx - fw * 1.55), fy - fw * 0.55 * ar],
    'above-head': [fx, Math.max(m * ar, fy - fw * 2.0 * ar)],
    'top-left': [m, 0.12],
    'top-right': [1 - m, 0.12],
    'bottom-left': [m, 0.82],
    'bottom-right': [1 - m, 0.82],
    center: [0.5, 0.5],
  };
  return P[a] ?? [0.5, 0.5];
}

const bh = (box: Box | null) => (box ? box.y1 - box.y0 : 0.1);
const bw = (box: Box | null) => (box ? box.x1 - box.x0 : 0);
const centre = (b: Box): [number, number] => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];

/** a size param scaled, inside its catalog range */
function scaled(v: number, s: number, [lo, hi]: [number, number]): number {
  return r4(clamp(v * s, lo, hi));
}

/** layer transform: the gesture applied after the current one (stageXf.layerMatrix) */
function writeLayer(o: Record<string, unknown>, g: Gesture, ctx: StageCtx): Patch {
  const s0 = Math.max(0.05, num(o.layer_scale, 1));
  const L0 = centreScale(s0, num(o.layer_x, 0), num(o.layer_y, 0), 1, 1);
  const L1 = mulAffine(gestureMatrix({ ...g, rot: 0, sx: undefined, sy: undefined }), L0);
  const s1 = clamp(L1[0], 0.2, 4);
  const x1 = L1[2] - (1 - s1) / 2;
  const y1 = L1[5] - (1 - s1) / 2;
  void ctx;
  return { layer_x: r4(clamp(x1, -1, 1)), layer_y: r4(clamp(y1, -1, 1)), layer_scale: Math.abs(s1 - 1) < 1e-4 ? undefined : r4(s1) };
}

const LAYER: Mapping = {
  caps: caps({ scale: true }),
  write: (o, _a, g, ctx) => writeLayer(o, g, ctx),
};

/**
 * A turned media clip (or one being turned): the shape's own size from its drawn corners (box.quad), scaled uniformly
 * (a free-aspect drag of a turned shape has no screen axes to follow), centred on the anchor moved through the gesture,
 * the turn added (engine angles are counter-clockwise: a clockwise turn on screen lowers it).
 */
function writeTurned(o: Record<string, unknown>, a: [number, number], g: Gesture, ctx: StageCtx, quad: [number, number][]): Patch {
  const len = (p: [number, number], q: [number, number]) => Math.hypot((q[0] - p[0]) * ctx.W, (q[1] - p[1]) * ctx.H);
  const s = g.sx !== undefined || g.sy !== undefined ? Math.sqrt(Math.abs((g.sx ?? 1) * (g.sy ?? 1))) : g.s;
  const w = (len(quad[0], quad[1]) / ctx.W) * s;
  const h = (len(quad[0], quad[3]) / ctx.H) * s;
  const ang = wrapAngle(num(o.angle, 0) - g.rot);
  return {
    layout: undefined,
    x: r4(clamp(a[0], -1, 2)),
    y: r4(clamp(a[1], -1, 2)),
    w: r4(clamp(w, 0.02, 4)),
    h: r4(clamp(h, 0.02, 4)),
    angle: Math.abs(ang) < 1e-3 ? undefined : r4(ang),
  };
}

/** degrees to -180..180 */
const wrapAngle = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** media clips (model/mediaClip.ts): the drawn shape moved / scaled becomes a custom box (x, y = centre, w, h) */
function writeBox(g: Gesture, box: Box | null): Patch {
  const b = mapBox(g, box ?? { x0: 0, y0: 0, x1: 1, y1: 1 });
  const w = clamp(b.x1 - b.x0, 0.02, 4);
  const h = clamp(b.y1 - b.y0, 0.02, 4);
  return { layout: undefined, x: r4(clamp((b.x0 + b.x1) / 2, -1, 2)), y: r4(clamp((b.y0 + b.y1) / 2, -1, 2)), w: r4(w), h: r4(h) };
}

const MAP: Record<string, Mapping> = {
  media: {
    caps: caps({ scale: true, freeAspect: true, live: true, crop: true, rotate: true }),
    // turned (or being turned): its own size from the drawn corners; else the drawn box becomes the custom box
    write: (o, a, g, ctx, box) => (box?.quad?.length === 4 && (g.rot || num(o.angle, 0)) ? writeTurned(o, a, g, ctx, box.quad) : writeBox(g, box)),
  },
  text: {
    caps: caps({ scale: true }),
    limits: (o, spec) => ({ s: sRange(num(o.size, 0.095), specRange(spec, 'size', 0.03, 0.3)) }),
    anchor: (o, ctx, box) => textAnchor(o, ctx, bh(box), bw(box)),
    write: (o, a, g, _ctx, _box, spec) => ({ pos: 'custom', x: r4(a[0]), y: r4(a[1]), size: scaled(num(o.size, 0.095), g.s, specRange(spec, 'size', 0.03, 0.3)) }),
  },
  counter: {
    caps: caps({ scale: true }),
    anchor: (o, ctx, box) => textAnchor(o, ctx, bh(box), bw(box)),
    limits: (o, spec) => ({ s: sRange(num(o.size, String(o.style ?? 'big') === 'big' ? 0.24 : 0.13), specRange(spec, 'size', 0.04, 0.4)) }),
    write: (o, a, g, _ctx, _box, spec) => {
      const def = String(o.style ?? 'big') === 'big' ? 0.24 : 0.13;
      return { pos: 'custom', x: r4(a[0]), y: r4(a[1]), size: scaled(num(o.size, def), g.s, specRange(spec, 'size', 0.04, 0.4)) };
    },
    estimate: (o, ctx) => {
      const size = num(o.size, String(o.style ?? 'big') === 'big' ? 0.24 : 0.13);
      const w = Math.min(0.9, size * 2.6);
      const [x, y] = textAnchor(o, ctx, size * 1.2 * (ctx.W / ctx.H), w);
      const h = size * 1.25 * (ctx.W / ctx.H);
      return { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
    },
  },
  sticker: {
    caps: caps({ scale: true, rotate: true }),
    // engine angles turn counter-clockwise: a clockwise turn on screen lowers the angle
    limits: (o, spec) => ({ s: sRange(num(o.size, 0.2), specRange(spec, 'size', 0.05, 0.6)), rot: [num(o.angle, -6) - 45, num(o.angle, -6) + 45] }),
    anchor: (o, ctx) => anchorPoint(o, ctx),
    write: (o, a, g, _ctx, _box, spec) => ({
      anchor: 'custom',
      x: r4(a[0]),
      y: r4(a[1]),
      size: scaled(num(o.size, 0.2), g.s, specRange(spec, 'size', 0.05, 0.6)),
      ...(g.rot ? { angle: r4(clamp(num(o.angle, -6) - g.rot, -45, 45)) } : {}),
    }),
  },
  emoji: {
    caps: caps({ scale: true, rotate: true }),
    limits: (o, spec) => ({ s: sRange(num(o.size, 0.18), specRange(spec, 'size', 0.04, 0.8)), rot: [num(o.angle, 0) - 45, num(o.angle, 0) + 45] }),
    anchor: (o, ctx) => anchorPoint(o, ctx),
    write: (o, a, g, _ctx, _box, spec) => ({
      anchor: 'custom',
      x: r4(a[0]),
      y: r4(a[1]),
      size: scaled(num(o.size, 0.18), g.s, specRange(spec, 'size', 0.04, 0.8)),
      ...(g.rot ? { angle: r4(clamp(num(o.angle, 0) - g.rot, -45, 45)) } : {}),
    }),
  },
  callout: {
    caps: caps({ scale: true }),
    anchor: (o, ctx) => {
      if (String(o.target ?? 'face') === 'point') return [num(o.x, 0.5), num(o.y, 0.5)];
      const [fx, fy, fw] = ctx.face;
      return [fx, fy - fw * 0.05 * (ctx.W / ctx.H)];
    },
    write: (o, a, g, ctx, _box, spec) => {
      // around the face the ring is sized by the face (0.98 x face width); on a point by the frame (0.09 x width)
      const face = String(o.target ?? 'face') !== 'point';
      const k = face ? (0.98 * ctx.face[2]) / 0.09 : 1;
      return { target: 'point', x: r4(a[0]), y: r4(a[1]), size: scaled(num(o.size, 1) * k, g.s, specRange(spec, 'size', 0.4, 6)) };
    },
  },
  tap: {
    caps: caps({}),
    anchor: (o, ctx) => {
      const [fx, fy, fw] = ctx.face;
      const ar = ctx.W / ctx.H;
      const x = set(o, 'x') ? num(o.x, 0.5) : clamp(fx + fw * 1.9, 0.15 + 30 / ctx.W, 0.85 - 30 / ctx.W);
      const y = set(o, 'y') ? num(o.y, 0.5) : clamp(fy + fw * 1.6 * ar, 0.09 * ar + 30 / ctx.H, 1 - 0.09 * ar - 30 / ctx.H);
      return [x, y];
    },
    write: (_o, a) => ({ x: r4(clamp(a[0], 0, 1)), y: r4(clamp(a[1], 0, 1)) }),
  },
  captions: {
    caps: caps({ moveX: false, scale: true }),
    anchor: (o) => [0.5, num(o.y, 0.76)],
    limits: (o, spec) => ({ s: sRange(num(o.size, 0.074), specRange(spec, 'size', 0.03, 0.14)) }),
    write: (o, a, g, _ctx, _box, spec) => {
      const [y0, y1] = specRange(spec, 'y', 0.1, 0.95);
      return { y: r4(clamp(a[1], y0, y1)), ...(g.s !== 1 ? { size: scaled(num(o.size, 0.074), g.s, specRange(spec, 'size', 0.03, 0.14)) } : {}) };
    },
  },
  'highlight-box': {
    caps: caps({ scale: true, freeAspect: true, live: true }),
    anchor: (o) => [num(o.x, 0.08), num(o.y, 0.38)],
    write: (o, _a, g) => {
      const x = num(o.x, 0.08);
      const y = num(o.y, 0.38);
      const b = mapBox(g, { x0: x, y0: y, x1: x + num(o.w, 0.84), y1: y + num(o.h, 0.14) });
      return { x: r4(clamp(b.x0, 0, 1)), y: r4(clamp(b.y0, 0, 1)), w: r4(clamp(b.x1 - b.x0, 0.02, 1)), h: r4(clamp(b.y1 - b.y0, 0.01, 1)) };
    },
  },
  'pause-point': {
    // only the label moves (sideways); the arrow is redrawn from it to the face
    caps: caps({ moveY: false, live: true }),
    anchor: (o, ctx) => [num(o.label_x, 0.72), ctx.face[1] - ctx.face[2] * 2.2 * (ctx.W / ctx.H)],
    write: (_o, a) => ({ label_x: r4(clamp(a[0], 0.1, 0.9)) }),
  },
  'progress-bar': {
    caps: caps({ moveX: false }),
    anchor: (o) => [0.5, String(o.pos ?? 'bottom') === 'top' ? 0.02 : 0.98],
    write: (_o, a) => ({ pos: a[1] < 0.5 ? 'top' : 'bottom' }),
  },
  'reject-stamp': {
    caps: caps({ scale: true, rotate: true }),
    limits: (o) => ({ s: [0.2 / Math.max(0.05, num(o.layer_scale, 1)), 4 / Math.max(0.05, num(o.layer_scale, 1))], rot: [num(o.angle, 12) - 45, num(o.angle, 12) + 45] }),
    write: (o, _a, g, ctx) => ({ ...writeLayer(o, g, ctx), ...(g.rot ? { angle: r4(clamp(num(o.angle, 12) - g.rot, -45, 45)) } : {}) }),
    estimate: (o, ctx) => {
      const [, fy, fw] = ctx.face;
      const y = set(o, 'y') ? num(o.y, 0.5) : clamp(fy + fw * 2.7 * (ctx.W / ctx.H), 0, 0.85);
      const w = 0.62 * 1.2;
      const h = 0.62 * 0.3 * (ctx.W / ctx.H);
      return withLayer(o, { x0: 0.5 - w / 2, y0: y - h / 2, x1: 0.5 + w / 2, y1: y + h / 2 });
    },
  },
  'headline-box': {
    ...LAYER,
    estimate: (o, ctx) => {
      const [, fy, fw] = ctx.face;
      const lines = String(o.text ?? 'How I edit|my reels in minutes.').split('|').length;
      const S = 0.085 * (ctx.W / ctx.H);
      const y = Math.max(0.06, fy - fw * 1.3 * (ctx.W / ctx.H) - S * 1.3 * lines);
      return withLayer(o, { x0: 0.08, y0: y, x1: 0.92, y1: y + S * 1.3 * lines });
    },
  },
};
for (const n of LAYER_FX) if (!MAP[n]) MAP[n] = LAYER;

/** a box through the clip's current layer transform (estimates are made in the untransformed layout) */
function withLayer(o: Record<string, unknown>, b: Box): Box {
  const s = Math.max(0.05, num(o.layer_scale, 1));
  const L = centreScale(s, num(o.layer_x, 0), num(o.layer_y, 0), 1, 1);
  const [x0, y0] = applyAffine(L, b.x0, b.y0);
  const [x1, y1] = applyAffine(L, b.x1, b.y1);
  return { x0, y0, x1, y1 };
}

const WHY: Record<string, string> = {
  transitions: 'Transitions cover the whole frame: they are placed on the timeline, not on the picture',
  grade: 'Colour filters apply to the whole frame',
  camera: 'Camera moves follow the face or their target point: set it in the Inspector',
};

/**
 * Effects that re-lay out or cover the whole frame (a scene, a split, a full-frame insert or look): nothing of theirs
 * can be moved on its own. Every other effect off the transition / grade / camera lanes is movable: it has a mapping
 * above or takes the layer transform (LAYER_FX); tests/test_stage_xf.py checks the catalog is fully covered.
 */
const FULL = new Set(['cutaway', 'swipe', 'dot-reveal', 'split-headline', 'cover-star', 'split-screen', 'broll-split', 'reel-frame',
  'timeline', 'place-in-grid', 'pastel-word', 'red-collage', 'match-cut', 'shortcut-rain', 'check-pills', 'bg-replace']);

function nameOf(c: Clip): string {
  return effectName(c.fx).name;
}

/** what a drag on the stage may do with this clip */
export function stageCaps(c: Clip, spec?: EffectSpec): Caps {
  const name = nameOf(c);
  const m = MAP[name];
  if (m) return m.caps;
  if (FULL.has(name)) return { ...NONE, why: 'This effect fills the whole frame: it has no position to move' };
  const lane = spec?.track ?? rowKind(c.track);
  if (WHY[lane]) return { ...NONE, why: WHY[lane] };
  return { ...NONE, why: 'This effect has no position on the picture: change it in the Inspector' };
}

/** the drawn box is only an estimate for effects the live preview does not draw */
export function estimateBox(c: Clip, ctx: StageCtx): Box | null {
  const m = MAP[nameOf(c)];
  if (!m?.estimate) return null;
  return m.estimate(paramsAt(c, ctx.lt), ctx);
}

/** where the clip is anchored now (fractions), or the box centre */
export function anchorOf(c: Clip, ctx: StageCtx, box: Box | null): [number, number] | null {
  const m = MAP[nameOf(c)];
  if (!m) return null;
  const o = paramsAt(c, ctx.lt);
  return m.anchor ? m.anchor(o, ctx, box) : box ? centre(box) : [0.5, 0.5];
}

/** the gesture inside what the effect can store (the preview never shows a size or angle the release would undo) */
export function limitGesture(c: Clip, g: Gesture, ctx: StageCtx, spec?: EffectSpec): Gesture {
  const m = MAP[nameOf(c)];
  const L = m?.limits?.(paramsAt(c, ctx.lt), spec);
  if (!L) return g;
  const out = { ...g };
  if (L.s && out.sx === undefined) out.s = clamp(out.s, L.s[0], L.s[1]);
  if (L.rot) out.rot = clamp(out.rot, L.rot[0], L.rot[1]);
  return out;
}

/** keys whose keyframes are multiplied (sizes) rather than offset (positions) by a gesture */
const RATIO_KEYS = new Set(['size', 'layer_scale', 'w', 'h']);

/**
 * The params of a gesture: the anchor moved through T, sizes scaled. Keyframed params keep their animation: every
 * key moves by the same offset (positions, angles) or ratio (sizes).
 */
export function writeGesture(c: Clip, g: Gesture, ctx: StageCtx, box: Box | null, spec?: EffectSpec): Patch {
  const m = MAP[nameOf(c)];
  if (!m || !m.caps.move) return {};
  const o = paramsAt(c, ctx.lt);
  const gg: Gesture = { ...g, dx: m.caps.moveX ? g.dx : 0, dy: m.caps.moveY ? g.dy : 0, rot: m.caps.rotate ? g.rot : 0, s: m.caps.scale ? g.s : 1 };
  if (!m.caps.scale) {
    gg.sx = undefined;
    gg.sy = undefined;
  }
  const a0 = m.anchor ? m.anchor(o, ctx, box) : box ? centre(box) : [0.5, 0.5];
  const a1 = mapPoint(gg, a0[0], a0[1]);
  const patch = m.write(o, a1, gg, ctx, box, spec);
  for (const k of Object.keys(patch)) if (patch[k] === undefined && !(k in c)) delete patch[k];
  return keyframed(c, patch, o);
}

// ---------- the Inspector's Position section ----------
/** the params the Inspector shows under Position (the ones a drag writes), and the layout switch that makes x / y
 *  count: `mode` = [param, custom value, default value whose x / y also count when both are set] */
export interface PositionUI {
  keys: string[];
  mode?: [string, string, string?];
}

const POSITION: Record<string, PositionUI> = {
  media: { keys: ['x', 'y', 'w', 'h', 'angle'], mode: ['layout', 'custom'] },
  'split-screen': { keys: ['ref_x', 'ref_y', 'ref_zoom'] },
  text: { keys: ['pos', 'x', 'y', 'size'], mode: ['pos', 'custom', 'auto'] },
  counter: { keys: ['pos', 'x', 'y', 'size'], mode: ['pos', 'custom', 'auto'] },
  sticker: { keys: ['anchor', 'x', 'y', 'size', 'angle'], mode: ['anchor', 'custom', 'face-right'] },
  emoji: { keys: ['anchor', 'x', 'y', 'size', 'angle'], mode: ['anchor', 'custom', 'face-right'] },
  callout: { keys: ['target', 'x', 'y', 'size'], mode: ['target', 'point'] },
  tap: { keys: ['x', 'y'] },
  captions: { keys: ['y', 'size'] },
  'highlight-box': { keys: ['x', 'y', 'w', 'h'] },
  'pause-point': { keys: ['label_x'] },
  'progress-bar': { keys: ['pos'] },
  'reject-stamp': { keys: ['layer_x', 'layer_y', 'layer_scale', 'angle'] },
};

/** what the Inspector shows under Position for this clip, or null (nothing of it can be placed) */
export function positionUI(c: Clip): PositionUI | null {
  const name = nameOf(c);
  if (POSITION[name]) return POSITION[name];
  if (LAYER_FX.has(name)) return { keys: ['layer_x', 'layer_y', 'layer_scale'] };
  return null;
}

/** x / y of the clip count now (its layout is the custom one) */
function isCustom(name: string, o: Record<string, unknown>, ui: PositionUI): boolean {
  if (!ui.mode) return true;
  if (name === 'media') return layoutOf(o) === 'custom';
  const [k, custom, auto] = ui.mode;
  const v = String(o[k] ?? auto ?? '');
  return v === custom || (auto !== undefined && v === auto && set(o, 'x') && set(o, 'y'));
}

/**
 * A position param typed in the Inspector: written as is when the clip already uses its custom layout, else the clip
 * switches to it first at the place it is drawn now (what a drag that does not move writes), so typing X keeps Y and
 * the size where they were. Sizes and angles are written as they are (they count in every layout).
 */
export function writePositionParam(c: Clip, key: string, value: number | null, ctx: StageCtx, box: Box | null, spec?: EffectSpec): Patch {
  const ui = positionUI(c);
  const one: Patch = { [key]: value === null ? undefined : value };
  if (!ui?.mode || !['x', 'y', 'w', 'h'].includes(key)) return one;
  if (isCustom(nameOf(c), paramsAt(c, ctx.lt), ui)) return one;
  return { ...writeGesture(c, IDENTITY, ctx, box, spec), ...one };
}

function keyframesOf(c: Clip): Record<string, [number, unknown, string?][]> | null {
  const kf = (c as Record<string, unknown>).keyframes;
  if (kf && typeof kf === 'object' && !Array.isArray(kf)) return kf as Record<string, [number, unknown, string?][]>;
  return null;
}

function keyframed(c: Clip, patch: Patch, o: Record<string, unknown>): Patch {
  const kf = keyframesOf(c);
  if (!kf) return patch;
  let next: Record<string, [number, unknown, string?][]> | null = null;
  for (const [k, v] of Object.entries(patch)) {
    const keys = kf[k];
    if (!keys?.length || typeof v !== 'number') continue;
    const now = num(o[k], NaN);
    if (!Number.isFinite(now)) continue;
    next = next ?? { ...kf };
    next[k] = keys.map(([t, kv, e]) => {
      const x = num(kv, NaN);
      if (!Number.isFinite(x)) return [t, kv, e] as [number, unknown, string?];
      const y = RATIO_KEYS.has(k) ? (now ? x * (v / now) : x) : x + (v - now);
      return (e === undefined ? [t, r4(y)] : [t, r4(y), e]) as [number, unknown, string?];
    });
    delete patch[k];
  }
  if (next) patch.keyframes = next as unknown as ParamValue;
  return patch;
}

/** a nudge by (dx, dy) fractions as a gesture */
export function moveGesture(dx: number, dy: number): Gesture {
  return { ...IDENTITY, dx, dy };
}

/**
 * Crop a media clip from one edge of its drawn shape (0 left, 1 top, 2 right, 3 bottom) by d (fractions of the frame,
 * + = towards the inside): that edge of the box moves, and the same part of the picture is cut (`shown` = the fraction
 * of the file's width / height the shape shows now), so what stays keeps its place and size.
 */
export function writeCrop(c: Clip, edge: 0 | 1 | 2 | 3, d: number, box: Box, shown: [number, number]): Patch {
  const o = paramsAt(c, 0);
  const horiz = edge === 0 || edge === 2;
  const size = horiz ? box.x1 - box.x0 : box.y1 - box.y0;
  const dd = clamp(d, -size * 4, size - 0.02);
  const key = (['crop_l', 'crop_t', 'crop_r', 'crop_b'] as const)[edge];
  const cur = num(o[key], 0);
  const f = dd / Math.max(1e-4, size);
  const next = clamp(cur + f * (horiz ? shown[0] : shown[1]), 0, 0.95);
  // the box loses what was cut (or grows back, never past the uncropped picture)
  const used = (next - cur) / Math.max(1e-4, horiz ? shown[0] : shown[1]);
  const move = used * size;
  const b = { ...box };
  if (edge === 0) b.x0 += move;
  else if (edge === 1) b.y0 += move;
  else if (edge === 2) b.x1 -= move;
  else b.y1 -= move;
  return {
    [key]: next < 1e-4 ? undefined : r4(next),
    layout: undefined,
    x: r4((b.x0 + b.x1) / 2),
    y: r4((b.y0 + b.y1) / 2),
    w: r4(Math.max(0.02, b.x1 - b.x0)),
    h: r4(Math.max(0.02, b.y1 - b.y0)),
  };
}
