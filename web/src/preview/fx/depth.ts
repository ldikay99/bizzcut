// studio/effects_objects.py, the depth effects: depth-focus, depth-front and photo-depth, drawn live from the same
// cached depth maps the engine reads (studio/depth.py: a map every 0.5 s with one linear correction per sample, two
// samples of the same shot mixed linearly, the person kept at one depth with the frame's matte). The maps of a 10 s
// window come from /api/projects/:id/depth/atlas (gzip; the server samples a stretch the first time it is asked), a
// still's depth from /api/projects/:id/depth/still. depth-focus and depth-front run first in the frame (anim.ts
// FIRST_FX), photo-depth in its row like a media clip.
import { clamp, num, txt } from '../anim';
import type { Frame } from '../frame';
import { register } from '../frame';
import type { GL, Target, U } from '../gl';
import { growMatte, inflate, projectOf, px, srcM } from './objects';

interface Sample {
  i: number;
  shot: number;
  a: number;
  b: number;
  person: number;
  map: Uint8Array;
  tex?: WebGLTexture;
}
interface Window {
  state: 'loading' | 'ready' | 'error';
  at: number;
  step: number;
  sw: number;
  sh: number;
  samples: Map<number, Sample>;
  gl: GL | null;
}

const WINDOW = 10;
const windows = new Map<string, Window>();
const REVALIDATE_MS = 15000;

/** parse a depth atlas: b'RSD1', uint32 K, sw, sh, float32 step, K x (int32 i, int32 shot, f32 a, b, person), maps */
export function parseDepth(buf: ArrayBuffer): { step: number; sw: number; sh: number; samples: Sample[] } {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31445352) throw new Error('bad depth atlas');
  const k = dv.getUint32(4, true);
  const sw = dv.getUint32(8, true);
  const sh = dv.getUint32(12, true);
  const step = dv.getFloat32(16, true);
  const samples: Sample[] = [];
  let o = 20;
  const maps = o + 20 * k;
  for (let j = 0; j < k; j++, o += 20) {
    samples.push({
      i: dv.getInt32(o, true), shot: dv.getInt32(o + 4, true), a: dv.getFloat32(o + 8, true), b: dv.getFloat32(o + 12, true), person: dv.getFloat32(o + 16, true),
      map: new Uint8Array(buf, maps + j * sw * sh, sw * sh),
    });
  }
  return { step, sw, sh, samples };
}

