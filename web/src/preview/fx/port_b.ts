// Camera / frame-motion effects of vendor/fx.py: slow-push, locked-on, swipe, pause-point, match-cut, rabbit-hole,
// reel-frame, uninstall, over-the-shoulder-zoom (ported line by line; rasters cached per clip, per-frame work on the GPU).
import { clamp, col, easeBack, easeInout, easeOut, num, txt } from '../anim';
import type { Frame } from '../frame';
import { register } from '../frame';
import { F } from '../fonts';
import { Img as RImg, alphaComposite, blurImg, css, ellipse, line, polygon, rect, roundedRect, rrect, shadowed, textImg } from '../raster';
import { arrowPts } from './draw';
import { NpRandom, PyRandom } from '../pyrandom';
import { inv } from '../gl';
import { faceAt } from '../media';
import { rotMat } from './motion';
import { INK } from './util';

/** fx.vignette(c, strength): c.img *= 1 - strength * clip(((x - W/2) / .75W)^2 + ((y - H/2) / .7H)^2, 0, 1) */
const FXVIG = `uniform sampler2D u_src; uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 d = (v_px - u_eng * 0.5) / (u_eng * vec2(0.75, 0.7));
  o = vec4(s.rgb * (1.0 - u_k * clamp(dot(d, d), 0.0, 1.0)), s.a);
}`;

export function fxVignette(C: Frame, k: number) {
  if (k <= 0.001) return;
  C.filter(C.gl.fx('fxvig', FXVIG), { u_k: k });
}

// ---------- slow-push ----------
/** the room (outside the person matte) takes the blurred picture */
const ROOMBLUR = `uniform sampler2D u_src; uniform sampler2D u_bl;
void main() {
  vec4 s = texture(u_src, v_uv);
  float m = clamp(matteAt(v_px), 0.0, 1.0);
  o = vec4(mix(texture(u_bl, v_uv).rgb, s.rgb, m), s.a);
}`;

register({
  name: 'slow-push',
  draw(C, e) {
    const p = easeInout(C.lt / e.d);
    C.faceCam(1 + (num(e, 'zoom', 1.6) - 1) * p, 0.4);
    const s = C.W * num(e, 'blur', 0.006) * p;
    if (s > 0.6) {
      const bl = C.blurred(s, s > 6 ? 4 : 2);
      C.filter(C.gl.fx('roomblur', ROOMBLUR), { u_bl: bl.tex }, true);
      C.release(bl);
    }
    fxVignette(C, 0.25 * p);
  },
});

// ---------- locked-on ----------
/** one raster per key kept in the clip state (the last one only: sizes that animate do not pile up) */
function once<T>(st: Map<string, unknown>, slot: string, key: string, build: () => T): T {
  const c = st.get(slot) as { k: string; v: T } | undefined;
  if (c && c.k === key) return c.v;
  const v = build();
  st.set(slot, { k: key, v });
  return v;
}

register({
  name: 'locked-on',
  draw(C, e, st) {
    C.faceCam(1 + (num(e, 'zoom', 1.35) - 1) * easeOut(C.lt / 0.6));
    const snap = easeOut(C.lt / 0.22);
    const s = C.fw * 0.85 * (1 + 0.6 * (1 - snap));
    const al = clamp(C.lt / 0.12) * clamp((e.d - C.lt) / 0.2);
    const size = Math.trunc(2 * s + 40);
    const wd = Math.max(4, Math.trunc(C.W / 200));
    const L = Math.trunc(s * 0.32);
    const br = once(st, 'br', `${size}:${L}:${wd}`, () => {
      const im = new RImg(size, Math.trunc(size * 1.25));
      const [x0, y0, x1, y1] = [20, 20, size - 20, im.h - 20];
      for (const [px, py, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]])
        line(im.g, [[px, py + dy * L], [px, py], [px + dx * L, py]], [255, 255, 255, 255], wd, 'curve');
      return shadowed(im, 6, 2, 120);
    });
    C.place(br, C.fx, C.fy, 1, 0, al, false, false, true);
    const label = txt(e, 'text', 'LOCKED ON').toUpperCase();
    const pill = once(st, 'pill', `${label}:${C.W}`, () => {
      const tag = textImg(label, C.W * 0.022, 'mono', INK);
      const p = rrect(tag.w + 10, tag.h, tag.h / 2, [255, 255, 255, 235]);
      alphaComposite(p, tag, 5, 0);
      return p;
    });
    C.place(pill, C.fx, C.fy + s * 1.25 + pill.h, 1, 0, clamp((C.lt - 0.15) / 0.15) * al, false, true);
  },
});

// ---------- swipe ----------
/** fx.grade(img, kind) as GLSL (kind: 0 moody, 1 bw, 2 warm, 3 cool, 4 pop) */
export const FXGRADE = `
vec3 fxGrade(vec3 c, int kind) {
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  if (kind == 1) return vec3(clamp((lum - 0.5) * 1.25 + 0.5, 0.0, 1.0));
  if (kind == 2) return clamp(c * vec3(1.08, 1.0, 0.86) + 0.02, 0.0, 1.0);
  if (kind == 3) return clamp(c * vec3(0.9, 1.0, 1.1), 0.0, 1.0);
  if (kind == 4) return clamp((vec3(lum) + (c - lum) * 1.35 - 0.5) * 1.12 + 0.5, 0.0, 1.0);
  vec3 o = vec3(lum) + (c - lum) * 0.6;
  o = pow(clamp(o, 0.0, 1.0), vec3(1.3)) * 0.88;
  o = o + (1.0 - lum) * vec3(-0.03, 0.035, 0.065) + lum * vec3(0.05, 0.015, -0.04);
  return clamp((o - 0.42) * 1.12 + 0.42, 0.0, 1.0);
}`;
export const GRADE_KIND: Record<string, number> = { moody: 0, bw: 1, warm: 2, cool: 3, pop: 4 };

