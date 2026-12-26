// Dónde queda cada bloque y por dónde pasa la cámara. Sin dibujo: todo son números que salen de los tiempos.
import { pasa, suave, mez, lim } from './curvas.js';
/** Sitio de cada bloque según cuántos haya: [x, z, giro]. En dos filas: al parar en uno, debajo solo hay mesa. */
export const SITIOS = {
  2: [[-.95, 2.35, .13], [.95, -1.75, -.12]], 3: [[-1, 2.45, .13], [1, 2.1, -.11], [.85, -2, -.12]], 4: [[-1, 2.45, .13], [1, 2.1, -.11], [-1, -1.75, .09], [1, -2.1, -.12]],
  5: [[-1, 2.6, .13], [1, 2.25, -.11], [-1.86, -1.55, .09], [0, -2.7, -.07], [1.86, -1.75, -.12]],
};
/** Caída de cada bloque: semilla del giro y velocidad de salida. Elegidas entre miles: el icono siempre mira a la cámara y nada cruza la pregunta. */
const A = [842, { alto: 4.19, vy: -.1, vx: -6.04, vz: -5.07 }], B = [34879, { alto: 5.85, vy: -.43, vx: -7.05, vz: -.95 }], C = [15709, { alto: 3.93, vy: -1.01, vx: -8.8, vz: -2.67 }];
export const CAIDAS = {
  2: [A, C], 3: [A, B, [11250, { alto: 5.97, vy: 1.88, vx: -12.07, vz: -6.6 }]], 4: [A, B, [13510, { alto: 3.28, vy: -3.2, vx: -7.84, vz: -5 }], C],
  5: [A, B, [7137, { alto: 4.99, vy: -4.97, vx: -13, vz: -.26 }], [25727, { alto: 3.28, vy: 2.49, vx: -9.51, vz: -6.92 }], [16194, { alto: 3.17, vy: -.29, vx: -5.95, vz: -5.31 }]],
};
export const CAIDA_MARCA = [1800, { alto: 6.01, vy: -4.48, vx: .32, vz: -2.9 }];
export const FOV = 34, FIN = [.05, 8.6, -4.4, .05, 0, -8.6, 0];
export function recorrido(K) {
  const S = SITIOS[K.n], n = K.n, par = (k, d) => { const [x, z] = S[k], s = Math.sign(x) || 1; return [x - s * (.34 - d * .16), 6.05 - d * .2, z + 3.62 - d * .16, x + s * .02, .1, z + .92, -s * (.05 - d * .02)]; };
  const claves = [[-.3, .55, 7.95, 12.3, .06, 1.62, .35, .012], [.9, .3, 7.65, 11.8, .04, 1.48, .3, 0], [K.baja - .22, .05, 7.35, 11.2, 0, 1.25, .25, -.006], ...K.paradas.flatMap((t, k) => [[t, ...par(k, 0)], [k < n - 1 ? K.salidas[k] : K.lampara - .03, ...par(k, 1)]]), [K.dibuja - .02, ...FIN]];
  return t => { const c = pasa(claves, t); let v = 0; for (let k = 0; k < n - 1; k++) v = Math.max(v, Math.sin(Math.PI * lim((t - K.salidas[k]) / (K.paradas[k + 1] - K.salidas[k])))); c[1] -= v * .55; return c; };
}
/** Acomodo de la mesa dentro del formato en el segundo t: [escala, x, y]. */
export const acomodo = (F, K, t) => { const [s, x, y] = F.enc.abre, z = K.n === 5 ? .86 : 1, a = [s * z, x + (1 - z) * s * 540, y + (1 - z) * s * 1230], k = suave((t - K.baja + .22) / .5); return a.map((v, i) => mez(v, F.enc.cerca[i], k)); }; // con cinco, un paso atrás
// ---------- cierre ----------
export const BLOQUE = [-1.12, 3.28, .2];
export function recorridoCierre(K) {
  const g = K.golpe2, claves = [[K.mesa2 - .2, -.1, 7.9, 12.6, -.1, .1, 1.55, 0], [g, -.25, 7.3, 12.2, -.15, .15, 1.45, .006], [g + .55, -.55, 6.7, 11.9, -.18, .45, 1.1, .004], [g + 1.58, -1.35, 4.6, 12.7, -.14, 1.76, .1, -.004], [g + 2.68, -1.95, 3.55, 12.3, -.14, 2.03, -.1, -.005], [K.dur, -2.65, 2.75, 11.3, -.12, 1.94, -.1, -.006], [K.dur + .8, -2.88, 2.55, 10.95, -.11, 1.91, -.1, -.006]];
  return t => pasa(claves, t);
}
