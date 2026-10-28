// Camera moves (vendor/fx.py lean-in, studio/motion.py zoom-point / shake) and transitions (effects_pro.py whip,
// zoom-blur, flash; motion.py push-transition, slide, spin, dissolve, light-leak, flare).
import type { Fx } from '../anim';
import { clamp, col, easeInout, easeOut, num, txt } from '../anim';
import type { Mat3, Target } from '../gl';
import type { Frame } from '../frame';
import { register } from '../frame';
import { PyRandom } from '../pyrandom';

// ---------- camera ----------
register({
  name: 'lean-in',
  draw(C, e) {
    const z = num(e, 'zoom', 1.45);
    C.faceCam(1 + (z - 1) * easeOut(C.lt / num(e, 'speed', 0.18)), 0.42);
  },
});

register({
  name: 'zoom-point',
  draw(C, e) {
    const z = num(e, 'zoom', 1.6);
    const tIn = num(e, 'in', 0.45);
    const tOut = num(e, 'out', 0.45);
    const ez = { snap: easeOut, linear: (x: number) => clamp(x) }[txt(e, 'ease', 'smooth')] ?? easeInout;
    const k = ez(C.lt / Math.max(tIn, 1e-3)) * (tOut > 0 ? ez((e.d - C.lt) / tOut) : 1);
    let cx: number;
    let cy: number;
    if (txt(e, 'target', 'point') === 'face') {
      cx = C.fx;
      cy = C.fy + C.fw * 0.25;
    } else {
      cx = num(e, 'x', 0.5) * C.W;
      cy = num(e, 'y', 0.5) * C.H;
    }
    C.zoomAt(1 + (z - 1) * k, cx, cy);
  },
});

function noise1(t: number, seed: number, f: number): number {
  const r = new PyRandom(seed);
  let s = 0;
  for (const [m, w] of [[1.0, 0.5], [2.13, 0.3], [3.71, 0.2]]) s += Math.sin(t * f * m + r.uniform(0, 6.283)) * w;
  return s;
}

/** cv2.getRotationMatrix2D(center, angle, scale) */
export function rotMat(cx: number, cy: number, angle: number, scale: number): Mat3 {
  const a = (angle * Math.PI) / 180;
  const al = scale * Math.cos(a);
  const be = scale * Math.sin(a);
  return [al, be, (1 - al) * cx - be * cy, -be, al, be * cx + (1 - al) * cy];
}

register({
  name: 'shake',
  draw(C, e) {
    const u = C.W / 1080;
    const amp = num(e, 'amount', 18) * u;
    const fq = num(e, 'freq', 9.0);
    const rot = num(e, 'rotation', 1.2);
    const seed = Math.trunc(num(e, 'seed', 1));
    const t = C.lt;
    const env = clamp(C.lt / 0.05) * clamp((e.d - C.lt) / 0.12);
    const k = env * (txt(e, 'decay', 'out') === 'out' ? Math.exp(-t * num(e, 'decay_rate', 3.0)) : 1);
    if (k < 0.01) return;
    const dx = noise1(t, seed, fq) * amp * k;
    const dy = noise1(t, seed + 7, fq * 1.1) * amp * k;
    const da = noise1(t, seed + 13, fq * 0.8) * rot * k;
    const z = 1 + (amp * 2.2 + Math.abs(rot) * C.W * 0.009) / C.W;
    const M = rotMat(C.W / 2, C.H / 2, da, z);
    M[2] += dx;
    M[5] += dy;
    C.warp(M);
  },
});

// ---------- transitions ----------
/** effects_pro._at / motion._at: the cut, clip-local */
function at(e: Fx): number {
  return e.o.at !== undefined && e.o.at !== null && e.o.at !== '' ? num(e, 'at', 0) - e.start : e.d / 2;
}

/** effects_pro._phase: p rises 0->1 into the cut and falls after it; side -1 before, +1 after */
function phase(C: Frame, e: Fx): [number, number] {
  const a = at(e);
  if (C.lt < a) return [(C.lt / Math.max(a, 1e-3)) ** 2, -1];
  return [(1 - (C.lt - a) / Math.max(e.d - a, 1e-3)) ** 2, 1];
}

