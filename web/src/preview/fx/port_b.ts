// Camera / frame-motion effects of vendor/fx.py: slow-push, locked-on, rabbit-hole, swipe, reel-frame, pause-point,
// uninstall (ported line by line; rasters are cached per clip, per-frame work stays on the GPU).
import { easeInout, num } from '../anim';
import type { Frame } from '../frame';
import { register } from '../frame';

/** fx.vignette(c, strength): c.img *= 1 - strength * clip(((x - W/2) / .75W)^2 + ((y - H/2) / .7H)^2, 0, 1) */
const FXVIG = `uniform sampler2D u_src; uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 d = (v_px - u_eng * 0.5) / (u_eng * vec2(0.75, 0.7));
  o = vec4(s.rgb * (1.0 - u_k * clamp(dot(d, d), 0.0, 1.0)), s.a);
}`;

export function fxVignette(C: Frame, k: number) {
  if (k <= 0.001) return;
  C.filter(C.gl.fx('fxvig', FXVIG), { u_k: k });
}

// ---------- slow-push ----------
/** the room (outside the person matte) takes the blurred picture */
const ROOMBLUR = `uniform sampler2D u_src; uniform sampler2D u_bl;
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = clamp(matteAt(v_px), 0.0, 1.0);
  o = vec4(mix(texture(u_bl, v_uv).rgb, s.rgb, m), s.a);
}`;

register({
  name: 'slow-push',
  draw(C, e) {
    const p = easeInout(C.lt / e.d);
    C.faceCam(1 + (num(e, 'zoom', 1.6) - 1) * p, 0.4);
    const s = C.W * num(e, 'blur', 0.006) * p;
    if (s > 0.6) {
      const bl = C.blurred(s, s > 6 ? 4 : 2);
      C.filter(C.gl.fx('roomblur', ROOMBLUR), { u_bl: bl.tex }, true);
      C.release(bl);
    }
    fxVignette(C, 0.25 * p);
  },
});

