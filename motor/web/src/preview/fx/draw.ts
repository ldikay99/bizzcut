// studio/motion.py hand-drawn graphics: sticker (Doodle set drawn with marker strokes - same wobble, pressure and
// seeds as the engine, Python's random reproduced), callout, highlight-box, progress-bar.
import type { Fx } from '../anim';
import { clamp, col, easeBack, easeBounce, easeInout, easeOut, flag, num, txt } from '../anim';
import type { FontKind } from '../fonts';
import { F } from '../fonts';
import type { Frame, State } from '../frame';
import { register } from '../frame';
import { PyRandom } from '../pyrandom';
import type { Img, RGBA } from '../raster';
import { Img as RImg, blurImg, css, ellipse, line, polygon, rrect, roundedRect, shadowed, textImg, wordImg, alphaComposite } from '../raster';
import { INK, WHITE, anchorPoint } from './util';

type P = [number, number];
const INKC = [28, 26, 30] as const;
const PAL: Record<string, readonly [number, number, number]> = {
  yellow: [255, 204, 38], red: [236, 66, 58], green: [56, 186, 92], blue: [64, 148, 255], orange: [255, 138, 36],
  cream: [251, 246, 234], grey: [178, 184, 194], wood: [196, 136, 74], gold: [247, 190, 52], cash: [110, 196, 120],
};

/** Python round(): half to even */
export function pyRound(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

const linspace = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => (n === 1 ? a : a + ((b - a) * i) / (n - 1)));

function interp(x: number, xp: number[], fp: number[]): number {
  if (x <= xp[0]) return fp[0];
  if (x >= xp[xp.length - 1]) return fp[fp.length - 1];
  let lo = 0;
  let hi = xp.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (xp[m] <= x) lo = m;
    else hi = m;
  }
  const d = xp[hi] - xp[lo];
  return d <= 0 ? fp[hi] : fp[lo] + ((fp[hi] - fp[lo]) * (x - xp[lo])) / d;
}

/** motion.resample: points evenly spaced along a polyline */
export function resample(pts: P[], step: number): P[] {
  if (pts.length < 2) return pts.map((p) => [Math.fround(p[0]), Math.fround(p[1])]);
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1];
  if (tot <= 0) return [pts[0]];
  const n = Math.max(2, Math.trunc(tot / Math.max(step, 0.5)) + 1);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return linspace(0, tot, n).map((t) => [interp(t, L, xs), interp(t, L, ys)]);
}

/** motion.wobble: a low-frequency sideways wobble so straight lines look drawn by hand */
export function wobble(pts: P[], amt: number, seed = 0, freq = 3.0): P[] {
  const Pp = pts.length > 1 ? resample(pts, Math.max(1.0, amt * 0.5)) : pts;
  if (Pp.length < 3 || amt <= 0) return Pp;
  const r = new PyRandom(seed);
  const ph = [r.uniform(0, 6.283), r.uniform(0, 6.283), r.uniform(0, 6.283)];
  const n = Pp.length;
  return Pp.map((p, i) => {
    const a = i === 0 ? Pp[1] : i === n - 1 ? Pp[n - 1] : Pp[i + 1];
    const b = i === 0 ? Pp[0] : i === n - 1 ? Pp[n - 2] : Pp[i - 1];
    const div = i === 0 || i === n - 1 ? 1 : 2;
    const dx = (a[0] - b[0]) / div;
    const dy = (a[1] - b[1]) / div;
    let nx = -dy;
    let ny = dx;
    const l = Math.max(Math.hypot(nx, ny), 1e-6);
    nx /= l;
    ny /= l;
    const t = n === 1 ? 0 : i / (n - 1);
    const off = amt * (0.6 * Math.sin(t * freq * 6.283 + ph[0]) + 0.3 * Math.sin(t * freq * 2.7 * 6.283 + ph[1]) + 0.1 * Math.sin(t * 17 + ph[2]));
    return [p[0] + nx * off, p[1] + ny * off];
  });
}

/** motion.marker: round dots along the path with pressure that swells and lifts, drawn up to frac of the length */
export function marker(g: OffscreenCanvasRenderingContext2D, pts: P[], width: number, color: RGBA, frac = 1.0, seed = 0, taper = true) {
  const Pp = resample(pts, Math.max(1.0, width * 0.22));
  const n = Pp.length;
  if (n === 0 || frac <= 0) return;
  const m = Math.max(1, pyRound(n * clamp(frac)));
  const r = new PyRandom(seed);
  const ph = r.uniform(0, 6.283);
  g.fillStyle = css(color);
  g.beginPath();
  for (let i = 0; i < m; i++) {
    const t = i / Math.max(1, n - 1);
    let w = width * (0.86 + 0.14 * Math.sin(t * 9 + ph));
    if (taper) w *= Math.min(1.0, 0.55 + (t / 0.12) * 0.45) * Math.min(1.0, 0.45 + ((1 - t) / 0.18) * 0.55);
    const rr = Math.max(0.6, w / 2);
    const [x, y] = Pp[i];
    // ImageDraw.ellipse([x - rr, y - rr, x + rr, y + rr]) on pixel centres
    const R = rr + 0.5;
    g.moveTo(x + 0.5 + R, y + 0.5);
    g.arc(x + 0.5, y + 0.5, R, 0, Math.PI * 2);
  }
  g.fill();
}

export function ring(cx: number, cy: number, rx: number, ry: number, turns = 1.0, a0 = -2.3, n = 90): P[] {
  return Array.from({ length: n + 1 }, (_, k) => [cx + rx * Math.cos(a0 + (6.283 * turns * k) / n), cy + ry * Math.sin(a0 + (6.283 * turns * k) / n)]);
}

function rrectPts(x0: number, y0: number, x1: number, y1: number, r: number, n = 8): P[] {
  const pts: P[] = [];
  for (const [cx, cy, a] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]] as const)
    for (let k = 0; k <= n; k++) pts.push([cx + r * Math.cos(((a + (90 * k) / n) * Math.PI) / 180), cy + r * Math.sin(((a + (90 * k) / n) * Math.PI) / 180)]);
  return [...pts, pts[0]];
}

