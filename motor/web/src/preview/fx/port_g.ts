// Group G of the live ports: vendor/fx.py timeline (red_timeline: the engine has no studio_timeline, so every look
// draws this), studio/motion.py counter (big / pill / roll), vendor/fx.py noise (reel cards behind the head) and
// the-bill (a receipt printing out of a slot).
// Rasters are built once per clip params (or once per discrete state) in `st` and only placed per frame.
import type { Fx } from '../anim';
import { clamp, col, easeBack, easeInout, easeOut, flag, num, rgb, txt } from '../anim';
import type { FontKind } from '../fonts';
import { F } from '../fonts';
import type { Frame } from '../frame';
import { register } from '../frame';
import type { Img, RGBA, Word } from '../raster';
import { Img as RImg, blurImg, css, ellipse, polygon, roundedRect, rrect, shadowed, textImg, wordImg } from '../raster';
import { fxVignette } from './port_b';
import { FONTS, INK, WHITE, textAnchor } from './util';
import { cardsDrawable, cardsOf } from './port_d';
import { PyRandom } from '../pyrandom';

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
    // the lit clips are the nOn with the earliest starts: every state is known ahead, so the next one is drawn on a
    // frame that did not have to draw one (each costs a blur)
    const starts = TL_CLIPS.map(([, a]) => a).sort((x, y) => x - y);
    const panel = (n: number) => {
      const lay = rrect(pw, phh, W * 0.03, [14, 10, 10, 215], [255, 70, 60, 90], 2);
      const f = F('mono', W * 0.022);
      for (let j = 0; j < 4; j++) f.draw(lay.g, pw * (0.05 + 0.3 * j), phh * 0.12, `00:0${j}`, css([170, 170, 175, 255]), 'lm');
      const gl = new RImg(pw, phh);
      let lit = 0;
      for (const [r, a, b] of TL_CLIPS) {
        const y0 = phh * (0.27 + 0.235 * r);
        const on = n > 0 && a <= starts[n - 1];
        const box: [number, number, number, number] = [pw * a, y0, pw * b, y0 + phh * 0.17];
        roundedRect(lay.g, box, phh * 0.04, on ? ink(red) : [120, 30, 28, 255]);
        if (on) {
          roundedRect(gl.g, box, phh * 0.04, ink(red, 200));
          lit++;
        }
      }
      return [lay, lit ? blurImg(gl, blurR) : null] as [Img, Img | null];
    };
    const pk = (n: number) => `panel:${n}:${pw}:${red}`;
    let built = false;
    const [lay, glow] = cached(st, pk(nOn), () => {
      built = true;
      return panel(nOn);
    });
    const next = starts.findIndex((a, k) => k >= nOn && a > (nOn ? starts[nOn - 1] : -1));
    const n2 = next >= 0 ? starts.filter((a) => a <= starts[next]).length : -1;
    // only this state and the next are kept
    for (const k of [...st.keys()]) if (k.startsWith('panel:') && k !== pk(nOn) && k !== pk(n2)) st.delete(k);
    if (!built && n2 >= 0 && !st.has(pk(n2))) st.set(pk(n2), panel(n2));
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

// ---------- counter (studio/motion.py fx_counter) ----------
/** motion.parse_num: '$250K' -> ['$', 250, 'K', 0]; '4.8x' -> ['', 4.8, 'x', 1] */
export function parseNum(s: string): [string, number, string, number] {
  const m = /^\s*([^\d\-.]*)(-?[\d,]*\.?\d+)?([\s\S]*)$/.exec(s);
  const pre = m ? m[1] : '';
  const n = ((m && m[2]) || '0').replace(/,/g, '');
  const suf = m ? m[3] : '';
  return [pre.trim(), parseFloat(n), suf.trim(), n.includes('.') ? n.split('.')[1].length : 0];
}

/** motion._fmt */
export function fmtNum(v: number, suf: string, dp: number, sep: boolean, prefix: string): string {
  let s = v.toFixed(dp);
  if (sep && !suf && Math.abs(v) >= 1000) {
    const neg = s.startsWith('-');
    const [i, f] = (neg ? s.slice(1) : s).split('.');
    s = (neg ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f !== undefined ? `.${f}` : '');
  }
  return `${prefix}${s}${suf}`;
}

