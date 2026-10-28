// Group A ports: vendor/fx.py fx_moody (fx.grade + fx.vignette), studio/motion.py fx_glitch, vendor/fx.py
// fx_dot_reveal. The colour filters (adjust, curves, split-tone, ...) live in grade.ts.
import type { Fx } from '../anim';
import { clamp, easeInout, flag, num, rgb } from '../anim';
import type { Frame, State } from '../frame';
import { register } from '../frame';
import { PyRandom } from '../pyrandom';

const ramp = (C: Frame, e: Fx, tIn: number, tOut: number) => clamp(C.lt / tIn) * (tOut ? clamp((e.d - C.lt) / tOut) : 1);
const alphaOf = (c: readonly number[]) => (c.length === 4 ? c[3] : 255);

// numpy.random.default_rng(seed).random(n): SeedSequence -> PCG64 (XSL-RR) -> 53-bit doubles, bit-exact
const mul32 = (a: number, b: number) => Math.imul(a, b) >>> 0;
export function npRandom(seed: number, n: number): Float64Array {
  let hc = 0x43b0d7e5;
  const hashmix = (v: number) => {
    v = (v ^ hc) >>> 0;
    hc = mul32(hc, 0x931e8875);
    v = mul32(v, hc);
    return (v ^ (v >>> 16)) >>> 0;
  };
  const mix = (x: number, y: number) => {
    const r = (mul32(0xca01f9dd, x) - mul32(0x4973f715, y)) >>> 0;
    return (r ^ (r >>> 16)) >>> 0;
  };
  const pool = [0, 1, 2, 3].map((i) => hashmix(i === 0 ? seed >>> 0 : 0));
  for (let s = 0; s < 4; s++) for (let d = 0; d < 4; d++) if (s !== d) pool[d] = mix(pool[d], hashmix(pool[s]));
  let hb = 0x8b51f9dd;
  const w: number[] = [];
  for (let i = 0; i < 8; i++) {
    let v = (pool[i % 4] ^ hb) >>> 0;
    hb = mul32(hb, 0x58f38ded);
    v = mul32(v, hb);
    w.push((v ^ (v >>> 16)) >>> 0);
  }
  const u64 = (k: number) => (BigInt(w[2 * k + 1]) << 32n) | BigInt(w[2 * k]);
  const M64 = (1n << 64n) - 1n;
  const M128 = (1n << 128n) - 1n;
  const MULT = 0x2360ed051fc65da44385df649fccf645n;
  const inc = (((u64(2) << 64n) | u64(3)) << 1n | 1n) & M128;
  let s = inc;
  s = (s + ((u64(0) << 64n) | u64(1))) & M128;
  s = (s * MULT + inc) & M128;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    s = (s * MULT + inc) & M128;
    const rot = BigInt(Number(s >> 122n));
    const x = ((s >> 64n) ^ s) & M64;
    const r = ((x >> rot) | (x << ((64n - rot) & 63n))) & M64;
    out[i] = Number(r >> 11n) / 9007199254740992;
  }
  return out;
}

// ---------- moody: fx.grade(kind) mixed by ramp(0.35), then fx.vignette(0.4 k) ----------
const GRADE_KINDS: Record<string, number> = { moody: 0, bw: 1, warm: 2, cool: 3, pop: 4 };

const MOODY = `
uniform sampler2D u_src;
uniform float u_k, u_vig;
uniform int i_kind;
vec3 grade(vec3 c) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  if (i_kind == 1) return vec3(clamp((l - 0.5) * 1.25 + 0.5, 0.0, 1.0));
  if (i_kind == 2) return clamp(c * vec3(1.08, 1.0, 0.86) + 0.02, 0.0, 1.0);
  if (i_kind == 3) return clamp(c * vec3(0.9, 1.0, 1.1), 0.0, 1.0);
  if (i_kind == 4) { vec3 p = l + (c - l) * 1.35; return clamp((p - 0.5) * 1.12 + 0.5, 0.0, 1.0); }
  vec3 m = l + (c - l) * 0.6;
  m = pow(clamp(m, 0.0, 1.0), vec3(1.3)) * 0.88;
  m = m + (1.0 - l) * vec3(-0.03, 0.035, 0.065) + l * vec3(0.05, 0.015, -0.04);
  return clamp((m - 0.42) * 1.12 + 0.42, 0.0, 1.0);
}
void main() {
  vec4 s = texture(u_src, v_uv);
  vec3 c = s.rgb * (1.0 - u_k) + grade(s.rgb) * u_k;
  vec2 p = floor(v_px);
  float dx = (p.x - u_eng.x / 2.0) / (u_eng.x * 0.75), dy = (p.y - u_eng.y / 2.0) / (u_eng.y * 0.7);
  c *= 1.0 - u_vig * clamp(dx * dx + dy * dy, 0.0, 1.0);
  o = vec4(c, s.a);
}`;

