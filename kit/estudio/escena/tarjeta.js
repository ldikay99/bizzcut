// Tarjeta: pieza plana con grosor real y todo lo que lleve impreso. Los textos impresos quedan anotados para poder medirlos.
import { THREE, losa, malla, material, lienzo, textura, extruye, motor, D } from './tres.js';
import { compone, pinta, finEntrada } from './texto.js';
import { mez, alfa, tintaSobre, contraste } from './color.js';
import { limita } from './tiempo.js';
import { lado } from './idioma.js';
export function tarjeta(T, { w, h, color = T.color.papel, tinta, radio = T.material.radio * 100, grosor = T.material.grosor, vidrio = T.material.vidrio && color === T.color.papel, dibuja, clave, forma, liso = false, res = 1.5, bisel = .07, mat = {}, sobre } = {}) {
  const os = T.fondo.brasa || T.fondo.tipo === 'relieve'; tinta ||= tintaSobre(color, [T.color.tinta, '#ffffff', '#120c14', T.color.papel]);
  const k = Math.min(2, Math.max(.5, motor().E * res)), c = lienzo(w * k, h * k), x = c.getContext('2d'), tx = textura(c), s = Math.sign(T.luz.dir[0]), textos = [], g = forma ? extruye(forma, grosor, Math.min(bisel, grosor * .3), D(w), D(h), 6) : losa(D(w), D(h), grosor, D(radio), Math.min(bisel, grosor * .3));
  const cara = material(T, '#ffffff', { map: tx, envMapIntensity: .1, roughness: .6, clearcoat: contraste(color, '#ffffff') < 1.6 ? 0 : T.material.barniz * .3, specularIntensity: .35, ...(vidrio ? { transparent: true } : {}), ...(os && !vidrio ? { emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: .92 } : {}), ...(!os && (T.luz.gobo || contraste(color, '#ffffff') < 1.2) ? { emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: T.luz.gobo ? .36 : .1 } : {}), ...mat, filo: 0 }), canto = material(T, vidrio ? mez(color, T.color.acento, .25) : mez(color, contraste(color, '#fff') < 1.3 ? T.luz.colorSombra : '#ffffff', contraste(color, '#fff') < 1.3 ? .16 : .1), { filo: os ? 1.6 : 1, ...(os ? { emissive: color, emissiveIntensity: .3 } : {}) });
  if (os && !vidrio) cara.color.set('#5a5a5a'); else if (T.luz.gobo) cara.color.set('#d4d4d4'); // la sombra de la ventana o la palma pasa por encima sin apagar la letra
  const m = malla(g, [cara, canto]); let ultima;
  const fondo = () => {
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.scale(k, k); const q = x.createLinearGradient(s < 0 ? 0 : w, 0, s < 0 ? w * .7 : w * .3, h), a = vidrio ? .8 : 1, f = liso ? 0 : 1; q.addColorStop(0, alfa(mez(color, '#ffffff', .07 * f), a)); q.addColorStop(1, alfa(mez(color, contraste(color, '#fff') < 1.4 ? T.luz.colorSombra : '#000000', .1 * f), a)); x.fillStyle = q; x.fillRect(0, 0, w, h);
    if (vidrio) { const b = x.createLinearGradient(s < 0 ? 0 : w, 0, s < 0 ? w : 0, h); b.addColorStop(0, alfa(T.color.acento, .95)); b.addColorStop(.35, alfa(T.color.acento, .25)); b.addColorStop(1, alfa('#8fa6d8', .35)); x.strokeStyle = b; x.lineWidth = 3.5; x.beginPath(); x.roundRect(5, 5, w - 10, h - 10, Math.max(2, radio - 5)); x.stroke(); const r = x.createLinearGradient(0, 0, w, h); r.addColorStop(.3, 'rgba(255,255,255,0)'); r.addColorStop(.42, 'rgba(255,255,255,.045)'); r.addColorStop(.43, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, w, h); }
  };
  const o = { g: m, malla: m, w: D(w), h: D(h), pw: w, ph: h, color, tinta, textos, cara, canto,
    /** Imprime un texto dentro de la caja {x,y,w,h}. `desde` = segundo (de la escena) en que entra. */
    texto(l, { x: tx0 = 40, y = 40, w: tw = w - 80, h: th = h - 80, ancla = 'arriba', alinea = 'izq', desde = -9, entra = 'nada', clase = 'frase', fondo: fo = color, tinta: ti, adorno, hasta = 99, ...r } = {}) {
      const B = compone(T, l, { w: tw, h: th, alinea, modo: 'parejo', max: 120, min: 56, ...r }), px = tx0 + (alinea === 'centro' ? (tw - B.w) / 2 : lado(alinea) === 'der' ? tw - B.w : 0), py = y + (ancla === 'medio' ? (th - B.h) / 2 : ancla === 'abajo' ? th - B.h : 0); B.vel = Math.max(26, B.lineas.reduce((a, q) => a + q.runs.reduce((s, z) => s + z.s.length, 0), 0) / .8); const it = { B, x: px, y: py, desde, hasta, entra, clase, fondo: fo, tinta: ti || (fo === color ? tinta : tintaSobre(fo, [T.color.tinta, '#ffffff', '#120c14'])), malla: m, w, h, adorno, fin: desde + finEntrada(B, entra) }; textos.push(it); return it; },
    /** Vuelve a pintar la cara solo si algo cambió en el segundo t. */
    pon(t) { const f = (clave?.(t) ?? '') + (o.claveExtra?.(t) ?? '') + textos.map(i => (t < i.desde || t > i.hasta ? 0 : t > i.fin + .35 ? 1 : (t - i.desde).toFixed(3))).join(); if (f === ultima) return; ultima = f; fondo(); o.previo?.(x, w, h, t); dibuja?.(x, w, h, t); textos.forEach(i => t <= i.hasta && pinta(x, i.B, i.x, i.y, { t: i.entra === 'nada' ? (t < i.desde ? -1 : 9) : t - i.desde, entra: i.entra, fondo: i.fondo, tinta: i.tinta, sombra: false, cursor: true })); tx.needsUpdate = true; } };
  return o;
}
/** Placa a la medida de una línea de texto: rótulo con volumen. */
export function placa(T, linea, { px = 120, color = T.color.papel, tinta, rol = 'titulo', aire = .36, max = 900, min = 72, ...o } = {}) {
  const B = compone(T, linea, { w: max - 2 * px * aire, h: px * 4, max: px, min, rol, modo: 'parejo', alinea: 'izq' }), p = B.px * aire, w = B.w + 2 * p, h = B.h + p * 1.75, c = tarjeta(T, { w, h, color, tinta, ...o }); c.texto(linea, { x: p, y: p * .92, w: B.w + 4, h: B.h + 40, max: B.px, min, rol, clase: o.clase || 'frase' }); c.px = B.px; return c;
}
/** La misma placa en un solo renglón: achica la letra antes de partir la frase. */
export function placaUna(T, linea, o) { let px = o.px || 120, c; do { c = placa(T, linea, { ...o, px }); px *= .94; } while (c.textos[0].B.lineas.length > 1 && px > (o.min || 72)); return c.textos[0].B.lineas.length > 1 ? placa(T, linea, o) : c; }
export { limita, THREE };