/** motion.num_img: the number string from cached per-character word rasters (one composite per distinct string) */
function numImg(st: Map<string, unknown>, s: string, size: number, kind: FontKind, fill: readonly number[], shadow = 0, tag = 'n'): Word {
  return once(st, `numimg:${tag}`, `${s}|${size}|${kind}|${fill.join(',')}|${shadow}`, () => {
    const f = F(kind, size);
    const chars = [...s];
    const g = new Map<string, Word>();
    for (const ch of chars) if (!g.has(ch)) g.set(ch, wordImg(ch, size, kind, fill, 0, INK, shadow));
    const ox = Math.max(...chars.map((ch) => g.get(ch)!.ox));
    const oy = Math.max(...chars.map((ch) => g.get(ch)!.oy));
    const xs: number[] = [];
    let x = 0;
    for (const ch of chars) {
      xs.push(x);
      x += f.getlength(ch);
    }
    const hh = Math.max(...chars.map((ch) => g.get(ch)!.im.h - g.get(ch)!.oy)) + oy;
    const im = new RImg(Math.trunc(x + 2 * ox + 2), Math.trunc(hh));
    chars.forEach((ch, j) => {
      const w = g.get(ch)!;
      im.g.drawImage(w.im.c, Math.trunc(ox + xs[j] - w.ox), Math.trunc(oy - w.oy));
    });
    return { im, ox, oy };
  });
}

const sum3 = (c: readonly number[]) => c[0] + c[1] + c[2];

register({
  name: 'counter',
  draw(C, e, st) {
    const W = C.W;
    const u = W / 1080;
    const lt = C.lt;
    const style = txt(e, 'style', 'big');
    const a = parseNum(txt(e, 'from', '0'))[1];
    const [pre, b, suf, dp] = parseNum(txt(e, 'to', '10K'));
    const prefix = txt(e, 'prefix', '') || pre;
    const sep = flag(e, 'separator', true);
    const label = txt(e, 'caption', '');
    const dur = num(e, 'count_for', 0) || Math.max(0.4, Math.min(e.d * 0.7, 1.6));
    const delay = num(e, 'delay', 0.15);
    const ez = ({ linear: (x: number) => clamp(x), inout: easeInout } as Record<string, (x: number) => number>)[txt(e, 'ease', 'out')] ?? easeOut;
    const p = ez((lt - delay) / dur);
    const v = a + (b - a) * p;
    const fill = col(e, 'color', [255, 255, 255]);
    const acc = col(e, 'accent', [255, 214, 10]);
    const kIn = easeBack(lt / 0.3);
    const kOut = clamp((e.d - lt) / 0.22);
    const al = clamp(lt / 0.08) * kOut;
    const punch = lt > delay + dur ? 1 + 0.08 * Math.sin(Math.PI * clamp((lt - delay - dur) / 0.22)) : 1;
    const behind = flag(e, 'behind', style === 'big');
    const kind = FONTS[txt(e, 'font', 'anton')] ?? 'anton';
    const final = fmtNum(b, suf, dp, sep, prefix);
    const size = cached(st, 'size', () => {
      let s = num(e, 'size', style === 'big' ? 0.24 : 0.13) * W;
      while (s > 20 && F(kind, s).getlength(final) > W * 0.86) s *= 0.93;
      return s;
    });
    const f = F(kind, size);
    const bwid = f.getlength(final);
    const bht = size * (label ? 1.3 : 1.0);
    const [cx, cy] = textAnchor(C, e, bwid, bht, 'auto');
    if (style === 'roll') {
      roll(C, e, st, final, p, kind, size, fill, acc, cx, cy, al, behind, label, u);
      return;
    }
    const s = fmtNum(v, suf, dp, sep, prefix);
    let im: Img;
    if (style === 'pill') {
      const on = sum3(acc) > 450 ? INK : WHITE;
      const fL = F('uib', size * 0.42);
      const bN = f.getbbox('0');
      const wN = f.getlength(final);
      const wL = label ? fL.getlength(label) : 0;
      const pad = size * 0.38;
      const gap = label ? size * 0.28 : 0;
      const ph = bN[3] - bN[1] + 2 * pad * 0.8;
      const pw = wN + gap + wL + 2 * pad;
      const base = ph / 2 + (bN[3] - bN[1]) / 2;
      const [bg, off] = cached(st, 'pill', () => {
        const pl = rrect(pw, ph, ph * 0.32, ink(acc));
        if (label) {
          const lab = wordImg(label, size * 0.42, 'uib', on);
          pl.g.drawImage(lab.im.c, Math.trunc(pad + wN + gap - lab.ox), Math.trunc(base - fL.getbbox('H')[3] - lab.oy));
        }
        const sp = Math.trunc(14 * u);
        return [shadowed(pl, sp, Math.trunc(6 * u), 110), sp * 2 + Math.trunc(6 * u)] as [Img, number];
      });
      im = once(st, 'pillnum', s, () => {
        const out = new RImg(bg.w, bg.h);
        out.g.drawImage(bg.c, 0, 0);
        const n = numImg(st, s, size, kind, on);
        out.g.drawImage(n.im.c, Math.trunc(off + pad - n.ox), Math.trunc(off + base - bN[3] - n.oy));
        return out;
      });
    } else {
      im = numImg(st, s, size, kind, fill, Math.max(3, Math.trunc(size * 0.05))).im;
    }
    // while the value changes every frame its texture is not kept in the GL cache
    const counting = p < 1;
    C.place(im, cx, cy - (label && style === 'big' ? size * 0.18 : 0), (0.7 + 0.3 * kIn) * punch, 0, al, behind, !behind, counting);
    if (label && style === 'big') {
      const lab = cached(st, 'lab', () => wordImg(label.toUpperCase(), size * 0.2, 'uib', acc, 0, INK, Math.max(2, Math.trunc(size * 0.03))).im);
      C.place(lab, cx, cy + size * 0.55, 1, 0, al * clamp((lt - 0.15) / 0.2), behind, !behind);
    }
  },
});

