// LETRA: mide, parte en renglones y acomoda. Nunca aplasta: primero baja el tamaño, después parte el renglón y, si aun así no cabe, avisa.
import { avisa } from './datos.js';
const m = document.createElement('canvas').getContext('2d');
/** Pone la letra en un lienzo. fam: 'T' titulares, 'C' chat. */
export function pon(c, px, { fam = 'C', peso = fam === 'T' ? 800 : 600, ancha = true } = {}) { c.font = `${peso} ${px}px ${fam === 'T' ? 'Titulo' : 'Chat'}`; c.fontStretch = fam === 'T' && ancha ? 'semi-expanded' : 'normal'; c.letterSpacing = fam === 'T' ? '0px' : `${-px * .018}px`; c.textBaseline = 'alphabetic'; }
export const mide = (s, px, o) => { pon(m, px, o); return m.measureText(s).width; };
/** «Y perdiste *al cliente*» → palabras, con las que van entre asteriscos marcadas. */
export const fichas = s => { let d = 0; const R = []; for (const t of String(s ?? '').split(/(\*)/)) { if (t === '*') { d ^= 1; continue; } for (const w of t.split(/\s+/)) if (w) R.push({ s: w, d }); } return R; };
export const liso = s => fichas(s).map(w => w.s).join(' ');
const corridas = L => { const R = []; for (const w of L) { const u = R.at(-1); if (u && u.d === w.d) u.s += ' ' + w.s; else R.push({ ...w }); } return R; };
/** Reparte n palabras en k renglones para que el más ancho sea lo más corto posible. */
function reparte(n, k, ancho) { const memo = {}, f = (i, q) => memo[i + '/' + q] ||= q === 1 ? [ancho(i, n), [[i, n]]] : (() => { let b = [Infinity, []]; for (let j = i + 1; j <= n - q + 1; j++) { const a = ancho(i, j); if (a >= b[0]) break; const [r, L] = f(j, q - 1), w = Math.max(a, r); if (w < b[0]) b = [w, [[i, j], ...L]]; } return b; })(); return f(0, Math.min(n, k))[1]; }
/** Busca renglones y tamaño. `max` ancho, `px` tamaño ideal, `basta` tamaño con el que se acepta quedarse en menos renglones, `min` el menor permitido, `lineas` cuántos caben. */
export function acomoda(texto, { max, px, min, piso = () => 1e4, basta = min, lineas = 1, holgura = () => 0, que, escena, tope = '', ...o }) {
  const W = fichas(texto); if (!W.length) return { px, L: [], n: 0 }; const mira = R => px => R.reduce((a, r) => a + mide(r.s, px, o) + holgura(px, r), 0) + (R.length - 1) * mide(' ', px, o); let mejor;
  for (let n = 1; n <= Math.min(lineas, W.length); n++) { const L = reparte(W.length, n, (i, j) => mira(corridas(W.slice(i, j)))(px) * (i && W[i].d && W[i - 1].d ? 1.6 : 1)).map(([i, j]) => corridas(W.slice(i, j))), g = Math.max(...L.map(R => mira(R)(px))); let q = Math.min(px, piso(n), Math.floor(px * max / g * 2) / 2); while (q > 8 && Math.max(...L.map(R => mira(R)(q))) > max) q -= .5; if (!mejor || q > mejor.px + 1) mejor = { px: q, L, n }; if (q >= basta) break; }
  if (mejor.px < min) avisa(`«${liso(texto)}» quedó de ${Math.round(mejor.px)} px y el mínimo es ${min}. Acórtalo${tope ? ' ' + tope : ''}.`, escena); return mejor;
}
/** Un renglón que se puede cortar con «…», como hace cualquier chat con los nombres largos. */
export function recorta(s, { max, px, min, nombre, ...o }) { s = liso(s); while (px > min && mide(s, px, o) > max) px -= .5; if (mide(s, px, o) <= max) return { px, s }; if (nombre) for (let W = s.split(' '), n = W.length - 1; n > 0; n--) { const c = W.slice(0, n).join(' ').replace(/(\s(de|del|la|las|los|el|y|e|san|santa))+$/i, ''); if (mide(c, px, o) <= max) return { px, s: c }; } let t = s; while (t.length > 1 && mide(t.trimEnd() + '…', px, o) > max) t = t.slice(0, -1); return { px, s: t.trimEnd() + '…', cortado: s }; }
/** Cuánto hay que encoger una pila para que quepa aun con cada caja en su mínimo (1 = nada). */
export const encoge = (I, espacio) => Math.min(1, espacio / I.reduce((a, i, n) => a + (i.min ?? i.h) + (n < I.length - 1 ? i.sepMin ?? 10 : 0), 0));
/** Apila cajas entre dos alturas. Si no caben a su tamaño, cada una cede hasta su mínimo. items: [{h, min, sep, sepMin}] de arriba abajo; devuelve [{y, h}]. */
export function columna(I, alto, bajo, escena) {
  const pide = I.reduce((a, i, n) => a + i.h + (n < I.length - 1 ? i.sep ?? 20 : 0), 0), menos = I.reduce((a, i, n) => a + (i.min ?? i.h) + (n < I.length - 1 ? i.sepMin ?? 10 : 0), 0), cabe = alto - bajo, k = pide <= cabe ? 0 : Math.min(1, (pide - cabe) / Math.max(1, pide - menos)); if (menos > cabe + 1) avisa(`Los textos de esta escena ocupan ${Math.round(menos - cabe)} px de más. Acorta el más largo.`, escena);
  let y = alto; return I.map(i => { const h = i.h + ((i.min ?? i.h) - i.h) * k, r = { y: y - h / 2, h }; y -= h + (i.sep ?? 20) + ((i.sepMin ?? 10) - (i.sep ?? 20)) * k; return r; });
}