function windowOf(C: Frame, a: number): Window | null {
  const p = projectOf(C);
  if (!p) return null;
  const key = `${p.base}|${p.id}|${a}`;
  let w = windows.get(key);
  const fetchIt = (keep: Window | null) => {
    const x: Window = keep ?? { state: 'loading', at: performance.now(), step: 0.5, sw: 0, sh: 0, samples: new Map(), gl: null };
    x.at = performance.now();
    if (!keep) windows.set(key, x);
    fetch(`${p.base}/api/projects/${encodeURIComponent(p.id)}/depth/atlas?from=${a}&to=${a + WINDOW}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d = parseDepth(await inflate(r));
        for (const s of x.samples.values()) if (s.tex) x.gl?.deleteTex(s.tex);
        Object.assign(x, { step: d.step, sw: d.sw, sh: d.sh, samples: new Map(d.samples.map((s) => [s.i, s])), state: 'ready' as const });
      })
      .catch(() => {
        if (x.state !== 'ready') x.state = 'error';
      });
    return x;
  };
  if (!w) w = fetchIt(null);
  else if (w.state !== 'loading' && performance.now() - w.at > REVALIDATE_MS) fetchIt(w);
  if (w.state === 'loading') {
    C.S.pending('depth');
    return null;
  }
  return w.state === 'ready' ? w : null;
}

function texOf(gl: GL, w: Window, s: Sample): WebGLTexture {
  if (!s.tex) {
    w.gl = gl;
    s.tex = gl.texFromPixels(w.sw, w.sh, s.map, 'r8');
  }
  return s.tex;
}

/** depth.blend_at: the samples that make frame i (same shot only) and the weight of the second */
export function depthBlend(w: Window, i: number, fps: number, shot: number | null): [Sample, Sample, number] | null {
  const x = i / fps / w.step;
  const lo = Math.floor(x + 1e-6);
  const hi = Math.ceil(x - 1e-6);
  const a = w.samples.get(lo) ?? null;
  const b = w.samples.get(hi) ?? null;
  const ok = (s: Sample | null) => !!s && (shot === null || s.shot === shot);
  if (ok(a) && ok(b) && a !== b) return [a!, b!, (x - lo) / (hi - lo)];
  const pick = [a, b].filter(ok) as Sample[];
  if (!pick.length) return null;
  const s = pick.reduce((p, q) => (Math.abs(q.i - x) < Math.abs(p.i - x) ? q : p));
  return [s, s, 0];
}

const DEPTH = `uniform sampler2D u_da; uniform sampler2D u_db; uniform vec4 u_dab; uniform float u_dw; uniform mat3 u_dM;
float depthAt(vec2 px) {
  vec2 q = (u_dM * vec3(px, 1.0)).xy;
  if (q.x < 0.0 || q.y < 0.0 || q.x > u_eng.x || q.y > u_eng.y) return 0.0;
  vec2 uv = q / u_eng;
  float a = texture(u_da, uv).r * u_dab.x + u_dab.y;
  float b = texture(u_db, uv).r * u_dab.z + u_dab.w;
  return clamp(mix(a, b, u_dw), 0.0, 1.0);
}
`;

/** uniforms of depthAt and the person's depth at this frame (null person: none), or null while not loaded */
function depthU(C: Frame): { u: Record<string, U>; person: number | null } | null {
  const M = srcM(C);
  const fps = C.S.meta.fps;
  const t = C.i / fps;
  const a = Math.floor(t / WINDOW) * WINDOW;
  const w = windowOf(C, a);
  if (!w) return null;
  const shot = C.S.meta.shot[Math.max(0, Math.min(C.S.meta.n - 1, C.i))] ?? null;
  const b = depthBlend(w, C.i, fps, shot);
  if (!b) return null;
  const [sa, sb, k] = b;
  const pa = sa.person >= 0 ? sa.person * sa.a + sa.b : null;
  const pb = sb.person >= 0 ? sb.person * sb.a + sb.b : null;
  const person = pa === null ? pb : pb === null || sa === sb ? pa : pa * (1 - k) + pb * k;
  return { u: { u_da: texOf(C.gl, w, sa), u_db: texOf(C.gl, w, sb), u_dab: [sa.a, sa.b, sb.a, sb.b], u_dw: sa === sb ? 0 : k, u_dM: M }, person };
}

const ramp = (C: Frame, d: number, tin: number, tout: number) => (tin > 0 ? clamp(C.lt / tin) : 1) * (tout > 0 ? clamp((d - C.lt) / tout) : 1);

// ---------- depth-focus ----------
const FOCUS = `${DEPTH}
uniform sampler2D u_src; uniform sampler2D u_blur; uniform float u_focus; uniform float u_range; uniform float u_person; uniform int i_person; uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float n = depthAt(v_px);
  if (i_person == 1) n = mix(n, u_person, matteAt(v_px));
  float coc = clamp((abs(n - u_focus) - u_range * 0.5) / u_range, 0.0, 1.0) * u_k;
  o = vec4(mix(s.rgb, texture(u_blur, v_px / u_eng).rgb, coc), s.a);
}`;

register({
  name: 'depth-focus',
  draw(C, e) {
    const d = depthU(C);
    if (!d) return;
    const gl = C.gl;
    let focus = num(e, 'focus', -1);
    if (focus < 0) focus = d.person ?? 0.8;
    const usePerson = d.person !== null && !['0', 'false', 'no'].includes(String(e.o.person ?? true).toLowerCase());
    const b = C.blurred(px(C, num(e, 'amount', 18)), 4);
    C.filter(gl.fx('depth-focus', FOCUS), { ...d.u, u_blur: b.tex, u_focus: focus, u_range: Math.max(0.02, num(e, 'range', 0.15)), u_person: d.person ?? 0, i_person: usePerson ? 1 : 0, u_k: ramp(C, e.d, 0.3, 0.3) }, usePerson);
    gl.release(b);
  },
});

// ---------- depth-front ----------
const PLANE = `${DEPTH}
uniform float u_plane; uniform float u_soft;
void main() { float v = smoothstep(u_plane - u_soft, u_plane + u_soft, depthAt(v_px)); o = vec4(v, v, v, 1.0); }`;

register({
  name: 'depth-front',
  draw(C, e) {
    const d = depthU(C);
    if (!d) return;
    const gl = C.gl;
    const t: Target = gl.target(C.rw, C.rh);
    gl.bindTarget(t);
    gl.draw(gl.fx('depth-plane', PLANE), { ...d.u, u_plane: num(e, 'plane', 0.6), u_soft: Math.max(0.005, num(e, 'soft', 0.04)) });
    growMatte(C, {}, t);
    gl.release(t);
  },
});

// ---------- photo-depth ----------
interface Still {
  state: 'loading' | 'ready' | 'error';
  w: number;
  h: number;
  map: Uint8Array;
  tex?: WebGLTexture;
}
const stills = new Map<string, Still>();

function stillDepth(C: Frame, path: string): Still | null {
  const p = projectOf(C);
  if (!p) return null;
  const key = `${p.base}|${p.id}|${path}`;
  let s = stills.get(key);
  if (!s) {
    const x: Still = { state: 'loading', w: 0, h: 0, map: new Uint8Array(0) };
    stills.set(key, (s = x));
    fetch(`${p.base}/api/projects/${encodeURIComponent(p.id)}/depth/still?path=${encodeURIComponent(path)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d = parseDepth(await inflate(r));
        Object.assign(x, { w: d.sw, h: d.sh, map: d.samples[0]!.map, state: 'ready' as const });
      })
      .catch(() => (x.state = 'error'));
  }
  if (s.state === 'loading') C.S.pending('photo depth');
  return s.state === 'ready' ? s : null;
}

