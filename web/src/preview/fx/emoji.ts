// studio/emoji_fx.py: an item of our own emoji library, flat or volume, recoloured, with the same entrance curves
// (pop, bounce, wiggle, float, spin-in, burst, none), white rim and drop shadow as the engine.
import type { Fx } from '../anim';
import { clamp, easeBack, easeBounce, easeOut, flag, num, rgb, txt } from '../anim';
import type { RGB } from '../emoji';
import { emojiRaster } from '../emoji';
import { register } from '../frame';
import { PyRandom } from '../pyrandom';
import type { Img } from '../raster';
import { Img as RImg, blurImg, shadowed } from '../raster';
import { anchorPoint } from './util';

export const EMOJI_ANIMS = ['pop', 'bounce', 'wiggle', 'float', 'spin-in', 'burst', 'none'] as const;

/** emoji_fx.colours: the recolour params that are set */
export function emojiColours(e: Fx): Partial<Record<'p' | 's' | 'a', RGB>> {
  const out: Partial<Record<'p' | 's' | 'a', RGB>> = {};
  for (const [k, key] of [['p', 'color'], ['s', 'color2'], ['a', 'color3']] as const) {
    const v = e.o[key];
    if (v === null || v === undefined || v === '') continue;
    const c = rgb(v, [-1, -1, -1]);
    if (c[0] >= 0) out[k] = [c[0], c[1], c[2]];
  }
  return out;
}

const cache = new Map<string, Img>();

/** emoji_fx.emoji_img: the drawing, an optional white die-cut rim, a soft drop shadow (cached) */
export function emojiImg(name: string, style: string, size: number, cols: Partial<Record<'p' | 's' | 'a', RGB>>, rim = false, shadow = true): Img {
  const sz = Math.max(8, Math.trunc(size));
  const key = `${name}|${style}|${sz}|${JSON.stringify(cols)}|${rim}|${shadow}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let im = emojiRaster(name, style, sz, cols);
  if (rim) {
    const rk = Math.max(2, Math.trunc(sz * 0.035));
    const sil = new RImg(im.w, im.h);
    sil.g.drawImage(im.c, 0, 0);
    sil.g.globalCompositeOperation = 'source-in';
    sil.g.fillStyle = '#fff';
    sil.g.fillRect(0, 0, im.w, im.h);
    const dil = new RImg(im.w, im.h);
    for (let y = -rk; y <= rk; y++) for (let x = -rk; x <= rk; x++) if (x * x + y * y <= rk * rk) dil.g.drawImage(sil.c, x, y);
    const base = blurImg(dil, 1.0, false);
    base.g.drawImage(im.c, 0, 0);
    im = base;
  }
  if (shadow) im = shadowed(im, Math.max(2, Math.trunc(sz * 0.035)), Math.max(1, Math.trunc(sz * 0.025)), 110);
  if (cache.size > 64) cache.clear();
  cache.set(key, im);
  return im;
}

/** emoji_fx.motion: [scale, rotation, dy, alpha] of the entrance + idle at local time lt */
export function emojiMotion(anim: string, lt: number, size: number, H: number, rot0: number): [number, number, number, number] {
  let sc = 1;
  let rot = rot0;
  let dy = 0;
  let al = clamp(lt / 0.06);
  if (anim === 'pop') {
    const k = lt / 0.32;
    sc = 0.2 + 0.8 * easeBack(k);
    rot = rot0 + (1 - easeOut(k)) * 20;
  } else if (anim === 'bounce') dy = -(1 - easeBounce(lt / 0.6)) * H * 0.12;
  else if (anim === 'wiggle') {
    sc = 0.3 + 0.7 * easeBack(lt / 0.25);
    rot = rot0 + 8 * Math.sin(lt * 30) * Math.exp(-Math.max(0, lt - 0.25) * 1.5);
  } else if (anim === 'spin-in') {
    const k = lt / 0.5;
    sc = 0.1 + 0.9 * easeBack(k);
    rot = rot0 - 360 * (1 - easeOut(k));
    al = clamp(lt / 0.12);
  } else if (anim === 'float') {
    al = clamp(lt / 0.3);
    dy = (1 - easeOut(lt / 0.5)) * size * 0.25;
  } else if (anim === 'none') al = 1;
  if (anim === 'pop' || anim === 'bounce' || anim === 'float' || anim === 'spin-in') {
    dy += Math.sin(lt * 2.6) * size * 0.03;
    rot += 2.5 * Math.sin(lt * 1.9);
  }
  return [sc, rot, dy, al];
}

register({
  name: 'emoji',
  draw(C, e, st) {
    const W = C.W;
    const name = txt(e, 'name', 'smile');
    const style0 = txt(e, 'style', 'volume');
    const style = style0 === 'flat' || style0 === 'volume' ? style0 : 'volume';
    const size = num(e, 'size', 0.18) * W;
    const anim = txt(e, 'anim', 'pop');
    const cols = emojiColours(e);
    const rim = flag(e, 'outline', false);
    const shadow = flag(e, 'shadow', true);
    const behind = flag(e, 'behind', false);
    const lt = C.lt;
    const [x, y] = anchorPoint(C, e);
    const rot0 = num(e, 'angle', 0);
    const kOut = clamp((e.d - lt) / 0.22);
    if (anim === 'burst') {
      const n = Math.trunc(num(e, 'count', 9));
      let parts = st.get('burst') as [number, number, number, number, number][] | undefined;
      if (!parts) {
        const rnd = new PyRandom(Math.trunc(num(e, 'seed', 3)));
        parts = Array.from({ length: n }, () => {
          const dx = rnd.uniform(-0.6, 0.6);
          const t0 = rnd.uniform(0, Math.max(0.1, e.d - 1.0));
          const s = rnd.uniform(0.5, 1.0);
          const r0 = rnd.uniform(-25, 25);
          const sp = rnd.uniform(0.8, 1.6);
          return [dx, t0, s, r0, sp];
        });
        st.set('burst', parts);
      }
      for (const [dx, t0, s, r0, sp] of parts) {
        const q = (lt - t0) / sp;
        if (q <= 0 || q >= 1) continue;
        const im = emojiImg(name, style, size * s * 0.5, cols, rim, shadow);
        C.place(im, x + dx * size + Math.sin(q * 6 + r0) * size * 0.12, y - q * C.H * 0.32, 0.6 + 0.4 * easeBack(q / 0.2), r0 * (1 - q), clamp(q / 0.08) * clamp((1 - q) / 0.3) * kOut, behind, !behind);
      }
      return;
    }
    const im = emojiImg(name, style, size, cols, rim, shadow);
    const m = emojiMotion(anim, lt, size, C.H, rot0);
    const sc = m[0] * (0.6 + 0.4 * easeOut(kOut));
    C.place(im, x, y + m[2], sc, m[1], m[3] * kOut, behind, !behind);
  },
});
