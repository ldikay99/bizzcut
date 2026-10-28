// Zoom transitions (studio/effects_pro.py: zoom-in, zoom-out, zoom-through, crash-zoom, spin-zoom) and the
// cinematic transitions / camera moves of studio/effects_cine.py (blur-dissolve, dip, luma-fade, rgb-split,
// film-burn, warp-zoom, shake-cut, speed-ramp, punch-in, handheld, pan, ken-burns).
// The virtual camera (cam_matrix / cam_move with its shutter samples) is ported exactly; effects that draw from
// numpy random fields (film-burn, rgb-split jitter) use the same shapes and timing with a different noise.
import type { Fx } from '../anim';
import { clamp, col, easeInout, easeOut, flag, num, txt } from '../anim';
import type { Mat3, Target } from '../gl';
import { mul } from '../gl';
import type { Frame, State } from '../frame';
import { register } from '../frame';
import { NpRandom, PyRandom } from '../pyrandom';
import { rotMat } from './motion';

const easeIn = (x: number) => clamp(x) ** 3;
const at = (e: Fx) => (e.o.at !== undefined && e.o.at !== null && e.o.at !== '' ? num(e, 'at', 0) - e.start : e.d / 2);

/** effects_pro._zphase: progress into the cut on each side (eased in before, eased out after) */
function zphase(C: Frame, e: Fx): [number, number] {
  const a = at(e);
  if (C.lt < a) return [easeIn(C.lt / Math.max(a, 1e-3)), -1];
  return [1 - easeOut((C.lt - a) / Math.max(e.d - a, 1e-3)), 1];
}

function zcenter(C: Frame, e: Fx): [number, number] | null {
  const tg = String(e.o.target || 'face');
  if (tg === 'point') return [(Number(e.o.x ?? 0.5) || 0) * C.W, (Number(e.o.y ?? 0.5) || 0) * C.H];
  return tg === 'center' ? [C.W / 2, C.H / 2] : null;
}

const SURROUND = `
uniform sampler2D u_src;
uniform sampler2D u_blur;
uniform mat3 u_inv;
uniform float u_sig;
void main() {
  // inside the shrunken frame: the picture; outside: its soft blurred surround, across a gaussian-softened edge
  vec2 q = (u_inv * vec3(v_px, 1.0)).xy;
  float d = max(max(-q.x, q.x - u_eng.x), max(-q.y, q.y - u_eng.y));
  float m = 1.0 - smoothstep(-2.2 * u_sig, 2.2 * u_sig, d);
  o = mix(texture(u_blur, v_uv), texture(u_src, v_uv), m);
}`;

/** effects_pro._zoomed: scale s + rotation about the face (or centre) with radial motion blur */
export function zoomed(C: Frame, s: number, rot = 0, blur = 0, center: [number, number] | null = null) {
  const { W, H } = C;
  const [cx, cy] = center ?? (C.fw > W * 0.06 ? [C.fx, C.fy] : [W / 2, H / 2]);
  const n = blur < 0.01 ? 1 : Math.trunc(Math.min(9, 3 + blur * 30));
  const mats: Mat3[] = [];
  for (let k = 0; k < n; k++) mats.push(rotMat(cx, cy, rot * (1 - (0.15 * k) / Math.max(1, n - 1)), s * (1 + (blur * k) / Math.max(1, n - 1))));
  const M = rotMat(cx, cy, rot, s);
  C.warpN(mats, M, 2);
  if (s < 1) {
    const bl = C.blurred(32, 8);
    const k = Math.trunc(W * 0.06) | 1;
    const sig = 0.3 * ((k - 1) * 0.5 - 1) + 0.8;
    const prg = C.gl.fx('surround', SURROUND);
    C.filter(prg, { u_blur: bl.tex, u_inv: invM(M), u_sig: sig });
    C.release(bl);
  }
}

function invM(M: Mat3): Mat3 {
  const [a, b, c, d, e, f] = M;
  const det = a * e - b * d || 1e-12;
  return [e / det, -b / det, (b * f - c * e) / det, -d / det, a / det, (c * d - a * f) / det];
}

register({
  name: 'zoom-in',
  draw(C, e) {
    const [p] = zphase(C, e);
    if (p > 0.005) zoomed(C, 1 + num(e, 'amount', 0.7) * p, 0, 0.12 * p * num(e, 'blur', 1.0), zcenter(C, e));
  },
});
register({
  name: 'zoom-out',
  draw(C, e) {
    const [p] = zphase(C, e);
    if (p > 0.005) zoomed(C, 1 / (1 + num(e, 'amount', 0.45) * p), 0, -0.06 * p * num(e, 'blur', 1.0), zcenter(C, e));
  },
});
register({
  name: 'zoom-through',
  draw(C, e) {
    const [p, side] = zphase(C, e);
    const a = num(e, 'amount', 0.8);
    if (p <= 0.005) return;
    if (side < 0) zoomed(C, 1 + a * p, 0, 0.14 * p, zcenter(C, e));
    else zoomed(C, 1 / (1 + 0.45 * a * p), 0, -0.07 * p, zcenter(C, e));
  },
});
register({
  name: 'crash-zoom',
  draw(C, e) {
    const [p, side] = zphase(C, e);
    const a = num(e, 'amount', 1.0);
    if (p <= 0.005) return;
    if (side < 0) zoomed(C, 1 + a * p, 0, 0.18 * p, zcenter(C, e));
    else zoomed(C, 1 + 0.12 * a * p + Math.sin(p * Math.PI) * 0.06 * a, 0, 0.05 * p, zcenter(C, e));
  },
});
register({
  name: 'spin-zoom',
  draw(C, e) {
    const [p, side] = zphase(C, e);
    const ang = num(e, 'angle', 35);
    if (p > 0.005) zoomed(C, 1 + num(e, 'amount', 0.6) * p, side < 0 ? -side * ang * p : ang * p, 0.12 * p, zcenter(C, e));
  },
});

