// studio/chroma.py chroma-key, live: the same steps with the same numerics (block means, bilinear with clamped ends,
// gaussians of radius min(64, ceil(4 sigma)) with replicated borders, the colour guided filter with reflected box
// borders, the same thresholds), so the editor shows what the export renders. Every intermediate is a float target of
// its own (EXT_color_buffer_float); without that extension the clip is left to the engine (supports() = false).
//
//   grid   cur averaged in s x s blocks (s = round(short side / 540))
//   pick   the screen colour: the frame at the clip start read back once (64 samples across), the same median
//   plate  normalised blurs of the clear screen pixels at 1/(4 s) (local, then wide at half that size)
//   key    1 - d(I) / d(P), softness, clips; the person matte as hole filler / garbage matte
//   edges  guided filter (r 2, eps 4e-4) on the uncertain band, choke / expand, edge softness
//   colour unmix with the plate, despill, the removed light back in the background's tone, light wrap, composite
// mode=transparent leaves black and lifts the person (premultiplied) over the Video rows (Frame.lift).
import type { Fx } from '../anim';
import { num, txt } from '../anim';
import type { Frame, State, Tex } from '../frame';
import { register } from '../frame';
import type { GL, Target, U } from '../gl';
import { I3 } from '../gl';
import { parseColour } from '../../model/colour';
import { items } from './cards';
import { NotReady } from '../fonts';

export const PICK = 64;
const LUMA = [0.299, 0.587, 0.114];
const DEFAULT_SCREEN: Record<1 | 2, [number, number, number]> = { 1: [0.16, 0.69, 0.27], 2: [0.12, 0.29, 0.8] };

// ---------- pure helpers (unit-tested against the engine's numbers) ----------
export const gridFactor = (w: number, h: number) => Math.max(1, Math.round(Math.min(w, h) / 540));
/** radius of the engine's gaussian (chroma.gauss): 0 = no blur */
export const gaussRadius = (sigma: number) => (sigma < 0.3 ? 0 : Math.min(64, Math.ceil(4 * sigma)));
export const others = (k: number): [number, number] => (k === 1 ? [0, 2] : [0, 1]);
export const weights = (bal: number): [number, number] => [Math.min(1, 2 * (1 - bal)), Math.min(1, 2 * bal)];

/** sample positions of the screen pick (chroma.pick_points) */
export function pickPoints(W: number, H: number): { xs: number[]; ys: number[] } {
  const sw = PICK;
  const sh = Math.max(1, Math.round((PICK * H) / W));
  const xs = Array.from({ length: sw }, (_, i) => Math.min(W - 1, Math.floor(((i + 0.5) * W) / sw)));
  const ys = Array.from({ length: sh }, (_, j) => Math.min(H - 1, Math.floor(((j + 0.5) * H) / sh)));
  return { xs, ys };
}

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** chroma.pick_screen on the pick samples (RGBA bytes, row by row): [S, k] */
export function pickScreen(px: Uint8Array | Uint8ClampedArray, want = 'auto'): [[number, number, number], 1 | 2] {
  const n = Math.floor(px.length / 4);
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < n; i++) {
    r.push(px[i * 4] / 255);
    g.push(px[i * 4 + 1] / 255);
    b.push(px[i * 4 + 2] / 255);
  }
  const dg = r.map((_, i) => g[i] - Math.max(r[i], b[i]));
  const db = r.map((_, i) => b[i] - Math.max(r[i], g[i]));
  const k: 1 | 2 = want === 'green' ? 1 : want === 'blue' ? 2 : dg.filter((v) => v > 0.08).length >= db.filter((v) => v > 0.08).length ? 1 : 2;
  const d = k === 1 ? dg : db;
  const cand = d.map((v, i) => (v > 0.08 ? i : -1)).filter((i) => i >= 0);
  if (cand.length < 8) return [DEFAULT_SCREEN[k], k];
  const m = median(cand.map((i) => d[i]));
  const strong = cand.filter((i) => d[i] >= m);
  return [[median(strong.map((i) => r[i])), median(strong.map((i) => g[i])), median(strong.map((i) => b[i]))], k];
}

/** a colour param as RGB 0-1 and its alpha */
function col(v: unknown, d: [number, number, number, number]): [number, number, number, number] {
  const c = v === undefined || v === null || v === '' ? null : parseColour(v);
  return c ? [c.r / 255, c.g / 255, c.b / 255, c.a / 255] : [d[0] / 255, d[1] / 255, d[2] / 255, d[3] / 255];
}

const opt = <T extends string>(e: Fx, k: string, d: T, options: readonly T[]): T => {
  const v = txt(e, k, d).trim().toLowerCase() as T;
  return options.includes(v) ? v : d;
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// ---------- float targets of our own ----------
type Fmt = 'rgba32f' | 'rg32f' | 'r32f' | 'rgba8';
interface Own extends Target {
  kind: Fmt;
}
const pools = new WeakMap<GL, Map<string, Own>>();
const floatOk = new WeakMap<GL, boolean>();

export function canFloat(gl: GL): boolean {
  let ok = floatOk.get(gl);
  if (ok === undefined) {
    ok = !!gl.gl.getExtension('EXT_color_buffer_float');
    floatOk.set(gl, ok);
  }
  return ok;
}

/** a named target of ours (kept across frames, re-made when its size changes) */
function own(gl: GL, name: string, w: number, h: number, kind: Fmt = 'rgba32f'): Own {
  let m = pools.get(gl);
  if (!m) pools.set(gl, (m = new Map()));
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  const t = m.get(name);
  if (t && t.w === w && t.h === h && t.kind === kind) return t;
  const g = gl.gl;
  if (t) {
    g.deleteTexture(t.tex);
    g.deleteFramebuffer(t.fbo);
  }
  const tex = g.createTexture()!;
  g.bindTexture(g.TEXTURE_2D, tex);
  const [ifmt, fmt, type] =
    kind === 'rgba32f' ? [g.RGBA32F, g.RGBA, g.FLOAT] : kind === 'rg32f' ? [g.RG32F, g.RG, g.FLOAT] : kind === 'r32f' ? [g.R32F, g.RED, g.FLOAT] : [g.RGBA8, g.RGBA, g.UNSIGNED_BYTE];
  g.texImage2D(g.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null);
  const filt = kind === 'rgba8' ? g.LINEAR : g.NEAREST;
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filt);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filt);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  const fbo = g.createFramebuffer()!;
  g.bindFramebuffer(g.FRAMEBUFFER, fbo);
  g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
  const n: Own = { tex, fbo, w, h, fmt: 'rgba8', kind };
  m.set(name, n);
  return n;
}

