// studio/effects_pro.py: captions (2-3 word chunks, active word in the accent colour) and kinetic (big lines slam in
// behind the head on their spoken times).
import { clamp, easeBack, easeOut, num, rgb, txt } from '../anim';
import type { FontKind } from '../fonts';
import { F } from '../fonts';
import { register } from '../frame';
import type { Img } from '../raster';
import { Img as RImg, blurImg, css, fitText } from '../raster';

type W = { w: string; s: number; e: number };
type Chunk = [number, number, W[]];

const chunkCache = new WeakMap<W[], Map<number, Chunk[]>>();

/** effects_pro._chunks: break on punctuation, pauses (> gap) or max_words; a chunk holds until the next starts */
export function chunks(ws: W[], maxWords = 3, gap = 0.35): Chunk[] {
  let byMax = chunkCache.get(ws);
  if (!byMax) chunkCache.set(ws, (byMax = new Map()));
  const hit = byMax.get(maxWords);
  if (hit) return hit;
  const groups: W[][] = [];
  let cur: W[] = [];
  ws.forEach((w, i) => {
    cur.push(w);
    const nxt = i + 1 < ws.length ? ws[i + 1] : null;
    const last = w.w.slice(-1);
    if (cur.length >= maxWords || '.,?!:;'.includes(last) || !nxt || nxt.s - w.e > gap) {
      groups.push(cur);
      cur = [];
    }
  });
  const out: Chunk[] = groups.map((ch, k) => {
    let end = ch[ch.length - 1].e + 0.45;
    if (k + 1 < groups.length) end = Math.min(end, groups[k + 1][0].s - 0.06);
    return [ch[0].s - 0.06, end, ch];
  });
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
      let f = F('uib', S);
      const total = () => tx.reduce((s, x) => s + f.getlength(x), 0) + f.getlength(' ') * (tx.length - 1);
      while (total() > W * 0.86 && S > 20) {
        S *= 0.92;
        f = F('uib', S);
      }
      const sp = f.getlength(' ');
      const tw = Math.trunc(tx.reduce((s, x) => s + f.getlength(x), 0) + sp * (tx.length - 1));
      const th = Math.trunc(S * 1.35);
      const pad = Math.trunc(S * 0.35);
      const lay = new RImg(tw + 2 * pad, th + 2 * pad);
      const sh = new RImg(lay.w, lay.h);
      let x = pad;
      const sw = Math.max(2, Math.trunc(S * 0.045));
      tx.forEach((wd, j) => {
        f.draw(sh.g, x, pad + S * 0.06, wd, 'rgba(0,0,0,0.6667)');
        f.draw(lay.g, x, pad, wd, css(j === act ? [...accent, 255] : [255, 255, 255, 255]), 'la', sw, css([20, 20, 22, 255]));
        x += f.getlength(wd) + sp;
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