// ---------- virtual camera (effects_cine.cam_matrix / cam_move) ----------
interface Cam {
  s?: number;
  cx?: number;
  cy?: number;
  rot?: number;
  dx?: number;
  dy?: number;
  cover?: [number, number, number];
}

export function camMatrix(W: number, H: number, c: Cam): Mat3 {
  const s = Math.max(1.0, c.s ?? 1);
  const hw = (W / 2) * (1 - 1 / s);
  const hh = (H / 2) * (1 - 1 / s);
  const cx = clamp(c.cx ?? W / 2, W / 2 - hw, W / 2 + hw);
  const cy = clamp(c.cy ?? H / 2, H / 2 - hh, H / 2 + hh);
  const rot = c.rot ?? 0;
  const dx = c.dx ?? 0;
  const dy = c.dy ?? 0;
  const [rr, mx, my] = c.cover ?? [rot, dx, dy];
  const th = (Math.min(45, Math.max(Math.abs(rr), Math.abs(rot))) * Math.PI) / 180;
  const sc = (Math.cos(th) + Math.max(W / H, H / W) * Math.sin(th)) * (1 + (2 * Math.max(Math.abs(mx), Math.abs(dx))) / W + (2 * Math.max(Math.abs(my), Math.abs(dy))) / H);
  const R = rotMat(W / 2, H / 2, rot, sc);
  const T: Mat3 = [1, 0, dx, 0, 1, dy];
  const Z: Mat3 = [s, 0, W / 2 - s * cx, 0, s, H / 2 - s * cy];
  return mul(Z, mul(T, R));
}

export function anchorWindow(W: number, H: number, s: number, px: number, py: number): [number, number] {
  s = Math.max(1.0, s);
  return [px + (W / 2 - px) / s, py + (H / 2 - py) / s];
}

function camMove(C: Frame, pf: (lt: number) => Cam, blur = 1.0, maxSamples = 7) {
  const { W, H } = C;
  const M0 = camMatrix(W, H, pf(C.lt));
  let mats: Mat3[] = [M0];
  if (blur > 0) {
    const dt = (0.5 / C.fps) * blur;
    const M1 = camMatrix(W, H, pf(C.lt - dt));
    let disp = 0;
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H / 2]]) {
      const a = [M0[0] * x + M0[1] * y + M0[2], M0[3] * x + M0[4] * y + M0[5]];
      const b = [M1[0] * x + M1[1] * y + M1[2], M1[3] * x + M1[4] * y + M1[5]];
      disp = Math.max(disp, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
    }
    disp *= 1080 / W;
    const n = Math.trunc(clamp(disp / 3.0, 0, maxSamples - 1)) + 1;
    if (n > 1) mats = [M0, ...Array.from({ length: n - 1 }, (_, k) => camMatrix(W, H, pf(C.lt - (dt * (k + 1)) / (n - 1))))];
  }
  if (mats.length === 1 && Math.abs(M0[0] - 1) < 1e-4 && Math.abs(M0[1]) < 1e-4 && Math.abs(M0[2]) < 1e-4 && Math.abs(M0[3]) < 1e-4 && Math.abs(M0[4] - 1) < 1e-4 && Math.abs(M0[5]) < 1e-4) return;
  C.warpN(mats, M0, 2);
}

function targetPoint(C: Frame, e: Fx, def = 'face'): [number, number] {
  const tg = txt(e, 'target', def);
  if (tg === 'point') return [num(e, 'x', 0.5) * C.W, num(e, 'y', 0.5) * C.H];
  if (tg === 'face' && C.fw > C.W * 0.06) return [C.fx, C.fy];
  return [C.W / 2, C.H / 2];
}

/** the target fixed at the clip's first frame (face of that frame, before any camera move) */
function anchorAt(C: Frame, e: Fx, st: State, def = 'face'): [number, number] {
  let a = st.get('anchor') as [number, number] | undefined;
  if (!a) {
    const tg = txt(e, 'target', def);
    if (tg === 'point') a = [num(e, 'x', 0.5) * C.W, num(e, 'y', 0.5) * C.H];
    else {
      const m = C.S.meta;
      const k = Math.max(0, Math.min(m.n - 1, Math.round(e.start * C.fps))) * 3;
      const fw = Math.max(m.face[k + 2] * C.W, C.W * 0.05);
      a = tg === 'face' && fw > C.W * 0.06 ? [m.face[k] * C.W, m.face[k + 1] * C.H] : [C.W / 2, C.H / 2];
    }
    st.set('anchor', a);
  }
  return a;
}

export function spring(x: number, overshoot = 0.15): number {
  if (x <= 0) return 0;
  if (overshoot < 0.005) {
    const w = 5.8;
    return 1 - (1 + w * x) * Math.exp(-w * x);
  }
  const lo = Math.log(Math.min(overshoot, 0.9));
  const z = -lo / Math.sqrt(Math.PI ** 2 + lo * lo);
  const w = Math.PI / Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * x) * (Math.cos(Math.PI * x) + ((z * w) / Math.PI) * Math.sin(Math.PI * x));
}
const easeSlow = (x: number) => {
  x = clamp(x);
  return 0.4 * x + 0.6 * x * x * (3 - 2 * x);
};
function smoothNoise(t: number, seed: number, f: number): number {
  const r = new PyRandom(seed);
  let s = 0;
  for (const [m, w] of [[1.0, 0.42], [1.73, 0.27], [2.91, 0.18], [4.37, 0.13]]) s += Math.sin(t * f * 2 * Math.PI * m + r.uniform(0, 6.283)) * w;
  return s;
}
const slowEase = (e: Fx) => ({ linear: (x: number) => clamp(x), smooth: easeSlow, inout: easeInout })[txt(e, 'ease', 'smooth')] ?? easeSlow;

