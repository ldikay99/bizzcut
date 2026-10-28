// vendor/fx.py widget and list overlays: todo (a checklist card that ticks off), checklist (a glass task list),
// apple-toggles (a settings card flipping its switches), liquid-glass-graph (plus look=bento), glass-widgets,
// tier-list. Card rasters are cached per visible state, so a frame only redraws what changed.
import { clamp, easeBack, easeOut, num, rgb, txt } from '../anim';
import { F } from '../fonts';
import type { State } from '../frame';
import { register } from '../frame';
import { Img as RImg, alphaComposite, css, ellipse, fitText, line, roundedRect, rrect, shadowed, textImg } from '../raster';

const INK = [22, 22, 24] as const;

/** drop cached rasters of one family when a new state is drawn (keeps the clip's cache small) */
function cacheGet<T>(st: State, prefix: string, sig: string, make: () => T, keep = 1): T {
  const key = `${prefix}:${sig}`;
  let v = st.get(key) as T | undefined;
  if (v === undefined) {
    const fam = [...st.keys()].filter((k) => k.startsWith(`${prefix}:`));
    if (fam.length >= keep) for (const k of fam.slice(0, fam.length - keep + 1)) st.delete(k);
    v = make();
    st.set(key, v);
  }
  return v;
}

// ---------- todo ----------
function todoTicks(e: { o: Record<string, unknown>; start: number; d: number }, n: number): number[] {
  const raw = e.o.ticks;
  if (raw !== undefined && raw !== null && raw !== '' && raw !== false) {
    return String(raw)
      .split('|')
      .map((t) => parseFloat(t) - e.start);
  }
  return Array.from({ length: n }, (_, i) => (e.d * (i + 1)) / (n + 1));
}

register({
  name: 'todo',
  draw(C, e, st) {
    const { W, H } = C;
    const lt = C.lt;
    const items = txt(e, 'text', 'record the clip|cut the dead air|post it').split('|');
    const ticks = todoTicks(e, items.length);
    const cw = Math.trunc(W * 0.5);
    const lh = Math.trunc(cw * 0.13);
    const pad = Math.trunc(cw * 0.07);
    const done = ticks.filter((t) => lt >= t).length;
    // per item: -1 not ticked, else the strike-through progress (quantized: the raster changes only while it animates)
    const ks = items.map((_, i) => (i < ticks.length && lt >= ticks[i] ? Math.round(easeOut((lt - ticks[i]) / 0.25) * 400) / 400 : -1));
    const title = txt(e, 'title', 'TO DO').toUpperCase();
    const im = cacheGet(st, 'todo', `${done}|${ks.join(',')}|${cw}`, () => {
      const card = rrect(cw, pad * 2 + lh * (items.length + 1), cw * 0.07, [250, 248, 242, 235]);
      const d = card.g;
      F('ui', lh * 0.42).draw(d, pad, pad, title, 'rgba(200,140,20,1)');
      F('ui', lh * 0.36).draw(d, cw - pad, pad, `${done} of ${items.length}`, 'rgba(120,120,120,1)', 'ra');
      const f = F('ui', lh * 0.4);
      items.forEach((it, i) => {
        const y = pad + lh * (i + 1);
        const bx = lh * 0.42;
        const box: [number, number, number, number] = [pad, y + lh * 0.12, pad + bx, y + lh * 0.12 + bx];
        roundedRect(d, box, 6, null, [160, 160, 160, 255], 3);
        f.draw(d, pad + bx * 1.5, y + lh * 0.1, it, css([...INK, 255]));
        const k = ks[i];
        if (k >= 0) {
          roundedRect(d, box, 6, [52, 199, 89, 255]);
          const by = y + lh * 0.12;
          line(d, [[pad + bx * 0.22, by + bx * 0.52], [pad + bx * 0.42, by + bx * 0.74], [pad + bx * 0.8, by + bx * 0.28]], [255, 255, 255, 255], 4, null);
          const tw = f.getlength(it) * k;
          if (tw > 0) line(d, [[pad + bx * 1.5, y + lh * 0.36], [pad + bx * 1.5 + tw, y + lh * 0.36]], [...INK, 255], 3, null);
        }
      });
      return { card, sh: shadowed(card, 14, 8, 90) };
    });
    const left = C.fx > W / 2;
    const x = left ? W * 0.05 + cw / 2 : W * 0.95 - cw / 2;
    const pop = easeBack(lt / 0.3);
    const y = Math.max(im.card.h / 2 + H * 0.06, C.fy - C.fw * 1.4);
    C.place(im.sh, x, y, 0.8 + 0.2 * pop, 0, clamp(lt / 0.12) * clamp((e.d - lt) / 0.2), true);
  },
});


