// Push framing (studio/pushframe.py, ported 1:1): effects that make room by moving the footage into a part of the
// frame - refs mode=push, split-headline, broll-split, split-screen - frame the PERSON inside that area: the footage
// covers the area (shrinks with a blurred fill only when the head would not fit), the face is centred, the eye line
// sits at EYE_AT of the area, the head stays under the panel and the chin inside the area (the chin wins). The
// clip's frame_x / frame_y (fractions of the frame) and frame_zoom go on top. The face is the clip's steady head over
// its stretch of the shot (median centre, the 10 % highest head top, the 90 % lowest chin), so nothing jitters.
// Used by the live preview ports, the stage (drag the footage / its corners / the divider) and the inspector.

import { pushArea as mediaPushArea } from './mediaClip';

export const TOP = 1.0;
export const EYES = 0.12;
export const CHIN = 0.72;
export const EYE_AT = 0.36;
export const MARGIN = 0.03;
export const CHIN_ROOM = 0.025;
export const EDGE = 0.02;
export const FIT = 0.86;
export const MIN_AUTO = 0.6;
export const LOW = 0.85;
export const MAX_FRAMES = 600;

/** [x, eyes, top, chin] px */
export type HeadStats = [number, number, number, number];
/** footage p -> s * p + t */
export type FootageXf = [number, number, number];
export type Area = [number, number, number, number];
export type Face = [number, number, number];

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/** numpy.percentile (linear) */
export function percentile(vals: number[], q: number): number {
  const v = [...vals].sort((a, b) => a - b);
  const n = v.length;
  if (!n) return 0;
  const p = ((n - 1) * q) / 100;
  const i = Math.floor(p);
  const j = Math.min(n - 1, i + 1);
  return v[i] + (v[j] - v[i]) * (p - i);
}

export function stats(faces: Face[]): HeadStats | null {
  if (!faces.length) return null;
  return [
    percentile(faces.map((f) => f[0]), 50),
    percentile(faces.map((f) => f[1] - EYES * f[2]), 50),
    percentile(faces.map((f) => f[1] - TOP * f[2]), 10),
    percentile(faces.map((f) => f[1] + CHIN * f[2]), 90),
  ];
}

/** frame indices a clip [start, end) draws */
export function clipFrames(start: number, end: number, fps: number): [number, number] {
  const i0 = Math.ceil(start * fps - 1e-6);
  const i1 = Math.ceil(end * fps - 1e-6);
  return [i0, Math.max(i0 + 1, i1)];
}

/** faces of the clip's frames in the same shot as frame i (at most MAX_FRAMES, evenly picked) */
export function windowFaces(faceAt: (j: number) => Face, shotAt: (j: number) => number, n: number, i: number, start: number, end: number, fps: number): Face[] {
  let [i0, i1] = clipFrames(start, end, fps);
  i0 = Math.max(0, Math.min(n - 1, i0));
  i1 = Math.max(i0 + 1, Math.min(n, i1));
  const s = shotAt(Math.min(n - 1, Math.max(0, i)));
  const step = Math.max(1, Math.ceil((i1 - i0) / MAX_FRAMES));
  const out: Face[] = [];
  for (let j = i0; j < i1; j += step) if (shotAt(j) === s) out.push(faceAt(j));
  return out;
}

/** stats measured in frame-start px, moved like the face moved since (camera moves drawn earlier) */
export function rebase(st: HeadStats | null, face0: Face, face: Face): HeadStats | null {
  if (!st) return null;
  const a = face[2] / Math.max(1e-6, face0[2]);
  const bx = face[0] - a * face0[0];
  const by = face[1] - a * face0[1];
  return [a * st[0] + bx, a * st[1] + by, a * st[2] + by, a * st[3] + by];
}

function keep(t: number, size: number, a0: number, a1: number): number {
  if (size >= a1 - a0) return clamp(t, a1 - size, a0);
  return clamp(t, a0, a1 - size);
}

/**
 * the footage (W x H) scaled and moved into `area`, framed on the head (null: centred); pop (px, popRise): the top of
 * the head rises that much over the area's top edge, the eyes stay inside
 */