register({
  name: 'whip',
  draw(C, e) {
    const [p, side] = phase(C, e);
    const s = num(e, 'strength', 1.0);
    const d = txt(e, 'dir', 'left');
    const horiz = d === 'left' || d === 'right';
    const sign = d === 'left' || d === 'up' ? -1 : 1;
    const L = horiz ? C.W : C.H;
    const off = Math.round((side > 0 ? -side * sign : sign) * p * L * 0.55 * s);
    if (off) C.warp(horiz ? [1, 0, off, 0, 1, 0] : [1, 0, 0, 0, 1, off], 3);
    if (off) {
      if (horiz) C.fx = ((C.fx % C.W) + C.W) % C.W;
      else C.fy = ((C.fy % C.H) + C.H) % C.H;
    }
    const k = Math.trunc(p * L * 0.22 * s) | 1;
    if (k > 2) C.motionBlur(k, horiz);
  },
});

const ZOOMBLUR = `
uniform sampler2D u_src;
uniform vec2 u_c;
uniform float u_a;
void main() {
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 5; j++) {
    float z = 1.0 + u_a * (1.0 + 0.09 * float(j));
    vec2 q = reflectPx((v_px - u_c) / z + u_c);
    acc += texture(u_src, q / u_eng);
  }
  o = acc / 5.0;
}`;

register({
  name: 'zoom-blur',
  draw(C, e) {
    const [p] = phase(C, e);
    const amt = num(e, 'amount', 0.45);
    if (p < 0.01) return;
    const [cx, cy] = C.fw > C.W * 0.06 ? [C.fx, C.fy] : [C.W / 2, C.H / 2];
    C.filter(C.gl.fx('zoomblur', ZOOMBLUR), { u_c: [cx, cy], u_a: amt * p });
    const z = 1 + amt * p * 1.18;
    const M: Mat3 = [z, 0, cx - z * cx, 0, z, cy - z * cy];
    C.moveMatte(M);
    C.fx = cx + (C.fx - cx) * z;
    C.fy = cy + (C.fy - cy) * z;
    C.fw *= z;
  },
});

register({
  name: 'flash',
  draw(C, e) {
    const a0 = at(e);
    const half = Math.max(0.04, Math.min(a0, e.d - a0));
    const a = clamp(1 - Math.abs(C.lt - a0) / half) ** 1.6 * num(e, 'amount', 0.85);
    if (a <= 0) return;
    const g = num(e, 'glow', 0.6);
    if (g > 0) {
      // bloom: the highlights, blurred at 1/8 size, spill light into the frame first
      // (the picture is drawn first: materializing it binds its own target)
      const src = C.materialize();
      const hl = C.gl.target(Math.max(8, Math.round(C.rw / 8)), Math.max(8, Math.round(C.rh / 8)));
      C.gl.bindTarget(hl);
      C.gl.draw(C.gl.fx('highlights', HIGHLIGHTS), { u_src: src.tex });
      const bl = C.blurred(Math.max(2.0, (C.W / 8) * 0.035) * 8, 8, hl);
      C.release(hl);
      C.filter(C.gl.fx('flashglow', FLASHGLOW), { u_bl: bl.tex, u_k: a * g * 1.6 });
      C.release(bl);
    }
    C.fill(0, 0, C.W, C.H, [255, 255, 255], a);
  },
});

const FLASHGLOW = `uniform sampler2D u_src; uniform sampler2D u_bl; uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  o = vec4(min(s.rgb + texture(u_bl, v_uv).rgb * u_k, 1.0), s.a);
}`;
const HIGHLIGHTS = `uniform sampler2D u_src;
void main() { vec3 h = clamp((texture(u_src, v_uv).rgb - 0.55) / 0.45, 0.0, 1.0); o = vec4(h * h, 1.0); }`;

/** motion.ab: progress through the transition and the A (before the cut) / B (after) pictures */
function ab(C: Frame, e: Fx): { p: number; A: Target | null; B: Target | null; own: Target | null } {
  const a = at(e);
  const cut = Math.round((e.start + a) * C.fps);
  if (C.lt < a) {
    const own = C.snapshot();
    return { p: clamp((0.5 * C.lt) / Math.max(a, 1e-3)), A: own, B: C.S.cutFrame(cut), own };
  }
  const own = C.snapshot();
  return { p: clamp(0.5 + (0.5 * (C.lt - a)) / Math.max(e.d - a, 1e-3)), A: C.S.cutFrame(cut - 1), B: own, own };
}

