// group F of the live ports: place-in-grid (you shrink into the centre tile of a 3x3 reel grid on frosted glass),
// liquid-glass-graph look=bento (a glass dashboard).
import type { Fx } from '../anim';
import { clamp, easeBack, easeInout, easeOut, num, rgb, txt } from '../anim';
import { F } from '../fonts';
import type { Frame, State } from '../frame';
import { EFFECTS, register } from '../frame';
import type { Img, RGBA } from '../raster';
import { Img as RImg, blurImg, ellipse, line, polygon, roundedRect, rrect, shadowed } from '../raster';
import { KINDS, cardsDrawable, gradePixels, sources } from './port_d';
import { cacheGet, liquidGlass, numParts } from './port_e';
import { faceChip } from './social';

// ---------- fx.views_icon: the Instagram 'views' eye (an arc above a teardrop), white on transparent ----------
type Seg = [number, number, number, number, number, number];
const EYE: [[number, number], Seg[]][] = [
  [[325, 490], [[-43, -9, -73, -30, -97, -68], [-28, -46, -14, -53, 22, -10], [37, 45, 79, 62, 133, 55], [33, -4, 50, -14, 80, -48], [40, -44, 60, -46, 37, -3], [-29, 52, -112, 87, -175, 74]]],
  [[315, 405], [[-51, -50, -21, -115, 52, -115], [51, 0, 88, 65, 41, 72], [-14, 2, -29, 15, -38, 35], [-8, 18, -19, 33, -23, 33], [-4, 0, -19, -11, -32, -25]]],
];

export function viewsIcon(px: number): Img {
  const k = px / 24;
  const im = new RImg(Math.trunc((34 * px) / 24), px);
  const g = im.g;
  const tx = (x: number, y: number): [number, number] => [(0.1 * x - 19) * k, (80 - 0.1 * y - 29) * k];
  g.fillStyle = '#fff';
  for (const [[sx, sy], segs] of EYE) {
    g.beginPath();
    g.moveTo(...tx(sx, sy));
    let cx = sx;
    let cy = sy;
    for (const s of segs) {
      g.bezierCurveTo(...tx(cx + s[0], cy + s[1]), ...tx(cx + s[2], cy + s[3]), ...tx(cx + s[4], cy + s[5]));
      cx += s[4];
      cy += s[5];
    }
    g.closePath();
    g.fill();
  }
  return im;
}

/** grid_tile's view-count overlay: bottom fade, eye, count (no picture, no mask) */
function viewsOverlay(g: OffscreenCanvasRenderingContext2D, w: number, h: number, views: string) {
  const u = w / 660;
  const fh = Math.trunc(h * 0.28);
  const gr = g.createLinearGradient(0, h - fh, 0, h);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(0,0,0,0.75)');
  g.fillStyle = gr;
  g.fillRect(0, h - fh, w, fh);
  const ic = viewsIcon(Math.trunc(56 * u));
  const x = Math.trunc(34 * u);
  const y = Math.trunc(h - 92 * u);
  g.drawImage(ic.c, x, y + Math.trunc(2 * u));
  F('uib', 58 * u).draw(g, x + ic.w + 14 * u, y - 6 * u, views, '#fff', 'la');
}

/** fx.grid_tile: cover-cropped rounded tile with the views overlay and a thin white rim; look = fx.vary's grade */
function gridTile(src: ImageBitmap, w: number, h: number, views: string, r: number, look: number | null): Img {
  const im = new RImg(w, h);
  const g = im.g;
  const s = Math.max(w / src.width, h / src.height);
  const rw = Math.trunc(src.width * s) + 1;
  const rh = Math.trunc(src.height * s) + 1;
  const l = Math.trunc((rw - w) / 2);
  const t = Math.trunc((rh - h) / 2);
  g.drawImage(src, (l * src.width) / rw, (t * src.height) / rh, (w * src.width) / rw, (h * src.height) / rh, 0, 0, w, h);
  if (look !== null) {
    const d = g.getImageData(0, 0, w, h);
    gradePixels(d.data, KINDS[look % 5]);
    g.putImageData(d, 0, 0);
  }
  if (views) viewsOverlay(g, w, h, views);
  // the rounded mask in an opaque fill (the views overlay left its gradient as the fill style)
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = '#000';
  g.beginPath();
  g.roundRect(0, 0, w, h, r);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  const lw = Math.max(1, Math.trunc((4 * w) / 660));
  g.strokeStyle = 'rgba(255,255,255,0.5882)';
  g.lineWidth = lw;
  g.beginPath();
  g.roundRect(1 + lw / 2, 1 + lw / 2, w - 3 - lw, h - 3 - lw, Math.max(0, r - lw / 2));
  g.stroke();
  return im;
}

// frosted backdrop: the frame blurred hard, saturation x1.25, 37% cream
const FROST = `
uniform sampler2D u_blur;
void main() {
  vec3 b = texture(u_blur, v_px / u_eng).rgb;
  float l = dot(b, vec3(0.299, 0.587, 0.114));
  b = clamp(l + (b - l) * 1.25, 0.0, 1.0);
  o = vec4(b * 0.63 + vec3(1.0, 248.0 / 255.0, 238.0 / 255.0) * 0.37, 1.0);
}`;