register({
  name: 'punch-in',
  draw(C, e, st) {
    const { W, H } = C;
    const z = num(e, 'zoom', 1.3);
    const tIn = Math.max(0.04, num(e, 'in', 0.22));
    const o = num(e, 'overshoot', 0.18);
    const tOut = num(e, 'out', 0.0);
    const [px, py] = anchorAt(C, e, st, 'face');
    camMove(C, (lt) => {
      let k = spring(lt / tIn, o);
      if (tOut > 0 && lt > e.d - tOut) k *= easeInout((e.d - lt) / tOut);
      const s = 1 + (z - 1) * k;
      const [cx, cy] = anchorWindow(W, H, s, px, py);
      return { s, cx, cy };
    }, num(e, 'blur', 1.0));
  },
});

register({
  name: 'handheld',
  draw(C, e) {
    const u = C.W / 1080;
    const A = num(e, 'amount', 12) * u;
    const f = num(e, 'speed', 0.35);
    const R = num(e, 'rotation', 0.5);
    const seed = Math.trunc(num(e, 'seed', 2));
    const env = (lt: number) => easeInout(lt / 0.5) * easeInout((e.d - lt) / 0.5);
    camMove(C, (lt) => {
      const k = env(lt);
      return {
        dx: A * k * smoothNoise(lt, seed, f),
        dy: A * 0.8 * k * smoothNoise(lt, seed + 11, f * 0.9),
        rot: R * k * smoothNoise(lt, seed + 23, f * 0.7),
        cover: [R * k, A * k, A * 0.8 * k],
      };
    }, 0);
  },
});

register({
  name: 'pan',
  draw(C, e) {
    const { W, H } = C;
    const z = Math.max(1.02, num(e, 'zoom', 1.15));
    const amt = clamp(num(e, 'amount', 1.0));
    const d = txt(e, 'dir', 'left');
    const ez = slowEase(e);
    const hx = (W / 2) * (1 - 1 / z) * amt;
    const hy = (H / 2) * (1 - 1 / z) * amt;
    const ends: Record<string, [[number, number], [number, number]]> = {
      left: [[hx, 0], [-hx, 0]], right: [[-hx, 0], [hx, 0]], up: [[0, hy], [0, -hy]], down: [[0, -hy], [0, hy]],
    };
    const [a, b] = ends[d] ?? ends.left;
    camMove(C, (lt) => {
      const k = ez(lt / e.d);
      return { s: z, cx: W / 2 + a[0] + (b[0] - a[0]) * k, cy: H / 2 + a[1] + (b[1] - a[1]) * k };
    });
  },
});

register({
  name: 'ken-burns',
  draw(C, e, st) {
    const { W, H } = C;
    const z0 = Math.max(1.0, num(e, 'from', 1.0));
    const z1 = Math.max(1.0, num(e, 'zoom', 1.2));
    const d = txt(e, 'dir', 'in');
    const ez = slowEase(e);
    const [tx, ty] = anchorAt(C, e, st, 'face');
    let kb = st.get('kb') as [number, number] | undefined;
    if (!kb) {
      const r = new PyRandom(Math.trunc(num(e, 'seed', 5)));
      let ox = W / 2 - (tx - W / 2) * 0.6;
      let oy = H / 2 - (ty - H / 2) * 0.6;
      if (Math.abs(tx - W / 2) < W * 0.05 && Math.abs(ty - H / 2) < H * 0.05) {
        // random.choice((-1, 1)): CPython picks with _randbelow(2) = one 32-bit draw >> 31
        const sign = pyChoice2(r) ? 1 : -1;
        ox = W / 2 + sign * W * 0.15;
        oy = H / 2 + r.uniform(-0.1, 0.1) * H;
      }
      st.set('kb', (kb = [ox, oy]));
    }
    const [ox, oy] = kb;
    const [[sa, xa, ya], [sb, xb, yb]] = d !== 'out' ? [[z0, ox, oy], [z1, tx, ty]] : [[z1, tx, ty], [z0, ox, oy]];
    camMove(C, (lt) => {
      const k = ez(lt / e.d);
      return { s: sa + (sb - sa) * k, cx: xa + (xb - xa) * k, cy: ya + (yb - ya) * k };
    });
  },
});

/** random.choice of a 2-tuple: _randbelow(2) -> getrandbits(1) = top bit of one 32-bit output */
function pyChoice2(r: PyRandom): boolean {
  return (r as unknown as { genrand(): number }).genrand() >>> 31 === 1;
}

register({
  name: 'shake-cut',
  draw(C, e, st) {
    const a0 = at(e);
    const { W, H } = C;
    const u = W / 1080;
    const amt = num(e, 'amount', 1.0);
    const rot = num(e, 'rotation', 1.6);
    const r = new PyRandom(Math.trunc(num(e, 'seed', 3)));
    const ph = [r.uniform(0, 6.283), r.uniform(0, 6.283), r.uniform(0, 6.283)];
    const [px, py] = C.lt < a0 ? anchorAt(C, e, st, 'face') : targetPoint(C, e, 'face');
    const decay = num(e, 'decay', 9.0);
    camMove(C, (lt) => {
      const t = lt - a0;
      if (t < 0) {
        const s = 1 + 0.045 * amt * easeIn(lt / Math.max(a0, 1e-3));
        const [cx, cy] = anchorWindow(W, H, s, px, py);
        return { s, cx, cy };
      }
      const dec = Math.exp(-t * decay);
      const A = 30 * u * amt * dec;
      const Rr = rot * amt * dec;
      const s = 1 + 0.07 * amt * Math.exp(-t * 14);
      const [cx, cy] = anchorWindow(W, H, s, px, py);
      const ramp = 1 - Math.exp(-t * 60);
      return {
        s, cx, cy,
        dx: A * Math.sin(2 * Math.PI * 7.5 * t + ph[0]) * ramp,
        dy: A * 0.8 * Math.sin(2 * Math.PI * 9.3 * t + ph[1]) * ramp,
        rot: Rr * Math.sin(2 * Math.PI * 6.1 * t + ph[2]),
        cover: [Rr, A, A * 0.8],
      };
    }, num(e, 'blur', 1.0));
  },
});

