// La única puerta para cargar letras en la página: las del estilo, las que pide la pieza por nombre o archivo, y las que suplen lo que falta en otro idioma.
// Node resuelve de dónde sale cada una (kit/estudio/letras.mjs) y la página recibe en ?letras= sus direcciones. Aquí se carga solo lo que se usa, con su peso
// real y sin negrita ni cursiva inventadas, y se comprueba letra por letra qué trae cada fuente.
import { EN, MIRA } from './idioma.js';
const Q = new URLSearchParams(location.search), PIDE = Q.has('letras') ? JSON.parse(Q.get('letras')) : {};
/** { familias: { nombre: ficha }, roles: { titulo, apoyo, datos, acento }, idioma: { sans: ficha, serif, … }, mismas: { Inter: ficha } }. ficha = { nombre, archivos: [{ url | local, peso, cursiva, ejes }] } */
export const LETRAS = { familias: {}, roles: {}, idioma: {}, mismas: {}, ...PIDE };
const CTX = CanvasRenderingContext2D.prototype, nuevo = () => document.createElement('canvas').getContext('2d');

// ---------- qué trae una fuente ----------
/** Una fuente mínima que tiene todos los caracteres, invisibles y de un ancho que no usa nadie: puesta de última, delata lo que falta en las de antes. */
const NADA = 'Nada', ANCHO = 7777;
function fuenteNada() {
  const w = (...l) => { const b = []; for (const [n, v] of l) for (let i = n - 1; i >= 0; i--) b.push(Math.floor((v < 0 ? v + 2 ** (8 * n) : v) / 256 ** i) & 255); return b; }, S = (...v) => w(...v.map(x => [2, x])), glifo = [...S(1, 0, 0, 0, 0, 2, 0), 1, 1, 1, ...S(0, 0, 0, 0, 0, 0), 0]; while (glifo.length % 4) glifo.push(0);
  const T = {
    'OS/2': [...S(4, ANCHO, 400, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), ...Array(10).fill(0), ...w([4, 1], [4, 0], [4, 0], [4, 0]), 78, 65, 68, 65, ...S(64, 0, 0xffff, 800, -200, 0, 800, 200), ...w([4, 1], [4, 0]), ...S(0, 0, 0, 0, 0)],
    cmap: [...S(0, 1, 3, 10), ...w([4, 12]), ...S(13, 0), ...w([4, 28], [4, 0], [4, 1], [4, 32], [4, 0x10ffff], [4, 1])],
    glyf: [...glifo, ...glifo], head: [...w([4, 0x10000], [4, 0x10000], [4, 0], [4, 0x5f0f3cf5]), ...S(3, 1000), ...Array(16).fill(0), ...S(0, 0, 0, 0, 0, 8, 2, 1, 0)],
    hhea: [...w([4, 0x10000]), ...S(800, -200, 0, ANCHO, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 2)], hmtx: S(ANCHO, 0, ANCHO, 0), loca: w([4, 0], [4, glifo.length], [4, 2 * glifo.length]), maxp: [...w([4, 0x10000]), ...S(2, 3, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)],
    name: [...S(0, 1, 18, 3, 1, 0x409, 1, 8, 0), 0, 78, 0, 97, 0, 100, 0, 97], post: w([4, 0x30000], [4, 0], [4, 0], [4, 0], [4, 0], [4, 0], [4, 0], [4, 0]),
  }, N = Object.keys(T), n = N.length, e = 2 ** Math.floor(Math.log2(n)) * 16, suma = b => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24 | (b[i + 1] || 0) << 16 | (b[i + 2] || 0) << 8 | (b[i + 3] || 0)) >>> 0)) >>> 0; return s; };
  let o = 12 + 16 * n; const cab = [...w([4, 0x10000]), ...S(n, e, Math.log2(e / 16), n * 16 - e)], cuerpo = []; for (const k of N) { const b = T[k]; cab.push(...[...k].map(c => c.charCodeAt(0)), ...w([4, suma(b)], [4, o], [4, b.length])); cuerpo.push(...b); while (cuerpo.length % 4) cuerpo.push(0); o = 12 + 16 * n + cuerpo.length; } return new Uint8Array([...cab, ...cuerpo]).buffer;
}
let lista; const nada = () => lista ||= (async () => { const f = new FontFace(NADA, fuenteNada(), { weight: '1 1000' }); document.fonts.add(await f.load()); })();
let regla; const IGNORA = /[\s\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u2069\ufe00-\ufe0f\ufeff]/;
/** Los caracteres de `texto` que no trae ninguna de estas familias (`cadena`: '"Inter"' o '"Inter", "Otra"'). */
function faltan(cadena, texto, peso = 400, ital = 'normal') { regla ||= nuevo(); PON.font.call(regla, `${ital} ${peso} 1000px ${cadena}, "${NADA}"`); return [...new Set(texto)].filter(c => !IGNORA.test(c) && MIDE.call(regla, c).width > ANCHO - .5); }