// ---------- shaders ----------
const HELP = `
ivec2 PX() { return ivec2(gl_FragCoord.xy); }
// bilinear sample of t for destination pixel p of a frame whose size is t's size / sc (cv2.resize INTER_LINEAR:
// pixel centres aligned, both ends clamped)
vec4 bil(sampler2D t, vec2 p, vec2 sc) {
  ivec2 n = textureSize(t, 0);
  vec2 f = (p + 0.5) * sc - 0.5;
  vec2 i = floor(f);
  vec2 w = f - i;
  if (i.x < 0.0) { i.x = 0.0; w.x = 0.0; }
  if (i.x >= float(n.x - 1)) { i.x = float(n.x - 1); w.x = 0.0; }
  if (i.y < 0.0) { i.y = 0.0; w.y = 0.0; }
  if (i.y >= float(n.y - 1)) { i.y = float(n.y - 1); w.y = 0.0; }
  ivec2 a = ivec2(i);
  ivec2 b = min(a + 1, n - 1);
  vec4 t00 = texelFetch(t, a, 0), t10 = texelFetch(t, ivec2(b.x, a.y), 0);
  vec4 t01 = texelFetch(t, ivec2(a.x, b.y), 0), t11 = texelFetch(t, b, 0);
  return (t00 * (1.0 - w.x) + t10 * w.x) * (1.0 - w.y) + (t01 * (1.0 - w.x) + t11 * w.x) * w.y;
}
float ss(float e0, float e1, float x) { float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
uniform int i_k;
uniform vec2 u_w;   // weights of the two other channels (balance)
float lim(vec3 c) { return i_k == 1 ? max(c.r * u_w.x, c.b * u_w.y) : max(c.r * u_w.x, c.g * u_w.y); }
float dif(vec3 c) { return (i_k == 1 ? c.g : c.b) - lim(c); }
`;

// mean of s x s blocks (whole blocks from the top-left); i_src8 = 1: an 8-bit picture
const AREA = `${HELP}
uniform sampler2D u_src; uniform int i_s;
void main() {
  ivec2 P = PX();
  vec4 acc = vec4(0.0);
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    if (x < i_s && y < i_s) acc += texelFetch(u_src, P * i_s + ivec2(x, y), 0);
  }
  o = acc / float(i_s * i_s);
}`;

// separable gaussian along u_dir, replicated border; i_two: channel r with u_sig, channel g with u_sig2 (i_rr: read r twice)
const GAUSS = `${HELP}
uniform sampler2D u_src; uniform vec2 u_dir; uniform float u_sig, u_sig2; uniform int i_r, i_r2, i_two, i_rr;
void main() {
  ivec2 P = PX();
  ivec2 n = textureSize(u_src, 0);
  ivec2 d = ivec2(u_dir);
  vec4 acc = vec4(0.0); float ws = 0.0; float acc2 = 0.0; float ws2 = 0.0;
  int R = max(i_r, i_two == 1 ? i_r2 : 0);
  for (int i = -64; i <= 64; i++) {
    if (i < -R || i > R) continue;
    vec4 v = texelFetch(u_src, clamp(P + d * i, ivec2(0), n - 1), 0);
    if (i >= -i_r && i <= i_r) { float w = exp(-float(i * i) / (2.0 * u_sig * u_sig)); acc += v * w; ws += w; }
    if (i_two == 1 && i >= -i_r2 && i <= i_r2) { float w2 = exp(-float(i * i) / (2.0 * u_sig2 * u_sig2)); acc2 += (i_rr == 1 ? v.r : v.g) * w2; ws2 += w2; }
  }
  o = acc / ws;
  if (i_two == 1) o.g = acc2 / ws2;
}`;

// screen weight times the colour, at the grid (chroma.screen_weight)
const WI = `${HELP}
uniform sampler2D u_src; uniform float u_dS;
void main() {
  vec3 c = texelFetch(u_src, PX(), 0).rgb;
  float w = clamp((dif(c) / u_dS - 0.4) / 0.3, 0.0, 1.0);
  o = vec4(c * w, w);
}`;

// the plate at 1/(4 s) (chroma.plate_q): B1 local, B2 wide (half size, bilinear)
const PLATEQ = `${HELP}
uniform sampler2D u_b1, u_b2; uniform vec3 u_S;
void main() {
  ivec2 P = PX();
  vec4 b1 = texelFetch(u_b1, P, 0);
  ivec2 n1 = textureSize(u_b1, 0), n2 = textureSize(u_b2, 0);
  vec4 b2 = bil(u_b2, vec2(P), vec2(n2) / vec2(n1));
  vec3 P2 = b2.rgb / max(b2.a, 1e-4), P1 = b1.rgb / max(b1.a, 1e-4);
  float t2 = ss(0.002, 0.02, b2.a), t1 = ss(0.05, 0.25, b1.a);
  vec3 p = u_S * (1.0 - t2) + P2 * t2;
  o = vec4(p * (1.0 - t1) + P1 * t1, 1.0);
}`;

