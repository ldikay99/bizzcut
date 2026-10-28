// Camera / frame-motion effects of vendor/fx.py: slow-push, locked-on, rabbit-hole, swipe, reel-frame, pause-point,
// uninstall (ported line by line; rasters are cached per clip, per-frame work stays on the GPU).
import { clamp, easeInout, easeOut, num, txt } from '../anim';
import type { Frame } from '../frame';
import { register } from '../frame';
import { Img as RImg, alphaComposite, line, rrect, shadowed, textImg } from '../raster';
import { INK } from './util';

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

// ---------- locked-on ----------
/** one raster per key kept in the clip state (the last one only: sizes that animate do not pile up) */
function once<T>(st: Map<string, unknown>, slot: string, key: string, build: () => T): T {
  const c = st.get(slot) as { k: string; v: T } | undefined;
  if (c && c.k === key) return c.v;
  const v = build();
  st.set(slot, { k: key, v });
  return v;
}

register({
  name: 'locked-on',
  draw(C, e, st) {
    C.faceCam(1 + (num(e, 'zoom', 1.35) - 1) * easeOut(C.lt / 0.6));
    const snap = easeOut(C.lt / 0.22);
    const s = C.fw * 0.85 * (1 + 0.6 * (1 - snap));
    const al = clamp(C.lt / 0.12) * clamp((e.d - C.lt) / 0.2);
    const size = Math.trunc(2 * s + 40);
    const wd = Math.max(4, Math.trunc(C.W / 200));
    const L = Math.trunc(s * 0.32);
    const br = once(st, 'br', `${size}:${L}:${wd}`, () => {
      const im = new RImg(size, Math.trunc(size * 1.25));
      const [x0, y0, x1, y1] = [20, 20, size - 20, im.h - 20];
      for (const [px, py, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]])
        line(im.g, [[px, py + dy * L], [px, py], [px + dx * L, py]], [255, 255, 255, 255], wd, 'curve');
      return shadowed(im, 6, 2, 120);
    });
    C.place(br, C.fx, C.fy, 1, 0, al, false, false, true);
    const label = txt(e, 'text', 'LOCKED ON').toUpperCase();
    const pill = once(st, 'pill', `${label}:${C.W}`, () => {
      const tag = textImg(label, C.W * 0.022, 'mono', INK);
      const p = rrect(tag.w + 10, tag.h, tag.h / 2, [255, 255, 255, 235]);
      alphaComposite(p, tag, 5, 0);
      return p;
    });
    C.place(pill, C.fx, C.fy + s * 1.25 + pill.h, 1, 0, clamp((C.lt - 0.15) / 0.15) * al, false, true);
  },
});
