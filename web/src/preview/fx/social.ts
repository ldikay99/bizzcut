// vendor/fx.py app-style overlays: messages (iMessage glass notifications), comment-box (comments sheet / bar),
// tap (Follow button), spotlight (lights down, you stay lit, a glowing word behind your head). Both messages and
// comment-box also show people's comments (`comments`: name, handle, avatar, text - or a screenshot of the comment).
import type { Fx } from '../anim';
import { clamp, easeBack, easeInout, easeOut, num, rgb } from '../anim';
import type { FontKind } from '../fonts';
import { F } from '../fonts';
import type { Frame, State } from '../frame';
import { register } from '../frame';
import type { Img } from '../raster';
import { Img as RImg, alphaComposite, blurImg, css, ellipse, fitText, polygon, rect, roundedRect, rrect, shadowed, textImg, withAlpha } from '../raster';
import { glassQuad } from './util';
import type { CommentItem } from '../../model/comments';
import { avatarColour, initials, parseComments } from '../../model/comments';
import type { PFont } from '../fonts';
import { items } from './cards';

const INK = [22, 22, 24] as const;
const PEACH = [255, 183, 165] as const;

// ---------- messages ----------
/** fx.msg_glass: halo + creamy glass of a w x h notification centred at height y -> [x, y, w, h, scale] drawn, or null */
function msgGlass(C: Frame, st: State, y: number, w: number, h: number, a: number): [number, number, number, number, number] | null {
  const { W, H } = C;
  const u = W / 2160;
  const y0 = Math.trunc(y - h / 2);
  if (a <= 0 || y0 + h < 0 || y0 > H) return null;
  const s = 0.82 + 0.18 * easeBack(a);
  const ww = Math.trunc(w * s);
  const hh = Math.trunc(h * s);
  const xs = Math.trunc((W - ww) / 2);
  const ys = Math.trunc(y - hh / 2);
  // halo
  const p = Math.trunc(120 * u);
  const ha = Math.trunc(215 * clamp(a * 2));
  const hk = `halo:${ww}:${hh}:${ha}`;
  let halo = st.get(hk) as Img | undefined;
  if (!halo) {
    for (const k of [...st.keys()]) if (k.startsWith('halo:') && st.size > 60) st.delete(k);
    const im = new RImg(ww + Math.trunc(240 * u), hh + Math.trunc(240 * u));
    roundedRect(im.g, [p - 30 * u, p - 30 * u, p + ww + 30 * u, p + hh + 30 * u], Math.trunc(100 * u), [255, 250, 240, ha]);
    halo = blurImg(im, 56 * u);
    st.set(hk, halo);
  }
  C.comp(halo, xs - p, ys - p);
  // creamy glass from the frame behind it
  const mk = clamp(a * 2.5);
  const bl = C.blurred(20 * u, 4);
  glassQuad(C, bl.tex, [ww, 0, xs, 0, hh, ys], ww, hh, Math.trunc(70 * u * s), 0.22, [(252 / 255) * 0.78, (246 / 255) * 0.78, (238 / 255) * 0.78], 0.08, 1, mk);
  C.release(bl);
  return [xs, ys, ww, hh, s];
}

/** the green Messages app icon (fx.msg_icon), opaque */
function msgIcon(v: number): Img {
  const n = Math.trunc(160 * v);
  const icon = new RImg(n, n);
  const grad = icon.g.createLinearGradient(0, 0, 0, n);
  grad.addColorStop(0, 'rgb(110,232,120)');
  grad.addColorStop(1, 'rgb(46,181,69)');
  icon.g.fillStyle = grad;
  icon.g.beginPath();
  icon.g.roundRect(0, 0, n, n, Math.trunc(40 * v));
  icon.g.fill();
  ellipse(icon.g, [30 * v, 34 * v, 130 * v, 114 * v], [255, 255, 255, 255]);
  polygon(icon.g, [[44 * v, 102 * v], [36 * v, 130 * v], [72 * v, 110 * v]], [255, 255, 255, 255]);
  return icon;
}

function msgBubble(C: Frame, st: State, y: number, title: string, body: string, a: number) {
  const u = C.W / 2160;
  const g = msgGlass(C, st, y, Math.trunc(1880 * u), Math.trunc(330 * u), a);
  if (!g) return;
  const [xs, ys, ww, hh, s] = g;
  const mk = clamp(a * 2.5);
  // outline, icon and texts
  const lk = `lay:${ww}:${hh}:${title}:${body}`;
  let lay = st.get(lk) as Img | undefined;
  const settled = a >= 1;
  if (!lay) {
    const v = s * u;
    lay = new RImg(ww, hh);
    const d = lay.g;
    roundedRect(d, [1, 1, ww - 2, hh - 2], Math.trunc(70 * v), null, [255, 255, 255, 170], Math.max(1, Math.trunc(3 * v)));
    alphaComposite(lay, msgIcon(v), Math.trunc(56 * v), Math.trunc(70 * v));
    F('uib', 72 * v).draw(d, 262 * v, 76 * v, title, 'rgb(28,28,30)');
    F('uim', 76 * v).draw(d, 262 * v, 170 * v, body, 'rgb(44,44,46)');
    if (settled) st.set(lk, lay);
  }
  C.comp(lay, xs, ys, mk, false, false, undefined, !settled);
}

