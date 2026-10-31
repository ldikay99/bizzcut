// Push framing check for check_edit: the same maths as the engine (studio/pushframe.py) and the editor
// (web/src/model/pushFrame.ts; a test keeps the two in step). Effects that push / split the video (refs mode=push,
// split-headline, broll-split, split-screen, media split layouts with push) frame the person inside the space they
// leave; this finds the clips whose face still ends up cut off, below 85 % of the frame height or under the panel,
// from the project's face track (the preview meta), before anything is rendered.
import { promises as fs } from 'node:fs';
import path from 'node:path';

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

export type Face = [number, number, number];
export type Area = [number, number, number, number];
export type HeadStats = [number, number, number, number];
export type FootageXf = [number, number, number];

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export function percentile(vals: number[], q: number): number {
  const v = [...vals].sort((a, b) => a - b);
  const n = v.length;
  if (!n) return 0;
  const p = ((n - 1) * q) / 100;
  const i = Math.floor(p);
  const j = Math.min(n - 1, i + 1);
  return v[i]! + (v[j]! - v[i]!) * (p - i);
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

export function windowFaces(faceAt: (j: number) => Face, shotAt: (j: number) => number, n: number, i: number, start: number, end: number, fps: number): Face[] {
  let i0 = Math.ceil(start * fps - 1e-6);
  let i1 = Math.max(i0 + 1, Math.ceil(end * fps - 1e-6));
  i0 = Math.max(0, Math.min(n - 1, i0));
  i1 = Math.max(i0 + 1, Math.min(n, i1));
  const s = shotAt(Math.min(n - 1, Math.max(0, i)));
  const step = Math.max(1, Math.ceil((i1 - i0) / MAX_FRAMES));
  const out: Face[] = [];
  for (let j = i0; j < i1; j += step) if (shotAt(j) === s) out.push(faceAt(j));
  return out;
}

function keep(t: number, size: number, a0: number, a1: number): number {
  if (size >= a1 - a0) return clamp(t, a1 - size, a0);
  return clamp(t, a0, a1 - size);
}

/** pop (px, popRise): the top of the head rises that much over the area's top edge, the eyes stay inside */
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

export interface FramingProblem {
  issue: 'cut' | 'low' | 'hidden';
  face_y: number;
  cut: number;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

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

const pnum = (v: unknown, d: number) => {
  if (v === null || v === undefined || v === '') return d;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : d;
};
const set = (v: unknown) => v !== undefined && v !== null && v !== '';
const on = (v: unknown, d: boolean) => (v === undefined || v === null || v === '' ? d : !['0', 'false', 'no', 'off', 'none'].includes(String(v).trim().toLowerCase()));

export function frameParams(o: Record<string, unknown>, fx?: string): [number, number, number] {
  let z = pnum(o.frame_zoom, 1);
  if (fx === 'split-screen' && !set(o.frame_zoom) && set(o.zoom)) z = pnum(o.zoom, 1.15) / 1.15;
  return [pnum(o.frame_x, 0), pnum(o.frame_y, 0), z];
}

/**
 * px the top of the head rises over the panel edge (studio/pushframe.pop_rise): pop_height x H with pop_out on, 0 when
 * off or when the area is not a full-width band under a panel
 */
export function popRise(o: Record<string, unknown>, area: Area, W: number, H: number): number {
  if (!set(o.pop_out) || !['1', 'true', 'yes', 'on'].includes(String(o.pop_out).trim().toLowerCase())) return 0;
  const [ax0, ay0, ax1] = area;
  if (ay0 < 1 || ax0 > 0.5 || ax1 < W - 0.5) return 0;
  return clamp(pnum(o.pop_height, 0.07), 0.02, 0.25) * H;
}

export const PUSH_FX = new Set(['refs', 'split-headline', 'broll-split', 'split-screen', 'media']);

/** the area a clip frames the video into (px); refs mode=auto counts as push (the editor shows which it chose) */
export function pushArea(fx: string, o: Record<string, unknown>, W: number, H: number, refsPush?: boolean): Area | null {
  if (fx === 'refs') {
    const mode = String(o.mode ?? 'auto');
    const push = refsPush ?? mode === 'push';
    if (mode === 'space' || !push) return null;
    return [0, H * pnum(o.height, 0.4), W, H];
  }
  if (fx === 'media') {
    const lay = String(o.layout ?? 'custom');
    if (!['top', 'bottom', 'left', 'right'].includes(lay) || !on(o.push, true)) return null;
    const R: Record<string, Area> = { top: [0, H / 2, W, H], bottom: [0, 0, W, H / 2], left: [W / 2, 0, W, H], right: [0, 0, W / 2, H] };
    return R[lay] ?? null;
  }
  if (fx === 'split-headline') return [0, H * pnum(o.height, 0.36), W, H];
  if (fx === 'broll-split') return [0, H * clamp(pnum(o.height, 0.5), 0.2, 0.8), W, H];
  if (fx === 'split-screen') {
    const ratio = clamp(pnum(o.ratio, 0.5), 0.2, 0.8);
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

// ---------- the project's face track ----------
export interface FaceTrack {
  W: number;
  H: number;
  fps: number;
  n: number;
  face: number[];
  shot: Int32Array;
}

/** the face track of the cut from the editor's preview meta (cut.studio/preview/meta_*.json), newest first; null when absent */
export async function readFaceTrack(dir: string): Promise<FaceTrack | null> {
  const cache = path.join(dir, 'cut.studio', 'preview');
  const names = (await fs.readdir(cache).catch(() => [] as string[])).filter((n) => /^meta_.*\.json$/.test(n));
  const withTime = await Promise.all(names.map(async (n) => ({ n, t: (await fs.stat(path.join(cache, n)).catch(() => null))?.mtimeMs ?? 0 })));
  for (const { n } of withTime.sort((a, b) => b.t - a.t)) {
    try {
      const d = JSON.parse(await fs.readFile(path.join(cache, n), 'utf8')) as { W: number; H: number; fps: number; n: number; face: number[]; cuts: number[] };
      if (!Array.isArray(d.face) || !d.n) continue;
      const shot = new Int32Array(d.n);
      let s = 0;
      let k = 0;
      for (let i = 0; i < d.n; i++) {
        while (k < d.cuts.length && d.cuts[k]! <= i) {
          s++;
          k++;
        }
        shot[i] = s;
      }
      return { W: d.W, H: d.H, fps: d.fps, n: d.n, face: d.face, shot };
    } catch {
      /* a meta being written: try the next one */
    }
  }
  return null;
}

/** face of frame i in px through the plan's framing {zoom, x, y} (render.py Scene.face_at) */
export function faceOf(t: FaceTrack, i: number, framing?: { zoom?: number; x?: number; y?: number } | null): Face {
  const k = Math.max(0, Math.min(t.n - 1, i)) * 3;
  let fx = (t.face[k] ?? 0.5) * t.W;
  let fy = (t.face[k + 1] ?? 0.33) * t.H;
  let fw = Math.max((t.face[k + 2] ?? 0.15) * t.W, t.W * 0.05);
  if (framing) {
    const z = Math.min(8, Math.max(0.1, pnum(framing.zoom, 1)));
    fx = z * fx + ((1 - z) * t.W) / 2 + pnum(framing.x, 0) * t.W;
    fy = z * fy + ((1 - z) * t.H) / 2 + pnum(framing.y, 0) * t.H;
    fw *= z;
  }
  return [fx, fy, fw];
}

export interface ClipFramingIssue {
  issue: FramingProblem['issue'];
  /** edit-time stretch where it happens */
  from: number;
  to: number;
  face_y: number;
  frames: number;
}

/**
 * The frames of a push clip (sampled every ~0.25 s once the push is in) whose face is cut, too low or under the
 * panel, merged into one issue, or null.
 */
export function clipIssue(fx: string, o: Record<string, unknown>, start: number, end: number, t: FaceTrack, framing?: { zoom?: number; x?: number; y?: number } | null): ClipFramingIssue | null {
  const area = pushArea(fx, o, t.W, t.H);
  if (!area) return null;
  const faceAt = (j: number) => faceOf(t, j, framing);
  const shotAt = (j: number) => t.shot[Math.max(0, Math.min(t.n - 1, j))] ?? 0;
  const [x, y, z] = frameParams(o, fx);
  const pop = popRise(o, area, t.W, t.H);
  const settle = Math.min(0.4, (end - start) / 2);
  const step = Math.max(1, Math.round(t.fps * 0.25));
  const memo = new Map<number, HeadStats | null>();
  let out: ClipFramingIssue | null = null;
  for (let i = Math.ceil((start + settle) * t.fps); i < Math.min(t.n, Math.ceil((end - 0.3) * t.fps)); i += step) {
    const s = shotAt(i);
    if (!memo.has(s)) memo.set(s, stats(windowFaces(faceAt, shotAt, t.n, i, start, end, t.fps)));
    const xf = fit(t.W, t.H, area, memo.get(s) ?? null, x, y, z, pop);
    const p = check(t.W, t.H, area, xf, faceAt(i), pop);
    if (!p) continue;
    const at = Math.round((i / t.fps) * 100) / 100;
    if (!out) out = { issue: p.issue, from: at, to: at, face_y: p.face_y, frames: 1 };
    else {
      out.to = at;
      out.frames++;
      out.face_y = Math.max(out.face_y, p.face_y);
      if (p.issue === 'cut') out.issue = 'cut';
    }
  }
  return out;
}

export const ISSUE_TEXT: Record<FramingProblem['issue'], string> = {
  cut: 'the face is cut off at the bottom of the space this layout leaves',
  low: 'the face sits below 85 % of the frame height',
  hidden: 'the face is under the panel',
};

export const ISSUE_HINT: Record<FramingProblem['issue'], string> = {
  cut: 'raise the video with a negative frame_y (e.g. -0.05), zoom it out with frame_zoom (e.g. 0.85) or make the panel smaller (height / ratio), then look at a still',
  low: 'raise the video with a negative frame_y or make the panel smaller, then look at a still',
  hidden: 'lower the video with a positive frame_y or make the panel smaller, then look at a still',
};