const SWIPE = `uniform sampler2D u_src; uniform float u_sp; uniform int i_kind;
${FXGRADE}
void main() {
  vec4 s = texture(u_src, v_uv);
  float ln = u_sp * u_eng.x + 0.22 * (v_px.y - u_eng.y * 0.5);
  float a = clamp((v_px.x - ln) / 3.0 + 0.5, 0.0, 1.0);
  vec3 c = mix(s.rgb, fxGrade(s.rgb, i_kind), a);
  float edge = clamp(1.0 - abs(v_px.x - ln) / 3.5, 0.0, 1.0);
  o = vec4(mix(c, vec3(1.0), edge), s.a);
}`;

register({
  name: 'swipe',
  draw(C, e, st) {
    const p = C.lt / e.d;
    const sp = p < 0.5 ? 1.05 - 0.95 * easeInout(p / 0.5) : 0.1 + 0.4 * easeInout((p - 0.5) / 0.4);
    C.filter(C.gl.fx('swipe', SWIPE), { u_sp: sp, i_kind: GRADE_KIND[txt(e, 'grade', 'moody')] ?? 0 });
    const hy = C.H * 0.62;
    const hx = sp * C.W + 0.22 * (hy - C.H / 2);
    const r = Math.trunc(C.W * 0.035);
    const knob = once(st, 'knob', `${r}`, () => {
      const h = new RImg(2 * r + 4, 2 * r + 4);
      ellipse(h.g, [2, 2, 2 * r + 2, 2 * r + 2], [255, 255, 255, 255]);
      F('mono', r * 0.7).draw(h.g, r + 2, r + 2, '< >', css([...INK, 255]), 'mm');
      return shadowed(h, 8, 4, 110);
    });
    C.place(knob, hx, hy);
    const pills = once(st, 'pills', `${C.W}`, () =>
      (['before', 'after'] as const).map((lab) => {
        const t = textImg(lab, C.W * 0.03, 'serif', INK);
        const pill = rrect(t.w + 16, t.h, t.h / 2, [255, 255, 255, 225]);
        alphaComposite(pill, t, 8, 0);
        return pill;
      }),
    );
    C.place(pills[0], C.W * 0.14, C.H * 0.88);
    C.place(pills[1], C.W * 0.86, C.H * 0.88);
  },
});

// ---------- pause-point ----------
const BWMIX = `uniform sampler2D u_src;
${FXGRADE}
void main() { vec4 s = texture(u_src, v_uv); o = vec4(s.rgb * 0.92 + fxGrade(s.rgb, 1) * 0.08, s.a); }`;

register({
  name: 'pause-point',
  // the engine freezes the picture, matte and face of the clip's first frame (with the effects before it in the
  // plan); the preview freezes that graded cut frame, its matte and its face (effects stacked under a pause-point on
  // its first frame are not frozen in)
  draw(C, e, st) {
    const { W, H } = C;
    const i0 = Math.ceil(e.start * C.fps - 1e-6);
    let f = st.get('face') as [number, number, number] | undefined;
    if (!f) st.set('face', (f = C.i === i0 ? [C.fx, C.fy, C.fw] : faceAt(C.S.meta, i0)));
    if (C.i !== i0) {
      const fr = C.S.cutFrame(i0);
      if (fr) {
        C.setPicture(fr);
        C.freezeMatte(i0, fr);
      } else C.S.pending('pause frame');
    }
    [C.fx, C.fy, C.fw] = f;
    C.faceCam(1 + 0.06 * easeOut(C.lt / e.d), 0.4);
    C.filter(C.gl.fx('bwmix', BWMIX), {});
    const colr = col(e, 'color', [255, 214, 10]);
    const icon = once(st, 'icon', `${W}x${H}`, () => {
      const im = new RImg(W * 0.2, H * 0.06 + W * 0.12);
      roundedRect(im.g, [W * 0.05, H * 0.06, W * 0.05 + W * 0.1, H * 0.06 + W * 0.1], 16, [0, 0, 0, 150]);
      for (const bx of [0.075, 0.11]) {
        // ImageDraw writes the bar's pixels (no blending over the dark square)
        const box: [number, number, number, number] = [W * bx, H * 0.06 + W * 0.025, W * (bx + 0.017), H * 0.06 + W * 0.075];
        const [x0, y0, x1, y1] = [Math.round(box[0]), Math.round(box[1]), Math.round(box[2]) + 1, Math.round(box[3]) + 1];
        im.g.clearRect(x0, y0, x1 - x0, y1 - y0);
        rect(im.g, box, [255, 255, 255, 230]);
      }
      return im;
    });
    C.comp(icon, 0, 0);
    const tx = W * num(e, 'label_x', 0.72);
    const ty = C.fy - C.fw * 2.2;
    const pts = arrowPts(tx - W * 0.05, ty + W * 0.06, C.fx + C.fw * 0.75, C.fy - C.fw * 0.35, 0.3);
    const k = easeOut((C.lt - 0.15) / 0.4);
    const wd = Math.max(6, Math.trunc(W / 140));
    if (k > 0) {
      const n = Math.max(2, Math.trunc(pts.length * clamp(k)));
      const head = k >= 0.99;
      const pad = Math.ceil(W * 0.04 + wd * 2);
      const xs = pts.map((q) => q[0]);
      const ys = pts.map((q) => q[1]);
      const bx = Math.floor(Math.min(...xs)) - pad;
      const by = Math.floor(Math.min(...ys)) - pad;
      const key = `${n}:${head}:${pts[0].map(Math.round)}:${pts[39].map(Math.round)}:${colr}`;
      const lay = once(st, 'arrow', key, () => {
        const im = new RImg(Math.max(...xs) - bx + pad, Math.max(...ys) - by + pad);
        const loc = pts.map(([x, y]) => [x - bx, y - by] as [number, number]);
        const ink: [number, number, number, number] = [colr[0], colr[1], colr[2], 255];
        line(im.g, loc.slice(0, n), ink, wd, 'curve');
        if (head) {
          const [[xa, ya], [xb, yb]] = [loc[loc.length - 4], loc[loc.length - 1]];
          const a = Math.atan2(yb - ya, xb - xa);
          const size = W * 0.04;
          for (const s of [2.6, -2.6]) line(im.g, [[xb, yb], [xb + size * Math.cos(a + s), yb + size * Math.sin(a + s)]], ink, wd, null);
        }
        return im;
      });
      C.comp(lay, bx, by, 1, false, false, undefined, true);
    }
    const label = txt(e, 'text', 'look here');
    const lab = once(st, 'lab', `${label}:${colr}:${W}`, () => textImg(label, W * 0.07, 'hand', colr, 0, [22, 22, 24], 6));
    C.place(lab, tx, ty - lab.h * 0.2, 0.7 + 0.3 * easeBack(C.lt / 0.3), -6, clamp(C.lt / 0.1), false, true);
  },
});