// ---------- people's comments (`comments` of messages and comment-box) ----------
const isVideoPath = (p: string) => /\.(mp4|mov|m4v|webm|mkv)$/i.test(p);

/** fx.comment_still: a comment's picture (avatar / screenshot); null = can't be read, undefined = still loading */
function commentStill(C: Frame, spec: string): ImageBitmap | null | undefined {
  const it = items(spec)[0];
  if (!it) return null;
  const url = it.kind === 'own' ? C.S.cutUrl : C.S.mediaUrl(it.kind === 'clip' ? it.src : it.path);
  if (!url) return null;
  const key = `still:${it.raw}`;
  const b = it.kind === 'path' ? C.S.bitmap(key, url, isVideoPath(it.path) ? 1.0 : undefined) : C.S.bitmap(key, url, it.t);
  if (b) return b;
  return C.S.imageFailed?.(key) ? null : undefined;
}

/** every picture of the comments has loaded (or failed): layouts that depend on them can be fixed */
function stillsReady(C: Frame, list: CommentItem[]): boolean {
  let ok = true;
  for (const it of list) for (const p of [it.avatar, it.image]) if (p && commentStill(C, p) === undefined) ok = false;
  return ok;
}

/** fx.wrap_text: greedy word wrap by advance widths; the last kept line ends in '...' when the text is longer */
export function wrapText(f: Pick<PFont, 'getlength'>, s: string, maxW: number, maxLines = 3): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && f.getlength(t) > maxW) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const last = Array.from(lines[maxLines - 1]);
    while (last.length && f.getlength(last.join('') + '...') > maxW) last.pop();
    lines.splice(maxLines - 1);
    lines.push(last.join('').trimEnd() + '...');
  }
  return lines.length ? lines : [''];
}

/** fx.fade_img */
const fadeImg = (im: Img, a: number) => withAlpha(im, Math.trunc(255 * clamp(a)) / 255);

/** fx.fit_box */
function fitBox(pw: number, ph: number, maxW: number, maxH: number): [number, number] {
  const s = Math.min(maxW / Math.max(1, pw), maxH / Math.max(1, ph));
  return [pw * s, ph * s];
}

/** fx.rounded_pic: a picture resized to w x h with rounded corners */
function roundedPic(b: ImageBitmap, w: number, h: number, r: number): Img {
  const im = new RImg(Math.max(1, Math.trunc(w)), Math.max(1, Math.trunc(h)));
  im.g.drawImage(b, 0, 0, im.w, im.h);
  im.g.globalCompositeOperation = 'destination-in';
  roundedRect(im.g, [0, 0, im.w - 1, im.h - 1], Math.trunc(r), [0, 0, 0, 255]);
  im.g.globalCompositeOperation = 'source-over';
  return im;
}

/** fx.avatar_img: the person's photo (centre square) in a circle, else their initials on a colour from their name */
function avatarImg(C: Frame, it: Pick<CommentItem, 'name' | 'handle' | 'avatar'>, size: number): Img {
  const n = Math.max(1, Math.trunc(size));
  const im = new RImg(n, n);
  const ph = it.avatar ? commentStill(C, it.avatar) : null;
  if (!ph) {
    ellipse(im.g, [0, 0, n - 1, n - 1], [...avatarColour(it), 255]);
    F('uib', n * 0.42).draw(im.g, n / 2, n / 2, initials(it.name || it.handle), 'rgba(255,255,255,1)', 'mm');
    return im;
  }
  const s = Math.min(ph.width, ph.height);
  im.g.drawImage(ph, Math.trunc((ph.width - s) / 2), Math.trunc((ph.height - s) / 2), s, s, 0, 0, n, n);
  im.g.globalCompositeOperation = 'destination-in';
  ellipse(im.g, [0, 0, n - 1, n - 1], [0, 0, 0, 255]);
  im.g.globalCompositeOperation = 'source-over';
  return im;
}

type MsgLay = { kind: 'image'; bmp: ImageBitmap; fw: number; fh: number; h: number } | { kind: 'text'; lines: string[]; h: number };

/** fx.msg_layout */
function msgLayout(C: Frame, it: CommentItem, u: number): MsgLay {
  const ph = it.image ? commentStill(C, it.image) : null;
  if (ph) {
    const [fw, fh] = fitBox(ph.width, ph.height, 1800 * u, 1500 * u);
    return { kind: 'image', bmp: ph, fw, fh, h: fh + 80 * u };
  }
  const lines = wrapText(F('uim', 76 * u), it.text, 1880 * u - 262 * u - 70 * u, 3);
  return { kind: 'text', lines, h: (330 + 92 * (lines.length - 1)) * u };
}