function dirOf(e: Fx): [boolean, number] {
  const d = txt(e, 'dir', 'left');
  return [d === 'left' || d === 'right', d === 'left' || d === 'up' ? -1 : 1];
}

function speed(C: Frame, e: Fx, p: number, L: number): number {
  return ((1.5 * (1 - Math.abs(2 * p - 1)) ** 0.8 * L) / Math.max(1, e.d * C.fps)) * num(e, 'blur', 1.0);
}

const PUSH = `
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float u_s, u_L, u_sg, u_h;
void main() {
  float x = u_h > 0.5 ? v_px.x : v_px.y;
  vec2 uv = v_uv;
  float xa = x - u_sg * u_s;
  if (xa >= 0.0 && xa < u_L) {
    if (u_h > 0.5) uv.x = xa / u_L; else uv.y = xa / u_L;
    o = texture(u_a, uv);
  } else {
    float xb = x - u_sg * (u_s - u_L);
    if (u_h > 0.5) uv.x = xb / u_L; else uv.y = xb / u_L;
    o = texture(u_b, uv);
  }
}`;

const SLIDE = `
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float u_s, u_s4, u_L, u_sg, u_h, u_sw;
void main() {
  float x = u_h > 0.5 ? v_px.x : v_px.y;
  vec2 uv = v_uv;
  // B on top
  float xb = x - u_sg * (u_s - u_L);
  bool inB = u_sg < 0.0 ? x >= u_L - u_s : x < u_s;
  if (inB && u_s > 0.0) {
    if (u_h > 0.5) uv.x = xb / u_L; else uv.y = xb / u_L;
    o = texture(u_b, uv);
    return;
  }
  // A with a little parallax (uncovered parts keep A)
  float xa = x - u_sg * u_s4;
  if (xa >= 0.0 && xa < u_L) { if (u_h > 0.5) uv.x = xa / u_L; else uv.y = xa / u_L; }
  vec4 c = texture(u_a, uv);
  // soft shadow ahead of B's leading edge
  float edge = u_L - u_s;
  if (edge > 0.0 && u_s > 0.0) {
    float n = min(u_sw, edge);
    float k;
    if (u_sg < 0.0) k = (x - (edge - n)) / max(n - 1.0, 1.0);
    else k = 1.0 - (x - (u_L - edge)) / max(n - 1.0, 1.0);
    bool inS = u_sg < 0.0 ? (x >= edge - n && x < edge) : (x >= u_L - edge && x < u_L - edge + n);
    if (inS) c.rgb *= mix(1.0, 0.5, clamp(k, 0.0, 1.0));
  }
  o = c;
}`;

function twoPictures(C: Frame, e: Fx, run: (p: number, A: Target, B: Target) => void) {
  const { p, A, B, own } = ab(C, e);
  if (!A || !B) {
    C.release(own);
    C.S.pending('transition frame');
    return;
  }
  run(p, A, B);
  C.release(own);
}

register({
  name: 'push-transition',
  draw(C, e) {
    twoPictures(C, e, (p, A, B) => {
      const [horiz, sg] = dirOf(e);
      const L = horiz ? C.W : C.H;
      const s = Math.round(easeInout(p) * L);
      C.filter(C.gl.fx('push', PUSH), { u_a: A.tex, u_b: B.tex, u_s: s, u_L: L, u_sg: sg, u_h: horiz ? 1 : 0 });
      C.motionBlur(speed(C, e, p, L), horiz);
    });
  },
});

register({
  name: 'slide',
  draw(C, e) {
    twoPictures(C, e, (p, A, B) => {
      const [horiz, sg] = dirOf(e);
      const L = horiz ? C.W : C.H;
      const s = Math.round(easeInout(p) * L);
      C.filter(C.gl.fx('slide', SLIDE), { u_a: A.tex, u_b: B.tex, u_s: s, u_s4: Math.trunc(s * 0.25), u_L: L, u_sg: sg, u_h: horiz ? 1 : 0, u_sw: Math.trunc((48 * C.W) / 1080) });
      C.motionBlur(speed(C, e, p, L) * 0.8, horiz);
    });
  },
});