// a rounded-rect outline of width u_w inside the quad (premultiplied colour)
const RING = `
uniform vec2 u_qsize;
uniform float u_r;
uniform float u_w;
uniform vec4 u_col;
void main() {
  vec2 p = v_q * u_qsize - u_qsize * 0.5;
  float d = sdRR(p, u_qsize * 0.5, u_r);
  o = u_col * clamp(0.5 - d, 0.0, 1.0) * clamp(0.5 + d + u_w, 0.0, 1.0);
}`;

function ring(C: Frame, x: number, y: number, w: number, h: number, r: number, lw: number, col: readonly number[]) {
  const gl = C.gl;
  const cur = C.materialize();
  gl.bindTarget(cur);
  const a = col[3];
  gl.draw(gl.fx('pig-ring', RING), { u_qsize: [w, h], u_r: Math.max(0, r), u_w: lw, u_col: [col[0] * a, col[1] * a, col[2] * a, a], u_mGain: 0 }, [w, 0, x, 0, h, y], undefined, 'over');
}

const VIEWS = '2.4M|847K|1.2M|312K|3.4M|596K|268K|1.8M|3.1M';

register({
  name: 'place-in-grid',
  supports: cardsDrawable,
  draw(C: Frame, e, st: State) {
    const W = C.W;
    const H = C.H;
    const g = Math.trunc((33 * W) / 2160);
    const m = Math.trunc((68 * W) / 2160);
    const tw = Math.trunc((W - 2 * m - 2 * g) / 3);
    const th = Math.trunc((tw * 16) / 9);
    const top = Math.trunc((H - (3 * th + 2 * g)) / 2);
    const r = Math.trunc((28 * W) / 2160);
    const rect = (i: number): [number, number] => [m + (i % 3) * (tw + g), top + Math.trunc(i / 3) * (th + g)];
    const views = (txt(e, 'views', '') || VIEWS).split('|');
    const key = `tiles:${tw}:${views.join('|')}`;
    let tiles = st.get(key) as Img[] | undefined;
    if (!tiles) {
      const src = sources(C, e);
      if (src && src.length) {
        const look = e.o.images === undefined || e.o.images === null || String(e.o.images).trim() === '';
        tiles = Array.from({ length: 8 }, (_, i) => gridTile(src[i % src.length], tw, th, views[i % views.length], r, look ? i : null));
        st.set(key, tiles);
      }
    }
    const p = easeInout(clamp(C.lt / 0.45));
    // the shot itself, then the frosted room drawn from it
    const me = C.snapshot();
    const bl = C.blurred(112, 8);
    const gl = C.gl;
    const cur = C.materialize();
    gl.bindTarget(cur);
    gl.draw(gl.fx('pig-frost', FROST), { u_blur: bl.tex, u_mGain: 0 });
    C.release(bl);
    if (tiles) {
      [1, 5, 7, 3, 2, 8, 6, 0].forEach((slot, j) => {
        const a = clamp((C.lt - 0.47 - j / 30) / 0.1);
        if (a <= 0) return;
        const [x, y] = rect(slot);
        C.place(tiles![j], x + tw / 2, y + th / 2, 0.82 + 0.18 * easeBack(a), 0, clamp(a * 2));
      });
    }
    const [cx, cy] = rect(4);
    const w2 = Math.trunc(W + (tw - W) * p);
    const h2 = Math.trunc(H + (th - H) * p);
    const X = Math.round(cx * p);
    const Y = Math.round(cy * p);
    const rr = Math.trunc(r * p);
    C.quad(me, [w2, 0, X, 0, h2, Y], { rr: [w2, h2, rr, 1] });
    C.release(me);
    if (p > 0.9) {
      const ok = `ov:${tw}:${views[8 % views.length]}`;
      let ov = st.get(ok) as Img | undefined;
      if (!ov) {
        ov = new RImg(tw, th);
        viewsOverlay(ov.g, tw, th, views[8 % views.length]);
        ov.g.globalCompositeOperation = 'destination-in';
        ov.g.fillStyle = '#000';
        ov.g.beginPath();
        ov.g.roundRect(0, 0, tw, th, r);
        ov.g.fill();
        st.set(ok, ov);
      }
      C.quad(C.S.texOf(ov), [w2, 0, X, 0, h2, Y]);
    }
    const lw = Math.max(1, Math.trunc((4 * w2) / 660));
    ring(C, X + 1, Y + 1, w2 - 2, h2 - 2, rr, lw, [1, 1, 1, 150 / 255]);
    if (p > 0.95) ring(C, cx - 2, cy - 2, tw + 4, th + 4, r + 2, 8, [217 / 255, 119 / 255, 87 / 255, 1]);
  },
});

