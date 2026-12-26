// LETRAS. Carga las tres familias y encoge cada texto hasta que quepa. Nada se corta: lo que queda pequeño o no cabe se anota y lo cuenta revisa().
import { letrasListas, letraPedida, claseDe, soloProbada, EN, palabras } from '/kit/estudio/escena/datos.js';
export const TITULOS = 'PiezaTitulos', TARJETAS = 'PiezaTarjetas', TITULAR = 'PiezaTitular';
/** Archivos que no abrieron y textos que hubo que encoger. */
export const faltan = [], medidas = new Map();
export async function cargaLetras(t, ruta) {
  const L = [[TITULOS, '200 540', t.titulos.fina], [TITULOS, '541 700', t.titulos.media], [TITULOS, '701 900', t.titulos.gruesa], [TARJETAS, '400 549', t.tarjetas.normal], [TARJETAS, '550 900', t.tarjetas.fuerte], [TITULAR, '400 900', t.tarjetas.titular]];
  const P = { [TITULOS]: ['titulo', [480, 620, 800]], [TARJETAS]: ['apoyo', [450, 650]], [TITULAR]: ['titulo', [700]] }, puestas = {}, pesos = l => l.map(peso => ({ peso })); for (const [n, [papel, l]] of Object.entries(P)) puestas[n] = await letraPedida(papel, n, pesos(l)); // «letras» en pieza.json manda
  await Promise.all(L.filter(([fam]) => !puestas[fam]).map(async ([fam, weight, a]) => { try { document.fonts.add(await new FontFace(fam, `url("${ruta(a)}")`, { weight }).load()); } catch { faltan.push(a || `la letra ${fam}`); } }));
  soloProbada(); await letrasListas(Object.fromEntries(Object.entries(P).map(([n, [papel, l]]) => [n, { clase: puestas[n] ? claseDe(papel) : 'sans', pesos: pesos(l) }])));
}
export function letra(k, px, { peso = 480, fam = TITULOS, tr = 0, aire = .09 } = {}) { k.font = `${peso} ${px}px ${fam}, sans-serif`; k.letterSpacing = tr * px + 'px'; k.wordSpacing = aire * px + 'px'; }
/** Ancho real de lo dibujado, no el teórico. */
export const ancho = (k, t) => { const m = k.measureText(t); return Math.max(m.width, m.actualBoundingBoxRight + m.actualBoundingBoxLeft); };
/**
 * Tamaño con que `t` cabe en `max` píxeles, sin pasar de `px`. `nota` = { id, escena, rol, k }: `k` dice cuántos píxeles de pantalla vale cada uno.
 * Los roles y su mínimo están en revisa.js.
 */
export function cabe(k, t, px, max, o = {}, nota = null) {
  letra(k, px, o); const a = ancho(k, t), q = a > max ? px * max / a : px; letra(k, q, o);
  if (nota) medidas.set(nota.id, { ...nota, texto: String(t), px: q, pedido: px }); return q;
}
/** Parte un texto en renglones con el mayor tamaño posible dentro de `w`×`h`. Un \n en el texto obliga a cambiar de renglón. Devuelve { px, ls, salto }. */
export function parrafo(k, t, px, w, h, o = {}, nota = null, salto = 1.27) {
  const partes = String(t).trim().split(/\s*\n\s*/).map(r => (EN.original ? r.split(/\s+/) : palabras(r))), une = EN.original ? (a, b) => a + ' ' + b : (a, b) => a + b; let q = px, ls = [];
  for (; q > 8; q *= .97) { letra(k, q, o); ls = []; for (const pal of partes) { let l = ''; for (const p of pal) { const n = l ? une(l, p) : p; if (l && ancho(k, n.trimEnd()) > w) { ls.push(l); l = p; } else l = n; } ls.push(l); } if (!EN.original) ls = ls.map(x => x.trim()); if (ls.every(x => ancho(k, x) <= w) && (ls.length - 1) * salto * q + q * .95 <= h) break; }
  if (nota) medidas.set(nota.id, { ...nota, texto: String(t).replace(/\s*\n\s*/g, ' '), px: q, pedido: px }); return { px: q, ls, salto: salto * q };
}
