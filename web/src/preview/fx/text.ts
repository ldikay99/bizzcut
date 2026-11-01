// studio/motion.py: text (pop, typewriter, highlight, slide, reveal, bounce, glitch, fade; out fade/slide/pop/none;
// line boxes / pills; positions; behind) and lower-third (clean, bar, glass, bold).
import type { Fx } from '../anim';
import { clamp, col, easeBack, easeBounce, easeInout, easeOut, flag, num, txt } from '../anim';
import { F, type FontKind } from '../fonts';
import { paraDir } from '../textruns';
import type { Frame, State } from '../frame';
import type { Target } from '../gl';
import { register } from '../frame';
import type { Img, Word } from '../raster';
import { Img as RImg, resize, rrect, wordImg, alphaComposite, shadowed } from '../raster';
import { NpRandom } from '../pyrandom';
import { Block, INK, WHITE, fontOf, glassQuad, textAnchor } from './util';
import { spring } from './cine';

const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** Python len / s[:k] work on code points (an emoji is one, not two UTF-16 units) */
const cpLen = (s: string) => Array.from(s).length;
const cpSlice = (s: string, k: number) => Array.from(s).slice(0, k).join('');

function cps(e: Fx, b: Block): number {
  return num(e, 'cps', 0) || Math.max(12.0, b.lines.reduce((s, l) => s + cpLen(l[3]), 0) / Math.max(0.4, e.d * 0.6));
}

function lineImg(st: State, b: Block, li: number, which: 'im' | 'acc' = 'im'): [Img, number, number] {
  const key = `line:${li}:${which}`;
  let r = st.get(key) as [Img, number, number] | undefined;
  if (!r) {
    const [lx, ly, lw] = b.lines[li];
    const ws = b.words.filter((w) => w.line === li);
    const pads = ws.map((w) => (w[which] as Word).im.w);
    const cv = new RImg(Math.trunc(lw + Math.max(0, ...pads) + b.size), Math.trunc(b.lh + b.size));
    const o = Math.trunc(b.size * 0.5);
    for (const w of ws) {
      const { im, ox, oy } = w[which] as Word;
      alphaComposite(cv, im, Math.trunc(w.x - lx - ox + o), Math.trunc(o - oy));
    }
    r = [cv, lx - o, ly - o];
    st.set(key, r);
  }
  return r;
}

function blockImg(st: State, b: Block, which: 'im' | 'acc' = 'im'): [Img, number, number] {
  const key = `block:${which}`;
  let r = st.get(key) as [Img, number, number] | undefined;
  if (!r) {
    const o = Math.trunc(b.size * 0.5);
    const cv = new RImg(b.w + 2 * o + b.size, b.h + 2 * o);
    for (let li = 0; li < b.lines.length; li++) {
      const [im, x, y] = lineImg(st, b, li, which);
      alphaComposite(cv, im, Math.trunc(x + o), Math.trunc(y + o));
    }
    r = [cv, -o, -o];
    st.set(key, r);
  }
  return r;
}

// motion.glitch_rgba on the GPU: red from s px to the left, blue from s px to the right, alpha their max (straight
// RGBA like the uint8 layer), then each slice of rows rolled sideways (wrapping) in turn
const GL_SLICES = 8;
const GLITCH_RGBA = `uniform sampler2D u_src; uniform vec2 u_size; uniform float u_s; uniform vec3 u_sl[${GL_SLICES}]; uniform int i_n;
vec4 px(float x, float y) {
  vec4 c = texelFetch(u_src, ivec2(int(x), int(y)), 0);
  return vec4(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a);
}
void main() {
  vec2 p = floor(v_uv * u_size);
  float off = 0.0;
  for (int j = 0; j < ${GL_SLICES}; j++) {
    if (j >= i_n) break;
    if (p.y >= u_sl[j].x && p.y < u_sl[j].x + u_sl[j].y) off += u_sl[j].z;
  }
  float x = mod(p.x - off, u_size.x);
  vec4 g = px(x, p.y);
  vec4 l = x >= u_s ? px(x - u_s, p.y) : vec4(g.rgb, 0.0);
  vec4 r = x < u_size.x - u_s ? px(x + u_s, p.y) : vec4(g.rgb, 0.0);
  float a = max(g.a, max(l.a, r.a));
  vec3 c = vec3(x >= u_s ? l.r : g.r, g.g, x < u_size.x - u_s ? r.b : g.b);
  o = vec4(c * a, a);
}`;