// ---------- transitions on two pictures ----------
function abPics(C: Frame, e: Fx): { p: number; A: Target | null; B: Target | null; own: Target } {
  const a = at(e);
  const cut = Math.round((e.start + a) * C.fps);
  const own = C.snapshot();
  if (C.lt < a) return { p: clamp((0.5 * C.lt) / Math.max(a, 1e-3)), A: own, B: C.S.cutFrame(cut), own };
  return { p: clamp(0.5 + (0.5 * (C.lt - a)) / Math.max(e.d - a, 1e-3)), A: C.S.cutFrame(cut - 1), B: own, own };
}

const SQ = `uniform sampler2D u_a; uniform sampler2D u_b; uniform float u_q; uniform int i_sq;
void main() { vec4 c = mix(texture(u_a, v_uv), texture(u_b, v_uv), u_q); o = i_sq == 1 ? vec4(c.rgb * c.rgb, 1.0) : c; }`;
const UNSQ = `uniform sampler2D u_src; uniform sampler2D u_bl; uniform float u_w;
void main() { vec3 s = texture(u_src, v_uv).rgb; vec3 b = sqrt(max(texture(u_bl, v_uv).rgb, 0.0)); o = vec4(mix(s, b, u_w), 1.0); }`;

register({
  name: 'blur-dissolve',
  draw(C, e) {
    const { p, A, B, own } = abPics(C, e);
    if (!A || !B) {
      C.release(own);
      C.S.pending('transition frame');
      return;
    }
    const q = easeInout((p - 0.12) / 0.76);
    const r = num(e, 'amount', 1.0) * 0.032 * C.W * Math.sin(Math.PI * p) ** 1.3;
    C.filter(C.gl.fx('bdmix', SQ), { u_a: A.tex, u_b: B.tex, u_q: q, i_sq: 0 });
    if (r >= 0.5) {
      // lens defocus in squared light (a disc of radius r ~ a gaussian of r / 2), cross-faded in while r is small
      const sq = C.gl.target(C.rw, C.rh);
      C.gl.bindTarget(sq);
      C.gl.draw(C.gl.fx('bdmix', SQ), { u_a: C.cur!.tex, u_b: C.cur!.tex, u_q: 0, i_sq: 1 });
      const bl = C.blurred(r * 0.5, 4, sq);
      C.release(sq);
      const qd = Math.max(1, Math.round(C.W / 270));
      C.filter(C.gl.fx('unsq', UNSQ), { u_bl: bl.tex, u_w: clamp((r - 0.5) / (1.5 * qd)) });
      C.release(bl);
    }
    C.release(own);
  },
});

const DIP = `uniform sampler2D u_src; uniform vec3 u_c; uniform float u_k; uniform int i_white;
void main() {
  vec3 s = texture(u_src, v_uv).rgb;
  float l = dot(s, vec3(0.299, 0.587, 0.114));
  float w;
  if (i_white == 1) { w = 0.45 * u_k * l + 0.95 * u_k; s = min(s * (1.0 + 0.8 * u_k), 1.0); }
  else w = -0.45 * u_k * l + 1.4 * u_k;
  w = clamp(w, 0.0, 1.0);
  o = vec4(u_c * w + s * (1.0 - w), 1.0);
}`;

register({
  name: 'dip',
  draw(C, e) {
    const a0 = at(e);
    const hh = Math.max(0, num(e, 'hold', 0)) / 2;
    const A0 = Math.max(1e-3, a0 - hh);
    const A1 = Math.max(1e-3, e.d - a0 - hh);
    let k: number;
    if (C.lt < a0 - hh) k = easeInout(C.lt / A0);
    else if (C.lt <= a0 + hh) k = 1;
    else k = 1 - easeInout((C.lt - a0 - hh) / A1);
    if (k <= 0.002) return;
    const cc = col(e, 'color', [0, 0, 0]).map((v) => v / 255);
    C.filter(C.gl.fx('dip', DIP), { u_c: cc, u_k: k, i_white: (cc[0] + cc[1] + cc[2]) / 3 > 0.5 ? 1 : 0 });
  },
});

const LUMA = `uniform sampler2D u_a; uniform sampler2D u_eq; uniform int i_inv;
void main() {
  float g = dot(texture(u_a, v_uv).rgb, vec3(0.299, 0.587, 0.114));
  float k = floor(clamp(g, 0.0, 1.0) * 255.0 + 0.5);
  float v = texelFetch(u_eq, ivec2(int(k), 0), 0).r;
  o = vec4(i_inv == 1 ? 1.0 - v : v, 0.0, 0.0, 1.0);
}`;
const LUMAMIX = `uniform sampler2D u_a; uniform sampler2D u_b; uniform sampler2D u_g; uniform float u_thr, u_soft;
void main() {
  float g = texture(u_g, v_uv).r;
  float m = clamp((g - u_thr) / u_soft + 0.5, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  o = mix(texture(u_a, v_uv), texture(u_b, v_uv), m);
}`;

