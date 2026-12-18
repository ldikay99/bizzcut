// Grade lane (studio/filters.py): colour filters as 3-D LUTs blended by strength, plus vignette, grain, sharpen,
// blur. Same params, same strength maths (mix, mix_end, fade_in/out with ease_inout, Table.at's 1/64 steps).
import type { Fx } from '../anim';
import { clamp, easeInout, flag, num, rgb } from '../anim';
import type { ColourFn, V3 } from '../colour';
import { LOOKS, LUT_N, buildTable, bw, cubeFn, parseCube, parsePoints, pchip, protect, saturate, splitTone, tone, whiteBalance } from '../colour';
import type { Frame, State } from '../frame';
import { register } from '../frame';

function strength(C: Frame, e: Fx): number {
  let m = num(e, 'mix', 1.0);
  if (e.o.mix_end !== undefined && e.o.mix_end !== null && e.o.mix_end !== '') m += (num(e, 'mix_end', m) - m) * clamp(C.lt / e.d);
  const fi = num(e, 'fade_in', 0);
  const fo = num(e, 'fade_out', 0);
  if (fi > 0) m *= easeInout(C.lt / fi);
  if (fo > 0) m *= easeInout((e.d - C.lt) / fo);
  return clamp(m);
}

function lutOf(C: Frame, st: State, build: () => ColourFn | null): { tex3: WebGLTexture } | null {
  let t = st.get('lut') as { tex3: WebGLTexture } | null | undefined;
  if (t === undefined) {
    const fn = build();
    t = fn ? { tex3: C.gl.tex3D(LUT_N, buildTable(fn)) } : null;
    st.set('lut', t);
  }
  return t;
}

function applyLut(C: Frame, lut: { tex3: WebGLTexture } | null, k: number) {
  if (!lut || k <= 0.004) return;
  const q = Math.round(k * 64) / 64;
  C.filter(C.gl.p.lut3, { u_lut: lut, u_n: LUT_N, u_k: q });
}

function colourFx(name: string, build: (e: Fx) => ColourFn) {
  register({
    name,
    draw(C, e, st) {
      applyLut(C, lutOf(C, st, () => build(e)), strength(C, e));
    },
  });
}

const g = (e: Fx, k: string, d = 0) => num(e, k, d);
const colourArg = (v: unknown, d: V3): V3 => {
  const c = v === null || v === undefined || v === '' ? d : rgb(v, d);
  return [c[0] / 255, c[1] / 255, c[2] / 255];
};

colourFx('adjust', (e) => {
  const p = { stops: g(e, 'exposure'), contrast: g(e, 'contrast'), highlights: g(e, 'highlights'), shadows: g(e, 'shadows'), whites: g(e, 'whites'), blacks: g(e, 'blacks') };
  const t = g(e, 'temperature');
  const m = g(e, 'tint');
  const s = g(e, 'saturation', 1);
  const v = g(e, 'vibrance');
  const f: ColourFn = (x) => {
    let y = whiteBalance(x, t, m);
    y = tone(y, p);
    return s !== 1 || v ? saturate(y, s, v) : y;
  };
  return protect(f, g(e, 'protect_skin', 0));
});
colourFx('exposure', (e) => {
  const st = num(e, 'stops', 0.5);
  const soft = flag(e, 'soft_clip', true);
  return (x) => tone(x, { stops: st, soft_clip: soft });
});
colourFx('contrast', (e) => {
  const a = num(e, 'amount', 0.25);
  const p = num(e, 'pivot', 0.5);
  return (x) => tone(x, { contrast: a, pivot: p });
});
colourFx('saturation', (e) => {
  const s = num(e, 'saturation', 1.2);
  const v = num(e, 'vibrance', 0);
  return protect((x) => saturate(x, s, v), num(e, 'protect_skin', 0));
});
colourFx('white-balance', (e) => {
  const t = num(e, 'temperature', 20);
  const m = num(e, 'tint', 0);
  return protect((x) => whiteBalance(x, t, m), num(e, 'protect_skin', 0));
});
colourFx('curves', (e) => {
  const cs: Record<string, [number[], number[]] | null> = {};
  for (const [k, d] of [['master', '0,0 0.25,0.21 0.75,0.8 1,1'], ['red', ''], ['green', ''], ['blue', '']] as const)
    cs[k] = parsePoints(k in e.o ? e.o[k] : d);
  return (x) => {
    let y: V3 = [clamp(x[0]), clamp(x[1]), clamp(x[2])];
    const M = cs.master;
    if (M) y = [pchip(M[0], M[1], y[0]), pchip(M[0], M[1], y[1]), pchip(M[0], M[1], y[2])];
    (['red', 'green', 'blue'] as const).forEach((k, ch) => {
      const c = cs[k];
      if (c) y[ch] = pchip(c[0], c[1], y[ch]);
    });
    return [clamp(y[0]), clamp(y[1]), clamp(y[2])];
  };
});
colourFx('black-white', (e) => {
  const mix: V3 = [num(e, 'red', 0.3), num(e, 'green', 0.59), num(e, 'blue', 0.11)];
  const con = num(e, 'contrast', 0.15);
  const tc = e.o.tone;
  const ta = num(e, 'tone_amount', 0.35);
  if (!con && !tc) return (x) => {
    const l = x[0] * mix[0] + x[1] * mix[1] + x[2] * mix[2];
    return [l, l, l];
  };
  return (x) => bw(x, mix, con, tc ? colourArg(tc, [0, 0, 0]) : null, ta);
});
colourFx('split-tone', (e) => {
  const sc = rgb(e.o.shadows, [31, 111, 120]);
  const hc = rgb(e.o.highlights, [240, 163, 94]);
  const bal = num(e, 'balance', 0);
  const amt = num(e, 'amount', 0.4);
  return protect((x) => splitTone(x, sc, hc, bal, amt), num(e, 'protect_skin', 0.4));
});