const DISSOLVE = `
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float u_q;
void main() { o = mix(texture(u_a, v_uv), texture(u_b, v_uv), u_q); }`;

register({
  name: 'dissolve',
  draw(C, e) {
    twoPictures(C, e, (p, A, B) => C.filter(C.gl.fx('dissolve', DISSOLVE), { u_a: A.tex, u_b: B.tex, u_q: easeInout(p) }));
  },
});

const SPIN = `
uniform sampler2D u_a;
uniform float u_ang, u_zoom, u_spread;
uniform int i_n;
void main() {
  vec4 acc = vec4(0.0);
  vec2 c = u_eng * 0.5;
  int n = max(i_n, 1);
  for (int j = 0; j < 16; j++) {
    if (j >= n) break;
    float a = radians(u_ang + (n > 1 ? (float(j) / float(n - 1) - 0.5) * u_spread : 0.0));
    // inverse of cv2.getRotationMatrix2D(c, a, zoom)
    vec2 d = (v_px - c) / u_zoom;
    vec2 q = c + vec2(cos(a) * d.x - sin(a) * d.y, sin(a) * d.x + cos(a) * d.y);
    acc += texture(u_a, reflectPx(q) / u_eng);
  }
  o = acc / float(n);
}`;

register({
  name: 'spin',
  draw(C, e) {
    twoPictures(C, e, (p, A, B) => {
      const deg = (num(e, 'angle', 180) / 2) * (txt(e, 'dir', 'cw') === 'ccw' ? -1 : 1);
      const [src, a] = p < 0.5 ? [A, deg * (2 * p) ** 2] : [B, -deg * (2 * (1 - p)) ** 2];
      const zoom = 1 + 0.3 * (1 - Math.abs(2 * p - 1)) ** 1.5;
      const spread = ((Math.abs(deg) * 4 * (1 - Math.abs(2 * p - 1))) / Math.max(1, e.d * C.fps)) * num(e, 'blur', 1.0);
      const n = Math.trunc(clamp(spread / 1.2, 1, 16));
      C.filter(C.gl.fx('spin', SPIN), { u_a: src.tex, u_ang: a, u_zoom: zoom, u_spread: spread, i_n: n });
    });
  },
});

const LEAKS: Record<string, [number, number, number][]> = {
  warm: [[255, 120, 40], [255, 190, 90], [255, 70, 60]],
  golden: [[255, 190, 80], [255, 230, 150], [255, 150, 50]],
  pink: [[255, 90, 160], [255, 150, 120], [200, 80, 255]],
  cool: [[80, 160, 255], [150, 220, 255], [120, 90, 255]],
  rainbow: [[255, 70, 70], [255, 200, 60], [70, 200, 255]],
};

const LEAK = `
uniform sampler2D u_src;
uniform vec4 u_b[5];   // x0 - .4 + prog * 1.6 * sp, y0, r, -
uniform vec3 u_c[5];
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 p = v_px / u_eng;
  vec3 L = vec3(0.0);
  for (int j = 0; j < 5; j++) {
    vec2 d = vec2((p.x - u_b[j].x) / u_b[j].z, (p.y - u_b[j].y) / (u_b[j].z * 1.3));
    L += exp(-dot(d, d) * 2.2) * u_c[j];
  }
  L = clamp(L * u_k, 0.0, 0.92);
  o = vec4(s.rgb + L - s.rgb * L, s.a);
}`;

