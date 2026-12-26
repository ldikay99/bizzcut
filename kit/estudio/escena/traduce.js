// Los textos de una pieza: sacarlos de pieza.json y volverlos a poner en otro idioma. Datos puros: sirve en Node y en la página.
// Nada del diseño pasa por aquí. Una traducción es idiomas/<código>.json, junto a pieza.json; se busca por lo que dice el texto original, no por su lugar.
import { numeros, pule } from './idioma.js';

// ---------- qué es texto ----------
const RAIZ = new Set(['pagina', 'titulo', 'proposito', 'nota', 'ejemplo', 'aviso', 'marca', 'negocio', 'traducir', 'letras', 'tipografia', 'letra', 'estilos', 'colores', 'variantes', 'formatos', 'persona', 'voz', 'objeto', 'objetos', 'obra', 'maquina']);   // campos de la raíz que no se ven en el video, o que son de la marca
const CLAVE = /^(id|tipo|forma|formato|estilo|composicion|camara|transicion|tono|nota|iconos?|logo\w*|simbolo|archivo|imagen|foto|figura|toma|luz|filtro|colores\w*|colors?|color|signo|entra|pagina|fondo|_.*)$/, NO_VALOR = /^(#[0-9a-f]{3,8}|@\S+|(https?:|data:)\S*|\S+\.(svg|png|jpe?g|webp|gif|mp4|mov|webm|m4v|glb|js|html|json|woff2?|ttf|otf|wav|mp3)|\S+@\S+\.\S+|(www\.)?[\w-]+(\.[\w-]+)*\.(com|net|org|co|io|app)(\/\S*)?)$/i;
const hayLetra = s => /\p{L}/u.test(s), esTexto = s => typeof s === 'string' && s.trim() !== '' && !NO_VALOR.test(s.trim());
const TX = ['titular', 'abajo', 'apoyo', 'accion'];
/** ¿El patrón «pantallas.*.titulo» cubre esta ruta? Un patrón cubre también lo que hay debajo. */
const cubre = (p, r) => { const a = p.split('.'), b = r.split('.'); return a.length <= b.length && a.every((k, i) => k === '*' || k === b[i]); };
/** Recorre los textos visibles: f({ ruta, v, libre }) recibe un texto o una lista de renglones y devuelve lo que queda en su lugar. `libre`: admite otra cantidad de renglones. */
function recorre(j, f) {
  const T = j.traducir || {}, si = [].concat(T.si || []), no = [].concat(T.no || []), renglones = [].concat(T.renglones || []), alguno = (l, r) => l.some(p => cubre(p, r));
  const mira = (o, k, ruta, fuera) => {
    const v = o[k], pide = alguno(si, ruta); if (alguno(no, ruta)) return; if (typeof v === 'string') { if (esTexto(v) && (pide || !fuera)) o[k] = f({ ruta, v, libre: false }); return; } if (!v || typeof v !== 'object') return;
    if (Array.isArray(v) && v.length && v.every(q => typeof q === 'string') && v.some(esTexto)) { if (pide || !fuera) o[k] = f({ ruta, v, libre: alguno(renglones, ruta) }); return; }
    for (const q of Object.keys(v)) mira(v, q, `${ruta}.${q}`, !pide && (fuera || !Array.isArray(v) && CLAVE.test(q)));
  };
  if (j.pagina) { for (const k of Object.keys(j)) mira(j, k, k, RAIZ.has(k) || CLAVE.test(k)); return j; }
  // Escenas del motor: se sabe qué campo es texto.
  const datos = (d, tipo, ruta) => { for (const k of Object.keys(d || {})) { const r = `${ruta}.${k}`; if (k === 'objeto' && typeof d[k] === 'string') continue; if (tipo === 'edicion' && ['texto', 'pantallas', 'vitrina'].includes(k)) { if (k !== 'texto' && Array.isArray(d[k])) d[k].forEach((q, i) => { if (q && typeof q === 'object') for (const c of ['lineas', 'palabra']) if (q[c]) mira(q, c, `${r}.${i}.${c}`, false); }); continue; } mira(d, k, r, CLAVE.test(k)); } };
  for (const [t, d] of Object.entries(j.comun || {})) datos(d, t, `comun.${t}`);
  (Array.isArray(j.escenas) ? j.escenas : []).forEach((e, i) => {
    if (!e || typeof e !== 'object') return; const r = `escenas.${i}`, fila = e.tipo === 'rafaga' || e.tipo === 'edicion', uno = (o, k, ruta) => { const v = o[k]; if (v == null || alguno(no, ruta)) return; if (Array.isArray(v) && v.some(q => q && typeof q === 'object')) { v.forEach((q, n) => (typeof q === 'string' ? esTexto(q) && (v[n] = f({ ruta: `${ruta}.${n}`, v: q, libre: false })) : q && mira(q, 't' in q ? 't' : 'texto', `${ruta}.${n}`, false))); return; } if ([].concat(v).some(esTexto)) { const s = f({ ruta, v, libre: !fila }); o[k] = s; } };
    if (e.textos && typeof e.textos === 'object' && !Array.isArray(e.textos)) TX.forEach(k => uno(e.textos, k, `${r}.textos.${k}`)); else uno(e, 'textos', `${r}.textos`); datos(e.datos, e.tipo, `${r}.datos`);
  }); return j;
}

const llave = v => JSON.stringify([].concat(v)), va = f => (f.va == null ? null : [].concat(f.va).some(s => String(s).trim()) || /^\s+$/.test(f.va) /* un espacio: ese texto se quita a propósito en este idioma */ ? f.va : null);
/** Los textos que hay que traducir, sin repetir: [{ dice, rutas, libre }]. Los números solos no salen: se convierten sin ayuda. */
export function saca(j) {
  const M = new Map(); recorre(structuredClone(j), ({ ruta, v, libre }) => { if ([].concat(v).some(hayLetra)) { const k = llave(v), q = M.get(k); if (q) { q.rutas.push(ruta); q.libre &&= libre; } else M.set(k, { dice: v, rutas: [ruta], libre }); } return v; }); return [...M.values()];
}
const pon = (o, ruta, v) => { const k = ruta.split('.'); let q = o; for (const p of k.slice(0, -1)) q = q[p] ??= {}; q[k.at(-1)] = v; };
/**
 * La pieza en otro idioma. `tr` es el contenido de idiomas/<código>.json. Devuelve { j, faltan, iguales, sobran, malas }:
 * j lleva los textos puestos; en cada escena queda `_original` con lo que decía, para que un dibujo que dependa del texto no cambie.
 */
export function traduce(j0, tr, { de = j0.idioma || 'es' } = {}) {
  const a = tr.idioma, filas = [].concat(tr.textos || []), G = new Map(), S = [], usadas = new Set(), faltan = [], iguales = [], malas = []; for (const f of filas) if (f.solo) S.push(f); else G.set(llave(f.dice), f);
  const j = structuredClone(j0); if (Array.isArray(j.escenas)) j.escenas.forEach((e, i) => { if (e && typeof e === 'object' && !j.pagina) e._original = structuredClone(j0.escenas[i]); }); const L = { id: a };
  recorre(j, ({ ruta, v, libre }) => {
    const k = llave(v); if (![].concat(v).some(hayLetra)) { const c = s => numeros(s, de, a); return Array.isArray(v) ? v.map(c) : c(v); }
    const f = S.find(q => llave(q.dice) === k && [].concat(q.solo).some(p => cubre(p, ruta))) || G.get(k), t = f && va(f); if (f) usadas.add(f); if (!t) { if (!faltan.some(q => llave(q.dice) === k)) faltan.push({ dice: v, ruta }); return v; }
    let r = [].concat(t).map(s => pule(String(s), L)); if (!libre && [].concat(v).length !== r.length) { malas.push({ dice: v, ruta, que: `lleva ${[].concat(v).length} ${[].concat(v).length > 1 ? 'partes' : 'parte'} y la traducción trae ${r.length}` }); while (r.length < [].concat(v).length) r.push(''); r.length = [].concat(v).length; }
    const m = s => [/\*[^*]+\*/, /==[^=]+==/].map(q => [].concat(s).some(p => q.test(p))).join(); if (m(v) !== m(r)) malas.push({ dice: v, ruta, que: 'tiene *acento* o ==resaltado== y la traducción no lleva lo mismo', leve: true }); if (llave(v) === llave(r) && !f.igual && !iguales.some(q => llave(q) === k)) iguales.push(v);
    return Array.isArray(v) || libre && r.length > 1 ? r : r[0];
  });
  for (const [r, v] of Object.entries(tr.cambia || {})) pon(j, r, v); return { j, faltan, iguales, malas, sobran: filas.filter(f => !usadas.has(f) && f.donde !== 'del kit') };
}
/** Los textos del kit («Antes», «Tu cliente») que trae la traducción, para `ponKit`. */
export const delKit = tr => Object.fromEntries([].concat(tr?.textos || []).filter(f => f.donde === 'del kit' && va(f)).map(f => [f.dice, pule([].concat(f.va).join(' '), { id: tr.idioma })]));
export const vacia = f => !va(f);
/** Todos los textos que se ven, también los números, y los de la marca. */
export function visibles(j) { const r = []; recorre(structuredClone({ ...j, traducir: { ...j.traducir } }), ({ v }) => { r.push(...[].concat(v)); return v; }); for (const m of [j.marca, j.negocio]) if (m && typeof m === 'object') for (const k of ['nombre', 'cuenta']) if (typeof m[k] === 'string') r.push(m[k]); return r.map(s => String(s).replace(/[*~]|==/g, '')); }
