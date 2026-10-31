// studio/effects_objects.py, the object effects: object-hide, object-spotlight, object-outline, object-sticker and
// object-front, drawn live from the same stored masks the engine reads (studio/objects.py: key frames at the store
// size, a frame between two keys mixes both masks moved along the box path). The masks come once per object from
// /api/projects/:id/objects/:object/atlas (gzip, revalidated) and live as R8 textures. Every blur is Frame.blurred,
// the quarter-size blur the engine's quarter_blur copies, so live = export. These clips run first in the frame
// (anim.ts FIRST_FX, render.OBJECT_FIRST): the picture is still the frame's own, the matte state only holds the plan's
// framing, which the object masks follow through the same matrix.
import { clamp, num, rgb, txt } from '../anim';
import type { Frame, State, Tex } from '../frame';
import { register } from '../frame';
import type { GL, Mat3, Target, U } from '../gl';
import { I3 } from '../gl';

// ---------- where the project's data lives ----------
/** base url and project id of the frame's project, read from the cut's media url (/media/<id>/...) */
export function projectOf(C: Frame): { base: string; id: string } | null {
  const u = C.S.cutUrl;
  if (!u) return null;
  const m = /^(.*?)\/media\/([^/?#]+)\//.exec(u);
  return m ? { base: m[1]!, id: decodeURIComponent(m[2]!) } : null;
}

/** a gzip response inflated (the native stream: nothing to bundle) */
export async function inflate(r: Response): Promise<ArrayBuffer> {
  const buf = await r.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf; // already inflated by the transport
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// ---------- the masks of one object ----------
interface Track {
  state: 'loading' | 'ready' | 'error';
  at: number;
  keys: Int32Array;
  boxes: Float32Array;
  masks: Uint8Array;
  sw: number;
  sh: number;
  tex: Map<number, WebGLTexture>;
  gl: GL | null;
}

const tracks = new Map<string, Track>();
const REVALIDATE_MS = 8000;
const KEEP_TEX = 24;

/** parse the atlas: b'RSO1', uint32 K, sw, sh, int32 keys[K], float32 boxes[K*4], uint8 masks[K*sh*sw] */
export function parseAtlas(buf: ArrayBuffer): Pick<Track, 'keys' | 'boxes' | 'masks' | 'sw' | 'sh'> {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x314f5352) throw new Error('bad object atlas');
  const k = dv.getUint32(4, true);
  const sw = dv.getUint32(8, true);
  const sh = dv.getUint32(12, true);
  let o = 16;
  const keys = new Int32Array(buf.slice(o, o + 4 * k));
  o += 4 * k;
  const boxes = new Float32Array(buf.slice(o, o + 16 * k));
  o += 16 * k;
  const masks = new Uint8Array(buf, o, k * sw * sh);
  return { keys, boxes, masks, sw, sh };
}

function load(key: string, url: string, keep: Track | null) {
  const t: Track = keep ?? { state: 'loading', at: performance.now(), keys: new Int32Array(0), boxes: new Float32Array(0), masks: new Uint8Array(0), sw: 0, sh: 0, tex: new Map(), gl: null };
  t.at = performance.now();
  if (!keep) tracks.set(key, t);
  fetch(url)
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const p = parseAtlas(await inflate(r));
      const same = t.state === 'ready' && p.keys.length === t.keys.length && p.masks.length === t.masks.length && p.masks.every((v, i) => v === t.masks[i]);
      if (same) return;
      for (const tex of t.tex.values()) t.gl?.deleteTex(tex);
      t.tex.clear();
      Object.assign(t, p, { state: 'ready' as const });
    })
    .catch(() => {
      if (t.state !== 'ready') t.state = 'error';
    });
  return t;
}

