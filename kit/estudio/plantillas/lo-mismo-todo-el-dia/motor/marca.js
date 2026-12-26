// COLORES DE LA MARCA. Cada tono de la plantilla está escrito para su color de fábrica; `K` lo corre al color nuevo guardando la misma distancia
// de luz, viveza y tinte. Con el color de fábrica no cambia nada.
import { rgb, hex, legibleEn, tintaSobre } from '/kit/estudio/escena/color.js';
const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam = v => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - .055);
const aLch = h => {
  const [r, g, b] = rgb(h).map(lin), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s; return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
};
const deLch = ([L, c, h]) => {
  const f = c => { const A = c * Math.cos(h), B = c * Math.sin(h), l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3; return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]; };
  let q = f(c); for (let i = 0; i < 24 && q.some(v => v < -.002 || v > 1.002); i++) q = f(c *= .95); return hex(q.map(gam)); // si no cabe en pantalla, baja la viveza y no el tono
};
/** Devuelve f(tono): el mismo tono, corrido de la familia de `de` a la de `a`. Acepta #rrggbb y #rrggbbaa. */
export function corre(de, a) {
  if (de.toLowerCase() === a.toLowerCase()) return c => c; const D = aLch(de), A = aLch(a), memo = {};
  return c => memo[c] ||= (() => { const [L, C, h] = aLch(c.slice(0, 7)), w = Math.min(1, C / D[1]); return deLch([Math.min(1, Math.max(0, L + (A[0] - D[0]) * w)), C * Math.min(1.35, A[1] / D[1]), h + A[2] - D[2]]) + c.slice(7); })();
}
const FABRICA = {
  A: { v: '#6A16FF', v2: '#8B4DFF', vo: '#4A08C4', a: '#C8F31D', tinta: '#120C1E', gris: '#5D5868', papel: '#FCFCFE', velo: '#ECE4FF', sombra: '#1E0F45', luz: '#7C2BFF', hondo: '#5A0CE6', brillo: '#8A3DFF' },
  C: { v: '#CB2700', v2: '#FF6A3D', vo: '#A81E00', a: '#2FE0D0', tinta: '#1A0D0A', gris: '#5F5350', papel: '#FDFCFC', velo: '#FFE3DA', sombra: '#3A1108', luz: '#D02900', hondo: '#B92200', brillo: '#E23A0C', fondo2: '#F1F8F8' },
};
export function paleta(look, { principal, acento } = {}) {
  const F = FABRICA[look], K = corre(F.v, principal || F.v), Q = corre(F.a, acento || F.a), C = { K, Q }; for (const k in F) C[k] = (k === 'a' || k === 'fondo2' ? Q : K)(F[k]);
  C.vt = legibleEn(C.v, [C.papel], 4.5); C.sv = tintaSobre(C.v, ['#ffffff', C.tinta]); C.sa = tintaSobre(C.a, [C.tinta, '#ffffff']); C.av = legibleEn(C.a, [C.v], 4.5); // tintas que siempre se leen: sobre papel, sobre el principal y sobre el acento
  C.vtLuz = C.vt === C.v ? C.luz : C.vt; C.vtHondo = C.vt === C.v ? C.hondo : C.vt; return C;
}