// raw key at the grid: 1 - d(I) / d(P)
const KEY = `${HELP}
uniform sampler2D u_Ig, u_Pq, u_Igp, u_wp; uniform int i_plate; uniform vec3 u_S; uniform vec2 u_pq;
void main() {
  ivec2 P = PX();
  vec3 I = texelFetch(u_Ig, P, 0).rgb;
  vec3 pl = u_S;
  if (i_plate >= 1) pl = bil(u_Pq, vec2(P), u_pq).rgb;
  if (i_plate == 2) { float w = texelFetch(u_wp, P, 0).a; pl = pl * (1.0 - w) + texelFetch(u_Igp, P, 0).rgb * w; }
  float dS = max(dif(pl), 0.02);
  o = vec4(1.0 - dif(I) / dS, 0.0, 0.0, 1.0);
}`;

// clip black / white, then the person matte (hole filler, garbage matte); out: r = matte, g = what the person added
const CLIP = `${HELP}
uniform sampler2D u_raw, u_m; uniform float u_cb, u_cw; uniform int i_person; uniform vec2 u_msc;
void main() {
  ivec2 P = PX();
  float a = clamp((texelFetch(u_raw, P, 0).r - u_cb) / max(u_cw - u_cb, 1e-3), 0.0, 1.0);
  float fill = 0.0;
  if (i_person > 0) {
    vec4 m = bil(u_m, vec2(P), u_msc);
    float core = ss(0.85, 0.97, m.r), near = ss(0.02, 0.12, m.g);
    float a0 = a;
    if (i_person == 2) a = max(a * near, core);
    else a = max(a * (1.0 - (1.0 - near) * (1.0 - ss(0.25, 0.6, a))), core);
    fill = clamp(a - a0, 0.0, 1.0);
  }
  o = vec4(a, fill, 0.0, 1.0);
}`;

// the person matte averaged in 4 x 4 blocks of render pixels (matteAt takes engine px)
const MATTE4 = `${HELP}
uniform vec2 u_e;   // engine px per render px
void main() {
  ivec2 P = PX();
  float acc = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) acc += clamp(matteAt((vec2(P * 4 + ivec2(x, y)) + 0.5) * u_e), 0.0, 1.0);
  o = vec4(acc / 16.0, 0.0, 0.0, 1.0);
}`;

// uncertain band (chroma.band): around the 0.5 contour (5 x 5 ellipse) and soft pixels (+1)
const BAND = `${HELP}
uniform sampler2D u_a;
void main() {
  ivec2 P = PX();
  ivec2 n = textureSize(u_a, 0);
  float mx = 0.0, mn = 1.0; bool soft = false;
  for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) {
    if ((dy == -2 || dy == 2) && dx != 0) continue;
    ivec2 q = P + ivec2(dx, dy);
    if (q.x < 0 || q.y < 0 || q.x >= n.x || q.y >= n.y) continue;
    float a = texelFetch(u_a, q, 0).r;
    float h = a > 0.5 ? 1.0 : 0.0;
    mx = max(mx, h); mn = min(mn, h);
    if (dx >= -1 && dx <= 1 && dy >= -1 && dy <= 1 && a > 0.02 && a < 0.98) soft = true;
  }
  o = vec4((mx - mn > 0.5 || soft) ? 1.0 : 0.0, 0.0, 0.0, 1.0);
}`;

// guided filter: the products, boxed along x (radius 2, reflected border)
const GPROD = `${HELP}
uniform sampler2D u_I, u_p; uniform int i_q;
int refl(int i, int n) { return i < 0 ? -i - 1 : (i >= n ? 2 * n - i - 1 : i); }
vec4 prod(ivec2 q) {
  vec3 I = texelFetch(u_I, q, 0).rgb; float p = texelFetch(u_p, q, 0).r;
  if (i_q == 0) return vec4(I, p);
  if (i_q == 1) return vec4(I * p, 0.0);
  if (i_q == 2) return vec4(I.r * I.r, I.r * I.g, I.r * I.b, I.g * I.g);
  return vec4(I.g * I.b, I.b * I.b, 0.0, 0.0);
}
void main() {
  ivec2 P = PX(); ivec2 n = textureSize(u_I, 0);
  vec4 acc = vec4(0.0);
  for (int d = -2; d <= 2; d++) acc += prod(ivec2(refl(P.x + d, n.x), P.y));
  o = acc / 5.0;
}`;

// box of radius 2 along u_dir, reflected border
const BOX = `${HELP}
uniform sampler2D u_src; uniform vec2 u_dir;
int refl(int i, int n) { return i < 0 ? -i - 1 : (i >= n ? 2 * n - i - 1 : i); }
void main() {
  ivec2 P = PX(); ivec2 n = textureSize(u_src, 0); ivec2 d = ivec2(u_dir);
  vec4 acc = vec4(0.0);
  for (int i = -2; i <= 2; i++) { ivec2 q = P + d * i; acc += texelFetch(u_src, ivec2(refl(q.x, n.x), refl(q.y, n.y)), 0); }
  o = acc / 5.0;
}`;

// guided filter: linear coefficients A (3), b from the boxed products (studio.matting.guided_color)
const SOLVE = `${HELP}
uniform sampler2D u_v0, u_v1, u_v2, u_v3; uniform float u_eps;
void main() {
  ivec2 P = PX();
  vec4 v0 = texelFetch(u_v0, P, 0), v1 = texelFetch(u_v1, P, 0), v2 = texelFetch(u_v2, P, 0), v3 = texelFetch(u_v3, P, 0);
  vec3 mI = v0.rgb; float mp = v0.a;
  vec3 Ip = v1.rgb - mI * mp;
  float s00 = v2.r - mI.r * mI.r + u_eps, s01 = v2.g - mI.r * mI.g, s02 = v2.b - mI.r * mI.b;
  float s11 = v2.a - mI.g * mI.g + u_eps, s12 = v3.r - mI.g * mI.b, s22 = v3.g - mI.b * mI.b + u_eps;
  float i00 = s11 * s22 - s12 * s12, i01 = s02 * s12 - s01 * s22, i02 = s01 * s12 - s02 * s11;
  float i11 = s00 * s22 - s02 * s02, i12 = s01 * s02 - s00 * s12, i22 = s00 * s11 - s01 * s01;
  float det = s00 * i00 + s01 * i01 + s02 * i02;
  float a0 = (i00 * Ip.r + i01 * Ip.g + i02 * Ip.b) / det;
  float a1 = (i01 * Ip.r + i11 * Ip.g + i12 * Ip.b) / det;
  float a2 = (i02 * Ip.r + i12 * Ip.g + i22 * Ip.b) / det;
  o = vec4(a0, a1, a2, mp - a0 * mI.r - a1 * mI.g - a2 * mI.b);
}`;

