// The reference of a split-screen in its pane (studio/motion.py ref_params / ref_place, ported 1:1): cover, centred,
// at 35 % of the spare height; ref_x / ref_y move it (fractions of the frame), ref_zoom scales it (below 1 the rest of
// the pane is the background colour); it keeps covering the pane, or, smaller than it, stays inside. Used by the live
// preview (preview/fx/cards.ts) and the stage (drag the reference, its corners zoom it).

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const pnum = (v: unknown, d: number) => {
  if (v === null || v === undefined || v === '') return d;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : d;
};

/** the catalog ranges of the reference params */
export const REF_XY: [number, number] = [-0.5, 0.5];
export const REF_ZOOM: [number, number] = [0.3, 3];

/** [ref_x, ref_y, ref_zoom] of a split-screen clip */
export function refParams(o: Record<string, unknown>): [number, number, number] {
  return [pnum(o.ref_x, 0), pnum(o.ref_y, 0), clamp(pnum(o.ref_zoom, 1), 0.25, 4)];
}

/** the reference keeps its default place (the cover crop the engine has always drawn) */
export function refDefault(o: Record<string, unknown>): boolean {
  const [x, y, z] = refParams(o);
  return Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6 && Math.abs(z - 1) < 1e-6;
}

function keep(t: number, size: number, a0: number, a1: number): number {
  if (size >= a1 - a0) return clamp(t, a1 - size, a0);
  return clamp(t, a0, a1 - size);
}

/** [s, x0, y0]: the reference (iw x ih) scaled by s, its top-left at (x0, y0) px of its pane (mw x mh) */
export function refPlace(iw: number, ih: number, mw: number, mh: number, W: number, H: number, rx = 0, ry = 0, rz = 1): [number, number, number] {
  const s = Math.max(mw / iw, mh / ih) * rz;
  const pw = iw * s;
  const ph = ih * s;
  const x0 = (mw - pw) / 2 + rx * W;
  const y0 = (mh - ph) * 0.35 + ry * H;
  return [s, keep(x0, pw, 0, mw), keep(y0, ph, 0, mh)];
}