register({
  name: 'light-leak',
  draw(C, e, st) {
    const a = at(e);
    const amt = num(e, 'amount', 0.75);
    const env = clamp(C.lt / 0.05) * clamp((e.d - C.lt) / 0.05);
    const k = Math.exp(-(((C.lt - a) / Math.max(0.08, Math.min(a, e.d - a) * 0.62)) ** 2)) * amt * env;
    if (k < 0.01) return;
    const pal = LEAKS[txt(e, 'style', 'warm')] ?? LEAKS.warm;
    let blobs = st.get('blobs') as [number, number, number, [number, number, number], number][] | undefined;
    if (!blobs) {
      const rnd = new PyRandom(Math.trunc(num(e, 'seed', 4)));
      blobs = [];
      for (let j = 0; j < 5; j++) {
        const x0 = rnd.uniform(-0.3, 0.3);
        const y0 = rnd.uniform(0.1, 0.9);
        const r = rnd.uniform(0.35, 0.7);
        const cc = pal[j % pal.length];
        const sp = rnd.uniform(0.6, 1.3);
        blobs.push([x0, y0, r, cc, sp]);
      }
      st.set('blobs', blobs);
    }
    const prog = C.lt / Math.max(e.d, 1e-3);
    const prg = C.gl.fx('leak', LEAK);
    const gl = C.gl.gl;
    // array uniforms: set them directly
    C.materialize();
    gl.useProgram(prg);
    gl.uniform4fv(gl.getUniformLocation(prg, 'u_b'), new Float32Array(blobs.flatMap(([x0, y0, r, , sp]) => [x0 - 0.4 + prog * 1.6 * sp, y0, r, 0])));
    gl.uniform3fv(gl.getUniformLocation(prg, 'u_c'), new Float32Array(blobs.flatMap(([, , , cc]) => [cc[0] / 255, cc[1] / 255, cc[2] / 255])));
    C.filter(prg, { u_k: k });
  },
});

const FLARE = `
uniform sampler2D u_src;
uniform vec2 u_f;      // flare centre in grid units (q = 6)
uniform vec2 u_g;      // grid size w, h
uniform vec3 u_cc;
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float w = u_g.x, h = u_g.y;
  vec2 xy = v_px / u_eng * u_g;
  float dx = xy.x - u_f.x, dy = xy.y - u_f.y;
  float core = exp(-(dx * dx + dy * dy) / (2.0 * pow(w * 0.05, 2.0))) * 1.2;
  float streak = exp(-(dy * dy) / (2.0 * pow(h * 0.009, 2.0))) * exp(-abs(dx) / (w * 0.9)) * 1.4 + exp(-(dy * dy) / (2.0 * pow(h * 0.03, 2.0))) * exp(-abs(dx) / (w * 0.4)) * 0.35;
  float halo = exp(-(dx * dx + dy * dy) / (2.0 * pow(w * 0.3, 2.0))) * 0.35;
  vec3 L = core * vec3(1.0, 0.97, 0.92) + (streak * 0.9 + halo) * u_cc;
  vec2 gp = vec2(w / 2.0 + (w / 2.0 - u_f.x), h / 2.0 + (h / 2.0 - u_f.y));
  vec3 tr = vec3(0.5, 0.8, 1.15), rr = vec3(0.05, 0.09, 0.03), aa = vec3(0.25, 0.15, 0.3);
  for (int i = 0; i < 3; i++) {
    vec2 pp = u_f + (gp - u_f) * tr[i];
    vec2 d = xy - pp;
    L += exp(-dot(d, d) / (2.0 * pow(w * rr[i], 2.0))) * aa[i] * (u_cc * 0.6 + 0.4 * vec3(1.0, 0.8, 0.6));
  }
  L = clamp(clamp(L * u_k, 0.0, 1.5), 0.0, 1.0);
  o = vec4(s.rgb + L - s.rgb * L, s.a);
}`;

register({
  name: 'flare',
  draw(C, e) {
    const a = at(e);
    const amt = num(e, 'amount', 1.0);
    const k = Math.exp(-(((C.lt - a) / Math.max(0.08, Math.min(a, e.d - a) * 0.6)) ** 2)) * amt;
    if (k < 0.01) return;
    const cc = col(e, 'color', [120, 190, 255]);
    const w = Math.trunc(C.W / 6);
    const h = Math.trunc(C.H / 6);
    const prog = clamp(C.lt / Math.max(e.d, 1e-3));
    C.filter(C.gl.fx('flare', FLARE), { u_f: [(-0.15 + 1.3 * prog) * w, num(e, 'y', 0.38) * h], u_g: [w, h], u_cc: [cc[0] / 255, cc[1] / 255, cc[2] / 255], u_k: k });
  },
});
