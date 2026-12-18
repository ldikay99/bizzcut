// Cards: refs (effects_pro.fx_refs: picture cards in the empty space, or the shot slides down under a panel;
// live=1 cards play their clips), split-screen (motion.fx_split_screen), broll cutaway (effects_pro.fx_broll).
import type { Fx } from '../anim';
import { clamp, col, easeBack, easeInout, easeOut, flag, num, rgb, txt } from '../anim';
import { F } from '../fonts';
import type { Mat3, Target } from '../gl';
import { mul } from '../gl';
import type { Frame, Tex } from '../frame';
import { register } from '../frame';
import type { Img } from '../raster';
import { Img as RImg, alphaComposite, rrect, shadowed, textImg, wordImg } from '../raster';
import { INK } from './util';
import { footageIn, movedMatte, popDraw, popEdge, popLayer, pushInto, settled, splitVis } from './push';
import { needsFill, popRise, xfAt } from '../../model/pushFrame';
import { refDefault, refParams, refPlace } from '../../model/splitRef';

type Item = { kind: 'own'; t: number; raw: string } | { kind: 'clip'; src: string; t: number; raw: string } | { kind: 'path'; path: string; raw: string };

/** a media param ("@3.2|clip.mp4@5|photo.png") */
export function items(v: unknown): Item[] {
  const s = String(v ?? '').trim();
  if (!s) return [];
  return s.split('|').map((part) => {
    const raw = part.trim();
    const i = raw.lastIndexOf('@');
    if (i >= 0 && /^-?\d+(\.\d+)?$/.test(raw.slice(i + 1))) {
      const src = raw.slice(0, i);
      return src ? { kind: 'clip', src, t: Number(raw.slice(i + 1)), raw } : { kind: 'own', t: Number(raw.slice(i + 1)), raw };
    }
    return { kind: 'path', path: raw, raw };
  });
}

const isImage = (p: string) => /\.(png|jpe?g|webp|gif|bmp)$/i.test(p);
const isVideo = (p: string) => /\.(mp4|mov|m4v|webm|mkv)$/i.test(p);
/** items the preview can fetch (folders are listed by the engine only) */
const fetchable = (it: Item) => it.kind !== 'path' || isImage(it.path) || isVideo(it.path);

function urlOf(C: Frame, it: Item): string | null {
  if (it.kind === 'own') return C.S.cutUrl;
  return C.S.mediaUrl(it.kind === 'clip' ? it.src : it.path);
}

/** still bitmap of an item (cards): '@t' = the cut's raw frame at t (resolve_refs reads it ungraded) */
function stillBitmap(C: Frame, it: Item): ImageBitmap | null {
  const url = urlOf(C, it);
  if (!url) return null;
  if (it.kind === 'path') return isVideo(it.path) ? C.S.bitmap(`still:${it.raw}`, url, 1.0) : C.S.bitmap(`still:${it.raw}`, url);
  return C.S.bitmap(`still:${it.raw}`, url, it.t);
}

function stillTex(C: Frame, it: Item): Tex | null {
  const url = urlOf(C, it);
  if (!url) return null;
  if (it.kind === 'path') return isVideo(it.path) ? C.S.image(`still:${it.raw}`, url, 1.0) : C.S.image(`still:${it.raw}`, url);
  return C.S.image(`still:${it.raw}`, url, it.t);
}

/** a live frame of an item at clip time lt (graded with the cut's shot when it is this video) */
function liveTex(C: Frame, key: string, it: Item, lt: number, speed = 1): { tex: Tex; graded: Target | null } | null {
  const url = urlOf(C, it);
  if (!url || it.kind === 'path') return null;
  const t = it.t + lt * speed;
  const v = C.S.video(key, url, t, C.fps, speed);
  if (!v) return null;
  if (it.kind === 'own') {
    const fi = Math.round(t * C.fps);
    const m = C.S.meta;
    const g = C.S.graded(v, m.shot[Math.max(0, Math.min(m.n - 1, fi))] ?? 0);
    return { tex: { tex: g.tex, w: g.w, h: g.h }, graded: g };
  }
  return { tex: v, graded: null };
}