type Op = ['fill', P[], readonly number[]] | ['stroke', P[], number, readonly number[], number] | ['text', string, number, number, number, readonly number[], FontKind];

class Doodle {
  ops: Op[] = [];
  fill(pts: P[], c: readonly number[]) {
    this.ops.push(['fill', pts, c]);
    return this;
  }
  stroke(pts: P[], w: number, c: readonly number[] = INKC, outline = 0) {
    this.ops.push(['stroke', pts, w, c, outline]);
    return this;
  }
  text(s: string, x: number, y: number, size: number, c: readonly number[] = INKC, kind: FontKind = 'hand') {
    this.ops.push(['text', s, x, y, size, c, kind]);
    return this;
  }

  /** RGBA image `size` px wide (drawn at 2x, then halved) */
  render(size: number, frac = 1.0, seed = 0, jitter = 1.0): Img {
    const S = Math.trunc(size * 2);
    const pad = Math.trunc(S * 0.08);
    const Cs = S + 2 * pad;
    const k = S;
    const X = (pts: P[]): P[] => pts.map(([x, y]) => [pad + x * k, pad + y * k]);
    const fills = new RImg(Cs, Cs);
    const lines = new RImg(Cs, Cs);
    const strokes = this.ops.filter((o) => o[0] === 'stroke') as Extract<Op, ['stroke', ...unknown[]]>[];
    const lens = strokes.map((o) => {
      let s = 0;
      for (let i = 1; i < o[1].length; i++) s += Math.hypot(o[1][i][0] - o[1][i - 1][0], o[1][i][1] - o[1][i - 1][1]);
      return s + 0.05;
    });
    const tot = lens.reduce((a, b) => a + b, 0);
    const fa = frac < 1 ? clamp((frac - 0.6) / 0.25) : 1.0;
    const mis = [S * 0.012, S * 0.018];
    let done = 0;
    let si = 0;
    this.ops.forEach((o, j) => {
      if (o[0] === 'fill' && fa > 0) {
        const pts = wobble(X(o[1]), S * 0.006 * jitter, seed + j);
        polygon(fills.g, pts.map(([x, y]) => [x + mis[0], y + mis[1]] as P), [o[2][0], o[2][1], o[2][2], 255]);
      } else if (o[0] === 'stroke') {
        const L = lens[si];
        const f = frac < 1 ? clamp((frac * tot - done) / L) : 1.0;
        done += L;
        si++;
        if (f <= 0) return;
        const amp = S * 0.008 * jitter * Math.min(1.0, L / 0.35);
        const pts = wobble(X(o[1]), amp, seed + 31 * j);
        const w = o[2] * S;
        if (o[4]) marker(lines.g, pts, w + o[4] * S, [INKC[0], INKC[1], INKC[2], 255], f, seed + j);
        marker(lines.g, pts, w, [o[3][0], o[3][1], o[3][2], 255], f, seed + j + 1);
      } else if (o[0] === 'text' && fa > 0) {
        const f = F(o[6], o[4] * S);
        f.draw(fills.g, pad + o[2] * k, pad + o[3] * k, o[1], css([...o[5], 255]), 'mm');
      }
    });
    if (fa > 0 && fa < 1) {
      // colour fills in like a marker: an opaque wipe from the bottom up
      const top = Cs * (1 - fa) * 1.1 - Cs * 0.05;
      const g = fills.g;
      g.save();
      g.globalCompositeOperation = 'destination-in';
      const grad = g.createLinearGradient(0, top, 0, top + Cs * 0.06);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,1)');
      g.fillStyle = grad;
      g.fillRect(0, 0, Cs, Cs);
      g.restore();
    }
    fills.g.drawImage(lines.c, 0, 0);
    const out = new RImg(Math.trunc(Cs / 2), Math.trunc(Cs / 2));
    out.g.imageSmoothingQuality = 'high';
    out.g.drawImage(fills.c, 0, 0, out.w, out.h);
    return out;
  }
}