// full-resolution matte: bilinear, and the guided filter on the band (chroma.refine)
const ALPHA = `${HELP}
uniform sampler2D u_a, u_band, u_coef, u_src; uniform int i_s; uniform float u_refine; uniform vec2 u_gsc;
void main() {
  ivec2 P = PX(); vec2 p = vec2(P);
  float a = bil(u_a, p, u_gsc).r;
  ivec2 gn = textureSize(u_a, 0); ivec2 gc = P / i_s;
  if (u_refine > 0.0 && gc.x < gn.x && gc.y < gn.y && texelFetch(u_band, gc, 0).r > 0.5) {
    vec4 cf = bil(u_coef, p, vec2(1.0 / float(i_s)));
    vec3 I = texelFetch(u_src, P, 0).rgb;
    float q = clamp(dot(cf.rgb, I) + cf.a, 0.0, 1.0);
    a += (q - a) * u_refine;
  }
  o = vec4(a, 0.0, 0.0, 1.0);
}`;

// choke (erode) / expand (dilate) by a fractional radius: discs r0 and r0 + 1 mixed (chroma.morph)
const MORPH = `${HELP}
uniform sampler2D u_src; uniform int i_r0, i_grow; uniform float u_f;
void main() {
  ivec2 P = PX(); ivec2 n = textureSize(u_src, 0);
  int r1 = i_r0 + 1;
  float m0 = i_grow == 1 ? 0.0 : 1e9, m1 = m0;
  for (int dy = -16; dy <= 16; dy++) for (int dx = -16; dx <= 16; dx++) {
    if (dy < -r1 || dy > r1 || dx < -r1 || dx > r1) continue;
    ivec2 q = P + ivec2(dx, dy);
    if (q.x < 0 || q.y < 0 || q.x >= n.x || q.y >= n.y) continue;
    int d2 = dx * dx + dy * dy;
    float v = texelFetch(u_src, q, 0).r;
    if (d2 <= i_r0 * i_r0 + i_r0) m0 = i_grow == 1 ? max(m0, v) : min(m0, v);
    if (d2 <= r1 * r1 + r1) m1 = i_grow == 1 ? max(m1, v) : min(m1, v);
  }
  o = vec4(u_f < 1e-3 ? m0 : m0 + (m1 - m0) * u_f, 0.0, 0.0, 1.0);
}`;

// the matte as an 8-bit picture (the frame's person matte for the effects after this one)
const MATTEOUT = `${HELP}
uniform sampler2D u_src;
void main() { float a = clamp(texelFetch(u_src, PX(), 0).r, 0.0, 1.0); o = vec4(a, a, a, 1.0); }`;

// the new background at full size: i_bg 0 colour (alpha: the original shows through), 1 picture (cover uv),
// 2 blurred original (normalised blur at 1/4)
const BG = `${HELP}
uniform sampler2D u_src, u_pic, u_blur; uniform int i_bg; uniform vec4 u_col; uniform vec4 u_uv; uniform float u_bright;
void main() {
  ivec2 P = PX(); vec2 p = vec2(P);
  vec3 c;
  if (i_bg == 1) {
    c = texture(u_pic, u_uv.xy + (p + 0.5) / vec2(textureSize(u_src, 0)) * u_uv.zw).rgb;
    c = clamp(c * (1.0 + u_bright), 0.0, 1.0);
  } else if (i_bg == 2) {
    ivec2 n = textureSize(u_blur, 0);
    vec2 f = (p + 0.5) * (vec2(n) / vec2(textureSize(u_src, 0))) - 0.5;
    vec2 i = floor(f); vec2 w = f - i;
    if (i.x < 0.0) { i.x = 0.0; w.x = 0.0; } if (i.x >= float(n.x - 1)) { i.x = float(n.x - 1); w.x = 0.0; }
    if (i.y < 0.0) { i.y = 0.0; w.y = 0.0; } if (i.y >= float(n.y - 1)) { i.y = float(n.y - 1); w.y = 0.0; }
    ivec2 a = ivec2(i); ivec2 b = min(a + 1, n - 1);
    vec4 t00 = texelFetch(u_blur, a, 0), t10 = texelFetch(u_blur, ivec2(b.x, a.y), 0), t01 = texelFetch(u_blur, ivec2(a.x, b.y), 0), t11 = texelFetch(u_blur, b, 0);
    vec3 c00 = t00.rgb / max(t00.a, 1e-4), c10 = t10.rgb / max(t10.a, 1e-4), c01 = t01.rgb / max(t01.a, 1e-4), c11 = t11.rgb / max(t11.a, 1e-4);
    c = (c00 * (1.0 - w.x) + c10 * w.x) * (1.0 - w.y) + (c01 * (1.0 - w.x) + c11 * w.x) * w.y;
    if (u_bright != 0.0) c = clamp(c * (1.0 + u_bright), 0.0, 1.0);
  } else {
    c = u_col.rgb;
    if (u_col.a < 1.0) c = c * u_col.a + texelFetch(u_src, P, 0).rgb * (1.0 - u_col.a);
  }
  o = vec4(c, 1.0);
}`;

// 4 x 4 block means: i_what 0 = (original x (1 - matte), 1 - matte) for the blur background, 1 = (bg x (1 - a4), 1 - a4)
// for the light wrap
const PRE4 = `${HELP}
uniform sampler2D u_src, u_alpha; uniform int i_what;
void main() {
  ivec2 P = PX();
  vec3 c = vec3(0.0); float a = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    ivec2 q = P * 4 + ivec2(x, y);
    float al = texelFetch(u_alpha, q, 0).r;
    vec3 s = texelFetch(u_src, q, 0).rgb;
    if (i_what == 0) { c += s * (1.0 - al); a += 1.0 - al; } else { c += s; a += al; }
  }
  c /= 16.0; a /= 16.0;
  o = i_what == 0 ? vec4(c, a) : vec4(c * (1.0 - a), 1.0 - a);
}`;