register({
  name: 'luma-fade',
  draw(C, e) {
    const { p, A, B, own } = abPics(C, e);
    if (!A || !B) {
      C.release(own);
      C.S.pending('transition frame');
      return;
    }
    const gl = C.gl;
    const soft = Math.max(0.04, num(e, 'soft', 0.35));
    // histogram equalisation of A's grey (cv2.equalizeHist) from a small read-back
    const q = Math.max(1, Math.round(C.W / 270));
    const sw = Math.max(8, Math.trunc(C.W / q));
    const sh = Math.max(8, Math.trunc(C.H / q));
    const small = gl.target(sw, sh);
    gl.bindTarget(small);
    gl.draw(gl.p.warp, { u_src: A.tex, u_inv: [1, 0, 0, 0, 1, 0], u_border: 1 });
    const px = gl.read(small);
    const hist = new Float64Array(256);
    for (let i = 0; i < px.length; i += 4) hist[Math.round(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114)]++;
    const lut = new Uint8Array(256);
    const total = sw * sh;
    let first = 0;
    while (first < 255 && hist[first] === 0) first++;
    let cum = 0;
    const scale = 255 / Math.max(1, total - hist[first]);
    for (let i = 0; i < 256; i++) {
      cum += hist[i];
      lut[i] = Math.max(0, Math.min(255, Math.round((cum - hist[first]) * scale)));
    }
    const eq = gl.texFromPixels(256, 1, lut, 'r8');
    const g = gl.target(sw, sh, 'r8');
    gl.bindTarget(g);
    gl.draw(gl.fx('lumaeq', LUMA), { u_a: small.tex, u_eq: eq, i_inv: flag(e, 'invert', false) ? 1 : 0 });
    const gb = C.blurred(Math.max(1.0, (C.W / q) * 0.02) * q, q, g);
    const thr = 1 + soft - (1 + 2 * soft) * easeInout(p);
    C.filter(gl.fx('lumamix', LUMAMIX), { u_a: A.tex, u_b: B.tex, u_g: gb.tex, u_thr: thr, u_soft: soft });
    gl.deleteTex(eq);
    gl.release(small);
    gl.release(g);
    C.release(gb);
    C.release(own);
  },
});

const RGBSPLIT = `uniform sampler2D u_src; uniform mat3 u_r; uniform mat3 u_g; uniform mat3 u_b; uniform float u_k; uniform float u_gain;
float tap(mat3 M, vec2 px, int ch) { return texture(u_src, reflectPx((M * vec3(px, 1.0)).xy) / u_eng)[ch]; }
void main() {
  int k = int(u_k);
  float r = 0.0, b = 0.0;
  if (k > 2) {
    for (int i = 0; i < 48; i++) {
      if (i >= k) break;
      float off = float(i) - float(k - 1) * 0.5;
      r += tap(u_r, v_px + vec2(off, 0.0), 0);
      b += tap(u_b, v_px + vec2(off, 0.0), 2);
    }
    r /= float(k); b /= float(k);
  } else { r = tap(u_r, v_px, 0); b = tap(u_b, v_px, 2); }
  float g = tap(u_g, v_px, 1);
  o = vec4(clamp(vec3(r, g, b) * u_gain, 0.0, 1.0), 1.0);
}`;

register({
  name: 'rgb-split',
  draw(C, e) {
    const [p, side] = zphase(C, e);
    if (p < 0.01) return;
    const { W, H } = C;
    const u = W / 1080;
    const amt = num(e, 'amount', 1.0);
    const rng = new NpRandom(C.i * 7919 + 3);
    const jitter = flag(e, 'jitter', true);
    const jit = jitter ? 0.7 + 0.6 * rng.random() : 1.0;
    const sh = 34 * u * amt * p * jit;
    const vy = jitter ? (rng.random() - 0.5) * 6 * u * amt * p : 0;
    const [px, py] = targetPoint(C, e, 'center');
    const s = 1 + 0.05 * amt * p;
    const [cx, cy] = anchorWindow(W, H, s, px, py);
    const mats = [0, 1, 2].map((j) => {
      const d = j === 0 ? [sh, vy] : j === 2 ? [-sh, -vy] : [0, 0];
      return invM(camMatrix(W, H, { s: s * (1 + 0.012 * amt * p * (1 - j)), cx, cy, rot: 0, dx: d[0], dy: d[1], cover: [0, sh, Math.abs(vy)] }));
    });
    const k = Math.trunc(sh * 0.7) | 1;
    const gain = side > 0 && p > 0.6 ? 1 + (0.12 * (p - 0.6)) / 0.4 : 1;
    C.filter(C.gl.fx('rgbsplit', RGBSPLIT), { u_r: mats[0], u_g: mats[1], u_b: mats[2], u_k: Math.min(48, (k * C.rw) / W), u_gain: gain });
    C.moveMatte(camMatrix(W, H, { s: s * (1 + 0.012 * amt * p), cx, cy, dx: sh, dy: vy, cover: [0, sh, Math.abs(vy)] }));
  },
});

const BURNS: Record<string, [number, [number, number, number]][]> = {
  warm: [[0.0, [0.35, 0.02, 0.0]], [0.3, [0.95, 0.22, 0.02]], [0.6, [1.0, 0.62, 0.18]], [0.85, [1.0, 0.9, 0.62]], [1.0, [1.0, 0.98, 0.92]]],
  red: [[0.0, [0.3, 0.0, 0.02]], [0.35, [0.9, 0.08, 0.05]], [0.7, [1.0, 0.45, 0.25]], [1.0, [1.0, 0.92, 0.85]]],
  gold: [[0.0, [0.3, 0.12, 0.0]], [0.35, [0.95, 0.55, 0.1]], [0.7, [1.0, 0.85, 0.45]], [1.0, [1.0, 0.98, 0.9]]],
  cool: [[0.0, [0.0, 0.05, 0.3]], [0.35, [0.1, 0.4, 0.95]], [0.7, [0.5, 0.85, 1.0]], [1.0, [0.92, 0.98, 1.0]]],
  magenta: [[0.0, [0.25, 0.0, 0.2]], [0.35, [0.9, 0.1, 0.55]], [0.7, [1.0, 0.55, 0.65]], [1.0, [1.0, 0.94, 0.95]]],
};
const ORIGINS: Record<string, [number, number]> = {
  left: [-0.1, 0.35], right: [1.1, 0.4], top: [0.55, -0.08], bottom: [0.45, 1.08], center: [0.5, 0.45],
  'top-left': [-0.05, 0.05], 'top-right': [1.05, 0.08], 'bottom-left': [-0.05, 0.92], 'bottom-right': [1.05, 0.95],
};

