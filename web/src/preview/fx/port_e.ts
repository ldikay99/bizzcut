// vendor/fx.py widget and list overlays: todo (a checklist card that ticks off), checklist (a glass task list),
// apple-toggles (a settings card flipping its switches), liquid-glass-graph (look=bento: port_f),
// tier-list. Card rasters are cached per visible state, so a frame only redraws what changed.
import { clamp, easeBack, easeInout, easeOut, num, rgb, txt } from '../anim';
import { F } from '../fonts';
import type { Frame, State } from '../frame';
import { register } from '../frame';
import type { RGBA } from '../raster';
import type { Mat3 } from '../gl';
import { mul } from '../gl';
import { Img as RImg, alphaComposite, blurImg, css, ellipse, fitText, line, polygon, roundedRect, rrect, shadowOf, shadowed, textImg } from '../raster';

const INK = [22, 22, 24] as const;

/** drop cached rasters of one family when a new state is drawn (keeps the clip's cache small) */
export function cacheGet<T>(st: State, prefix: string, sig: string, make: () => T, keep = 1): T {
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

// ---------- liquid glass (fx.glass, liquid=True) ----------
// The room behind the panel, lightly blurred, bent at the rim along the radial normal (a red/blue fringe), with a
// specular edge lit from the top-left. One pass over the panel quad, reading a blurred copy of cur.
const LIQUID = `
uniform sampler2D u_blur;
uniform vec2 u_qsize;
uniform float u_r;
uniform float u_u;
uniform float u_dark;
uniform vec3 u_tint;
uniform float u_alpha;
void main() {
  vec2 xy = v_q * u_qsize;
  vec2 p = xy - u_qsize * 0.5;
  float sdf = sdRR(p, u_qsize * 0.5, u_r);
  float d = max(-sdf, 0.0) / u_u;
  vec2 n = p / (length(p) + 1e-3);
  float k = (70.0 * exp(-d / 14.0) + 34.0 * exp(-d / 70.0) + 10.0 * exp(-d / 260.0)) * u_u;
  vec3 c;
  c.r = texture(u_blur, (v_px + n * k * 1.10) / u_eng).r;
  c.g = texture(u_blur, (v_px + n * k) / u_eng).g;
  c.b = texture(u_blur, (v_px + n * k * 0.90) / u_eng).b;
  c = c * (1.0 - u_dark * 0.3) * 0.9 + u_tint + 0.05 * (1.0 - 0.30 * (xy.y / u_qsize.y)) - 0.04;
  float spec = exp(-d / 5.0) * clamp(0.55 - 0.45 * (n.x * 0.6 + n.y * 0.8), 0.0, 1.0);
  c = clamp(c + spec * 0.85 + exp(-d / 30.0) * 0.10, 0.0, 1.0);
  float a = clamp(0.5 - sdf, 0.0, 1.0) * u_alpha;
  o = vec4(c * a, a);
}`;

/** fx.glass(c, w, h, r, cx, cy, amt, tint, blur, alpha, dark) drawn straight into cur, times `fade` (behind: hidden where the person is) */
export function liquidGlass(C: Frame, w: number, h: number, r: number, cx: number, cy: number, o: { amt?: number; tint?: readonly number[]; blur?: number; alpha?: number; dark?: number; fade?: number; behind?: boolean } = {}) {
  w = Math.trunc(w);
  h = Math.trunc(h);
  const fade = o.fade ?? 1;
  if (fade <= 0 || w < 2 || h < 2) return;
  const blur = o.blur || Math.max(8, Math.trunc(C.W / 40));
  const amt = o.amt ?? 0.22;
  const tint = o.tint ?? [255, 255, 255];
  const x0 = Math.trunc(cx - w / 2);
  const y0 = Math.trunc(cy - h / 2);
  // the clip's layer transform: the panel moves (and refracts the frame where it lands, like fx.glass with c.xf)
  const xf = C.xf;
  let M: Mat3 = [w, 0, x0, 0, h, y0];
  let k = 1;
  if (xf) {
    k = Math.hypot(xf[0], xf[3]);
    M = mul(xf, M);
  }
  if (C.rec) C.record(M);
  // the glass only reads the blur under itself, out to its furthest refraction (k at the rim, x1.1 for red)
  const xs = [M[2], M[0] + M[2], M[1] + M[2], M[0] + M[1] + M[2]];
  const ys = [M[5], M[3] + M[5], M[4] + M[5], M[3] + M[4] + M[5]];
  const reach = 114 * (C.W / 2160) * k * 1.1 + 4;
  const box: [number, number, number, number] = [Math.min(...xs) - reach, Math.min(...ys) - reach, Math.max(...xs) + reach, Math.max(...ys) + reach];
  const bl = C.blurred(Math.max(3, blur * 0.3), 2, undefined, box);
  const gl = C.gl;
  const cur = C.materialize();
  const tmp = o.behind ? gl.target(C.rw, C.rh) : null;
  gl.bindTarget(tmp ?? cur);
  if (tmp) gl.clear();
  gl.draw(
    gl.fx('liquid', LIQUID),
    {
      u_blur: bl.tex,
      u_qsize: [w * k, h * k],
      u_r: Math.max(2, r) * k,
      u_u: (C.W / 2160) * k,
      u_dark: o.dark ?? 0,
      u_tint: [(tint[0] / 255) * amt * 0.25, (tint[1] / 255) * amt * 0.25, (tint[2] / 255) * amt * 0.25],
      u_alpha: ((o.alpha ?? 240) / 255) * fade,
      u_mGain: 0,
    },
    M,
    undefined,
    'over',
  );
  C.release(bl);
  if (tmp) {
    // the panel is already where the transform puts it: lay it down as is
    const rec = C.rec;
    C.xf = null;
    C.rec = null;
    const x0 = Math.max(0, Math.floor(Math.min(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const x1 = Math.min(C.W, Math.ceil(Math.max(...xs)));
    const y1 = Math.min(C.H, Math.ceil(Math.max(...ys)));
    if (x1 > x0 && y1 > y0) C.quad(tmp, [x1 - x0, 0, x0, 0, y1 - y0, y0], { mode: 1, UV: [(x1 - x0) / C.W, 0, x0 / C.W, 0, (y1 - y0) / C.H, y0 / C.H] });
    C.xf = xf;
    C.rec = rec;
    C.release(tmp);
  }
}

/** fx.tick */
function tick(g: OffscreenCanvasRenderingContext2D, x: number, y: number, s: number, color: RGBA = [255, 255, 255, 255], w?: number) {
  line(g, [[x, y + s * 0.5], [x + s * 0.36, y + s * 0.85], [x + s, y + s * 0.1]], color, w || Math.max(3, Math.trunc(s / 5)), 'curve');
}

// ---------- checklist ----------
const ORANGE = [217, 119, 87] as const;

// the frame from before the glass (darkened by the panel's shadow) through the stroke mask
const HOLES = `uniform sampler2D u_before; uniform sampler2D u_hole; uniform sampler2D u_sh; uniform vec4 u_shw; uniform float u_a;
void main() {
  float m = texture(u_hole, v_uv).a;
  float s = texture(u_sh, u_shw.xy + v_q * u_shw.zw).a;
  float k = m * u_a;
  o = vec4(texture(u_before, v_px / u_eng).rgb * (1.0 - s * u_a) * k, k);
}`;

register({
  name: 'checklist',
  // ImageDraw writes the faint strokes straight into the glass: where they are, the glass is replaced by the stroke's
  // own alpha, so the frame (and the panel's shadow) shows through them. Drawn the same way: the frame from before
  // the glass is put back through a mask of those strokes, then the strokes go on top.
  draw(C, e, st) {
    const { W, H } = C;
    const u = W / 1080;
    const lt = C.lt;
    const al = clamp((e.d - lt) / 0.2);
    const rows = txt(e, 'text', 'Found your face::every frame|Cut you out of the room::matte|Put the text behind you::depth|Graded the colour::warm|Rendered in 4K::2160p')
      .split('|')
      .map((x) => {
        const p = x.split('::');
        return [p[0], p[1] ?? ''] as [string, string];
      });
    const n = rows.length;
    const cw = W * 0.9;
    const rh = 104 * u;
    const hh = 120 * u;
    const chh = hh + rh * n + 26 * u;
    const y0 = Math.min(Math.max(C.fy + C.fw * 1.35, H * 0.42), H * 0.93 - chh);
    const cy = y0 + chh / 2 + (1 - easeOut(lt / 0.35)) * H * 0.12;
    const span = Math.max(0.4, e.d - 0.55);
    const doneAt = rows.map((_, i) => 0.3 + (span * (i + 1)) / n);
    const nd = doneAt.filter((t) => lt >= t).length;
    // per row: 'p' pending, 's' spinning, else the tick pop (quantized)
    const states = rows.map((_, i) => {
      const start = i ? doneAt[i - 1] : 0.3;
      if (lt >= doneAt[i]) return (Math.round(easeBack((lt - doneAt[i]) / 0.25) * 200) / 200).toFixed(3);
      return lt >= start ? 's' : 'p';
    });
    const title = txt(e, 'title', 'Editing your clip');
    const gw = Math.trunc(cw);
    const gh = Math.trunc(chh);
    const fade = al * clamp(lt / 0.12);
    const R = Math.trunc(40 * u);
    // the shadow of the panel silhouette (fx.shadowed of the glass, alpha 240), hollow so the glass shows through
    const sh = cacheGet(st, 'sh', `${gw}|${gh}`, () => {
      const s = shadowed(rrect(gw, gh, R, [0, 0, 0, 240]), 24, 12, 120);
      s.g.save();
      s.g.globalCompositeOperation = 'destination-out';
      roundedRect(s.g, [60, 60, 60 + gw - 1, 60 + gh - 1], R, [0, 0, 0, 255]);
      s.g.restore();
      return s;
    });
    const X = Math.round(W / 2 - (gw + 120) / 2) + 60;
    const Y = Math.round(cy - (gh + 120) / 2) + 60;
    C.comp(sh, X - 60, Y - 60, fade, false, true);
    const before = C.snapshot();
    liquidGlass(C, gw, gh, 40 * u, X + gw / 2, Y + gh / 2, { amt: 0.78, tint: [14, 13, 16], blur: Math.trunc(30 * u), fade });
    const sig = `${gw}|${gh}|${title}|${nd}|${states.join(',')}|${rows.flat().join('|')}`;
    // the faint strokes at full alpha: where the glass is replaced
    const hole = cacheGet(st, 'hole', sig, () => {
      const g = new RImg(gw, gh);
      const d = g.g;
      const k: RGBA = [0, 0, 0, 255];
      line(d, [[30 * u, hh], [cw - 30 * u, hh]], k, Math.max(1, Math.trunc(2 * u)), null);
      rows.forEach(([t, meta], i) => {
        const s = states[i];
        if (s !== 'p' && s !== 's') return;
        const y = hh + 13 * u + rh * i + rh / 2;
        const x = 56 * u;
        const r0 = 24 * u;
        ellipse(d, [x - r0, y - r0, x + r0, y + r0], null, k, Math.trunc((s === 's' ? 5 : 4) * u));
        F('mono', 28 * u).draw(d, cw - 36 * u, y, meta, css(k), 'rm');
        if (s === 'p') F('uib', 40 * u).draw(d, x + 48 * u, y, t, css(k), 'lm');
      });
      return g;
    });
    const shFull = cacheGet(st, 'shf', `${gw}|${gh}`, () => shadowOf(rrect(gw, gh, R, [0, 0, 0, 240]), 24, 12, 120));
    {
      const gl = C.gl;
      const cur = C.materialize();
      gl.bindTarget(cur);
      let M: Mat3 = [gw, 0, X, 0, gh, Y];
      if (C.xf) M = mul(C.xf, M);
      gl.draw(
        gl.fx('glass-holes', HOLES),
        { u_before: before.tex, u_hole: C.S.texOf(hole).tex, u_sh: C.S.texOf(shFull).tex, u_shw: [60 / shFull.w, 60 / shFull.h, gw / shFull.w, gh / shFull.h], u_a: fade, u_mGain: 0 },
        M,
        undefined,
        'over',
      );
    }
    C.release(before);
    const lay = cacheGet(st, 'lay', sig, () => {
      const g = new RImg(gw, gh);
      const d = g.g;
      const sx = 44 * u;
      const sy = hh / 2;
      for (let a = 0; a < 4; a++) {
        const ang = (a * Math.PI) / 2 + Math.PI / 4;
        line(d, [[sx, sy], [sx + 18 * u * Math.cos(ang), sy + 18 * u * Math.sin(ang)]], [...ORANGE, 255], Math.trunc(7 * u), null);
        line(d, [[sx, sy], [sx + 18 * u * Math.cos(ang + Math.PI / 4), sy + 18 * u * Math.sin(ang + Math.PI / 4)]], [...ORANGE, 255], Math.trunc(5 * u), null);
      }
      F('uib', 42 * u).draw(d, 80 * u, hh / 2, title, 'rgba(255,255,255,1)', 'lm');
      F('uim', 28 * u).draw(d, cw - 36 * u, hh / 2, `${nd} of ${n}`, 'rgba(170,170,176,1)', 'rm');
      line(d, [[30 * u, hh], [cw - 30 * u, hh]], [255, 255, 255, 30], Math.max(1, Math.trunc(2 * u)), null);
      rows.forEach(([t, meta], i) => {
        const y = hh + 13 * u + rh * i + rh / 2;
        const x = 56 * u;
        const r0 = 24 * u;
        let fc: RGBA;
        let mc: RGBA;
        const s = states[i];
        if (s !== 'p' && s !== 's') {
          const rr = r0 * (0.6 + 0.4 * parseFloat(s));
          ellipse(d, [x - rr, y - rr, x + rr, y + rr], [52, 199, 89, 255]);
          tick(d, x - rr * 0.5, y - rr * 0.45, rr, [255, 255, 255, 255], Math.trunc(5 * u));
          fc = [255, 255, 255, 255];
          mc = [52, 199, 89, 255];
        } else if (s === 's') {
          ellipse(d, [x - r0, y - r0, x + r0, y + r0], null, [255, 255, 255, 50], Math.trunc(5 * u));
          fc = [255, 255, 255, 255];
          mc = [170, 170, 176, 255];
        } else {
          ellipse(d, [x - r0, y - r0, x + r0, y + r0], null, [255, 255, 255, 60], Math.trunc(4 * u));
          fc = [255, 255, 255, 110];
          mc = [170, 170, 176, 90];
        }
        F('uib', 40 * u).draw(d, x + 48 * u, y, t, css(fc), 'lm');
        F('mono', 28 * u).draw(d, cw - 36 * u, y, meta, css(mc), 'rm');
      });
      return g;
    });
    C.comp(lay, X, Y, fade, false, true);
    // spinners: one small arc raster per 6 degrees, shared by the spinning rows
    const r0 = 24 * u;
    const aw = Math.trunc(5 * u);
    states.forEach((s, i) => {
      if (s !== 's') return;
      const a0 = Math.round(((lt * 540) % 360) / 6) * 6;
      const sp = cacheGet(st, `arc${a0}`, `${r0}`, () => {
        const S = Math.ceil(2 * r0 + 4);
        const im = new RImg(S, S);
        const c0 = S / 2;
        im.g.beginPath();
        im.g.arc(c0, c0, r0 - aw / 2 + 0.5, (a0 * Math.PI) / 180, ((a0 + 100) * Math.PI) / 180);
        im.g.strokeStyle = css([...ORANGE, 255]);
        im.g.lineWidth = aw;
        im.g.stroke();
        return im;
      });
      const y = hh + 13 * u + rh * i + rh / 2;
      C.comp(sp, X + 56 * u - sp.w / 2, Y + y - sp.h / 2, fade, false, true);
    });
  },
});

// ---------- liquid-glass-graph ----------
/** fx.num_parts: '197K' -> [197, 'K', 0]; '4.8' -> [4.8, '', 1] */
export function numParts(v: unknown): [number, string, number] {
  const s = String(v ?? '').trim();
  let i = s.length;
  while (i && !/[0-9]/.test(s[i - 1])) i--;
  const n = s.slice(0, i).replace(/,/g, '') || '0';
  return [parseFloat(n) || 0, s.slice(i), n.includes('.') ? n.split('.')[1].length : 0];
}

/** Python f'{v:.{dp}f}' (round half to even is not worth it here) */
const fixed = (v: number, dp: number) => v.toFixed(dp);

register({
  name: 'liquid-glass-graph',
  draw(C, e, st) {
    const lt = C.lt;
    const q = easeOut(lt / 0.4);
    const al = clamp((e.d - lt) / 0.2) * clamp(lt / 0.12);
    if (al <= 0) return;
    const W = C.W;
    const cw = Math.trunc(W * 0.74);
    const ch = Math.trunc(W * 0.46);
    const sc = 0.88 + 0.12 * q;
    const cx = W / 2;
    const cy = Math.min(C.H - ch * 0.62, C.fy + C.fw * 2.7) + (1 - q) * W * 0.08;
    const gw = Math.trunc(cw * sc);
    const gh = Math.trunc(ch * sc);
    const R = Math.trunc(gh * 0.12);
    // fx.shadowed(im, max(10, W // 70), W // 90, 90): the glass silhouette's shadow, hollow under the glass
    const sb = Math.max(10, Math.trunc(W / 70));
    const sdy = Math.trunc(W / 90);
    const spad = Math.trunc(sb * 2 + sdy);
    const sh = cacheGet(st, 'sh', `${gw}|${gh}`, () => {
      const s = shadowed(rrect(gw, gh, R, [0, 0, 0, 240]), sb, sdy, 90);
      s.g.save();
      s.g.globalCompositeOperation = 'destination-out';
      roundedRect(s.g, [spad, spad, spad + gw - 1, spad + gh - 1], R, [0, 0, 0, 255]);
      s.g.restore();
      return s;
    });
    const X = Math.round(cx - (gw + 2 * spad) / 2) + spad;
    const Y = Math.round(cy - (gh + 2 * spad) / 2) + spad;
    C.comp(sh, X - spad, Y - spad, al, false, true);
    liquidGlass(C, gw, gh, gh * 0.12, X + gw / 2, Y + gh / 2, { amt: 0.16, blur: Math.max(10, Math.trunc(W / 30)), dark: 0.12, fade: al });
    // the top highlight (white, alpha fading out by 45% down), clipped to the card
    const hi = cacheGet(st, 'hi', `${gw}|${gh}`, () => {
      const im = new RImg(gw, gh);
      const gr = im.g.createLinearGradient(0, 0, 0, gh);
      gr.addColorStop(0, 'rgba(255,255,255,0.1804)');
      gr.addColorStop(1 / 2.2, 'rgba(255,255,255,0)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      im.g.fillStyle = gr;
      im.g.beginPath();
      im.g.roundRect(0, 0, gw, gh, R);
      im.g.fill();
      return im;
    });
    C.comp(hi, X, Y, al, false, true);
    const pad = gw * 0.07;
    const g = easeInout((lt - 0.25) / Math.max(0.3, e.d * 0.72));
    const green = rgb(e.o.color, [52, 211, 110]) as number[];
    const ga = green[3] ?? 255;
    const ink = (a = 255): RGBA => [green[0], green[1], green[2], ga >= 255 ? a : Math.trunc((ga * a + 127) / 255)];
    const n = 60;
    const npts = Math.trunc(n * g) + 1;
    const lab = txt(e, 'text', 'RETENTION').toUpperCase();
    // curve, grid lines and label: they change only when the curve gains a point
    const lay = cacheGet(st, 'lay', `${gw}|${gh}|${npts}|${green.join(',')}|${lab}`, () => {
      const im = new RImg(gw, gh);
      const d = im.g;
      F('mono', gw * 0.04).draw(d, pad, pad * 0.9, lab, 'rgba(255,255,255,0.7451)');
      const x0 = pad;
      const x1 = gw - pad;
      const y0 = gh - pad * 0.9;
      const y1 = gh * 0.36;
      const yc = (u: number) => y0 - (y0 - y1) * u ** 1.5 + Math.sin(u * 13) * gh * 0.018 * (1 - u);
      const pts: [number, number][] = [];
      for (let j = 0; j < npts; j++) pts.push([x0 + ((x1 - x0) * j) / n, yc(j / n)]);
      if (pts.length > 1) {
        polygon(d, [...pts, [pts[pts.length - 1][0], y0], [x0, y0]], ink(55));
        const lw = Math.max(4, Math.trunc(gw * 0.011));
        const glow = new RImg(gw, gh);
        line(glow.g, pts, ink(), lw * 3, 'curve');
        d.drawImage(blurImg(glow, lw * 2, false).c, 0, 0);
        line(d, pts, ink(), lw, 'curve');
        const [hx, hy] = pts[pts.length - 1];
        const r = lw * 1.9;
        ellipse(d, [hx - r, hy - r, hx + r, hy + r], [255, 255, 255, 255], ink(), Math.max(2, Math.trunc(lw / 2)));
      }
      for (let j = 1; j < 4; j++) {
        const yy = y0 - ((y0 - y1) * j) / 3.4;
        line(d, [[x0, yy], [x1, yy]], [255, 255, 255, 40], Math.max(1, Math.trunc(gw * 0.002)), null);
      }
      return im;
    });
    C.comp(lay, X, Y, al, false, true);
    // the counting number
    const [a] = numParts(e.o.from ?? '0');
    const [b, suf, dp] = numParts(e.o.to ?? '59%');
    const s = `${fixed(a + (b - a) * g, dp)}${suf}`;
    const f = F('uib', gw * 0.12);
    const numIm = cacheGet(st, 'num', `${gw}|${s}`, () => {
      const im = new RImg(Math.ceil(f.getlength(s) + gw * 0.05), Math.ceil(gw * 0.2));
      f.draw(im.g, 0, 0, s, 'rgba(255,255,255,1)');
      return im;
    });
    C.comp(numIm, X + gw - pad - f.getlength(s), Y + pad * 0.55, al, false, true);
  },
});