// light wrap fields at 1/4: glow = blurred bg / blurred weight, weight; the spill tone (glow / its luma)
const WFIN = `${HELP}
uniform sampler2D u_src; uniform float u_wrap; uniform int i_tone;
void main() {
  vec4 t = texelFetch(u_src, PX(), 0);
  vec3 g = t.rgb / max(t.a, 1e-3);
  if (i_tone == 1) { o = vec4(g / max(dot(g, vec3(${LUMA.join(', ')})), 0.1), 1.0); return; }
  o = vec4(g, clamp(t.a * 2.0 * u_wrap, 0.0, 1.0));
}`;

// the colour pass: unmix, despill, spill tone, views, composite with light wrap (or the lifted layer)
const COMP = `${HELP}
uniform sampler2D u_src, u_alpha, u_a, u_Pq, u_Igp, u_wp, u_fp, u_bgT, u_glow, u_tn;
uniform int i_plate, i_s, i_view, i_meth, i_tone, i_out, i_bgon, i_wrap;
uniform vec3 u_S, u_tc; uniform vec2 u_gsc, u_dw; uniform float u_unmix, u_ds, u_dbal, u_lk;
void main() {
  ivec2 P = PX(); vec2 p = vec2(P);
  vec3 I = texelFetch(u_src, P, 0).rgb;
  float a = clamp(texelFetch(u_alpha, P, 0).r, 0.0, 1.0);
  vec3 pl = u_S;
  if (i_plate >= 1) pl = bil(u_Pq, p, vec2(1.0 / float(4 * i_s))).rgb;
  if (i_plate == 2) { float w = bil(u_wp, p, vec2(1.0 / float(i_s))).a; pl = pl * (1.0 - w) + texelFetch(u_fp, P, 0).rgb * w; }
  if (i_view == 3) { o = vec4(pl, 1.0); return; }
  vec3 F = I;
  if (u_unmix > 0.0 && a > 0.004 && a < 0.996) {
    vec3 fu = clamp((I - (1.0 - a) * pl) / max(a, 0.02), 0.0, 1.0);
    F = I + (fu - I) * u_unmix;
  }
  vec3 c = F;
  float o1 = c.r, o2 = i_k == 1 ? c.b : c.g;
  float l = i_meth == 0 ? max(o1 * u_dw.x, o2 * u_dw.y) : o1 * (1.0 - u_dbal) + o2 * u_dbal;
  float ck = i_k == 1 ? c.g : c.b;
  float removed = max(ck - l, 0.0) * u_ds;
  removed *= 1.0 - bil(u_a, p, u_gsc).g;
  if (i_k == 1) c.g -= removed; else c.b -= removed;
  if (i_view == 1) { o = vec4(vec3(a), 1.0); return; }
  if (i_view == 2) { o = vec4(vec3(clamp(removed * a * 4.0, 0.0, 1.0)), 1.0); return; }
  if (i_tone > 0) {
    vec3 tn = i_tone == 2 ? bil(u_tn, p, vec2(0.25)).rgb : u_tc;
    c = min(c + removed * u_lk * tn, vec3(1.0));
  }
  if (i_out == 1) { o = vec4(c * a, a); return; }
  vec3 bg = texelFetch(u_bgT, P, 0).rgb;
  vec3 r = c * a + bg * (1.0 - a);
  if (i_wrap == 1 && a > 0.004 && texelFetch(u_glow, P / 4, 0).a > 0.004) {
    vec4 gw = bil(u_glow, p, vec2(0.25));
    float k = gw.a * a;
    r = r * (1.0 - k) + max(r, gw.rgb) * k;
  }
  o = vec4(r, 1.0);
}`;

const BLACK = `${HELP}
void main() { o = vec4(0.0, 0.0, 0.0, 1.0); }`;

// ---------- passes ----------
function pass(gl: GL, name: string, body: string, dst: Target, u: Record<string, U>) {
  gl.bindTarget(dst);
  gl.draw(gl.fx(`ck-${name}`, body), u);
}

function area(gl: GL, name: string, src: Target | Tex, s: number, kind: Fmt = 'rgba32f'): Own {
  const t = own(gl, name, Math.max(1, Math.floor(src.w / s)), Math.max(1, Math.floor(src.h / s)), kind);
  pass(gl, 'area', AREA, t, { u_src: src.tex, i_s: s });
  return t;
}

/** gaussian of a target (2 passes, replicated border); sigma2: channel g gets its own sigma (r with sigma) */
function gauss(gl: GL, name: string, src: Own, sigma: number, sigma2 = 0): Own {
  const r = gaussRadius(sigma);
  const r2 = gaussRadius(sigma2);
  if (!r && !r2) return src;
  const two = sigma2 > 0 ? 1 : 0;
  const h = own(gl, `${name}:h`, src.w, src.h, src.kind);
  const v = own(gl, name, src.w, src.h, src.kind);
  const base = { u_sig: Math.max(sigma, 1e-3), u_sig2: Math.max(sigma2, 1e-3), i_r: r, i_r2: r2, i_two: two };
  pass(gl, 'gauss', GAUSS, h, { u_src: src.tex, u_dir: [1, 0], i_rr: 1, ...base });
  pass(gl, 'gauss', GAUSS, v, { u_src: h.tex, u_dir: [0, 1], i_rr: 0, ...base });
  return v;
}