// ---------- match-cut ----------
const MATCH_TXT = (
  'one clip went in and every cut came back before lunch while editors once spent whole weeks rebuilding the same ' +
  'timeline by hand early users called it unsettling then impossible to ignore the dead air was gone the captions ' +
  'matched and the colour finally looked like the room it was shot in nobody opened an editing app all week'
).split(' ');

/** random.choice (Python 3: _randbelow via getrandbits) */
function choice<T>(r: PyRandom, seq: readonly T[]): T {
  const n = seq.length;
  const k = Math.max(1, Math.ceil(Math.log2(n + 1)));
  const g = r as unknown as { genrand(): number };
  let v = g.genrand() >>> (32 - k);
  while (v >= n) v = g.genrand() >>> (32 - k);
  return seq[v];
}

interface Page {
  sharp: RImg;
  blur: RImg;
}

/** fx.match_page: one article page with the key word in a box locked at (wx, wy); the radial blur/darkening is
 *  applied in the shader from a sharp and a (quarter-size) blurred copy */
function matchPage(W: number, H: number, word: string, red: readonly number[], j: number, wx: number, wy: number): Page {
  const rnd = new PyRandom(31 + j);
  const paper = ([[246, 243, 236], [236, 229, 212], [251, 251, 250], [241, 236, 228], [232, 232, 230], [248, 240, 228]] as const)[j % 6];
  const kind = (['serif', 'mont', 'ui', 'serif', 'anton', 'monts'] as const)[j % 6];
  const size = W * [0.085, 0.07, 0.072, 0.095, 0.08, 0.068][j % 6];
  const f = F(kind, size);
  const lh = size * 1.22;
  const im = new RImg(W, H);
  const g = im.g;
  g.fillStyle = css([...paper, 255]);
  g.fillRect(0, 0, W, H);
  const inkc = css([40, 38, 36, 255]);
  const asc = -f.getbbox('Ag')[1];
  const ww = f.getlength(word);
  const bx0 = wx - ww / 2;
  const run = (x: number, y: number, dir: number) => {
    while (dir > 0 ? x < W + size : x > -size * 6) {
      const w = choice(rnd, MATCH_TXT) + ' ';
      if (dir < 0) x -= f.getlength(w);
      f.draw(g, x, y, w, inkc);
      if (dir > 0) x += f.getlength(w);
    }
  };
  const off = rnd.uniform(0, size * 3);
  let y = wy - asc - lh * Math.ceil((wy - asc) / lh + 1);
  while (y < H + lh) {
    if (!(Math.abs(y - (wy - asc)) < 1)) run(-off - rnd.uniform(0, size * 4), y, 1);
    y += lh;
  }
  const ky = wy - asc;
  rect(g, [0, ky - lh * 0.1, W, ky + lh * 0.95], [...paper, 255]);
  run(bx0 - size * 0.45, ky, -1);
  run(bx0 + ww + size * 0.45, ky, 1);
  // blurred copy at 1/4 size (the paper colour under it keeps the borders from fading out)
  const q = 4;
  const blur = new RImg(W / q, H / q);
  blur.g.fillStyle = css([...paper, 255]);
  blur.g.fillRect(0, 0, blur.w, blur.h);
  blur.g.filter = `blur(${(W * 0.006) / q}px)`;
  blur.g.drawImage(im.c, 0, 0, blur.w, blur.h);
  blur.g.filter = 'none';
  // the word box goes on both copies (it is pasted after the blur in the engine)
  const bb = f.getbbox(word);
  const padx = size * 0.22;
  const pady = size * 0.12;
  const box = rrect(ww + 2 * padx, bb[3] - bb[1] + 2 * pady + size * 0.08, size * 0.08, [red[0], red[1], red[2], 255]);
  f.draw(box.g, padx, pady - bb[1], word, 'rgb(255,255,255)');
  const bxX = Math.trunc(bx0 - padx);
  const bxY = Math.trunc(wy - asc + bb[1] - pady);
  alphaComposite(im, box, bxX, bxY);
  blur.g.drawImage(box.c, bxX / q, bxY / q, box.w / q, box.h / q);
  return { sharp: im, blur };
}