/** the object's track (fetched on first use, revalidated now and then: a re-track replaces it); null while loading */
export function trackOf(C: Frame, oid: string): Track | null {
  const p = projectOf(C);
  if (!p || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(oid)) return null;
  const key = `${p.base}|${p.id}|${oid}`;
  const url = `${p.base}/api/projects/${encodeURIComponent(p.id)}/objects/${encodeURIComponent(oid)}/atlas`;
  let t = tracks.get(key) ?? null;
  if (!t) t = load(key, url, null);
  else if (performance.now() - t.at > REVALIDATE_MS && t.state !== 'loading') load(key, url, t);
  if (t.state === 'loading') {
    C.S.pending(`object ${oid}`);
    return null;
  }
  return t.state === 'ready' && t.keys.length ? t : null;
}

function keyTex(gl: GL, t: Track, j: number): WebGLTexture {
  let x = t.tex.get(j);
  if (x) {
    t.tex.delete(j);
    t.tex.set(j, x);
    return x;
  }
  t.gl = gl;
  const n = t.sw * t.sh;
  x = gl.texFromPixels(t.sw, t.sh, t.masks.subarray(j * n, (j + 1) * n), 'r8');
  t.tex.set(j, x);
  while (t.tex.size > KEEP_TEX) {
    const [k0, old] = t.tex.entries().next().value as [number, WebGLTexture];
    gl.deleteTex(old);
    t.tex.delete(k0);
  }
  return x;
}

/** objects.blend_at: the keys that make frame i, the weight of the second and the box-centre move between them */
export function blendAt(keys: Int32Array, boxes: Float32Array, i: number): [number, number, number, number, number] | null {
  const n = keys.length;
  if (!n || i < keys[0]! || i > keys[n - 1]!) return null;
  let j = 0;
  while (j + 1 < n && keys[j + 1]! <= i) j++;
  if (keys[j] === i || j >= n - 1) return [j, j, 0, 0, 0];
  const a = keys[j]!;
  const b = keys[j + 1]!;
  const w = (i - a) / (b - a);
  const A = j * 4;
  const B = (j + 1) * 4;
  if (boxes[A]! < 0 || boxes[B]! < 0) return [j, j + 1, w, 0, 0];
  return [j, j + 1, w, (boxes[B]! + boxes[B + 2]! - boxes[A]! - boxes[A + 2]!) / 2, (boxes[B + 1]! + boxes[B + 3]! - boxes[A + 1]! - boxes[A + 3]!) / 2];
}

/** objects.box_at: the interpolated box (fractions) at frame i, or null */
export function boxAt(t: Track, i: number): [number, number, number, number] | null {
  const b = blendAt(t.keys, t.boxes, i);
  if (!b) return null;
  const [ka, kb, w] = b;
  const A = Array.from(t.boxes.subarray(ka * 4, ka * 4 + 4));
  const B = Array.from(t.boxes.subarray(kb * 4, kb * 4 + 4));
  if (A[0]! < 0 && B[0]! < 0) return null;
  if (A[0]! < 0) return B as [number, number, number, number];
  if (B[0]! < 0) return A as [number, number, number, number];
  return A.map((v, k) => v * (1 - w) + B[k]! * w) as [number, number, number, number];
}

// ---------- the mask in shaders ----------
export const OBJ = `uniform sampler2D u_ka; uniform sampler2D u_kb; uniform float u_ow; uniform vec2 u_od; uniform mat3 u_oM; uniform float u_ohas;
float objAt(vec2 px) {
  if (u_ohas < 0.5) return 0.0;
  vec2 q = (u_oM * vec3(px, 1.0)).xy;
  if (q.x < 0.0 || q.y < 0.0 || q.x > u_eng.x || q.y > u_eng.y) return 0.0;
  vec2 uv = q / u_eng;
  float a = texture(u_ka, uv - u_ow * u_od).r;
  if (u_ow <= 0.0) return a;
  return mix(a, texture(u_kb, uv + (1.0 - u_ow) * u_od).r, u_ow);
}
`;

/**
 * current px -> the frame's own px (before the plan's framing): the matte state's matrix as the first object or
 * depth clip of the frame found it (those clips run first, so it holds only the framing; a front clip then resets it)
 */