// ---------- cargar ----------
const puestas = {}, PESOS = {};
const dir = a => (a.local ? `local("${a.local}")` : `url("${a.url}")`), rango = a => a.ejes?.wght || (a.peso ? [a.peso, a.peso] : [1, 1000]);
/** Pone una familia en la página con los pesos pedidos: [{ peso, ital }]. Carga solo los archivos que hacen falta. Devuelve el peso que de verdad sale para cada uno. */
export async function carga(nombre, ficha, pesos = [{ peso: 700 }]) {
  const A = ficha.archivos, cual = ({ peso, ital }) => { const l = A.filter(a => !!a.cursiva === !!ital), q = l.length ? l : A; return q.map(a => { const [x, y] = rango(a); return { a, d: peso < x ? x - peso : peso > y ? peso - y : 0 }; }).sort((p, r) => p.d - r.d)[0]; }, H = puestas[nombre] ||= new Map();
  const usa = pesos.map(p => ({ ...p, ...cual({ ...p, peso: p.real || p.peso }) })); for (const { a, ital } of usa) for (const estilo of [ital ? 'italic' : 'normal']) {
    const k = dir(a) + estilo; if (H.has(k)) continue; const otros = [...new Set(usa.filter(u => !!u.ital === !!ital && !rango(u.a).every((v, i) => v === rango(a)[i])).map(u => rango(u.a)[0]))], yo = rango(a)[0], menor = otros.filter(v => v < yo).sort((p, q) => q - p)[0], mayor = otros.filter(v => v > yo).sort((p, q) => p - q)[0];
    const f = new FontFace(nombre, dir(a), { style: estilo, weight: pesos.some(p => p.real) ? String(Math.min(rango(a)[1], Math.max(rango(a)[0], pesos[0].real))) : `${menor ? Math.round((menor + yo) / 2) + 1 : 1} ${mayor ? Math.round((mayor + yo) / 2) : 1000}` /* cubre lo que se pida: así el navegador nunca inventa negrita */, ...(a.ejes?.wdth ? { stretch: `${a.ejes.wdth[0]}% ${a.ejes.wdth[1]}%` } : {}) }); H.set(k, f.load().then(l => document.fonts.add(l), () => { throw new Error(`No se pudo abrir la letra «${ficha.nombre || nombre}» (${decodeURI((a.local || a.url).split('/').pop())}).`); }));
  }
  await Promise.all(H.values()); return PESOS[nombre] = usa.map(u => ({ pide: u.peso, da: u.real ? u.peso : u.d ? (u.peso < rango(u.a)[0] ? rango(u.a)[0] : rango(u.a)[1]) : u.peso, fijo: u.a.ejes?.wght == null && (u.a.peso == null || !u.pedido && new Set(A.map(a => a.peso)).size < 2) /* trae un solo peso: no hay de dónde escoger */ }));
}

// ---------- suplir lo que falta ----------
const SUPLE = {}; // familia → la cadena completa que se escribe en ctx.font
const CLASES = [[/mono|code|teclea|courier/i, 'mono'], [/kaushan|caveat|hand|brush|script|marker|mano|pluma|beanie|knewave|pacifico/i, 'manuscrita'], [/serif|fraunces|bodoni|playfair|tinos|slab|lora|garamond|cursiva/i, 'serif'], [/anton|condensed|oswald|bebas|golpe|shoulders|elite/i, 'display']];
/** A qué se parece una familia, por su nombre: sans, serif, manuscrita, mono o display. */
export const clase = n => LETRAS.familias[n]?.clase || CLASES.find(([r]) => r.test(n))?.[1] || 'sans';
const AVISOS = [];
/**
 * Mira qué letras del texto no trae cada familia ya cargada y le pone detrás una del mismo carácter que sí. L: { Titulo: { familia: 'Inter', pesos: [{ peso, ital }], clase } }; `familia` es el nombre real, si la página usa otro.
 * Lo que la familia sí trae (números, nombres en latín) sigue saliendo en ella. Si le faltan letras de su propio alfabeto (vietnamita, polaco), cambia entera: media palabra en cada letra se ve mal. `junta: true` la cambia entera siempre: para el acento de un titular, donde un número en otra letra desentona.
 */
