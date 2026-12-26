// De un dibujo cualquiera (texto, icono, logo) a contornos con volumen: recorre el borde de la mancha y lo vuelve forma vectorial.
import { THREE, extruye, lienzo } from './tres.js';
export function contornos(A, W, H, tol) {
  const a = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : A[y * W + x]), sig = new Map(), pt = new Map(), N = W + 3, id = (x, y, v) => ((y + 1) * N + x + 1) * 2 + v;
  const h = (x, y) => { const k = id(x, y, 0); if (!pt.has(k)) { const p = a(x, y), q = a(x + 1, y); pt.set(k, [x + (.5 - p) / (q - p), y]); } return k; }, v = (x, y) => { const k = id(x, y, 1); if (!pt.has(k)) { const p = a(x, y), q = a(x, y + 1); pt.set(k, [x, y + (.5 - p) / (q - p)]); } return k; };
  // para cada casilla: de qué lado entra y por cuál sale el borde, con el interior siempre del mismo lado (A arriba, B abajo, I izquierda, D derecha)
  const CASOS = ['', 'IB', 'BD', 'ID', 'DA', 'IADB', 'BA', 'IA', 'AI', 'AB', 'ADBI', 'AD', 'DI', 'DB', 'BI'];
  const Q = W + 2, dent = new Uint8Array(Q * (H + 2)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A[y * W + x] > .5) dent[(y + 1) * Q + x + 1] = 1; // con un margen vacío: casi todas las casillas son todo dentro o todo fuera y se saltan sin más
  for (let y = -1; y < H; y++) for (let x = -1, p = (y + 1) * Q; x < W; x++, p++) { const c = dent[p] << 3 | dent[p + 1] << 2 | dent[p + Q + 1] << 1 | dent[p + Q]; if (!c || c === 15) continue; const L = { A: () => h(x, y), B: () => h(x, y + 1), I: () => v(x, y), D: () => v(x + 1, y) }, s = CASOS[c]; for (let i = 0; i < s.length; i += 2) sig.set(L[s[i]](), L[s[i + 1]]()); }
  const lazos = []; while (sig.size) { let k = sig.keys().next().value; const l = []; while (sig.has(k)) { l.push(pt.get(k)); const n = sig.get(k); sig.delete(k); k = n; } if (l.length > 8) lazos.push(simple(l, tol)); } return lazos;
}
function simple(l, tol) { // Douglas-Peucker en lazo cerrado y puntos muy juntos fundidos (si no, el bisel los cruza)
  const rdp = p => { const s = new Uint8Array(p.length); s[0] = s[p.length - 1] = 1; const pila = [[0, p.length - 1]]; while (pila.length) { const [i, j] = pila.pop(), [ax, ay] = p[i], dx = p[j][0] - ax, dy = p[j][1] - ay, L = dx * dx + dy * dy || 1; let m = 0, k = -1; for (let q = i + 1; q < j; q++) { const h = Math.max(0, Math.min(1, ((p[q][0] - ax) * dx + (p[q][1] - ay) * dy) / L)), d = Math.hypot(p[q][0] - ax - h * dx, p[q][1] - ay - h * dy); if (d > m) { m = d; k = q; } } if (m > tol) { s[k] = 1; pila.push([i, k], [k, j]); } } return p.filter((_, i) => s[i]); };
  const m = l.length >> 1, r = [...rdp(l.slice(0, m + 1)).slice(0, -1), ...rdp([...l.slice(m), l[0]]).slice(0, -1)]; for (let i = 0; i < r.length && r.length > 5; i++) { const j = (i + 1) % r.length; if (Math.hypot(r[j][0] - r[i][0], r[j][1] - r[i][1]) < 2.2) { r[i] = [(r[i][0] + r[j][0]) / 2, (r[i][1] + r[j][1]) / 2]; r.splice(j, 1); i--; } } return r;
}
const area = l => { let s = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) s += l[j][0] * l[i][1] - l[i][0] * l[j][1]; return Math.abs(s / 2); };
const dentro = (p, l) => { let r = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) r = !r; return r; };
/** Dibuja con pinta(ctx, w, h) en un lienzo de w×h y devuelve una geometría con volumen de `alto` unidades de alto. */
export function volumen(w, h, pinta, { alto = 3, grosor = .8, bisel = .06, tol = .35 } = {}) {
  const c = lienzo(w, h, pinta), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, A = new Float32Array(c.width * c.height); for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3] / 255;
  const lz = contornos(A, c.width, c.height, tol).map(l => ({ l, a: area(l) })).filter(o => o.a > 12).sort((p, q) => q.a - p.a); if (!lz.length) return { g: new THREE.BufferGeometry(), w: 0, h: 0 };
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; lz.forEach(({ l }) => l.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); })); const k = alto / (y1 - y0), P = l => l.map(([x, y]) => new THREE.Vector2((x - (x0 + x1) / 2) * k, ((y0 + y1) / 2 - y) * k));
  lz.forEach((o, i) => { o.n = 0; for (let j = 0; j < i; j++) if (dentro([o.l[0][0] + .013, o.l[0][1] + .017], lz[j].l)) { o.n++; o.p = lz[j]; } if (o.n % 2 === 0) o.s = new THREE.Shape(P(o.l)); }); lz.forEach(o => { if (o.n % 2) o.p.s?.holes.push(new THREE.Path(P(o.l))); });
  const W = (x1 - x0) * k; return { k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, g: extruye(lz.filter(o => o.s).map(o => o.s), grosor, bisel, W, alto, 4), w: W, h: alto };
}

/**
 * De un icono de líneas, su silueta maciza con un reborde parejo (`masa`) para darle volumen; las líneas van dibujadas en la cara (`linea`).
 * `maciza` es falso cuando el dibujo no encierra una figura (tijeras, visto): va plano sobre una placa.
 */
export function silueta(img, N = 480) {
  const M = 62, c = lienzo(N, N, x => x.drawImage(img, M, M, N - 2 * M, N - 2 * M)), d = c.getContext('2d').getImageData(0, 0, N, N).data, fuera = new Uint8Array(N * N), pila = [0]; fuera[0] = 1;
  while (pila.length) { const p = pila.pop(), x = p % N; for (const q of [x ? p - 1 : -1, x < N - 1 ? p + 1 : -1, p - N, p + N]) if (q >= 0 && q < N * N && !fuera[q] && d[q * 4 + 3] < 90) { fuera[q] = 1; pila.push(q); } }
  let lleno = 0, trazo = 0; const A = new ImageData(N, N); for (let p = 0; p < N * N; p++) { if (d[p * 4 + 3] > 127) trazo++; if (!fuera[p]) lleno++; A.data[p * 4 + 3] = fuera[p] ? d[p * 4 + 3] : 255; }
  const g = (N - 2 * M) / 24 * 2, solo = lienzo(N, N, x => x.putImageData(A, 0, 0)), masa = lienzo(N, N, x => { for (let i = 0; i < 72; i++) x.drawImage(solo, Math.cos(i / 36 * Math.PI) * g, Math.sin(i / 36 * Math.PI) * g); });
  const linea = lienzo(N, N, x => { x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, N, N); }); return { maciza: trazo / lleno < .62, masa, linea, N };
}