/** motion._roll: odometer digit columns spin and settle left to right on the final value */
function roll(C: Frame, e: Fx, st: Map<string, unknown>, final: string, p: number, kind: FontKind, size: number, fill: readonly number[], acc: readonly number[],
  cx: number, cy: number, al: number, behind: boolean, label: string, u: number) {
  const f = F(kind, size);
  const top = f.asc - f.getbbox('0')[1];
  const pt = Math.trunc(size * 0.1);
  const pb = Math.trunc(size * 0.24);
  const cellh = Math.trunc(top + pt + pb);
  const base = pt + top;
  const [strip, cw] = cached(st, `strip:${Math.trunc(size)}`, () => {
    let m = 0;
    for (let d = 0; d < 10; d++) m = Math.max(m, f.getlength(String(d)));
    const cw = Math.trunc(m + 2);
    const im = new RImg(cw, cellh * 11);
    for (let j = 0; j < 11; j++) f.draw(im.g, cw / 2, j * cellh + base, String(j % 10), css(ink(fill)), 'ms');
    return [im, cw] as [Img, number];
  });
  const chars = [...final];
  const isD = (ch: string) => ch >= '0' && ch <= '9';
  const widths = chars.map((ch) => (isD(ch) ? cw : Math.trunc(f.getlength(ch) + 2)));
  const tw = widths.reduce((x, y) => x + y, 0);
  if (flag(e, 'panel', true)) {
    const panel = cached(st, `panel:${Math.trunc(tw)}:${cellh}`, () =>
      shadowed(rrect(tw + size * 0.55, cellh * 1.12, size * 0.2, [16, 16, 18, 235]), Math.trunc(16 * u), Math.trunc(8 * u), 110));
    C.place(panel, cx, cy, 1, 0, al, behind, !behind);
  }
  let x = cx - tw / 2;
  const y = cy - cellh / 2;
  const digits: number[] = [];
  chars.forEach((ch, i) => {
    if (isD(ch)) digits.push(i);
  });
  chars.forEach((ch, i) => {
    if (isD(ch)) {
      const j = digits.indexOf(i);
      const q = easeOut(clamp(p * 1.3 - (0.3 * j) / Math.max(1, digits.length - 1)));
      const pos = (Number(ch) + 10 * (1 + digits.length - j)) * q;
      const yoff = Math.trunc((pos % 10) * cellh);
      C.comp(strip, x, y, al, behind, !behind, [0, yoff, cw, cellh]);
    } else {
      const im = cached(st, `ch:${ch}:${Math.trunc(size)}`, () => {
        const im = new RImg(widths[i], cellh);
        f.draw(im.g, widths[i] / 2, base, ch, css(ink(fill)), 'ms');
        return im;
      });
      C.comp(im, x, y, al, behind, !behind);
    }
    x += widths[i];
  });
  if (label) {
    const lab = cached(st, 'lab', () => wordImg(label.toUpperCase(), size * 0.24, 'uib', acc, 0, INK, 3).im);
    C.place(lab, cx, cy + cellh * 0.8, 1, 0, al, behind, !behind);
  }
}

