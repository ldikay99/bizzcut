// Push framing in the live preview (studio/pushframe.py push / footage_in): the footage framed on the person inside
// the area a push / split layout leaves it (maths: model/pushFrame.ts).
import type { Fx } from '../anim';
import type { Target } from '../gl';
import type { Frame, State, Tex } from '../frame';
import { shotAt } from '../media';
import type { Area, FootageXf, HeadStats } from '../../model/pushFrame';
import { check, fit, frameParams, needsFill, rebase, stats, windowFaces, xfAt } from '../../model/pushFrame';

/** the clip's steady head (frame-start px, per shot), moved like the face moved since: pushframe.ctx_stats */
export function headStats(C: Frame, e: Fx, st: State): HeadStats | null {
  const m = C.S.meta;
  const n = m.n;
  if (!n || !m.shot || !C.faceOf) return stats([[C.fx, C.fy, C.fw]]); // no track (tests, stills): this frame's face
  const i = Math.max(0, Math.min(n - 1, C.i));
  const key = `pf:${shotAt(m, i)}`;
  let s = st.get(key) as HeadStats | null | undefined;
  if (s === undefined) {
    s = stats(windowFaces(C.faceOf, (j) => shotAt(m, j), n, i, e.start, e.end, C.fps));
    st.set(key, s);
  }
  return rebase(s, C.faceOf(i), [C.fx, C.fy, C.fw]);
}

/** the settled transform of a clip's footage into `area` (smart framing + frame_x / frame_y / frame_zoom) */
export function settled(C: Frame, e: Fx, st: State, area: Area): FootageXf {
  const [x, y, z] = frameParams(e.o, e.name);
  const xf = fit(C.W, C.H, area, headStats(C, e, st), x, y, z);
  C.pushed?.set(e.id, { area, xf, problem: check(C.W, C.H, area, xf, [C.fx, C.fy, C.fw]) });
  return xf;
}

const DARK = `uniform sampler2D u_src; void main() { o = vec4(clamp(texture(u_src, v_uv).rgb * 0.5, 0.0, 1.0), 1.0); }`;

/** pushframe._fill_bg: the frame blurred (1/8 size, sigma 6 there) and darkened, a new target the caller releases */
function fillBg(C: Frame, src: Target): Target {
  const b = C.blurred(6 * 8, 8, src);
  const out = C.gl.target(C.rw, C.rh);
  C.gl.bindTarget(out);
  C.gl.draw(C.gl.fx('pushdark', DARK), { u_src: b.tex });
  C.release(b);
  return out;
}

/** pushframe.place_footage: the whole picture, matte and face moved by xf (replicated edges, or the blurred fill) */
export function placeFootage(C: Frame, xf: FootageXf, fill: boolean) {
  const [s, tx, ty] = xf;
  if (Math.abs(s - 1) < 1e-5 && Math.abs(tx) < 0.5 && Math.abs(ty) < 0.5) return;
  if (!fill) {
    C.warp([s, 0, tx, 0, s, ty], 1);
    return;
  }
  const src = C.snapshot();
  const bg = fillBg(C, src);
  C.setPicture(bg);
  C.release(bg);
  C.quad({ tex: src.tex, w: C.W, h: C.H }, [s * C.W, 0, tx, 0, s * C.H, ty]);
  C.release(src);
  C.moveMatte([s, 0, tx, 0, s, ty]);
  C.fx = s * C.fx + tx;
  C.fy = s * C.fy + ty;
  C.fw *= s;
}

/** pushframe.push: frame the footage into `area` at animation k; returns the settled transform */
export function pushInto(C: Frame, e: Fx, st: State, area: Area, k: number): FootageXf {
  const xf = settled(C, e, st, area);
  if (k > 0) placeFootage(C, xfAt(xf, k), needsFill(C.W, C.H, area, xf[0]));
  return xf;
}

/** pushframe.footage_in: the footage `src` moved by xf, drawn only inside rect (int px); the matte and face follow */
export function footageIn(C: Frame, src: Target, xf: FootageXf, rect: Area, fill: boolean) {
  const [s, tx, ty] = xf;
  const [x0, y0, x1, y1] = rect;
  const { W, H } = C;
  if (x1 <= x0 || y1 <= y0) return;
  const tex: Tex = { tex: src.tex, w: W, h: H };
  if (fill) {
    const bg = fillBg(C, src);
    C.quad({ tex: bg.tex, w: W, h: H }, [x1 - x0, 0, x0, 0, y1 - y0, y0], { UV: [(x1 - x0) / W, 0, x0 / W, 0, (y1 - y0) / H, y0 / H] });
    C.release(bg);
    // the footage where it reaches inside the rect
    const X0 = Math.max(x0, tx);
    const Y0 = Math.max(y0, ty);
    const X1 = Math.min(x1, tx + s * W);
    const Y1 = Math.min(y1, ty + s * H);
    if (X1 > X0 && Y1 > Y0)
      C.quad(tex, [X1 - X0, 0, X0, 0, Y1 - Y0, Y0], { UV: [(X1 - X0) / (s * W), 0, (X0 - tx) / (s * W), 0, (Y1 - Y0) / (s * H), (Y0 - ty) / (s * H)] });
  } else {
    C.quad(tex, [x1 - x0, 0, x0, 0, y1 - y0, y0], { UV: [(x1 - x0) / (s * W), 0, (x0 - tx) / (s * W), 0, (y1 - y0) / (s * H), (y0 - ty) / (s * H)] });
  }
  C.moveMatte([s, 0, tx, 0, s, ty]);
  const r = C.matte.rect;
  C.matte.rect = [Math.max(x0, r[0]), Math.max(y0, r[1]), Math.min(x1, r[2]), Math.min(y1, r[3])];
  C.fx = s * C.fx + tx;
  C.fy = s * C.fy + ty;
  C.fw *= s;
}

/** motion.split_vis: the visible rect of your pane at animation k (int px) */
export function splitVis(W: number, H: number, area: Area, k: number): Area {
  const [ax0, ay0, ax1, ay1] = area;
  const x0 = Math.trunc(ax0 * k);
  const y0 = Math.trunc(ay0 * k);
  return [x0, y0, Math.min(W, x0 + pyRound(W + (ax1 - ax0 - W) * k)), Math.min(H, y0 + pyRound(H + (ay1 - ay0 - H) * k))];
}

/** Python round (half to even) */
function pyRound(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}