function glitchRgba(C: Frame, arr: Img, s: number, sl: Float32Array, n: number): Target {
  const gl = C.gl;
  const src = C.S.texOf(arr);
  const prog = gl.fx('glitch-rgba', GLITCH_RGBA);
  gl.gl.useProgram(prog);
  gl.gl.uniform3fv(gl.gl.getUniformLocation(prog, 'u_sl'), sl);
  const t = gl.target(arr.w, arr.h);
  gl.bindTarget(t);
  gl.draw(prog, { u_src: src.tex, u_size: [arr.w, arr.h], u_s: s, i_n: n });
  return t;
}

function textBlock(C: Frame, e: Fx, st: State, b: Block, anim: string, out: string, bx: number, by: number, qOut: number, behind: boolean, guard: boolean, acc: readonly number[]) {
  const lt = C.lt;
  const S = b.size;
  const al = ['fade', 'slide', 'pop'].includes(out) ? qOut : 1.0;
  if (anim === 'typewriter') {
    const n = Math.trunc(lt * cps(e, b));
    let shown = 0;
    const f = F(b.kind, S);
    let caret: [number, number] | null = null;
    const total = b.lines.reduce((s, l) => s + cpLen(l[3]), 0);
    for (let li = 0; li < b.lines.length; li++) {
      const [lx, ly, lw, line] = b.lines[li];
      const k = Math.min(cpLen(line), Math.max(0, n - shown));
      shown += cpLen(line);
      if (k <= 0) break;
      const key = `tw:${li}:${k}`;
      let w = st.get(key) as Word | undefined;
      if (!w) {
        w = wordImg(cpSlice(line, k), S, b.kind, col(e, 'color', [...WHITE]), 0, INK, txt(e, 'bg', 'none') === 'none' ? Math.max(2, Math.trunc(S * 0.09)) : 0);
        st.set(key, w);
      }
      // right-to-left text is typed from the right (motion._text_block)
      const rtl = paraDir(line) === 'R';
      const tx = bx + lx + (rtl ? lw - f.getlength(cpSlice(line, k)) : 0);
      C.place(w.im, tx - w.ox + w.im.w / 2, by + ly - w.oy + w.im.h / 2, 1, 0, al, behind, guard);
      caret = [rtl ? tx - S * 0.06 - Math.max(3, Math.trunc(S * 0.07)) : tx + f.getlength(cpSlice(line, k)) + S * 0.06, by + ly];
    }
    if (caret && (Math.trunc(lt * 2.4) % 2 === 0 || n < total)) {
      const cw = Math.max(3, Math.trunc(S * 0.07));
      const key = `caret:${cw}`;
      let im = st.get(key) as Img | undefined;
      if (!im) st.set(key, (im = rrect(cw, b.asc * 1.05, cw / 2, [acc[0], acc[1], acc[2], 255])));
      C.place(im, caret[0] + cw / 2, caret[1] + b.asc * 0.55, 1, 0, al, behind, guard);
    }
    return;
  }
  if (anim === 'slide') {
    for (let li = 0; li < b.lines.length; li++) {
      const [im, x, y] = lineImg(st, b, li);
      const h = im.h;
      let k = easeOut((lt - 0.09 * li) / 0.42);
      if (out === 'slide') k = Math.min(k, easeInout(qOut));
      const dy = Math.trunc((1 - k) * h * 0.85);
      if (h - dy <= 0) continue;
      C.comp(im, bx + x, by + y + dy, out !== 'slide' ? al : 1.0, behind, guard, [0, 0, im.w, h - dy]);
    }
    return;
  }
  const [arr, x, y] = blockImg(st, b);
  if (anim === 'fade') {
    const k = easeOut(lt / 0.35);
    C.comp(arr, bx + x, by + y + (1 - k) * S * 0.25, k * al, behind, guard);
    return;
  }
  if (anim === 'reveal') {
    const w = arr.w;
    let p = easeInout((lt - 0.05) / 0.5);
    if (out !== 'none') p = Math.min(p, easeInout(qOut));
    const barW = Math.max(4, Math.trunc(S * 0.13));
    const xr = Math.trunc(w * p);
    if (xr > 0) C.comp(arr, bx + x, by + y, 1.0, behind, guard, [0, 0, xr, arr.h]);
    const grow = clamp(lt / 0.12) * (p < 0.999 ? 1 : clamp(1 - (lt - 0.55) / 0.15));
    if (grow > 0) {
      const bh = Math.trunc(b.h * 1.15 * grow) + 1;
      const X = Math.round(bx + x + xr - barW / 2);
      const Y = Math.round(by + b.h / 2 - bh / 2);
      C.quad(null, [barW, 0, X, 0, bh, Y], { color: [acc[0] / 255, acc[1] / 255, acc[2] / 255, 1], mode: behind ? 1 : guard ? 2 : 0 });
    }
    return;
  }
  if (anim === 'glitch') {
    // numpy's default_rng(round(t * 30) + 17), drawn in the engine's order: burst, glitch_rgba's slices, flicker, jitter
    const rng = new NpRandom(Math.round(C.t * 30) + 17);
    const burst = lt < 0.45 || rng.random() < 0.06;
    let amt = (1 - clamp(lt / 0.45)) * 0.9 + (burst && lt >= 0.45 ? 0.35 : 0);
    if (qOut < 1) amt = Math.max(amt, 1 - qOut);
    let layer: Img | Target = arr;
    if (amt > 0.02) {
      const sl = new Float32Array(GL_SLICES * 3);
      const n = Math.min(GL_SLICES, Math.trunc(1 + amt * 5));
      for (let k = 0; k < Math.trunc(1 + amt * 5); k++) {
        const y0 = Math.trunc(rng.uniform(0, arr.h));
        const hh = Math.trunc(rng.uniform(2, Math.max(3, arr.h * 0.18)));
        const off = Math.trunc(rng.uniform(-1, 1) * amt * arr.w * 0.08);
        if (k < n) sl.set([y0, hh, off], k * 3);
      }
      layer = glitchRgba(C, arr, Math.trunc(amt * Math.max(4, arr.w * 0.02)), sl, n);
    }
    const flick = amt < 0.3 || rng.random() > 0.25 ? 1.0 : 0.35;
    const dx = rng.uniform(-1, 1) * amt * S * 0.15;
    C.comp(layer, bx + x + dx, by + y, flick * (out !== 'glitch' ? al : 1), behind, guard);
    if (layer !== arr) C.release(layer as Target);
  }
}