export function fit(W: number, H: number, area: Area, st: HeadStats | null, frameX = 0, frameY = 0, frameZoom = 1, pop = 0): FootageXf {
  const [ax0, ay0, ax1, ay1] = area;
  const aw = Math.max(1, ax1 - ax0);
  const ah = Math.max(1, ay1 - ay0);
  const cov = Math.max(aw / W, ah / H);
  let s = cov;
  const up = st ? Math.max(0, pop) : 0;
  if (st) {
    const head = Math.max(1, st[3] - st[2]);
    if (head * cov > (ah + up) * FIT) s = Math.max(cov * MIN_AUTO, ((ah + up) * FIT) / head);
    // lifting the head must not uncover the bottom: zoom in a little (at most 1.3x)
    else if (up > 0 && st[2] < H) s = Math.max(s, Math.min(s * 1.3, (ah + up) / (H - st[2])));
  }
  s *= clamp(frameZoom, 0.25, 4);
  let tx: number;
  let ty: number;
  if (!st) {
    tx = (ax0 + ax1) / 2 - (s * W) / 2;
    ty = (ay0 + ay1) / 2 - (s * H) / 2;
  } else {
    tx = (ax0 + ax1) / 2 - s * st[0];
    if (up > 0) {
      ty = ay0 - up - s * st[2];
      ty = Math.max(ty, ay0 + MARGIN * ah - s * st[1]);
    } else {
      ty = ay0 + EYE_AT * ah - s * st[1];
      ty = Math.max(ty, ay0 + MARGIN * ah - s * st[2]);
    }
    ty = Math.min(ty, ay1 - Math.max(MARGIN * ah, CHIN_ROOM * H) - s * st[3]);
  }
  tx += frameX * W;
  ty += frameY * H;
  return [s, keep(tx, s * W, ax0, ax1), keep(ty, s * H, ay0, ay1)];
}

export function needsFill(W: number, H: number, area: Area, s: number): boolean {
  return s * W < area[2] - area[0] - 0.5 || s * H < area[3] - area[1] - 0.5;
}

/** the transform k of the way from the identity */
export function xfAt(xf: FootageXf, k: number): FootageXf {
  return [1 + (xf[0] - 1) * k, xf[1] * k, xf[2] * k];
}

const pnum = (v: unknown, d: number) => {
  if (v === null || v === undefined || v === '') return d;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : d;
};

/** [frame_x, frame_y, frame_zoom] of a clip's params (split-screen: an older `zoom` when frame_zoom is unset) */
export function frameParams(o: Record<string, unknown>, fx?: string): [number, number, number] {
  let z = pnum(o.frame_zoom, 1);
  if (fx === 'split-screen' && (o.frame_zoom === undefined || o.frame_zoom === null || o.frame_zoom === '') && o.zoom !== undefined && o.zoom !== null && o.zoom !== '') z = pnum(o.zoom, 1.15) / 1.15;
  return [pnum(o.frame_x, 0), pnum(o.frame_y, 0), z];
}

// ---------- pop-out: the top of the head over the panel (pushframe.pop_rise / pop_layer) ----------
export const POP_HEIGHT = 0.07;
export const POP_LO = 0.3;
export const POP_HI = 0.7;
export const POP_W0 = 1.15;
export const POP_W1 = 1.6;
export const POP_BAND = 8;

/**
 * px the top of the head rises over the panel edge: pop_height x H with pop_out on, 0 when off or when the area is not
 * a full-width band under a panel (split-screen side by side or you first, media layouts other than top)
 */
export function popRise(o: Record<string, unknown>, area: Area, W: number, H: number): number {
  const v = o.pop_out;
  if (v === null || v === undefined || v === '' || !['1', 'true', 'yes', 'on'].includes(String(v).trim().toLowerCase())) return 0;
  const [ax0, ay0, ax1] = area;
  if (ay0 < 1 || ax0 > 0.5 || ax1 < W - 0.5) return 0;
  return clamp(pnum(o.pop_height, POP_HEIGHT), 0.02, 0.25) * H;
}