const MATCH = `uniform sampler2D u_src; uniform sampler2D u_pg; uniform sampler2D u_pb; uniform vec2 u_w; uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec2 d = (v_px - u_w) / (u_eng * vec2(0.62, 0.32));
  float dd = clamp(dot(d, d) - 0.15, 0.0, 1.0);
  vec3 pg = mix(texture(u_pg, v_uv).rgb, texture(u_pb, v_uv).rgb, dd) * (1.0 - 0.18 * clamp(dd * 1.4, 0.0, 1.0));
  float m = clamp(matteAt(v_px), 0.0, 1.0);
  o = vec4(mix(s.rgb, mix(pg, s.rgb, m), u_k), s.a);
}`;

register({
  name: 'match-cut',
  draw(C, e, st) {
    const k = clamp(C.lt / 0.06) * clamp((e.d - C.lt) / 0.12);
    C.faceCam(1 + 0.06 * easeOut(C.lt / e.d), 0.44);
    // the export anchors the pages on the clip's first frame (face_cam is still at 1x there): so does the preview,
    // whichever frame it draws first
    let anchor = st.get('anchor') as [number, number] | undefined;
    if (!anchor) {
      const i0 = Math.ceil(e.start * C.fps - 1e-6);
      const [, fy, fw] = C.i === i0 ? [C.fx, C.fy, C.fw] : faceAt(C.S.meta, i0);
      st.set('anchor', (anchor = [C.W / 2, Math.max(C.H * 0.1, fy - fw * 1.55)]));
    }
    const durs = [0.15, 0.15, 0.17, 0.19, 0.22, 0.26, 0.3, 0.45];
    let t = C.lt;
    let j = 0;
    while (j < durs.length - 1 && t > durs[j]) {
      t -= durs[j];
      j += 1;
    }
    if (k <= 0) return;
    const word = txt(e, 'text', 'Studio');
    const red = col(e, 'color', [214, 40, 40]);
    const keyOf = (jj: number) => `pg${jj}:${word}:${red}:${anchor}:${C.W}`;
    const key = keyOf(j);
    let pg = st.get(key) as Page | undefined;
    const built = !pg;
    if (!pg) st.set(key, (pg = matchPage(C.W, C.H, word, red, j, anchor[0], anchor[1])));
    // the page is uploaded once (two full-frame textures, kept until the next page), not every frame
    const gl = C.gl;
    let tx = st.get('pgtex') as { key: string; a: WebGLTexture; b: WebGLTexture } | undefined;
    if (!tx || tx.key !== key) {
      const a = gl.upload(tx?.a ?? null, pg.sharp.c, { premultiply: true });
      const b = gl.upload(tx?.b ?? null, pg.blur.c, { premultiply: true });
      st.set('pgtex', (tx = { key, a, b }));
      st.set('pgtex:a', { tex3: a });
      st.set('pgtex:b', { tex3: b });
    }
    C.filter(gl.fx('matchcut', MATCH), { u_pg: tx.a, u_pb: tx.b, u_w: anchor, u_k: k }, true);
    // the next page is drawn on a frame that did not have to draw one, so a cut never pays for two
    if (!built && j + 1 < durs.length && !st.has(keyOf(j + 1))) st.set(keyOf(j + 1), matchPage(C.W, C.H, word, red, j + 1, anchor[0], anchor[1]));
  },
});

// ---------- rabbit-hole ----------
/** the frame pasted into itself up to 6 times, each level rotated and scaled about the face, with a white rim */
const RABBIT = `uniform sampler2D u_src; uniform mat3 u_invs[6]; uniform int i_n; uniform float u_k, u_t;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec3 c = s.rgb;
  for (int j = 0; j < 6; j++) {
    if (j >= i_n) break;
    vec2 q = (u_invs[j] * vec3(v_px, 1.0)).xy;
    // distance inside the source frame (source px), ~1 px soft like the bilinear warp of a ones mask
    float din = min(min(q.x, u_eng.x - q.x), min(q.y, u_eng.y - q.y));
    float sc = length(vec2(u_invs[j][0][0], u_invs[j][0][1]));
    float a = clamp(din / sc + 0.5, 0.0, 1.0) * u_k;
    if (a <= 0.0) continue;
    c = mix(c, texture(u_src, clamp(q, vec2(0.0), u_eng) / u_eng).rgb, a);
    float bd = clamp(din / sc + 0.5, 0.0, 1.0) * clamp((u_t - din) / sc + 0.5, 0.0, 1.0) * u_k;
    c = mix(c, vec3(1.0), bd);
  }
  float m = clamp(matteAt(v_px), 0.0, 1.0) * u_k;
  o = vec4(mix(c, s.rgb, m), s.a);
}`;