/** the clean plate at 1/(4 s) of a picture's grid (chroma.plate_q), and the screen weight (alpha of wI) */
function plateQ(gl: GL, tag: string, Ig: Own, s: number, rw: number, rh: number, ku: Record<string, U>, S: number[], dS: number): { Pq: Own; wI: Own } {
  const wI = own(gl, `${tag}wI`, Ig.w, Ig.h);
  pass(gl, 'wi', WI, wI, { u_src: Ig.tex, u_dS: dS, ...ku });
  const D = area(gl, `${tag}D`, wI, 4);
  const sh = Math.min(rw, rh);
  const q = 4 * s;
  const B1 = gauss(gl, `${tag}B1`, D, (0.06 * sh) / q);
  const D2 = area(gl, `${tag}D2`, D, 2);
  const B2 = gauss(gl, `${tag}B2`, D2, (0.09 * sh) / q);
  const Pq = own(gl, `${tag}Pq`, D.w, D.h);
  pass(gl, 'plateq', PLATEQ, Pq, { u_b1: B1.tex, u_b2: B2.tex, u_S: S });
  return { Pq, wI };
}

/** the frame of this edit at a clip-start / plate time: the current picture when it is that frame */
function frameAt(C: Frame, idx: number): Target | Tex | null {
  if (idx === C.i) return C.materialize();
  return C.S.cutFrame(idx);
}

/** frame index of plate_at (chroma.plate_frame), or null when it is not a time */
function plateIndex(C: Frame, e: Fx): number | null {
  const v = e.o.plate_at;
  const t = Number(v);
  return v === '' || v === null || v === undefined || !Number.isFinite(t) ? null : Math.floor(t * C.fps + 0.5);
}

interface Pick {
  S: [number, number, number];
  k: 1 | 2;
}

function screenOf(C: Frame, e: Fx, st: State): Pick {
  const mode = opt(e, 'screen', 'auto', ['auto', 'green', 'blue', 'color'] as const);
  if (mode === 'color') {
    const c = col(e.o.screen_color, [0, 177, 64, 255]);
    const S: [number, number, number] = [c[0], c[1], c[2]];
    return { S, k: S[2] - Math.max(S[0], S[1]) > S[1] - Math.max(S[0], S[2]) ? 2 : 1 };
  }
  const i0 = Math.floor(e.start * C.fps + 0.5);
  const key = `pick:${mode}:${i0}:${C.rw}x${C.rh}`;
  const hit = st.get(key) as Pick | undefined;
  if (hit) return hit;
  // the frame at the clip start (prepare() asks for it ahead of the clip): the clip waits for it, so the screen colour
  // is never a stand-in that the export would not use
  const src = frameAt(C, i0);
  if (!src) throw new NotReady(`chroma-key screen frame ${i0}`);
  const gl = C.gl;
  const { xs, ys } = pickPoints(src.w, src.h);
  const t = own(gl, 'pick', xs.length, ys.length, 'rgba8');
  pass(gl, 'pickpts', PICKPTS, t, { u_src: src.tex, u_n: [src.w, src.h], u_out: [xs.length, ys.length] });
  const [S, k] = pickScreen(gl.read(t), mode);
  const r = { S, k };
  st.set(key, r);
  return r;
}

// the pick samples (chroma.pick_points): pixel floor((i + 0.5) * size / samples)
const PICKPTS = `${HELP}
uniform sampler2D u_src; uniform vec2 u_n, u_out;
void main() {
  ivec2 q = ivec2(min(u_n - 1.0, floor((vec2(PX()) + 0.5) * u_n / u_out)));
  o = texelFetch(u_src, q, 0);
}`;

