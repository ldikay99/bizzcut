// studio/filters.py colour maths, ported per colour. Every colour filter compiles to a 33^3 3-D table (the engine
// uses a 33x33 red/green grid with exact blue, or 256-entry 1-D tables / 3x3 matrices: same functions, sampled a
// little differently) which the GPU applies with trilinear filtering, blended toward identity by the strength.

export type V3 = [number, number, number];
export type ColourFn = (x: V3) => V3;

const LUMA: V3 = [0.2126, 0.7152, 0.0722];
const cl = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const luma = (x: V3) => x[0] * LUMA[0] + x[1] * LUMA[1] + x[2] * LUMA[2];
export function smoothstep(a: number, b: number, x: number) {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export function chroma(c: V3): V3 {
  const l = luma(c);
  return [c[0] - l, c[1] - l, c[2] - l];
}
const map = (x: V3, f: (v: number) => number): V3 => [f(x[0]), f(x[1]), f(x[2])];

export interface ToneOpts {
  stops?: number;
  contrast?: number;
  pivot?: number;
  highlights?: number;
  shadows?: number;
  whites?: number;
  blacks?: number;
  fade?: number;
  soft_clip?: boolean;
}

export function toneV(v: number, o: ToneOpts): number {
  const { stops = 0, contrast = 0, pivot = 0.5, highlights = 0, shadows = 0, whites = 0, blacks = 0, fade = 0, soft_clip = true } = o;
  let x = cl(v);
  if (stops) {
    let lin = x ** 2.2 * 2 ** stops;
    if (soft_clip && stops > 0) {
      const k = 0.8;
      if (lin > k) lin = k + (1 - k) * (1 - Math.exp(-(lin - k) / (1 - k)));
    }
    x = cl(lin) ** (1 / 2.2);
  }
  if (shadows) x = x + shadows * 1.6 * x * (1 - x) ** 3;
  if (highlights) x = x + highlights * 1.6 * x ** 3 * (1 - x);
  if (blacks) x = x + blacks * 0.25 * (1 - x) ** 4;
  if (whites) x = x + whites * 0.25 * x ** 4;
  x = cl(x);
  if (contrast) {
    const g = Math.exp(contrast * 1.1);
    const p = cl(pivot, 0.05, 0.95);
    x = x < p ? p * (cl(x, 0, p) / p) ** g : 1 - (1 - p) * ((1 - cl(x, p, 1)) / (1 - p)) ** g;
  }
  if (fade) x = fade + x * (1 - fade * 1.15);
  return x;
}
export const tone = (x: V3, o: ToneOpts): V3 => map(x, (v) => toneV(v, o));

export function wbGains(temperature = 0, tint = 0): V3 {
  const t = temperature / 100;
  const m = tint / 100;
  const g: V3 = [Math.max(0.05, 1 + 0.2 * t + 0.06 * m), Math.max(0.05, 1 + 0.02 * t - 0.16 * m), Math.max(0.05, 1 - 0.26 * t + 0.06 * m)];
  const l = luma(g);
  return [g[0] / l, g[1] / l, g[2] / l];
}

export function whiteBalance(x: V3, temperature = 0, tint = 0): V3 {
  if (!temperature && !tint) return x;
  const g = wbGains(temperature, tint);
  return [cl(cl(x[0]) ** 2.2 * g[0]) ** (1 / 2.2), cl(cl(x[1]) ** 2.2 * g[1]) ** (1 / 2.2), cl(cl(x[2]) ** 2.2 * g[2]) ** (1 / 2.2)];
}

export function saturate(x: V3, sat = 1, vibrance = 0): V3 {
  const l = luma(x);
  let d: V3 = [x[0] - l, x[1] - l, x[2] - l];
  if (vibrance) {
    const s = Math.max(...x) - Math.min(...x);
    const w = vibrance > 0 ? 1 + vibrance * (1 - s) ** 2 : 1 + vibrance * (1 - s * 0.5);
    d = [d[0] * w, d[1] * w, d[2] * w];
  }
  return [cl(l + d[0] * sat), cl(l + d[1] * sat), cl(l + d[2] * sat)];
}

export function splitTone(x: V3, shadows: V3 = [31, 111, 120], highlights: V3 = [240, 163, 94], balance = 0, amount = 0.35): V3 {
  const l = cl(luma(x) + balance * 0.25);
  const ws = (1 - l) ** 2;
  const wh = l ** 2;
  const cs = chroma([shadows[0] / 255, shadows[1] / 255, shadows[2] / 255]);
  const ch = chroma([highlights[0] / 255, highlights[1] / 255, highlights[2] / 255]);
  return [0, 1, 2].map((k) => cl(x[k] + amount * 0.6 * (ws * cs[k] + wh * ch[k]))) as V3;
}

export function chrome(x: V3, amount = 0.3): V3 {
  const s = Math.max(...x) - Math.min(...x);
  const f = 1 - amount * 0.35 * s ** 1.5;
  return map(x, (v) => cl(v * f));
}

export function bw(x: V3, mix: V3 = [0.3, 0.59, 0.11], contrast = 0, toneCol: V3 | null = null, toneAmount = 0): V3 {
  let l = cl(x[0] * mix[0] + x[1] * mix[1] + x[2] * mix[2]);
  if (contrast) l = toneV(l, { contrast });
  let out: V3 = [l, l, l];
  if (toneCol && toneAmount) {
    const c = chroma(toneCol);
    const w = toneAmount * 1.2 * 4 * l * (1 - l);
    out = [l + w * c[0], l + w * c[1], l + w * c[2]];
  }
  return map(out, (v) => cl(v));
}

export function skin(x: V3): number {
  const [r, g, b] = x;
  const cb = -0.1687 * r - 0.3313 * g + 0.5 * b;
  const cr = 0.5 * r - 0.4187 * g - 0.0813 * b;
  const l = luma(x);
  const w = Math.exp(-(((cb + 0.085) / 0.075) ** 2) - ((cr - 0.095) / 0.065) ** 2);
  return w * smoothstep(0.06, 0.2, l) * (1 - smoothstep(0.9, 1.0, l));
}

export function protect(fn: ColourFn, amount: number): ColourFn {
  if (amount <= 0) return fn;
  return (x) => {
    const y = fn(x);
    const w = skin(x) * amount;
    return [y[0] + (x[0] - y[0]) * w, y[1] + (x[1] - y[1]) * w, y[2] + (x[2] - y[2]) * w];
  };
}

// ---------- curves ----------
export function parsePoints(s: unknown): [number[], number[]] | null {
  if (s === null || s === undefined || s === '') return null;
  let pts: [number, number][] = [];
  for (const tok of String(s).replace(/;/g, ' ').split(/\s+/)) {
    const p = tok.split(',');
    if (p.length !== 2) continue;
    const a = Number(p[0]);
    const b = Number(p[1]);
    if (Number.isFinite(a) && Number.isFinite(b)) pts.push([a, b]);
  }
  if (pts.length < 2) return null;
  if (Math.max(...pts.flat()) > 1.5) pts = pts.map(([a, b]) => [a / 255, b / 255]);
  const byX = new Map<number, [number, number]>();
  for (const p of pts) byX.set(Math.round(p[0] * 1e4) / 1e4, p);
  const sorted = [...byX.values()].sort((a, b) => a[0] - b[0]);
  return [sorted.map((p) => cl(p[0])), sorted.map((p) => cl(p[1]))];
}

export function pchip(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  const h = xs.slice(1).map((v, i) => (v - xs[i] <= 0 ? 1e-6 : v - xs[i]));
  const dl = ys.slice(1).map((v, i) => (v - ys[i]) / h[i]);
  const m = new Array(n).fill(0);
  if (n === 2) m.fill(dl[0]);
  else {
    m[0] = dl[0];
    m[n - 1] = dl[n - 2];
    for (let k = 1; k < n - 1; k++) {
      if (dl[k - 1] * dl[k] <= 0) m[k] = 0;
      else {
        const w1 = 2 * h[k] + h[k - 1];
        const w2 = h[k] + 2 * h[k - 1];
        m[k] = (w1 + w2) / (w1 / dl[k - 1] + w2 / dl[k]);
      }
    }
  }
  x = cl(x, xs[0], xs[n - 1]);
  let k = 0;
  while (k < n - 2 && xs[k + 1] < x) k++;
  const t = (x - xs[k]) / h[k];
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * m[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h[k] * m[k + 1];
}

// ---------- film looks (filters.LOOKS) ----------
export const LOOKS: Record<string, { grain: number; vignette: number; fn: ColourFn }> = {
  'teal-orange': { grain: 0.12, vignette: 0.25, fn: (x) => saturate(splitTone(tone(x, { contrast: 0.24, highlights: -0.15 }), [0, 112, 128], [255, 150, 70], 0.0, 0.9), 1.06, 0.12) },
  'warm-film': {
    grain: 0.32,
    vignette: 0.2,
    fn: (x) => saturate(splitTone(tone(whiteBalance(x, 22, 4), { contrast: 0.12, fade: 0.045, highlights: -0.25 }), [70, 110, 80], [255, 190, 130], 0.1, 0.3), 0.9, 0.08),
  },
  faded: { grain: 0.2, vignette: 0.12, fn: (x) => saturate(splitTone(tone(x, { contrast: -0.08, fade: 0.09 }), [60, 90, 130], [235, 205, 170], 0.0, 0.3), 0.78) },
  'cool-chrome': { grain: 0.1, vignette: 0.18, fn: (x) => chrome(saturate(tone(whiteBalance(x, -14, -3), { contrast: 0.26, blacks: -0.2 }), 0.9, 0.1), 0.5) },
  noir: { grain: 0.4, vignette: 0.45, fn: (x) => bw(x, [0.36, 0.56, 0.08], 0.45) },
};

// ---------- .cube ----------
export interface Cube {
  kind: '3d' | '1d';
  n: number;
  data: Float32Array;
  lo: V3;
  hi: V3;
}

export function parseCube(text: string): Cube {
  let size3 = 0;
  let size1 = 0;
  let lo: V3 = [0, 0, 0];
  let hi: V3 = [1, 1, 1];
  const vals: number[] = [];
  for (const ln of text.split(/\r?\n/)) {
    const s = ln.trim();
    if (!s || s.startsWith('#')) continue;
    const parts = s.split(/\s+/);
    const k = parts[0].toUpperCase();
    if (k === 'LUT_3D_SIZE') size3 = Number(parts[1]);
    else if (k === 'LUT_1D_SIZE') size1 = Number(parts[1]);
    else if (k === 'DOMAIN_MIN') lo = parts.slice(1, 4).map(Number) as V3;
    else if (k === 'DOMAIN_MAX') hi = parts.slice(1, 4).map(Number) as V3;
    else if (k === 'TITLE' || k.endsWith('INPUT_RANGE')) continue;
    else {
      const v = parts.slice(0, 3).map(Number);
      if (v.length === 3 && v.every(Number.isFinite)) vals.push(...v);
    }
  }
  if (size3) return { kind: '3d', n: size3, data: Float32Array.from(vals.slice(0, size3 ** 3 * 3)), lo, hi };
  if (size1) return { kind: '1d', n: size1, data: Float32Array.from(vals.slice(0, size1 * 3)), lo, hi };
  throw new Error('no LUT size');
}

export function cubeFn(c: Cube): ColourFn {
  const { n, data, lo, hi } = c;
  if (c.kind === '1d') {
    return (x) =>
      [0, 1, 2].map((ch) => {
        const p = cl((x[ch] - lo[ch]) / Math.max(hi[ch] - lo[ch], 1e-6)) * (n - 1);
        const i = Math.min(Math.floor(p), n - 2);
        const f = p - i;
        return cl(data[i * 3 + ch] * (1 - f) + data[(i + 1) * 3 + ch] * f);
      }) as V3;
  }
  // .cube 3-D order: red fastest, then green, then blue
  const at = (r: number, g: number, b: number, ch: number) => data[((b * n + g) * n + r) * 3 + ch];
  return (x) => {
    const p = [0, 1, 2].map((k) => cl((x[k] - lo[k]) / Math.max(hi[k] - lo[k], 1e-6)) * (n - 1));
    const i = p.map((v) => Math.min(Math.floor(v), n - 2));
    const f = p.map((v, k) => v - i[k]);
    const out: V3 = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      let acc = 0;
      for (let dr = 0; dr < 2; dr++)
        for (let dg = 0; dg < 2; dg++)
          for (let db = 0; db < 2; db++) {
            const w = (dr ? f[0] : 1 - f[0]) * (dg ? f[1] : 1 - f[1]) * (db ? f[2] : 1 - f[2]);
            acc += w * at(i[0] + dr, i[1] + dg, i[2] + db, ch);
          }
      out[ch] = cl(acc);
    }
    return out;
  };
}

export const LUT_N = 33;

/** RGBA16F-ready float table, r fastest (x = r, y = g, z = b) */
export function buildTable(fn: ColourFn, n = LUT_N): Float32Array {
  const out = new Float32Array(n * n * n * 4);
  let o = 0;
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++) {
        const y = fn([r / (n - 1), g / (n - 1), b / (n - 1)]);
        out[o++] = cl(y[0]);
        out[o++] = cl(y[1]);
        out[o++] = cl(y[2]);
        out[o++] = 1;
      }
  return out;
}
