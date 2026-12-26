// Lo que usa la página para leer su pieza, ya en el idioma elegido. Lo usan el motor y las páginas propias:
//   import { leePieza, letrasListas } from '/kit/estudio/escena/datos.js';   const { P, ruta } = await leePieza();   … carga tus letras …   await letrasListas({ Titulo: { clase: 'sans' } });
import { EN, ponIdioma, ponKit, voz, USADAS, descuidos, MIRA, letras as grafemas } from './idioma.js';
import { traduce, delKit, visibles } from './traduce.js';
import { LETRAS, prepara, suple, carga, clase, enNinguna, sinLetra, suplencias, pesosFlojos, pintado } from './letras.js';
export * from './idioma.js';
export { LETRAS, carga, clase, suplencias, pesosFlojos };
const Q = new URLSearchParams(location.search);
export const PIEZA = { P: null, original: null, idioma: 'es', de: 'es', faltan: [], base: null };
window.__idioma = {
  avisos: () => avisosIdioma(),
  /** Recorre la pieza en su idioma y cuenta qué textos usó: los del kit, el sitio que tuvo cada uno y los que están escritos en el código, fuera de los datos. */
  async textos() {
    const p = window.pieza, m = window.__idioma.paso || (e => { const n = Math.max(2, Math.ceil((e.b - e.a) / .45)); return Array.from({ length: n }, (_, i) => e.a + (e.b - e.a) * (i + .7) / n); }); /* seguido: hay paneles del kit que se ven medio segundo */ for (const e of p.escenas) for (const t of m(e)) await p.dibuja(Math.min(t, p.dur - .01)); const llano = s => String(s).toLowerCase().replace(/[\s*~«»"]|==/g, ''), todo = llano([...textoVisible(), ...USADAS].join('')), sueltos = [...pintado(), ...document.body.innerText.split('\n')].map(s => s.trim()).filter(s => (s.match(/\p{L}/gu) || []).length > 2 && !todo.includes(llano(s)));
    return { usadas: [...USADAS], medidas: MIRA.medidas, sueltos: [...new Set(sueltos)].slice(0, 40), suplencias: suplencias() };
  },
};
/**
 * Lee pieza.json (de ?pieza= o el que está al lado) y, si la dirección trae ?idioma=, le pone los textos de idiomas/<idioma>.json.
 * Devuelve { P, original, base, ruta, idioma }: P son los datos listos para dibujar; `ruta` completa las rutas de archivos, que se cuentan desde pieza.json.
 */
export async function leePieza() {
  const base = new URL(Q.get('pieza') || 'pieza.json', location.href), abre = async (u, que) => { const r = await fetch(u).catch(() => ({ ok: false })); if (!r.ok) throw new Error(`No encontré ${que}.`); try { return JSON.parse((await r.text()).replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`${decodeURI(u.pathname.split('/').pop())} está mal escrito: ${e.message}. Casi siempre es una coma o una comilla.`); } };
  const J = await abre(base, decodeURI(base.pathname)), de = J.idioma || 'es', a = Q.get('idioma') || de; let P = J; ponIdioma(a, a === de); document.documentElement.lang = a;
  if (a !== de) { const tr = await abre(new URL(`idiomas/${a}.json`, base), `la traducción idiomas/${a}.json`); tr.idioma = a; const r = traduce(J, tr, { de }); P = r.j; PIEZA.faltan = r.faltan; ponKit(delKit(tr)); PIEZA.kit = delKit(tr); } prepara();
  const ruta = f => (!f || /^(data:|https?:|blob:)/.test(f) ? f : new URL(f, base).href); return Object.assign(PIEZA, { P, original: J, base, ruta, idioma: a, de });
}
/** Todo lo que se va a leer en pantalla, junto: para saber qué letras hacen falta. */
export const textoVisible = () => [...visibles(PIEZA.P || {}), ...Object.values(PIEZA.kit || {}), '0123456789'];
/**
 * Después de cargar las letras de la página y antes de medir nada: pone la que supla los caracteres que falten en cada una.
 * L: { familia: { clase: 'sans' | 'serif' | 'manuscrita' | 'mono' | 'display', pesos: [{ peso: 700, ital: false }] } }. Sin `clase`, se deduce del nombre.
 */
export async function letrasListas(L) {
  if (EN.original && !Q.has('vigila')) return; /* en el idioma original todo va como siempre */ const t = textoVisible(); await suple(L, t); if (Q.has('vigila')) return; const q = await enNinguna(L, t); if (q.length) throw new Error(`Faltan letras para ${EN.nombre}: ninguna fuente de la pieza trae ${q.slice(0, 12).join(' ')}. Corre «revisa» para ver cómo arreglarlo.`);
}
/** Anota cuánto cabe en un sitio, para decírselo a quien traduce: `renglones` de `ancho` píxeles con letra de `px`. */
export const cabe = (texto, { ancho, renglones = 1, px }) => { if (MIRA.on) MIRA.medidas.push({ s: [].concat(texto).join(' '), w: ancho, renglones, px }); };
/** La familia que pide la pieza para un papel (`letras.titulo`, `apoyo`, `datos`), ya cargada con el nombre que use la página. false si la pieza no pide ninguna. */
export async function letraPedida(papel, nombre, pesos) { const f = LETRAS.familias[LETRAS.roles[papel]?.familia]; if (!f) return false; await carga(nombre, f, pesos || [{ peso: LETRAS.roles[papel].peso || 700 }]); return true; }
/** Qué carácter tiene la letra pedida para un papel: 'sans', 'serif', 'display'… */
export const claseDe = papel => LETRAS.familias[LETRAS.roles[papel]?.familia]?.clase;
/** Para una plantilla que solo se ha compuesto con idiomas de palabras separadas y de izquierda a derecha: en los demás, `revisa` avisa que hay que mirarla. */
export const soloProbada = () => { PIEZA.sinProbar = !EN.original && !!(EN.lee || EN.corrida || EN.une || EN.dir === 'rtl'); };
/** Avisos de idioma para el `revisa` de cualquier página. Se llama después de dibujar. */
export async function avisosIdioma() {
  const A = [], di = (nivel, que, escena = 'idioma') => A.push({ nivel, escena, que }), corta = s => (String(s).length > 34 ? String(s).slice(0, 32) + '…' : s);
  for (const { familia, letras, en } of await sinLetra()) di('error', `La letra ${familia.replace(/^Pedida /, '')} no trae ${letras.slice(0, 12).join(' ')} (sale en «${corta(en)}») y ninguna la suple. Pon otra en "letras" o cambia esos caracteres.`);
  for (const p of pesosFlojos()) di('aviso', `La letra ${p.familia.replace(/^Pedida /, '').replace(/·.*/, ' en ' + EN.nombre)} no tiene el peso ${p.pide}: sale en ${p.da}.`);
  if (PIEZA.sinProbar) di('aviso', `Esta plantilla no se ha probado en ${EN.nombre}: los renglones y el orden de los elementos pueden no quedar bien. Mira cada frase en la hoja.`);
  if (!EN.original) { const vistos = new Set(); for (const s of visibles({ ...PIEZA.P, marca: null, negocio: null })) for (const d of descuidos(s)) if (!vistos.has(d + s)) { vistos.add(d + s); if (/alfabeto/.test(d) && !/\p{Ll}{3}/u.test(s)) continue; di('aviso', `«${corta(s)}» ${d}.`); } if (!EN.probada) di('aviso', `El alfabeto ${EN.alfabeto} no se ha probado en el kit: mira cada frase en la hoja con alguien que lo lea.`); for (const s of USADAS) if (!(s in (PIEZA.kit || {}))) di('error', `«${s}» lo pone el kit y falta en idiomas/${EN.id}.json. Corre: idiomas <carpeta> --a ${EN.id}`); }
  return A;
}
export { grafemas, voz };