register({
  name: 'rabbit-hole',
  draw(C, e) {
    const k = easeOut(C.lt / 0.4) * clamp((e.d - C.lt) / 0.3);
    if (k <= 0) return;
    const r = num(e, 'ratio', 0.62);
    const z = (((C.lt * num(e, 'speed', 0.8)) % 1.0) + 1.0) % 1.0;
    const spin = num(e, 'spin', 10);
    const arr = new Float32Array(9 * 6);
    let n = 0;
    for (let lev = 1; lev < 7; lev++) {
      const s = r ** (lev - z * k);
      if (s < 0.03) break;
      const [a, b, c, d, ee, f] = inv(rotMat(C.fx, C.fy, (lev - z) * spin * k, s));
      arr.set([a, d, 0, b, ee, 0, c, f, 1], n * 9);
      n++;
    }
    const prog = C.gl.fx('rabbit', RABBIT);
    C.materialize();
    const g = C.gl.gl;
    g.useProgram(prog);
    g.uniformMatrix3fv(g.getUniformLocation(prog, 'u_invs'), false, arr);
    C.filter(prog, { i_n: n, u_k: k, u_t: Math.max(4, Math.trunc(C.W / 120)) }, true);
  },
});

// ---------- reel-frame ----------
function heartImg(size: number, color: readonly number[]): RImg {
  const s = Math.trunc(size);
  const im = new RImg(s, s);
  const pts: [number, number][] = [];
  for (let i = 0; i < 60; i++) {
    const t = (2 * Math.PI * i) / 59;
    pts.push([s / 2 + (s * 0.48 * (16 * Math.sin(t) ** 3)) / 16, s * 0.46 - (s * 0.46 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16]);
  }
  polygon(im.g, pts, [color[0], color[1], color[2], 255]);
  return im;
}

/** fx.reel_icons: like / comment / share column */
function reelIcons(size: number): RImg {
  const s = Math.trunc(size);
  const im = new RImg(s, Math.trunc(s * 3.6));
  const g = im.g;
  const w = Math.max(3, Math.trunc(s / 12));
  alphaComposite(im, heartImg(s * 0.8, [255, 255, 255]), Math.trunc(s * 0.1), 0);
  const f = F('ui', s * 0.24);
  f.draw(g, s / 2, s * 0.95, '26.9K', 'rgb(255,255,255)', 'mm');
  ellipse(g, [s * 0.15, s * 1.25, s * 0.85, s * 1.95], null, [255, 255, 255, 255], w);
  f.draw(g, s / 2, s * 2.15, '412', 'rgb(255,255,255)', 'mm');
  const pts: [number, number][] = [[s * 0.12, s * 2.75], [s * 0.9, s * 2.45], [s * 0.55, s * 3.25], [s * 0.45, s * 2.88]];
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x + 0.5, y + 0.5) : g.moveTo(x + 0.5, y + 0.5)));
  g.closePath();
  g.strokeStyle = 'rgb(255,255,255)';
  g.lineWidth = w;
  g.stroke();
  return im;
}

const REELFRAME = `uniform sampler2D u_src; uniform sampler2D u_bl; uniform vec4 u_box; uniform float u_r, u_dark;
void main() {
  vec3 bg = texture(u_bl, v_uv).rgb * (1.0 - u_dark);
  vec2 sz = u_box.zw;
  vec2 p = v_px - u_box.xy;
  float a = clamp(0.5 - sdRR(p - sz * 0.5, sz * 0.5, u_r), 0.0, 1.0);
  vec3 ins = texture(u_src, clamp(p / sz, 0.0, 1.0)).rgb;
  o = vec4(mix(bg, ins, a), 1.0);
}`;

register({
  name: 'reel-frame',
  draw(C, e, st) {
    const { W, H } = C;
    const k = easeOut(C.lt / 0.35) * clamp((e.d - C.lt) / 0.3);
    if (k <= 0) return;
    const s = 1 - 0.2 * k;
    const iw = Math.trunc(W * s);
    const ih = Math.trunc(H * s);
    const x0 = Math.trunc((W - iw) / 2);
    const y0 = Math.trunc((H - ih) * 0.42);
    // cv2: 1/16 area shrink + linear upscale + gaussian 12 px: about one gaussian of sigma ~14 px
    const bl = C.blurred(14, 8);
    C.filter(C.gl.fx('reelframe', REELFRAME), { u_bl: bl.tex, u_box: [x0, y0, iw, ih], u_r: W * 0.05 * k + 1, u_dark: 0.45 * k });
    C.release(bl);
    C.moveMatte([iw / W, 0, x0, 0, ih / H, y0]);
    C.fx = x0 + C.fx * s;
    C.fy = y0 + C.fy * s;
    C.fw *= s;
    const ic = once(st, 'ic', `${W}`, () => shadowed(reelIcons(W * 0.075), 6, 2, 120));
    C.comp(ic, x0 + iw - ic.w - W * 0.01, y0 + ih * 0.52, k);
    const handle = txt(e, 'text', '@your.handle');
    const hdl = once(st, 'hdl', `${handle}:${W}`, () => textImg(handle, W * 0.032, 'ui', [255, 255, 255], 0, [22, 22, 24], 4));
    C.comp(hdl, x0 + W * 0.03, y0 + ih - hdl.h - W * 0.04, k);
  },
});

