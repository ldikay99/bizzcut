// studio/effects_pro.py: captions (2-3 word chunks, active word in the accent colour) and kinetic (big lines slam in
// behind the head on their spoken times).
import { clamp, easeBack, easeOut, num, rgb, txt } from '../anim';
import type { FontKind } from '../fonts';
import { F } from '../fonts';
import { chunkWords, wordLines } from '../textruns';
import { register } from '../frame';
import type { Img } from '../raster';
import { Img as RImg, blurImg, css, fitText } from '../raster';

type W = { w: string; s: number; e: number };
type Chunk = [number, number, W[]];

const chunkCache = new WeakMap<W[], Map<number, Chunk[]>>();

/** effects_pro._chunks (textlayout.chunk_words): break on punctuation of any script, pauses (> gap) or max_words
 * (words written without spaces count a third per cluster); a chunk holds until the next starts */
export function chunks(ws: W[], maxWords = 3, gap = 0.35): Chunk[] {
  let byMax = chunkCache.get(ws);
  if (!byMax) chunkCache.set(ws, (byMax = new Map()));
  const hit = byMax.get(maxWords);
  if (hit) return hit;
  const out = chunkWords(ws, maxWords, gap);
  byMax.set(maxWords, out);
  return out;
}

register({
  name: 'captions',
  draw(C, e, st) {
    if (!e.o.words) return;
    const t = e.start + C.lt;
    const list = chunks(C.S.words, Math.trunc(num(e, 'max', 3)));
    const k = list.findIndex(([a, b]) => a <= t && t < b);
    if (k < 0) return;
    const [a, , words] = list[k];
    let act = 0;
    words.forEach((w, j) => {
      if (w.s - 0.02 <= t) act = j;
    });
    const key = `cap:${k}:${act}:${words.map((w) => w.w).join(' ')}`;
    let im = st.get(key) as Img | undefined;
    if (!im) {
      if (st.size > 40) st.clear();
      const W = C.W;
      let S = num(e, 'size', 0.074) * W;
      const accent = rgb(e.o.accent, [255, 214, 10]);
      const tx = words.map((w) => w.w);
      const kind = String(e.o.font || 'uib') as FontKind;
      let f = F(kind, S);
      // words in order of reading: right-to-left chunks run from the right, CJK / Thai words touch; fit wrap: more
      // lines at the asked size instead of a smaller one (wordLines)
      const wrap = String(e.o.fit || 'shrink') === 'wrap';
      const lines = () => wordLines(tx, tx.map((x) => f.getlength(x)), f.getlength(' '), W * 0.86, wrap);
      while (Math.max(...lines().map((l) => l[2])) > W * 0.86 && S > 20) {
        S *= 0.92;
        f = F(kind, S);
      }
      const ls = lines();
      const tw = Math.trunc(Math.max(...ls.map((l) => l[2])));
      const lh = Math.trunc(S * 1.2);
      const th = Math.trunc(S * 1.35) + lh * (ls.length - 1);
      const pad = Math.trunc(S * 0.35);
      const lay = new RImg(tw + 2 * pad, th + 2 * pad);
      const sh = new RImg(lay.w, lay.h);
      const sw = Math.max(2, Math.trunc(S * 0.045));
      ls.forEach(([idx, xs, lw], li) => {
        idx.forEach((j, k) => {
          const x = ls.length > 1 ? pad + (tw - lw) / 2 + xs[k] : pad + xs[k];
          const y = pad + li * lh;
          const wd = tx[j];
          f.draw(sh.g, x, y + S * 0.06, wd, 'rgba(0,0,0,0.6667)');
          f.draw(lay.g, x, y, wd, css(j === act ? [...accent, 255] : [255, 255, 255, 255]), 'la', sw, css([20, 20, 22, 255]));
        });
      });
      const out = blurImg(sh, S * 0.09);
      const o2 = out === sh ? sh : out;
      o2.g.drawImage(lay.c, 0, 0);
      im = o2;
      st.set(key, im);
    }
    const pk = easeBack(clamp((t - a) / 0.14));
    C.place(im, C.W / 2, C.H * num(e, 'y', 0.76), 0.88 + 0.12 * pk, 0, clamp((t - a) / 0.03 + 0.34) * clamp((e.end - t) / 0.08));
  },
});

register({
  name: 'kinetic',
  draw(C, e, st) {
    const lines = txt(e, 'text', 'BIG|IDEA').split('|').filter((s) => s);
    const tparts = String(e.o.times ?? '').split('|').filter((x) => x);
    let times = tparts.map((x) => Number(x) - e.start);
    if (!times.length) times = lines.map((_, j) => (e.d * 0.6 * j) / Math.max(1, lines.length));
    const { W, H } = C;
    const u = W / 1080;
    const kind = String(e.o.font ?? 'anton') as FontKind;
    const base = rgb(e.o.color, [255, 250, 240]);
    const acc = rgb(e.o.accent, [255, 214, 10]);
    let imgs = st.get('imgs') as Img[] | undefined;
    if (!imgs) {
      imgs = lines.map((ln, j) =>
        fitText(ln.toUpperCase(), W * 0.92, kind, Math.trunc(W * 0.34), { fill: j === lines.length - 1 && lines.length > 1 ? acc : base, shadow: Math.trunc(14 * u) }),
      );
      st.set('imgs', imgs);
    }
    const gap = -Math.trunc(18 * u);
    const total = imgs.reduce((s, im) => s + im.h, 0) + gap * (imgs.length - 1);
    const headTop = C.fy - C.fw * 1.3;
    const bottom = headTop + C.fw * num(e, 'overlap', 0.45);
    const top = Math.max(H * 0.04, bottom - total);
    const kOut = clamp((e.d - C.lt) / 0.22);
    let y = top;
    imgs.forEach((im, j) => {
      const t0 = j < times.length ? times[j] : times[times.length - 1];
      if (C.lt >= t0) {
        const q = (C.lt - t0) / 0.2;
        const sc = 1 + 0.35 * (1 - easeBack(q));
        const a = clamp((C.lt - t0) / 0.07) * kOut;
        C.place(im, W / 2, y + im.h / 2 - (1 - easeOut(q)) * 30 * u, sc, 0, a, true);
      }
      y += im.h + gap;
    });
  },
});