// ---------- liquid-glass-graph look=bento (fx.glass_bento): a smoked glass graph behind you, 3 glass tiles in front ----------
const PEACH = [255, 160, 122] as const;
const pop = (lt: number, t0: number, dur = 0.3) => (lt > t0 ? easeBack((lt - t0) / dur) : 0);
const rgbaCss = (c: readonly number[], a = 255) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${(a / 255).toFixed(4)})`;

/** fx.donut: a ring (track + coloured arc from 12 o'clock) with the value and a mono label in the middle */
function donut(size: number, pct: number, col: readonly number[], label: string, value: string): Img {
  const S = Math.trunc(size);
  const im = new RImg(S, S);
  const g = im.g;
  const w = S * 0.1;
  const rad = S / 2 - S * 0.08 - w / 2;
  g.lineWidth = w;
  g.strokeStyle = 'rgba(255,255,255,0.1804)';
  g.beginPath();
  g.arc(S / 2, S / 2, rad, 0, Math.PI * 2);
  g.stroke();
  if (pct > 0.002) {
    g.strokeStyle = rgbaCss(col);
    g.beginPath();
    g.arc(S / 2, S / 2, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
    g.stroke();
  }
  F('uib', S * 0.2).draw(g, S / 2, S / 2 - S * 0.02, value, '#fff', 'mm');
  F('mono', S * 0.065).draw(g, S / 2, S / 2 + S * 0.15, label.toUpperCase(), 'rgba(255,255,255,0.6667)', 'mm');
  return im;
}

/** shadowed()'s soft shadow of a rounded tile, hollow where the glass goes */
function tileShadow(tw: number, th: number, r: number, blur: number, dy: number): Img {
  const s = shadowed(rrect(tw, th, r, [0, 0, 0, 240]), blur, dy, 90);
  const pad = Math.trunc(blur * 2 + dy);
  s.g.save();
  s.g.globalCompositeOperation = 'destination-out';
  roundedRect(s.g, [pad, pad, pad + tw - 1, pad + th - 1], r, [0, 0, 0, 255]);
  s.g.restore();
  return s;
}

function bento(C: Frame, e: Fx, st: State) {
  const W = C.W;
  const H = C.H;
  const lt = C.lt;
  const al = clamp((e.d - lt) / 0.2) * clamp(lt / 0.12);
  if (al <= 0) return;
  const green = rgb(e.o.color, [52, 211, 110]) as number[];
  const ga = green[3] ?? 255;
  const ink = (a = 255): RGBA => [green[0], green[1], green[2], ga >= 255 ? a : Math.trunc((ga * a + 127) / 255)];
  // 1. the big graph on a smoked glass screen behind you
  const q = easeOut(lt / 0.4);
  const pw = Math.trunc(W * 0.9);
  const ph = Math.trunc(H * 0.3);
  const pcx = W / 2;
  const pcy = H * 0.08 + ph / 2 + (1 - q) * H * 0.02;
  liquidGlass(C, pw, ph, W * 0.04, pcx, pcy, { amt: 0.06, dark: 0.62, blur: Math.max(10, Math.trunc(W / 30)), fade: al * q, behind: true });
  const g = easeInout((lt - 0.2) / Math.max(0.3, e.d * 0.75));
  const [a] = numParts(e.o.from ?? '0');
  const [b, suf, dp] = numParts(e.o.to ?? '197K');
  const s = `${(a + (b - a) * g).toFixed(dp)}${suf}`;
  const n = 80;
  const npts = Math.trunc(n * g) + 1;
  const lab = txt(e, 'text', 'VIEWS').toUpperCase();
  const lay = cacheGet(st, 'bl', `${pw}|${npts}|${s}|${green.join(',')}|${lab}`, () => {
    const im = new RImg(pw, ph);
    const d = im.g;
    const pad = pw * 0.05;
    F('mono', pw * 0.026).draw(d, pad, pad * 0.8, lab, 'rgba(255,255,255,0.7059)');
    const f = F('uib', pw * 0.085);
    f.draw(d, pw - pad - f.getlength(s), pad * 0.45, s, '#fff');
    const x0 = pad;
    const x1 = pw - pad;
    const y0 = ph - pad * 0.8;
    const y1 = ph * 0.3;
    for (let j = 1; j < 4; j++) {
      const yy = y0 - ((y0 - y1) * j) / 3.3;
      line(d, [[x0, yy], [x1, yy]], [255, 255, 255, 34], Math.max(1, Math.trunc(W / 1000)), null);
    }
    const pts: [number, number][] = [];
    for (let j = 0; j < npts; j++) pts.push([x0 + ((x1 - x0) * j) / n, y0 - (y0 - y1) * (j / n) ** 1.7 + Math.sin((j / n) * 17) * ph * 0.02 * (1 - j / n)]);
    if (pts.length > 1) {
      polygon(d, [...pts, [pts[pts.length - 1][0], y0], [x0, y0]], ink(60));
      const lw = Math.max(4, Math.trunc(pw * 0.006));
      const glow = new RImg(pw, ph);
      line(glow.g, pts, ink(), lw * 3, 'curve');
      d.drawImage(blurImg(glow, lw * 2, false).c, 0, 0);
      line(d, pts, ink(), lw, 'curve');
      const [hx, hy] = pts[pts.length - 1];
      const r = lw * 2;
      ellipse(d, [hx - r, hy - r, hx + r, hy + r], [255, 255, 255, 255], ink(), Math.trunc(lw / 2));
    }
    return im;
  });
  C.place(lay, pcx, pcy, 1, 0, al * q, true);
  // 2. the bento tiles in front of you
  const tw = W * 0.25;
  const gap = W * 0.02;
  const ty = Math.max(H * 0.5, C.fy + C.fw * 1.1);
  const tr = W * 0.035;
  const sb = Math.max(8, Math.trunc(W / 80));
  const sdy = Math.trunc(W / 120);
  const tile = (i: number, cx: number, cy: number, w: number, h: number, sig: string, draw: (d: OffscreenCanvasRenderingContext2D, w: number, h: number) => void) => {
    const k = pop(lt, 0.15 + 0.12 * i, 0.4);
    if (k <= 0) return;
    const iw = Math.trunc(w);
    const ih = Math.trunc(h);
    const sc = 0.7 + 0.3 * k;
    const fa = al * clamp(k * 2);
    const sh = cacheGet(st, `bs${i}`, `${iw}|${ih}`, () => tileShadow(iw, ih, Math.trunc(tr), sb, sdy));
    C.place(sh, cx, cy + (sdy / 2) * sc, sc, 0, fa);
    liquidGlass(C, iw * sc, ih * sc, tr * sc, cx, cy, { amt: 0.08, dark: 0.5, blur: Math.max(10, Math.trunc(W / 34)), fade: fa });
    const im = cacheGet(st, `bt${i}`, `${iw}|${ih}|${sig}`, () => {
      const t = new RImg(iw, ih);
      draw(t.g, iw, ih);
      return t;
    });
    C.place(im, cx, cy, sc, 0, fa);
  };
  const [dv, dl] = [...txt(e, 'donut', '29%::hook rate').split('::'), ''];
  const pct = numParts(dv)[0] / 100;
  const dq = Math.round(easeOut((lt - 0.35) / 0.8) * pct * 400) / 400;
  tile(0, W * 0.15, ty + tw * 0.5, tw, tw, `${dq}|${dl}`, (d, w, h) => {
    const dn = donut(w * 0.86, dq, PEACH, dl, `${Math.round(dq * 100)}%`);
    d.drawImage(dn.c, Math.trunc((w - dn.w) / 2), Math.trunc((h - dn.h) / 2));
  });
  const [kv, kl] = [...txt(e, 'kpi', '672K::views · top 7 reels').split('::'), ''];
  const [kb, ksuf, kdp] = numParts(kv);
  const kval = `${(kb * easeOut((lt - 0.45) / 0.8)).toFixed(kdp)}${ksuf}`;
  tile(1, W * 0.15, ty + tw + gap + tw * 0.28, tw, tw * 0.56, `${kval}|${kl}`, (d, w, h) => {
    F('uib', h * 0.36).draw(d, w * 0.1, h * 0.18, kval, '#fff');
    F('mono', h * 0.1).draw(d, w * 0.1, h * 0.7, kl.toUpperCase(), 'rgba(255,255,255,0.6667)');
  });
  const [bv, bl] = [...txt(e, 'bars', '197|140|124|83|50::top reels · K views').split('::'), ''];
  const vals = bv.split('|').map((v) => numParts(v)[0]);
  const kks = vals.map((_, j) => easeOut((lt - 0.4 - 0.08 * j) / 0.5));
  tile(2, W * 0.85, ty + tw * 0.65, tw, tw * 1.3, `${kks.map((x) => x.toFixed(3)).join(',')}|${bl}|${bv}|${green.join(',')}`, (d, w, h) => {
    F('mono', w * 0.055).draw(d, w * 0.1, h * 0.06, bl.toUpperCase(), 'rgba(255,255,255,0.6667)');
    const bw = (w * 0.8) / Math.max(1, vals.length);
    const top = h * 0.2;
    const base = h * 0.88;
    const mx = Math.max(...vals, 1e-6);
    vals.forEach((v, j) => {
      const kk = kks[j];
      const hgt = (((base - top) * v) / mx) * kk;
      const x = w * 0.1 + j * bw;
      roundedRect(d, [x + bw * 0.14, base - hgt, x + bw * 0.86, base], Math.trunc(bw * 0.18), j === 0 ? ink() : [255, 255, 255, 150]);
      if (kk > 0.6) F('uib', w * 0.06).draw(d, x + bw / 2, base - hgt - w * 0.02, String(v), 'rgba(255,255,255,0.902)', 'md');
    });
  });
}

// the flat look stays in port_e; bento is dispatched here (port_e is imported first)
const lgg = EFFECTS.get('liquid-glass-graph');
if (lgg) {
  const base = lgg.draw.bind(lgg);
  register({ ...lgg, draw: (C, e, st) => (e.o.look === 'bento' ? bento(C, e, st) : base(C, e, st)) });
}

// ---------- glass-widgets (fx.glass_widgets_v2): liquid glass widgets float around your head, an Edited-by pill ----------
const GRADE_KIND: Record<string, number> = { moody: 0, bw: 1, warm: 2, cool: 3, pop: 4 };
const GRADE = `
uniform sampler2D u_src;
uniform float u_k;
uniform int i_kind;
vec3 grade(vec3 c) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  if (i_kind == 1) return vec3(clamp((l - 0.5) * 1.25 + 0.5, 0.0, 1.0));
  if (i_kind == 2) return clamp(c * vec3(1.08, 1.0, 0.86) + 0.02, 0.0, 1.0);
  if (i_kind == 3) return clamp(c * vec3(0.9, 1.0, 1.1), 0.0, 1.0);
  if (i_kind == 4) { vec3 p = l + (c - l) * 1.35; return clamp((p - 0.5) * 1.12 + 0.5, 0.0, 1.0); }
  vec3 m = l + (c - l) * 0.6;
  m = pow(clamp(m, 0.0, 1.0), vec3(1.3)) * 0.88;
  m = m + (1.0 - l) * vec3(-0.03, 0.035, 0.065) + l * vec3(0.05, 0.015, -0.04);
  return clamp((m - 0.42) * 1.12 + 0.42, 0.0, 1.0);
}
void main() {
  vec4 s = texture(u_src, v_uv);
  o = vec4(s.rgb * (1.0 - u_k) + grade(s.rgb) * u_k, s.a);
}`;

/** c.img = c.img * (1 - k) + grade(c.img, kind) * k */
function gradeMix(C: Frame, kind: string, k: number) {
  if (kind === 'none' || k <= 0.002) return;
  C.filter(C.gl.fx('pf-grade', GRADE), { u_k: k, i_kind: GRADE_KIND[kind] ?? 2 });
}

const W255 = (a: number) => `rgba(255,255,255,${(a / 255).toFixed(4)})`;
type Draw = (d: OffscreenCanvasRenderingContext2D, w: number, h: number) => void;

function widgetsV2(C: Frame, e: Fx, st: State) {
  const W = C.W;
  const H = C.H;
  const u = W / 1080;
  const lt = C.lt;
  gradeMix(C, txt(e, 'grade', 'warm'), 0.6 * clamp(lt / 0.3));
  const al = clamp((e.d - lt) / 0.2);
  const gd = num(e, 'dark', 0.22);
  const bob = (i: number) => 6 * u * Math.sin(2 * Math.PI * (lt * 0.55 + i * 0.17));
  // glass panel + its contents (cached per sig), popped in at 0.07 i, behind you unless front
  const show = (i: number, w: number, h: number, x: number, y: number, r: number, sig: string, draw: Draw, o: { front?: boolean; amt?: number; tint?: readonly number[]; dark?: number } = {}) => {
    const t0 = 0.07 * i;
    if (lt < t0) return;
    const sc = 0.6 + 0.4 * pop(lt, t0, 0.32);
    const fa = al * clamp((lt - t0) / 0.08);
    if (fa <= 0) return;
    const iw = Math.trunc(w);
    const ih = Math.trunc(h);
    const yy = y + bob(i);
    if (o.front) {
      const sh = cacheGet(st, `ws${i}`, `${iw}|${ih}`, () => tileShadow(iw, ih, Math.trunc(r), 14, 6));
      C.place(sh, x, yy + 3 * sc, sc, 0, fa, false, true);
    }
    liquidGlass(C, iw * sc, ih * sc, r * sc, x, yy, { amt: o.amt ?? 0.14, dark: o.dark ?? gd, tint: o.tint, fade: fa, behind: !o.front });
    const im = cacheGet(st, `wt${i}`, `${iw}|${ih}|${sig}`, () => {
      const t = new RImg(iw, ih);
      draw(t.g, iw, ih);
      return t;
    });
    C.place(im, x, yy, sc, 0, fa, !o.front, !!o.front);
  };
  // 1 - stat tile
  const S = 300 * u;
  const ax = 50 * u + S / 2;
  const ay = 118 * u + S / 2;
  const title = txt(e, 'title', 'Studio');
  const big = txt(e, 'text', '38');
  const sub = txt(e, 'sub', 'effects|one clip');
  show(0, S, S, ax, ay, S * 0.2, `${title}|${big}|${sub}`, (d) => {
    ellipse(d, [S * 0.1, S * 0.115, S * 0.16, S * 0.175], [217, 119, 87, 255]);
    F('uim', S * 0.085).draw(d, S * 0.2, S * 0.145, title, W255(235), 'lm');
    F('uib', S * 0.44).draw(d, S * 0.08, S * 0.2, big, '#fff');
    sub.split('|').forEach((ln, j) => F('uim', S * 0.085).draw(d, S * 0.1, S * (0.7 + 0.11 * j), ln, W255(235)));
  });
  // 2 - render bar
  const bw = 400 * u;
  const bh = 150 * u;
  const bx = W - 50 * u - bw / 2;
  const by = 118 * u + bh / 2;
  const p = Math.round(easeInout(lt / Math.max(0.3, e.d * 0.85)) * 200) / 200;
  show(1, bw, bh, bx, by, bh * 0.28, `${p}`, (d) => {
    ellipse(d, [bh * 0.17, bh * 0.2, bh * 0.28, bh * 0.31], [255, 69, 58, 255]);
    F('uim', bh * 0.19).draw(d, bh * 0.36, bh * 0.255, 'Rendering', W255(240), 'lm');
    roundedRect(d, [bh * 0.17, bh * 0.5, bw - bh * 0.17, bh * 0.6], bh * 0.05, [255, 255, 255, 70]);
    roundedRect(d, [bh * 0.17, bh * 0.5, bh * 0.17 + (bw - bh * 0.34) * Math.max(0.04, p), bh * 0.6], bh * 0.05, [255, 255, 255, 245]);
    F('uim', bh * 0.14).draw(d, bh * 0.17, bh * 0.78, `4K render  ·  ${Math.trunc(p * 100)}%`, W255(210), 'lm');
  });
  // 3 - profile
  const cy3 = by + bh / 2 + 22 * u + bh / 2;
  const av = faceChip(C, e, st, bh * 0.62);
  const name = txt(e, 'name', 'Your Name');
  const handle = txt(e, 'handle', '@yourhandle');
  show(2, bw, bh, bx, cy3, bh * 0.28, `${av ? av.id : 0}|${name}|${handle}`, (d) => {
    if (av) d.drawImage(av.c, Math.trunc(bw - bh * 0.19 - av.w), Math.trunc((bh - av.h) / 2));
    F('uib', bh * 0.22).draw(d, bh * 0.2, bh * 0.36, name, '#fff', 'lm');
    F('uim', bh * 0.14).draw(d, bh * 0.2, bh * 0.66, handle, W255(215), 'lm');
  });
  // 4 - views dashboard (a mini page inside the glass)
  const aw = 330 * u;
  const ah = 330 * u;
  const dx = 50 * u + aw / 2;
  const dy = ay + S / 2 + 26 * u + ah / 2;
  const vals = [197, 140, 124, 83, 50, 40, 38];
  const qs = vals.map((_, j) => easeOut((lt - 0.35 - 0.05 * j) / 0.4));
  show(3, aw, ah, dx, dy, 44 * u, qs.map((x) => x.toFixed(3)).join(','), (d) => {
    F('mono', 15 * u).draw(d, 24 * u, 30 * u, 'dashboard · this week', W255(220), 'lm');
    const inn = rrect(aw - 36 * u, ah - 74 * u, 20 * u, [250, 248, 244, 255]);
    const di = inn.g;
    const dots: RGBA[] = [[255, 95, 87, 255], [255, 189, 46, 255], [40, 200, 64, 255]];
    for (let j = 0; j < 3; j++) ellipse(di, [14 * u + j * 16 * u, 14 * u, 24 * u + j * 16 * u, 24 * u], dots[j]);
    F('uib', 26 * u).draw(di, 16 * u, 40 * u, 'Top reels', 'rgba(24,22,26,1)');
    F('anton', 44 * u).draw(di, 16 * u, 72 * u, '197K', 'rgba(200,85,61,1)');
    const gx0 = 16 * u;
    const gx1 = inn.w - 16 * u;
    const gy1 = inn.h - 18 * u;
    const bwid = ((gx1 - gx0) / 7) * 0.66;
    vals.forEach((v, j) => {
      const hh = ((inn.h * 0.42 * v) / 197) * qs[j];
      const x0 = gx0 + ((gx1 - gx0) * j) / 7;
      if (hh > 1) roundedRect(di, [x0, gy1 - hh, x0 + bwid, gy1], 5 * u, j === 0 ? [242, 196, 109, 255] : [200, 85, 61, 255]);
    });
    d.drawImage(inn.c, Math.trunc(18 * u), Math.trunc(56 * u));
  });
  // 5 - now playing
  const mw = 360 * u;
  const mh = 220 * u;
  const mx = W - 50 * u - mw / 2;
  const my = cy3 + bh / 2 + 22 * u + mh / 2;
  const song = txt(e, 'song', 'soft UI pops');
  const pp = Math.round(clamp(lt / Math.max(0.5, e.d)) * (mw - 44 * u)) / (mw - 44 * u);
  show(4, mw, mh, mx, my, 40 * u, `${pp}|${song}`, (d) => {
    const A = Math.trunc(96 * u);
    const art = new RImg(A, A);
    const ag = art.g;
    const gr = ag.createLinearGradient(0, 0, 0, A);
    gr.addColorStop(0, 'rgb(255,150,110)');
    gr.addColorStop(1, 'rgb(217,90,70)');
    ag.fillStyle = gr;
    ag.beginPath();
    ag.roundRect(0, 0, A, A, 16 * u);
    ag.fill();
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI) / 3;
      const [c0, s0] = [26 * u * Math.cos(ang), 26 * u * Math.sin(ang)];
      line(ag, [[A / 2 - c0, A / 2 - s0], [A / 2 + c0, A / 2 + s0]], [255, 255, 255, 255], Math.trunc(7 * u), null);
    }
    d.drawImage(art.c, Math.trunc(22 * u), Math.trunc(22 * u));
    F('mono', 15 * u).draw(d, 134 * u, 44 * u, 'NOW EDITING', W255(200), 'lm');
    F('uib', 28 * u).draw(d, 134 * u, 78 * u, song, '#fff', 'lm');
    F('uim', 20 * u).draw(d, 134 * u, 108 * u, 'sfx · 25.7s', W255(200), 'lm');
    roundedRect(d, [22 * u, 140 * u, mw - 22 * u, 146 * u], 3 * u, [255, 255, 255, 70]);
    roundedRect(d, [22 * u, 140 * u, 22 * u + (mw - 44 * u) * pp, 146 * u], 3 * u, [255, 255, 255, 240]);
    const cxm = mw / 2;
    const cym = 184 * u;
    polygon(d, [[cxm - 12 * u, cym - 16 * u], [cxm - 12 * u, cym + 16 * u], [cxm + 16 * u, cym]], [255, 255, 255, 255]);
    for (const sg of [-1, 1]) {
      const x = cxm + sg * 80 * u;
      polygon(d, [[x - sg * 10 * u, cym - 11 * u], [x - sg * 10 * u, cym + 11 * u], [x + sg * 6 * u, cym]], [255, 255, 255, 220]);
      polygon(d, [[x + sg * 4 * u, cym - 11 * u], [x + sg * 4 * u, cym + 11 * u], [x + sg * 20 * u, cym]], [255, 255, 255, 220]);
    }
  });
  // 6 - calendar
  const kw = 330 * u;
  const kh = 190 * u;
  const kx = 50 * u + kw / 2;
  const ky = dy + ah / 2 + 26 * u + kh / 2;
  const day = txt(e, 'day', 'WED');
  const date = txt(e, 'date', '21');
  const ev = txt(e, 'event', 'Post 2 reels · tonight');
  show(5, kw, kh, kx, ky, 40 * u, `${day}|${date}|${ev}`, (d) => {
    F('uib', 22 * u).draw(d, 26 * u, 36 * u, day, 'rgba(255,92,82,1)', 'lm');
    F('uib', 56 * u).draw(d, 26 * u, 82 * u, date, '#fff', 'lm');
    roundedRect(d, [22 * u, 120 * u, kw - 22 * u, 168 * u], 12 * u, [255, 92, 82, 210]);
    F('uib', 22 * u).draw(d, 36 * u, 144 * u, ev, '#fff', 'lm');
  });
  // 7 - 4K ring
  const R = 250 * u;
  const rx = W - 50 * u - R / 2;
  const ry = my + mh / 2 + 26 * u + R / 2;
  const rp = Math.round(easeInout((lt - 0.4) / 1.0) * 240) / 240;
  show(6, R, R, rx, ry, 56 * u, `${rp}`, (d) => {
    const rr = R * 0.34;
    const lw = Math.trunc(16 * u);
    d.lineWidth = lw;
    d.strokeStyle = W255(60);
    d.beginPath();
    d.arc(R / 2, R / 2 - 8 * u, rr - lw / 2, 0, Math.PI * 2);
    d.stroke();
    if (rp > 0) {
      d.strokeStyle = 'rgb(52,199,89)';
      d.beginPath();
      d.arc(R / 2, R / 2 - 8 * u, rr - lw / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rp);
      d.stroke();
    }
    F('uib', 52 * u).draw(d, R / 2, R / 2 - 8 * u, '4K', '#fff', 'mm');
    F('uim', 20 * u).draw(d, R / 2, R - 26 * u, 'render', W255(210), 'mm');
  });
  // 8 - Edited-by pill (in front)
  const f1 = F('uim', W * 0.045);
  const f2 = F('uib', W * 0.045);
  const pre = 'Edited with ';
  const hi = 'Studio';
  const tw = f1.getlength(pre) + f2.getlength(hi);
  const ph = W * 0.105;
  const pw = tw + ph * 0.9;
  show(7, pw, ph, W / 2, H * 0.875, ph / 2, '', (d, w, h) => {
    f1.draw(d, (w - tw) / 2, h / 2, pre, '#fff', 'lm');
    f2.draw(d, (w - tw) / 2 + f1.getlength(pre), h / 2, hi, 'rgba(255,176,146,1)', 'lm');
  }, { front: true, amt: 0.16, tint: [70, 70, 76], dark: 0 });
}

/** fx.glass_widgets_v1 (look=simple): stat tile, render bar, profile, the Edited-by pill */
function widgetsV1(C: Frame, e: Fx, st: State) {
  const W = C.W;
  const H = C.H;
  const lt = C.lt;
  gradeMix(C, txt(e, 'grade', 'warm'), 0.6 * clamp(lt / 0.3));
  const al = clamp((e.d - lt) / 0.2);
  const gd = num(e, 'dark', 0.2);
  const mg = W * 0.055;
  const show = (i: number, t0: number, s0: number, w: number, h: number, x: number, y: number, r: number, sig: string, draw: Draw, front = false) => {
    const sc = s0 + (1 - s0) * pop(lt, t0);
    const fa = al * clamp((lt - t0) / 0.1);
    if (fa <= 0 || sc <= 0.01) return;
    const iw = Math.trunc(w);
    const ih = Math.trunc(h);
    if (front) {
      const sh = cacheGet(st, `vs${i}`, `${iw}|${ih}`, () => tileShadow(iw, ih, Math.trunc(r), 14, 6));
      C.place(sh, x, y + 3 * sc, sc, 0, fa, false, true);
    }
    liquidGlass(C, iw * sc, ih * sc, r * sc, x, y, front ? { amt: 0.16, tint: [70, 70, 76], fade: fa } : { amt: 0.14, dark: gd, fade: fa, behind: true });
    const im = cacheGet(st, `vt${i}`, `${iw}|${ih}|${sig}`, () => {
      const t = new RImg(iw, ih);
      draw(t.g, iw, ih);
      return t;
    });
    C.place(im, x, y, sc, 0, fa, !front, front);
  };
  const S = W * 0.31;
  const yTop = H * 0.07;
  const title = txt(e, 'title', 'Studio');
  const big = txt(e, 'text', '22');
  const sub = txt(e, 'sub', 'effects|one clip');
  show(0, 0, 0.6, S, S, mg + S / 2, yTop + S / 2, S * 0.2, `${title}|${big}|${sub}`, (d) => {
    ellipse(d, [S * 0.1, S * 0.115, S * 0.16, S * 0.175], [217, 119, 87, 255]);
    F('uim', S * 0.085).draw(d, S * 0.2, S * 0.145, title, W255(235), 'lm');
    F('uib', S * 0.44).draw(d, S * 0.08, S * 0.2, big, '#fff');
    sub.split('|').forEach((ln, j) => F('uim', S * 0.085).draw(d, S * 0.1, S * (0.7 + 0.11 * j), ln, W255(235)));
  });
  const bw = W * 0.37;
  const bh = W * 0.15;
  const bx = W - mg - bw / 2;
  const p = Math.round(easeInout(lt / Math.max(0.3, e.d * 0.85)) * 200) / 200;
  const label = txt(e, 'label', 'glass UI');
  show(1, 0.12, 0.6, bw, bh, bx, yTop + bh / 2, bh * 0.28, `${p}|${label}`, (d) => {
    ellipse(d, [bh * 0.17, bh * 0.2, bh * 0.28, bh * 0.31], [255, 69, 58, 255]);
    F('uim', bh * 0.19).draw(d, bh * 0.36, bh * 0.255, 'Rendering', W255(240), 'lm');
    roundedRect(d, [bh * 0.17, bh * 0.5, bw - bh * 0.17, bh * 0.6], bh * 0.05, [255, 255, 255, 70]);
    roundedRect(d, [bh * 0.17, bh * 0.5, bh * 0.17 + (bw - bh * 0.34) * Math.max(0.04, p), bh * 0.6], bh * 0.05, [255, 255, 255, 245]);
    F('uim', bh * 0.14).draw(d, bh * 0.17, bh * 0.78, `${label}  ·  ${Math.trunc(p * 100)}%`, W255(210), 'lm');
  });
  const cy2 = yTop + bh + mg * 0.45 + bh / 2;
  const av = faceChip(C, e, st, bh * 0.62);
  const name = txt(e, 'name', 'Your Name');
  const handle = txt(e, 'handle', '@yourhandle');
  show(2, 0.24, 0.6, bw, bh, bx, cy2, bh * 0.28, `${av ? av.id : 0}|${name}|${handle}`, (d) => {
    if (av) d.drawImage(av.c, Math.trunc(bw - bh * 0.19 - av.w), Math.trunc((bh - av.h) / 2));
    F('uib', bh * 0.22).draw(d, bh * 0.2, bh * 0.36, name, '#fff', 'lm');
    F('uim', bh * 0.14).draw(d, bh * 0.2, bh * 0.66, handle, W255(215), 'lm');
  });
  const f1 = F('uim', W * 0.045);
  const f2 = F('uib', W * 0.045);
  const pill = txt(e, 'pill', 'Edited with |Studio');
  const [pre, hi] = pill.includes('|') ? pill.split('|') : [pill, ''];
  const tw = f1.getlength(pre) + f2.getlength(hi ?? '');
  const ph = W * 0.105;
  const pw = tw + ph * 0.9;
  show(3, 0.4, 0.7, pw, ph, W / 2, H * 0.865, ph / 2, pill, (d, w, h) => {
    f1.draw(d, (w - tw) / 2, h / 2, pre, '#fff', 'lm');
    if (hi) f2.draw(d, (w - tw) / 2 + f1.getlength(pre), h / 2, hi, 'rgba(255,176,146,1)', 'lm');
  }, true);
}

register({
  name: 'glass-widgets',
  approx: true,
  draw(C, e, st) {
    (e.o.look === 'simple' ? widgetsV1 : widgetsV2)(C, e, st);
  },
});
