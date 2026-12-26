// Idioma: partir, contar, poner en mayúsculas y escribir números como se hace en cada lengua. Usa lo que ya traen Node y el navegador (Intl).
// Con el idioma original de la pieza nada de esto cambia el dibujo: las reglas de siempre siguen igual.

// ---------- escrituras ----------
// lee: segundos por letra (sin espacios entre palabras) · muestra: letra que marca el alto · aire: espacio extra entre renglones, en em · junta: cuánto queda del apretado entre letras del estilo · une: las letras se enlazan y no se separan nunca
const ESCRITURAS = {
  Latn: { alfabeto: 'latino', junta: 1 }, Cyrl: { alfabeto: 'cirílico', junta: .7 }, Grek: { alfabeto: 'griego', junta: .7 },
  Hans: { alfabeto: 'chino', lee: .13, muestra: '国', junta: 0, llena: true }, Hant: { alfabeto: 'chino', lee: .13, muestra: '國', junta: 0, llena: true }, Jpan: { alfabeto: 'japonés', lee: .15, muestra: '国', junta: 0, llena: true },
  Kore: { alfabeto: 'coreano', muestra: '한', junta: .4, llena: true },
  Arab: { alfabeto: 'árabe', dir: 'rtl', muestra: 'أل', aire: .16, junta: 0, une: true }, Hebr: { alfabeto: 'hebreo', dir: 'rtl', muestra: 'ש', junta: .4 },
  Deva: { alfabeto: 'devanagari', muestra: 'हिं', aire: .16, junta: 0, une: true }, Thai: { alfabeto: 'tailandés', muestra: 'ที่', aire: .16, junta: 0, corrida: true },
};
const PROBADAS = new Set(Object.keys(ESCRITURAS)), ALIAS = { chino: 'zh', 'chino simplificado': 'zh', 'chino tradicional': 'zh-Hant', mandarin: 'zh', 'zh-cn': 'zh', 'zh-tw': 'zh-Hant', 'zh-hk': 'zh-Hant', 'zh-hans': 'zh', original: '', arabe: 'ar', farsi: 'fa', persa: 'fa', brasileno: 'pt', 'portugues de brasil': 'pt', castellano: 'es', ingles: 'en', flamenco: 'nl', iw: 'he' };
const llano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const LISTA = 'es en pt fr it de nl ca gl eu ru uk bg sr mk be kk el vi zh ja ko ar fa ur he hi mr ne th tr az pl cs sk sl hr bs hu ro sq lt lv et fi sv da nb is ga cy mt id ms tl sw af'.split(' ');
let nombres; const NOMBRES = () => nombres ||= new Intl.DisplayNames(['es'], { type: 'language' });
/** Código de un idioma escrito como sea: «ruso», «Chinese», «zh-CN», «PT». null si no se reconoce. */
export function codigo(v) {
  const s = llano(v); if (s in ALIAS) return ALIAS[s]; const n = LISTA.find(c => llano(NOMBRES().of(c)) === s) || LISTA.find(c => llano(new Intl.DisplayNames(['en'], { type: 'language' }).of(c)) === s); if (n) return n;
  try { const [c] = Intl.getCanonicalLocales(String(v).trim().replace('_', '-')); return /^[a-z]{2,3}(-|$)/.test(c) && NOMBRES().of(c) !== c ? c : null; } catch { return null; }
}
const memo = {};
/** Todo lo que hay que saber de un idioma: { id, nombre, escritura, dir, … }. */
export const ficha = id => memo[id] ||= (() => { const s = new Intl.Locale(id).maximize().script; return { id, nombre: NOMBRES().of(id), escritura: s, alfabeto: s, dir: 'ltr', junta: 0, ...ESCRITURAS[s], probada: PROBADAS.has(s) }; })();

// ---------- el idioma puesto ----------
/** Idioma en el que se está dibujando. `original`: es el de la pieza, y todo va como siempre. */
export const EN = { original: true, ...ficha('es') };
export const ponIdioma = (id, original = false) => { for (const k of Object.keys(EN)) delete EN[k]; const f = ficha(id || 'es'); return Object.assign(EN, f, { original: original && f.escritura === 'Latn', propio: original }); };
export const rtl = () => EN.dir === 'rtl';
/** Un lado dicho para el español, en el idioma puesto: en árabe y hebreo «izq» es la derecha. */
export const lado = a => (rtl() ? { izq: 'der', der: 'izq' }[a] || a : a);
/** Pasa una caja al otro lado de un ancho, si el idioma se lee de derecha a izquierda. */
export const espejo = W => o => (rtl() ? { ...o, x: W - o.x - o.w } : o);