// ---------- uninstall ----------
const GLITCH = `uniform sampler2D u_src; uniform vec3 u_bands[12]; uniform int i_n; uniform float u_sh;
void main() {
  vec2 p = floor(v_px) + 0.5;
  float off = 0.0;
  for (int j = 0; j < 12; j++) {
    if (j >= i_n) break;
    if (p.y >= u_bands[j].x && p.y < u_bands[j].x + u_bands[j].y) off += u_bands[j].z;
  }
  float x = p.x - off;
  float W = u_eng.x;
  float y = p.y / u_eng.y;
  float r = texture(u_src, vec2(mod(x - u_sh, W) / W, y)).r;
  float g = texture(u_src, vec2(mod(x, W) / W, y)).g;
  float b = texture(u_src, vec2(mod(x + u_sh, W) / W, y)).b;
  o = vec4(r, g, b, 1.0);
}`;

// cv2.resize INTER_AREA to u_n cells: each output texel is the mean of its block (k x k samples)
const AREA = `uniform sampler2D u_src; uniform vec2 u_n; uniform float u_k;
void main() {
  vec2 b = u_eng / u_n;
  vec2 c0 = floor(v_px / b) * b;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 48; i++) {
    if (float(i) >= u_k) break;
    for (int j = 0; j < 48; j++) {
      if (float(j) >= u_k) break;
      acc += texture(u_src, (c0 + (vec2(float(i), float(j)) + 0.5) * b / u_k) / u_eng).rgb;
    }
  }
  o = vec4(acc / (u_k * u_k), 1.0);
}`;

// INTER_NEAREST back to full size, darkened
const NEAREST = `uniform sampler2D u_small; uniform vec2 u_n; uniform float u_q;
void main() {
  ivec2 c = ivec2(min(floor(floor(v_px) * u_n / u_eng), u_n - 1.0));
  o = vec4(texelFetch(u_small, c, 0).rgb * (1.0 - 0.6 * u_q), 1.0);
}`;

register({
  name: 'uninstall',
  draw(C, e, st) {
    const { W, H } = C;
    const p = clamp(C.lt / e.d);
    const g = p ** 1.6;
    const rnd = new NpRandom(Math.trunc(C.t * 30));
    const sh = Math.trunc(g * W * 0.025);
    const nb = Math.min(12, Math.trunc(2 + g * 10));
    const bands = new Float32Array(12 * 3);
    for (let j = 0; j < nb; j++) {
      const y0 = Math.trunc(rnd.uniform(0, H));
      const hh = Math.trunc(rnd.uniform(8, 60));
      bands.set([y0, hh, Math.trunc(rnd.uniform(-1, 1) * g * W * 0.08)], j * 3);
    }
    const prog = C.gl.fx('uninstall', GLITCH);
    C.materialize();
    const gl = C.gl.gl;
    gl.useProgram(prog);
    gl.uniform3fv(gl.getUniformLocation(prog, 'u_bands'), bands);
    C.filter(prog, { i_n: nb, u_sh: sh });
    if (p > 0.82) {
      // shrink by f (INTER_AREA) and blow back up (INTER_NEAREST), darkened
      const q = (p - 0.82) / 0.18;
      const f = 1 + Math.trunc(q * 40);
      const n: [number, number] = [Math.max(1, Math.trunc(W / f)), Math.max(1, Math.trunc(H / f))];
      const src = C.materialize();
      const small = C.gl.target(n[0], n[1]);
      C.gl.bindTarget(small);
      C.gl.draw(C.gl.fx('uninstall-area', AREA), { u_src: src.tex, u_n: n, u_k: Math.min(48, Math.max(1, Math.ceil((f * C.rw) / W))) });
      const next = C.gl.target(C.rw, C.rh);
      C.gl.bindTarget(next);
      C.gl.draw(C.gl.fx('uninstall-nearest', NEAREST), { u_small: small.tex, u_n: n, u_q: q });
      C.release(small);
      C.swap(next);
    }
    // the card: shadowed base once, progress and text redrawn only when they change
    const bw = Math.trunc(W * 0.7);
    const bh = Math.trunc(W * 0.2);
    const base = once(st, 'base', `${W}`, () => shadowed(rrect(bw, bh, 22, [245, 245, 247, 240]), 16, 8, 120));
    const pad = Math.trunc(16 * 2 + 8);
    const ep = easeInout(p);
    const pw = Math.round(bw * 0.88 * Math.max(0.03, ep));
    const pct = Math.trunc(ep * 100);
    const label = txt(e, 'text', 'Uninstalling...');
    const card = once(st, 'card', `${W}:${pw}:${pct}:${label}`, () => {
      const im = new RImg(base.w, base.h);
      const d = im.g;
      d.drawImage(base.c, 0, 0);
      d.translate(pad, pad);
      F('ui', bh * 0.18).draw(d, bw * 0.06, bh * 0.28, label, css([...INK, 255]), 'lm');
      roundedRect(d, [bw * 0.06, bh * 0.56, bw * 0.94, bh * 0.7], 8, [215, 215, 220, 255]);
      roundedRect(d, [bw * 0.06, bh * 0.56, bw * 0.06 + pw, bh * 0.7], 8, [0, 122, 255, 255]);
      F('ui', bh * 0.13).draw(d, bw * 0.94, bh * 0.85, `${pct}%`, 'rgb(110,110,110)', 'rm');
      return im;
    });
    C.place(card, W / 2, H * 0.16, 0.8 + 0.2 * easeBack(C.lt / 0.3), 0, clamp(C.lt / 0.1), false, false, true);
  },
});