// ---------- apple-toggles ----------
register({
  name: 'apple-toggles',
  draw(C, e, st) {
    const rows = txt(e, 'text', 'One clip|Pick the effects|Zero editing apps').split('|');
    const below = txt(e, 'pos', 'above') === 'below';
    const lt = C.lt;
    if (!below) C.faceCam(1 + (num(e, 'zoom', 1.12) - 1) * easeOut(lt / 0.5), 0.56);
    const W = C.W;
    const cw = Math.trunc(W * 0.72);
    const rh = Math.trunc(W * 0.125);
    const ch = rh * rows.length;
    const r = Math.trunc(W * 0.055);
    const tw = Math.trunc(W * 0.135);
    const th = Math.trunc(W * 0.08);
    const tx = cw - Math.trunc(W * 0.05) - tw;
    const pad = Math.max(10, Math.trunc(W / 60)) * 2 + Math.trunc(W / 90);
    const base = cacheGet(st, 'base', `${cw}|${rows.join('|')}`, () => {
      const im = rrect(cw, ch, r, [255, 255, 255, 250]);
      const f = F('ui', W * 0.05);
      rows.forEach((s, i) => {
        f.draw(im.g, W * 0.05, i * rh + rh / 2, s, 'rgba(18,18,20,1)', 'lm');
        if (i) line(im.g, [[W * 0.05, i * rh], [cw, i * rh]], [222, 222, 226, 255], Math.max(2, Math.trunc(W / 900)), null);
      });
      return shadowed(im, Math.max(10, Math.trunc(W / 60)), Math.trunc(W / 90), 110);
    });
    const ticks = e.o.ticks ? String(e.o.ticks).split('|').map((x) => parseFloat(x)) : rows.map((_, i) => 0.45 + 0.34 * i);
    const oc = rgb(e.o.color, [52, 199, 89]) as number[];
    const onc = [oc[0], oc[1], oc[2], oc[3] ?? 255];
    const us = rows.map((_, i) => (i < ticks.length ? Math.round(easeOut((lt - ticks[i]) / 0.2) * 300) / 300 : 0));
    const im = cacheGet(st, 'card', `${base.id}|${onc.join(',')}|${us.join(',')}`, () => {
      const out = new RImg(base.w, base.h);
      const d = out.g;
      d.drawImage(base.c, 0, 0);
      const off = [233, 233, 235];
      us.forEach((u, i) => {
        const col: [number, number, number, number] = [
          Math.trunc(off[0] * (1 - u) + onc[0] * u),
          Math.trunc(off[1] * (1 - u) + onc[1] * u),
          Math.trunc(off[2] * (1 - u) + onc[2] * u),
          onc[3] >= 255 ? 255 : Math.round(255 + (onc[3] - 255) * u),
        ];
        const x0 = pad + tx;
        const y0 = pad + i * rh + (rh - th) / 2;
        roundedRect(d, [x0, y0, x0 + tw, y0 + th], Math.trunc(th / 2), col);
        const kr = th / 2 - W * 0.006;
        const kx = x0 + th / 2 + (tw - th) * u;
        const ky = y0 + th / 2;
        // ImageDraw replaces pixels: the knob's soft shadow punches a see-through crescent
        d.save();
        d.globalCompositeOperation = 'destination-out';
        ellipse(d, [kx - kr, ky - kr + W * 0.002, kx + kr, ky + kr + W * 0.004], [0, 0, 0, 255]);
        d.restore();
        ellipse(d, [kx - kr, ky - kr + W * 0.002, kx + kr, ky + kr + W * 0.004], [0, 0, 0, 40]);
        ellipse(d, [kx - kr, ky - kr, kx + kr, ky + kr], [255, 255, 255, 255]);
      });
      return out;
    });
    const q = lt > 0 ? easeBack(lt / 0.38) : 0;
    const al = clamp((e.d - lt) / 0.2) * clamp(lt / 0.1);
    if (below) {
      C.place(im, C.W / 2, Math.min(C.H - ch * 0.75, C.fy + C.fw * 2.5), 0.6 + 0.4 * q, 0, al, false, true);
      return;
    }
    const cy = Math.max(C.H * 0.08 + ch / 2, C.fy - C.fw * 0.95 + C.fw * num(e, 'overlap', 0.08) - ch / 2);
    C.place(im, C.W / 2, cy + (1 - q) * C.W * 0.04, 0.6 + 0.4 * q, 0, al, true);
  },
});

