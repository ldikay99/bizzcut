// De cinco colores de pieza.json sale la paleta completa: tarjetas, cinta, noche, butacas, papelitos y lo que refleja el metal.
import { mez, lum, contraste, tintaSobre, rgb, hex } from '/kit/estudio/escena/color.js';
/** Oscurece hasta que la luz del color no pase de `max`. */
const honda = (c, max) => { let q = c; for (let k = 0; k <= 1 && lum(q) > max; k += .03) q = mez(c, '#000000', k); return q; };
/** Aclara hasta que se distinga del fondo con ese contraste. */
const clara = (c, fondo, min) => { let q = c; for (let k = 0; k <= 1 && contraste(q, fondo) < min; k += .03) q = mez(c, '#ffffff', k); return q; };
/** Lo acerca al fondo o lo aclara hasta que apenas se distinga: así lo encendido manda. */
const tenue = (c, fondo, k) => { let q = clara(c, fondo, k); for (let i = 0; i < 40 && contraste(q, fondo) > k * 1.08; i++) q = mez(q, fondo, .05); return q; };
/** El mismo tono a plena luz. */
const viva = c => { const v = rgb(c), k = 255 / Math.max(...v, 1); return hex(v.map(x => x * k)); };
export function paleta({ principal: p, segundo: s, acento: a, fondo = '#F5F5F3', tinta = '#0B0D1A', noche: nn }) {
  const base = nn || s, fuera = nn ? s : p, n0 = honda(mez(base, '#0a0a50', .12), .038), noche = [n0, mez(n0, '#00000a', .25), mez(n0, '#00000a', .7)], T = [tinta, '#ffffff'], sobre = c => tintaSobre(c, ['#ffffff', tinta]), fila = c => clara(c, n0, 4.4), gr = c => [c, mez(c, '#000000', .05), mez(c, '#000000', .13)];
  const oscura = mez(mez(p, s, .4), '#0a0614', .82);
  return { principal: p, segundo: s, acento: a, fondo, tinta, sobre: sobre(p), check: tintaSobre(a, [tinta, '#ffffff']), sombra: rgb(oscura).join(','), ola: [mez(p, '#ffffff', .82), mez(p, '#ffffff', .4)], chispa: s, cinta: [a, s, mez(p, '#ffffff', .6)],
    tarjetas: { principal: { g: gr(p), t: sobre(p) }, izquierda: { g: gr(s), t: sobre(s) }, derecha: { g: gr(a), t: sobre(a) } }, papeles: { principal: [p, sobre(p)], segundo: [s, sobre(s)], acento: [a, sobre(a)] }, confeti: [p, s, a, tinta, p, s],
    noche, butaca: tenue(mez(base, '#ffffff', .2), n0, 2.3), cifra: '#ffffff', cifra2: mez(base, '#ffffff', .88), filas: [a, a, a, a, ...[.3, .24, .18].map(k => mez(viva(fuera), '#ffffff', k))].map(fila), estallido: [p, a],
    metal: { claro: '#FAF8FF', uno: mez(p, '#ffffff', .36), dos: mez(s, '#ffffff', .27), hondo: mez(mez(s, '#8f8f9c', .72), '#ffffff', .22), negro: '#08070F' } };
}