export interface FramingProblem {
  issue: 'cut' | 'low' | 'hidden';
  /** face centre, fraction of the frame height */
  face_y: number;
  /** how much of the head is cut (0..1) */
  cut: number;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** what is wrong with the face once the footage sits in the area (null = fine) */
export function check(_W: number, H: number, area: Area, xf: FootageXf, face: Face, pop = 0): FramingProblem | null {
  const [s, , ty] = xf;
  const [, ay0, , ay1] = area;
  const [, fy, fw] = face;
  const cy = s * fy + ty;
  const chin = s * (fy + CHIN * fw) + ty;
  const eyes = s * (fy - EYES * fw) + ty;
  const bottom = Math.min(ay1, H);
  const head = Math.max(1, s * (TOP + CHIN) * fw);
  if (chin > bottom - EDGE * H) return { issue: 'cut', face_y: r3(cy / H), cut: r3(Math.max(0, Math.min(1, (chin - bottom) / head))) };
  if (cy > LOW * H) return { issue: 'low', face_y: r3(cy / H), cut: 0 };
  if (eyes < ay0 && !pop) return { issue: 'hidden', face_y: r3(cy / H), cut: r3(Math.min(1, (ay0 - s * (fy - TOP * fw) - ty) / head)) };
  return null;
}

export const PROBLEM_TEXT: Record<FramingProblem['issue'], string> = {
  cut: 'the face is cut off at the bottom',
  low: 'the face sits too low in the frame',
  hidden: 'the face is under the panel',
};

// ---------- which effects push the footage, and into which area ----------
const num = pnum;

/** effects whose footage is framed into an area (the push / split layouts) */
export const PUSH_FX = new Set(['refs', 'split-headline', 'broll-split', 'split-screen', 'media']);

/**
 * The area the footage goes into for a clip's params (px), or null when this clip does not push (refs in space mode).
 * refs mode=auto chooses at render time from the matte: `refsPush` tells (the preview knows; callers without it
 * assume push only for mode=push).
 */
export function pushArea(fx: string, o: Record<string, unknown>, W: number, H: number, refsPush?: boolean): Area | null {
  if (fx === 'refs') {
    const mode = String(o.mode ?? 'auto');
    const push = refsPush ?? mode === 'push';
    if (mode === 'space' || !push) return null;
    return [0, H * num(o.height, 0.4), W, H];
  }
  if (fx === 'media') return mediaPushArea(o, W, H);
  if (fx === 'split-headline') return [0, H * num(o.height, 0.36), W, H];
  if (fx === 'broll-split') return [0, H * clamp(num(o.height, 0.5), 0.2, 0.8), W, H];
  if (fx === 'split-screen') {
    const ratio = clamp(num(o.ratio, 0.5), 0.2, 0.8);
    const vert = String(o.layout ?? 'top-bottom') === 'top-bottom';
    const meFirst = String(o.me ?? 'second') === 'first';
    const mw = vert ? W : Math.trunc(W * ratio);
    const mh = vert ? Math.trunc(H * ratio) : H;
    const sw = vert ? W : W - mw;
    const sh = vert ? H - mh : H;
    const x0 = vert ? 0 : meFirst ? 0 : mw;
    const y0 = vert ? (meFirst ? 0 : mh) : 0;
    return [x0, y0, x0 + sw, y0 + sh];
  }
  return null;
}

/** the param holding the panel / split size of a push effect, its range, and which way the divider moves it */
export function panelParam(fx: string, o: Record<string, unknown>): { key: string; def: number; lo: number; hi: number; axis: 'x' | 'y'; sign: 1 | -1 } | null {
  if (fx === 'refs') return { key: 'height', def: 0.4, lo: 0.2, hi: 0.6, axis: 'y', sign: 1 };
  if (fx === 'split-headline') return { key: 'height', def: 0.36, lo: 0.2, hi: 0.5, axis: 'y', sign: 1 };
  if (fx === 'broll-split') return { key: 'height', def: 0.5, lo: 0.2, hi: 0.8, axis: 'y', sign: 1 };
  if (fx === 'split-screen') {
    const vert = String(o.layout ?? 'top-bottom') === 'top-bottom';
    const meFirst = String(o.me ?? 'second') === 'first';
    // ratio = the reference's share: with you second it grows as the divider moves towards you
    return { key: 'ratio', def: 0.5, lo: 0.2, hi: 0.8, axis: vert ? 'y' : 'x', sign: meFirst ? -1 : 1 };
  }
  return null;
}

/** the divider position (fraction along its axis) of a push effect's layout */
export function dividerAt(fx: string, o: Record<string, unknown>, W: number, H: number): number | null {
  const a = pushArea(fx, o, W, H, true);
  if (!a) return null;
  const p = panelParam(fx, o);
  if (!p) return null;
  if (p.axis === 'y') return (a[1] > 0 ? a[1] : a[3]) / H;
  return (a[0] > 0 ? a[0] : a[2]) / W;
}

/**
 * The settled framing of a clip on a frame from the face track: the area, the transform, the head and the problem.
 * faceAt / shotAt read the track in frame px (through the plan's framing).
 */
export function clipFraming(
  fx: string,
  o: Record<string, unknown>,
  clip: { start: number; end: number },
  W: number,
  H: number,
  fps: number,
  n: number,
  i: number,
  faceAt: (j: number) => Face,
  shotAt: (j: number) => number,
  refsPush?: boolean,
): { area: Area; xf: FootageXf; st: HeadStats | null; problem: FramingProblem | null } | null {
  const area = pushArea(fx, o, W, H, refsPush);
  if (!area || n <= 0) return null;
  const st = stats(windowFaces(faceAt, shotAt, n, i, clip.start, clip.end, fps));
  const [x, y, z] = frameParams(o, fx);
  const pop = popRise(o, area, W, H);
  const xf = fit(W, H, area, st, x, y, z, pop);
  return { area, xf, st, problem: check(W, H, area, xf, faceAt(Math.max(0, Math.min(n - 1, i))), pop) };
}