const srcMs = new WeakMap<Frame, Mat3>();
export function srcM(C: Frame): Mat3 {
  let M = srcMs.get(C);
  if (!M) srcMs.set(C, (M = C.matte.M));
  return M;
}

/** uniforms of objAt for the clip's object at this frame, null where the object is not tracked / not loaded */
export function objU(C: Frame, oid: string): Record<string, U> | null {
  const M = srcM(C);
  const t = trackOf(C, oid);
  if (!t) return null;
  const b = blendAt(t.keys, t.boxes, C.i);
  if (!b) return null;
  const [ka, kb, w, dx, dy] = b;
  return { u_ka: keyTex(C.gl, t, ka), u_kb: keyTex(C.gl, t, kb), u_ow: w, u_od: [dx, dy], u_oM: M, u_ohas: 1 };
}

const MASK = `${OBJ}
void main() { float m = objAt(v_px); o = vec4(m, m, m, 1.0); }`;

/** the object's mask drawn into a render-size target (the caller releases it) */
export function maskTarget(C: Frame, u: Record<string, U>): Target {
  const gl = C.gl;
  const t = gl.target(C.rw, C.rh);
  gl.bindTarget(t);
  gl.draw(gl.fx('obj-mask', MASK), u);
  return t;
}

/** engine px of a clip param in px at 1080 wide */
export const px = (C: Frame, v: number) => (v * C.W) / 1080;

/** the clip's object id (null: none, nothing drawn) */
export const objectId = (e: { o: Record<string, unknown> }) => {
  const v = String(e.o.object ?? '').trim();
  return v || null;
};

/** effects_objects.ramp */
const ramp = (C: Frame, d: number, tin: number, tout: number) => (tin > 0 ? clamp(C.lt / tin) : 1) * (tout > 0 ? clamp((d - C.lt) / tout) : 1);

const lin = (c: readonly number[]) => [c[0]! / 255, c[1]! / 255, c[2]! / 255, (c[3] ?? 255) / 255];

// ---------- object-hide ----------
const HIDE = `${OBJ}
uniform sampler2D u_src; uniform sampler2D u_alt; uniform sampler2D u_grow; uniform int i_mode; uniform int i_grow; uniform float u_cell; uniform vec4 u_col; uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = i_grow == 1 ? clamp(texture(u_grow, v_px / u_eng).r * 2.0, 0.0, 1.0) : objAt(v_px);
  m *= u_k;
  vec3 other;
  if (i_mode == 1) {
    vec2 ix = floor(v_px);
    vec2 c = min(floor((floor(ix / u_cell) + 0.5) * u_cell), u_eng - 1.0) + 0.5;
    other = texture(u_src, c / u_eng).rgb;
  } else if (i_mode == 2) {
    other = u_col.rgb; m *= u_col.a;
  } else other = texture(u_alt, v_px / u_eng).rgb;
  o = vec4(mix(s.rgb, other, m), s.a);
}`;

register({
  name: 'object-hide',
  draw(C, e) {
    const oid = objectId(e);
    const u = oid ? objU(C, oid) : null;
    if (!u) return;
    const gl = C.gl;
    const f = num(e, 'fade', 0);
    const k = ramp(C, e.d, f, f);
    const mode = txt(e, 'mode', 'blur').toLowerCase();
    const temps: Target[] = [];
    let grow: Target | null = null;
    const g = px(C, num(e, 'grow', 8));
    if (g > 0.5) {
      const mt = maskTarget(C, u);
      grow = C.blurred(g * 0.5, 4, mt);
      gl.release(mt);
      temps.push(grow);
    }
    let alt: Target | null = null;
    if (mode !== 'pixelate' && mode !== 'fill') {
      alt = C.blurred(px(C, num(e, 'amount', 24)), 4);
      temps.push(alt);
    }
    C.filter(gl.fx('obj-hide', HIDE), {
      ...u, u_alt: alt ? alt.tex : null, u_grow: grow ? grow.tex : null, i_grow: grow ? 1 : 0,
      i_mode: mode === 'pixelate' ? 1 : mode === 'fill' ? 2 : 0, u_cell: Math.max(2, px(C, num(e, 'cell', 28))),
      u_col: lin(rgb(e.o.color, [17, 17, 17])), u_k: k,
    });
    for (const t of temps) gl.release(t);
  },
});

