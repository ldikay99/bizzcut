// Engine timing maths, ported 1:1 (see api.ts for the summary).
//   vendor/fx.py      clamp, ease_out, ease_inout, ease_back, ramp, pop
//   studio/motion.py  ease_bounce, env, txt/col/num/flag param readers
//   studio/render.py  EASE, key_value, clip_opacity, load_plan (lanes, mute/solo/hidden, order, aliases)
import type { Clip, Plan } from '../api/types';
import { parseColour } from '../model/colour';

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const easeOut = (x: number) => {
  x = clamp(x);
  return 1 - (1 - x) ** 3;
};
export const easeInout = (x: number) => {
  x = clamp(x);
  return 3 * x * x - 2 * x * x * x;
};
export const easeBack = (x: number) => {
  x = clamp(x);
  const s = 1.7;
  x -= 1;
  return x * x * ((s + 1) * x + s) + 1;
};
export function easeBounce(x: number): number {
  x = clamp(x);
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) {
    x -= 1.5 / d;
    return n * x * x + 0.75;
  }
  if (x < 2.5 / d) {
    x -= 2.25 / d;
    return n * x * x + 0.9375;
  }
  x -= 2.625 / d;
  return n * x * x + 0.984375;
}

/** render.py EASE: how a keyframe segment leaves its key */
export const EASE: Record<string, (x: number) => number> = {
  linear: (x) => x,
  in: (x) => x * x,
  out: (x) => 1 - (1 - x) ** 2,
  inout: (x) => x * x * (3 - 2 * x),
  hold: () => 0,
};

export type Key = [number | string, unknown, string?];

function toNum(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() !== '') return Number(v);
  return NaN;
}

/** render.py key_value */
export function keyValue(keys: Key[], lt: number): unknown {
  const ks = [...keys].sort((a, b) => Number(a[0]) - Number(b[0]));
  if (!ks.length) return undefined;
  if (lt <= Number(ks[0][0])) return ks[0][1];
  for (let i = 0; i + 1 < ks.length; i++) {
    const [t0, v0, e0] = ks[i];
    const [t1, v1] = ks[i + 1];
    if (Number(t0) <= lt && lt < Number(t1)) {
      const a = toNum(v0);
      const b = toNum(v1);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return v0;
      const x = (lt - Number(t0)) / Math.max(Number(t1) - Number(t0), 1e-6);
      return a + (b - a) * (EASE[e0 || 'linear'] ?? EASE.linear)(x);
    }
  }
  return ks[ks.length - 1][1];
}

function keyframesOf(c: Clip): Record<string, Key[]> | null {
  const kf = (c as Record<string, unknown>).keyframes;
  if (kf && typeof kf === 'object' && !Array.isArray(kf)) return kf as Record<string, Key[]>;
  if (typeof kf === 'string' && kf.trim().startsWith('{')) {
    try {
      return JSON.parse(kf) as Record<string, Key[]>;
    } catch {
      return null;
    }
  }
  return null;
}

/** render.py clip_opacity (opacity x keyframed opacity x fades) */
export function clipOpacity(c: Clip, lt: number): number {
  const d = Math.max(0.05, c.end - c.start);
  const kf = keyframesOf(c);
  let a: number;
  if (kf?.opacity?.length) a = toNum(keyValue(kf.opacity, lt));
  else {
    const o = (c as Record<string, unknown>).opacity;
    a = o === undefined || o === null || o === '' ? 1 : toNum(o);
  }
  if (!Number.isFinite(a)) a = 1;
  const fi = toNum((c as Record<string, unknown>).fade_in) || 0;
  const fo = toNum((c as Record<string, unknown>).fade_out) || 0;
  if (fi > 0) a *= Math.min(1, lt / fi);
  if (fo > 0) a *= Math.min(1, (d - lt) / fo);
  return clamp(a);
}

/** Params of a clip at clip-local time lt (keyframed params replaced by their value at lt). */
export function paramsAt(c: Clip, lt: number): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) if (!k.startsWith('_') && k !== 'fx' && k !== 'start' && k !== 'end') o[k] = v;
  const kf = keyframesOf(c);
  if (kf) for (const [k, keys] of Object.entries(kf)) if (k !== 'opacity' && keys?.length) o[k] = keyValue(keys, lt);
  return o;
}

/** the keyframed params' values at lt (render.apply_fx drops cached drawings when these change) */
export function keyedValues(c: Clip, lt: number): string {
  const kf = keyframesOf(c);
  if (!kf) return '';
  const o: Record<string, unknown> = {};
  for (const [k, keys] of Object.entries(kf)) if (k !== 'opacity' && keys?.length) o[k] = keyValue(keys, lt);
  return JSON.stringify(o);
}