// ---------- partir ----------
const seg = {}, trozos = (s, g, id) => [...(seg[id + g] ||= new Intl.Segmenter(id, { granularity: g })).segment(s)].map(q => q.segment);
/** Letras como las ve quien lee: una tilde, un tono o una vocal pegada van con la suya. */
export const letras = (s, L = EN) => trozos(String(s), 'grapheme', L.id);
const NO_EMPIEZA = /^[\p{Pe}\p{Pf}、。，．・！？：；!?,.:;…‥ー々〻〜～％%‰℃°¥￥元円원ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶๆฯ]/u, NO_TERMINA = /[\p{Ps}\p{Pi}$€£₽₩#＃@＠№]$/u, PEGADA = s => NO_EMPIEZA.test(s), PEGA = { Hans: /^[的了吗呢吧啊么们着过地得个]$/u, Hant: /^[的了嗎呢吧啊麼們著過地得個]$/u, Jpan: /^[\p{Script=Hiragana}ー]+$/u };
/** Trozos entre los que se puede cambiar de renglón, cada uno con el espacio que le sigue. */
export function palabras(s, L = EN) {
  const t = String(s), porEspacio = v => v.split(/(?<= )/).filter(Boolean); if (!L.lee && !L.corrida) { const l = porEspacio(t); if (L.escritura !== 'Cyrl') return l; const r = []; for (const p of l) { const u = r.at(-1); if (u && /^[«„(]?[\p{L}]{1,2} $/u.test(u.slice(u.lastIndexOf(' ', u.length - 2) + 1))) r[r.length - 1] += p; else r.push(p); } return r; } /* una preposición de una o dos letras no se queda sola al final */
  const r = []; for (const p of trozos(t, 'word', L.id)) { const u = r.at(-1); if (u != null && (/^\s/.test(p) || !/\s$/.test(u) && (NO_EMPIEZA.test(p) || NO_TERMINA.test(u) || PEGA[L.escritura]?.test(p) && !/[^\P{P}」』）]$/u.test(u) || /[一二三四五六七八九十百千万两]$/u.test(u) && p.length === 1 || /\d$/.test(u) && /^[\p{L}\d]{1,2}$/u.test(p)))) r[r.length - 1] += p; else r.push(p); } return r;
}
/** ¿Este trozo tiene que ir en el mismo renglón que el de antes? Pasa entre dos clases de letra: *en segundos*. */
export const pegado = (a, b, L = EN) => !/\s$/.test(a) && !/^\s/.test(b) && (!(L.lee || L.corrida) || PEGADA(b) || NO_TERMINA.test(a));
/** Un trozo que no cabe entero, partido en letras (solo donde la escritura lo permite). */
export const deshace = (s, L = EN) => (L.lee ? letras(s, L).reduce((r, c) => { const u = r.at(-1); if (u != null && (NO_EMPIEZA.test(c) || NO_TERMINA.test(u))) r[r.length - 1] += c; else r.push(c); return r; }, []) : [s]);

// ---------- contar y leer ----------
const limpia = s => String(s).replace(/[*~]|==/g, '');
/** Palabras que cuentan para leer. En chino y japonés, las que tardan lo mismo que esas letras; en las demás, una palabra muy larga cuenta por más de una. */
export function cuenta(s, L = EN) {
  const l = limpia(s).split(/\s+/).filter(p => /[\p{L}\d]/u.test(p)); if (L.lee) { const t = l.join(''), ancha = (t.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/gu) || []).length, otras = l.flatMap(p => p.match(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{P}\s]+/gu) || []).length; return ancha * L.lee / .3 + otras; }
  if (L.corrida) return trozos(l.join(' '), 'word', L.id).filter(p => /\p{L}|\d/u.test(p)).length * .8; if (L.escritura === 'Latn' && /^(es|en|pt|fr|it|ca|gl)/.test(L.id)) return l.length; return Math.max(l.length, l.reduce((a, p) => a + letras(p, L).length, 0) / 7);
}
/** ¿Una sola palabra? */
export const unaSola = (s, L = EN) => (L.original ? !String(s).includes(' ') : L.lee || L.corrida ? letras(String(s).trim(), L).length <= 5 : !String(s).trim().includes(' '));

