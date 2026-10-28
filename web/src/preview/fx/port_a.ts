// Group A ports: vendor/fx.py fx_moody (fx.grade + fx.vignette), studio/motion.py fx_glitch, vendor/fx.py
// fx_dot_reveal. The colour filters (adjust, curves, split-tone, ...) live in grade.ts.
import type { Fx } from '../anim';
import { clamp, flag, num } from '../anim';
import type { Frame } from '../frame';
import { register } from '../frame';
import { PyRandom } from '../pyrandom';

const ramp = (C: Frame, e: Fx, tIn: number, tOut: number) => clamp(C.lt / tIn) * (tOut ? clamp((e.d - C.lt) / tOut) : 1);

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