// ---------- object-spotlight ----------
const SPOT = `uniform sampler2D u_src; uniform sampler2D u_m; uniform sampler2D u_rest; uniform int i_rest; uniform float u_dim; uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = texture(u_m, v_px / u_eng).r;
  vec3 base = s.rgb;
  if (i_rest == 1) {
    vec3 r = mix(s.rgb, texture(u_rest, v_px / u_eng).rgb, u_k);
    base = s.rgb * m + r * (1.0 - m);
  }
  o = vec4(base * (m + (1.0 - m) * (1.0 - u_dim)), s.a);
}`;

register({
  name: 'object-spotlight',
  draw(C, e) {
    const oid = objectId(e);
    const u = oid ? objU(C, oid) : null;
    if (!u) return;
    const gl = C.gl;
    const k = ramp(C, e.d, 0.3, 0.25);
    const mt = maskTarget(C, u);
    const m = C.blurred(px(C, num(e, 'feather', 18)), 4, mt);
    gl.release(mt);
    const blur = num(e, 'blur', 0);
    const rest = blur > 0 ? C.blurred(px(C, blur * 12), 4) : null;
    C.filter(gl.fx('obj-spot', SPOT), { u_m: m.tex, u_rest: rest ? rest.tex : null, i_rest: rest ? 1 : 0, u_dim: clamp(num(e, 'dim', 0.6)) * k, u_k: k });
    gl.release(m);
    gl.release(rest);
  },
});

// ---------- object-outline ----------
const OUTLINE = `${OBJ}
uniform sampler2D u_src; uniform sampler2D u_r; uniform sampler2D u_g; uniform int i_glow; uniform float u_glow; uniform vec4 u_col; uniform float u_tint; uniform float u_a;
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = objAt(v_px);
  vec2 g = v_px / u_eng;
  float ring = clamp(texture(u_r, g).r * 3.0, 0.0, 1.0) * (1.0 - m);
  if (i_glow == 1) ring = max(ring, clamp(texture(u_g, g).r * 2.0, 0.0, 1.0) * (1.0 - m) * u_glow * 0.6);
  float al = (ring + m * u_tint) * u_a;
  o = vec4(s.rgb * (1.0 - al) + u_col.rgb * al, s.a);
}`;

register({
  name: 'object-outline',
  draw(C, e) {
    const oid = objectId(e);
    const u = oid ? objU(C, oid) : null;
    if (!u) return;
    const gl = C.gl;
    const k = ramp(C, e.d, 0.25, 0.2);
    const col = lin(rgb(e.o.color, [255, 214, 10]));
    const w = px(C, num(e, 'width', 8));
    const glow = num(e, 'glow', 0.6);
    const mt = maskTarget(C, u);
    const r = C.blurred(w, 4, mt);
    const g = glow > 0 ? C.blurred(w * 4, 4, mt) : null;
    gl.release(mt);
    C.filter(gl.fx('obj-outline', OUTLINE), { ...u, u_r: r.tex, u_g: g ? g.tex : null, i_glow: g ? 1 : 0, u_glow: glow, u_col: col, u_tint: clamp(num(e, 'tint', 0.12)), u_a: (col[3] ?? 1) * k });
    gl.release(r);
    gl.release(g);
  },
});