register({
  name: 'moody',
  draw(C, e) {
    const k = ramp(C, e, 0.35, 0);
    if (k <= 0.002) return;
    C.filter(C.gl.fx('moody', MOODY), { u_k: k, u_vig: 0.4 * k, i_kind: GRADE_KINDS[String(e.o.grade ?? 'moody')] ?? 0 });
  },
});

// ---------- glitch: RGB split, rolled (and sometimes inverted / tinted) row slices, scanlines ----------
// The slices are applied in order in the engine (each roll sees the previous ones); the shader walks them backwards
// from the output pixel, composing each slice's affine colour op (v -> a v + b) and its roll.
const MAXB = 32;
const GLITCH = `
uniform sampler2D u_src;
uniform float u_s, u_scan, u_st;
uniform int i_n;
${Array.from({ length: MAXB }, (_, j) => `uniform vec4 u_b${j}, u_c${j};`).join('\n')}
void main() {
  vec4 B[${MAXB}];
  vec4 Cc[${MAXB}];
  ${Array.from({ length: MAXB }, (_, j) => `B[${j}] = u_b${j}; Cc[${j}] = u_c${j};`).join(' ')}
  vec2 p = floor(v_px);
  float x = p.x, y = p.y, W = u_eng.x;
  vec3 A = vec3(1.0), K = vec3(0.0);
  for (int j = ${MAXB - 1}; j >= 0; j--) {
    if (j >= i_n) continue;
    vec4 b = B[j];
    if (y >= b.x && y < b.x + b.y) {
      K += A * Cc[j].w;
      A *= Cc[j].rgb;
      x = mod(x - b.z, W);
    }
  }
  float yy = (y + 0.5) / u_eng.y;
  vec4 g = texture(u_src, vec2((x + 0.5) / W, yy));
  float xr = x >= u_s ? x - u_s : x;
  float xb = x < W - u_s ? x + u_s : x;
  vec3 c = vec3(texture(u_src, vec2((xr + 0.5) / W, yy)).r, g.g, texture(u_src, vec2((xb + 0.5) / W, yy)).b);
  c = A * c + K;
  if (u_scan > 0.0 && mod(y, u_st) < 0.5) c *= 1.0 - u_scan;
  o = vec4(c, g.a);
}`;

register({
  name: 'glitch',
  // numpy's generator is not reproduced: same slice counts, sizes and burst rate from a seeded Mersenne Twister
  approx: true,
  draw(C, e) {
    const { W, H } = C;
    const u = W / 1080;
    const fi = C.i;
    const rng = new PyRandom(fi * 31 + Math.trunc(num(e, 'seed', 0)));
    let amt = num(e, 'amount', 0.7) * ramp(C, e, 0.04, 0.06);
    if (e.o.at !== undefined && e.o.at !== null && e.o.at !== '') {
      amt *= Math.exp(-(((C.lt - (num(e, 'at', 0) - e.start)) / Math.max(0.04, e.d * 0.22)) ** 2));
    } else {
      const rate = num(e, 'rate', 3.0);
      const burst = rng.random() < Math.min(0.9, (rate / 30) * 4) || fi % Math.max(1, Math.trunc(30 / Math.max(rate, 0.1))) < 2;
      amt *= burst ? 1.0 : 0.18;
    }
    if (amt < 0.02) return;
    const s = Math.trunc(num(e, 'rgb', 14) * u * amt);
    const n = Math.min(MAXB, Math.trunc(num(e, 'blocks', 6) * amt) + 1);
    const U: Record<string, number[] | number> = {};
    for (let j = 0; j < n; j++) {
      const y0 = Math.trunc(rng.uniform(0, H));
      const hh = Math.trunc(rng.uniform(6, 70) * u);
      const off = Math.trunc(rng.uniform(-1, 1) * amt * W * 0.09);
      let c = [1, 1, 1, 0];
      if (rng.random() < 0.25 * amt) c = rng.random() < 0.3 ? [-0.85, -0.85, -0.85, 1] : [rng.uniform(0.6, 1.3), rng.uniform(0.6, 1.3), rng.uniform(0.6, 1.3), 0];
      U[`u_b${j}`] = [y0, Math.min(hh, H - y0), off, 0];
      U[`u_c${j}`] = c;
    }
    const scan = flag(e, 'scanlines', true);
    C.filter(C.gl.fx('glitch', GLITCH), { ...U, i_n: n, u_s: s, u_scan: scan ? 0.22 * amt : 0, u_st: Math.max(2, Math.trunc(3 * u)) });
  },
});

