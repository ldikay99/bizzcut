// Vitrina: un tablero de teclas con un estilo de texto en cada una. Arranca de cerca y borroso, se aleja y repite en bucle.
import { lienzo } from './tres.js';
import { componeTexto, pintaTexto } from './estilos_texto.js';
import { limita, sale, mezcla } from './tiempo.js';
import { alfa } from './color.js';
import { voz } from './idioma.js';
export const BUCLE = 2.967, PRISA = 1.35; // segundos de cada vuelta; en las teclas todo entra más rápido que en grande
/** Lo que se muestra si la pieza no dice otra cosa: un ejemplo de cada estilo. */
export const MUESTRAS = [['subraya', ['Texto *firme*']], ['firma', ['Una firma', '*Elegante*']], ['dorada', ['para que tu', '*Texto*', 'brille']], ['cartel', ['así se ve', '*EN GRANDE*', 'de cerca']], ['pluma', ['Estilo', '*Pluma*']], ['hielo', ['más', '*Color*', 'al texto']], ['sube', ['Palabras', 'que suben']], ['acento', ['Letras', '*vivas*', 'que juegan']], ['contorno', ['DETRÁS', '*en línea*']], ['menuda', ['una frase', '*Muy Tranquila*']], ['seleccion', ['esta', '*Selección*', 'dinámica']], ['barrido', ['*Pasa Rápido*']], ['brasa', ['la palabra', '*Fuerte*']], ['mano', ['Escrito', '*a mano*']], ['ovalo', ['*En Círculo*']]].map(([estilo, lineas]) => ({ estilo, lineas }));
export const queVitrina = v => (Array.isArray(v) && v.length ? v : MUESTRAS).map(m => (typeof m === 'string' ? MUESTRAS.find(q => q.estilo === m) || { estilo: m, lineas: [`*${m}*`] } : m)).map(m => (MUESTRAS.includes(m) ? { ...m, lineas: m.lineas.map(voz) } : m));
/** Prepara la vitrina para una caja. L: { tecla, canto, base, sombra }. Devuelve pinta(ctx, t). */
export function vitrina(T, muestras, caja, L, { columnas = 3 } = {}) {
  const { w, h } = caja, filas = Math.ceil(muestras.length / columnas), g = w * .0145, tw = (w - g * (columnas + 1)) / columnas, th = Math.min(tw * .66, (h * 1.1 - g * (filas - 1)) / filas), alto = th * filas + g * (filas - 1), y0 = (h - alto) / 2;
  const teclas = muestras.map((m, i) => {
    const c = i % columnas, f = Math.floor(i / columnas), x = g + c * (tw + g), y = y0 + f * (th + g), corte = f === 0 ? Math.max(0, -y) : 0, pie = f === filas - 1 ? Math.max(0, y + th - h) : 0, d = Math.hypot((c - (columnas - 1) / 2) * .8, f - (filas - 1) / 2);
    return { x, y, C: componeTexto(T, { estilo: m.estilo, lineas: m.lineas, color: m.color, signo: m.signo, caja: { x: x + tw * .07, y: y + corte + th * .1, w: tw * .86, h: th * .8 - corte - pie }, max: th * .5, min: 1, desde: m.desde ?? .03 + d * .16 }) };
  });
  const fin = Math.min(BUCLE - .1, Math.max(...teclas.map(q => q.C.fin)) / PRISA + .3), Z = 1.34, hojas = {};
  /** El tablero entero en el segundo t. Cuando todo llegó, se dibuja una vez y se guarda. */
  const tablero = (E, t) => {
    const k = Math.round(E * 1000), q = t >= fin ? fin : t, o = hojas[k] ||= { c: lienzo(w * E * Z, h * E * Z) }; if (o.t === q) return o.c; o.t = q; const x = o.c.getContext('2d'); x.setTransform(E * Z, 0, 0, E * Z, 0, 0); x.fillStyle = L.base; x.fillRect(0, 0, w, h);
    for (const p of teclas) {
      x.save(); x.beginPath(); x.roundRect(p.x, p.y, tw, th, th * .17); x.fillStyle = L.tecla; x.fill(); x.clip(); x.shadowColor = alfa(L.canto, .5); x.shadowBlur = th * .34 * E * Z; x.lineWidth = th * .07; x.strokeStyle = alfa(L.canto, .26); x.stroke(); x.shadowColor = 'transparent';
      const b = x.createLinearGradient(0, p.y, 0, p.y + th); b.addColorStop(0, alfa(L.canto, .75)); b.addColorStop(.5, alfa(L.canto, .22)); b.addColorStop(1, alfa(L.canto, .5)); x.lineWidth = th * .024; x.strokeStyle = b; x.stroke(); x.restore();
    }
    teclas.forEach(p => pintaTexto(x, p.C, q * PRISA)); return o.c;
  };
  return (x, t) => {
    const s = ((t % BUCLE) + BUCLE) % BUCLE, E = Math.hypot(x.getTransform().a, x.getTransform().b), k = mezcla(1.46, 1, sale(limita(s / 1.05))), bl = (1 - limita(s / .2)) * w * .022, c = tablero(E, s);
    x.save(); x.beginPath(); x.roundRect(caja.x, caja.y, w, h, w * .115); x.save(); x.shadowColor = alfa(L.sombra || '#000000', .45); x.shadowBlur = w * .06 * E; x.shadowOffsetY = w * .03 * E; x.fillStyle = L.base; x.fill(); x.restore(); x.clip();
    x.translate(caja.x + w / 2, caja.y + h / 2); x.scale(k, k); if (bl > .4) x.filter = `blur(${(bl * E).toFixed(1)}px)`; x.imageSmoothingQuality = 'high'; x.drawImage(c, -w / 2, -h / 2, w, h); x.restore();
  };
}
