// Group G of the live ports: vendor/fx.py timeline (red_timeline: the engine has no studio_timeline, so every look
// draws this), studio/motion.py counter (big / pill / roll), vendor/fx.py noise (reel cards behind the head).
// Rasters are built once per clip params (or once per discrete state) in `st` and only placed per frame.
import type { Fx } from '../anim';
import { clamp, easeOut, rgb, txt } from '../anim';
import { F } from '../fonts';
import type { Frame } from '../frame';
import { register } from '../frame';
import type { Img, RGBA } from '../raster';
import { Img as RImg, blurImg, css, ellipse, roundedRect, rrect, textImg } from '../raster';
import { fxVignette } from './port_b';

/** fx.fade */
const fade = (C: Frame, e: Fx, t = 0.2) => clamp((e.d - C.lt) / t);

function cached<T>(st: Map<string, unknown>, key: string, fn: () => T): T {
  let v = st.get(key) as T | undefined;
  if (v === undefined) st.set(key, (v = fn()));
  return v;
}

/** one raster per key kept in a slot (the last one only) */
function once<T>(st: Map<string, unknown>, slot: string, key: string, build: () => T): T {
  const c = st.get(slot) as { k: string; v: T } | undefined;
  if (c && c.k === key) return c.v;
  const v = build();
  st.set(slot, { k: key, v });
  return v;
}

/** fx.ink: the colour's own alpha times a */
function ink(c: readonly number[], a = 255): RGBA {
  const A = c[3] ?? 255;
  return [c[0] | 0, c[1] | 0, c[2] | 0, A >= 255 ? a : Math.trunc((A * Math.trunc(a) + 127) / 255)];
}

// ---------- timeline (red_timeline) ----------
/** the dark red film grade: the person keeps a warm skin tone, the room goes red monochrome */
const REDGRADE = `uniform sampler2D u_src; uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = clamp(matteAt(v_px), 0.0, 1.0);
  float lum = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  vec3 bg = clamp(lum * vec3(1.05, 0.3, 0.27) * 0.85, 0.0, 1.0);
  vec3 you = clamp(s.rgb * vec3(1.04, 0.86, 0.82), 0.0, 1.0);
  o = vec4(mix(s.rgb, mix(bg, you, m), u_k), s.a);
}`;

const TL_CLIPS: [number, number, number][] = (
  [
    [[0.04, 0.24], [0.26, 0.5], [0.53, 0.76], [0.79, 0.96]],
    [[0.04, 0.3], [0.33, 0.45], [0.48, 0.7]],
    [[0.04, 0.55], [0.6, 0.96]],
  ] as [number, number][][]
).flatMap((segs, r) => segs.map(([a, b]) => [r, a, b] as [number, number, number]));

register({
  name: 'timeline',
  draw(C, e, st) {
    const W = C.W;
    const H = C.H;
    const lt = C.lt;
    const k = clamp(lt / 0.2);
    const al = fade(C, e);
    if (k > 0.001) {
      C.filter(C.gl.fx('redgrade', REDGRADE), { u_k: k }, true);
      fxVignette(C, 0.5 * k);
    }
    const red = rgb(e.o.color, [255, 52, 44]);
    const sl = (1 - easeOut(lt / 0.35)) * W * 0.08;
    const tb = clamp(lt / 0.15) * al;
    const secs = 21 + Math.trunc(lt * 3);
    const recS = `${txt(e, 'tc', 'REC')} 00:${String(secs).padStart(2, '0')}`;
    const rec = once(st, 'rec', recS, () => textImg(recS, W * 0.032, 'mono', red));
    const ds = Math.max(1, Math.trunc(rec.h * 0.36));
    const dot = cached(st, `dot:${ds}`, () => {
      const im = new RImg(ds, ds);
      ellipse(im.g, [0, 0, ds - 1, ds - 1], ink(red));
      return im;
    });
    const Y = H * 0.075;
    C.comp(dot, W * 0.065 - sl, Y + (rec.h - dot.h) / 2, tb * (Math.trunc(lt * 2.5) % 2 === 0 ? 1.0 : 0.35), false, true);
    C.comp(rec, W * 0.065 + dot.w * 1.4 - sl, Y, tb, false, true);
    const ti = cached(st, 'ti', () => textImg(txt(e, 'text', 'AUTO-EDIT'), W * 0.13, 'uib', [255, 255, 255], 0, [22, 22, 24], 10));
    C.comp(ti, W * 0.055 - sl, Y + rec.h * 0.85, tb, false, true);
    const su = cached(st, 'su', () => textImg(txt(e, 'sub', 'timeline by Studio'), W * 0.037, 'uim', red));
    C.comp(su, W * 0.065 - sl, Y + rec.h * 0.85 + ti.h * 0.88, tb, false, true);

    // the panel: one raster per number of lit clips (lit = the playhead passed the clip's start)
    const pw = Math.trunc(W * 0.9);
    const phh = Math.trunc(H * 0.19);
    const py = H * 0.755 + (1 - easeOut((lt - 0.1) / 0.35)) * H * 0.3;
    const p = 0.04 + 0.92 * clamp(lt / (e.d * 0.95));
    const phX = pw * p;
    const nOn = TL_CLIPS.filter(([, a]) => pw * a < phX).length;
    const blurR = Math.trunc(W / 90);
    const [lay, glow] = once(st, 'panel', String(nOn), () => {
      const lay = rrect(pw, phh, W * 0.03, [14, 10, 10, 215], [255, 70, 60, 90], 2);
      const f = F('mono', W * 0.022);
      for (let j = 0; j < 4; j++) f.draw(lay.g, pw * (0.05 + 0.3 * j), phh * 0.12, `00:0${j}`, css([170, 170, 175, 255]), 'lm');
      const gl = new RImg(pw, phh);
      let lit = 0;
      for (const [r, a, b] of TL_CLIPS) {
        const y0 = phh * (0.27 + 0.235 * r);
        const on = pw * a < phX;
        const box: [number, number, number, number] = [pw * a, y0, pw * b, y0 + phh * 0.17];
        roundedRect(lay.g, box, phh * 0.04, on ? ink(red) : [120, 30, 28, 255]);
        if (on) {
          roundedRect(gl.g, box, phh * 0.04, ink(red, 200));
          lit++;
        }
      }
      return [lay, lit ? blurImg(gl, blurR) : null] as [Img, Img | null];
    });
    const x0 = (W - pw) / 2;
    if (glow) C.comp(glow, x0, py, al, false, true);
    // the glowing playhead: a blurred thick line under the panel, a sharp white line over it
    const gw = Math.max(8, Math.trunc(W / 100));
    const gpad = blurR * 3;
    const ph = cached(st, 'phglow', () => {
      const im = new RImg(gw + 2 * gpad, phh);
      im.g.fillStyle = css([255, 255, 255, 255]);
      im.g.fillRect(gpad, phh * 0.2, gw, phh * 0.77);
      return blurImg(im, blurR);
    });
    C.comp(ph, x0 + phX - gw / 2 - gpad, py, al, false, true);
    C.comp(lay, x0, py, al, false, true);
    const lw = Math.max(3, Math.trunc(W / 300));
    const line = cached(st, 'phline', () => rrect(lw, phh * 0.77, 0, [255, 255, 255, 255]));
    C.comp(line, x0 + phX - lw / 2, py + phh * 0.2, al, false, true);
  },
});