const MOVES: Record<string, [number, number, number]> = { in: [0, 0, 1], out: [0, 0, -1], left: [-1, 0, 0.3], right: [1, 0, 0.3], up: [0, -1, 0.3], down: [0, 1, 0.3] };

const PHOTO = `uniform sampler2D u_img; uniform sampler2D u_dep; uniform vec4 u_uv; uniform float u_z; uniform float u_amt; uniform vec2 u_off; uniform float u_focus; uniform float u_a; uniform sampler2D u_src;
vec2 cover(vec2 p) { return u_uv.xy + (p / u_eng) * u_uv.zw; }
void main() {
  vec4 s = texture(u_src, v_uv);
  float n = texture(u_dep, cover(v_px)).r;
  float k = 1.0 + (u_z - 1.0) * (0.4 + 0.6 * n) * (1.0 + u_amt * 0.5);
  vec2 c = u_eng * 0.5;
  vec2 q = c + (v_px - c) / k - u_off * u_eng.x * (n - u_focus);
  q = clamp(q, vec2(0.5), u_eng - 0.5);
  vec3 col = texture(u_img, cover(q)).rgb;
  o = vec4(mix(s.rgb, col, u_a), s.a);
}`;

const easeInOut = (x: number) => {
  x = clamp(x);
  return 3 * x * x - 2 * x * x * x;
};

register({
  name: 'photo-depth',
  approx: true,
  draw(C, e) {
    const src = txt(e, 'src', '');
    if (!src) return;
    const url = C.S.mediaUrl(src);
    if (!url) return;
    const img = C.S.image(`photo:${src}`, url);
    const dep = stillDepth(C, src);
    if (!img || !dep) {
      if (!img) C.S.pending('photo');
      return;
    }
    const gl = C.gl;
    if (!dep.tex) dep.tex = gl.texFromPixels(dep.w, dep.h, dep.map, 'r8');
    const p = easeInOut(C.lt / e.d);
    const [dx, dy, dz] = MOVES[txt(e, 'move', 'in').toLowerCase()] ?? MOVES.in!;
    const amt = clamp(num(e, 'amount', 0.5), 0, 1.5);
    const zoom = Math.max(1, num(e, 'zoom', 1.12));
    const z = 1 + (zoom - 1) * (dz >= 0 ? p : 1 - p) * (dz ? Math.abs(dz) : 0) + (zoom - 1) * 0.5 * (1 - Math.abs(dz));
    // effects_bg._cover: scale to cover, centred across, 40 % down
    const sc = Math.max(C.W / img.w, C.H / img.h);
    const rw = Math.max(C.W, Math.round(img.w * sc));
    const rh = Math.max(C.H, Math.round(img.h * sc));
    const uv = [Math.trunc((rw - C.W) / 2) / rw, Math.trunc((rh - C.H) * 0.4) / rh, C.W / rw, C.H / rh];
    const f = num(e, 'fade', 0);
    const a = ramp(C, e.d, f, f);
    C.filter(gl.fx('photo-depth', PHOTO), {
      u_img: img.tex, u_dep: dep.tex, u_uv: uv, u_z: z, u_amt: amt, u_off: [dx * amt * 0.06 * (p * 2 - 1), dy * amt * 0.06 * (p * 2 - 1)],
      u_focus: num(e, 'focus', 0.3), u_a: a,
    });
    C.matte.gain *= 1 - a; // no person in the photo
  },
});

export type { Target };
