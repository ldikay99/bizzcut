// Stage transforms shared by the live preview (preview/compositor.ts) and the stage editor (components/player/stage):
//   layer transform  clip params layer_x / layer_y / layer_scale of effects with no position of their own
//                    (engine: render.layer_xf, vendor/fx.py LAYER_FX + comp): their graphics are scaled about the frame
//                    centre, then moved by (layer_x, layer_y) fractions of the frame
//   framing          plan.framing {zoom, x, y} (engine: render.framing_of / reframe): the base video scaled about the
//                    frame centre, then moved; black outside it (only when shrunk below the frame on purpose)
import type { Plan } from '../api/types';

/** [a, b, c, d, e, f]: x' = a x + b y + c, y' = d x + e y + f (same layout as preview/gl.ts Mat3) */
export type Affine = [number, number, number, number, number, number];

/** vendor/fx.py LAYER_FX (same names, same order: tests/test_stage_xf.py checks they match) */
export const LAYER_FX = new Set(['kinetic', 'headline-box', 'comment-box', 'messages', 'spotlight', 'reject-stamp', 'refs', 'todo', 'checklist',
  'tier-list', 'countdown-flip', 'lineup', 'scribble', 'headline-wall', 'liquid-glass-graph',
  'backdrop-word', 'noise', 'orbit', 'the-bill', 'carousel-spin', 'phone-fan', 'uninstall', 'glass-widgets',
  'profile-wall', 'led-sign', 'lower-third', 'apple-toggles']);

export const LAYER_KEYS = ['layer_x', 'layer_y', 'layer_scale'] as const;

export interface Framing {
  zoom: number;
  x: number;
  y: number;
}

export const NO_FRAMING: Framing = { zoom: 1, x: 0, y: 0 };

function num(v: unknown, d: number): number {
  if (v === null || v === undefined || v === '') return d;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : d;
}

/** scale s about the frame centre, then move by (x, y) fractions of W x H */
export function centreScale(s: number, x: number, y: number, W: number, H: number): Affine {
  return [s, 0, ((1 - s) * W) / 2 + x * W, 0, s, ((1 - s) * H) / 2 + y * H];
}

/** render.layer_xf: the clip's layer transform in engine px (params already at the frame's time), null = identity */
export function layerMatrix(fx: string, o: Record<string, unknown>, W: number, H: number): Affine | null {
  if (!LAYER_FX.has(fx)) return null;
  const s = Math.max(0.05, num(o.layer_scale, 1));
  const x = num(o.layer_x, 0);
  const y = num(o.layer_y, 0);
  if (Math.abs(s - 1) < 1e-4 && Math.abs(x) < 1e-5 && Math.abs(y) < 1e-5) return null;
  return centreScale(s, x, y, W, H);
}

/** render.framing_of (plan.framing), null = identity */
export function framingOf(plan: Plan | Record<string, unknown>): Framing | null {
  const fr = (plan as Record<string, unknown>).framing;
  if (!fr || typeof fr !== 'object') return null;
  const o = fr as Record<string, unknown>;
  return normFraming({ zoom: num(o.zoom, 1), x: num(o.x, 0), y: num(o.y, 0) });
}

/** the engine's ranges; identity -> null */
export function normFraming(f: Framing | null): Framing | null {
  if (!f) return null;
  const zoom = Math.min(8, Math.max(0.1, f.zoom));
  if (Math.abs(zoom - 1) < 1e-4 && Math.abs(f.x) < 1e-5 && Math.abs(f.y) < 1e-5) return null;
  return { zoom, x: f.x, y: f.y };
}

export function framingMatrix(f: Framing, W: number, H: number): Affine {
  return centreScale(f.zoom, f.x, f.y, W, H);
}

/**
 * Keep the frame covered: a zoomed-in video may travel at most (zoom - 1) / 2 of the frame each way (no black
 * edges). Below zoom 1 the user shrank the video on purpose: it moves freely while its centre stays in the frame.
 */
export function clampFraming(f: Framing): Framing {
  const zoom = Math.min(8, Math.max(0.1, f.zoom));
  const room = zoom >= 1 ? (zoom - 1) / 2 : 0.5;
  const c = (v: number) => Math.round(Math.max(-room, Math.min(room, v)) * 10000) / 10000;
  return { zoom, x: c(f.x), y: c(f.y) };
}

export function mulAffine(A: Affine, B: Affine): Affine {
  // A after B
  return [
    A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2],
    A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5],
  ];
}

export function invAffine(M: Affine): Affine {
  const [a, b, c, d, e, f] = M;
  const det = a * e - b * d || 1e-12;
  return [e / det, -b / det, (b * f - c * e) / det, -d / det, a / det, (c * d - a * f) / det];
}

export function applyAffine(M: Affine, x: number, y: number): [number, number] {
  return [M[0] * x + M[1] * y + M[2], M[3] * x + M[4] * y + M[5]];
}