export async function suple(L, texto) {
  await nada(); const t = [].concat(texto).join('');
  for (const [n, { pesos = [{ peso: 700 }], familia = n, clase: c = clase(familia), junta }] of Object.entries(L)) {
    const p0 = pesos[0], q = faltan(`"${n}"`, t, p0.peso, p0.ital ? 'italic' : 'normal').filter(x => /[\p{L}\p{N}\p{M}\p{P}\p{S}]/u.test(x)); if (!q.length) { if (!EN.original) ultimo = '', SUPLE[n] = `"${n}", "${NADA}"`; continue; } const f = LETRAS.mismas[familia] /* la misma familia, completa */ || LETRAS.idioma[c] || LETRAS.idioma.sans; if (!f) { if (!EN.original) ultimo = '', SUPLE[n] = `"${n}", "${NADA}"`; continue; }
    const s = `${n}·${EN.id}`; const real = c === 'display' && p0.peso < 600 ? 800 : junta && p0.peso < 600 ? 600 : 0; /* Anton dice 400 y se ve de 800: la que suple tiene que pesar lo mismo a la vista */ await carga(s, f, real ? pesos.map(p => ({ ...p, real })) : pesos); const entera = (junta || c === 'display' || q.some(x => /\p{Script=Latin}/u.test(x))) && !faltan(`"${s}"`, t.replace(/[^\p{L}]/gu, ''), p0.peso).length; ultimo = ''; SUPLE[n] = (entera ? [s, n] : [n, s]).map(x => `"${x}"`).join(', ') + `, "${NADA}"`; AVISOS.push({ de: n, a: f.nombre, entera, faltan: q });
  }
}
/** Qué familia suple a cuál, para contarlo. */
export const suplencias = () => AVISOS;
/** Avisos de pesos que una familia pedida no tiene: [{ familia, pide, da }]. */
export const pesosFlojos = () => Object.entries(PESOS).flatMap(([n, l]) => l.filter(p => !p.fijo && Math.abs(p.pide - p.da) > 100).map(p => ({ familia: n, ...p })));

// ---------- el lienzo ----------
// Los dibujos piden su letra con ctx.font, como siempre. Aquí se le agrega la que suple, se escribe de derecha a izquierda lo que va así y se anota qué se pinta.
const PROP = k => Object.getOwnPropertyDescriptor(CTX, k), PON = { font: PROP('font').set }, MIDE = CTX.measureText, VISTO = new Map(), PINTADO = new Set(); let ultimo = '', cambiado = '';
const larga = v => { if (!Object.keys(SUPLE).length) return v; if (v === ultimo) return cambiado; ultimo = v; const m = /^(.*?px(?:\/\S+)?\s+)(.+)$/.exec(v); return cambiado = m ? m[1] + m[2].split(',').map(f => SUPLE[f.trim().replace(/^["']|["']$/g, '')] || f).join(',') : v; };
const anota = (x, s) => { const f = PROP('font').get.call(x).replace(/^.*?px\s+/, ''); PINTADO.add(String(s)); let m = VISTO.get(f); if (!m) VISTO.set(f, m = new Map()); for (const c of String(s)) if (!m.has(c)) m.set(c, s); };
let puesto = false;
/** Se llama una vez, al leer los datos. En el idioma original, con las letras completas, no cambia nada. */
export function prepara() {
  if (puesto) return; puesto = true; Object.defineProperty(CTX, 'font', { ...PROP('font'), set(v) { PON.font.call(this, larga(v)); } }); const R = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u, vigila = MIRA.on = Q.has('vigila');
  if (!vigila && EN.dir !== 'rtl' && !EN.une) return;
  for (const k of ['fillText', 'strokeText', 'measureText']) { const f = CTX[k]; CTX[k] = function (s, ...o) {
    if (vigila && k !== 'measureText') anota(this, s); const der = R.test(s), une = EN.une && this.letterSpacing !== '0px'; if (!der && !une) return f.call(this, s, ...o); const { direction: d, textAlign: a, letterSpacing: l } = this; if (der) { this.direction = 'rtl'; if (a === 'start') this.textAlign = 'left'; else if (a === 'end') this.textAlign = 'right'; } if (une) this.letterSpacing = '0px';
    try { return f.call(this, s, ...o); } finally { if (der) { this.direction = d; this.textAlign = a; } if (une) this.letterSpacing = l; } }; }
}
/** Todo lo que se escribió en un lienzo, tal cual. */
export const pintado = () => [...PINTADO];
/** Lo pintado con caracteres que su letra no trae: [{ familia, letras, en }]. Necesita ?vigila=1. */
export async function sinLetra() { await nada(); const r = []; for (const [f, m] of VISTO) { const fam = f.split(',').filter(q => !q.includes(NADA)).join(','), q = faltan(fam, [...m.keys()].join('')).filter(c => /[\p{L}\p{N}\p{M}\p{P}\p{S}]/u.test(c)); if (q.length) r.push({ familia: fam.split(',')[0].replace(/["']/g, '').replace(/·.*/, ''), letras: q, en: String(m.get(q[0])) }); } return r; }
/** Las letras de `texto` que no trae ninguna familia puesta: con una sola, no se exporta. */
export async function enNinguna(L, texto) { await nada(); let q = [...new Set([].concat(texto).join(''))]; for (const n of Object.keys(L)) q = faltan(SUPLE[n]?.replace(`, "${NADA}"`, '') || `"${n}"`, q.join('')); return q.filter(c => /[\p{L}\p{N}]/u.test(c)); }