/** fx.msg_comment: a person's message (or their screenshot) as a notification */
function msgComment(C: Frame, st: State, k: number, y: number, it: CommentItem, lay: MsgLay, app: string, a: number) {
  const u = C.W / 2160;
  const g = msgGlass(C, st, y, Math.trunc(1880 * u), Math.trunc(lay.h), a);
  if (!g) return;
  const [xs, ys, ww, hh, s] = g;
  const mk = clamp(a * 2.5);
  const settled = a >= 1;
  const lk = `clay:${k}:${ww}:${hh}`;
  let im = st.get(lk) as Img | undefined;
  if (!im) {
    const v = s * u;
    im = new RImg(ww, hh);
    const d = im.g;
    if (lay.kind === 'image') {
      const pic = roundedPic(lay.bmp, lay.fw * s, lay.fh * s, 40 * v);
      alphaComposite(im, pic, Math.trunc((ww - pic.w) / 2), Math.trunc((hh - pic.h) / 2));
    } else {
      alphaComposite(im, it.name || it.handle || it.avatar ? avatarImg(C, it, 160 * v) : msgIcon(v), Math.trunc(56 * v), Math.trunc(70 * v));
      const title = it.name || it.handle || app;
      const ft = F('uib', 72 * v);
      ft.draw(d, 262 * v, 76 * v, title, 'rgb(28,28,30)');
      if (it.name && it.handle) F('uim', 60 * v).draw(d, 262 * v + ft.getlength(title) + 24 * v, 76 * v + ft.metrics()[0], it.handle, 'rgb(110,110,116)', 'ls');
      lay.lines.forEach((ln, i) => F('uim', 76 * v).draw(d, 262 * v, (170 + 92 * i) * v, ln, 'rgb(44,44,46)'));
    }
    roundedRect(d, [1, 1, ww - 2, hh - 2], Math.trunc(70 * v), null, [255, 255, 255, 170], Math.max(1, Math.trunc(3 * v)));
    if (settled) st.set(lk, im);
  }
  C.comp(im, xs, ys, mk, false, false, undefined, !settled);
}

/** messages with `comments` (fx.messages_comments) */
function messagesComments(C: Frame, e: Fx, st: State, list: CommentItem[]) {
  const title = String(e.o.title ?? 'Messages');
  const n = list.length;
  const u = C.W / 2160;
  let lays = st.get('msg_lays') as MsgLay[] | undefined;
  if (!lays) {
    if (!stillsReady(C, list)) return;
    st.set('msg_lays', (lays = list.map((it) => msgLayout(C, it, u))));
  }
  const gap = Math.min(0.4, (e.d * 0.75) / Math.max(1, n));
  const pops = list.map((_, i) => 0.13 + i * gap);
  const bottom = C.H * num(e, 'y', 0.61);
  const out = clamp((e.d - C.lt) / 0.2);
  for (let k = 0; k < n; k++) {
    if (C.lt < pops[k]) continue;
    let newer = 0;
    for (let j = k + 1; j < n; j++) if (C.lt >= pops[j]) newer += easeOut(clamp((C.lt - pops[j]) / 0.17)) * (lays[j].h + 35 * u);
    msgComment(C, st, k, bottom - lays[k].h / 2 - newer, list[k], lays[k], title, clamp((C.lt - pops[k]) / 0.17) * out);
  }
}

// ---------- comment box: people's comments in the sheet (fx.comment_row / fx.comment_list) ----------
type Row = { im: Img; h: number; pic: boolean };

function commentRow(C: Frame, it: CommentItem, u: number): Row {
  const sw = 740 * u;
  const ph = it.image ? commentStill(C, it.image) : null;
  if (ph) {
    const [fw, fh] = fitBox(ph.width, ph.height, sw - 52 * u, 300 * u);
    const row = new RImg(Math.trunc(sw), Math.trunc(fh + 22 * u));
    alphaComposite(row, roundedPic(ph, fw, fh, 16 * u), Math.trunc(26 * u + (sw - 52 * u - fw) / 2), Math.trunc(4 * u));
    return { im: row, h: fh + 22 * u, pic: true };
  }
  const f = F('uim', 22 * u);
  const lines = wrapText(f, it.text, sw - 88 * u - 74 * u, 4);
  const rh = 74 * u + (lines.length - 1) * 28 * u;
  const row = new RImg(Math.trunc(sw), Math.trunc(rh));
  alphaComposite(row, avatarImg(C, it, 46 * u), Math.trunc(26 * u), 0);
  const name = it.name || it.handle;
  const fb = F('uib', 19 * u);
  fb.draw(row.g, 88 * u, 12 * u, name, 'rgba(245,245,245,1)', 'lm');
  if (it.name && it.handle) F('uim', 18 * u).draw(row.g, 88 * u + fb.getlength(name) + 8 * u, 12 * u, it.handle, 'rgba(160,160,166,1)', 'lm');
  lines.forEach((ln, i) => f.draw(row.g, 88 * u, 40 * u + i * 28 * u, ln, 'rgba(245,245,245,1)', 'lm'));
  return { im: row, h: rh, pic: false };
}