register({
  name: 'text',
  draw(C, e, st) {
    const W = C.W;
    let lines = txt(e, 'text', 'Your title here').split('|').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) lines = [' '];
    if (flag(e, 'upper', false)) lines = lines.map((l) => l.toUpperCase());
    const kind = fontOf(e);
    const anim = txt(e, 'anim', 'pop');
    const out = txt(e, 'out', 'fade');
    const fill = col(e, 'color', [...WHITE]);
    const acc = col(e, 'accent', [255, 214, 10]);
    const bg = txt(e, 'bg', 'none');
    let b = st.get('blk') as Block | undefined;
    if (!b) {
      b = new Block(lines, Math.trunc(num(e, 'size', 0.095) * W), kind, W * 0.86, txt(e, 'align', 'center'), 1.16, txt(e, 'fit', 'shrink'));
      const sh = bg === 'box' || bg === 'pill' ? 0 : Math.max(2, Math.trunc(b.size * 0.13));
      const stroke = Math.max(0, Math.trunc(num(e, 'stroke', 0) * b.size));
      const hl = col(e, 'hl_text', [...INK]);
      const gl = Math.max(0, Math.min(1, num(e, 'glow', 0)));
      const glc = col(e, 'glow_color', [255, 214, 10]);
      for (const w of b.words) {
        w.im = wordImg(w.s, b.size, kind, fill, stroke, INK, sh, gl, glc);
        w.acc = wordImg(w.s, b.size, kind, anim === 'highlight' ? hl : acc, stroke, INK, anim === 'highlight' ? 0 : sh, anim === 'highlight' ? 0 : gl, glc);
      }
      st.set('blk', b);
    }
    const S = b.size;
    const [cx, cy] = textAnchor(C, e, b.w, b.h);
    const bx = cx - b.w / 2;
    const by = cy - b.h / 2;
    const behind = flag(e, 'behind', false);
    const guard = !behind;
    const lt = C.lt;
    const d = e.d;
    const n = b.words.length;
    const tOut = out !== 'none' ? num(e, 'out_time', 0.24) : 0;
    const qOut = tOut ? clamp((d - lt) / tOut) : 1.0;
    const times = txt(e, 'times', '').split('|').filter((t) => t.trim()).map((t) => Number(t) - e.start);
    const span = num(e, 'speed', 0) || Math.max(0.3, Math.min(d * 0.65, 0.32 * n));
    const starts = ['highlight', 'pop', 'bounce', 'spring'].includes(anim)
      ? [...times, ...Array.from({ length: Math.max(0, n - times.length) }, (_, k) => (span * (times.length + k)) / Math.max(1, n))]
      : new Array(n).fill(0);
    if (bg === 'box' || bg === 'pill') {
      const bgc = col(e, 'bg_color', same(fill, WHITE) ? [16, 16, 18] : [255, 255, 255]);
      const bga = num(e, 'bg_opacity', 0.92) * (((bgc as readonly number[])[3] ?? 255) / 255);
      const f = F(b.kind, S);
      const typed = anim === 'typewriter' ? Math.trunc(lt * cps(e, b)) : 0;
      b.lines.forEach(([lx, ly, lw, line], li) => {
        const ph = b!.bot - b!.top + S * 0.42;
        const r = bg === 'pill' ? ph / 2 : S * 0.18;
        let sx = 1.0;
        let pw: number;
        let k: number;
        if (anim === 'typewriter') {
          const nn = Math.min(cpLen(line), Math.max(0, typed - b!.lines.slice(0, li).reduce((s, l) => s + cpLen(l[3]), 0)));
          if (nn <= 0) return;
          pw = f.getlength(cpSlice(line, nn)) + S * 0.55;
          k = 1.0;
        } else {
          pw = lw + S * 0.55;
          const t0 = anim === 'slide' ? 0.09 * li : anim === 'pop' || anim === 'bounce' || anim === 'spring' ? starts[Math.min(starts.length - 1, b!.words.filter((w) => w.line < li).length)] : 0.04 * li;
          k = easeOut((lt - t0) / 0.25);
          if (anim === 'slide' || anim === 'pop' || anim === 'bounce' || anim === 'spring') sx = 0.6 + 0.4 * k;
        }
        k *= ['fade', 'slide', 'pop'].includes(out) ? qOut : 1;
        if (k <= 0) return;
        if (anim === 'reveal') pw = Math.max(ph, pw * easeInout((lt - 0.05) / 0.5));
        const key = `bg:${li}:${Math.trunc(pw)}:${Math.trunc(ph)}`;
        let im = st.get(key) as Img | undefined;
        if (!im) {
          if (st.size > 300) for (const kk of [...st.keys()]) if (kk.startsWith('bg:')) st.delete(kk);
          st.set(key, (im = rrect(pw, ph, r, [bgc[0], bgc[1], bgc[2], Math.trunc(255 * bga)])));
        }
        const x =
          anim === 'typewriter' && paraDir(line) === 'R'
            ? bx + lx + lw + S * 0.275 - pw / 2
            : anim === 'typewriter' || anim === 'reveal'
              ? bx + lx - S * 0.275 + pw / 2
              : bx + lx + lw / 2;
        if (sx < 1) {
          const rk = `bgs:${li}:${Math.trunc(pw)}:${Math.max(1, Math.trunc(im.w * sx))}`;
          let rs = st.get(rk) as Img | undefined;
          if (!rs) st.set(rk, (rs = resize(im, Math.max(1, Math.trunc(im.w * sx)), im.h)));
          im = rs;
        }
        C.place(im, x, by + ly + (b!.top + b!.bot) / 2 + S * 0.02, 1, 0, k, behind, guard);
      });
    }
    if (['reveal', 'glitch', 'fade', 'slide', 'typewriter'].includes(anim)) return textBlock(C, e, st, b, anim, out, bx, by, qOut, behind, guard, acc);
    let active = 0;
    for (let j = 0; j < n; j++) if (starts[j] <= lt) active = j;
    if (anim === 'highlight' && n) {
      const boxes = b.words.map((w) => b!.box(w));
      const j = active;
      const prev = Math.max(0, j - 1);
      const q = j ? easeOut((lt - starts[j]) / 0.12) : 1.0;
      const [x0, y0, x1, y1] = boxes[prev].map((p, k) => p + (boxes[j][k] - p) * q);
      const key = `hb:${Math.trunc(x1 - x0)}:${Math.trunc(y1 - y0)}`;
      let im = st.get(key) as Img | undefined;
      if (!im) st.set(key, (im = rrect(x1 - x0, y1 - y0, S * 0.16, [acc[0], acc[1], acc[2], 255])));
      if (lt >= starts[0] - 0.05) C.place(im, bx + (x0 + x1) / 2, by + (y0 + y1) / 2, 1, 0, easeOut((lt - starts[0] + 0.05) / 0.1) * qOut, behind, guard);
    }
    for (const w of b.words) {
      const j = w.i;
      const t0 = starts[j];
      const { im, ox, oy } = (anim === 'highlight' && j === active && lt >= t0 ? w.acc : w.im) as Word;
      let sc = 1.0;
      let dy = 0.0;
      let rot = 0.0;
      let al = 1.0;
      if (anim === 'pop') {
        if (lt < t0) continue;
        const k = (lt - t0) / 0.28;
        sc = 0.35 + 0.65 * easeBack(k);
        al = clamp(k * 3);
        rot = (1 - easeOut(k)) * (j % 2 ? -6 : 6);
      } else if (anim === 'spring') {
        // rises and settles on a damped spring (effects_cine.spring, 22% overshoot)
        if (lt < t0) continue;
        const k = spring((lt - t0) / 0.2, 0.22);
        sc = 0.55 + 0.45 * k;
        dy = (1 - k) * S * 0.55;
        al = clamp((lt - t0) / 0.07);
      } else if (anim === 'bounce') {
        if (lt < t0) continue;
        const k = clamp((lt - t0) / 0.5);
        dy = -(1 - easeBounce(k)) * S * 2.2;
        al = clamp(k * 5);
      } else if (anim === 'highlight') al = clamp(lt / 0.18);
      if (out === 'pop') sc *= 0.2 + 0.8 * easeOut(qOut);
      else if (out === 'slide') dy += (1 - easeInout(qOut)) * S * 0.8;
      al *= ['fade', 'slide', 'pop'].includes(out) ? qOut : 1;
      if (al <= 0) continue;
      C.place(im, bx + w.x - ox + im.w / 2, by + w.y - oy + im.h / 2 + dy, sc, rot, al, behind, guard);
    }
  },
});