/** cv2.BORDER_REFLECT_101 index (any distance) */
function reflect101(p: number, n: number): number {
  if (n === 1) return 0;
  while (p < 0 || p >= n) p = p < 0 ? -p : 2 * n - 2 - p;
  return p;
}

/** cv2.GaussianBlur(a, (0, 0), sigma) on a float32 h x w field: kernel cvRound(8 sigma + 1) | 1, BORDER_REFLECT_101 */
export function gaussBlur(a: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const ks = Math.round(sigma * 8 + 1) | 1;
  const r = (ks - 1) / 2;
  const k = new Float64Array(ks);
  let sum = 0;
  for (let i = 0; i < ks; i++) sum += k[i] = Math.exp(-((i - r) ** 2) / (2 * sigma * sigma));
  for (let i = 0; i < ks; i++) k[i] = Math.fround(k[i] / sum);
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const xi = Array.from({ length: w + 2 * r }, (_, q) => reflect101(q - r, w));
  const yi = Array.from({ length: h + 2 * r }, (_, q) => reflect101(q - r, h));
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let q = 0; q < ks; q++) acc += k[q] * a[row + xi[x + q]];
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let q = 0; q < ks; q++) acc += k[q] * tmp[yi[y + q] * w + x];
      out[y * w + x] = acc;
    }
  return out;
}

/** effects_cine._fbm: smooth value noise in 0..1, the sum of normalised blurred float32 random fields */
export function fbm(h: number, w: number, seed: number, scales = [0.5, 0.25, 0.12]): Float32Array {
  const rng = new NpRandom(seed);
  const acc = new Float32Array(h * w);
  let tot = 0;
  scales.forEach((sc, j) => {
    const n0 = new Float32Array(h * w);
    for (let q = 0; q < n0.length; q++) n0[q] = rng.random32();
    const n = gaussBlur(n0, w, h, Math.max(1.0, sc * Math.min(h, w) * 0.5));
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of n) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const d = Math.max(1e-6, hi - lo);
    for (let q = 0; q < n.length; q++) acc[q] += ((n[q] - lo) / d) * 0.5 ** j;
    tot += 0.5 ** j;
  });
  for (let q = 0; q < acc.length; q++) acc[q] /= tot;
  return acc;
}

/** a 0..1 field as an RGBA8 texture, 16 bits in red (high) and green (low) */
function fieldTex(C: Frame, f: Float32Array, w: number, h: number): WebGLTexture {
  const px = new Uint8Array(w * h * 4);
  for (let q = 0; q < f.length; q++) {
    const v = Math.round(Math.min(1, Math.max(0, f[q])) * 65535);
    px[4 * q] = v >> 8;
    px[4 * q + 1] = v & 255;
    px[4 * q + 3] = 255;
  }
  return C.gl.texFromPixels(w, h, px);
}

// the burn light at the work size (w x h = W/8 x H/8): rgb = L * 0.9 (the flicker can take it past 1), a = its luma * 0.9
const BURN_LOW = `uniform sampler2D u_n; uniform sampler2D u_n2; uniform vec2 u_wh; uniform vec2 u_nwh; uniform vec2 u_o;
uniform float u_g, u_amt, u_flick, u_dmax; uniform vec2 u_shift;
uniform vec4 u_st[5]; uniform vec3 u_sc[5]; uniform int i_n;
float fld(sampler2D t, ivec2 p) { vec4 c = texelFetch(t, p, 0); return (floor(c.r * 255.0 + 0.5) * 256.0 + floor(c.g * 255.0 + 0.5)) / 65535.0; }
int r101(int p, int n) { for (int k = 0; k < 4; k++) { if (p < 0) p = -p; else if (p >= n) p = 2 * n - 2 - p; } return clamp(p, 0, n - 1); }
vec3 ramp(float x) {
  vec3 c = u_sc[0];
  for (int i = 1; i < 5; i++) { if (i >= i_n) break; float a = u_st[i - 1].x, b = u_st[i].x;
    if (x >= a) c = mix(u_sc[i - 1], u_sc[i], clamp((x - a) / max(b - a, 1e-6), 0.0, 1.0)); }
  return c;
}
void main() {
  vec2 p = floor(v_uv * u_wh);
  // cv2.warpAffine (INTER_LINEAR in 1/32 px steps, BORDER_REFLECT_101) of the big field by the creeping shift
  vec2 q = floor((p + u_shift) * 32.0 + 0.5) / 32.0;
  vec2 i0 = floor(q);
  vec2 f = q - i0;
  int nw = int(u_nwh.x), nh = int(u_nwh.y);
  int x0 = r101(int(i0.x), nw), x1 = r101(int(i0.x) + 1, nw), y0 = r101(int(i0.y), nh), y1 = r101(int(i0.y) + 1, nh);
  float n = mix(mix(fld(u_n, ivec2(x0, y0)), fld(u_n, ivec2(x1, y0)), f.x), mix(fld(u_n, ivec2(x0, y1)), fld(u_n, ivec2(x1, y1)), f.x), f.y);
  float n2 = fld(u_n2, ivec2(p));
  float D = sqrt(pow((p.x / u_wh.x - u_o.x) * u_eng.x / u_eng.y, 2.0) + pow(p.y / u_wh.y - u_o.y, 2.0)) / u_dmax;
  float front = u_g * 1.42 - 0.12;
  float shape = front - D - 0.42 * (n - 0.5) - 0.12 * (n2 - 0.5);
  float x = clamp(shape / 0.32, 0.0, 1.0);
  float inten = x * x * (3.0 - 2.0 * x) * (0.85 + 0.15 * n2);
  float heat = pow(clamp(shape / 0.75, 0.0, 1.0), 0.8) * inten;
  vec3 L = ramp(heat) * inten * min(1.0, u_amt) * u_flick;
  o = vec4(L * 0.9, dot(L, vec3(0.299, 0.587, 0.114)) * 0.9);
}`;