/** put the element that will play `it` on its first frame now (the clip starts soon) */
function warmLive(C: Frame, key: string, it: Item) {
  const url = urlOf(C, it);
  if (url && it.kind !== 'path') C.S.videoWarm?.(key, url, it.t, C.fps);
}

/** effects_pro._fit: centre-crop to w:h (a little above centre) -> uv rect [u0, v0, du, dv] */
function fitUV(iw: number, ih: number, w: number, h: number): [number, number, number, number] {
  const ar = w / h;
  if (iw / ih > ar) {
    const nw = Math.trunc(ih * ar);
    const x0 = Math.trunc((iw - nw) / 2);
    return [x0 / iw, 0, nw / iw, 1];
  }
  const nh = Math.trunc(iw / ar);
  const y0 = Math.max(0, Math.trunc((ih - nh) * 0.35));
  return [0, y0 / ih, 1, nh / ih];
}

/** motion._cover: cover-resize then crop at fy */
function coverUV(iw: number, ih: number, w: number, h: number, fy = 0.4): [number, number, number, number] {
  const s = Math.max(w / iw, h / ih);
  const rw = Math.max(w, Math.trunc(iw * s + 0.5));
  const rh = Math.max(h, Math.trunc(ih * s + 0.5));
  const x0 = Math.trunc((rw - w) / 2);
  const y0 = Math.trunc((rh - h) * fy);
  return [x0 / rw, y0 / rh, w / rw, h / rh];
}

interface Card {
  im: Img;
  /** photo window inside the card (for live cards): x, y, w, h and corner radius */
  px: number;
  py: number;
  pw: number;
  ph: number;
  r: number;
}

/** effects_pro._card: rounded photo card, white rim, soft shadow, optional label pill under it */
function makeCard(src: ImageBitmap | null, w: number, h: number, label: string, accent: readonly number[], u: number): Card {
  const iw = Math.trunc(w);
  const ih = Math.trunc(h);
  const rim = Math.max(3, Math.trunc(9 * u));
  const r = Math.trunc(Math.min(w, h) * 0.08);
  let card = new RImg(iw + 2 * rim, ih + 2 * rim);
  card.g.fillStyle = '#fff';
  card.g.beginPath();
  card.g.roundRect(0, 0, card.w, card.h, r + rim);
  card.g.fill();
  if (src) {
    const [u0, v0, du, dv] = fitUV(src.width, src.height, w, h);
    card.g.save();
    card.g.beginPath();
    card.g.roundRect(rim, rim, iw, ih, r);
    card.g.clip();
    card.g.drawImage(src, u0 * src.width, v0 * src.height, du * src.width, dv * src.height, rim, rim, iw, ih);
    card.g.restore();
  }
  let px = rim;
  const py = rim;
  if (label) {
    const f = F('uib', 34 * u);
    const tw = f.getlength(label);
    const ph = Math.trunc(58 * u);
    const pw = Math.trunc(tw + 40 * u);
    const out = new RImg(Math.max(card.w, pw), card.h + Math.trunc(ph / 2) + Math.trunc(8 * u));
    const ox = Math.trunc((out.w - card.w) / 2);
    alphaComposite(out, card, ox, 0);
    px += ox;
    const pill = rrect(pw, ph, Math.trunc(ph / 2), [accent[0], accent[1], accent[2], 255]);
    f.draw(pill.g, pw / 2, ph / 2, label, 'rgb(255,255,255)', 'mm');
    alphaComposite(out, pill, Math.trunc((out.w - pw) / 2), card.h - Math.trunc(ph / 2));
    card = out;
  }
  const blur = Math.max(6, Math.trunc(22 * u));
  const dy = Math.trunc(10 * u);
  const pad = Math.trunc(blur * 2 + Math.abs(dy));
  return { im: shadowed(card, blur, dy, 110), px: px + pad, py: py + pad, pw: iw, ph: ih, r };
}

type Zone = [string, [number, number, number, number] | null];

