// Curvas de movimiento. Todo sale del segundo t: sin relojes ni estado.
export const lim = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), mez = (a, b, k) => a + (b - a) * k;
export const suave = x => { x = lim(x); return x * x * x * (x * (6 * x - 15) + 10); };
export const sale = (x, n = 4) => 1 - (1 - lim(x)) ** n, entra = (x, n = 3) => lim(x) ** n;
/** Resorte: 0 → 1 con un solo rebote pequeño. */
export const muelle = (x, w = 22, z = .62) => (x <= 0 ? 0 : 1 - Math.exp(-z * w * x) * (Math.cos(w * Math.sqrt(1 - z * z) * x) + z / Math.sqrt(1 - z * z) * Math.sin(w * Math.sqrt(1 - z * z) * x)));
export const azar = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Pasa por todas las claves [[t, v1, v2…]…] con velocidad continua y sin pasarse de ninguna. */
export function pasa(cl, t) {
  const n = cl.length; if (t <= cl[0][0]) return cl[0].slice(1); if (t >= cl[n - 1][0]) return cl[n - 1].slice(1);
  let i = 0; while (t > cl[i + 1][0]) i++; const h = cl[i + 1][0] - cl[i][0], s = (t - cl[i][0]) / h;
  return cl[i].slice(1).map((a, j) => {
    const v = k => cl[k][j + 1], d = k => (v(k + 1) - v(k)) / (cl[k + 1][0] - cl[k][0]);
    const m = k => { if (k === 0 || k === n - 1) return 0; const p = d(k - 1), q = d(k); if (p * q <= 0) return 0; const h0 = cl[k][0] - cl[k - 1][0], h1 = cl[k + 1][0] - cl[k][0]; return 3 * (h0 + h1) / ((2 * h1 + h0) / p + (h1 + 2 * h0) / q); };
    const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * h * m(i) + (3 * s2 - 2 * s3) * v(i + 1) + (s3 - s2) * h * m(i + 1);
  });
}