// ---------- object-sticker ----------
// output px -> source px: q = c0 + R(-rot) (p - t) / s (effects_objects.fx_object_sticker)
const ST_ALPHA = `uniform sampler2D u_m; uniform sampler2D u_ring; uniform mat3 u_inv; uniform int i_ring; uniform float u_out;
void main() {
  vec2 q = (u_inv * vec3(v_px, 1.0)).xy / u_eng;
  float inside = step(0.0, q.x) * step(0.0, q.y) * step(q.x, 1.0) * step(q.y, 1.0);
  float a = texture(u_m, q).r;
  if (i_ring == 1) a = max(a, clamp(texture(u_ring, q).r * 3.0, 0.0, 1.0));
  a *= inside * u_out;
  o = vec4(a, a, a, 1.0);
}`;
const ST_COMP = `uniform sampler2D u_src; uniform sampler2D u_m; uniform sampler2D u_sa; uniform sampler2D u_sh; uniform mat3 u_inv; uniform vec2 u_off; uniform float u_shadow; uniform vec3 u_bcol;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec3 img = s.rgb;
  if (u_shadow > 0.0) img *= 1.0 - texture(u_sh, (v_px - u_off) / u_eng).r * u_shadow;
  vec2 q = (u_inv * vec3(v_px, 1.0)).xy;
  float inside = step(0.0, q.x) * step(0.0, q.y) * step(q.x, u_eng.x) * step(q.y, u_eng.y);
  float al = texture(u_m, q / u_eng).r * inside;
  vec3 pic = texture(u_src, clamp(q, vec2(0.5), u_eng - 0.5) / u_eng).rgb;
  vec3 col = pic * al + u_bcol * (1.0 - al);
  float sa = texture(u_sa, v_px / u_eng).r;
  o = vec4(img * (1.0 - sa) + col * sa, s.a);
}`;

const easeBack = (x: number) => {
  x = clamp(x);
  const s = 1.7;
  x -= 1;
  return x * x * ((s + 1) * x + s) + 1;
};

register({
  name: 'object-sticker',
  draw(C, e) {
    const oid = objectId(e);
    const u = oid ? objU(C, oid) : null;
    const t = oid ? trackOf(C, oid) : null;
    if (!u || !t) return;
    const box = boxAt(t, C.i);
    if (!box) return;
    const gl = C.gl;
    // the object's box centre (output px, through the framing like the mask)
    const Mi = srcM(C);
    const sx = ((box[0] + box[2]) / 2) * C.W;
    const sy = ((box[1] + box[3]) / 2) * C.H;
    const det = Mi[0] * Mi[4] - Mi[1] * Mi[3];
    const cx0 = (Mi[4] * (sx - Mi[2]) - Mi[1] * (sy - Mi[5])) / det;
    const cy0 = (-Mi[3] * (sx - Mi[2]) + Mi[0] * (sy - Mi[5])) / det;
    const pop = C.lt < 0.35 ? easeBack(C.lt / 0.35) : 1;
    const out = clamp((e.d - C.lt) / 0.2);
    const s = Math.max(0.1, num(e, 'scale', 1.5)) * pop;
    const tx = num(e, 'x', 0.5) * C.W;
    const ty = num(e, 'y', 0.3) * C.H;
    const rot = (num(e, 'rotate', -4) * Math.PI) / 180;
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    const a = cs / s;
    const b = sn / s;
    // q = [[a, b], [-b, a]] p + c0 - that . t
    const inv: Mat3 = [a, b, cx0 - (a * tx + b * ty), -b, a, cy0 - (-b * tx + a * ty)];
    const border = px(C, num(e, 'border', 10));
    const shadow = clamp(num(e, 'shadow', 0.45));
    const mt = maskTarget(C, u);
    const ring = border > 0 ? C.blurred(border / s, 4, mt) : null;
    const sa = gl.target(C.rw, C.rh);
    gl.bindTarget(sa);
    gl.draw(gl.fx('obj-st-a', ST_ALPHA), { u_m: mt.tex, u_ring: ring ? ring.tex : null, i_ring: ring ? 1 : 0, u_inv: inv, u_out: out });
    const sh = shadow > 0 ? C.blurred(px(C, 14), 4, sa) : null;
    C.filter(gl.fx('obj-st-comp', ST_COMP), {
      u_m: mt.tex, u_sa: sa.tex, u_sh: sh ? sh.tex : null, u_inv: inv, u_off: [px(C, 10), px(C, 16)], u_shadow: sh ? shadow : 0,
      u_bcol: lin(rgb(e.o.border_color, [255, 255, 255])).slice(0, 3),
    });
    for (const x of [mt, ring, sa, sh]) gl.release(x);
  },
});