// ---------- over-the-shoulder-zoom ----------
/** fx.liquid_glass as a quad over the box: SDF edge refraction of the lightly blurred frame, tint, rim, fringe */
const LGLASS = `uniform sampler2D u_blur; uniform vec2 u_qsize; uniform float u_r, u_u;
void main() {
  vec2 xy = v_q * u_qsize;
  vec2 q = abs(xy - u_qsize * 0.5) - (u_qsize * 0.5 - u_r);
  float sdf = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_r;
  float d = max(-sdf, 0.0) / u_u;
  vec2 n = xy - u_qsize * 0.5;
  n /= length(n) + 1e-3;
  float k = (70.0 * exp(-d / 14.0) + 34.0 * exp(-d / 70.0) + 10.0 * exp(-d / 260.0)) * u_u;
  vec3 c;
  c.r = texture(u_blur, reflectPx(v_px + n * k * 1.10) / u_eng).r;
  c.g = texture(u_blur, reflectPx(v_px + n * k) / u_eng).g;
  c.b = texture(u_blur, reflectPx(v_px + n * k * 0.90) / u_eng).b;
  c = c * 0.86 + 0.06 * (1.0 - 0.30 * v_q.y) - 0.05;
  float spec = exp(-d / 5.0) * clamp(0.55 - 0.45 * (n.x * 0.6 + n.y * 0.8), 0.0, 1.0);
  c = clamp(c + spec * 0.85 + exp(-d / 30.0) * 0.10, 0.0, 1.0);
  float a = clamp(0.5 - sdf, 0.0, 1.0);
  o = vec4(c * a, a);
}`;

const KEEP = `uniform sampler2D u_src; uniform sampler2D u_me;
void main() {
  vec4 s = texture(u_src, v_uv);
  o = vec4(mix(s.rgb, texture(u_me, v_uv).rgb, clamp(matteAt(v_px), 0.0, 1.0)), s.a);
}`;

const GREEN = [34, 197, 94] as const;

function splitNum(s: string): [number, string, number] {
  const m = /^\s*([\d.,]+)\s*([\s\S]*)$/.exec(s);
  const n = m ? m[1].replace(/,/g, '') : '0';
  return [parseFloat(n) || 0, m ? m[2] : '', n.includes('.') ? n.split('.')[1].length : 0];
}

/** the graph layer of fx.glass_graph (text, grid, chart, soft halo) for a w x h card */
function graphLayer(w: number, h: number, prog: number, label: string, value: string, kind: string): RImg {
  const v = w / 1500;
  const o = 20;
  const W2 = Math.trunc(w) + 40;
  const H2 = Math.trunc(h) + 40;
  const lay = new RImg(W2, H2);
  const lab = F('uim', 44 * v);
  const big = F('uib', 170 * v);
  const [nm, suf, dec] = splitNum(value);
  const tx = `${(nm * easeOut(prog)).toFixed(dec)}${suf}`;
  const texts = (g: OffscreenCanvasRenderingContext2D, fl: string, fb: string) => {
    let xx = o + 64 * v;
    for (const ch of label.toUpperCase()) {
      lab.draw(g, xx, o + 64 * v, ch, fl);
      xx += lab.getlength(ch) + 9 * v;
    }
    big.draw(g, o + w - 70 * v - big.getlength(tx), o + 40 * v, tx, fb);
  };
  texts(lay.g, css([255, 255, 255, 235]), 'rgb(255,255,255)');
  const [gx0, gx1, gy0, gy1] = [o + 64 * v, o + w - 64 * v, o + 290 * v, o + h - 80 * v];
  for (let j = 0; j < 3; j++) line(lay.g, [[gx0, gy0 + ((gy1 - gy0) * j) / 2], [gx1, gy0 + ((gy1 - gy0) * j) / 2]], [255, 255, 255, 70], Math.max(1, Math.trunc(3 * v)), null);
  const halo = new RImg(W2, H2);
  texts(halo.g, css([0, 0, 0, 150]), css([0, 0, 0, 150]));
  const base = blurImg(halo, 10 * v, false);
  const chart = new RImg(W2, H2);
  const G = (a: number): [number, number, number, number] => [GREEN[0], GREEN[1], GREEN[2], a];
  if (kind === 'line') {
    const ys = [0.04, 0.07, 0.1, 0.16, 0.22, 0.35, 0.52, 0.74, 1.0];
    const n = Math.max(0.02, (ys.length - 1) * easeOut(prog));
    const pts: [number, number][] = [];
    for (let i = 0; i < Math.trunc(n) + 1; i++) {
      const t = Math.min(i, n);
      const i0 = Math.min(Math.trunc(t), ys.length - 2);
      const f = t - i0;
      const yv = ys[i0] + (ys[i0 + 1] - ys[i0]) * f;
      pts.push([gx0 + ((gx1 - gx0) * t) / (ys.length - 1), gy1 - (gy1 - gy0) * yv]);
    }
    if (pts.length > 1) {
      polygon(chart.g, [...pts, [pts[pts.length - 1][0], gy1], [pts[0][0], gy1]], G(70));
      const gl = new RImg(W2, H2);
      line(gl.g, pts, G(255), Math.trunc(60 * v), 'curve');
      chart.g.drawImage(blurImg(gl, 26 * v, false).c, 0, 0);
      line(chart.g, pts, G(255), Math.max(2, Math.trunc(20 * v)), 'curve');
      const [ex, ey] = pts[pts.length - 1];
      ellipse(chart.g, [ex - 30 * v, ey - 30 * v, ex + 30 * v, ey + 30 * v], G(90));
      ellipse(chart.g, [ex - 15 * v, ey - 15 * v, ex + 15 * v, ey + 15 * v], [235, 255, 240, 255]);
    }
  } else {
    const vals = [1.0, 0.71, 0.63, 0.42, 0.25, 0.2, 0.19];
    const bw = (gx1 - gx0) / vals.length;
    vals.forEach((val, i) => {
      const g = easeOut(clamp(prog * 1.6 - i * 0.1));
      const top = gy1 - (gy1 - gy0) * val * g;
      const bx = gx0 + i * bw + bw * 0.16;
      if (i === 0) {
        const gl = new RImg(W2, H2);
        roundedRect(gl.g, [bx, top, bx + bw * 0.68, gy1], Math.trunc(18 * v), G(230));
        chart.g.drawImage(blurImg(gl, 22 * v, false).c, 0, 0);
      }
      roundedRect(chart.g, [bx, top, bx + bw * 0.68, gy1], Math.trunc(18 * v), G(i === 0 ? 230 : 120));
    });
  }
  const out = new RImg(W2, H2);
  out.g.drawImage(base.c, 0, 0);
  out.g.drawImage(chart.c, 0, 0);
  out.g.drawImage(lay.c, 0, 0);
  return out;
}

