// UTILIDADES. Tiempo y color vienen del estudio; aquí solo está lo que él no trae.
export { limita as pinza, tramo as paso, mezcla, suave, sale } from '/kit/estudio/escena/tiempo.js';
import { azar } from '/kit/estudio/escena/tiempo.js'; export { azar };
export const W = 1080, H = 1920, S = 1.5; // la primera parte se compone en una base de 720×1280, multiplicada por S
export const rebote = x => x >= 1 ? 1 : 1 - Math.pow(2, -9 * x) * Math.cos(x * 9.5);
/** Número fijo entre 0 y 1 para cada pareja (i, j). */
export const h2 = (i, j = 0) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
export const lienzo = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const G = (() => { const r = azar(7), p = []; for (let i = 0; i < 4096; i++) p.push(r()); return p; })(), g3 = (x, y, z) => G[((x * 73 + y * 179 + z * 283) % 4096 + 4096) % 4096];
/** Ruido suave entre -1 y 1. */
export function ruido(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = x - X, b = y - Y, c = z - Z; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); const L = (p, q, t) => p + (q - p) * t;
  return L(L(L(g3(X, Y, Z), g3(X + 1, Y, Z), a), L(g3(X, Y + 1, Z), g3(X + 1, Y + 1, Z), a), b), L(L(g3(X, Y, Z + 1), g3(X + 1, Y, Z + 1), a), L(g3(X, Y + 1, Z + 1), g3(X + 1, Y + 1, Z + 1), a), b), c) * 2 - 1;
}
export const fbm = (x, y, z, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * ruido(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= .5; } return s; };
const guardado = {};
/** Calcula algo una sola vez y lo guarda. */
export const una = (id, f) => guardado[id] ??= f();
/** Deja un lienzo 2D como recién creado, sin borrar lo dibujado. */
export function limpia(k) { k.setTransform(1, 0, 0, 1, 0, 0); k.globalAlpha = 1; k.filter = 'none'; k.globalCompositeOperation = 'source-over'; k.setLineDash([]); k.textAlign = 'left'; return k; }
const pozo = {};
/** Lienzo de trabajo reutilizable: lo limpia y dibuja `f` en él. */
export function capa(id, f) { const q = pozo[id] ??= lienzo(), k = limpia(q.getContext('2d')); k.clearRect(0, 0, W, H); f(k); limpia(k); return q; }
/** Promedia `n` instantes (potencia de 2) dentro de un cuadro: así sale el desenfoque de movimiento. */
export function promedio(f, n, j = 0, nivel = 0) {
  if (n === 1) return capa('sub' + nivel, k => f(j, k));
  const ac = pozo['ac' + nivel] ??= lienzo(), x = ac.getContext('2d'); let q = promedio(f, n / 2, j, nivel + 1); x.globalAlpha = 1; x.drawImage(q, 0, 0); q = promedio(f, n / 2, j + n / 2, nivel + 1); x.globalAlpha = .5; x.drawImage(q, 0, 0); return ac;
}
/** Grano de película. */
export function grano(k, a) {
  const g = una('grano' + a, () => { const q = lienzo(), z = q.getContext('2d'), I = z.createImageData(W, H), d = I.data; let r = 7; for (let i = 0; i < d.length; i += 4) { r = (r * 16807) % 2147483647; const v = r & 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255 * a; } z.putImageData(I, 0, 0); return q; });
  k.save(); k.globalCompositeOperation = 'overlay'; k.drawImage(g, 0, 0); k.restore();
}