// ---------- the effect ----------
register({
  name: 'chroma-key',
  supports(o) {
    const mode = String(o.mode ?? 'color').toLowerCase();
    if ((mode === 'image' || mode === 'video') && String(o.fit ?? 'cover').toLowerCase() === 'contain') return false;
    return true;
  },
  prepare(C, e) {
    if (opt(e, 'screen', 'auto', ['auto', 'green', 'blue', 'color'] as const) !== 'color') C.S.cutFrame(Math.floor(e.start * C.fps + 0.5));
    const pi = opt(e, 'plate', 'auto', ['auto', 'frame', 'none'] as const) === 'frame' ? plateIndex(C, e) : null;
    if (pi !== null) C.S.cutFrame(pi);
  },
  draw(C, e, st) {
    const gl = C.gl;
    if (!canFloat(gl)) throw new Error('chroma-key needs float render targets');
    const cur = C.materialize();
    const rw = C.rw;
    const rh = C.rh;
    const s = gridFactor(rw, rh);
    const px = rw / 1080;
    const { S, k } = screenOf(C, e, st);
    const bal = clamp01(num(e, 'balance', 0.5));
    const w = weights(bal);
    const [o1, o2] = others(k);
    const ku = { i_k: k, u_w: w };
    const dSs = Math.max(1e-3, S[k] - Math.max(S[o1] * w[0], S[o2] * w[1]));
    // 1. grid
    const Ig = area(gl, 'Ig', cur, s);
    const gw = Ig.w;
    const gh = Ig.h;
    // 3. clean plate
    let plate = opt(e, 'plate', 'auto', ['auto', 'frame', 'none'] as const);
    let iPlate = plate === 'none' ? 0 : 1;
    let Pq: Own | null = null;
    let Igp: Own | null = null;
    let wp: Own | null = null;
    let fp: Target | Tex | null = null;
    if (plate === 'frame') {
      const pi = plateIndex(C, e);
      fp = pi === null ? null : frameAt(C, pi);
      if (pi !== null && !fp) throw new NotReady(`chroma-key plate frame ${pi}`);
      if (fp) {
        Igp = area(gl, 'Igp', fp, s);
        ({ Pq, wI: wp } = plateQ(gl, 'p', Igp, s, rw, rh, ku, S, dSs));
        iPlate = 2;
      } else plate = 'auto';
    }
    if (plate === 'auto') Pq = plateQ(gl, 'c', Ig, s, rw, rh, ku, S, dSs).Pq;
    // 4. key
    let raw = own(gl, 'raw', gw, gh, 'r32f');
    pass(gl, 'key', KEY, raw, {
      u_Ig: Ig.tex, u_Pq: Pq?.tex ?? null, u_Igp: Igp?.tex ?? null, u_wp: wp?.tex ?? null, i_plate: iPlate, u_S: S,
      u_pq: Pq ? [Pq.w / gw, Pq.h / gh] : [1, 1], ...ku,
    });
    const soft = num(e, 'softness', 0.5);
    if (soft > 0) raw = gauss(gl, 'rawb', raw, (soft * px) / s);
    // 5. clips + person
    const pm = opt(e, 'person', 'auto', ['off', 'auto', 'on'] as const);
    let iPerson = 0;
    let m4b: Own | null = null;
    if (pm !== 'off' && C.hasMatte) {
      const cover = C.S.matteMean(C.i, [0, 0, C.W, C.H]);
      if (cover !== null && cover > 0.002) {
        const m4 = own(gl, 'm4', Math.floor(rw / 4), Math.floor(rh / 4), 'rg32f');
        pass(gl, 'matte4', MATTE4, m4, { u_e: [C.W / rw, C.H / rh], ...matteU(C) });
        m4b = gauss(gl, 'm4b', m4, (10 * px) / 4, (40 * px) / 4);
        iPerson = pm === 'on' ? 2 : 1;
      }
    }
    const a = own(gl, 'a', gw, gh, 'rg32f');
    pass(gl, 'clip', CLIP, a, {
      u_raw: raw.tex, u_m: m4b?.tex ?? null, u_cb: num(e, 'clip_black', 0.1), u_cw: num(e, 'clip_white', 0.9), i_person: iPerson,
      u_msc: m4b ? [m4b.w / gw, m4b.h / gh] : [1, 1],
    });
    // 6. edges: band, guided filter, full-resolution matte, choke, softness
    const refine = clamp01(num(e, 'refine', 1));
    const band = own(gl, 'band', gw, gh, 'r32f');
    let coef: Own | null = null;
    if (refine > 0) {
      pass(gl, 'band', BAND, band, { u_a: a.tex });
      const tmp = own(gl, 'gtmp', gw, gh);
      const V = [0, 1, 2, 3].map((q) => {
        pass(gl, 'gprod', GPROD, tmp, { u_I: Ig.tex, u_p: a.tex, i_q: q });
        const v = own(gl, `gv${q}`, gw, gh);
        pass(gl, 'box', BOX, v, { u_src: tmp.tex, u_dir: [0, 1] });
        return v;
      });
      const ab = own(gl, 'gab', gw, gh);
      pass(gl, 'solve', SOLVE, ab, { u_v0: V[0].tex, u_v1: V[1].tex, u_v2: V[2].tex, u_v3: V[3].tex, u_eps: 4e-4 });
      pass(gl, 'box', BOX, tmp, { u_src: ab.tex, u_dir: [1, 0] });
      coef = V[0];
      pass(gl, 'box', BOX, coef, { u_src: tmp.tex, u_dir: [0, 1] });
    }
    let al = own(gl, 'al', rw, rh, 'r32f');
    pass(gl, 'alpha', ALPHA, al, { u_a: a.tex, u_band: band.tex, u_coef: coef?.tex ?? null, u_src: cur.tex, i_s: s, u_refine: coef ? refine : 0, u_gsc: [gw / rw, gh / rh] });
    const chk = num(e, 'choke', 0);
    if (Math.abs(chk) > 1e-3) {
      const r = Math.abs(chk) * px;
      const r0 = Math.floor(r);
      const m = own(gl, 'al2', rw, rh, 'r32f');
      pass(gl, 'morph', MORPH, m, { u_src: al.tex, i_r0: r0, u_f: r - r0, i_grow: chk < 0 ? 1 : 0 });
      al = m;
    }
    const es = num(e, 'soft', 0);
    if (es > 0) al = gauss(gl, 'als', al, es * px);
    // the matte for the effects after this one
    const mt = own(gl, `matte:${e.id}`, rw, rh, 'rgba8');
    pass(gl, 'matteout', MATTEOUT, mt, { u_src: al.tex });
    // 7-8. background, light wrap, colour, composite
    const view = ['final', 'matte', 'spill', 'plate'].indexOf(opt(e, 'view', 'final', ['final', 'matte', 'spill', 'plate'] as const));
    const mode = opt(e, 'mode', 'color', ['color', 'image', 'video', 'blur', 'transparent'] as const);
    const wrap = clamp01(num(e, 'wrap', 0.3));
    const tone = opt(e, 'spill_tone', 'background', ['background', 'grey', 'color', 'none'] as const);
    let bgT: Target | null = null;
    let glow: Own | null = null;
    let tn: Own | null = null;
    const temps: Target[] = [];
    if (view === 0 && mode !== 'transparent') {
      bgT = background(C, e, mode, cur, al, temps);
      if (wrap > 0 || tone === 'background') {
        const pre = own(gl, 'wpre', Math.floor(rw / 4), Math.floor(rh / 4));
        pass(gl, 'pre4', PRE4, pre, { u_src: bgT.tex, u_alpha: al.tex, i_what: 1 });
        const wb = gauss(gl, 'wb', pre, Math.max(1, (0.012 * Math.min(rw, rh)) / 4));
        glow = own(gl, 'glow', pre.w, pre.h);
        pass(gl, 'wfin', WFIN, glow, { u_src: wb.tex, u_wrap: wrap, i_tone: 0 });
        tn = own(gl, 'tn', pre.w, pre.h);
        pass(gl, 'wfin', WFIN, tn, { u_src: wb.tex, u_wrap: wrap, i_tone: 1 });
      }
    }
    let iTone = tone === 'none' ? 0 : 1;
    let tc = [1, 1, 1];
    if (tone === 'color') {
      const c = col(e.o.spill_color, [255, 255, 255, 255]);
      const lu = c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
      tc = [c[0] / Math.max(lu, 0.1), c[1] / Math.max(lu, 0.1), c[2] / Math.max(lu, 0.1)];
    } else if (tone === 'background' && tn) iTone = 2;
    const meth = opt(e, 'despill_method', 'limit', ['limit', 'average'] as const) === 'limit' ? 0 : 1;
    const db = clamp01(num(e, 'despill_balance', 0.5));
    const cu: Record<string, U> = {
      u_alpha: al.tex, u_a: a.tex, u_Pq: Pq?.tex ?? null, u_Igp: Igp?.tex ?? null, u_wp: wp?.tex ?? null, u_fp: fp?.tex ?? null,
      u_bgT: bgT?.tex ?? null, u_glow: glow?.tex ?? null, u_tn: tn?.tex ?? null,
      i_plate: iPlate, i_s: s, i_view: view, i_meth: meth, i_tone: iTone, i_bgon: bgT ? 1 : 0, i_wrap: glow && wrap > 0 ? 1 : 0,
      u_S: S, u_tc: tc, u_gsc: [gw / rw, gh / rh], u_dw: weights(db), u_unmix: clamp01(num(e, 'unmix', 1)), u_ds: clamp01(num(e, 'despill', 1)),
      u_dbal: db, u_lk: LUMA[k], ...ku,
    };
    if (view === 0 && mode === 'transparent') {
      const lift = own(gl, `lift:${e.id}`, rw, rh, 'rgba8');
      gl.bindTarget(lift);
      gl.draw(gl.fx('ck-comp', COMP), { u_src: cur.tex, ...cu, i_out: 1 });
      C.filter(gl.fx('ck-black', BLACK), {});
      C.lift = () => {
        C.quad(lift, [C.W, 0, 0, 0, C.H, 0]);
        setMatte(C, mt);
      };
    } else C.filter(gl.fx('ck-comp', COMP), { ...cu, i_out: 0 });
    for (const t of temps) gl.release(t);
    setMatte(C, mt);
  },
});

