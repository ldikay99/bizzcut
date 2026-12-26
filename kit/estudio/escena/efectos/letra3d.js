// Una letra con volumen y esquinas vivas. El borde trazado trae cada esquina cortada en dos puntos muy juntos y el bisel los cruza (así se tapaban huecos de la N, la M o la W): aquí cada esquina vuelve a ser un solo punto.
import { THREE, extruye, lienzo } from '../tres.js'; import { contornos } from '../traza.js';
const area = l => { let s = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) s += l[j][0] * l[i][1] - l[i][0] * l[j][1]; return Math.abs(s / 2); }, lejos = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dentro = (p, l) => { let r = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) r = !r; return r; };
function esquinas(l, corto) {
  const r = l.slice(); for (let i = 0; i < r.length && r.length > 4; i++) { const n = r.length, P = r[(i + n - 1) % n], A = r[i], B = r[(i + 1) % n], N = r[(i + 2) % n], c = lejos(A, B); if (c > corto) continue; const ax = A[0] - P[0], ay = A[1] - P[1], bx = B[0] - N[0], by = B[1] - N[1], D = ax * by - ay * bx, largo = Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)); let X = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; if (Math.abs(D) > 1e-6 && largo > corto * 1.5) { const u = ((N[0] - P[0]) * by - (N[1] - P[1]) * bx) / D, q = [P[0] + ax * u, P[1] + ay * u]; if (u > .9 && lejos(q, X) < corto * 3) X = q; } r[i] = X; r.splice((i + 1) % n, 1); i = Math.max(-1, i - 2); } return r;
}
/** `por`: unidades por cada punto del lienzo. Devuelve { g, w, h, cx, cy, k } como `volumen`. */
export function letra3d(w, h, pinta, { por: k, grosor, bisel }) {
  const c = lienzo(w, h, pinta), d = c.getContext('2d').getImageData(0, 0, w, h).data, A = new Float32Array(w * h); for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3] / 255; const L = contornos(A, w, h, .3).map(l => esquinas(l, Math.max(3.4, bisel / k * 1.15))).map(l => ({ l, a: area(l) })).filter(o => o.a > 12).sort((p, q) => q.a - p.a); if (!L.length) return { w: 0 };
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const { l } of L) for (const [x, y] of l) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, P = l => l.map(([x, y]) => new THREE.Vector2((x - cx) * k, (cy - y) * k));
  L.forEach((o, i) => { o.n = 0; for (let j = 0; j < i; j++) if (dentro([o.l[0][0] + .013, o.l[0][1] + .017], L[j].l)) { o.n++; o.p = L[j]; } if (o.n % 2 === 0) o.s = new THREE.Shape(P(o.l)); }); L.forEach(o => { if (o.n % 2) o.p.s?.holes.push(new THREE.Path(P(o.l))); });
  return { k, cx, cy, w: (x1 - x0) * k, h: (y1 - y0) * k, g: extruye(L.filter(o => o.s).map(o => o.s), grosor, bisel, (x1 - x0) * k, (y1 - y0) * k, 4) };
}