/** effects_pro._zone: the emptiest region around the person (on the clip's first frame), or a pushed panel */
function pickZone(C: Frame, e: Fx, mode: string, zone: string): Zone {
  const { W, H } = C;
  const k0 = Math.round(e.start * C.fps);
  const m = C.S.meta;
  const k = Math.max(0, Math.min(m.n - 1, k0)) * 3;
  const fx = m.face[k] * W;
  const fy = m.face[k + 1] * H;
  const fw = Math.max(m.face[k + 2] * W, W * 0.05);
  const headTop = fy - fw * 1.25;
  const cands: Record<string, [number, number, number, number]> = {
    top: [W * 0.05, H * 0.05, W * 0.95, Math.min(headTop - H * 0.015, H * 0.5)],
    left: [W * 0.03, H * 0.1, fx - fw * 1.3, H * 0.72],
    right: [fx + fw * 1.3, H * 0.1, W * 0.97, H * 0.72],
  };
  let best: Zone | null = null;
  let score = 0;
  for (const [key, [x0, y0, x1, y1]] of Object.entries(cands)) {
    if ((zone !== 'auto' && zone !== key) || x1 - x0 < W * 0.22 || y1 - y0 < H * 0.12) continue;
    const occ = C.S.matteMean(k0, [Math.trunc(x0), Math.trunc(y0), Math.trunc(x1), Math.trunc(y1)]) ?? 0;
    const s = (x1 - x0) * (y1 - y0) * (1 - occ) ** 3;
    if (occ < 0.12 && s > score) {
      best = [key, [x0, y0, x1, y1]];
      score = s;
    }
  }
  if (mode === 'space' || (mode === 'auto' && best && score > W * H * 0.09)) return best ?? ['top', cands.top];
  return ['push', null];
}

function layout(kind: string, box: [number, number, number, number], n: number, aspect = 0.8): [[number, number][], number, number] {
  const [x0, y0, x1, y1] = box;
  const bw = x1 - x0;
  const bh = y1 - y0;
  if (kind === 'top' || kind === 'push') {
    const gap = bw * 0.04;
    const w = Math.min((bw - gap * (n - 1)) / n, bh * 0.78 * aspect);
    const h = w / aspect;
    const tot = n * w + (n - 1) * gap;
    return [Array.from({ length: n }, (_, j) => [x0 + (bw - tot) / 2 + w / 2 + j * (w + gap), y0 + bh * 0.47] as [number, number]), w, h];
  }
  const gap = bh * 0.04;
  const h = Math.min(((bh - gap * (n - 1)) / n) * 0.86, (bw * 0.92) / aspect);
  const w = h * aspect;
  const tot = n * h + ((n - 1) * gap) / 0.86;
  return [Array.from({ length: n }, (_, j) => [(x0 + x1) / 2, y0 + (bh - tot) / 2 + h / 2 + j * (h + gap / 0.86)] as [number, number]), w, h];
}

const PANEL = `
uniform sampler2D u_src;
uniform sampler2D u_bg;
uniform float u_top, u_ph, u_edge;
uniform vec3 u_acc;
void main() {
  vec4 s = texture(u_src, v_uv);
  float y0 = floor(max(0.0, u_top)), y1 = floor(max(0.0, u_top + u_ph));
  if (v_px.y >= y0 && v_px.y < y1) {
    if (v_px.y >= max(0.0, y1 - u_edge)) { o = vec4(u_acc, 1.0); return; }
    // bg rows [ph - (y1 - y0), ph) land on [y0, y1)
    float by = floor(u_ph) - (y1 - y0) + (v_px.y - y0);
    o = vec4(texture(u_bg, vec2(v_uv.x, by / u_eng.y)).rgb, 1.0);
    return;
  }
  o = s;
}`;

/** render._thumbs: without images, card effects get 10 raw frames of the cut, at (j + 0.5) / 10 of it */
function cutThumbs(C: Frame): Item[] {
  const n = C.S.meta.n;
  return Array.from({ length: 10 }, (_, j) => {
    const idx = Math.trunc((n * (j + 0.5)) / 10);
    return { kind: 'own' as const, t: (idx + 0.5) / C.fps, raw: `@thumb:${idx}` };
  });
}

