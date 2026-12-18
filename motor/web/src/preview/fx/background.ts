// studio/effects_bg.py bg-replace: the person stays, everything behind them is replaced (blurred original, colour,
// gradient, an image / a frame of a clip, or a playing clip), with the light wrap of the new background over the
// edge. The engine re-solves the matte at output resolution and decontaminates the edge colour (studio.matting);
// here the preview's own matte is used as is, so the clip is drawn live but marked approximate.
import { clamp, num, rgb, txt } from '../anim';
import type { Frame, Tex } from '../frame';
import { register } from '../frame';
import type { Target, U } from '../gl';
import { items } from './cards';

// the original weighted by "not the person" (normalised convolution: blurred, then divided by the blurred weight)
const PRE = `uniform sampler2D u_src;
void main() {
  vec4 s = texture(u_src, v_uv);
  float w = 1.0 - clamp(matteAt(v_px), 0.0, 1.0);
  o = vec4(s.rgb * w, w);
}`;

// the new background at quarter size, weighted by "not the person" again (the light wrap's glow)
const WRAPPRE = `uniform sampler2D u_bg; uniform int i_norm;
void main() {
  vec4 b = texture(u_bg, v_px / u_eng);
  vec3 c = i_norm == 1 ? b.rgb / max(b.a, 1e-4) : b.rgb;
  float w = 1.0 - clamp(matteAt(v_px), 0.0, 1.0);
  o = vec4(c * w, w);
}`;

// background: 0 normalised blur, 1 colour, 2 gradient, 3 texture (cover UV in u_uv)
const COMP = `uniform sampler2D u_src; uniform sampler2D u_bg; uniform sampler2D u_glow;
uniform int i_mode; uniform vec4 u_c1; uniform vec4 u_c2; uniform float u_ang, u_bright, u_wrap, u_k; uniform vec4 u_uv;
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = clamp(matteAt(v_px), 0.0, 1.0);
  vec2 g = v_px / u_eng;
  vec3 bg;
  if (i_mode == 0) {
    vec4 b = texture(u_bg, g);
    bg = b.rgb / max(b.a, 1e-4);
    if (b.a < 1e-3) bg = s.rgb;
  } else if (i_mode == 1) {
    bg = u_c1.rgb * u_c1.a + s.rgb * (1.0 - u_c1.a);
  } else if (i_mode == 2) {
    float p = clamp((g.x - 0.5) * cos(u_ang) * u_eng.x / u_eng.y + (g.y - 0.5) * sin(u_ang) + 0.5, 0.0, 1.0);
    vec3 c = u_c1.rgb * (1.0 - p) + u_c2.rgb * p;
    float a = u_c1.a * (1.0 - p) + u_c2.a * p;
    bg = c * a + s.rgb * (1.0 - a);
  } else {
    bg = texture(u_bg, u_uv.xy + g * u_uv.zw).rgb;
  }
  bg = clamp(bg * (1.0 + u_bright), 0.0, 1.0);
  vec3 o3 = s.rgb * m + bg * (1.0 - m);
  if (u_wrap > 0.0 && m > 0.004) {
    vec4 q = texture(u_glow, g);
    vec3 glow = q.rgb / max(q.a, 1e-3);
    float k = clamp(q.a * 2.0 * u_wrap, 0.0, 1.0) * m;
    o3 = o3 * (1.0 - k) + max(o3, glow) * k;
  }
  o = vec4(s.rgb * (1.0 - u_k) + o3 * u_k, s.a);
}`;

const lin = (c: readonly number[]) => [c[0] / 255, c[1] / 255, c[2] / 255, (c[3] ?? 255) / 255];