/** the frame's person matte becomes the key's matte (in the current picture's space) */
function setMatte(C: Frame, mt: Target) {
  void C.hasMatte;
  C.matteTex = mt.tex;
  C.matte = { M: I3, rect: [0, 0, C.W, C.H], gain: 1, wrap: [0, 0] };
}

/** the frame's matte uniforms for a pass drawn outside Frame.filter */
function matteU(C: Frame): Record<string, U> {
  const m = C.matte;
  return { u_matte: C.matteTex, u_mM: m.M, u_mRect: m.rect, u_mGain: C.matteTex ? m.gain : 0, u_mWrap: m.wrap };
}

/** the new background at full size into an 8-bit target (the caller releases it through temps) */
function background(C: Frame, e: Fx, mode: string, cur: Target, al: Own, temps: Target[]): Target {
  const gl = C.gl;
  const out = gl.target(C.rw, C.rh);
  temps.push(out);
  const bright = num(e, 'bright', 0);
  if (mode === 'image' || mode === 'video') {
    const pic = picture(C, e, mode, temps);
    if (pic) {
      pass(gl, 'bg', BG, out, { u_src: cur.tex, u_pic: pic.tex.tex, i_bg: 1, u_uv: pic.uv, u_bright: bright });
      return out;
    }
    mode = 'color';
  }
  if (mode === 'blur') {
    const pre = own(gl, 'bpre', Math.floor(C.rw / 4), Math.floor(C.rh / 4));
    pass(gl, 'pre4', PRE4, pre, { u_src: cur.tex, u_alpha: al.tex, i_what: 0 });
    const b = gauss(gl, 'bblur', pre, (Math.max(0.5, num(e, 'blur', 1)) * 0.02 * C.rh) / 4);
    pass(gl, 'bg', BG, out, { u_src: cur.tex, u_blur: b.tex, i_bg: 2, u_bright: bright });
    return out;
  }
  pass(gl, 'bg', BG, out, { u_src: cur.tex, i_bg: 0, u_col: col(e.o.color, [22, 22, 26, 255]) });
  return out;
}

/** an image / video background as a texture and its cover window (effects_bg._source / background.ts) */
function picture(C: Frame, e: Fx, mode: string, temps: Target[]): { tex: Tex; uv: number[] } | null {
  const gl = C.gl;
  const it = items(e.o.source)[0];
  if (!it) return null;
  const url = it.kind === 'own' ? C.S.cutUrl : C.S.mediaUrl(it.kind === 'clip' ? it.src : it.path);
  if (!url) return null;
  const isVid = it.kind !== 'path' || /\.(mp4|mov|m4v|webm|mkv)$/i.test(it.path);
  const t0 = it.kind === 'path' ? 0 : it.t;
  let tex: Tex | null = null;
  if (mode === 'video' && isVid) tex = C.S.video(`ckbg:${e.id}`, url, t0 + C.lt, C.fps);
  else tex = isVid ? C.S.image(`ckbg:${it.raw}`, url, t0) : C.S.image(`ckbg:${it.raw}`, url);
  if (!tex) {
    C.S.pending('background media');
    return null;
  }
  if (it.kind === 'own') {
    const fi = Math.max(0, Math.min(C.S.meta.n - 1, Math.round((t0 + (mode === 'video' ? C.lt : 0)) * C.fps)));
    const g = C.S.graded(tex, C.S.meta.shot[fi] ?? 0);
    temps.push(g);
    tex = g;
  }
  const sc = Math.max(C.W / tex.w, C.H / tex.h);
  const rw = Math.max(C.W, Math.round(tex.w * sc));
  const rh = Math.max(C.H, Math.round(tex.h * sc));
  let uv = [Math.trunc((rw - C.W) / 2) / rw, Math.trunc((rh - C.H) * 0.4) / rh, C.W / rw, C.H / rh];
  const dof = num(e, 'dof', 0);
  if (dof > 0) {
    const cov = gl.target(C.rw, C.rh);
    gl.bindTarget(cov);
    gl.draw(gl.p.warp, { u_src: tex.tex, u_inv: [uv[2], 0, uv[0] * C.W, 0, uv[3], uv[1] * C.H], u_border: 1 });
    const b = C.blurred(Math.max(0.5, dof * 0.02 * (C.H / 4)) * 4, 4, cov);
    gl.release(cov);
    temps.push(b);
    tex = b;
    uv = [0, 0, 1, 1];
  }
  return { tex, uv };
}
