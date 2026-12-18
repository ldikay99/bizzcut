// Media clips (studio/media_clip.py fx_media): another video, photo or sound of the project through its box, crop and
// look, in one full-frame pass whose maths is the engine's per pixel (rounded-rect distance, border ring, drop shadow,
// background, straight-alpha pictures). The file plays in its own element at the exact file time (compositor.mediaSvc)
// and is heard while playing; split layouts move the main picture into the other half first; shapes that cover the
// frame (or a band of it) clear the person matte there, like the engine.
import type { Fx } from '../anim';
import { num } from '../anim';
import type { Frame, State, Tex } from '../frame';
import { register } from '../frame';
import { parseColour } from '../../model/colour';
import { fileTime, geometry, isSynced, matteClip, mediaKind, pushArea, shadowParams, shapeMatrix, shapeOpaque } from '../../model/mediaClip';
import { mediaSource } from '../mediaSources';
import { popDraw, pushInto } from './push';

const MEDIA = `
uniform sampler2D u_src;
uniform sampler2D u_pic;
uniform vec2 u_picSize;
uniform vec4 u_R;       // the shape (engine px x0, y0, x1, y1)
uniform vec4 u_rect;    // where the picture is drawn
uniform vec4 u_win;     // source px the rect shows
uniform float u_r;
uniform float u_bw;
uniform vec4 u_bg;      // straight rgba 0-1
uniform vec4 u_bc;
uniform vec3 u_sh;      // alpha, blur px, offset y px
uniform float u_premul; // the picture's texture holds premultiplied colour (decoded images)
uniform vec3 u_rot;     // cos, sin of the turn (angle, counter-clockwise), 1 = turned
uniform vec2 u_c;       // the box centre it turns about
float sdShape(vec2 p) {
  vec2 h = (u_R.zw - u_R.xy) * 0.5;
  return sdRR(p - (u_R.xy + h), h, u_r);
}
// frame px -> the unturned shape's px (media_clip.to_local)
vec2 toLocal(vec2 p) {
  if (u_rot.z < 0.5) return p;
  vec2 d = p - u_c;
  return u_c + vec2(d.x * u_rot.x - d.y * u_rot.y, d.x * u_rot.y + d.y * u_rot.x);
}
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 p = toLocal(v_px);
  float d = sdShape(p);
  float cov = clamp(0.5 - d, 0.0, 1.0);
  float ci = u_bw > 0.0 ? clamp(0.5 - (d + u_bw), 0.0, 1.0) : cov;
  float inpic;
  if (u_rot.z > 0.5) {
    // turned: soft picture edges (media_clip._turned_masks)
    vec2 h = (u_rect.zw - u_rect.xy) * 0.5;
    inpic = min(clamp(0.5 - sdRR(p - (u_rect.xy + h), h, 0.0), 0.0, 1.0), ci);
  } else inpic = (p.x >= u_rect.x && p.x < u_rect.z && p.y >= u_rect.y && p.y < u_rect.w) ? ci : 0.0;
  vec2 q = u_win.xy + (p - u_rect.xy) * (u_win.zw - u_win.xy) / (u_rect.zw - u_rect.xy);
  vec4 pc = texture(u_pic, q / u_picSize);
  if (u_premul > 0.5 && pc.a > 0.0) pc.rgb /= pc.a; // the engine composites straight colour
  float pa = pc.a * inpic;
  float abg = u_bg.a * ci;
  float A = pa + abg * (1.0 - pa);
  vec3 C = pc.rgb * pa + u_bg.rgb * abg * (1.0 - pa);
  if (u_bw > 0.0) {
    float ring = (cov - ci) * u_bc.a;
    C += u_bc.rgb * ring;
    A += ring;
  }
  vec3 base = s.rgb;
  if (u_sh.x > 0.0) {
    float ds = sdShape(toLocal(v_px - vec2(0.0, u_sh.z)));
    base *= 1.0 - u_sh.x * (1.0 - smoothstep(-u_sh.y, u_sh.y, ds));
  }
  o = vec4(base * (1.0 - A) + C, s.a);
}`;

/** a colour param as [r, g, b, a] 0-255 (fx.rgba), the default when unset or unreadable */
function colour(v: unknown, d: [number, number, number, number]): [number, number, number, number] {
  const c = v === null || v === undefined || v === '' ? null : parseColour(v);
  return c ? [c.r, c.g, c.b, c.a] : d;
}

/** sound of the clip now (0-1, before the player volume): its volume (dB) and fades; null = silent */
function loudness(C: Frame, e: Fx): number | null {
  const o = e.o;
  if (['1', 'true'].includes(String(o.mute ?? '').toLowerCase())) return null;
  let v = 10 ** (num(e, 'volume', 0) / 20);
  const fi = num(e, 'fade_in', 0);
  const fo = num(e, 'fade_out', 0);
  if (fi > 0) v *= Math.max(0, Math.min(1, C.lt / fi));
  if (fo > 0) v *= Math.max(0, Math.min(1, (e.d - C.lt) / fo));
  return v;
}

