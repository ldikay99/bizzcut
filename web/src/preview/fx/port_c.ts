// vendor/fx.py text / title graphics: headline-box, split-headline, reject-stamp, countdown-flip.
// Rasters (text, boxes, stamps) are built once per clip params in `st` and only placed per frame.
import type { Fx } from '../anim';
import { clamp, easeBack, easeOut, num, rgb, txt } from '../anim';
import { F } from '../fonts';
import type { Frame } from '../frame';
import { register } from '../frame';
import type { Img } from '../raster';
import { Img as RImg, alphaComposite, css, fitText, resize, roundedRect, rrect, shadowed, textImg } from '../raster';
import { PyRandom } from '../pyrandom';
import { INK } from './util';

const GREEN = [34, 197, 94] as const;
const CREAM = [255, 244, 214] as const;

/** fx.fade */
const fade = (C: Frame, e: Fx, t = 0.2) => clamp((e.d - C.lt) / t);
/** fx.pop */
const pop = (C: Frame, t0: number, dur = 0.3) => (C.lt > t0 ? easeBack((C.lt - t0) / dur) : 0);

/** fx.lines_fit */
function linesFit(lines: string[], maxW: number, kind: Parameters<typeof F>[0], start: number): number {
  let size = start;
  while (size > 10 && Math.max(...lines.map((l) => F(kind, size).getlength(l))) > maxW) size = Math.trunc(size * 0.94);
  return size;
}

function cached<T>(st: Map<string, unknown>, key: string, fn: () => T): T {
  let v = st.get(key) as T | undefined;
  if (v === undefined) st.set(key, (v = fn()));
  return v;
}

// ---------- headline-box ----------
register({
  name: 'headline-box',
  draw(C, e, st) {
    C.faceCam(1 + (num(e, 'zoom', 1.2) - 1) * easeOut(C.lt / 0.22), 0.45);
    const W = C.W;
    const al = fade(C, e);
    const lines = txt(e, 'text', 'How I edit|my reels in minutes.').split('|');
    const S = cached(st, 'sz', () => linesFit(lines, W * 0.84, 'uib', Math.trunc(W * 0.085)));
    let y = Math.max(C.H * 0.06, C.fy - C.fw * 1.3 - S * 1.3 * lines.length);
    lines.forEach((ln, j) => {
      const kj = clamp((C.lt - 0.1 - 0.12 * j) / 0.18);
      if (kj <= 0) {
        y += S * 1.3;
        return;
      }
      const boxed = j === lines.length - 1;
      const t = cached(st, `t:${j}`, () => textImg(ln, S, 'uib', boxed ? [16, 16, 18] : [255, 255, 255], 0, INK, boxed ? 0 : 9));
      if (boxed) {
        const bx = cached(st, `bx:${j}`, () => rrect(t.w - S * 0.15, S * 1.22, S * 0.08, [255, 255, 255, 255]));
        const wk = easeOut(kj);
        C.comp(bx, W / 2 - (t.w - S * 0.15) / 2, y, al, false, true, [0, 0, Math.max(1, Math.trunc(bx.w * wk)), bx.h]);
      }
      C.place(t, W / 2, y + S * 0.6, 0.92 + 0.08 * easeOut(kj), 0, al * kj, false, true);
      y += S * 1.3;
    });
  },
});

export { GREEN, CREAM, pop, RImg, alphaComposite, css, fitText, resize, roundedRect, shadowed, PyRandom, rgb };
export type { Img };