// ---------- mayúsculas y números ----------
export const mayus = s => String(s).toLocaleUpperCase(EN.id);
const signos = {}, SIGNOS = id => signos[id] ||= (() => { const p = new Intl.NumberFormat(id, { useGrouping: 'always', minimumFractionDigits: 1, numberingSystem: 'latn' }).formatToParts(1234567.5), v = t => p.find(q => q.type === t)?.value; return { miles: v('group') || '', coma: v('decimal') || '.' }; })();
const esc = c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s\u00a0\u202f]/, '[ \\u00a0\\u202f]');
/** Cambia los separadores de los números de un texto: "$60.000" del español pasa a "$60,000" en inglés. Horas, fechas y códigos quedan igual. */
export function numeros(s, de, a) {
  const D = SIGNOS(de), A = SIGNOS(a); if (D.miles === A.miles && D.coma === A.coma) return s; const pon = (e, d) => new Intl.NumberFormat(a, { useGrouping: 'always', numberingSystem: 'latn' }).format(BigInt(e)) + (d ? A.coma + d : ''), m = esc(D.miles), c = esc(D.coma);
  return String(s).replace(new RegExp(`(?<![\\d.,:/])(\\d{1,3}(?:${m}\\d{3})+)(?:${c}(\\d+))?(?![\\d:/]|[.,]\\d)|(?<![\\d.,:/])(\\d+)${c}(\\d+)(?![\\d:/]|[.,]\\d)`, 'g'), (t, e, d, e2, d2) => (e ? pon(e.replace(/\D/g, ''), d) : pon(e2, d2)));
}
/** Un número suelto, escrito en el idioma puesto. */
export const numero = (n, o) => new Intl.NumberFormat(EN.id, { numberingSystem: 'latn', ...o }).format(n);
/** Valor de un número escrito en el idioma puesto. */
export const valor = s => { const { miles, coma } = SIGNOS(EN.id); return parseFloat(String(s).replace(/[^\d.,\s\u00a0\u202f٫٬]/g, '').trim().split(miles).join('').replace(/[\s\u00a0\u202f]/g, '').replace(coma, '.')); };
/** Para quien traduce: cómo se escriben los números y las comillas. */
export const guiaDe = id => { const c = { en: '“ ”', fr: '«\u00a0»', de: '„ “', ru: '« »', uk: '« »', it: '« »', pt: '“ ”', zh: '“ ”', 'zh-Hant': '「 」', ja: '「 」', ko: '“ ”', pl: '„ ”', ar: '« »', he: '” “' }[id] || '“ ”'; return { numeros: new Intl.NumberFormat(id, { useGrouping: 'always', numberingSystem: 'latn' }).format(12345.6), comillas: c }; };
/** Cosas que casi siempre son un descuido en ese idioma. Devuelve frases para el aviso. */
export function descuidos(s, L = EN) {
  const r = []; if (!/^(es|gl|ca|eu|ast)/.test(L.id) && /[¿¡]/.test(s)) r.push('trae ¿ o ¡, que ese idioma no usa'); if (L.escritura === 'Arab' && /[?;,](?!\d)/.test(s)) r.push('usa ? , ; latinos; en árabe son ؟ ، ؛'); if (/^(zh|ja)/.test(L.id) && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}][,.!?;:](?!\d)/u.test(s)) r.push('usa puntuación latina; ahí va ，。！？'); if ((L.lee || L.corrida || L.dir === 'rtl' || !['Latn'].includes(L.escritura)) && /\p{L}/u.test(s) && !new RegExp(`\\p{Script=${{ Hans: 'Han', Hant: 'Han', Jpan: 'Han', Kore: 'Hangul', Cyrl: 'Cyrillic', Grek: 'Greek', Arab: 'Arabic', Hebr: 'Hebrew', Deva: 'Devanagari', Thai: 'Thai' }[L.escritura] || 'Latin'}}`, 'u').test(s) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(s)) r.push('no tiene ni una letra de ese alfabeto'); return r;
}
/** Arregla lo que se puede arreglar solo: en francés el signo doble no se separa de su palabra. */
export const pule = (s, L = EN) => (/^fr/.test(L.id) ? String(s).replace(/ ([?!:;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0') : String(s)).normalize('NFC');

// ---------- textos que pone el kit ----------
/** Textos del kit que la pieza usó («Antes», «Tu cliente»…), para que también se traduzcan. */
export const USADAS = new Set(); let KIT = {};
/** Solo al sacar los textos: cuánto sitio tuvo cada uno, para decírselo a quien traduce. { s, w, h, px, min, ancho: medio de una letra, en em, paso: de renglón a renglón, en em } */
export const MIRA = { on: false, medidas: [] };
export const ponKit = k => { KIT = k || {}; };
/** Un texto escrito en el código: se anota y sale traducido si la traducción lo trae. */
export const voz = s => { USADAS.add(s); return EN.original ? s : KIT[s] ?? s; };
