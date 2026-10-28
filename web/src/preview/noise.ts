// effects_cine's noise fields for film-burn: numpy float32 random fields blurred by cv2.GaussianBlur and normalised
// (_fbm), bit-for-bit up to float rounding. Pure (no DOM): computed in noise.worker.ts while the player plays.
import { NpRandom } from './pyrandom';

/** cv2.BORDER_REFLECT_101 index (any distance) */
function reflect101(p: number, n: number): number {
  if (n === 1) return 0;
  while (p < 0 || p >= n) p = p < 0 ? -p : 2 * n - 2 - p;
  return p;
}

/** cv2.GaussianBlur(a, (0, 0), sigma) on a float32 h x w field: kernel cvRound(8 sigma + 1) | 1, BORDER_REFLECT_101 */
export function gaussBlur(a: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const ks = Math.round(sigma * 8 + 1) | 1;
  const r = (ks - 1) / 2;
  const k = new Float64Array(ks);
  let sum = 0;
  for (let i = 0; i < ks; i++) sum += k[i] = Math.exp(-((i - r) ** 2) / (2 * sigma * sigma));
  for (let i = 0; i < ks; i++) k[i] = Math.fround(k[i] / sum);
  // the kernel folded onto the source positions each output reads (border reflections included): an n x n matrix
  // (with the first and last source position each output reads, so small kernels stay a band)
  const fold = (n: number) => {
    const m = new Float64Array(n * n);
    const lo = new Int32Array(n).fill(n);
    const hi = new Int32Array(n);
    for (let x = 0; x < n; x++)
      for (let q = 0; q < ks; q++) {
        const p = reflect101(x + q - r, n);
        m[x * n + p] += k[q];
        if (p < lo[x]) lo[x] = p;
        if (p + 1 > hi[x]) hi[x] = p + 1;
      }
    return { m, lo, hi };
  };
  const fx = fold(w);
  const fy = fold(h);
  const mx = fx.m;
  const my = fy.m;
  const tmp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const kr = x * w;
      let acc = 0;
      for (let q = fx.lo[x]; q < fx.hi[x]; q++) acc += mx[kr + q] * a[row + q];
      tmp[row + x] = acc;
    }
  }
  const out = new Float32Array(w * h);
  const acc = new Float64Array(w);
  for (let y = 0; y < h; y++) {
    acc.fill(0);
    const kr = y * h;
    for (let q = fy.lo[y]; q < fy.hi[y]; q++) {
      const kq = my[kr + q];
      if (kq === 0) continue;
      const src = q * w;
      for (let x = 0; x < w; x++) acc[x] += kq * tmp[src + x];
    }
    out.set(acc, y * w);
  }
  return out;
}

/** effects_cine._fbm: smooth value noise in 0..1, the sum of normalised blurred float32 random fields */
export function fbm(h: number, w: number, seed: number, scales = [0.5, 0.25, 0.12]): Float32Array {
  const rng = new NpRandom(seed);
  const acc = new Float32Array(h * w);
  let tot = 0;
  scales.forEach((sc, j) => {
    const n0 = new Float32Array(h * w);
    for (let q = 0; q < n0.length; q++) n0[q] = rng.random32();
    const n = gaussBlur(n0, w, h, Math.max(1.0, sc * Math.min(h, w) * 0.5));
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of n) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const d = Math.max(1e-6, hi - lo);
    for (let q = 0; q < n.length; q++) acc[q] += ((n[q] - lo) / d) * 0.5 ** j;
    tot += 0.5 ** j;
  });
  for (let q = 0; q < acc.length; q++) acc[q] /= tot;
  return acc;
}

