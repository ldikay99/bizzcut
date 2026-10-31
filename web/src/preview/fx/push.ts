// Push framing in the live preview (studio/pushframe.py push / footage_in): the footage framed on the person inside
// the area a push / split layout leaves it (maths: model/pushFrame.ts).
import type { Fx } from '../anim';
import type { Target } from '../gl';
import type { Frame, MatteState, State, Tex } from '../frame';
import { apply, inv, mul } from '../gl';
import { shotAt } from '../media';
import type { Area, FootageXf, HeadStats } from '../../model/pushFrame';
import { POP_BAND, POP_HI, POP_LO, POP_W0, POP_W1, check, fit, frameParams, needsFill, popRise, rebase, stats, windowFaces, xfAt } from '../../model/pushFrame';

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
export function settled(C: Frame, e: Fx, st: State, area: Area, extra?: { ref?: Area }): FootageXf {
  const [x, y, z] = frameParams(e.o, e.name);
  const pop = popRise(e.o, area, C.W, C.H);
  const xf = fit(C.W, C.H, area, headStats(C, e, st), x, y, z, pop);
  C.pushed?.set(e.id, { area, xf, problem: check(C.W, C.H, area, xf, [C.fx, C.fy, C.fw], pop), ...(extra?.ref ? { ref: extra.ref } : {}) });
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

/** pushframe.push: frame the footage into `area` at animation k; returns the settled transform. With pop-out the moved
 *  footage and matte are kept for popDraw (call it once the panel is drawn) */
export function pushInto(C: Frame, e: Fx, st: State, area: Area, k: number): FootageXf {
  const xf = settled(C, e, st, area);
  if (k > 0) placeFootage(C, xfAt(xf, k), needsFill(C.W, C.H, area, xf[0]));
  dropPop(C, st);
  if (popRise(e.o, area, C.W, C.H) > 0 && k > 0) {
    st.set('_pop', { fg: C.snapshot(), xf: [1, 0, 0], matte: copyMatte(C.matte), face: [C.fx, C.fy, C.fw], y1: popEdge(C, area[1] * k), k } satisfies Pop);
  }
  return xf;
}

// ---------- pop-out: the top of the head over the panel (pushframe.pop_layer / pop_take / pop_draw) ----------
interface Pop {
  /** the footage; drawn moved by xf (s, tx, ty) */
  fg: Target;
  xf: FootageXf;
  /** the matte as it was over the moved footage */
  matte: MatteState;
  face: [number, number, number];
  /** rows above this (engine px) get the head */
  y1: number;
  k: number;
}

const copyMatte = (m: MatteState): MatteState => ({ M: [...m.M] as MatteState['M'], rect: [...m.rect] as MatteState['rect'], gain: m.gain, wrap: [...m.wrap] as MatteState['wrap'] });

/** pop_take: the rows over the panel edge `edge` (px) plus the divider band */
export function popEdge(C: Frame, edge: number): number {
  return Math.trunc(Math.min(C.H, Math.max(0, Math.ceil(edge + (POP_BAND * C.W) / 1080))));
}

/** a matte state moved by the footage transform (Frame.moveMatte without the clip to a pane) */
export function movedMatte(m: MatteState, xf: FootageXf): MatteState {
  const [s, tx, ty] = xf;
  const F: [number, number, number, number, number, number] = [s, 0, tx, 0, s, ty];
  const [a, b, c, d] = m.rect;
  const p = [apply(F, a, b), apply(F, c, b), apply(F, a, d), apply(F, c, d)];
  return {
    M: mul(m.M, inv(F)),
    rect: [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))],
    gain: m.gain,
    wrap: [...m.wrap] as MatteState['wrap'],
  };
}

const POP = `
uniform sampler2D u_src;
uniform sampler2D u_fg;
uniform vec3 u_xf;      // the footage moved by (s, tx, ty)
uniform float u_y1;
uniform vec3 u_head;    // face x, face width, k
void main() {
  vec4 s = texture(u_src, v_uv);
  if (v_px.y >= u_y1) { o = s; return; }
  float a = smoothstep(${POP_LO.toFixed(3)}, ${POP_HI.toFixed(3)}, matteAt(v_px));
  float fw = max(1.0, u_head.y);
  a *= 1.0 - smoothstep(${POP_W0.toFixed(3)} * fw, ${POP_W1.toFixed(3)} * fw, abs(v_px.x - u_head.x));
  a *= u_head.z;
  vec2 q = (v_px - u_xf.yz) / u_xf.x;
  vec3 f = texture(u_fg, q / u_eng).rgb;
  o = vec4(s.rgb * (1.0 - a) + f * a, s.a);
}`;

/** pushframe.pop_layer: the person of `fg` (moved by xf) cut out by `matte` over cur, rows above y1, around the head */
export function popLayer(C: Frame, fg: Target, xf: FootageXf, matte: MatteState, face: [number, number, number], y1: number, k: number) {
  if (y1 <= 0 || k <= 0.002) return;
  const keep = C.matte;
  C.matte = matte;
  C.filter(C.gl.fx('popout', POP), { u_fg: fg.tex, u_xf: xf, u_y1: y1, u_head: [face[0], face[2], k] }, true);
  C.matte = keep;
}

/** pushframe.pop_draw: after the panel is drawn, the head over it (nothing without pop-out) */
export function popDraw(C: Frame, st: State) {
  const p = st.get('_pop') as Pop | undefined;
  if (!p) return;
  st.delete('_pop');
  popLayer(C, p.fg, p.xf, p.matte, p.face, p.y1, p.k);
  C.release(p.fg);
}

function dropPop(C: Frame, st: State) {
  const p = st.get('_pop') as Pop | undefined;
  if (!p) return;
  st.delete('_pop');
  C.release(p.fg);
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