// ---------- object-front (and depth-front): the matte grows by the object ----------
const FRONT = `${OBJ}
uniform sampler2D u_add; uniform int i_add;
void main() {
  float m = matteAt(v_px);
  float x = i_add == 1 ? texture(u_add, v_px / u_eng).r : objAt(v_px);
  float v = max(m, x);
  o = vec4(v, v, v, 1.0);
}`;

/** render-size targets that hold a grown matte until the frame is drawn (one per front clip of a frame) */
const fronts = new WeakMap<GL, { frame: Frame | null; used: number; list: Target[] }>();

function frontTarget(C: Frame): Target {
  const gl = C.gl;
  let f = fronts.get(gl);
  if (!f) fronts.set(gl, (f = { frame: null, used: 0, list: [] }));
  if (f.frame !== C) {
    f.frame = C;
    f.used = 0;
  }
  let t: Target | undefined = f.list[f.used];
  if (t && (t.w !== Math.round(C.rw) || t.h !== Math.round(C.rh))) {
    gl.gl.deleteTexture(t.tex);
    gl.gl.deleteFramebuffer(t.fbo);
    t = undefined;
  }
  if (!t) {
    // not from the pool: it must outlive the effect (the pool hands released targets to the next pass)
    const gg = gl.gl;
    const tex = gg.createTexture()!;
    gg.bindTexture(gg.TEXTURE_2D, tex);
    gg.texImage2D(gg.TEXTURE_2D, 0, gg.RGBA8, Math.round(C.rw), Math.round(C.rh), 0, gg.RGBA, gg.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gg.TEXTURE_MIN_FILTER, gg.LINEAR], [gg.TEXTURE_MAG_FILTER, gg.LINEAR], [gg.TEXTURE_WRAP_S, gg.CLAMP_TO_EDGE], [gg.TEXTURE_WRAP_T, gg.CLAMP_TO_EDGE]] as const) gg.texParameteri(gg.TEXTURE_2D, k, v);
    const fbo = gg.createFramebuffer()!;
    gg.bindFramebuffer(gg.FRAMEBUFFER, fbo);
    gg.framebufferTexture2D(gg.FRAMEBUFFER, gg.COLOR_ATTACHMENT0, gg.TEXTURE_2D, tex, 0);
    t = { tex, fbo, w: Math.round(C.rw), h: Math.round(C.rh), fmt: 'rgba8' } as Target;
    f.list[f.used] = t;
  }
  f.used = (f.used + 1) % 6;
  return t;
}

/** the frame's matte becomes max(person matte, x): later clips that go behind the person go behind x too */
export function growMatte(C: Frame, u: Record<string, U>, add?: Tex | Target) {
  const gl = C.gl;
  srcM(C);
  void C.hasMatte; // the person matte first (built lazily)
  const m = C.matte;
  const t = frontTarget(C);
  gl.bindTarget(t);
  gl.draw(gl.fx('obj-front', FRONT), {
    ...u, u_add: add ? add.tex : null, i_add: add ? 1 : 0,
    u_matte: C.matteTex, u_mM: m.M, u_mRect: m.rect, u_mGain: C.matteTex ? m.gain : 0, u_mWrap: m.wrap,
  });
  C.matteTex = t.tex;
  C.matte = { M: I3, rect: [0, 0, C.W, C.H], gain: 1, wrap: [0, 0] };
}

register({
  name: 'object-front',
  draw(C, e) {
    const oid = objectId(e);
    const u = oid ? objU(C, oid) : null;
    if (!u) return;
    growMatte(C, u);
  },
});

export type { State };
