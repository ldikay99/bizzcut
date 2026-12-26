// Utilidades de los efectos: ruido, azar fijo y lienzos guardados. El tiempo y las curvas son las del motor.
import { azar } from '../tiempo.js';
import { lienzo } from '../tres.js';
export { azar }; export { limita as pinza, tramo as paso, mezcla, suave, sale, entra } from '../tiempo.js';
/** Número fijo entre 0 y 1 para cada pareja (i, j). */
export const h2 = (i, j = 0) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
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
export { lienzo };
/** Convierte el color de pantalla en lo que espera el montaje del motor, para que salga igual (blancos incluidos). */
export const GLSL_LIN = `vec3 aLin(vec3 c){c=clamp(c,0.,1.);vec3 l=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));vec3 y=clamp((l-.9)/.1,0.,.9999);return mix(l,.9-.1*log(1.-y),step(.9,l));}
vec3 aHom(vec3 l){vec3 y=clamp((l-.9)/.1,0.,.9999);return mix(l,.9-.1*log(1.-y),step(.9,l));}`;