const heartPts = (cx: number, cy: number, s: number, n = 60): P[] =>
  linspace(0, 6.283, n).map((t) => [cx + (s * 0.5 * (16 * Math.sin(t) ** 3)) / 16, cy - (s * 0.48 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16]);
function starPts(cx: number, cy: number, ro: number, ri: number, n = 5, rot = -90): P[] {
  const p: P[] = Array.from({ length: 2 * n }, (_, i) => {
    const r = i % 2 === 0 ? ro : ri;
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  return [...p, p[0]];
}
const sparklePts = (cx: number, cy: number, r: number, t = 0.16): P[] => [
  [cx, cy - r], [cx + r * t, cy - r * t], [cx + r, cy], [cx + r * t, cy + r * t], [cx, cy + r], [cx - r * t, cy + r * t], [cx - r, cy], [cx - r * t, cy - r * t], [cx, cy - r],
];

function doodle(name: string, color: readonly number[] | null, text = ''): Doodle {
  const acc = color;
  const D = new Doodle();
  const Pp = PAL;
  switch (name) {
    case 'check':
      D.stroke([[0.14, 0.55], [0.38, 0.8], [0.88, 0.18]], 0.11, acc ?? Pp.green);
      break;
    case 'cross':
      D.stroke([[0.18, 0.18], [0.82, 0.82]], 0.11, acc ?? Pp.red).stroke([[0.82, 0.2], [0.2, 0.8]], 0.11, acc ?? Pp.red);
      break;
    case 'arrow': {
      const pts = linspace(0, 1, 30).map((t) => [0.1 + 0.8 * t, 0.78 - 0.62 * t + 0.25 * Math.sin(t * 3.1)] as P);
      D.stroke(pts, 0.065, acc ?? Pp.yellow).stroke([[0.62, 0.12], [0.9, 0.16], [0.84, 0.44]], 0.065, acc ?? Pp.yellow);
      break;
    }
    case 'circle':
      D.stroke(ring(0.5, 0.5, 0.42, 0.34, 1.12), 0.06, acc ?? Pp.yellow);
      break;
    case 'underline':
      D.stroke(linspace(0, 1, 30).map((t) => [0.05 + 0.9 * t, 0.52 + 0.03 * Math.sin(t * 7)] as P), 0.07, acc ?? Pp.yellow);
      D.stroke(linspace(0, 1, 30).map((t) => [0.12 + 0.8 * t, 0.66 + 0.025 * Math.sin(t * 5 + 1)] as P), 0.05, acc ?? Pp.yellow);
      break;
    case 'scribble':
      D.stroke(linspace(0, 1, 120).map((t) => [0.08 + 0.84 * t + 0.07 * Math.sin(t * 24), 0.5 + 0.26 * Math.cos(t * 24) * (0.7 + 0.3 * Math.sin(t * 3))] as P), 0.05, acc ?? Pp.yellow);
      break;
    case 'pow':
      for (let k = 0; k < 10; k++) {
        const a = (k * 6.283) / 10 + 0.2;
        const r0 = 0.22 + 0.04 * (k % 2);
        const r1 = 0.46 - 0.06 * (k % 2);
        D.stroke([[0.5 + r0 * Math.cos(a), 0.5 + r0 * Math.sin(a)], [0.5 + r1 * Math.cos(a), 0.5 + r1 * Math.sin(a)]], 0.05, acc ?? Pp.yellow);
      }
      break;
    case 'star':
      D.fill(starPts(0.5, 0.53, 0.44, 0.19), acc ?? Pp.yellow).stroke(starPts(0.5, 0.53, 0.44, 0.19), 0.045);
      break;
    case 'sparkle':
      D.fill(sparklePts(0.4, 0.56, 0.36), acc ?? Pp.yellow).stroke(sparklePts(0.4, 0.56, 0.36), 0.04);
      D.fill(sparklePts(0.78, 0.22, 0.15), acc ?? Pp.yellow).stroke(sparklePts(0.78, 0.22, 0.15), 0.035);
      D.stroke([[0.78, 0.66], [0.86, 0.74]], 0.04).stroke([[0.86, 0.6], [0.94, 0.56]], 0.04);
      break;
    case 'heart':
      D.fill(heartPts(0.5, 0.48, 0.86), acc ?? Pp.red).stroke(heartPts(0.5, 0.48, 0.86), 0.045);
      break;
    case 'bubble': {
      const body = rrectPts(0.06, 0.12, 0.94, 0.7, 0.16);
      const tail: P[] = [[0.3, 0.68], [0.2, 0.9], [0.46, 0.69]];
      D.fill(body, Pp.cream).fill(tail, Pp.cream).stroke([...body.slice(0, -1), body[0]], 0.04).stroke(tail, 0.04);
      if (text) D.text(text, 0.5, 0.41, Math.min(0.2, 1.3 / Math.max(3, text.length)), INKC);
      break;
    }
    case 'hardhat': {
      const dome = linspace(0, Math.PI, 30).map((a) => [0.5 + 0.34 * Math.cos(a), 0.62 - 0.4 * Math.sin(a)] as P);
      const brim = rrectPts(0.06, 0.6, 0.94, 0.72, 0.05);
      D.fill([...dome, [0.16, 0.62]], Pp.yellow).fill(brim, [236, 172, 20]).stroke(dome, 0.045).stroke(brim, 0.045);
      D.stroke([[0.5, 0.24], [0.5, 0.6]], 0.035).stroke([[0.3, 0.42], [0.36, 0.3]], 0.03, [255, 250, 220]);
      break;
    }
    case 'calendar': {
      const body = rrectPts(0.1, 0.16, 0.9, 0.9, 0.08);
      const top = rrectPts(0.1, 0.16, 0.9, 0.36, 0.08);
      D.fill(body, Pp.cream).fill(top, Pp.red).stroke(body, 0.04).stroke([[0.1, 0.36], [0.9, 0.36]], 0.035);
      D.stroke([[0.32, 0.08], [0.32, 0.24]], 0.05).stroke([[0.68, 0.08], [0.68, 0.24]], 0.05);
      D.text(text || '15', 0.5, 0.62, 0.3, INKC);
      break;
    }
    case 'clock': {
      const rim = ring(0.5, 0.5, 0.4, 0.4, 1.0, -1.6, 60);
      D.fill(rim, Pp.cream).stroke(rim, 0.045);
      for (const a of [0, 1.571, 3.142, 4.712]) D.stroke([[0.5 + 0.3 * Math.cos(a), 0.5 + 0.3 * Math.sin(a)], [0.5 + 0.35 * Math.cos(a), 0.5 + 0.35 * Math.sin(a)]], 0.03);
      D.stroke([[0.5, 0.5], [0.5, 0.25]], 0.045).stroke([[0.5, 0.5], [0.68, 0.58]], 0.045, acc ?? Pp.red);
      break;
    }
    case 'coin': {
      const rim = ring(0.5, 0.5, 0.4, 0.4, 1.0, -1.6, 60);
      D.fill(rim, Pp.gold).stroke(rim, 0.045).stroke(ring(0.5, 0.5, 0.3, 0.3, 1.0, -1.6, 50), 0.025, [200, 140, 30]).text('$', 0.5, 0.52, 0.42, INKC);
      break;
    }
    case 'cash': {
      const bill = rrectPts(0.04, 0.24, 0.96, 0.76, 0.05);
      D.fill(bill, Pp.cash).stroke(bill, 0.04).stroke(ring(0.5, 0.5, 0.15, 0.17, 1.0, -1.6, 40), 0.03, [40, 120, 60]).text('$', 0.5, 0.51, 0.24, [30, 90, 45]);
      D.stroke([[0.12, 0.34], [0.2, 0.34]], 0.03, [40, 120, 60]).stroke([[0.8, 0.66], [0.88, 0.66]], 0.03, [40, 120, 60]);
      break;
    }
    case 'warning': {
      const tri: P[] = [[0.5, 0.1], [0.94, 0.86], [0.06, 0.86], [0.5, 0.1]];
      D.fill(tri, Pp.yellow).stroke(tri, 0.05).stroke([[0.5, 0.36], [0.5, 0.62]], 0.08).stroke([[0.5, 0.74], [0.5, 0.75]], 0.09);
      break;
    }
    case 'tools': {
      D.stroke([[0.2, 0.84], [0.62, 0.36]], 0.09, Pp.wood, 0.05);
      const head: P[] = [[0.5, 0.18], [0.78, 0.46], [0.88, 0.36], [0.6, 0.08]];
      D.fill([...head, head[0]], Pp.grey).stroke([...head, head[0]], 0.04);
      D.stroke([[0.8, 0.84], [0.42, 0.44]], 0.08, Pp.grey, 0.05);
      D.stroke(linspace(0.9, 5.4, 30).map((a) => [0.24 + 0.13 * Math.cos(a), 0.3 + 0.13 * Math.sin(a)] as P), 0.07, Pp.grey, 0.05);
      break;
    }
    case 'bulb': {
      const glass = linspace(2.4, 2.4 + 5.0, 40).map((a) => [0.5 + 0.27 * Math.cos(a), 0.42 + 0.27 * Math.sin(a)] as P);
      D.fill([...glass, [0.4, 0.74], [0.6, 0.74]], Pp.yellow).stroke(glass, 0.045);
      D.stroke([[0.4, 0.66], [0.4, 0.76]], 0.04).stroke([[0.6, 0.66], [0.6, 0.76]], 0.04);
      for (const y of [0.79, 0.86]) D.stroke([[0.41, y], [0.59, y]], 0.04, Pp.grey, 0.03);
      for (const a of [-2.6, -2.0, -1.57, -1.14, -0.54]) D.stroke([[0.5 + 0.34 * Math.cos(a), 0.42 + 0.34 * Math.sin(a)], [0.5 + 0.44 * Math.cos(a), 0.42 + 0.44 * Math.sin(a)]], 0.04, acc ?? Pp.orange);
      break;
    }
    case 'question':
      D.stroke([[0.32, 0.3], [0.38, 0.16], [0.56, 0.12], [0.68, 0.22], [0.66, 0.38], [0.52, 0.48], [0.5, 0.62]], 0.1, acc ?? Pp.red, 0.04).stroke([[0.5, 0.8], [0.5, 0.81]], 0.12, acc ?? Pp.red, 0.04);
      break;
    default:
      return doodle('star', color, text);
  }
  return D;
}

const LINE_DOODLES = new Set(['check', 'cross', 'arrow', 'circle', 'underline', 'scribble', 'pow']);
const doodleCache = new Map<string, Img>();

/** motion.doodle_img: illustrations get a white die-cut rim, line doodles a soft shadow */
export function doodleImg(name: string, size: number, frac = 1.0, color: readonly number[] | null = null, text = '', rim: boolean | null = null, seed = 0): Img {
  const r = rim === null ? !LINE_DOODLES.has(name) : rim;
  const key = `${name}|${Math.trunc(size)}|${color?.join(',') ?? ''}|${text}|${r}|${seed}`;
  if (frac >= 1) {
    const hit = doodleCache.get(key);
    if (hit) return hit;
  }
  let im = doodle(name, color, text).render(size, frac, seed);
  if (r) {
    const rk = Math.max(2, Math.trunc(size * 0.035));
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
  im = shadowed(im, Math.max(2, Math.trunc(size * 0.035)), Math.max(1, Math.trunc(size * 0.025)), r ? 120 : 150);
  if (frac >= 1) {
    if (doodleCache.size > 64) doodleCache.clear();
    doodleCache.set(key, im);
  }
  return im;
}

register({
  name: 'sticker',
  draw(C, e, st) {
    const W = C.W;
    const name = txt(e, 'icon', 'star');
    const size = num(e, 'size', 0.2) * W;
    const anim = txt(e, 'anim', 'draw');
    const acc = e.o.color !== null && e.o.color !== undefined && e.o.color !== '' ? col(e, 'color', [0, 0, 0]) : null;
    const label = txt(e, 'text', '');
    const rim = flag(e, 'outline', !LINE_DOODLES.has(name));
    const behind = flag(e, 'behind', false);
    const lt = C.lt;
    const [x, y] = anchorPoint(C, e);
    const rot0 = num(e, 'angle', -6);
    const kOut = clamp((e.d - lt) / 0.22);
    const boil = flag(e, 'boil', false);
    const seed = boil ? Math.trunc(C.t * 8) % 3 : 0;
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
        const im = doodleImg(name, Math.trunc(size * s * 0.5), 1.0, acc, label, rim);
        C.place(im, x + dx * size + Math.sin(q * 6 + r0) * size * 0.12, y - q * C.H * 0.32, 0.6 + 0.4 * easeBack(q / 0.2), r0 * (1 - q), clamp(q / 0.08) * clamp((1 - q) / 0.3) * kOut, behind, !behind);
      }
      return;
    }
    const tDraw = num(e, 'draw_time', 0.55);
    const frac = anim === 'draw' ? clamp(lt / tDraw) : 1.0;
    const im = doodleImg(name, Math.trunc(size), frac < 1 ? easeInout(frac) : 1.0, acc, label, rim, seed);
    let sc = 1.0;
    let rot = rot0;
    let dy = 0.0;
    const al = (anim === 'draw' ? 1.0 : clamp(lt / 0.06)) * kOut;
    if (anim === 'pop') {
      const k = lt / 0.32;
      sc = 0.2 + 0.8 * easeBack(k);
      rot = rot0 + (1 - easeOut(k)) * 20;
    } else if (anim === 'bounce') dy = -(1 - easeBounce(lt / 0.6)) * C.H * 0.12;
    else if (anim === 'wiggle') {
      sc = 0.3 + 0.7 * easeBack(lt / 0.25);
      rot = rot0 + 8 * Math.sin(lt * 30) * Math.exp(-Math.max(0, lt - 0.25) * 1.5);
    }
    if (['draw', 'pop', 'bounce', 'float'].includes(anim)) {
      dy += Math.sin(lt * 2.6) * size * 0.03;
      rot += 2.5 * Math.sin(lt * 1.9);
    }
    sc *= 0.6 + 0.4 * easeOut(kOut);
    C.place(im, x, y + dy, sc, rot, al, behind, !behind, frac < 1);
  },
});

// ---------- callout ----------
/** effects_pro.best_spot: the candidate centre where a w x h element is least covered by the person, clear of the
 *  face, the frame edges, the caption band and the top UI strip (matte and face of frame k0) */
export function bestSpot(C: Frame, k0: number, face: [number, number, number], w: number, h: number, cands: [number, number][], margin = 0.03): [number, number] {
  const { W, H } = C;
  let best = cands[0];
  let score = 1e9;
  for (const [x, y] of cands) {
    const x0 = Math.trunc(x - w / 2);
    const y0 = Math.trunc(y - h / 2);
    const x1 = Math.trunc(x + w / 2);
    const y1 = Math.trunc(y + h / 2);
    const out = Math.max(0, -x0) + Math.max(0, -y0) + Math.max(0, x1 - W) + Math.max(0, y1 - H);
    const cx0 = Math.max(0, x0);
    const cy0 = Math.max(0, y0);
    const cx1 = Math.min(W, x1);
    const cy1 = Math.min(H, y1);
    const cover = cx1 > cx0 && cy1 > cy0 ? (C.S.matteMean(k0, [cx0, cy0, cx1, cy1]) ?? 0) : 1.0;
    const dx = (x - face[0]) / (face[2] * 1.2 + w / 2);
    const dy = (y - face[1]) / (face[2] * 1.6 + h / 2);
    const fc = dx * dx + dy * dy < 1 ? 1.0 : 0.0;
    const edge = Math.min(x0, y0, W - x1, H - y1) < margin * W ? 1.0 : 0.0;
    const band = Math.max(0, Math.min(y1, H * 0.86) - Math.max(y0, H * 0.68)) / Math.max(h, 1);
    const ui = Math.max(0, Math.min(y1, H * 0.06) - Math.max(y0, 0)) / Math.max(h, 1);
    const s = cover * 3 + fc * 2 + (out / Math.max(w, h)) * 4 + edge * 0.3 + band * 2.5 + ui * 1.5;
    if (s < score) {
      best = [x, y];
      score = s;
    }
  }
  return best;
}

/** fx.arrow_pts: quadratic curve with a sideways bend */
export function arrowPts(x0: number, y0: number, x1: number, y1: number, bend = 0.25, n = 40): P[] {
  const mx = (x0 + x1) / 2 - (y1 - y0) * bend;
  const my = (y0 + y1) / 2 + (x1 - x0) * bend;
  return linspace(0, 1, n).map((t) => [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * mx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * my + t * t * y1]);
}

function ellipsePts(cx: number, cy: number, rx: number, ry: number, a0: number, frac: number, n = 90): P[] {
  const m = Math.max(2, Math.trunc(n * frac) + 2);
  return linspace(a0, a0 + 2 * Math.PI * frac, m).map((t) => [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
}

register({
  name: 'callout',
  draw(C, e, st) {
    const { W, H } = C;
    const u = W / 1080;
    const shape = txt(e, 'shape', 'circle');
    const style = txt(e, 'style', 'clean');
    const acc = col(e, 'color', [255, 214, 10]);
    const lw = Math.max(3, Math.trunc(num(e, 'width', 9) * u));
    const sz = num(e, 'size', 1.0);
    const lt = C.lt;
    let tx: number;
    let ty: number;
    let rx: number;
    let ry: number;
    if (txt(e, 'target', 'face') === 'point') [tx, ty, rx, ry] = [num(e, 'x', 0.5) * W, num(e, 'y', 0.5) * H, W * 0.09 * sz, W * 0.09 * sz];
    else [tx, ty, rx, ry] = [C.fx, C.fy - C.fw * 0.05, C.fw * 0.98 * sz, C.fw * 1.32 * sz];
    const kDraw = easeInout(lt / 0.5);
    const kOut = clamp((e.d - lt) / 0.22);
    const label = txt(e, 'text', 'this');
    let side = txt(e, 'label_side', 'auto');
    if (side === 'auto') side = tx < W / 2 ? 'right' : 'left';
    let lx = tx + (rx + W * 0.2) * (side === 'right' ? 1 : side === 'left' ? -1 : 0);
    let ly = ty - ry * (side === 'left' || side === 'right' ? 1.25 : 1.8);
    if (label && txt(e, 'label_side', 'auto') === 'auto') {
      // the label never sits behind the person: a spot picked once, on the clip's first frame (effects_pro.best_spot)
      let spot = st.get('spot') as [number, number] | undefined;
      if (!spot) {
        const m = C.S.meta;
        const k0 = Math.max(0, Math.min(m.n - 1, Math.round(e.start * C.fps)));
        const f0: [number, number, number] = [m.face[k0 * 3] * W, m.face[k0 * 3 + 1] * H, Math.max(m.face[k0 * 3 + 2] * W, W * 0.05)];
        let [tx0, ty0, rx0, ry0] = [tx, ty, rx, ry];
        if (txt(e, 'target', 'face') !== 'point') [tx0, ty0, rx0, ry0] = [f0[0], f0[1] - f0[2] * 0.05, f0[2] * 0.98 * sz, f0[2] * 1.32 * sz];
        const s0 = tx0 < W / 2 ? 'right' : 'left';
        const lx0 = tx0 + (rx0 + W * 0.2) * (s0 === 'right' ? 1 : -1);
        const ly0 = ty0 - ry0 * 1.25;
        const ew = label.length * 30 * u + 70 * u;
        const eh = 92 * u;
        const off = rx0 + W * 0.2;
        spot = bestSpot(C, k0, f0, ew, eh, [[lx0, ly0], [tx0 - off, ty0 - ry0 * 1.25], [tx0 + off, ty0 - ry0 * 1.25], [tx0, ty0 - ry0 * 1.8 - eh], [tx0, ty0 + ry0 * 1.6 + eh]]);
        if (!C.S.matteLoading(k0)) st.set('spot', spot);
      }
      [lx, ly] = spot;
      side = lx > tx + rx * 0.5 ? 'right' : lx < tx - rx * 0.5 ? 'left' : side;
    }
    lx = Math.min(W * 0.84, Math.max(W * 0.16, lx));
    ly = Math.max(H * 0.06, ly);
    const x0 = Math.trunc(Math.min(tx - rx, lx - W * 0.16) - 40 * u);
    const y0 = Math.trunc(Math.min(ty - ry, ly - 60 * u) - 40 * u);
    const x1 = Math.trunc(Math.max(tx + rx, lx + W * 0.16) + 40 * u);
    const y1 = Math.trunc(Math.max(ty + ry, ly + 60 * u) + 40 * u);
    const cw = x1 - x0;
    const ch = y1 - y0;
    if (cw < 8 || ch < 8) return;
    const kArrow = easeOut((lt - (shape !== 'arrow' ? 0.3 : 0.05)) / 0.35);
    const settled = kDraw >= 1 && kArrow >= 1 && (shape !== 'brackets' || lt >= 0.3);
    const key = `lay:${x0}:${y0}:${cw}:${ch}`;
    let lay = settled ? (st.get(key) as Img | undefined) : undefined;
    if (!lay) {
      lay = new RImg(cw, ch);
      const d = lay.g;
      const o = (p: P): P => [p[0] - x0, p[1] - y0];
      type S = P[] | { head: P[] };
      const strokes: S[] = [];
      if (shape === 'circle') {
        if (style === 'marker') strokes.push(ring(tx, ty, rx, ry, 1.12 * kDraw, -2.2, Math.max(2, Math.trunc(90 * kDraw))));
        else strokes.push(ellipsePts(tx, ty, rx, ry, -Math.PI / 2, kDraw));
      } else if (shape === 'box') {
        const pts: P[] = [[tx - rx, ty - ry], [tx + rx, ty - ry], [tx + rx, ty + ry], [tx - rx, ty + ry], [tx - rx, ty - ry]];
        const seg: P[] = [];
        const tot = 4 * kDraw;
        for (let j = 0; j < 4; j++) {
          if (tot <= j) break;
          const [a, b] = [pts[j], pts[j + 1]];
          const f = Math.min(1, tot - j);
          seg.push(a, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
        }
        strokes.push(seg);
      } else if (shape === 'underline') {
        strokes.push(linspace(0, kDraw, 30).map((q) => [tx - rx + 2 * rx * q, ty + ry * 0.55 + rx * 0.05 * Math.sin(q * 6)] as P));
      } else if (shape === 'brackets') {
        const L = Math.min(rx, ry) * 0.55 * (0.4 + 0.6 * easeOut(lt / 0.3));
        const s = 1 + 0.35 * (1 - easeOut(lt / 0.25));
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const px = tx + sx * rx * s;
          const py = ty + sy * ry * s;
          strokes.push([[px, py - sy * L], [px, py], [px - sx * L, py]]);
        }
      }
      const arrow = shape === 'arrow' || flag(e, 'arrow', shape === 'circle');
      if (arrow && kArrow > 0) {
        const ang = Math.atan2(ly - ty, lx - tx);
        const ex = tx + Math.cos(ang) * rx * 1.08;
        const ey = ty + Math.sin(ang) * ry * 1.08;
        const sx_ = lx - Math.cos(ang) * W * 0.05;
        const sy_ = ly - Math.sin(ang) * W * 0.05 + 30 * u;
        const pts = arrowPts(sx_, sy_, ex, ey, side === 'right' ? 0.22 : -0.22, 40);
        const n = Math.max(2, Math.trunc(pts.length * kArrow));
        strokes.push(pts.slice(0, n));
        if (kArrow >= 0.98) {
          const [xa, ya] = pts[pts.length - 5];
          const [xb, yb] = pts[pts.length - 1];
          const a = Math.atan2(yb - ya, xb - xa);
          const hs = 30 * u * (style === 'clean' ? 1.2 : 1);
          strokes.push({ head: [[xb + 4 * u * Math.cos(a), yb + 4 * u * Math.sin(a)], [xb - hs * Math.cos(a - 0.45), yb - hs * Math.sin(a - 0.45)], [xb - hs * Math.cos(a + 0.45), yb - hs * Math.sin(a + 0.45)]] });
        }
      }
      const A: RGBA = [acc[0], acc[1], acc[2], 255];
      if (style === 'clean') {
        for (const s of strokes) {
          if ('head' in s) polygon(d, s.head.map((p) => [o(p)[0] + 2 * u, o(p)[1] + 3 * u] as P), [0, 0, 0, 90]);
          else if (s.length > 1) line(d, s.map((p) => [o(p)[0] + 2 * u, o(p)[1] + 3 * u] as P), [0, 0, 0, 90], lw + Math.trunc(5 * u));
        }
      }
      strokes.forEach((s, j) => {
        if (style === 'marker') {
          if ('head' in s) {
            const [tip, b1, b2] = s.head;
            for (const bb of [b1, b2]) marker(d, [o(bb), o(tip)], lw * 1.2, A, 1.0, 11 + j);
          } else if (s.length > 1) marker(d, wobble(s.map(o), lw * 0.5, 3 + j), lw * 1.3, A, 1.0, 7 + j);
          return;
        }
        if ('head' in s) polygon(d, s.head.map(o), A);
        else if (s.length > 1) {
          line(d, s.map(o), A, lw);
          for (const p of [s[0], s[s.length - 1]]) {
            const r_ = lw / 2;
            ellipse(d, [o(p)[0] - r_, o(p)[1] - r_, o(p)[0] + r_, o(p)[1] + r_], A);
          }
        }
      });
      if (settled) st.set(key, lay);
    }
    C.comp(lay, x0, y0, kOut, false, false, undefined, !settled);
    const kl = easeBack((lt - 0.35) / 0.3);
    if (label && kl > 0) {
      const lk = `lab:${style}`;
      let im = st.get(lk) as Img | undefined;
      if (!im) {
        if (style === 'marker') im = textImg(label, 84 * u, 'hand', acc, 0, [22, 22, 24], 6);
        else {
          const t = wordImg(label, 52 * u, 'uib', acc[0] + acc[1] + acc[2] > 450 ? INK : WHITE);
          const ph = 88 * u;
          const p = rrect(t.im.w + 28 * u, ph, ph / 2, [acc[0], acc[1], acc[2], 255]);
          alphaComposite(p, t.im, Math.trunc(14 * u), Math.trunc((ph - t.im.h) / 2 + 2 * u));
          im = shadowed(p, Math.trunc(10 * u), Math.trunc(4 * u), 100);
        }
        st.set(lk, im);
      }
      C.place(im, lx, ly, 0.6 + 0.4 * kl, style === 'marker' ? -4 : 0, clamp(kl * 2) * kOut, false, true);
    }
  },
});

// ---------- highlight box ----------
const HB = `
uniform sampler2D u_src;
uniform vec4 u_box;     // x0 y0 x1 y1 (engine px)
uniform float u_r, u_feather, u_dim;
uniform int i_marker;
uniform vec4 u_mk;      // marker rect x0 y0 xe y1
uniform vec3 u_mul;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec3 c = s.rgb;
  if (u_dim > 0.0) {
    vec2 ctr = (u_box.xy + u_box.zw) * 0.5, hs = (u_box.zw - u_box.xy) * 0.5;
    float d = sdRR(v_px - ctr, hs, u_r) / 4.0;
    float m = clamp(0.5 - d / max(0.5, u_feather / 4.0), 0.0, 1.0);
    c *= u_dim * m + (1.0 - u_dim);
  }
  if (i_marker == 1 && v_px.x >= u_mk.x && v_px.x < u_mk.z && v_px.y >= u_mk.y && v_px.y < u_mk.w) c *= u_mul;
  o = vec4(c, s.a);
}`;

register({
  name: 'highlight-box',
  draw(C, e, st) {
    const { W, H } = C;
    const u = W / 1080;
    const lt = C.lt;
    const style = txt(e, 'style', 'spotlight');
    const acc = col(e, 'color', [255, 214, 10]);
    const bx = num(e, 'x', 0.08);
    const by = num(e, 'y', 0.38);
    const bw = num(e, 'w', 0.84);
    const bh = num(e, 'h', 0.14);
    const k = easeOut(lt / 0.35) * clamp((e.d - lt) / 0.3);
    const z = num(e, 'zoom', 1.0);
    let x0: number;
    let y0: number;
    let x1: number;
    let y1: number;
    if (z > 1.01) {
      const zk = 1 + (z - 1) * easeInout(lt / 0.6) * easeInout((e.d - lt) / 0.45);
      C.camera(zk, (bx + bw / 2) * W, (by + bh / 2) * H);
      const zz = Math.min(zk, 2.0);
      const cw = W / zz;
      const chh = H / zz;
      const ox = clamp((bx + bw / 2) * W - cw / 2, 0, W - cw);
      const oy = clamp((by + bh / 2) * H - chh / 2, 0, H - chh);
      x0 = (bx * W - ox) * zz;
      y0 = (by * H - oy) * zz;
      x1 = x0 + bw * W * zz;
      y1 = y0 + bh * H * zz;
    } else [x0, y0, x1, y1] = [bx * W, by * H, (bx + bw) * W, (by + bh) * H];
    const pad = num(e, 'pad', 12) * u;
    x0 -= pad;
    y0 -= pad;
    x1 += pad;
    y1 += pad;
    const r = num(e, 'radius', 22) * u;
    const dim = style === 'spotlight' && k > 0 ? num(e, 'dim', 0.62) * k : 0;
    let marker = 0;
    let mk = [0, 0, 0, 0];
    if (style === 'marker') {
      const p = easeInout((lt - 0.05) / 0.45) * (lt < e.d - 0.3 ? 1 : clamp((e.d - lt) / 0.3));
      const xe = Math.min(W, Math.trunc(x0 + (x1 - x0) * p));
      const ya = Math.trunc(Math.max(0, y0));
      const yb = Math.trunc(Math.min(H, y1));
      const xa = Math.trunc(Math.max(0, x0));
      if (xe > xa && yb > ya) {
        marker = 1;
        mk = [xa, ya, xe, yb];
      }
    }
    if (dim > 0 || marker) {
      const m_ = acc.map((v) => 1 - (1 - v / 255) * 0.85);
      // the engine builds the spotlight mask on integer box corners
      C.filter(C.gl.fx('hbox', HB), { u_box: [Math.trunc(x0), Math.trunc(y0), Math.trunc(x1), Math.trunc(y1)], u_r: r, u_feather: 6 * u, u_dim: dim, i_marker: marker, u_mk: mk, u_mul: m_ });
    }
    if ((style === 'outline' || style === 'spotlight') && k > 0) {
      const p = easeInout((lt - (style === 'spotlight' ? 0.1 : 0)) / 0.5);
      if (p > 0) {
        const q = p < 1 ? Math.round(p * 100) / 100 : 1;
        const key = `ol:${Math.trunc(x1 - x0)}:${Math.trunc(y1 - y0)}:${q}`;
        let ol = st.get(key) as [Img, number] | undefined;
        if (!ol) {
          for (const kk of [...st.keys()]) if (kk.startsWith('ol:') && !kk.endsWith(':1')) st.delete(kk);
          const m = Math.trunc(20 * u);
          const w_ = Math.trunc(x1 - x0) + 2 * m;
          const h_ = Math.trunc(y1 - y0) + 2 * m;
          const lay = new RImg(w_, h_);
          const lw = Math.max(3, Math.trunc(num(e, 'width', 6) * u));
          const A: RGBA = [acc[0], acc[1], acc[2], 255];
          if (q >= 1) roundedRect(lay.g, [m, m, w_ - m, h_ - m], r, null, A, lw);
          else {
            const per: P[] = [[m + r, m], [w_ - m - r, m], [w_ - m, m + r], [w_ - m, h_ - m - r], [w_ - m - r, h_ - m], [m + r, h_ - m], [m, h_ - m - r], [m, m + r], [m + r, m]];
            const L = per.slice(1).map((b, i) => Math.hypot(b[0] - per[i][0], b[1] - per[i][1]));
            let tot = L.reduce((a, b) => a + b, 0) * q;
            const pts: P[] = [per[0]];
            for (let i = 0; i < L.length; i++) {
              if (tot <= 0) break;
              const f = Math.min(1, tot / Math.max(L[i], 1e-3));
              pts.push([per[i][0] + (per[i + 1][0] - per[i][0]) * f, per[i][1] + (per[i + 1][1] - per[i][1]) * f]);
              tot -= L[i];
            }
            line(lay.g, pts, A, lw);
          }
          const glow = blurImg(lay, 8 * u);
          const out = glow === lay ? lay : glow;
          out.g.drawImage(lay.c, 0, 0);
          ol = [out, m];
          st.set(key, ol);
        }
        C.comp(ol[0], x0 - ol[1], y0 - ol[1], k);
      }
    }
    const lab = txt(e, 'text', '');
    if (lab) {
      const kl = easeBack((lt - 0.35) / 0.3);
      if (kl > 0) {
        let lb = st.get('lab') as Img | undefined;
        if (!lb) {
          const t = wordImg(lab, 46 * u, 'uib', acc[0] + acc[1] + acc[2] > 450 ? INK : WHITE);
          const ph = 78 * u;
          const pl = rrect(t.im.w + 20 * u, ph, ph / 2, [acc[0], acc[1], acc[2], 255]);
          alphaComposite(pl, t.im, Math.trunc(10 * u), Math.trunc((ph - t.im.h) / 2 + 2 * u));
          st.set('lab', (lb = shadowed(pl, Math.trunc(8 * u), Math.trunc(3 * u), 100)));
        }
        const ly = y0 > lb.h ? y0 - lb.h * 0.45 : y1 + lb.h * 0.45;
        C.place(lb, Math.min(W - lb.w / 2, Math.max(lb.w / 2, x0 + lb.w / 2)), ly, 0.6 + 0.4 * kl, 0, clamp(kl * 2) * k);
      }
    }
  },
});

// ---------- progress bar ----------
register({
  name: 'progress-bar',
  draw(C, e, st) {
    const { W, H } = C;
    const u = W / 1080;
    const set = (k: string) => e.o[k] !== null && e.o[k] !== undefined && e.o[k] !== '';
    const t0 = set('from') ? num(e, 'from', e.start) : e.start;
    const t1 = set('to') ? num(e, 'to', e.end) : e.end;
    const p = clamp((e.start + C.lt - t0) / Math.max(1e-3, t1 - t0));
    const h = Math.max(2, Math.trunc(num(e, 'height', 10) * u));
    const m = Math.trunc(num(e, 'margin', 0) * u);
    const al = clamp(C.lt / 0.2) * clamp((e.d - C.lt) / 0.2);
    const y = txt(e, 'pos', 'bottom') === 'top' ? m : H - m - h;
    const acc = col(e, 'color', [255, 214, 10]);
    const trk = col(e, 'track_color', [255, 255, 255]);
    const ta = num(e, 'track_opacity', 0.28);
    const style = txt(e, 'style', 'bar');
    const segs = style === 'segments' ? Math.max(1, Math.trunc(num(e, 'segments', 4))) : 1;
    const gap = segs > 1 ? Math.trunc(8 * u) : 0;
    const x0 = m;
    const x1 = W - m;
    const sw = (x1 - x0 - gap * (segs - 1)) / segs;
    const r = flag(e, 'rounded', true) ? h / 2 : 0;
    let tr = st.get('trk') as Img | undefined;
    if (!tr) st.set('trk', (tr = rrect(sw, h, r, [trk[0], trk[1], trk[2], Math.trunc(255 * ta)])));
    for (let s = 0; s < segs; s++) {
      const sx = x0 + s * (sw + gap);
      C.comp(tr, sx, y, al);
      const fp = clamp(p * segs - s);
      const fw = Math.trunc(sw * fp);
      if (fw >= 1) {
        const key = `fill:${fw}`;
        let im = st.get(key) as Img | undefined;
        if (!im) {
          if (st.size > 400) for (const kk of [...st.keys()]) if (kk.startsWith('fill:')) st.delete(kk);
          st.set(key, (im = rrect(Math.max(fw, Math.trunc(Math.min(fw, h))), h, Math.min(r, fw / 2), [acc[0], acc[1], acc[2], 255])));
        }
        C.comp(im, sx, y, al);
      }
    }
    if (flag(e, 'knob', false) && p > 0) {
      const kr = Math.trunc(h * 1.1);
      let kn = st.get('knob') as Img | undefined;
      if (!kn) {
        const im = new RImg(2 * kr + 2, 2 * kr + 2);
        ellipse(im.g, [1, 1, 2 * kr, 2 * kr], [255, 255, 255, 255]);
        st.set('knob', (kn = shadowed(im, Math.max(2, Math.trunc(kr / 2)), 1, 110)));
      }
      const segi = Math.min(segs - 1, Math.trunc(p * segs));
      const kx = x0 + segi * (sw + gap) + sw * clamp(p * segs - segi);
      C.place(kn, kx, y + h / 2, 1, 0, al);
    }
  },
});

export type { Fx, State };