// ---------- lower third ----------
/** motion._lt_fit: size of a name / role shrunk until it fits the frame with its bar, box or pill */
function ltFit(s: string, kind: FontKind, size: number, avail: number, style: string, isName: boolean, u: number): number {
  while (size > 12) {
    const f = F(kind, size);
    const bb = f.getbbox('Hg');
    const h = bb[3] - bb[1];
    const extra =
      style === 'clean' ? Math.max(4, Math.trunc(9 * u)) + 24 * u : style === 'bar' ? h * (isName ? 1.1 : 1.6) : style === 'glass' ? 84 * u : isName ? 0 : h * 1.6;
    if (f.getlength(s) + extra <= avail) break;
    size *= 0.94;
  }
  return size;
}

register({
  name: 'lower-third',
  draw(C, e, st) {
    const { W, H } = C;
    const u = W / 1080;
    const style = txt(e, 'style', 'clean');
    const lt = C.lt;
    let name = txt(e, 'name', 'Your Name');
    const role = txt(e, 'title', 'Creator · Studio');
    if (style === 'bold') name = name.toUpperCase();
    const acc = col(e, 'accent', [255, 214, 10]);
    const right = txt(e, 'side', 'left') === 'right';
    const kOut = easeInout(clamp((e.d - lt) / 0.35));
    const mx = W * 0.065;
    const yc = H * num(e, 'y', 0.8);
    const onAcc = acc[0] + acc[1] + acc[2] > 450 ? INK : WHITE;
    const [nk, ns0] = style === 'bold' ? (['anton', 0.085 * W] as const) : (['uib', 0.062 * W] as const);
    const rk = style === 'glass' ? 'uim' : 'uib';
    const ns = ltFit(name, nk, ns0, W - 2 * mx, style, true, u);
    const rs = ltFit(role, rk, 0.038 * W, W - 2 * mx, style, false, u);
    let L = st.get('lt') as [Word, Word] | undefined;
    if (!L) {
      const sh = style === 'clean' ? Math.trunc(5 * u) : 0;
      L = [
        wordImg(name, ns, nk, style === 'bar' ? onAcc : WHITE, 0, INK, sh),
        wordImg(role, rs, rk, style === 'bar' ? INK : style === 'bold' ? onAcc : [245, 245, 247], 0, INK, style === 'clean' ? Math.trunc(6 * u) : 0),
      ];
      st.set('lt', L);
    }
    const [ni, ri] = L;
    const fn = F(nk, ns);
    const fr = F(rk, rs);
    const bn = fn.getbbox('Hg');
    const br = fr.getbbox('Hg');
    const twN = fn.getlength(name);
    const twR = fr.getlength(role);
    const nh = bn[3] - bn[1];
    const rh = br[3] - br[1];
    const put = (w: Word, x: number, y: number, al = 1, clip: number | null = null) => {
      let xx = x - w.ox;
      const yy = y - w.oy;
      let crop: [number, number, number, number] = [0, 0, w.im.w, w.im.h];
      if (clip !== null) {
        if (!right) {
          const cut = Math.trunc(clip - xx);
          if (cut >= w.im.w) return;
          if (cut > 0) {
            crop = [cut, 0, w.im.w - cut, w.im.h];
            xx += cut;
          }
        } else {
          const keep = Math.trunc(clip - xx);
          if (keep <= 0) return;
          crop = [0, 0, Math.min(keep, w.im.w), w.im.h];
        }
      }
      C.comp(w.im, xx, yy, al, false, true, crop);
    };
    if (style === 'clean') {
      const gap = rh * 0.55;
      const barH = nh + gap + rh + 0.3 * nh;
      const bw = Math.max(4, Math.trunc(9 * u));
      const x0 = !right ? mx : W - mx - bw;
      const top = yc - barH / 2;
      const gk = easeOut(lt / 0.28) * kOut;
      if (gk > 0) {
        const h = Math.max(1, Math.trunc(barH * gk));
        C.quad(null, [bw, 0, Math.round(x0), 0, h, Math.round(top + (barH * (1 - gk)) / 2)], { color: [acc[0] / 255, acc[1] / 255, acc[2] / 255, 1], mode: 2 });
      }
      const tx = !right ? x0 + bw + 24 * u : x0 - 24 * u;
      const items: [Word, number, number, number, [number, number, number, number]][] = [
        [ni, twN, top + 0.12 * nh, 0.16, bn],
        [ri, twR, top + 0.12 * nh + nh + gap, 0.28, br],
      ];
      for (const [w, tw, y, t0, bb] of items) {
        const k = Math.min(easeOut((lt - t0) / 0.42), kOut);
        if (k <= 0) continue;
        const x = !right ? tx - (1 - k) * (tw + 40 * u) : tx - tw + (1 - k) * (tw + 40 * u);
        put(w, x, y - bb[1], 1.0, tx);
      }
      return;
    }
    if (style === 'bar') {
      const phN = nh * 1.75;
      const phR = rh * 2.1;
      const pwN = twN + nh * 1.1;
      const pwR = twR + rh * 1.6;
      const yN = yc - (phN + phR) / 2;
      const yR = yN + phN;
      const rows: [number, number, number, readonly number[], Word, number, [number, number, number, number], number][] = [
        [pwN, phN, yN, acc, ni, twN, bn, 0.0],
        [pwR, phR, yR, WHITE, ri, twR, br, 0.14],
      ];
      for (const [pw, ph, y, fillc, w, tw, bb, t0] of rows) {
        const k = Math.min(easeOut((lt - t0) / 0.38), kOut);
        if (k <= 0) continue;
        const key = `barbox:${Math.trunc(pw)}:${Math.trunc(ph)}:${fillc.join(',')}`;
        let box = st.get(key) as Img | undefined;
        if (!box) st.set(key, (box = rrect(pw, ph, 6 * u, [fillc[0], fillc[1], fillc[2], 255])));
        const wk = Math.max(1, Math.trunc(box.w * k));
        const x0 = !right ? mx : W - mx - pw;
        C.comp(box, !right ? x0 : x0 + pw - wk, y, 1, false, true, !right ? [0, 0, wk, box.h] : [box.w - wk, 0, wk, box.h]);
        if (k > 0.55) put(w, x0 + (pw - tw) / 2, y + (ph - (bb[3] - bb[1])) / 2 - bb[1], clamp((k - 0.55) / 0.3));
      }
      return;
    }
    if (style === 'glass') {
      const pad = 34 * u;
      const gap = rh * 0.6;
      const pw = Math.max(twN, twR) + 2 * pad + 16 * u;
      const ph = nh + gap + rh + 2 * pad;
      const x0 = !right ? mx : W - mx - pw;
      const k = Math.min(easeOut(lt / 0.4), kOut);
      if (k <= 0) return;
      const r = 28 * u;
      const pwi = Math.trunc(pw);
      const phi = Math.trunc(ph);
      // shadow + rim + accent bar + texts as one raster; the frosted body is drawn from the live frame
      let parts = st.get('glass') as { sh: Img; sp: number; fg: Img } | undefined;
      if (!parts) {
        const sp = Math.max(6, Math.trunc(phi / 5));
        const sh = new RImg(pwi + 2 * sp, phi + 2 * sp);
        sh.g.filter = `blur(${sp / 2.5}px)`;
        sh.g.fillStyle = 'rgba(0,0,0,0.41)';
        sh.g.beginPath();
        sh.g.roundRect(sp, sp + Math.trunc(sp / 3), pwi, phi, Math.trunc(r));
        sh.g.fill();
        const fg = new RImg(pwi, phi);
        fg.g.strokeStyle = 'rgba(255,255,255,0.43)';
        fg.g.lineWidth = Math.max(2, Math.trunc(W / 540));
        fg.g.beginPath();
        fg.g.roundRect(1 + fg.g.lineWidth / 2, 1 + fg.g.lineWidth / 2, pwi - 3 - fg.g.lineWidth + 1, phi - 3 - fg.g.lineWidth + 1, Math.trunc(r));
        fg.g.stroke();
        fg.g.fillStyle = `rgb(${acc[0]},${acc[1]},${acc[2]})`;
        fg.g.beginPath();
        fg.g.roundRect(pad * 0.55, pad, 6 * u + 1, ph - 2 * pad + 1, 3 * u);
        fg.g.fill();
        alphaComposite(fg, ni.im, Math.trunc(pad + 16 * u - ni.ox), Math.trunc(pad - bn[1] - ni.oy));
        alphaComposite(fg, ri.im, Math.trunc(pad + 16 * u - ri.ox), Math.trunc(pad + nh + gap - br[1] - ri.oy));
        parts = { sh, sp, fg };
        st.set('glass', parts);
      }
      const sc = 0.94 + 0.06 * k;
      const cy = yc + (1 - k) * 40 * u;
      const cx = x0 + pw / 2;
      C.place(parts.sh, cx, cy, sc, 0, k, false, true);
      const bl = C.blurred(4 * Math.max(1.5, ph / 4 / 10), 4);
      const w = pwi * sc;
      const h = phi * sc;
      glassQuad(C, bl.tex, [w, 0, cx - w / 2, 0, h, cy - h / 2], w, h, r * sc, (1 - 0.35) * (1 - 0.18), [(20 / 255) * 0.18, (20 / 255) * 0.18, (24 / 255) * 0.18], 0, k, 242 / 255);
      C.release(bl);
      C.place(parts.fg, cx, cy, sc, 0, k, false, true);
      return;
    }
    // bold: a huge name rises out of a mask, the role pops in an accent pill
    const k = Math.min(easeOut(lt / 0.45), kOut);
    const h = ni.im.h;
    const dy = Math.trunc((1 - k) * h * 0.8);
    const x = (!right ? mx : W - mx - twN) - ni.ox;
    const y = yc - nh - bn[1] - ni.oy;
    if (h - dy > 0) C.comp(ni.im, x, y + dy, 1, false, true, [0, 0, ni.im.w, h - dy]);
    const k2 = easeBack((lt - 0.25) / 0.35) * kOut;
    if (k2 > 0) {
      const pw = twR + rh * 1.6;
      const ph = rh * 2.0;
      const key = `pill:${Math.trunc(pw)}:${Math.trunc(ph)}`;
      let pl = st.get(key) as Img | undefined;
      if (!pl) {
        pl = rrect(pw, ph, ph / 2, [acc[0], acc[1], acc[2], 255]);
        alphaComposite(pl, ri.im, Math.trunc(rh * 0.8 - ri.ox), Math.trunc((ph - rh) / 2 - br[1] - ri.oy));
        st.set(key, pl);
      }
      C.place(pl, (!right ? mx : W - mx - pw) + pw / 2, yc + ph * 0.85, 0.6 + 0.4 * k2, 0, clamp(k2 * 2), false, true);
    }
  },
});

export { shadowed };