function commentList(C: Frame, e: Fx, st: State, list: CommentItem[]) {
  const { W, H } = C;
  const u = W / 1080;
  const lt = C.lt;
  const al = clamp((e.d - lt) / 0.2);
  const handle = String(e.o.handle ?? 'yourhandle');
  const sw = 740 * u;
  let rows = st.get('rows') as Row[] | undefined;
  if (!rows) {
    if (!stillsReady(C, list)) return;
    st.set('rows', (rows = list.map((it) => commentRow(C, it, u))));
  }
  const n = rows.length;
  const gap = Math.min(0.55, Math.max(0.12, (e.d - 0.9) / Math.max(1, n)));
  const pops = rows.map((_, k) => 0.3 + k * gap);
  const A = Math.min(
    rows.reduce((a, r) => a + r.h, 0),
    520 * u,
    Math.max(160 * u, H * 0.28 - 204 * u),
  );
  const sh = 92 * u + A + 112 * u;
  const q = pops.map((p) => (lt >= p ? easeOut((lt - p) / 0.3) : 0));
  const likes = pops.map((p) => easeBack((lt - p - 0.35) / 0.3));
  const scroll = Math.max(0, q.reduce((a, qk, k) => a + qk * rows![k].h, 0) - A);
  const sig = [...q.map((x) => x.toFixed(3)), ...likes.map((x) => x.toFixed(3))].join('|');
  let sheetImg = st.get(`list:${sig}`) as Img | undefined;
  const settled = q.every((x) => x >= 1) && likes.every((x) => x >= 1);
  if (!sheetImg) {
    for (const k of [...st.keys()]) if (k.startsWith('list:')) st.delete(k);
    const sheet = rrect(sw, sh, 30 * u, [38, 38, 40, 248]);
    const d = sheet.g;
    const white = 'rgba(245,245,245,1)';
    const grey = 'rgba(160,160,166,1)';
    const lw = Math.max(1, Math.trunc(2 * u));
    roundedRect(d, [sw / 2 - 32 * u, 14 * u, sw / 2 + 32 * u, 20 * u], 3 * u, [110, 110, 116, 255]);
    F('uib', 26 * u).draw(d, sw / 2, 50 * u, 'Comments', white, 'mm');
    rect(d, [0, 80 * u - lw / 2, sw, 80 * u + lw / 2 - 1], [60, 60, 64, 255]);
    const lay = new RImg(Math.trunc(sw), Math.max(1, Math.trunc(A)));
    let y = -scroll;
    rows.forEach((r, k) => {
      if (q[k] > 0 && y + r.h > 0 && y < A) {
        const ry = y + (1 - q[k]) * 16 * u;
        const a = q[k] * 1.5;
        alphaComposite(lay, fadeImg(r.im, a), 0, Math.trunc(ry));
        if (!r.pic) {
          const hh = likes[k] > 0 ? heart(22 * u * (1 + 0.15 * likes[k]), [255, 48, 64]) : heart(22 * u, [110, 110, 116]);
          alphaComposite(lay, fadeImg(hh, a), Math.trunc(sw - 40 * u - hh.w / 2), Math.trunc(ry + 26 * u - hh.h / 2));
        }
      }
      y += r.h;
    });
    alphaComposite(sheet, lay, 0, Math.trunc(92 * u));
    rect(d, [26 * u, sh - 100 * u - lw / 2, sw - 26 * u, sh - 100 * u + lw / 2 - 1], [60, 60, 64, 255]);
    const iy = sh - 78 * u;
    alphaComposite(sheet, avatarImg(C, { name: handle, handle, avatar: '' }, 48 * u), Math.trunc(22 * u), Math.trunc(iy));
    roundedRect(d, [82 * u, iy, sw - 22 * u, iy + 48 * u], 24 * u, [54, 54, 58, 255]);
    F('uim', 20 * u).draw(d, 104 * u, iy + 24 * u, `Add a comment for ${handle}`, grey, 'lm');
    F('uib', 23 * u).draw(d, sw - 44 * u, iy + 24 * u, 'Post', 'rgba(70,110,160,1)', 'rm');
    sheetImg = shadowed(sheet, 22, 10, 120);
    st.set(`list:${sig}`, sheetImg);
  }
  const bottom = C.fy - C.fw * 0.5;
  const top = bottom - sheetImg.h;
  let s = 1.0;
  if (top < H * 0.02) s = Math.max(0.5, (bottom - H * 0.02) / sheetImg.h);
  const cy = bottom - (sheetImg.h * s) / 2 + 3 * u * Math.sin(lt * 3.2);
  C.place(sheetImg, (W / 2) * 0.5 + C.fx * 0.5, cy, s * (0.85 + 0.15 * easeBack(lt / 0.3)), 1.2, al * clamp(lt / 0.1), true, false, !settled);
}