// ---------- dot reveal: the shot as glowing dots (one per cell, sized by the cell's mean luma), then the picture ----------
// pass 1: cell means (cv2.INTER_AREA of the edge-padded frame) into a gw x gh target; pass 2: the dots.
const CELLS = `
uniform sampler2D u_src;
uniform float u_cell;
uniform vec2 u_grid;
void main() {
  vec2 ci = floor(v_px * u_grid / u_eng);
  vec3 acc = vec3(0.0);
  for (int a = 0; a < 6; a++)
    for (int b = 0; b < 6; b++) {
      vec2 q = ci * u_cell + (vec2(float(a), float(b)) + 0.5) * u_cell / 6.0;
      acc += texture(u_src, clamp(q, vec2(0.5), u_eng - 0.5) / u_eng).rgb;
    }
  o = vec4(acc / 36.0, 1.0);
}`;

const DOTS = `
uniform sampler2D u_src;
uniform sampler2D u_small;
uniform float u_cell, u_p, u_lt, u_q, u_q2, u_aCol, u_aBg;
uniform vec3 u_col, u_bg;
uniform sampler2D u_thr;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 p = floor(v_px);
  vec2 ci = floor(p / u_cell);
  vec2 l = mod(p, u_cell) - u_cell / 2.0 + 0.5;
  float dist = length(l);
  vec3 sm = texelFetch(u_small, ivec2(ci), 0).rgb;
  float lum = dot(sm, vec3(0.299, 0.587, 0.114));
  vec2 tq = texelFetch(u_thr, ivec2(ci), 0).rg * 255.0;
  float thr = (tq.x * 256.0 + tq.y) / 65535.0;
  float on = clamp((u_p * 1.7 - thr * 0.95) / 0.3, 0.0, 1.0);
  float sparkle = 0.75 + 0.25 * sin(thr * 40.0 + u_lt * 18.0);
  float r = (0.18 + 0.32 * sqrt(clamp(lum, 0.0, 1.0))) * u_cell * on;
  vec3 dc = u_col * (0.55 + 0.6 * lum) * sparkle * (1.0 - u_q2) + clamp(sm * 1.15, 0.0, 1.0) * u_q2;
  float dm = clamp(r - dist + 0.5, 0.0, 1.0);
  vec3 bgc = u_bg;
  if (u_aCol < 1.0 || u_aBg < 1.0) {
    bgc = bgc * u_aBg + s.rgb * (1.0 - u_aBg);
    dm *= u_aCol * (1.0 - u_q2) + u_q2;
  }
  vec3 dots = bgc * (1.0 - dm) + dc * dm;
  o = vec4(dots * (1.0 - u_q) + s.rgb * u_q, s.a);
}`;

function thrTex(C: Frame, st: State, gw: number, gh: number): WebGLTexture {
  const key = `thr${gw}x${gh}`;
  let t = st.get(key) as WebGLTexture | undefined;
  if (!t) {
    const r = npRandom(5, gw * gh);
    const px = new Uint8Array(gw * gh * 4);
    for (let i = 0; i < r.length; i++) {
      const v = Math.round(Math.fround(r[i]) * 65535);
      px[4 * i] = v >> 8;
      px[4 * i + 1] = v & 255;
      px[4 * i + 3] = 255;
    }
    t = C.gl.texFromPixels(gw, gh, px);
    st.set(key, t);
  }
  return t;
}

register({
  name: 'dot-reveal',
  // per-cell thresholds: numpy's default_rng(5) reproduced, 16-bit in a texture made once per grid size
  draw(C, e, st) {
    const p = clamp(C.lt / e.d);
    const q = easeInout((p - 0.6) / 0.4);
    if (q >= 1) return;
    const { W, H } = C;
    const cell = Math.max(6, Math.trunc(W * num(e, 'cell', 0.017)));
    const gh = Math.trunc(H / cell) + 1;
    const gw = Math.trunc(W / cell) + 1;
    const col = rgb(e.o.color, [255, 128, 80]);
    const bg = rgb(e.o.bg, [20, 20, 22]);
    const gl = C.gl;
    const src = C.materialize();
    const small = gl.target(gw, gh);
    gl.bindTarget(small);
    gl.draw(gl.fx('dotcells', CELLS), { u_src: src.tex, u_cell: cell, u_grid: [gw, gh] });
    C.filter(gl.fx('dots', DOTS), {
      u_small: small.tex,
      u_thr: thrTex(C, st, gw, gh),
      u_cell: cell,
      u_p: p,
      u_lt: C.lt,
      u_q: q,
      u_q2: clamp((p - 0.3) / 0.35),
      u_col: [col[0] / 255, col[1] / 255, col[2] / 255],
      u_bg: [bg[0] / 255, bg[1] / 255, bg[2] / 255],
      u_aCol: alphaOf(col) / 255,
      u_aBg: alphaOf(bg) / 255,
    });
    C.release(small);
  },
});