export function hasKeyframes(c: Clip): boolean {
  const kf = keyframesOf(c);
  return !!kf && Object.entries(kf).some(([k, v]) => k !== 'opacity' && Array.isArray(v) && v.length > 0);
}

// ---------- param readers (motion.py / filters.py semantics) ----------
/** an effect instance for one frame: params + timing, like the engine's Fx (d = max(0.05, end - start)) */
export interface Fx {
  id: string;
  name: string;
  start: number;
  end: number;
  d: number;
  o: Record<string, unknown>;
}

export function num(e: Fx, k: string, d: number): number {
  const v = k in e.o ? e.o[k] : d;
  if (v === null || v === undefined || v === '') return d;
  const n = toNum(v);
  return Number.isFinite(n) ? n : d;
}

/** float(e.o.get(k, d)) as written in vendor/fx.py (no '' handling there; '' falls back too, it would raise) */
export const fnum = num;

export function flag(e: Fx, k: string, d = false): boolean {
  const v = k in e.o ? e.o[k] : d;
  if (typeof v === 'boolean') return v;
  if (v === null || v === undefined) return false;
  return !['0', '', 'false', 'no', 'off', 'none'].includes(String(v).trim().toLowerCase());
}

/** str(v) like Python for the values plans hold */
export function pystr(v: unknown): string {
  if (typeof v === 'number') return Number.isInteger(v) && !Object.is(v, -0) ? String(v) : String(v);
  return String(v);
}

export function txt(e: Fx, k: string, d = ''): string {
  const v = k in e.o ? e.o[k] : d;
  return v === null || v === undefined ? d : pystr(v);
}

export type RGB = [number, number, number];

/**
 * fx.rgb: '#RGB' / '#RGBA' / '#RRGGBB' / '#RRGGBBAA' / rgb() / rgba() / [r,g,b(,a)] -> ints. A semi-transparent
 * colour comes back with its alpha (0-255) as a 4th element, which the rasters' css() applies to fills and strokes.
 */
export function rgb(v: unknown, d: RGB): RGB {
  if (v === null || v === undefined) return d;
  const c = parseColour(v);
  if (!c) return d;
  return (c.a < 255 ? [c.r, c.g, c.b, c.a] : [c.r, c.g, c.b]) as RGB;
}

/** motion.col: the param's colour, else the default ('' counts as unset) */
export function col(e: Fx, k: string, d: RGB): RGB {
  const v = e.o[k];
  return v === null || v === undefined || v === '' ? d : rgb(v, d);
}