// .cube: fetched through the preview file route and parsed here
register({
  name: 'lut',
  draw(C, e, st) {
    const path = String(e.o.file ?? '');
    if (!path) return;
    let cube = st.get('cube') as ReturnType<typeof parseCube> | 'loading' | 'error' | undefined;
    if (cube === undefined) {
      st.set('cube', 'loading');
      const url = C.S.mediaUrl(path);
      if (url)
        void fetch(url)
          .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
          .then((t) => st.set('cube', parseCube(t)))
          .catch(() => st.set('cube', 'error'));
      cube = 'loading';
    }
    if (cube === 'loading') {
      C.S.pending('lut file');
      return;
    }
    if (cube === 'error') return;
    const c = cube;
    applyLut(C, lutOf(C, st, () => cubeFn(c)), strength(C, e) * num(e, 'intensity', 1.0));
  },
});

// ---------- spatial ----------
const VIG = `
uniform sampler2D u_src;
uniform float u_amount, u_size, u_round, u_feather;
uniform vec2 u_center;
uniform vec3 u_col;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 p = v_px / u_eng - u_center;
  float sy = 1.0 + (u_eng.y / u_eng.x - 1.0) * clamp(u_round, 0.0, 1.0);
  float d = sqrt(4.0 * p.x * p.x + 4.0 * p.y * p.y * sy * sy) / max(u_size, 0.05);
  float w = 1.0 - smoothstep(1.0 - u_feather, 1.0 + u_feather * 0.6, d);
  float a = 1.0 - u_amount + u_amount * w;
  o = vec4(s.rgb * a + u_col * (1.0 - a), s.a);
}`;

export function vignette(C: Frame, amount: number, size = 0.75, roundness = 0, feather = 0.5, col: readonly number[] = [0, 0, 0], center: [number, number] = [0.5, 0.5]) {
  if (amount <= 0) return;
  C.filter(C.gl.fx('vignette', VIG), { u_amount: amount, u_size: size, u_round: roundness, u_feather: feather, u_center: center, u_col: [col[0] / 255, col[1] / 255, col[2] / 255] });
}

register({
  name: 'vignette',
  draw(C, e) {
    const k = strength(C, e);
    let amt = num(e, 'amount', 0.35);
    let col: readonly number[] = e.o.color ? rgb(e.o.color, [0, 0, 0]) : [0, 0, 0];
    if (amt < 0) {
      amt = -amt;
      col = [255, 255, 255];
    }
    let center: [number, number] = [0.5, 0.5];
    if (String(e.o.center ?? 'frame') === 'face') center = [Math.round((C.fx / C.W) * 40) / 40, Math.round(((C.fy + C.fw * 0.6) / C.H) * 40) / 40];
    vignette(C, amt * k, num(e, 'size', 0.75), num(e, 'roundness', 0), num(e, 'feather', 0.5), col, center);
  },
});

// film grain: gaussian value noise at grain size, moved every frame, mid-tone weighted like filters.grain
const GRAIN = `
uniform sampler2D u_src;
uniform float u_amount, u_size, u_chroma, u_seed;
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float u01(vec2 c, uint salt) { ivec2 i = ivec2(c); return (float(pcg(uint(i.x) + pcg(uint(i.y) + pcg(salt)))) + 0.5) / 4294967296.0; }
float gauss(vec2 c) { float a = u01(c, 1u), b = u01(c, 2u); return sqrt(-2.0 * log(a)) * cos(6.2831853 * b); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = gauss(i), b = gauss(i + vec2(1, 0)), c = gauss(i + vec2(0, 1)), d = gauss(i + vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.6;
}
void main() {
  vec4 s = texture(u_src, v_uv);
  float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  float resp = (2.4 * (1.0 - l) * l + 0.35) * 0.08 * u_amount;
  vec2 p = v_px / u_size + vec2(u_seed * 37.0, u_seed * 91.0);
  float n0 = noise(p);
  vec3 n = vec3(n0);
  if (u_chroma > 0.0) n = mix(vec3(n0), vec3(n0, noise(p + 53.1), noise(p + 97.7)), u_chroma);
  o = vec4(s.rgb + n * resp, s.a);
}`;

