// Por dónde pasa la cámara del formato «caidas». Una sola toma, sin cortes: mesa → objetos → pantalla → mesa. Sin dibujo.
import { SITIO, FICHA } from './guion.js';
import { pchip, lim } from './curvas.js';
const CERCA = FICHA.h / 2 / Math.tan(17 * Math.PI / 180) * .955;    // a esta altura la pantalla llena el cuadro (y un poco más)
// Final con maqueta: mira la mesa desde arriba, ve caer el bloque y baja hasta quedar a la altura del resultado. Nunca se detiene.
const FINAL = [[-.06, -.25, 7.3, 12.2, -.15, .15, 1.45, .006], [.55, -.55, 6.7, 11.9, -.18, .45, 1.1, .004], [1.58, -1.35, 4.6, 12.7, -.14, 1.76, .1, -.004], [2.68, -1.95, 3.55, 12.3, -.14, 2.03, -.1, -.005], [4.68, -2.65, 2.75, 11.3, -.12, 1.94, -.1, -.006], [6.4, -3.0, 2.45, 10.8, -.10, 1.90, -.1, -.006]];
export function camino(K, maqueta) {
  const n = K.paradas.length, par = (k, d) => { const [x, z] = SITIO[k], s = Math.sign(x); return [x - s * (.34 - d * .16), 6.05 - d * .20, z + 3.62 - d * .16, x + s * .02, .1, z + .92, -s * (.050 - d * .02)]; }, Z = FICHA.z;
  const cl = [[-.3, .55, 7.95, 12.3, .06, 1.62, .35, .012], [Math.min(.9, K.baja * .4), .30, 7.65, 11.8, .04, 1.48, .30, 0], [K.baja - .22, .05, 7.35, 11.2, 0, 1.25, .25, -.006],
    ...K.paradas.flatMap((t, k) => [[t, ...par(k, 0)], [k < n - 1 ? K.salidas[k] : K.lampara - .03, ...par(k, 1)]]),
    [K.enciende - .12, .03, 8.5, Z + 1.5, 0, 0, Z + .05, 0], [K.dentro, 0, CERCA, Z + .002, 0, 0, Z, 0], [K.fuera - .02, 0, CERCA * .985, Z + .002, 0, 0, Z, 0],
    [K.fuera + .50, -.06, 9.9, 3.4, 0, .1, -3.4, .01], ...(maqueta ? FINAL.map(([d, ...v]) => [K.unico + d, ...v]) : [[K.unico - .08, -.12, 5.95, 8.45, 0, .12, .86, .012], [K.unico + 1.2, -.02, 5.72, 8.05, 0, .05, .92, .002], [K.fin + .1, .14, 5.45, 7.70, .01, .02, .90, -.006]])];
  return t => { const c = pchip(cl, t); let v = 0; for (let k = 0; k < n - 1; k++) { const s = lim((t - K.salidas[k]) / (K.paradas[k + 1] - K.salidas[k])); v = Math.max(v, Math.sin(Math.PI * s)); } c[1] -= v * .55; return c; };
}