export const css = (c: readonly number[], a = 255) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${(a / 255).toFixed(4)})`;

// ---------- plan -> render list (render.py load_plan) ----------
/** render order of the row groups, by row kind (render.py LANE_ORDER); overlay, text, captions, audio = 5 */
export const LANE_ORDER: Record<string, number> = { camera: 0, grade: 1, video: 3, transitions: 9 };
const ROW_RE = /^(camera|overlay|text|captions|transitions|grade|audio|video)(?:-[1-9]\d*)?$/;
/** the kind of a row id ("overlay-2" -> "overlay"), as render.py row_kind */
export const rowKind = (track: string): string => ROW_RE.exec(track)?.[1] ?? track;
/** effects_cine.RETIME_FX: they replace the source frame, so they render first in their lane */
export const RETIME = new Set(['speed-ramp']);
/** render.OBJECT_FIRST: effects that edit the picture where an object / a depth is, before everything else */
export const FIRST_FX = new Set(['object-hide', 'object-spotlight', 'object-outline', 'object-sticker', 'object-front', 'depth-focus', 'depth-front']);

/** vendor/fx.py ALIASES + studio/filters.py aliases (names the engine resolves before running an effect) */
export const ALIASES: Record<string, string> = {
  'the-noise': 'noise', 'the-lineup': 'lineup', bill: 'the-bill', 'to-do': 'todo', 'the-todo': 'todo', 'the-to-do': 'todo',
  'the-tap': 'tap', follow: 'tap', comment: 'comment-box', pause: 'pause-point', 'pause-and-point': 'pause-point',
  backdrop: 'backdrop-word', stamp: 'reject-stamp', countdown: 'countdown-flip', cover: 'cover-star', rain: 'shortcut-rain',
  glass: 'glass-widgets', widgets: 'glass-widgets', collage: 'red-collage', split: 'split-headline', pastel: 'pastel-word',
  pills: 'check-pills', 'auto-edit': 'timeline', headline: 'headline-box', wall: 'profile-wall', tiers: 'tier-list',
  tier: 'tier-list', broll: 'broll-split', 'b-roll': 'broll-split', fan: 'phone-fan', dots: 'dot-reveal',
  headlines: 'headline-wall', tasks: 'checklist', 'liquid-glass': 'liquid-glass-graph', 'glass-graph': 'liquid-glass-graph',
  carousel: 'carousel-spin', match: 'match-cut', toggles: 'apple-toggles', led: 'led-sign', push: 'slow-push', 'push-in': 'slow-push',
  ots: 'over-the-shoulder-zoom', 'shoulder-zoom': 'over-the-shoulder-zoom', 'corner-zoom': 'over-the-shoulder-zoom',
  imessage: 'messages', texts: 'messages', notifications: 'messages', grid: 'place-in-grid', 'profile-grid': 'place-in-grid',
  temperature: 'white-balance', tint: 'white-balance', wb: 'white-balance', vibrance: 'saturation',
  bw: 'black-white', 'b&w': 'black-white', 'black-and-white': 'black-white', monochrome: 'black-white',
  film: 'film-look', cube: 'lut', 'split-toning': 'split-tone', unsharp: 'sharpen', basic: 'adjust', color: 'adjust', colour: 'adjust',
};
export const LOOK_NAMES: Record<string, [string, string]> = { 'glitter-spotlight': ['spotlight', 'sparkle'], glitter: ['spotlight', 'sparkle'] };

export function effectName(fx: string): { name: string; look?: string } {
  let name = fx.toLowerCase().replace(/^\/+/, '');
  name = ALIASES[name] ?? name;
  const look = LOOK_NAMES[name];
  if (look) return { name: look[0], look: look[1] };
  return { name };
}

const on = (v: unknown) => ['1', 'true', 'yes'].includes(String(v).toLowerCase());
const enabled = (c: Clip) => !['false', '0', 'no'].includes(String(c.enabled ?? true).toLowerCase());

/**
 * Clips the engine renders, in render order (CONTRACT "Rows"): by group (camera, grade, video rows, layers,
 * transitions), retiming effects first in their group, then by row order (a higher row draws on top), then in plan
 * order. Hidden / muted rows, and rows not soloed while any row is, are left out.
 */
export function renderList(plan: Plan): Clip[] {
  const tracks = (plan.tracks && typeof plan.tracks === 'object' ? plan.tracks : {}) as Record<string, Record<string, unknown> | undefined>;
  const solo = new Set(Object.entries(tracks).filter(([, v]) => v && typeof v === 'object' && on(v.solo)).map(([k]) => k));
  const list = plan.effects.filter(
    (c) => enabled(c) && !on(tracks[c.track]?.mute) && !on(tracks[c.track]?.hidden) && (!solo.size || solo.has(c.track)),
  );
  const order = (c: Clip) => {
    const n = Number(tracks[c.track]?.order ?? 0);
    return Number.isFinite(n) ? n : 0;
  };
  return list
    .map((c, i) => ({ c, i, lane: FIRST_FX.has(c.fx.toLowerCase().replace(/^\/+/, '')) ? -1 : (LANE_ORDER[rowKind(c.track)] ?? 5), o: order(c) }))
    .sort(
      (a, b) =>
        a.lane - b.lane ||
        Number(!RETIME.has(a.c.fx.toLowerCase().replace(/^\/+/, ''))) - Number(!RETIME.has(b.c.fx.toLowerCase().replace(/^\/+/, ''))) ||
        a.o - b.o ||
        a.i - b.i,
    )
    .map((x) => x.c);
}

/** Frame index the engine renders for edit time t (stills: round(t*fps); the player's frames: floor(t*fps+0.002)). */
export function frameOf(t: number, fps: number): number {
  return Math.floor(t * fps + 0.002);
}

/** The Fx instance of a clip on a frame (clip-local time, keyframed params applied). end is clamped to n/fps. */
export function fxAt(c: Clip, lt: number, n: number, fps: number): Fx {
  const { name, look } = effectName(c.fx);
  const end = n > 0 ? Math.min(c.end, n / fps) : c.end;
  const o = paramsAt(c, lt);
  if (look && !('look' in o)) o.look = look;
  return { id: c.id, name, start: c.start, end, d: Math.max(0.05, end - c.start), o };
}
