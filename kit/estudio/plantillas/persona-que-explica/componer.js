// Acomoda los textos: busca en cuántos renglones se leen más grandes, siempre al ancho natural de la letra. Nada se aplasta; si no cabe, baja de tamaño entero, y revisa() avisa si quedó chico.
import { ancho } from './piezas.js';
const baja = s => (/[gjpqyçQ,;]/.test(s) ? .27 : .04), sube = s => (/[ÁÉÍÓÚÑÜÀÂÃÊÔÕ]/.test(s) ? .30 : 0), MIN = { oro: 100, blanco: 64 };
export const IZQ = 68, DER = 936; // márgenes de lectura
/** Todas las maneras de partir una frase en n renglones, en orden. */
const parte = (P, n) => (n === 1 ? [[P.join(' ')]] : P.length < n ? [] : Array.from({ length: P.length - n + 1 }, (_, i) => i + 1).flatMap(i => parte(P.slice(i), n - 1).map(r => [P.slice(0, i).join(' '), ...r])));
/**
 * Pila de renglones. T: textos { s, oro, i }. Devuelve { s, oro, i, al, x, y, w } con y al centro de la mayúscula.
 * y0, y1: dónde empieza y hasta dónde puede llegar. ancla 'c' centra; 'i' alinea a la izquierda.
 */
export function pila(T, { y0 = 278, y1, x0 = IZQ, x1 = DER, maxB = 138, maxO = 290, ancla = 'c', aire = 24, limite = null }) {
  T = T.filter(t => t.s); const W = x1 - x0, tope = (t, k) => (limite?.[t.i] ?? W), op = T.map(t => { const P = t.s.split(' '); return [1, 2, 3].flatMap(n => parte(P, n)); });
  let mejor = null; const prueba = R => { // R: por texto, sus renglones
    const L = R.flatMap((r, k) => r.map((s, j) => ({ ...T[k], s, j, nat: ancho('alta', s) }))), al0 = L.map(l => Math.min(l.oro ? maxO : maxB, tope(l) / l.nat)), alto = f => L.reduce((h, l, i) => { const a = al0[i] * f(l, i); return h + a + (i ? aire + baja(L[i - 1].s) * al0[i - 1] * f(L[i - 1], i - 1) + sube(l.s) * a : sube(l.s) * a); }, 0);
    let g = 1, b = 1; if (y1 && alto(() => 1) > y1 - y0) { let lo = .1, hi = 1; for (let i = 0; i < 24; i++) { g = (lo + hi) / 2; alto(l => (l.oro ? g : Math.max(g, Math.min(1, g * 1.35)))) > y1 - y0 ? hi = g : lo = g; } g = lo; b = Math.min(1, g * 1.35); }
    const al = L.map((l, i) => al0[i] * (l.oro ? g : b)), nota = Math.min(...L.map((l, i) => al[i] / MIN[l.oro ? 'oro' : 'blanco'])) + .25 * Math.min(...L.map((l, i) => (l.oro ? al[i] / MIN.oro : 9))) - .2 * (L.length - T.length); if (!mejor || nota > mejor.nota) mejor = { nota, L, al };
  };
  const todas = (k, R) => (k === T.length ? prueba(R) : op[k].forEach(o => todas(k + 1, [...R, o]))); todas(0, []); if (!mejor) return [];
  const { L, al } = mejor; let y = y0; return L.map((l, i) => { y += (i ? aire + baja(L[i - 1].s) * al[i - 1] : 0) + sube(l.s) * al[i]; const w = l.nat * al[i], r = { ...l, al: al[i], w, x: ancla === 'c' ? (x0 + x1) / 2 : x0 + w / 2, y: y + al[i] / 2 }; y += al[i]; return r; });
}
/** Dos textos en el mismo renglón, con la palabra fuerte más grande y la misma base. Si quedarían chicos, van en pila. */
export function fila(T, { base = 440, y1 = 470, k = 1.3, maxB = 136, hueco = .42 }) {
  T = T.filter(t => t.s); if (T.length < 2) return pila(T, { y1, maxO: 190 }); const f = T.map(t => (t.oro ? k : 1)), n = T.map((t, i) => ancho('alta', t.s) * f[i]), b = Math.min(maxB, (DER - IZQ) / (n[0] + n[1] + hueco)); if (b < 92) { const P = pila(T, { y1, aire: 18 }); if (Math.min(...P.map(p => p.al)) > b) return P; }
  let x = IZQ; return T.map((t, i) => { const al = b * f[i], w = n[i] * b, r = { ...t, al, w, x: x + w / 2, y: base - al / 2 }; x += w + hueco * b; return r; });
}