function glassGraph(C: Frame, st: Map<string, unknown>, slot: string, cx: number, cy: number, k: number, prog: number, label: string, value: string, kind: string) {
  if (k <= 0) return;
  const u = C.W / 2160;
  const sc = 0.82 + 0.18 * easeBack(k);
  const w = 1760 * u * sc;
  const h = 1056 * u * sc;
  const lift = 40 * u * (1 - k);
  const x0 = cx - w / 2;
  const y0 = cy - h / 2 + lift;
  const [bx0, by0, bx1, by1] = [x0, y0, x0 + w, y0 + h].map(Math.round);
  if (bx1 - bx0 >= 8 && by1 - by0 >= 8) {
    // only the blur under the card, out to its furthest refraction, is read
    const reach = 126 * u + 4;
    const bl = C.blurred(7 * u, 2, undefined, [bx0 - reach, by0 - reach, bx1 + reach, by1 + reach]);
    const cur = C.materialize();
    C.gl.bindTarget(cur);
    C.gl.draw(C.gl.fx('lglass', LGLASS), { u_blur: bl.tex, u_qsize: [bx1 - bx0, by1 - by0], u_r: 72 * u, u_u: u, u_mGain: 0 }, [bx1 - bx0, 0, bx0, 0, by1 - by0, by0], undefined, 'over');
    C.release(bl);
  }
  const lay = once(st, slot, `${Math.trunc(w)}:${Math.trunc(h)}:${Math.round(prog * 400)}:${label}:${value}`, () => graphLayer(w, h, prog, label, value, kind));
  C.comp(lay, x0 - 20, y0 - 20, 1, false, false, undefined, true);
}

register({
  name: 'over-the-shoulder-zoom',
  draw(C, e, st) {
    const p = clamp(C.lt / e.d);
    const z0 = num(e, 'zoom', 2.0);
    const lx = C.fx - C.W * 0.17;
    const rx = C.fx + C.W * 0.19;
    const keys: [number, number, number, number][] = [[0, 1.0, C.fx, C.fy], [0.3, 1.04, C.fx, C.fy], [0.46, z0, lx, C.fy], [0.66, z0 + 0.04, lx, C.fy], [0.76, 1.05, C.fx, C.fy], [0.87, z0, rx, C.fy], [1.0, z0 + 0.04, rx, C.fy]];
    let [z, x, y] = [1, C.fx, C.fy];
    for (let j = 0; j < keys.length - 1; j++) {
      const [pa, za, xa, ya] = keys[j];
      const [pb, zb, xb, yb] = keys[j + 1];
      if (pa <= p && p <= pb) {
        const q = easeInout((p - pa) / (pb - pa));
        [z, x, y] = [za + (zb - za) * q, xa + (xb - xa) * q, ya + (yb - ya) * q];
        break;
      }
    }
    C.camera(z, x, y);
    const k1 = clamp((p - 0.42) / 0.065) * (1 - clamp((p - 0.66) / 0.055));
    const k2 = clamp((p - 0.84) / 0.065);
    if (k1 <= 0 && k2 <= 0) return;
    const me = C.snapshot();
    const [a, b] = [...(txt(e, 'text', '') || 'Views · this reel|Top reels · total').split('|'), ''].slice(0, 2);
    const [va, vb] = [...(txt(e, 'to', '') || '197K|672K').split('|'), ''].slice(0, 2);
    glassGraph(C, st, 'g1', C.W * 0.43, C.H * 0.255, k1, clamp((p - 0.45) / 0.17), a, va, 'line');
    glassGraph(C, st, 'g2', C.W * 0.57, C.H * 0.255, k2, clamp((p - 0.86) / 0.14), b, vb, 'bars');
    C.filter(C.gl.fx('keepme', KEEP), { u_me: me.tex }, true);
    C.release(me);
  },
});
