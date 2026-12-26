// CÓDIGO QR hecho aquí mismo, sin servicios: texto → cuadrícula de 0 y 1 (corrección media, versiones 1 a 6, hasta 106 letras).
const V = [null, [16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2], [27, 16, 4]];   // datos por bloque, corrección por bloque, bloques
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 285; }
const por = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function corrige(d, n) { let g = [1]; for (let i = 0; i < n; i++) { const r = Array(g.length + 1).fill(0); g.forEach((c, j) => { r[j] ^= c; r[j + 1] ^= por(c, EXP[i]); }); g = r; } const m = [...d, ...Array(n).fill(0)]; for (let i = 0; i < d.length; i++) { const c = m[i]; if (c) g.forEach((x, j) => { m[i + j] ^= por(x, c); }); } return m.slice(d.length); }
const MASCARA = [(f, c) => (f + c) % 2, f => f % 2, (f, c) => c % 3, (f, c) => (f + c) % 3, (f, c) => ((f >> 1) + (c / 3 | 0)) % 2, (f, c) => f * c % 2 + f * c % 3, (f, c) => (f * c % 2 + f * c % 3) % 2, (f, c) => ((f + c) % 2 + f * c % 3) % 2];
export function qr(texto) {
  const B = [...new TextEncoder().encode(texto)], v = V.findIndex((x, i) => i && B.length <= x[0] * x[2] - 2); if (v < 1) throw new Error(`El texto del QR es muy largo (${B.length} letras). Caben 106: usa un enlace corto o pon la imagen de tu código en datos.imagen.`);
  const [nd, ne, nb] = V[v], total = nd * nb, bits = []; const mete = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); };
  mete(4, 4); mete(B.length, 8); B.forEach(b => mete(b, 8)); mete(0, Math.min(4, total * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const D = []; for (let i = 0; i < bits.length; i += 8) D.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let i = 0; D.length < total; i++) D.push(i % 2 ? 17 : 236);
  const bl = Array.from({ length: nb }, (_, i) => D.slice(i * nd, i * nd + nd)), ec = bl.map(b => corrige(b, ne)), S = []; for (let i = 0; i < nd; i++) bl.forEach(b => S.push(b[i])); for (let i = 0; i < ne; i++) ec.forEach(b => S.push(b[i]));
  const N = 17 + 4 * v, M = Array.from({ length: N }, () => Array(N).fill(null)), pon = (f, c, x) => { if (f >= 0 && c >= 0 && f < N && c < N) M[f][c] = x; };
  for (const [f0, c0] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let f = -1; f < 8; f++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(f - 3), Math.abs(c - 3)); pon(f0 + f, c0 + c, d === 4 || d === 2 ? 0 : 1); }
  if (v > 1) for (let f = -2; f < 3; f++) for (let c = -2; c < 3; c++) M[N - 7 + f][N - 7 + c] = Math.max(Math.abs(f), Math.abs(c)) === 1 ? 0 : 1;
  for (let i = 8; i < N - 8; i++) M[6][i] = M[i][6] = i % 2 ? 0 : 1;
  const forma = [...Array(9).keys()].map(i => [8, i]).concat([...Array(9).keys()].map(i => [i, 8]), [...Array(8).keys()].map(i => [8, N - 1 - i]), [...Array(8).keys()].map(i => [N - 1 - i, 8])); forma.forEach(([f, c]) => { if (M[f][c] === null) M[f][c] = 0; }); M[N - 8][8] = 1;
  const libre = M.map(f => f.map(x => x === null)); let k = 0, sube = true; const flujo = S.flatMap(b => [7, 6, 5, 4, 3, 2, 1, 0].map(i => b >> i & 1));
  for (let c = N - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < N; i++) { const f = sube ? N - 1 - i : i; for (const x of [c, c - 1]) if (libre[f][x]) M[f][x] = flujo[k++] || 0; } sube = !sube; }
  const con = m => { const R = M.map((f, i) => f.map((x, j) => (libre[i][j] && !MASCARA[m](i, j) ? x ^ 1 : x))); let r = m << 10; for (let i = 4; i >= 0; i--) if (r >> (i + 10) & 1) r ^= 1335 << i; const w = (m << 10 | r) ^ 21522, b = i => w >> i & 1;   // nivel M = 00
    for (let i = 0; i < 15; i++) { const f = i < 6 ? i : i < 8 ? i + 1 : N - 15 + i; R[f][8] = b(i); const c = i < 8 ? N - 1 - i : i < 9 ? 7 : 14 - i; R[8][c] = b(i); } R[N - 8][8] = 1; return R; };
  const mal = R => { let p = 0, n = 0; const L = [...R, ...R[0].map((_, i) => R.map(f => f[i]))]; for (const l of L) { const s = l.join(''); for (const x of s.match(/0{5,}|1{5,}/g) || []) p += x.length - 2; for (const q of ['10111010000', '00001011101']) for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + 1)) p += 40; } for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { n += R[i][j]; if (i && j && R[i][j] === R[i - 1][j] && R[i][j] === R[i][j - 1] && R[i][j] === R[i - 1][j - 1]) p += 3; } return p + Math.floor(Math.abs(n / N / N * 100 - 50) / 5) * 10; };
  return [0, 1, 2, 3, 4, 5, 6, 7].map(con).map(R => [mal(R), R]).sort((a, b) => a[0] - b[0])[0][1];
}