// ---------- tier-list ----------
const TIERS: [string, [number, number, number]][] = [
  ['S', [255, 127, 127]], ['A', [255, 191, 127]], ['B', [255, 223, 127]], ['C', [191, 255, 127]], ['D', [127, 191, 255]], ['F', [191, 127, 255]],
];

register({
  name: 'tier-list',
  draw(C, e, st) {
    const { W, H } = C;
    const lt = C.lt;
    const al = clamp((e.d - lt) / 0.2);
    const title = txt(e, 'title', 'best way to edit a reel?');
    const ttl = cacheGet(st, 'ttl', `${W}|${title}`, () => fitText(title, W * 0.88, 'serif', Math.trunc(W * 0.11), { fill: [255, 214, 10], shadow: 8 }));
    C.place(ttl, W / 2, Math.max(ttl.h * 0.6, C.fy - C.fw * 1.65), 0.9 + 0.1 * easeOut(lt / 0.3), 0, al * clamp(lt / 0.15), true);
    const cw = Math.trunc(W * 0.66);
    const rh = Math.trunc(W * 0.082);
    const pad = Math.trunc(W * 0.015);
    const chh = pad * 2 + rh * 6 + pad * 5;
    const others = txt(e, 'others', 'templates|timelines|apps|doing it by hand');
    const bd = cacheGet(st, 'bd', `${W}|${others}`, () => {
      const fill = new Map<string, string>();
      others.split('|').forEach((s, i) => i < 4 && fill.set('BCDF'[i], s));
      const im = rrect(cw, chh, W * 0.025, [22, 22, 26, 240]);
      const d = im.g;
      TIERS.forEach(([lab, col], i) => {
        const y = pad + i * (rh + pad);
        roundedRect(d, [pad, y, pad + rh, y + rh], Math.trunc(rh * 0.14), [col[0], col[1], col[2], 255]);
        F('uib', rh * 0.5).draw(d, pad + rh / 2, y + rh / 2, lab, 'rgba(20,20,22,1)', 'mm');
        roundedRect(d, [pad * 2 + rh, y, cw - pad, y + rh], Math.trunc(rh * 0.14), [40, 40, 46, 255]);
        const s = fill.get(lab);
        if (s !== undefined) {
          const f = F('uim', rh * 0.3);
          const tw = f.getlength(s) + rh * 0.4;
          roundedRect(d, [pad * 3 + rh, y + rh * 0.15, pad * 3 + rh + tw, y + rh * 0.85], Math.trunc(rh * 0.12), [78, 78, 86, 255]);
          f.draw(d, pad * 3 + rh + rh * 0.2, y + rh / 2, s, 'rgba(225,225,230,1)', 'lm');
        }
      });
      return shadowed(im, 18, 10, 120);
    });
    const top = Math.min(H * 0.95 - bd.h, Math.max(C.fy + C.fw * 1.4, H * 0.45));
    const k = easeBack(lt / 0.35);
    const bx = W / 2;
    const by = top + bd.h / 2 + (1 - k) * H * 0.15;
    C.place(bd, bx, by, 1, 0, al * clamp(lt / 0.12), false, true);
    const item = txt(e, 'item', 'Studio');
    const tl = cacheGet(st, 'tile', `${W}|${item}`, () => {
      const tile = shadowed(rrect(Math.trunc(rh * 2.6), Math.trunc(rh * 0.8), rh * 0.16, [217, 119, 87, 255]), 8, 4, 100);
      const tx = textImg(item, rh * 0.36, 'uib', [255, 255, 255]);
      alphaComposite(tile, tx, Math.floor((tile.w - tx.w) / 2), Math.floor((tile.h - tx.h) / 2) - 3);
      return tile;
    });
    const sx = W * 0.86;
    const sy = C.fy + C.fw * 0.4;
    const ex = bx - bd.w / 2 + 18 + pad * 3 + rh + tl.w / 2 - 10;
    const ey = by - bd.h / 2 + 18 + pad + rh / 2;
    const q = easeBack((lt - 0.45) / 0.4);
    if (lt > 0.4) C.place(tl, sx + (ex - sx) * q, sy + (ey - sy) * q, 1.25 - 0.25 * clamp(q), 18 * (1 - clamp(q)), al, false, true);
  },
});