function draw(C: Frame, e: Fx, st: State) {
  void st;
  const o = e.o;
  const src = String(o.src ?? '').trim();
  if (!src) return;
  const S = C.S;
  const known = mediaSource(src);
  const kind = known?.kind ?? mediaKind(src);
  // a video plays from its light copy once there is one (not while it is a file still on this machine: a blob)
  const lite = kind === 'video' && !known?.url?.startsWith('blob:') ? (S.lite?.(src) ?? null) : null;
  const url = lite ?? (known ? known.url : S.mediaUrl(src));
  const ft = fileTime(o, C.lt, C.t, S.sourceAt ?? ((t) => t));
  let key = `media:${e.id}`;
  if (isSynced(o) && S.pieceAt && S.mediaWarm) {
    // a synced clip jumps in its file at every cut: two decoders take turns, the next one is put on its first frame
    // after the cut ahead of time, so playback never waits for a seek
    const p = S.pieceAt(C.t);
    key = `media:${e.id}:${p.i % 2}`;
    if (url && p.next !== null && p.next - C.t < 1.2 && p.next < e.end) {
      S.mediaWarm(`media:${e.id}:${(p.i + 1) % 2}`, url, Math.max(0, fileTime(o, p.next - e.start, p.next + 1e-4, S.sourceAt ?? ((t) => t))));
    }
  }
  if (kind === 'audio') {
    if (url && S.media) S.media(key, url, Math.max(0, ft), loudness(C, e));
    return;
  }
  if (!url) {
    S.pending('media proxy');
    return;
  }
  const dur = known?.duration ?? null;
  if (isSynced(o) && (ft < 0 || (dur !== null && ft > dur))) return; // the other camera was not rolling
  let tex: Tex | null = null;
  let opaque = true;
  if (kind === 'image') {
    tex = S.image(`media-img:${url}`, url);
    opaque = !known?.alpha;
    if (!tex && S.imageFailed?.(`media-img:${url}`)) return;
  } else if (S.media) tex = S.media(key, url, Math.max(0, ft), loudness(C, e), isSynced(o) ? 1 : Math.max(0.05, num(e, 'speed', 1)));
  if (!tex) {
    S.pending('media');
    return;
  }
  const { W, H } = C;
  const area = pushArea(o, W, H);
  if (area) pushInto(C, e, st, area, 1);
  const bg = colour(o.bg, [0, 0, 0, 0]);
  const g = geometry(o, W, H, tex.w, tex.h, bg[3]);
  const bc = colour(o.border_color, [255, 255, 255, 255]);
  const sh = shadowParams(o, W);
  C.filter(C.gl.fx('media', MEDIA), {
    u_pic: tex.tex,
    u_picSize: [tex.w, tex.h],
    u_R: g.R,
    u_rect: g.rect,
    u_win: g.win,
    u_r: g.r,
    u_bw: g.bw,
    u_bg: [bg[0] / 255, bg[1] / 255, bg[2] / 255, bg[3] / 255],
    u_bc: [bc[0] / 255, bc[1] / 255, bc[2] / 255, bc[3] / 255],
    u_sh: sh,
    u_premul: kind === 'image' ? 1 : 0,
    u_rot: [Math.cos((g.angle * Math.PI) / 180), Math.sin((g.angle * Math.PI) / 180), g.angle ? 1 : 0],
    u_c: g.c,
  });
  // what the stage can grab: the shape (turned with the clip)
  if (C.rec) C.record(shapeMatrix(g));
  // the AI view: this video's own picture on the frame (source px -> engine px through its window and box, turned with
  // the clip), so the body of a person IN the clip is drawn where the clip shows it
  if (kind === 'video' && !g.angle) {
    const sx = (g.rect[2] - g.rect[0]) / Math.max(1e-6, g.win[2] - g.win[0]);
    const sy = (g.rect[3] - g.rect[1]) / Math.max(1e-6, g.win[3] - g.win[1]);
    C.shown.push({ id: e.id, src, t: Math.max(0, ft), M: [sx, 0, g.rect[0] - g.win[0] * sx, 0, sy, g.rect[1] - g.win[1] * sy], clip: [g.R[0], g.R[1], g.R[2], g.R[3]], w: tex.w, h: tex.h });
  }
  const clip = g.angle ? null : matteClip(g.R, W, H, shapeOpaque(g, bc[3], opaque));
  if (clip === 'all') {
    C.matte.gain = 0;
    C.covered = true;
  }
  else if (clip) {
    const r = C.matte.rect;
    C.matte.rect = clip[0] === 'y' ? [r[0], Math.max(r[1], clip[1]), r[2], Math.min(r[3], clip[2])] : [Math.max(r[0], clip[1]), r[1], Math.min(r[2], clip[2]), r[3]];
  }
  popDraw(C, st); // layout top + pop_out: the head over the clip
}

register({
  name: 'media',
  draw,
  prepare(C, e) {
    // playing towards the clip: its element is put on its first frame now (no stall when it begins)
    const src = String(e.o.src ?? '').trim();
    const known = src ? mediaSource(src) : undefined;
    const lite = src && !known?.url?.startsWith('blob:') ? (C.S.lite?.(src) ?? null) : null;
    const url = lite ?? (known ? known.url : src ? C.S.mediaUrl(src) : null);
    if (!url || (known?.kind ?? mediaKind(src)) === 'image' || !C.S.mediaWarm) return;
    const key = isSynced(e.o) && C.S.pieceAt ? `media:${e.id}:${C.S.pieceAt(e.start).i % 2}` : `media:${e.id}`;
    C.S.mediaWarm(key, url, Math.max(0, fileTime(e.o, 0, e.start, C.S.sourceAt ?? ((t) => t))));
  },
});