export function grain(C: Frame, amount: number, size = 1.2, chroma = 0, seed = 0, animated = true) {
  if (amount <= 0.0) return;
  const u = C.W / 1080;
  const fi = animated ? C.i : 0;
  C.filter(C.gl.fx('grain', GRAIN), { u_amount: amount, u_size: Math.max(0.5, size * u), u_chroma: chroma, u_seed: ((fi * 7919 + seed) % 9973) + 0.5 });
}

register({
  name: 'grain',
  draw(C, e) {
    const k = strength(C, e);
    grain(C, num(e, 'amount', 0.35) * k, num(e, 'size', 1.2), num(e, 'chroma', 0), Math.trunc(num(e, 'seed', 0)), flag(e, 'animated', true));
  },
});

register({
  name: 'film-look',
  draw(C, e, st) {
    const look = LOOKS[String(e.o.look ?? 'teal-orange')] ?? LOOKS['teal-orange'];
    const k = strength(C, e);
    const ps = num(e, 'protect_skin', String(e.o.look ?? 'teal-orange') !== 'noir' ? 0.5 : 0);
    applyLut(C, lutOf(C, st, () => protect(look.fn, ps)), k);
    const v = num(e, 'vignette', look.vignette) * k;
    if (v > 0.005) vignette(C, v, 0.8, 0.0, 0.55, [0, 0, 0]);
    const gr = num(e, 'grain', look.grain) * k;
    if (gr > 0.005) grain(C, gr, 1.3, 0.15);
  },
});

const SHARP = `
uniform sampler2D u_src;
uniform sampler2D u_blur;
uniform float u_amt, u_th;
void main() {
  vec4 s = texture(u_src, v_uv);
  float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  float b = dot(texture(u_blur, v_uv).rgb, vec3(0.299, 0.587, 0.114));
  float d = l - b;
  if (u_th > 0.0) d *= clamp(abs(d) / u_th, 0.0, 1.0);
  o = vec4(s.rgb + d * u_amt, s.a);
}`;

register({
  name: 'sharpen',
  draw(C, e) {
    const amt = num(e, 'amount', 0.6) * strength(C, e);
    if (amt <= 0.005) return;
    const r = Math.max(0.4, (num(e, 'radius', 1.2) * C.W) / 1080);
    const b = C.blurred(r, 1);
    C.filter(C.gl.fx('sharpen', SHARP), { u_blur: b.tex, u_amt: amt, u_th: num(e, 'threshold', 0) });
    C.release(b);
  },
});

const BLURMIX = `
uniform sampler2D u_src;
uniform sampler2D u_blur;
uniform float u_k;
uniform int i_mode; // 0 gaussian, 1 tilt, 2 background
uniform float u_focus, u_band, u_feather, u_angle;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec4 b = texture(u_blur, v_uv);
  if (i_mode == 0) { o = mix(s, b, u_k); return; }
  float wt;
  if (i_mode == 1) {
    float a = radians(u_angle);
    float d = (v_px.y / u_eng.y - u_focus) * cos(a) - (v_px.x / u_eng.x - 0.5) * sin(a) * u_eng.x / u_eng.y;
    wt = 1.0 - smoothstep(u_band / 2.0, u_band / 2.0 + max(0.02, u_feather), abs(d));
  } else wt = matteAt(v_px);
  float sharp = wt * u_k + (1.0 - u_k);
  o = s * sharp + b * (1.0 - sharp);
}`;

register({
  name: 'blur',
  draw(C, e) {
    const k = strength(C, e);
    const mode = String(e.o.mode ?? 'gaussian');
    if (k <= 0.004) return;
    const sigma = Math.max(0.5, (num(e, 'radius', 12) * C.W) / 1080);
    const q = sigma < 3 ? 1 : Math.min(16, sigma / 1.6);
    const b = C.blurred(sigma, q);
    const m = mode === 'tilt' ? 1 : mode === 'background' ? 2 : 0;
    C.filter(
      C.gl.fx('blurmix', BLURMIX),
      { u_blur: b.tex, u_k: k, i_mode: m, u_focus: num(e, 'focus', 0.45), u_band: num(e, 'band', 0.22), u_feather: num(e, 'feather', 0.18), u_angle: num(e, 'angle', 0) },
      m === 2,
    );
    C.release(b);
  },
});