// ---------- noise (vendor/fx.py fx_noise) ----------
// reel cards (the clip's images, else frames of the cut each with its own look) pile up behind the head, one every 0.22 s
register({
  name: 'noise',
  supports: cardsDrawable,
  draw(C, e, st) {
    const cw = Math.trunc(C.W * num(e, 'size', 0.34));
    const pos = cached(st, `pos:${e.d}`, () => {
      const rnd = new PyRandom(7);
      const n = Math.min(16, Math.max(4, Math.trunc(e.d / 0.22)));
      const out: [number, number, number][] = [];
      for (let i = 0; i < n; i++) out.push([rnd.uniform(0.14, 0.86), rnd.uniform(0.12, 0.52), rnd.uniform(-7, 7)]);
      return out;
    });
    const cards = cardsOf(C, e, st, cw);
    if (!cards || !cards.length) return;
    const out = clamp((e.d - C.lt) / 0.2);
    for (let i = 0; i < pos.length; i++) {
      const t0 = i * 0.22;
      if (C.lt < t0) break;
      const [x, y, r] = pos[i];
      const k = easeBack((C.lt - t0) / 0.25);
      C.place(cards[i % cards.length], x * C.W, y * C.H, 0.6 + 0.4 * k, r, clamp((C.lt - t0) / 0.08) * out, true);
    }
  },
});

// ---------- the-bill (vendor/fx.py fx_bill) ----------
// a receipt prints out of a slot near the top of the frame, behind the person; the paper (with its torn edge and
// shadow) is rebuilt only when the printed length changes
const CREAM = [244, 233, 216] as const;
const BILL = 'ORDER #0042|1x orbit|1x spotlight|1x lean-in|cut the dead air|TOTAL: 1 take';

register({
  name: 'the-bill',
  draw(C, e, st) {
    const { W, H } = C;
    const lines = txt(e, 'text', BILL).split('|');
    const rec = cached(st, 'r', () => {
      const pw = Math.trunc(W * 0.5);
      const lh = Math.trunc(pw * 0.085);
      const pad = Math.trunc(pw * 0.08);
      const im = new RImg(pw, pad * 2 + lh * (lines.length + 1));
      im.g.fillStyle = css([...CREAM, 255]);
      im.g.fillRect(0, 0, im.w, im.h);
      const f = F('mono', lh * 0.62);
      lines.forEach((ln, i) => {
        const last = i === lines.length - 1;
        const y = pad + lh * i + (last ? lh : 0);
        if (last)
          for (let x = pad; x < pw - pad; x += 14) {
            // ImageDraw writes the dash's pixels (ink at 140 alpha replaces the paper: see-through)
            const yy = Math.round(y - lh * 0.45);
            im.g.clearRect(x, yy - 1, 8, 2);
            im.g.fillStyle = css([...INK, 140]);
            im.g.fillRect(x, yy - 1, 8, 2);
          }
        f.draw(im.g, pad, y, ln, css([...INK, 255]), 'la');
      });
      return im;
    });
    const slotY = H * 0.075;
    const sw = W * 0.62;
    const maxH = Math.max(80, C.fy - C.fw * 1.3 - slotY);
    const s = Math.min(1.0, maxH / rec.h);
    const pr = easeInout(C.lt / (e.d * 0.75));
    const L = Math.trunc(rec.h * pr);
    const al = clamp((e.d - C.lt) / 0.25);
    const cx = W / 2;
    if (L > 2) {
      const paper = once(st, 'paper', String(L), () => {
        const z = 14;
        const jag = new RImg(rec.w, L + z);
        jag.g.drawImage(rec.c, 0, 0, rec.w, L, 0, 0, rec.w, L);
        const pts: [number, number][] = [];
        for (let x = 0; x <= rec.w; x += 2 * z) pts.push([x, L]);
        pts.push([rec.w, L]);
        for (let x = rec.w - 2 * z; x >= 0; x -= 2 * z) pts.push([x + z, L + z]);
        polygon(jag.g, pts, [...CREAM, 255]);
        return shadowed(jag, 10, 6, 90);
      });
      const h = s < 1 ? Math.trunc(paper.h * s) : paper.h;
      // a new raster every printed line: uploaded without mipmaps and freed after the frame
      C.place(paper, cx, slotY - 10 * s + h / 2, s < 1 ? s : 1, 0, al, true, false, true);
    }
    const slot = cached(st, 'slot', () => shadowed(rrect(sw, H * 0.03, H * 0.015, [30, 30, 34, 255], [90, 90, 96, 255], 3), 10, 6, 140));
    C.place(slot, cx, slotY, 1, 0, al * clamp(C.lt / 0.15), true);
  },
});
