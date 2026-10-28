// vendor/fx.py widget and list overlays: todo (a checklist card that ticks off), checklist (a glass task list),
// apple-toggles (a settings card flipping its switches), liquid-glass-graph (plus look=bento), glass-widgets,
// tier-list. Card rasters are cached per visible state, so a frame only redraws what changed.
import { clamp, easeBack, easeOut, txt } from '../anim';
import { F } from '../fonts';
import type { State } from '../frame';
import { register } from '../frame';
import { css, line, roundedRect, rrect, shadowed } from '../raster';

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