register({
  name: 'refs',
  supports: (o) => items(o.images).every(fetchable),
  draw(C, e, st) {
    const { W, H } = C;
    const u = W / 1080;
    const its = items(e.o.images).length ? items(e.o.images) : cutThumbs(C);
    const labels = e.o.labels ? String(e.o.labels).split('|').map((s) => s.trim()) : [];
    const n = its.length;
    const accent = rgb(e.o.accent, [217, 119, 87]);
    let zone = st.get('zone') as Zone | undefined;
    if (!zone) {
      zone = pickZone(C, e, txt(e, 'mode', 'auto'), txt(e, 'zone', 'auto'));
      if (!C.S.matteLoading(Math.round(e.start * C.fps))) st.set('zone', zone);
    }
    const kind = zone[0];
    let box = zone[1];
    const kIn = easeOut(C.lt / 0.38);
    const kOut = clamp((e.d - C.lt) / 0.25);
    const k = kIn * kOut;
    const title = txt(e, 'title', '');
    const live = flag(e, 'live', false) && its.some((x) => x.kind !== 'path');
    if (kind === 'push') {
      const ph = H * num(e, 'height', 0.4);
      const k0 = Math.round(e.start * C.fps);
      // panel background: the clip's first frame, blurred and darkened (or a solid brand panel)
      let bg = st.get('bg') as Target | undefined;
      const solid = txt(e, 'panel', 'blur') === 'solid';
      if (!bg && !solid) {
        const first = C.S.cutFrame(k0);
        if (first) {
          const b = C.blurred(6 * 8, 8, first);
          const out = C.gl.target(C.rw, C.rh);
          C.gl.bindTarget(out);
          C.gl.draw(C.gl.fx('dark42', `uniform sampler2D u_src; void main() { o = vec4(clamp(texture(u_src, v_uv).rgb * 0.42, 0.0, 1.0), 1.0); }`), { u_src: b.tex });
          C.release(b);
          st.set('bg', (bg = out));
        } else C.S.pending('refs background');
      }
      if (!bg && solid) {
        const out = C.gl.target(C.rw, C.rh);
        C.gl.bindTarget(out);
        C.gl.draw(
          C.gl.fx('solidpanel', `uniform vec3 u_acc; void main() { float y = v_px.y / u_eng.y; vec3 base = vec3(18.0, 18.0, 22.0) / 255.0; o = vec4(base * (1.0 - 0.25 * y) + u_acc * 0.10 * y * y * y, 1.0); }`),
          { u_acc: [accent[0] / 255, accent[1] / 255, accent[2] / 255] },
        );
        st.set('bg', (bg = out));
      }
      pushInto(C, e, st, [0, ph, W, H], k);
      const top = ph * k - ph;
      if (bg) C.filter(C.gl.fx('refspanel', PANEL), { u_bg: bg.tex, u_top: top, u_ph: ph, u_edge: Math.max(2, Math.trunc(4 * u)), u_acc: [accent[0] / 255, accent[1] / 255, accent[2] / 255] });
      box = [W * 0.05, top + ph * (title ? 0.24 : 0.08), W * 0.95, top + ph * 0.97];
      if (title) {
        let ti = st.get('title') as Img | undefined;
        if (!ti) {
          ti = new RImg(W, Math.trunc(100 * u));
          F('uib', 62 * u).draw(ti.g, W / 2, 50 * u, title, 'rgb(255,255,255)', 'mm');
          st.set('title', ti);
        }
        C.comp(ti, 0, top + ph * 0.05, clamp((C.lt - 0.15) / 0.2) * kOut);
      }
    } else if (title && box) {
      const [x0, y0, x1, y1] = box;
      let ti = st.get('title') as Img | undefined;
      if (!ti) st.set('title', (ti = textImg(title, 52 * u, 'uib', [255, 255, 255], 0, [22, 22, 24], 8)));
      C.place(ti, (x0 + x1) / 2, y0 + ti.h / 2, 1, 0, k, true);
      box = [x0, y0 + ti.h * 1.2, x1, y1];
    }
    if (!box) return;
    const [pos, w, h] = layout(kind === 'push' ? 'push' : kind, box, n, num(e, 'aspect', kind === 'push' || kind === 'top' ? 0.62 : 0.8));
    const stg = num(e, 'stagger', 0.16);
    const ck = `cards:${Math.trunc(w)}`;
    let cards = st.get(ck) as (Card | null)[] | undefined;
    if (!cards) cards = [];
    for (let j = 0; j < n; j++) {
      if (cards[j]) continue;
      const it = its[j];
      const isLive = live && it.kind !== 'path';
      const bmp = isLive ? null : stillBitmap(C, it);
      if (!isLive && !bmp) {
        C.S.pending('card image');
        continue;
      }
      cards[j] = makeCard(bmp, w, h, labels[j] ?? '', accent, u);
    }
    st.set(ck, cards);
    pos.forEach(([x, y], j) => {
      const t0 = 0.18 + stg * j;
      if (C.lt < t0) return;
      const card = cards![j];
      if (!card) return;
      const pk = C.lt > t0 ? easeBack((C.lt - t0) / 0.34) : 0;
      const bob = 5 * u * Math.sin(2 * Math.PI * (C.lt * 0.5 + j * 0.23));
      const rot = [-4, 3, -2, 4, -3][j % 5] * (1.6 - 0.6 * pk);
      const sc = 0.55 + 0.45 * pk;
      const al = clamp((C.lt - t0) / 0.1) * kOut;
      const behind = kind !== 'push';
      const cy = y + bob + (1 - pk) * 40 * u;
      C.place(card.im, x, cy, sc, rot, al, behind);
      if (live && its[j].kind !== 'path') {
        const lv = liveTex(C, `refs:${e.id}:${j}`, its[j], C.lt);
        if (lv) {
          const M = C.placeMatrix(card.im.w, card.im.h, x, cy, sc, rot);
          const sub: Mat3 = [card.pw / card.im.w, 0, card.px / card.im.w, 0, card.ph / card.im.h, card.py / card.im.h];
          const [u0, v0, du, dv] = fitUV(lv.tex.w, lv.tex.h, card.pw, card.ph);
          C.quad(lv.tex, mul(M, sub), { alpha: al, mode: behind ? 1 : 0, UV: [du, 0, u0, 0, dv, v0], rr: [card.pw, card.ph, card.r, 1] });
          if (lv.graded) C.release(lv.graded);
        }
      }
    });
    popDraw(C, st); // push + pop_out: the top of the head over the panel
  },
  prepare(C, e) {
    if (!flag(e, 'live', false)) return;
    items(e.o.images).forEach((it, j) => warmLive(C, `refs:${e.id}:${j}`, it));
  },
});

