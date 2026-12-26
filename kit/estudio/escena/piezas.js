// Piezas de interfaz con diseño propio: ficha con icono, globo de conversación, fila de lista, notificación.
import { THREE, D } from './tres.js';
import { compone } from './texto.js';
import { tarjeta } from './tarjeta.js';
import { icono } from './recursos.js';
import { mez, alfa, contraste, tintaSobre } from './color.js';
import { limita, resorte } from './tiempo.js';
import { espejo, rtl } from './idioma.js';
/** Figura redondeada con un radio por esquina (arriba izq, arriba der, abajo der, abajo izq), en píxeles. */
export function figura(w, h, r) { const [a, b, c, d] = r.map(q => D(Math.min(q, h / 2, w / 2))), x = D(w) / 2, y = D(h) / 2, s = new THREE.Shape(); s.moveTo(-x + d, -y); s.lineTo(x - c, -y); s.absarc(x - c, -y + c, c, -Math.PI / 2, 0); s.lineTo(x, y - b); s.absarc(x - b, y - b, b, 0, Math.PI / 2); s.lineTo(-x + a, y); s.absarc(-x + a, y - a, a, Math.PI / 2, Math.PI); s.lineTo(-x, -y + d); s.absarc(-x + d, -y + d, d, Math.PI, Math.PI * 1.5); return s; }
/** Tarjeta cuadrada con icono arriba y una o dos palabras abajo. */
export async function ficha(T, { icono: n, texto }, w, h, p) {
  const i = n && await icono(n, p.tinta, 2, 256), k = h * .4, c = tarjeta(T, { w, h, ...p, dibuja: x => i && x.drawImage(i, (w - k) / 2, h * .13, k, k) }); if (texto) c.texto(texto, { x: 14, y: h * (i ? .56 : .1), w: w - 28, h: h * (i ? .36 : .8), max: 92, min: 48, alinea: 'centro', ancla: 'medio', rol: 'apoyo', clase: 'ficha' }); return c;
}
/** Globo de conversación: la esquina recta dice quién habla. */
export function globoTexto(T, t, { max = 720, px = 96, min = 56, color, tinta, cola = 'izq', hora, desde = -9, escribe, grosor = T.id === 'papel' ? .06 : .8 } = {}) {
  const P = px * .55, B = compone(T, t, { w: max - 2 * P, h: 900, max: px, min, rol: 'apoyo', modo: 'parejo', alinea: 'izq' }), w = Math.max(B.w + 2 * P, px * 2.2), h = B.h + P * 1.7 + (hora ? 56 : 0), r = Math.min(px * .62, T.material.radio * 200 + 8), q = Math.min(r, px * .1), c = tarjeta(T, { w, h, color, tinta, forma: figura(w, h, cola === 'der' ? [r, r, q, r] : [r, r, r, q]), radio: r, grosor: Math.max(grosor, T.material.grosor), bisel: .13 });
  c.texto(t, { x: P, y: P * .85, w: B.w + 4, h: B.h + 40, max: B.px, min, rol: 'apoyo', clase: 'apoyo', desde: desde + (escribe ? .22 : 0), entra: escribe ? 'escribe' : 'nada' }); if (hora) c.texto(hora, { x: P, y: h - P * .5 - 50, w: w - 2 * P, h: 50, max: 44, min: 40, rol: 'apoyo', alinea: 'der', clase: 'hora' }); return c;
}
/** ¿Alguna de estas filas necesita dos renglones? Así todas las de una lista quedan iguales. */
export const apilan = (T, l, w, h, max) => h >= 230 && l.some(q => { if (!q.valor) return false; const m = s => compone(T, s, { w: 1e4, h: 1e4, max, min: 56, rol: 'apoyo', modo: 'parejo' }).w, R = Math.min(h * .27, 74); return max * (w - 2 * R - Math.min(h * .25, 56) - 120) / (m(q.texto) + m(q.valor)) < 72; });
/** Fila ancha: círculo que se marca (o icono), texto y valor a la derecha; si no caben a buen tamaño, el valor baja a un segundo renglón. */
export async function fila(T, { icono: n, texto, valor }, w, h, p, { marca = 99, desde = -9, max = 92, apila } = {}) {
  const u0 = s => compone(T, s, { rol: 'apoyo', modo: 'parejo', min: 56, w: 1e4, h: 1e4, max: 100 }).w, v_ = espejo(w), sin = valor && !apila && 100 * (w - 2 * Math.min(h * .27, 74) - Math.min(h * .25, 56) - 120) / (u0(texto) + u0(valor)) < 60; /* si no caben los dos, sale el icono: manda el texto */ const c0 = T.color, i = n && !sin && await icono(n, p.tinta, 2.1, 256), R = Math.min(h * .27, 74), cx0 = R + Math.min(h * .25, 56), cx = rtl() ? w - cx0 : cx0, ac = [c0.acento, c0.papel, c0.oscuro, c0.tercero, c0.principal].find(q => contraste(q, p.color) > 1.9) || p.tinta, at = tintaSobre(ac, ['#ffffff', c0.tinta]), dib = (x, W, H, t) => {
    if (i) x.drawImage(i, cx - R * 1.05, H / 2 - R * 1.05, R * 2.1, R * 2.1); else if (!sin) { x.lineWidth = 7; x.strokeStyle = alfa(p.tinta, .35); x.beginPath(); x.arc(cx, H / 2, R, 0, 7); x.stroke(); const k = resorte(t - marca, .35, .5); if (t > marca) { x.fillStyle = ac; x.beginPath(); x.arc(cx, H / 2, (R + 4) * Math.max(0, k), 0, 7); x.fill(); x.strokeStyle = at; x.lineWidth = R * .3; x.lineCap = x.lineJoin = 'round'; const g = limita((t - marca - .08) / .2), P = [[-.42, .04], [-.1, .36], [.46, -.32]].map(([a, b]) => [cx + a * R, H / 2 + b * R]); x.beginPath(); x.moveTo(...P[0]); const a = limita(g * 2.6), b = limita((g * 2.6 - 1) / 1.6); x.lineTo(P[0][0] + (P[1][0] - P[0][0]) * a, P[0][1] + (P[1][1] - P[0][1]) * a); if (b) x.lineTo(P[1][0] + (P[2][0] - P[1][0]) * b, P[1][1] + (P[2][1] - P[1][1]) * b); if (g) x.stroke(); } }
  }, c = tarjeta(T, { w, h, ...p, clave: t => limita((t - marca) / .7).toFixed(3), dibuja: dib }), x0 = sin ? 40 : cx0 + R + 36, util = w - x0 - 44, O = { rol: 'apoyo', modo: 'parejo', alinea: 'izq', min: 56 }, una = (s, px) => compone(T, s, { ...O, w: 1e4, h: 1e4, max: px }).w;
  if (!valor) { c.texto(texto, v_({ x: x0, y: 0, w: util, h, max, min: 56, rol: 'apoyo', ancla: 'medio', clase: 'apoyo', desde })); return c; }
  const px = Math.min(max, max * (util - 40) / (una(texto, max) + una(valor, max))); if (apila === undefined ? px >= 72 || h < 230 : !apila) { const vw = una(valor, px); c.texto(texto, v_({ ...O, x: x0, y: 0, w: util - vw - 24, h, max: px, ancla: 'medio', clase: 'apoyo', desde })); c.texto(valor, v_({ ...O, x: w - 44 - vw, y: 0, w: vw + 4, h, max: px, ancla: 'medio', clase: 'apoyo', desde })); return c; }
  c.texto(texto, v_({ ...O, x: x0, y: h * .12, w: util, h: h * .4, max, ancla: 'medio', clase: 'apoyo', desde })); c.texto(valor, v_({ ...O, x: x0, y: h * .5, w: util, h: h * .4, max, ancla: 'medio', clase: 'apoyo', desde })); return c;
}
export { mez };