register({
  name: 'messages',
  draw(C, e, st) {
    const people = parseComments(e.o.comments);
    if (people.length) return messagesComments(C, e, st, people);
    const msgs = String(e.o.text || 'how did you edit this??|wait, which app is this|send me the effects pls|EFFECTS').split('|');
    const title = String(e.o.title ?? 'Messages');
    const n = msgs.length;
    const u = C.W / 2160;
    const gap = Math.min(0.4, (e.d * 0.75) / Math.max(1, n));
    const pops = msgs.map((_, i) => 0.13 + i * gap);
    const bottom = C.H * num(e, 'y', 0.61);
    const out = clamp((e.d - C.lt) / 0.2);
    for (let k = 0; k < n; k++) {
      if (C.lt < pops[k]) continue;
      let newer = 0;
      for (let j = k + 1; j < n; j++) if (C.lt >= pops[j]) newer += easeOut(clamp((C.lt - pops[j]) / 0.17));
      msgBubble(C, st, bottom - 165 * u - newer * 365 * u, title, msgs[k], clamp((C.lt - pops[k]) / 0.17) * out);
    }
  },
});

// ---------- comment box ----------
function heart(size: number, color: readonly number[] = [255, 48, 64]): Img {
  const s = Math.max(1, Math.trunc(size));
  const im = new RImg(s, s);
  const pts: [number, number][] = [];
  for (let k = 0; k < 60; k++) {
    const t = (2 * Math.PI * k) / 59;
    pts.push([s / 2 + (s * 0.48 * (16 * Math.sin(t) ** 3)) / 16, s * 0.46 - (s * 0.46 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16]);
  }
  polygon(im.g, pts, [color[0], color[1], color[2], 255]);
  return im;
}

/** a round avatar cut from your face on the clip's first frame (fx.face_chip) */
export function faceChip(C: Frame, e: Fx, st: State, size: number): Img | null {
  let src = st.get('face') as OffscreenCanvas | null | undefined;
  if (src === undefined) {
    const k0 = Math.round(e.start * C.fps);
    const t = C.S.cutFrame(k0);
    if (!t) return null;
    const [fx, fy, fw] = faceAtStart(C, k0);
    const r = fw * 0.9;
    const x0 = Math.trunc(Math.max(0, fx - r));
    const y0 = Math.trunc(Math.max(0, fy - r * 1.05));
    const sz = Math.max(1, Math.trunc(2 * r));
    src = readRegion(C, t, x0, y0, Math.min(sz, C.W - x0), Math.min(sz, C.H - y0));
    st.set('face', src);
  }
  if (!src) return null;
  const im = new RImg(size, size);
  im.g.save();
  im.g.beginPath();
  im.g.ellipse(im.w / 2, im.h / 2, im.w / 2, im.h / 2, 0, 0, Math.PI * 2);
  im.g.clip();
  im.g.drawImage(src, 0, 0, im.w, im.h);
  im.g.restore();
  return im;
}

function faceAtStart(C: Frame, k0: number): [number, number, number] {
  const m = C.S.meta;
  const k = Math.max(0, Math.min(m.n - 1, k0)) * 3;
  return [m.face[k] * m.W, m.face[k + 1] * m.H, Math.max(m.face[k + 2] * m.W, m.W * 0.05)];
}

/** read an engine-pixel box of a render target into a canvas (one-off: face chips) */
function readRegion(C: Frame, t: { fbo: WebGLFramebuffer; w: number; h: number }, x: number, y: number, w: number, h: number): OffscreenCanvas | null {
  const gl = C.gl.gl;
  const sx = t.w / C.W;
  const sy = t.h / C.H;
  const X = Math.max(0, Math.round(x * sx));
  const Y = Math.max(0, Math.round(y * sy));
  const Wd = Math.max(1, Math.min(t.w - X, Math.round(w * sx)));
  const Hd = Math.max(1, Math.min(t.h - Y, Math.round(h * sy)));
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
  const px = new Uint8ClampedArray(Wd * Hd * 4);
  gl.readPixels(X, Y, Wd, Hd, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const cv = new OffscreenCanvas(Wd, Hd);
  cv.getContext('2d')!.putImageData(new ImageData(px, Wd, Hd), 0, 0);
  return cv;
}

function commentSheet(C: Frame, e: Fx, st: State) {
  const { W, H } = C;
  const u = W / 1080;
  const lt = C.lt;
  const al = clamp((e.d - lt) / 0.2);
  const word = String(e.o.text ?? 'EFFECTS');
  const handle = String(e.o.handle ?? 'yourhandle');
  const reply = String(e.o.reply ?? 'Sent you the pack');
  const chip = String(e.o.chip ?? '22 effects');
  const sw = 740 * u;
  const sh = 450 * u;
  const tPost = 0.3 + 0.06 * word.length + 0.1;
  const tHeart = tPost + 0.25;
  const tRep = tPost + 0.4;
  const typed = lt < tPost ? word.slice(0, Math.trunc(clamp((lt - 0.3) / (0.06 * word.length)) * word.length + 1e-3)) : '';
  const blink = Math.trunc(lt * 4) % 2;
  const pressed = tPost - 0.08 <= lt && lt < tPost;
  const q = lt >= tPost ? easeOut((lt - tPost) / 0.25) : -1;
  const hk = easeBack((lt - tHeart) / 0.3);
  const rk = easeOut((lt - tRep) / 0.25);
  const ck = easeBack((lt - tRep - 0.12) / 0.3);
  const face = rk > 0 ? faceChip(C, e, st, Math.trunc(34 * u)) : null;
  if (rk > 0 && !face) C.S.pending('face chip');
  const sig = [typed, typed ? blink : 0, pressed, q.toFixed(3), hk.toFixed(3), rk.toFixed(3), ck.toFixed(3), !!face].join('|');
  let sheetImg = st.get(`sheet:${sig}`) as Img | undefined;
  if (!sheetImg) {
    for (const k of [...st.keys()]) if (k.startsWith('sheet:')) st.delete(k);
    const sheet = rrect(sw, sh, 30 * u, [38, 38, 40, 248]);
    const d = sheet.g;
    const white = 'rgba(245,245,245,1)';
    const grey = 'rgba(160,160,166,1)';
    const f = (k: FontKind, s: number) => F(k, s);
    roundedRect(d, [sw / 2 - 32 * u, 14 * u, sw / 2 + 32 * u, 20 * u], 3 * u, [110, 110, 116, 255]);
    f('uib', 26 * u).draw(d, sw / 2, 50 * u, 'Comments', white, 'mm');
    rect(d, [0, 80 * u - Math.max(1, Math.trunc(2 * u)) / 2, sw, 80 * u + Math.max(1, Math.trunc(2 * u)) / 2 - 1], [60, 60, 64, 255]);
    const avatar = (sz: number) => {
      const a = new RImg(sz, sz);
      ellipse(a.g, [0, 0, sz - 1, sz - 1], [233, 90, 140, 255]);
      F('uib', sz * 0.5).draw(a.g, sz / 2, sz / 2, 'V', 'rgba(255,255,255,1)', 'mm');
      return a;
    };
    if (lt < tPost) f('uim', 21 * u).draw(d, sw / 2, 190 * u, 'Start the conversation.', grey, 'mm');
    else {
      const oy = (1 - q) * -20 * u;
      const a8 = Math.trunc(255 * clamp(q * 1.5)) / 255;
      alphaComposite(sheet, withAlpha(avatar(Math.trunc(46 * u)), a8), Math.trunc(26 * u), Math.trunc(100 * u + oy));
      f('uib', 19 * u).draw(d, 88 * u, 108 * u + oy, 'you', `rgba(245,245,245,${a8})`, 'lm');
      f('uim', 18 * u).draw(d, 88 * u + f('uib', 19 * u).getlength('you ') + 4 * u, 108 * u + oy, 'now', `rgba(160,160,166,${a8})`, 'lm');
      f('uib', 50 * u).draw(d, 86 * u, 128 * u + oy, word, `rgba(245,245,245,${a8})`);
      f('uim', 17 * u).draw(d, 88 * u, 196 * u + oy, 'Reply', `rgba(160,160,166,${a8})`, 'lm');
      if (hk > 0) {
        const hh = heart(30 * u * hk);
        alphaComposite(sheet, hh, Math.trunc(sw - 46 * u - hh.w / 2), Math.trunc(130 * u - hh.h / 2));
      }
      if (rk > 0) {
        const ra = Math.trunc(255 * clamp(rk * 1.5)) / 255;
        const ry = 226 * u + (1 - rk) * 16 * u;
        const rx = 88 * u;
        if (face) alphaComposite(sheet, withAlpha(face, ra), Math.trunc(rx), Math.trunc(ry));
        f('uib', 18 * u).draw(d, rx + 46 * u, ry + 8 * u, handle, `rgba(245,245,245,${ra})`, 'lm');
        f('uim', 16 * u).draw(d, rx + 46 * u + f('uib', 18 * u).getlength(handle) + 10 * u, ry + 8 * u, 'Author', `rgba(160,160,166,${ra})`, 'lm');
        f('uim', 22 * u).draw(d, rx + 46 * u, ry + 36 * u, reply, `rgba(245,245,245,${ra})`, 'lm');
        if (ck > 0) {
          const ct = textImg(chip, 19 * u, 'uib', [20, 20, 22]);
          const cp = rrect(ct.w + 10 * u, ct.h * 0.9, ct.h * 0.45, [255, 214, 10, 255]);
          alphaComposite(cp, ct, Math.trunc(5 * u), Math.trunc((cp.h - ct.h) / 2));
          const cw = Math.max(1, Math.trunc(cp.w * (0.6 + 0.4 * ck)));
          const chh = Math.max(1, Math.trunc(cp.h * (0.6 + 0.4 * ck)));
          sheet.g.drawImage(cp.c, Math.trunc(rx + 46 * u), Math.trunc(ry + 56 * u), cw, chh);
        }
      }
    }
    const ey = sh - 140 * u;
    rect(d, [26 * u, ey + 40 * u - Math.max(1, Math.trunc(2 * u)) / 2, sw - 26 * u, ey + 40 * u + Math.max(1, Math.trunc(2 * u)) / 2 - 1], [60, 60, 64, 255]);
    const iy = sh - 78 * u;
    alphaComposite(sheet, avatar(Math.trunc(48 * u)), Math.trunc(22 * u), Math.trunc(iy));
    roundedRect(d, [82 * u, iy, sw - 22 * u, iy + 48 * u], 24 * u, [54, 54, 58, 255]);
    if (typed) {
      f('uib', 26 * u).draw(d, 104 * u, iy + 24 * u, typed, white, 'lm');
      if (blink) {
        const tw = f('uib', 26 * u).getlength(typed);
        rect(d, [104 * u + tw + 3 * u, iy + 10 * u, 106 * u + tw + 3 * u, iy + 38 * u], [0, 149, 246, 255]);
      }
    } else f('uim', 20 * u).draw(d, 104 * u, iy + 24 * u, `Add a comment for ${handle}`, grey, 'lm');
    const postCol = pressed ? 'rgba(140,200,255,1)' : typed ? 'rgba(0,149,246,1)' : 'rgba(70,110,160,1)';
    f('uib', 23 * u).draw(d, sw - 44 * u, iy + 24 * u, 'Post', postCol, 'rm');
    sheetImg = shadowed(sheet, 22, 10, 120);
    st.set(`sheet:${sig}`, sheetImg);
  }
  const bottom = C.fy - C.fw * 0.5;
  const top = bottom - sheetImg.h;
  let s = 1.0;
  if (top < H * 0.02) s = Math.max(0.6, (bottom - H * 0.02) / sheetImg.h);
  const cy = bottom - (sheetImg.h * s) / 2 + 3 * u * Math.sin(lt * 3.2);
  C.place(sheetImg, (W / 2) * 0.5 + C.fx * 0.5, cy, s * (0.85 + 0.15 * easeBack(lt / 0.3)), 1.2, al * clamp(lt / 0.1), true);
}

function commentBar(C: Frame, e: Fx, st: State) {
  const { W, H } = C;
  const word = String(e.o.text ?? 'EFFECTS');
  const bw = Math.trunc(W * 0.9);
  const bh = Math.trunc(W * 0.11);
  const lt = C.lt;
  const slide = easeOut(lt / 0.3);
  const y = H * 0.8 + (1 - slide) * H * 0.25;
  const typeT = 0.35;
  const postT = 0.35 + 0.08 * word.length + 0.25;
  const typed = lt < postT ? word.slice(0, Math.trunc(clamp((lt - typeT) / (0.08 * word.length)) * word.length + 0.001)) : '';
  const blink = Math.trunc(lt * 4) % 2;
  const key = `bar:${typed}:${blink}:${lt < postT}`;
  let bar = st.get(key) as Img | undefined;
  if (!bar) {
    for (const k of [...st.keys()]) if (k.startsWith('bar:')) st.delete(k);
    const im = rrect(bw, bh, bh / 2, [255, 255, 255, 245]);
    const r = bh * 0.32;
    ellipse(im.g, [bh * 0.2, bh / 2 - r, bh * 0.2 + 2 * r, bh / 2 + r], [214, 41, 118, 255]);
    const f = F('ui', bh * 0.3);
    if (typed) f.draw(im.g, bh * 0.95, bh / 2, typed + (blink ? '|' : ''), css([...INK, 255]), 'lm');
    else if (lt < postT) f.draw(im.g, bh * 0.95, bh / 2, 'Add a comment...', 'rgb(150,150,150)', 'lm');
    f.draw(im.g, bw - bh * 0.4, bh / 2, 'Post', typed ? 'rgb(0,149,246)' : 'rgb(180,210,240)', 'rm');
    st.set(key, (bar = shadowed(im, 14, 6, 100)));
  }
  const al = clamp((e.d - lt) / 0.2);
  C.place(bar, W / 2, y, 1, 0, al, false, true);
  if (lt >= postT) {
    const k = easeBack((lt - postT) / 0.3);
    const hk = easeBack((lt - postT - 0.3) / 0.3);
    const bk = `bubble:${hk.toFixed(3)}`;
    let b = st.get(bk) as Img | undefined;
    if (!b) {
      for (const kk of [...st.keys()]) if (kk.startsWith('bubble:')) st.delete(kk);
      const bb = rrect(Math.trunc(W * 0.52), Math.trunc(bh * 0.85), bh * 0.3, [255, 255, 255, 240]);
      F('ui', bh * 0.2).draw(bb.g, bh * 0.3, bb.h * 0.32, 'you', 'rgb(120,120,120)', 'lm');
      F('ui', bh * 0.3).draw(bb.g, bh * 0.3, bb.h * 0.66, word, css([...INK, 255]), 'lm');
      if (hk > 0) {
        const hh = heart(bh * 0.4 * hk);
        alphaComposite(bb, hh, Math.trunc(bb.w - bh * 0.3 - hh.w), Math.trunc(bb.h / 2 - hh.h / 2));
      }
      st.set(bk, (b = shadowed(bb, 12, 5, 90)));
    }
    const inner = Math.trunc(W * 0.52);
    C.place(b, W * 0.07 + inner / 2, y - bh * 1.05, 0.7 + 0.3 * k, 0, al * clamp((lt - postT) / 0.1), false, true);
  }
}

register({
  name: 'comment-box',
  draw(C, e, st) {
    const people = parseComments(e.o.comments);
    if (people.length) return commentList(C, e, st, people);
    if (e.o.look === 'bar') commentBar(C, e, st);
    else commentSheet(C, e, st);
  },
});

// ---------- tap ----------
register({
  name: 'tap',
  draw(C, e, st) {
    const { W, H } = C;
    const at = 'at' in e.o ? num(e, 'at', 0) - e.start : e.d * 0.45;
    const bw = Math.trunc(W * 0.3);
    const bh = Math.trunc(W * 0.09);
    const x = clamp('x' in e.o ? num(e, 'x', 0.5) * W : C.fx + C.fw * 1.9, bw / 2 + 30, W - bw / 2 - 30);
    const y = clamp('y' in e.o ? num(e, 'y', 0.5) * H : C.fy + C.fw * 1.6, bh + 30, H - bh - 30);
    const lt = C.lt;
    const on = lt >= at;
    const key = `btn:${on}`;
    let im = st.get(key) as Img | undefined;
    if (!im) {
      const c = on ? rgb(e.o.color, [124, 92, 255]) : [0, 149, 246];
      const b = rrect(bw, bh, bh * 0.28, [c[0], c[1], c[2], 255]);
      F('ui', bh * 0.4).draw(b.g, bw / 2, bh / 2, on ? 'Following' : '+ Follow', 'rgb(255,255,255)', 'mm');
      st.set(key, (im = shadowed(b, 12, 6, 110)));
    }
    const pop = easeBack(lt / 0.3);
    let sq = 1.0;
    if (on) {
      const q = (lt - at) / 0.3;
      sq = q < 1 ? 1 - 0.12 * Math.sin(Math.PI * clamp(q)) : 1;
    }
    C.place(im, x, y, (0.6 + 0.4 * pop) * sq, 0, clamp(lt / 0.1) * clamp((e.d - lt) / 0.2), false, true);
    if (on && lt - at < 0.4) {
      const q = (lt - at) / 0.4;
      const r = Math.trunc(bh * (0.3 + 0.9 * q));
      const ring = new RImg(2 * r + 8, 2 * r + 8);
      ellipse(ring.g, [4, 4, 2 * r + 4, 2 * r + 4], null, [255, 255, 255, Math.trunc(220 * (1 - q))], 5);
      C.place(ring, x, y, 1, 0, 1, false, true, true);
    }
  },
});

// ---------- spotlight ----------
const SPOT = `
uniform sampler2D u_src;
uniform vec3 u_face;
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  // the engine evaluates the pool on a 1/4 grid (cell corners) and scales it up bilinearly: a 1.5 px shift
  vec2 p = v_px - 1.5;
  float d = pow((p.x - u_face.x) / (u_eng.x * 0.5), 2.0) + pow((p.y - (u_face.y + u_eng.y * 0.2)) / (u_eng.y * 0.46), 2.0);
  float pool = pow(clamp(1.0 - d, 0.0, 1.0), 1.6);
  float bright = 1.0 - u_k * (1.0 - (0.2 + 0.45 * pool));
  float m = matteAt(v_px);
  float f = bright + m * ((1.0 + 0.04 * u_k) - bright);
  o = vec4(s.rgb * f, s.a);
}`;

register({
  name: 'spotlight',
  supports: (o) => o.look !== 'sparkle',
  draw(C, e, st) {
    C.faceCam(1 + (num(e, 'push', 1.1) - 1) * easeInout(C.lt / e.d));
    const k = clamp(C.lt / 0.3) * clamp((e.d - C.lt) / 0.25);
    C.filter(C.gl.fx('spot', SPOT), { u_face: [C.fx, C.fy, C.fw], u_k: k }, true);
    if (e.o.text) {
      let im = st.get('w') as Img | undefined;
      if (!im) {
        const c = rgb(e.o.color, [...PEACH] as [number, number, number]);
        st.set('w', (im = fitText(String(e.o.text), C.W * 0.9, String(e.o.font ?? 'serif') as FontKind, 400, { fill: c, glow: [c, 26] })));
      }
      C.place(im, C.W / 2, C.fy - C.fw * 1.1, 1, 0, k, true);
    }
  },
});