// ---------- split screen ----------
const REFPANE = `
uniform sampler2D u_src;
uniform sampler2D u_pic;
uniform vec4 u_dst;   // the visible part of the pane on the frame (x0, y0, x1, y1)
uniform vec2 u_org;   // the pane's top-left on the frame
uniform vec4 u_picr;  // the picture in pane px (x0, y0, w, h)
uniform vec3 u_bg;
void main() {
  vec4 s = texture(u_src, v_uv);
  if (v_px.x < u_dst.x || v_px.y < u_dst.y || v_px.x >= u_dst.z || v_px.y >= u_dst.w) { o = s; return; }
  vec2 q = v_px - u_org;
  vec2 cv = clamp(min(q + 0.5, u_picr.xy + u_picr.zw) - max(q - 0.5, u_picr.xy), 0.0, 1.0);
  float a = cv.x * cv.y;
  vec3 p = texture(u_pic, clamp((q - u_picr.xy) / u_picr.zw, 0.0, 1.0)).rgb;
  o = vec4(p * a + u_bg * (1.0 - a), s.a);
}`;

register({
  name: 'split-screen',
  supports: (o) => items(o.images).every(fetchable),
  draw(C, e, st) {
    const { W, H } = C;
    const u = W / 1080;
    const layoutKind = txt(e, 'layout', 'top-bottom');
    const ratio = clamp(num(e, 'ratio', 0.5), 0.2, 0.8);
    const meFirst = txt(e, 'me', 'second') === 'first';
    const lt = C.lt;
    const k = easeOut(lt / 0.4) * easeInout(clamp((e.d - lt) / 0.3));
    const vert = layoutKind === 'top-bottom';
    if (k <= 0.002) return;
    // no images: the media pane shows one of the cut's thumbnails (render._thumbs, never live)
    const given = items(e.o.images);
    const its = given.length ? given : cutThumbs(C);
    const pick = Math.trunc(num(e, 'pick', 0));
    let media: { tex: Tex; graded: Target | null } | null = null;
    if (its.length) {
      const it = its[pick % its.length];
      if (flag(e, 'live', false) && given.length && it.kind !== 'path') media = liveTex(C, `split:${e.id}`, it, lt, num(e, 'speed', 1.0));
      else {
        const t = stillTex(C, it);
        if (t) media = { tex: t, graded: null };
        else C.S.pending('split media');
      }
    }
    const mw = vert ? W : Math.trunc(W * ratio);
    const mh = vert ? Math.trunc(H * ratio) : H;
    const sw_ = vert ? W : W - mw;
    const sh_ = vert ? H - mh : H;
    const mRect: [number, number] = vert ? [0, meFirst ? sh_ : 0] : [meFirst ? sw_ : 0, 0];
    const sRect: [number, number] = vert ? [0, meFirst ? 0 : mh] : [meFirst ? 0 : mw, 0];
    const src = C.snapshot();
    // you: the footage framed on the person inside your pane (push.ts / pushframe), from the full frame to the pane
    const area: [number, number, number, number] = [sRect[0], sRect[1], sRect[0] + sw_, sRect[1] + sh_];
    const xf = settled(C, e, st, area, { ref: [mRect[0], mRect[1], mRect[0] + mw, mRect[1] + mh] });
    const vis = splitVis(W, H, area, k);
    const bgc = col(e, 'bg', [12, 12, 14]);
    if (k < 0.999 || !media) C.fill(0, 0, W, H, bgc);
    const m0 = { ...C.matte };
    footageIn(C, src, xfAt(xf, k), vis, needsFill(W, H, area, xf[0]));
    if (media) {
      const [u0, v0, du, dv] = coverUV(media.tex.w, media.tex.h, mw, mh, 0.35);
      const off = Math.trunc((1 - k) * (vert ? mh : mw));
      const [mx0, my0] = mRect;
      // visible part of the media pane after the slide-in offset (rows/cols of the cover crop)
      let dst: [number, number, number, number];
      let srcR: [number, number, number, number];
      if (vert) {
        if (meFirst) {
          const y = my0 + off;
          dst = [0, y, W, H - y];
          srcR = [0, 0, 1, (H - y) / mh];
        } else {
          dst = [0, 0, W, mh - off];
          srcR = [0, off / mh, 1, (mh - off) / mh];
        }
      } else if (meFirst) {
        const x = mx0 + off;
        dst = [x, 0, W - x, H];
        srcR = [0, 0, (W - x) / mw, 1];
      } else {
        dst = [0, 0, mw - off, H];
        srcR = [off / mw, 0, (mw - off) / mw, 1];
      }
      if (dst[2] > 0 && dst[3] > 0) {
        if (refDefault(e.o)) C.quad(media.tex, [dst[2], 0, dst[0], 0, dst[3], dst[1]], { UV: [du * srcR[2], 0, u0 + du * srcR[0], 0, dv * srcR[3], v0 + dv * srcR[1]] });
        else {
          // ref_x / ref_y / ref_zoom: motion.ref_pane (the picture moved / zoomed in its pane, the background around it)
          const [rx, ry, rz] = refParams(e.o);
          const [s, x0, y0] = refPlace(media.tex.w, media.tex.h, mw, mh, W, H, rx, ry, rz);
          const org = [dst[0] - srcR[0] * mw, dst[1] - srcR[1] * mh];
          C.filter(C.gl.fx('splitref', REFPANE), {
            u_pic: media.tex.tex,
            u_dst: [dst[0], dst[1], dst[0] + dst[2], dst[1] + dst[3]],
            u_org: org,
            u_picr: [x0, y0, media.tex.w * s, media.tex.h * s],
            u_bg: [bgc[0] / 255, bgc[1] / 255, bgc[2] / 255],
          });
        }
      }
      if (media.graded) C.release(media.graded);
    }
    const dv = Math.trunc(num(e, 'divider', 6) * u);
    if (dv > 0) {
      const dcol = col(e, 'divider_color', [255, 255, 255]);
      const edge = vert ? (!meFirst ? mh : sh_) : !meFirst ? mw : sw_;
      const a = Math.max(0, edge - Math.trunc(dv / 2));
      const b = edge + Math.trunc(dv / 2);
      if (vert) C.fill(0, a, W, b, dcol);
      else C.fill(a, 0, b, H, dcol);
    }
    // pop_out: the person cut out over the reference, around the head (motion.fx_split_screen / pushframe.pop_layer)
    if (popRise(e.o, area, W, H) > 0) {
      const xk = xfAt(xf, k);
      popLayer(C, src, xk, movedMatte(m0, xk), [C.fx, C.fy, C.fw], popEdge(C, vis[1]), k);
    }
    C.release(src);
    const labels = e.o.labels ? String(e.o.labels).split('|').map((s) => s.trim()) : [];
    labels.slice(0, 2).forEach((lab, j) => {
      if (!lab) return;
      let im = st.get(`lab:${j}`) as Img | undefined;
      if (!im) {
        const t = wordImg(lab.toUpperCase(), 40 * u, 'uib', INK);
        const ph = 72 * u;
        im = rrect(t.im.w + 14 * u, ph, ph / 2, [255, 255, 255, 240]);
        alphaComposite(im, t.im, Math.trunc(7 * u), Math.trunc((ph - t.im.h) / 2 + 2 * u));
        st.set(`lab:${j}`, im);
      }
      const [rx, ry] = j === 0 ? mRect : sRect;
      C.place(im, rx + 30 * u + im.w / 2, ry + 40 * u + im.h / 2, 0.7 + 0.3 * easeBack((lt - 0.3 - 0.1 * j) / 0.3), 0, clamp((lt - 0.3) / 0.1) * k);
    });
  },
  prepare(C, e) {
    const given = items(e.o.images);
    if (!flag(e, 'live', false) || !given.length) return;
    warmLive(C, `split:${e.id}`, given[Math.trunc(num(e, 'pick', 0)) % given.length]);
  },
});