register({
  name: 'bg-replace',
  approx: true,
  draw(C, e) {
    const fade = num(e, 'fade', 0);
    const k = fade > 0 ? clamp(C.lt / Math.max(fade, 1e-3)) * clamp((e.d - C.lt) / Math.max(fade, 1e-3)) : 1;
    if (k <= 0 || !C.hasMatte) return;
    const gl = C.gl;
    const mode = txt(e, 'mode', 'blur').toLowerCase();
    const temps: Target[] = [];
    let bgTex: Tex | null = null;
    let iMode = 0;
    let uv = [0, 0, 1, 1];
    let bright = num(e, 'bright', 0);
    if (mode === 'color') iMode = 1;
    else if (mode === 'gradient') iMode = 2;
    else if (mode === 'image' || mode === 'video') {
      const it = items(e.o.source)[0];
      if (it) {
        const url = it.kind === 'own' ? C.S.cutUrl : C.S.mediaUrl(it.kind === 'clip' ? it.src : it.path);
        const isVid = it.kind !== 'path' || /\.(mp4|mov|m4v|webm|mkv)$/i.test(it.path);
        const t0 = it.kind === 'path' ? 0 : it.t;
        let tex: Tex | null = null;
        if (url && mode === 'video' && isVid) {
          const v = C.S.video(`bg:${e.id}`, url, t0 + C.lt, C.fps);
          tex = v;
        } else if (url) tex = isVid ? C.S.image(`bg:${it.raw}`, url, t0) : C.S.image(`bg:${it.raw}`, url);
        if (tex && it.kind === 'own') {
          // frames of this video carry the reel's grade (effects_bg._read_frame -> c.grade_at)
          const fi = Math.max(0, Math.min(C.S.meta.n - 1, Math.round((t0 + (mode === 'video' ? C.lt : 0)) * C.fps)));
          const g = C.S.graded(tex, C.S.meta.shot[fi] ?? 0);
          temps.push(g);
          tex = g;
        }
        if (tex) {
          bgTex = tex;
          iMode = 3;
          const s = Math.max(C.W / tex.w, C.H / tex.h);
          const rw = Math.max(C.W, Math.round(tex.w * s));
          const rh = Math.max(C.H, Math.round(tex.h * s));
          uv = [Math.trunc((rw - C.W) / 2) / rw, Math.trunc((rh - C.H) * 0.4) / rh, C.W / rw, C.H / rh];
          const dof = num(e, 'dof', 0);
          if (dof > 0) {
            // effects_bg._soft_blur on the covered picture
            const cov = gl.target(C.rw, C.rh);
            gl.bindTarget(cov);
            gl.draw(gl.p.warp, { u_src: tex.tex, u_inv: [uv[2], 0, uv[0] * C.W, 0, uv[3], uv[1] * C.H], u_border: 1 });
            const b = C.blurred(Math.max(0.5, dof * 0.02 * (C.H / 4)) * 4, 4, cov);
            gl.release(cov);
            temps.push(b);
            bgTex = b;
            uv = [0, 0, 1, 1];
          }
        } else C.S.pending('background media');
      }
      if (!bgTex) iMode = 0;
    }
    if (iMode === 0 && mode !== 'blur') bright = 0;
    if (iMode === 0) {
      // effects_bg._blur_behind at quarter size, sigma = amount * 2% of the height
      const orig = C.snapshot();
      C.filter(gl.fx('bgr-pre', PRE), {}, true);
      const amount = mode === 'blur' ? Math.max(0.5, num(e, 'blur', 1.0)) : 1.0;
      const b = C.blurred(Math.max(0.5, amount * 0.02 * (C.H / 4)) * 4, 4);
      C.setPicture(orig);
      gl.release(orig);
      temps.push(b);
      bgTex = b;
    }
    // light wrap (matting.light_wrap): the new background blurred outside the person, divided by its weight
    const wrap = num(e, 'wrap', 0.3);
    let glow: Target | null = null;
    if (wrap > 0) {
      const qw = Math.max(1, Math.round(C.rw / 4));
      const qh = Math.max(1, Math.round(C.rh / 4));
      const pre = gl.target(qw, qh);
      gl.bindTarget(pre);
      const mu = { ...matteU(C) };
      if (iMode === 3 && bgTex) {
        // the covered picture first, so the glow sees what the background shows
        const cov = gl.target(qw, qh);
        gl.bindTarget(cov);
        gl.draw(gl.p.warp, { u_src: bgTex.tex, u_inv: [uv[2], 0, uv[0] * C.W, 0, uv[3], uv[1] * C.H], u_border: 1 });
        gl.bindTarget(pre);
        gl.draw(gl.fx('bgr-wrap', WRAPPRE), { u_bg: cov.tex, i_norm: 0, ...mu });
        gl.release(cov);
      } else if (iMode === 0 && bgTex) gl.draw(gl.fx('bgr-wrap', WRAPPRE), { u_bg: bgTex.tex, i_norm: 1, ...mu });
      if (iMode === 0 || iMode === 3) {
        glow = C.blurred(Math.max(1, 0.012 * Math.min(C.W, C.H)), 4, pre);
        temps.push(glow);
      }
      gl.release(pre);
    }
    const c1 = lin(rgb(e.o.color, mode === 'gradient' ? [255, 214, 10] : [18, 18, 22]));
    const c2 = lin(rgb(e.o.color2, [255, 94, 58]));
    C.filter(
      gl.fx('bgr-comp', COMP),
      {
        u_bg: bgTex ? bgTex.tex : null, u_glow: glow ? glow.tex : null, i_mode: iMode, u_c1: c1, u_c2: c2,
        u_ang: (num(e, 'angle', 90) * Math.PI) / 180, u_bright: bright, u_wrap: glow ? wrap : 0, u_k: k, u_uv: uv,
      },
      true,
    );
    for (const t of temps) gl.release(t);
  },
});

/** the frame's matte uniforms for a pass drawn outside Frame.filter */
function matteU(C: Frame): Record<string, U> {
  const m = C.matte;
  return { u_matte: C.matteTex, u_mM: m.M, u_mRect: m.rect, u_mGain: C.matteTex ? m.gain : 0, u_mWrap: m.wrap };
}
