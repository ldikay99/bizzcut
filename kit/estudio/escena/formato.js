// Formatos, zona segura y mínimos de texto (docs/criterio.md y docs/06-piezas-html.md). Datos puros: sirve en Node y en la página.
export const FORMATOS = {
  '9x16': { W: 1080, H: 1920, zona: [64, 270, 940, 1440], min: { frase: 72, sola: 150, apoyo: 56, cta: 66 } },
  '4x5': { W: 1080, H: 1350, zona: [64, 135, 1016, 1215], min: { frase: 72, sola: 150, apoyo: 56, cta: 66 } },
  '1x1': { W: 1080, H: 1080, zona: [64, 64, 1016, 1016], min: { frase: 72, sola: 130, apoyo: 56, cta: 66 } },
  '16x9': { W: 1920, H: 1080, zona: [96, 54, 1824, 1026], min: { frase: 96, sola: 150, apoyo: 56, cta: 72 } },
};
const caja = (x0, y0, x1, y1) => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
/** Reparte el cuadro entre texto y objeto. No recorta: cada formato tiene su propio reparto.
 *  modo: 'texto-arriba' | 'texto-abajo' | 'partido' (texto, objeto, texto). `k` = parte que se lleva el texto. */
export function reparto(F, modo = 'texto-arriba', k = .38) {
  const [x0, y0, x1, y1] = F.zona, w = x1 - x0, h = y1 - y0, cx = F.W / 2;
  if (F.W > F.H) {
    const m = 70, a = w * .5, izq = caja(x0, y0 + h * .06, x0 + a - m, y1 - h * .06), der = caja(x0 + a, y0, x1, y1);
    if (modo === 'texto-abajo') return { ancho: true, texto: caja(x1 - a + m, izq.y, x1, izq.y + izq.h), objeto: caja(x0, y0, x1 - a, y1), alinea: 'izq', ancla: 'medio' };
    if (modo === 'partido') return { ancho: true, texto: caja(izq.x, izq.y, izq.x + izq.w, izq.y + izq.h * .5), abajo: caja(izq.x, izq.y + izq.h * .54, izq.x + izq.w, izq.y + izq.h), objeto: der, alinea: 'izq', ancla: 'abajo' };
    return { ancho: true, texto: izq, objeto: der, alinea: 'izq', ancla: 'medio' };
  }
  const v = F.H > 1700, fondo = v ? F.H - 250 : F.H - 40, sep = v ? 50 : 34; // en vertical el objeto puede bajar de la zona de texto; el texto no
  if (F.W === F.H) k = Math.max(k, .4);
  if (modo === 'texto-abajo') return { texto: caja(x0, y1 - h * k, x1, y1), objeto: caja(v ? 90 : x0, v ? 150 : 40, v ? F.W - 90 : x1, y1 - h * k - sep), ancla: 'arriba' };
  if (modo === 'partido') { const p = k * .5; return { texto: caja(x0, y0, x1, y0 + h * p), abajo: caja(x0, y1 - h * p, x1, y1), objeto: caja(v ? 90 : x0, y0 + h * p + sep, v ? F.W - 90 : x1, y1 - h * p - sep), ancla: 'arriba' }; }
  return { texto: caja(x0, y0, x1, y0 + h * k), objeto: caja(v ? 90 : x0, y0 + h * k + sep, v ? F.W - 90 : x1, fondo), ancla: 'arriba', cx };
}