// ---------- B-roll cutaway (effects_pro.fx_cutaway) ----------
const CUTAWAY = `
uniform sampler2D u_src;
uniform sampler2D u_media;
uniform sampler2D u_blur;
uniform vec4 u_uv;      // contain: fg rect in engine px (x, y, w, h)
uniform mat3 u_m;       // cover: engine px -> media px (inverse of the engine's warp)
uniform vec2 u_msize;
uniform float u_a;
uniform int i_contain;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec3 m;
  if (i_contain == 0) {
    vec2 q = (u_m * vec3(v_px, 1.0)).xy;
    q = mod(q, 2.0 * u_msize); q = mix(q, 2.0 * u_msize - q, step(u_msize, q));   // BORDER_REFLECT_101-ish
    m = texture(u_media, q / u_msize).rgb;
  } else {
    vec2 q = (v_px - u_uv.xy) / u_uv.zw;
    if (q.x >= 0.0 && q.y >= 0.0 && q.x < 1.0 && q.y < 1.0) m = texture(u_media, q).rgb;
    else m = texture(u_blur, v_uv).rgb * 0.55;
  }
  o = vec4(s.rgb * (1.0 - u_a) + m * u_a, s.a);
}`;

register({
  name: 'cutaway',
  // no images: the engine draws nothing either
  supports: (o) => {
    const it = items(o.images);
    return it.length === 0 || fetchable(it[0]);
  },
  draw(C, e) {
    const its = items(e.o.images);
    if (!its.length) return;
    const it = its[0];
    const speed = num(e, 'speed', 1.0);
    const fade = num(e, 'fade', 0.15);
    const a = clamp(C.lt / Math.max(fade, 1e-3)) * clamp((e.d - C.lt) / Math.max(fade, 1e-3));
    if (a <= 0) return;
    let media: { tex: Tex; graded: Target | null } | null = null;
    if (it.kind !== 'path' || isVideo(it.path)) {
      const item: Item = it.kind === 'path' ? { kind: 'clip', src: it.path, t: 0, raw: it.raw } : it;
      media = liveTex(C, `cutaway:${e.id}`, item, C.lt, speed);
    } else {
      const t = stillTex(C, it);
      if (t) media = { tex: t, graded: null };
    }
    if (!media) {
      C.S.pending('cutaway media');
      return;
    }
    const { W, H } = C;
    const w = media.tex.w;
    const h = media.tex.h;
    if (txt(e, 'fit', 'cover') === 'contain') {
      const z = 1 + (num(e, 'zoom', 1.06) - 1) * clamp(C.lt / Math.max(e.d, 1e-3));
      const sc = Math.min(W / w, H / h) * z;
      const fw = Math.trunc(w * sc);
      const fh = Math.trunc(h * sc);
      const y0 = Math.max(0, Math.trunc((H - fh) / 2));
      const x0 = Math.max(0, Math.trunc((W - fw) / 2));
      const bl = C.blurred(4 * 8, 8, { tex: media.tex.tex } as Target);
      C.filter(C.gl.fx('cutaway', CUTAWAY), { u_media: media.tex.tex, u_blur: bl.tex, u_uv: [x0, y0, fw, fh], u_a: a, i_contain: 1, u_m: [1, 0, 0, 0, 1, 0], u_msize: [w, h] });
      C.release(bl);
    } else {
      // one float warp (push / pull / pans in the zoom's spare room), like the engine
      const zm = Math.max(1.0, num(e, 'zoom', 1.06));
      const mv = String(e.o.move || 'push');
      let k = clamp(C.lt / Math.max(e.d, 1e-3));
      if (mv.startsWith('pan')) k = 0.4 * k + 0.6 * k * k * (3 - 2 * k);
      const cov = Math.max(W / w, H / h);
      const zt = mv === 'pull' ? zm - (zm - 1) * k : mv === 'none' ? 1.0 : mv.startsWith('pan') ? zm : 1 + (zm - 1) * k;
      const sc = cov * zt;
      const rx = Math.max(0, ((w * sc - W) / 2) * 0.98);
      const ry = Math.max(0, ((h * sc - H) / 2) * 0.98);
      const off: Record<string, [number, number]> = {
        'pan-left': [-rx * (1 - 2 * k), 0], 'pan-right': [rx * (1 - 2 * k), 0], 'pan-up': [0, -ry * (1 - 2 * k)], 'pan-down': [0, ry * (1 - 2 * k)],
      };
      const [ox, oy] = off[mv] ?? [0, 0];
      const tx = W / 2 - (sc * w) / 2 + ox;
      const ty = H / 2 - (sc * h) / 2 + oy;
      C.filter(C.gl.fx('cutaway', CUTAWAY), { u_media: media.tex.tex, u_blur: null, u_uv: [0, 0, 1, 1], u_m: [1 / sc, 0, -tx / sc, 0, 1 / sc, -ty / sc], u_msize: [w, h], u_a: a, i_contain: 0 });
    }
    if (media.graded) C.release(media.graded);
    C.matte.gain *= 1 - a;
  },
  prepare(C, e) {
    const it = items(e.o.images)[0];
    if (!it) return;
    if (it.kind === 'path' && !isVideo(it.path)) {
      stillTex(C, it);
      return;
    }
    warmLive(C, `cutaway:${e.id}`, it.kind === 'path' ? { kind: 'clip', src: it.path, t: 0, raw: it.raw } : it);
  },
});
