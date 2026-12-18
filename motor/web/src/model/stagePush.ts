// The stage on push / split layouts (refs mode=push, split-headline, broll-split, split-screen, media splits): while
// such a clip is selected, dragging inside the area the footage went into pans the footage (frame_x / frame_y), the
// area's corner handles zoom it (frame_zoom, about the area's centre) and the handle on the divider changes how much
// of the frame the panel takes (height / ratio). Coordinates are fractions of the frame (0..1, y down).
import type { ParamValue } from '../api/types';
import { dividerAt, frameParams, panelParam } from './pushFrame';
import { REF_XY, REF_ZOOM, refParams } from './splitRef';

export type Patch = Record<string, ParamValue | undefined>;

export interface PushBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const r4 = (x: number) => Math.round(x * 10000) / 10000;
/** the catalog ranges of the framing params */
export const FRAME_XY: [number, number] = [-0.5, 0.5];
export const FRAME_ZOOM: [number, number] = [0.5, 2.5];

/** a value back at its default is removed from the clip (undefined) */
const orDefault = (v: number, d: number) => (Math.abs(v - d) < 1e-4 ? undefined : r4(v));

/** pan: the footage follows the pointer by (dx, dy) fractions of the frame */
export function panPatch(fx: string, o: Record<string, unknown>, dx: number, dy: number): Patch {
  const [x, y] = frameParams(o, fx);
  return { frame_x: orDefault(clamp(x + dx, ...FRAME_XY), 0), frame_y: orDefault(clamp(y + dy, ...FRAME_XY), 0) };
}

/**
 * zoom from a corner handle: the footage scales by how far the pointer moved from the area's centre, measured in
 * screen px (ar = width / height of the stage) so it feels even in both directions
 */
export function zoomPatch(fx: string, o: Record<string, unknown>, area: PushBox, press: [number, number], now: [number, number], ar: number): Patch {
  const cx = (area.x0 + area.x1) / 2;
  const cy = (area.y0 + area.y1) / 2;
  const r0 = Math.hypot((press[0] - cx) * ar, press[1] - cy) || 1e-3;
  const r1 = Math.hypot((now[0] - cx) * ar, now[1] - cy);
  const [, , z] = frameParams(o, fx);
  const patch: Patch = { frame_zoom: orDefault(clamp((z * r1) / r0, ...FRAME_ZOOM), 1) };
  if (fx === 'split-screen' && o.zoom !== undefined) patch.zoom = undefined; // the older param would come back on reset
  return patch;
}

/** divider: the panel's share of the frame moves with the pointer along the divider's axis */
export function dividerPatch(fx: string, o: Record<string, unknown>, dx: number, dy: number): Patch {
  const p = panelParam(fx, o);
  if (!p) return {};
  const delta = p.axis === 'y' ? dy : dx;
  const v0 = Number(o[p.key] ?? p.def);
  const v = clamp((Number.isFinite(v0) ? v0 : p.def) + p.sign * delta, p.lo, p.hi);
  return { [p.key]: orDefault(v, p.def) };
}

/** where the divider handle sits (fractions) and which way it moves, or null (no panel param: media splits) */
export function dividerHandle(fx: string, o: Record<string, unknown>, area: PushBox, W: number, H: number): { x: number; y: number; axis: 'x' | 'y' } | null {
  const p = panelParam(fx, o);
  if (!p) return null;
  const pos = dividerAt(fx, o, W, H);
  if (pos === null) return null;
  return p.axis === 'y' ? { x: (area.x0 + area.x1) / 2, y: pos, axis: 'y' } : { x: pos, y: (area.y0 + area.y1) / 2, axis: 'x' };
}

/** the gesture a press starts on a selected push clip: the divider handle, a corner (handled by the caller), the area */
export function pushHit(fx: string, o: Record<string, unknown>, area: PushBox, W: number, H: number, x: number, y: number, tol: [number, number]): 'divider' | 'pan' | null {
  const d = dividerHandle(fx, o, area, W, H);
  if (d) {
    const along = d.axis === 'y' ? Math.abs(y - d.y) <= tol[1] && Math.abs(x - d.x) <= tol[0] * 4 : Math.abs(x - d.x) <= tol[0] && Math.abs(y - d.y) <= tol[1] * 4;
    if (along) return 'divider';
  }
  if (x >= area.x0 && x <= area.x1 && y >= area.y0 && y <= area.y1) return 'pan';
  return null;
}

/** the reset: back to the automatic framing (the panel size stays) */
export function resetFramingPatch(fx: string, o: Record<string, unknown>): Patch {
  const p: Patch = { frame_x: undefined, frame_y: undefined, frame_zoom: undefined };
  if (fx === 'split-screen' && o.zoom !== undefined) p.zoom = undefined;
  return p;
}

// ---------- split-screen: the reference in its pane (model/splitRef.ts) ----------
/** pan the reference: it follows the pointer by (dx, dy) fractions of the frame */
export function refPanPatch(o: Record<string, unknown>, dx: number, dy: number): Patch {
  const [x, y] = refParams(o);
  return { ref_x: orDefault(clamp(x + dx, ...REF_XY), 0), ref_y: orDefault(clamp(y + dy, ...REF_XY), 0) };
}

/** zoom the reference from a corner of its pane (as zoomPatch: by how far the pointer moved from the pane's centre) */
export function refZoomPatch(o: Record<string, unknown>, pane: PushBox, press: [number, number], now: [number, number], ar: number): Patch {
  const cx = (pane.x0 + pane.x1) / 2;
  const cy = (pane.y0 + pane.y1) / 2;
  const r0 = Math.hypot((press[0] - cx) * ar, press[1] - cy) || 1e-3;
  const r1 = Math.hypot((now[0] - cx) * ar, now[1] - cy);
  const [, , z] = refParams(o);
  return { ref_zoom: orDefault(clamp((z * r1) / r0, ...REF_ZOOM), 1) };
}

/** the reference back to filling its pane */
export function resetRefPatch(): Patch {
  return { ref_x: undefined, ref_y: undefined, ref_zoom: undefined };
}
