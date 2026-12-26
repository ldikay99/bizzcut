// De dónde sale cada letra, visto desde Node: las que pide la pieza por nombre o archivo y las que suplen a las del estilo en otro alfabeto.
// El catálogo y las descargas son de kit/letras/letras.mjs; aquí solo se decide cuáles y se le dan a la página como direcciones (?letras=).
import path from 'node:path'; import fs from 'node:fs';
import { RAIZ, rutaWeb } from './exporta/sistema.mjs'; import { ficha as idiomaDe } from './escena/idioma.js';
const CATALOGO = path.join(RAIZ, 'kit/letras/indice.json'); let cat; const catalogo = async () => (fs.existsSync(CATALOGO) ? cat ||= await import('../letras/letras.mjs') : null);
export const PAPELES = { titulo: 'titulares', acento: 'la palabra con *asteriscos*', apoyo: 'textos de apoyo, chats y tarjetas', datos: 'cifras y números grandes' };
const ALFABETO = { Cyrl: 'cirilico', Grek: 'griego', Hans: 'chino', Hant: 'chino-tradicional', Jpan: 'japones', Kore: 'coreano', Arab: 'arabe', Hebr: 'hebreo', Deva: 'hindi', Thai: 'tailandes', Beng: 'bengali', Taml: 'tamil', Telu: 'telugu', Gujr: 'gujarati', Guru: 'gurmukhi', Knda: 'kannada', Mlym: 'malayalam', Sinh: 'sinhala', Khmr: 'jemer', Laoo: 'lao', Mymr: 'birmano', Armn: 'armenio', Geor: 'georgiano', Ethi: 'etiope' };
/** Alfabeto del catálogo que necesita un idioma. */
export function alfabetoDe(id) { const f = idiomaDe(id); if (f.escritura === 'Latn') return id.startsWith('vi') ? 'vietnamita' : /^(es|en|pt|fr|de|it|nl|ca|gl|eu|sv|da|nb|no|fi|is|id|ms|sw|af|ga|tl)\b/.test(id) ? 'latino' : 'latino-extendido'; return ALFABETO[f.escritura] || null; }
/** Las familias del motor, con su nombre en el catálogo: la versión completa trae más alfabetos que el recorte del kit. */
const DEL_KIT = { Inter: 'Inter', 'Instrument Serif': 'Instrument Serif', Archivo: 'Archivo', Outfit: 'Outfit', Fraunces: 'Fraunces', Anton: 'Anton', Bricolage: 'Bricolage Grotesque', Kaushan: 'Kaushan Script', Caveat: 'Caveat', 'Bodoni Moda': 'Bodoni Moda', 'DM Mono': 'DM Mono', 'Plus Jakarta Sans': 'Plus Jakarta Sans', 'JetBrains Mono': 'JetBrains Mono' };
/** Reemplazos más parecidos que el general, para letras del kit de forma muy marcada. */
const PARECIDA = { Anton: { cirilico: 'Sofia Sans Extra Condensed', griego: 'Sofia Sans Extra Condensed' } }, SIN_DISPLAY = ['chino']; // en chino, la display del catálogo es delgada: suple la sans en su peso más grueso
/** De una familia con muchos archivos sueltos, los pesos que de verdad se usan. */
const poda = l => (l.length <= 6 ? l : l.filter(a => (a.cursiva ? [400, 700] : [400, 600, 700, 800, 900]).includes(a.peso)));
const web = (f, mal) => ({ nombre: f.nombre, clase: f.categoria || undefined, archivos: poda(f.archivos).map(a => { const url = rutaWeb(a.ruta); if (!url) mal(`La letra «${path.basename(a.ruta)}» está fuera de la carpeta de la pieza: cópiala junto a pieza.json.`); return { url, ...(a.peso ? { peso: a.peso } : {}), ...(a.cursiva ? { cursiva: true } : {}), ...(a.ejes ? { ejes: Object.fromEntries(Object.entries(a.ejes).filter(([k]) => ['wght', 'wdth'].includes(k))) } : {}) }; }) });
/**
 * Lo que la página necesita: { familias, roles, idioma, mismas } o null si la pieza no pide letras y el idioma va con las del kit.
 * `letras` de pieza.json: { "titulo": "Playfair Display", "apoyo": { "archivo": "mi-letra.ttf" }, "datos": { "familia": "Oswald", "peso": 600 } }.
 */
export async function letrasPara({ letras, idioma, original, dir, familias = Object.keys(DEL_KIT) }, mal = m => { throw new Error(m); }) {
  const R = { familias: {}, roles: {} }, C = await catalogo(), sin = 'No está el catálogo de letras (kit/letras/indice.json).';
  for (const [papel, v] of Object.entries(letras || {})) {
    if (!PAPELES[papel]) mal(`letras.${papel} no existe. Los papeles son: ${Object.entries(PAPELES).map(([k, d]) => `${k} (${d})`).join(', ')}.`); const q = typeof v === 'string' ? (/\.(ttf|otf|woff2?)$/i.test(v) ? { archivo: v } : { familia: v }) : v || {}; if (!q.archivo && !q.familia) continue;
    const pares = Array.isArray(q.archivo) ? q.archivo : q.archivo ? [q.archivo] : null, nombre = pares ? `Letra de ${papel}` : q.familia; let f;
    try { if (pares) { if (!C) mal(sin); const l = pares.map(a => C.propia(path.resolve(dir, a.archivo || a))); f = { ...l[0], nombre: l[0].nombre, categoria: q.clase || null, archivos: l.map((x, i) => ({ ...x.archivos[0], peso: pares[i].peso || (pares.length === 1 ? null : undefined), cursiva: !!pares[i].cursiva })) }; } else if (!R.familias[nombre]) { if (!C) mal(sin); f = await C.traer(nombre); } } catch (e) { mal(`letras.${papel}: ${e.message}`); }
    if (f) R.familias[nombre] = web(f, mal); R.roles[papel] = { familia: nombre, ...(q.peso ? { peso: q.peso } : {}), ...(q.cursiva ? { cursiva: true } : {}) };
  }
  if (idioma) {
    const alfa = alfabetoDe(idioma);
    if (C && alfa) {
      const cubre = f => f && f.incluida && f.alfabetos.includes(alfa); R.mismas = {}; for (const n of familias) { const f = C.familia(DEL_KIT[n] || n); if (cubre(f)) R.mismas[n] = web(await C.traer(f.nombre), mal); else if (PARECIDA[n]?.[alfa]) R.mismas[n] = web(await C.traer(PARECIDA[n][alfa]), mal); }
      R.idioma = {}; for (const c of ['sans', 'serif', 'display', 'manuscrita', 'mono']) { if (c === 'display' && SIN_DISPLAY.includes(alfa)) continue; const f = C.paraAlfabeto(alfa === 'latino-extendido' ? 'latino' : alfa, { categoria: c, peso: ['display', 'manuscrita'].includes(c) ? 400 : 700 /* muchas de estas traen un solo peso, ya grueso */ }); if (!f) continue; const ya = Object.values(R.idioma).find(q => q.nombre === f.nombre); if (!ya) R.idioma[c] = web(await C.traer(f.nombre), mal); }
    }
  }
  void original; return Object.keys(R.roles).length || R.idioma ? R : null;
}