// full size: L by cv2 INTER_CUBIC (a = -0.75), the gain by INTER_LINEAR, the film over-exposed then the light screened on
const BURN = `uniform sampler2D u_src; uniform sampler2D u_low; uniform vec2 u_wh;
vec4 cubicW(float t) {
  float a = -0.75;
  float x0 = t + 1.0, x1 = t, x2 = 1.0 - t;
  vec4 w;
  w.x = ((a * x0 - 5.0 * a) * x0 + 8.0 * a) * x0 - 4.0 * a;
  w.y = ((a + 2.0) * x1 - (a + 3.0)) * x1 * x1 + 1.0;
  w.z = ((a + 2.0) * x2 - (a + 3.0)) * x2 * x2 + 1.0;
  w.w = 1.0 - w.x - w.y - w.z;
  return w;
}
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 sp = v_px * u_wh / u_eng - 0.5;
  vec2 i = floor(sp);
  vec2 f = sp - i;
  vec4 wx = cubicW(f.x);
  vec4 wy = cubicW(f.y);
  vec3 L = vec3(0.0);
  for (int y = 0; y < 4; y++) {
    vec3 row = vec3(0.0);
    for (int x = 0; x < 4; x++) {
      ivec2 c = ivec2(clamp(i + vec2(float(x) - 1.0, float(y) - 1.0), vec2(0.0), u_wh - 1.0));
      row += texelFetch(u_low, c, 0).rgb * wx[x];
    }
    L += row * wy[y];
  }
  L = clamp(L / 0.9, 0.0, 1.0);
  float gain = texture(u_low, clamp(v_px * u_wh / u_eng, vec2(0.5), u_wh - 0.5) / u_wh).a + 1.0;
  vec3 img = min(s.rgb * gain, 1.0);
  o = vec4(img + L - img * L, s.a);
}`;

register({
  name: 'film-burn',
  draw(C, e, st) {
    const a0 = at(e);
    const amt = num(e, 'amount', 1.0);
    const sig = Math.max(0.06, (C.lt < a0 ? a0 : e.d - a0) * 0.62);
    const g = Math.exp(-(((C.lt - a0) / sig) ** 2)) * clamp(C.lt / 0.04) * clamp((e.d - C.lt) / 0.04);
    if (g * amt < 0.01) return;
    const { W, H } = C;
    const w = Math.max(16, Math.trunc(W / 8));
    const h = Math.max(16, Math.trunc(H / 8));
    const seed = Math.trunc(num(e, 'seed', 7));
    let burn = st.get('burn') as { org: [number, number]; n: WebGLTexture; n2: WebGLTexture; dmax: number } | undefined;
    if (!burn) {
      let o = txt(e, 'origin', 'auto');
      if (!(o in ORIGINS)) {
        const opts = ['left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];
        o = opts[pyRandbelow(new PyRandom(seed), opts.length)];
      }
      const org = ORIGINS[o];
      // D /= D.max(): the distance field is convex, its maximum is at a corner of the work grid
      let dmax = 0;
      for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) dmax = Math.max(dmax, Math.hypot(((x / w - org[0]) * W) / H, y / h - org[1]));
      burn = { org, n: fieldTex(C, fbm(h + 24, w + 24, seed), w + 24, h + 24), n2: fieldTex(C, fbm(h, w, seed + 1, [0.08, 0.04]), w, h), dmax };
      st.set('burn', burn);
      // the compositor frees { tex3 } entries with the clip state
      st.set('burn:n', { tex3: burn.n });
      st.set('burn:n2', { tex3: burn.n2 });
    }
    const prog = C.lt / Math.max(e.d, 1e-3);
    const stops = BURNS[txt(e, 'style', 'warm')] ?? BURNS.warm;
    const gl = C.gl;
    const low = gl.fx('burn-low', BURN_LOW);
    gl.gl.useProgram(low);
    const st4 = new Float32Array(20);
    const sc3 = new Float32Array(15);
    stops.forEach(([x, c], i) => {
      st4[i * 4] = x;
      sc3.set(c, i * 3);
    });
    gl.gl.uniform4fv(gl.gl.getUniformLocation(low, 'u_st'), st4);
    gl.gl.uniform3fv(gl.gl.getUniformLocation(low, 'u_sc'), sc3);
    const L = gl.target(w, h);
    gl.bindTarget(L);
    gl.draw(low, {
      u_n: burn.n, u_n2: burn.n2, u_wh: [w, h], u_nwh: [w + 24, h + 24], u_o: burn.org, u_g: g, u_amt: amt,
      u_flick: 1 + 0.05 * Math.sin(C.t * 47), u_dmax: burn.dmax, u_shift: [12 + 10 * Math.sin(prog * 2.1), 12 - 9 * prog], i_n: stops.length,
    });
    C.filter(gl.fx('burn', BURN), { u_low: L.tex, u_wh: [w, h] });
    gl.release(L);
  },
});

/** random.choice on n items: _randbelow(n) with getrandbits(k) rejection sampling */
function pyRandbelow(r: PyRandom, n: number): number {
  const k = Math.ceil(Math.log2(n + 1e-9)) || 1;
  const gen = r as unknown as { genrand(): number };
  for (;;) {
    const v = gen.genrand() >>> (32 - k);
    if (v < n) return v;
  }
}

const WARP = `uniform sampler2D u_src; uniform vec2 u_c; uniform float u_R; uniform vec4 u_sk[3]; uniform int i_n;
void main() {
  vec4 acc = vec4(0.0);
  vec2 d = v_px - u_c;
  float r2 = dot(d, d) / (u_R * u_R);
  for (int j = 0; j < 3; j++) {
    if (j >= i_n) break;
    float f = (1.0 - u_sk[j].y * (1.0 - r2)) / u_sk[j].x;
    acc += texture(u_src, reflectPx(u_c + d * f) / u_eng);
  }
  o = acc / float(i_n);
}`;

register({
  name: 'warp-zoom',
  draw(C, e) {
    const [p] = zphase(C, e);
    if (p < 0.01) return;
    const a = num(e, 'amount', 0.5);
    const k = clamp(num(e, 'warp', 0.45) * p, 0, 0.8);
    const s = 1 + a * p;
    const [cx, cy] = targetPoint(C, e, 'center');
    const { W, H } = C;
    const samples: [number, number][] = [[s, k], ...(p > 0.25 ? ([[s * (1 - 0.05 * p), k * 0.9], [s * (1 - 0.1 * p), k * 0.8]] as [number, number][]) : [])];
    const R = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
    const prg = C.gl.fx('warpzoom', WARP);
    const gl = C.gl.gl;
    C.materialize();
    gl.useProgram(prg);
    gl.uniform4fv(gl.getUniformLocation(prg, 'u_sk'), new Float32Array(samples.flatMap(([x, y]) => [x, y, 0, 0]).concat(new Array((3 - samples.length) * 4).fill(0))));
    C.filter(prg, { u_c: [cx, cy], u_R: R, i_n: samples.length });
    // the matte follows the centre's magnification (the bulge itself is not affine)
    const z = s / (1 - k);
    C.moveMatte([z, 0, cx - z * cx, 0, z, cy - z * cy]);
    C.fx = cx + (C.fx - cx) * z;
    C.fy = cy + (C.fy - cy) * z;
    C.fw *= z;
  },
});

// ---------- speed ramp (frame blending of the cut, then a lean of the camera) ----------
function ramp(u: number, a: number): [number, number] {
  return [u + a * u * u * (u - 1), 1 + a * (3 * u * u - 2 * u)];
}

const BLEND = `uniform sampler2D u_a; uniform sampler2D u_b; uniform float u_w; uniform int i_first;
void main() { vec4 b = texture(u_b, v_uv); o = i_first == 1 ? b * u_w : texture(u_a, v_uv) + b * u_w; }`;

register({
  name: 'speed-ramp',
  draw(C, e, st) {
    const fps = C.fps;
    const a = Math.min(2.85, 2.7 * num(e, 'amount', 0.8));
    const ci = Math.round((e.start + at(e)) * fps);
    const a0 = (ci - 0.5) / fps - e.start;
    const i0 = e.start * fps;
    const i1 = e.end * fps;
    let f: number;
    let sp: number;
    let lo: number;
    let hi: number;
    if (C.lt < a0) {
      const [g, v] = ramp(clamp(C.lt / Math.max(a0, 1e-3)), a);
      lo = Math.ceil(i0 - 1e-6);
      hi = ci - 1;
      f = i0 + (hi - i0) * g;
      sp = ((hi - i0) / Math.max(1, a0 * fps)) * v;
    } else {
      const [g, v] = ramp(clamp(1 - (C.lt - a0) / Math.max(e.d - a0, 1e-3)), a);
      lo = ci;
      hi = Math.ceil(i1) - 1;
      f = ci + (i1 - 1 - ci) * (1 - g);
      sp = ((i1 - 1 - ci) / Math.max(1, (e.d - a0) * fps)) * v;
    }
    const cur = C.i;
    const span = 0.5 * sp;
    if (!(Math.abs(f - cur) < 0.05 && span < 0.6)) {
      const n = Math.trunc(clamp(Math.ceil(span), 1, 4)) + (span >= 0.6 ? 1 : 0);
      const ts = n > 1 ? Array.from({ length: n }, (_, j) => f - (span * (n - 1 - j)) / Math.max(1, n - 1)) : [f];
      const taps: [number, number][] = [];
      for (let t of ts) {
        t = clamp(t, lo, hi);
        const b0 = Math.floor(t);
        const fr = t - b0;
        for (const [idx, wt] of [[b0, 1 - fr], [b0 + 1, fr]] as [number, number][]) if (wt >= 0.02 && idx <= hi) taps.push([idx, wt]);
      }
      const frames = taps.map(([idx]) => (idx === cur ? null : C.S.cutFrame(idx)));
      if (frames.some((x, j) => x === null && taps[j][0] !== cur)) C.S.pending('speed-ramp frames');
      else if (taps.length) {
        const own = C.snapshot();
        const wsum = taps.reduce((s, [, w]) => s + w, 0);
        const gl = C.gl;
        let acc = gl.target(C.rw, C.rh);
        taps.forEach(([, w], j) => {
          const src = frames[j] ?? own;
          const next = gl.target(C.rw, C.rh);
          gl.bindTarget(next);
          gl.draw(gl.fx('blend', BLEND), { u_a: acc.tex, u_b: src.tex, u_w: w / wsum, i_first: j === 0 ? 1 : 0 });
          gl.release(acc);
          acc = next;
        });
        C.setPicture(acc);
        gl.release(acc);
        C.release(own);
      }
    }
    void st;
    const z = num(e, 'zoom', 0.06);
    if (z > 0) {
      const { W, H } = C;
      const [px, py] = anchorAt(C, e, st, 'center');
      camMove(C, (lt) => {
        let vv: number;
        let k: number;
        if (lt < a0) {
          vv = ramp(clamp(lt / Math.max(a0, 1e-3)), a)[1];
          k = easeIn(lt / Math.max(a0, 1e-3));
        } else {
          vv = ramp(clamp(1 - (lt - a0) / Math.max(e.d - a0, 1e-3)), a)[1];
          k = 1 - easeOut((lt - a0) / Math.max(e.d - a0, 1e-3));
        }
        const s = 1 + z * k * clamp(vv / (1 + a));
        const [cx, cy] = anchorWindow(W, H, s, px, py);
        return { s, cx, cy };
      }, 1.5, 4);
    }
  },
});
