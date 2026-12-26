// Lo que comparten la versión vertical y la horizontal: colores, frases, letras en bloque, iconos, llama, manos, luz y reloj.
// Los textos y las pantallas salen de pieza.json. El tiempo va en cuadros de 30 por segundo (f).
import { P, falta, COLORES, W, H, VERT as V, nuevo, imagen, letras, bloque, borde, mide, palabras, corta, piezas, REG } from './base.js';
import { letrasListas, voz, EN, rtl, grafemas } from '/kit/estudio/escena/datos.js';
import * as F from './efectos.js';
import { mez as mezcla } from '/kit/estudio/escena/color.js';
import { pintaPantalla, cielo } from './pantallas.js';
export { F, P, V, W, H };
export const por = v => V ? v[0] : v[1], azar = F.azar, I = [1, 0, 0, 0, 1, 0, 0, 0, 1], C = {}, CX = W / 2, CY = H / 2;
export const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mez = (a, b, t) => a + (b - a) * t, suave = t => { t = cl(t); return t * t * (3 - 2 * t); }, pasa = f => Math.floor(f) + (f % 1) * 100;
/** Tabla por tramos rectos [[cuadro, valor], …]. */
export const tabla = (f, T) => { if (f <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (f <= T[i][0]) return mez(T[i - 1][1], T[i][1], (f - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T.at(-1)[1]; };

// ---------- colores ----------
const col = { palabra: '#1270E4', medida: '#D23C4E', punto: '#17C41D', guia: '#5FE0DC', llama: '#5B45E8', fuego: '#B8401C', papel: '#ECECEC', tinta: '#0E0F12', ...COLORES };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), tono = c => { const [r, g, b] = hex(c).map(v => v / 255), M = Math.max(r, g, b), d = M - Math.min(r, g, b); return d ? 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) : 0; };
export const K = { ...col, tintaA: a => `rgba(${hex(col.tinta)},${a})`, llama2: mezcla(col.llama, '#ffffff', .3), llama0: mezcla(col.llama, '#000000', .2), noche: [.77, .9, .96].map(k => mezcla(col.llama, '#0A0B06', k)), brasa: mezcla(col.fuego, '#000000', .14), brasa0: mezcla(col.fuego, '#000000', .5), giro: Math.round(tono(col.llama) - tono('#5B45E8')) };
/** Fondo claro: el papel del estilo, con más o menos luz. */
export const papel = (k = 1) => F.empieza(...hex(K.papel).map(v => Math.min(1, v / 255 * k)));

// ---------- dibujo ----------
export const hoja = (z = [0, 0, W, H], s = 1) => { const c = F.lienzo(z[2] * s, z[3] * s), g = c.getContext('2d'); g.scale(s, s); g.translate(-z[0], -z[1]); return [c, g]; };
export const marca = (g, t, x, y, px) => { g.font = `500 ${px}px Pieza`; g.letterSpacing = px * .05 + 'px'; g.fillText(t, x, y); g.letterSpacing = '0px'; };
/** Una línea de texto. `max`: ancho que no pasa; si no cabe, baja de tamaño. */
export const texto = (g, t, x, y, px, c = '#eee', peso = 600, o = {}) => { const ls = o.ls ?? -.022; if (o.max) px *= Math.min(1, o.max / mide(t, px, peso, ls).w); g.font = `${peso} ${px}px ${o.fam || 'Pieza'}`; g.fillStyle = c; g.letterSpacing = ls * px + 'px'; g.textAlign = o.al || 'left'; g.fillText(t, x, y); g.textAlign = 'left'; g.letterSpacing = '0px'; return px; };
export const rect = (g, x, y, w, h, r, c) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (c) { g.fillStyle = c; g.fill(); } };

// ---------- datos ----------
const FR = { caja: '', cada: '', giro: '', muchos: '', clave: '', producto: '', empieza: '', un: '', buen: '', lanzamiento: '', y_todo: '', empieza_2: '', video: '', ...P.frases };
for (const [k, v] of Object.entries(FR)) if (!String(v).trim()) falta('error', `frases.${k}: falta el texto.`);
export const A = { antes: '', numero: '2027', ...P.anio }, CI = { llamada: '', palabra: '', frase: '', ...P.cierre }; A.numero = String(A.numero);
for (const k of ['llamada', 'palabra', 'frase']) if (!CI[k]) falta('error', `cierre.${k}: falta el texto.`);
/** Palabra para dibujar en cuadros: solo letras, números y espacios. */
const limpia = (s, k) => { const t = String(s).trim(), u = t.replace(/[^\p{L}\p{M}\d ]/gu, ''); if (u !== t) falta('aviso', `${k}: en los cuadros solo caben letras y números; los signos de «${t}» no se dibujan.`); return u || '·'; };
export const GIRO = limpia(FR.giro, 'frases.giro'), CLAVE = limpia(FR.clave, 'frases.clave'), UNO = limpia(FR.un, 'frases.un'), PALABRA = limpia(CI.palabra, 'cierre.palabra');
export const PAN = (P.pantallas || []).map((p, i) => ({ nombre: `Pantalla ${i + 1}`, titulo: '', apoyo: '', color: '#2F6BFF', tipo: 'portada', icono: 'estrella', botones: [], ...p })); if (!PAN.length) throw new Error('pieza.json: falta la lista «pantallas».');
if (PAN.length < 8) falta('aviso', `pantallas: hay ${PAN.length}. Con menos de 8 se repiten muy seguido; lo ideal son 12.`);
export const pan = i => PAN[(i % PAN.length + PAN.length) % PAN.length];

// ---------- letras y archivos ----------
const abre = u => new Promise((s, n) => { const i = new Image(); i.onload = () => s(i); i.onerror = n; i.src = u; });
export let LOGO = null;
export async function carga() {
  await letras(); const pon = async (n, src, o) => { const f = new FontFace(n, `url("${src}")`, o); document.fonts.add(f); await f.load(); };
  await pon('PiezaAlta', '/kit/estilos/editorial-suizo/fuentes/archivo-var.woff2', { weight: '100 900', stretch: '62% 125%' }); await pon('PiezaSerif', '/kit/imagenes/fuentes/fraunces.woff2', { weight: '100 900' });
  await letrasListas({ PiezaAlta: { clase: 'display', pesos: [{ peso: 700 }] }, PiezaSerif: { clase: 'serif', pesos: [{ peso: 500 }] } });
  const ico = async (n, c) => { const r = await fetch(`/kit/estilos/cine-producto/iconos/${n}.svg`); if (!r.ok) { falta('error', `pantallas: no hay icono «${n}». Los que hay están en kit/estilos/cine-producto/iconos/.`); return null; } return abre('data:image/svg+xml;charset=utf-8,' + encodeURIComponent((await r.text()).replace(/currentColor/g, c).replace('width="24"', 'width="288"').replace('height="24"', 'height="288"'))); };
  for (const [i, p] of PAN.entries()) {
    if (!/^#[0-9a-f]{6}$/i.test(p.color)) { falta('error', `pantallas ${i + 1}: «${p.color}» no es un color. Escríbelo así: #2F6BFF.`); p.color = '#2F6BFF'; }
    p.blanco = await ico(p.icono, '#ffffff'); p.tintado = await ico(p.icono, p.color); p.marca = await imagen(p.logo, `pantallas ${i + 1}, logo`); p.captura = await imagen(p.imagen, `pantallas ${i + 1}, imagen`);
    if (p.captura && p.captura.width < 900) falta('aviso', `pantallas ${i + 1}: «${p.imagen}» mide ${p.captura.width} px de ancho y se verá borrosa. Usa una captura de 1400 px o más.`);
  }
  for (const [i, p] of PAN.entries()) { p.im = pintaPantalla(p, i); p.tex = F.textura(p.im, true); }
  const im = await imagen(P.marca?.logo, 'marca.logo');
  if (im) { const w = 900, h = Math.round(w * im.height / im.width) || 300, c = nuevo(w, h), g = c.getContext('2d'); g.drawImage(im, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; let a = w, b = 0, y0 = h, y1 = 0; for (let y = 0, p = 3; y < h; y++) for (let x = 0; x < w; x++, p += 4) if (d[p] > 20) { a = Math.min(a, x); b = Math.max(b, x); y0 = Math.min(y0, y); y1 = y; } LOGO = { im: c, a, y0, w: b - a + 1, h: y1 - y0 + 1 }; }
  else { const s = P.marca?.nombre || voz('Tu marca'), m = mide(s, 200, 700, -.03), c = nuevo(m.w + 8, 250); texto(c.getContext('2d'), s, 4, 190, 200, K.tinta, 700, { ls: -.03 }); LOGO = { im: c, a: 0, y0: 30, w: c.width, h: 210 }; }
  for (const k in GU) acomoda(GU[k], k);
}
/** Logo con la misma presencia sea ancho o cuadrado: alto h para uno de 2,5 a 1. x: borde izquierdo, o derecho si der. */
export const logo = (g, x, y, h, der) => { const r = LOGO.w / LOGO.h, k = Math.min(1.15, Math.sqrt(2.5 / r)), b = h * k, a = b * r; g.drawImage(LOGO.im, LOGO.a, LOGO.y0, LOGO.w, LOGO.h, der ? x - a : x, y + (h - b) / 2, a, b); };
export { cielo };

// ---------- frases ----------
// Sitio de cada frase [vertical, horizontal]. y: primera línea; n: renglones del diseño; mas: renglones que puede llegar a tener.
const s_ = (t, v, h) => { const [x, y, px, lh, n, mas, max, w, ls, a] = por([v, h]); return { t, x, y, px, lh, n, mas, max, w, ls, a }; };
export const GU = {
  caja: s_(FR.caja, [112, 902, 122, 136, 2, 3, 826, 600, -.016, 0], [512, 566, 82, 90, 1, 2, 1290, 600, -.014, 0]),
  cada: s_(FR.cada, [64, 566, 182, 182, 4, 5, 874, 600, -.03, .35], [104, 570, 109, 118, 1, 2, 1740, 600, -.026, .35]),
  muchos: s_(FR.muchos, [64, 424, 150, 152, 3, 5, 874, 700, -.03, .56], [72, 573, 105, 112, 1, 2, 1776, 700, -.028, .5]),
  producto: s_(FR.producto, [64, 1168, 196, 190, 2, 3, 874, 700, -.03, 0], [930, 568, 96, 104, 1, 2, 894, 700, -.022, .3]),
  empieza: s_(FR.empieza, [64, 900, 232, 214, 2, 3, 874, 700, -.03, .55], [500, 616, 182, 150, 1, 2, 1500, 700, -.022, 0]),
  buen: s_(FR.buen, [58, 640, 340, 330, 1, 2, 880, 700, -.03, 0], [456, 588, 142, 146, 1, 2, 760, 700, -.022, 0]),
  lanzamiento: s_(FR.lanzamiento, [62, 560, 156, 160, 1, 2, 876, 700, -.03, 0], [1064, 586, 126, 132, 1, 2, 770, 700, -.026, 0]),
  y_todo: s_(FR.y_todo, [62, 900, 156, 164, 2, 3, 876, 700, -.03, .35], [248, 578, 117, 126, 1, 2, 1480, 700, -.026, .35]),
  empieza_2: s_(FR.empieza_2, [64, 480, 232, 212, 2, 3, 874, 700, -.03, .2], [984, 574, 121, 128, 1, 2, 840, 700, -.024, .2]),
  video: s_(FR.video, [62, 480, 226, 208, 2, 3, 876, 700, -.03, 0], [232, 574, 121, 128, 1, 2, 830, 700, -.024, 0]),
};
/** Reparte la frase en renglones, tan grande como en el diseño o lo que quepa, centrada en el mismo sitio. */
function acomoda(o, k) { const arma = n => bloque(o.t, { max: o.max, tam: o.px, peso: o.w, esp: o.ls, renglones: n, inter: o.lh / o.px, alto: o.lh * Math.max(o.n, V ? o.n : 2) }); let b = arma(o.n); if (b.tam < o.px * .86) b = arma(o.mas); const medio = o.y + (o.n - 1) * o.lh / 2 - o.px * .36; Object.assign(o, { l: b.L, corre: b.L.map((_, i) => borde(b, i)), anchos: b.w, px: b.tam, lh: b.inter, y: medio + b.tam * .36 - (b.L.length - 1) * b.inter / 2, largo: b.L.reduce((a, l) => a + l.length + 1, -1), rol: k === 'caja' && !V ? 'apoyo' : 'frase' }); }
/** Las primeras n letras, renglón por renglón: [texto, x, y]. */
export const parte = (o, n) => { const R = []; o.l.forEach((t, i) => { if (n > 0) { const s = corta(t, n); R.push([s, o.x + (rtl() ? o.corre[i] + (s === t ? 0 : o.anchos[i] - mide(s, o.px, o.w, o.ls).w) : 0), o.y + i * o.lh]); } n -= t.length + 1; }); return R; };
const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
/** Pone una capa encima de la escena sin que la pantalla vieja la toque; calcula el sombreado mínimo para que se lea. */
export function encima(cajas, negro, min, pinta, recorte) {
  const b = F.copiaFina(), z = b.width / W, lum = (p, a) => { const m = v => lin(negro ? v + (255 - v) * a : v * (1 - a)); return .2126 * m(p[0]) + .7152 * m(p[1]) + .0722 * m(p[2]); }; let a = min;
  for (const c of cajas) { const [x, y, w, h] = c.map(Math.round), nx = Math.max(4, w >> 3), ny = Math.max(4, h >> 3), q = F.lienzo(nx, ny).getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(b, x * z, y * z, w * z, h * z, 0, 0, nx, ny); const d = q.getImageData(0, 0, nx, ny).data, L = []; for (let i = 0; i < d.length; i += 4) L.push([d[i], d[i + 1], d[i + 2]]); L.sort((m, n) => lum(m, 0) - lum(n, 0)); const p = L[negro ? L.length * .03 | 0 : L.length * .97 | 0]; while (a < .94 && (negro ? (lum(p, a) + .05) / .054 < por([8.5, 8]) : .95 / (lum(p, a) + .05) < por([7.6, 5.6]))) a += .02; }
  const [c, g] = hoja(undefined, 2); if (recorte) { g.beginPath(); g.rect(...recorte, W, H); g.clip(); }
  if (a > 0) { g.filter = `blur(${negro ? 44 : por([54, 26])}px)`; g.fillStyle = negro ? `rgba(255,255,255,${a})` : `rgba(2,2,5,${a})`; const M = negro ? 46 : por([56, 34]); g.beginPath(); for (const [x, y, w, h] of cajas) g.roundRect(x - M, y - M, w + 2 * M, h + 2 * M, 60); g.fill(); g.filter = 'none'; }
  pinta(g); F.empieza(0, 0, 0); F.plano(b); F.plano(c); F.pantalla({ foco: 0, borde: 0, lineas: 0, vineta: 0, grano: 0 });
}
export const anota = (s, rol, px, x, y, w, h, color, alfa = 1) => REG.lista?.push({ s, rol, px, queda: 1, col: color, alfa, x, y, w, h });
const NEGRO = '#08090B', BLANCO = '#F8F8F8';
/** Frase fija del guion. u: qué parte está escrita, de 0 a 1. */
function frase(k, u, negro, min = GU[k].a, recorte) {
  const o = GU[k], n = Math.round(cl(u) * o.largo) || (u > 0 ? 1 : 0), L = parte(o, n).filter(l => l[0].trim()); if (!L.length) return; const R = L.map(([t, x, y]) => [x - 4, y - o.px * .78, mide(t, o.px, o.w, o.ls).w + 8, o.px]);
  encima(R, negro, min, g => L.forEach(([t, x, y]) => texto(g, t, x, y, o.px, negro ? NEGRO : BLANCO, o.w, { ls: o.ls })), recorte); if (u >= 1 && !recorte) L.forEach(([t, x, y], i) => anota(t, o.rol, o.px, x, y - o.px * .73, R[i][2] - 8, o.px * .73, negro ? NEGRO : BLANCO));
}
export const nCada = f => f < 99 ? 0 : Math.round(cl(9 + (f - 102) * 2.6, 3, 42) * GU.cada.largo / 42), cada = (f, g) => { const o = GU.cada, n = nCada(f);
  parte(o, n).forEach(([t, x, y], i) => { texto(g, t, x, y, o.px, K.tinta, o.w, { ls: o.ls }); if (f < 128 && n >= o.largo) anota(t, o.rol, o.px, x, y - o.px * .73, mide(o.l[i], o.px, o.w, o.ls).w, o.px * .73, K.tinta); });
};

// ---------- la palabra en cuadritos ----------
const MAT = {};
/** Una letra en celdas: 9 de alto las minúsculas. Devuelve { m: renglones, baja: los que van bajo la línea }. */
function matriz(l) {
  return MAT[l] ||= (() => {
    const z = 10, c = nuevo(30 * z, 26 * z), g = c.getContext('2d', { willReadFrequently: true }); g.font = '600 100px PiezaAlta'; g.font = `600 ${9 * z / g.measureText('x').actualBoundingBoxAscent * 100}px PiezaAlta`; const m = g.measureText(l), w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, n = Math.max(2, Math.round(w / z)); if (n > 30) { const f = g.font; c.width = (n + 1) * z; g.font = f; } /* una palabra entera, donde las letras se enlazan */ g.scale(n * z / w, 1); g.fillText(l, m.actualBoundingBoxLeft, 20 * z);
    const d = g.getImageData(0, 0, n * z, 26 * z).data, R = []; for (let j = 0; j < 26; j++) { let s = ''; for (let i = 0; i < n; i++) { let t = 0; for (let y = 0; y < z; y += 2) for (let x = 0; x < z; x += 2) t += d[((j * z + y) * n * z + i * z + x) * 4 + 3]; s += t / 25 / 255 > .47 ? '1' : '0'; } R.push(s); }
    let a = R.findIndex(r => r.includes('1')), b = R.findLastIndex(r => r.includes('1')); if (a < 0) a = b = 19; return { m: R.slice(a, b + 1), baja: b - 19 };
  })();
}
export const columnas = (pal, sep = 1.35) => piezas(pal).reduce((a, l) => a + (l === ' ' ? 4 : matriz(l).m[0].length) + sep, -sep), filas = pal => Math.max(...piezas(pal).filter(l => l !== ' ').map(l => matriz(l).m.length - matriz(l).baja));
/** Dibuja la palabra en celdas de cw×ch con la línea de base en b; n: cuántas letras. Devuelve la caja de cada letra. */
export function bloques(g, pal, x, b, cw, ch, rell, n = 99, o = {}) {
  const R = []; piezas(pal).forEach((l, k) => { if (l === ' ') { x += (4 + (o.sep ?? 1.35)) * cw; return; } const { m, baja } = matriz(l), h = m.length; if (k < n) { m.forEach((f, j) => [...f].forEach((v, i) => { if (v !== '1') return; const X = x + i * cw, Y = b - (h - baja - j) * ch, r = p => (azar(X, Y, p) - .5) * (o.tosco ?? 2), a = cw * (1 - rell) / 2, d = ch * (1 - rell) / 2; g.fillStyle = o.c || '#f1f1f1'; g.beginPath(); g.moveTo(X + a + r(1), Y + d + r(2)); g.lineTo(X + cw - a + r(3), Y + d + r(4)); g.lineTo(X + cw - a + r(5), Y + ch - d + r(6)); g.lineTo(X + a + r(7), Y + ch - d + r(8)); g.fill(); })); R.push([x, b - (h - baja) * ch, m[0].length * cw, h * ch]); } x += (m[0].length + (o.sep ?? 1.35)) * cw; }); return R;
}
export const sitioClave = () => C.sc ||= (() => { const n = columnas(CLAVE), cw = Math.min(por([20.9, 35]), por([868, 1500]) / n), ch = Math.min(por([31, 34]), cw * por([1.7, 1.15])); return { x: V ? 64 : CX - n * cw / 2, b: por([1290, 850]), cw, ch }; })();
export const cajasClave = n => { const s = sitioClave(); return bloques(F.lienzo(8, 8).getContext('2d'), CLAVE, s.x, s.b, s.cw, s.ch, .66, n); };
/** «un»: palabra corta en celdas, centrada. k: tamaño (1,06 es el final). */
export function uno(g, k, rell, c) { const n = columnas(UNO, 1.6), h = filas(UNO), cw = Math.min(por([41.5, 39]), por([868, 1500]) / 1.06 / n) * k, ch = cw * por([1.1, 1.025]), y = por([880, 540]) + h / 2 * ch, x = CX - n * cw / 2; if (g) bloques(g, UNO, x, y, cw, ch, rell, 99, { sep: 1.6, tosco: 1.6, c }); return [x, y - h * ch, n * cw, h * ch]; }
/** Palabra gigante en una rejilla de celdas: cada letra se estira a su caja. Devuelve { on(i, j), ancho }. */
export function rejilla(pal, { cols, filas: m, x0, y0, ancho, alto, sep, tope, centro, u = .44 }) {
  const e = 10, c = F.lienzo(cols * e, m * e), g = c.getContext('2d'), f = 'condensed 700 400px PiezaAlta', L = piezas(pal), nl = EN.original ? L.length : grafemas(pal).length; if (ancho / nl < 6.4) falta('aviso', `«${pal}» es larga para verse en cuadros. Funciona mejor con 3 a 8 letras.`); g.font = f; const w = L.map(l => l === ' ' ? 90 : Math.max(110, g.measureText(l).width)), S = w.reduce((a, b) => a + b, 0), util = Math.min(ancho - sep * (L.length - 1), tope * nl), a = w.map(v => Math.max(3, Math.round(v / S * util))); while (a.reduce((p, q) => p + q, 0) > util && Math.max(...a) > 3) a[a.indexOf(Math.max(...a))]--; // redondear no la saca de su recuadro
  const T = a.reduce((p, q) => p + q, 0) + sep * (L.length - 1); let x = centro ? Math.round((cols - T) / 2) : x0;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.fontStretch = 'condensed'; L.forEach((l, i) => { if (l !== ' ') F.letra(g, l, x * e, y0 * e, a[i] * e, (y0 + alto) * e, f); x += a[i] + sep; });
  const d = F.lienzo(cols, m), q = d.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, cols, m); const p = q.getImageData(0, 0, cols, m).data; return { on: (i, j) => i >= 0 && j >= 0 && i < cols && j < m && p[(j * cols + i) * 4] > u * 255, x: x - sep - T, ancho: T, letra: a };
}
/** Una letra en 5 columnas y 7 renglones, para el año. */
export const pixel = l => MAT['p' + l] ||= (() => { const c = F.lienzo(50, 70), g = c.getContext('2d', { willReadFrequently: true }); F.letra(g, l, 0, 0, 50, 70, '700 200px Pieza'); const d = g.getImageData(0, 0, 50, 70).data; return Array.from({ length: 7 }, (_, j) => Array.from({ length: 5 }, (_, i) => { let t = 0; for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) t += d[((j * 10 + y) * 50 + i * 10 + x) * 4 + 3]; return t > 9500 ? '1' : '0'; }).join('')); })();
/** Caja de cada letra del año: [letra, x, arriba, ancho, abajo]. */
export const cajasAnio = () => C.anio ||= (() => {
  const g = F.lienzo(8, 8).getContext('2d'); g.font = '600 100px Pieza'; const alto = g.measureText('E').actualBoundingBoxAscent, med = l => { const m = g.measureText(l); return [m.actualBoundingBoxRight + m.actualBoundingBoxLeft, m.actualBoundingBoxAscent / alto]; };
  const fila = (s, x, b, h, max, hueco, tope) => { const L = piezas(s), M = L.map(med), k0 = h / alto, S = M.reduce((a, m) => a + m[0], 0) * k0, k = Math.min(tope, (max - hueco * (L.length - 1)) / S) * k0; return L.map((l, i) => { const w = M[i][0] * k, o = [l, Math.round(x), Math.round(b - h * M[i][1]), Math.round(w), b]; x += w + hueco; return o; }); };
  const a = String(A.antes).replace(/ /g, ''), n = A.numero; if (V) return [...fila(a, 92, 742, 272, 790, 18, .95), ...fila(n, 92, 1126, 326, 790, 16, .95)];
  const na = a.length, nn = n.length, un = 1181 / (na + nn + .4), wa = a ? un * na * .84 : 0; return [...fila(a, 377, 703, 273, wa, 21, .95), ...fila(n, 377 + (a ? wa + 89 : 0), 703, 284, 1181 - (a ? wa + 89 : 0), 21, 1.2)];
})();

// ---------- iconos y portadas ----------
/** Icono de una pantalla: su logo, o el icono sobre su color. */
export function icono(g, i, x, y, s) {
  const p = pan(i), im = p.marca || (i % 3 === 2 ? p.tintado : p.blanco); g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  if (p.marca || i % 3 === 2) rect(g, 0, 0, 100, 100, 16, '#fff'); else { const q = g.createLinearGradient(0, 0, 60, 100); q.addColorStop(0, mezcla(p.color, '#ffffff', .14)); q.addColorStop(1, mezcla(p.color, '#000000', .16)); rect(g, 0, 0, 100, 100, 16, q); }
  if (im) { const m = p.marca ? 74 : 62, k = m / Math.max(im.width, im.height), w = im.width * k, h = im.height * k; g.drawImage(im, 50 - w / 2, 50 - h / 2, w, h); } g.restore();
}
const PORTADAS = ['noche', 'liso', 'foto', 'foto', 'color', 'foto', 'papel', 'aurora', 'formas', 'codigo', 'foto', 'burbujas', 'trazos'];
export const portadaOscura = j => ['noche', 'liso', 'aurora', 'codigo'].includes(PORTADAS[j % 13]);
/** La franja de arriba de cada perfil, con el color de su pantalla. */
export function portada(g, j) {
  const p = pan(j), c = p.color, k = PORTADAS[j % 13], os = a => mezcla(c, '#000000', a), cla = a => mezcla(c, '#ffffff', a), gr = (...L) => { const q = g.createLinearGradient(200, 0, 1900, 500); L.forEach((v, i) => q.addColorStop(i / (L.length - 1), v)); g.fillStyle = q; g.fillRect(0, -200, 2200, 900); };
  if (k === 'noche') { gr('#060708', '#0a0d10', '#05070a'); g.filter = 'blur(12px)'; for (let i = 0; i < 5; i++) { g.strokeStyle = i % 2 ? os(.35) : os(.6); g.lineWidth = 16; g.beginPath(); g.moveTo(700 + i * 260, -40); g.lineTo(1150 + i * 250, 280); g.stroke(); } }
  else if (k === 'liso') gr('#010101', '#020202');
  else if (k === 'foto') { g.filter = 'blur(9px)'; g.drawImage(p.im, 0, 50, 1400, 875, 100, -260, 1950, 1219); g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(0, -200, 2200, 900); }
  else if (k === 'color') gr(cla(.12), c, os(.22));
  else if (k === 'papel') { gr('#d8d5cf', '#c9c6bf', '#dcd9d2'); g.filter = 'blur(20px)'; for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(120,118,108,.35)'; g.beginPath(); g.ellipse(900 + i * 130, 120 + azar(i) * 340, 120, 50, azar(i, 2) * 3, 0, 7); g.fill(); } }
  else if (k === 'aurora') { gr('#041008', '#070c0a', '#020605'); g.filter = 'blur(26px)'; g.strokeStyle = c; g.lineWidth = 120; g.beginPath(); g.moveTo(700, 560); g.quadraticCurveTo(900, 180, 1500, -80); g.stroke(); g.strokeStyle = os(.35); g.lineWidth = 60; g.beginPath(); g.moveTo(300, 300); g.quadraticCurveTo(1100, 160, 1900, 420); g.stroke(); }
  else if (k === 'formas') { gr(os(.3), os(.15), c); [['#ff4fa0', 1500, 60], ['#7ee0d8', 1250, -40], ['#ffd84a', 1000, -60], ['#ff7a3c', 1760, 190]].forEach(([v, x, y], i) => rect(g, x, y, 230, 230, i % 2 ? 115 : 30, v)); }
  else if (k === 'codigo') { gr('#0c0a0b', '#120e10'); g.filter = 'blur(5px)'; for (let i = 0; i < 26; i++) rect(g, 1250 + (i % 3) * 60, -30 + i * 22, 80 + azar(i) * 360, 9, 4, [c + '99', '#8aa0d099', '#ffffff55'][i % 3]); }
  else if (k === 'burbujas') { gr(cla(.35), c, os(.3)); g.filter = 'blur(14px)'; for (let i = 0; i < 8; i++) { g.fillStyle = [cla(.7), cla(.45), os(.15)][i % 3]; g.beginPath(); g.arc(850 + i * 150, 120 + azar(i) * 380, 40 + azar(i, 2) * 60, 0, 7); g.fill(); } }
  else { gr('#f2f4fb', '#ffffff', '#eaf1ff'); g.filter = 'blur(7px)'; g.lineWidth = 34; [[c, 700, 480, 1100, -60, 1500, 300], [cla(.4), 1300, 520, 1700, 100, 1950, 260], [os(.5), 1000, 60, 1300, 300, 1800, -40]].forEach(([v, ...p]) => { g.strokeStyle = v; g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(...p.slice(2)); g.stroke(); }); } g.filter = 'none';
}

// ---------- fondo de la caja que escribe ----------
// Ocho maneras de verse: cada pantalla toma una, con su color y sus textos.
const mz = (c, d, k) => mezcla(c, d, k);
export const ASPECTOS = [
  p => ({ n: 'cielo', caja: '#fbf9fb', tinta: '#16161a', serif: 1, tc: '#fff', claro: 1 }),
  p => ({ n: 'claro', f: ['#a9b7bf', '#d6dadd', '#ddd9dd', '#cfcacb'], caja: '#f4f1f4', tinta: '#18181c', tc: '#202226', arriba: 1, claro: 1 }),
  p => ({ n: 'marron', f: ['#1b1a18', '#242320', '#1c1b19', '#151412'].map(c => mz(c, p.color, .1)), caja: mz('#2e2d28', p.color, .1), tinta: '#e6e3dc', serif: 1, icono: 1, tc: '#e4ddcf', i: ['+', 'lapiz'], p: 1 }),
  p => ({ n: 'borde', f: ['#161617', '#1a1a1c', '#161617', '#121213'], caja: '#141416', borde: mz(p.color, '#ffffff', .1), tinta: '#e3e3e6', tc: '#ececf0', i: ['mic', 'o+'], p: 1, redondo: 1 }),
  p => ({ n: 'muneco', f: ['#1c1c1c', '#262625', '#1f1f1e', '#181817'], caja: '#2f2f2b', tinta: '#e6e4de', muneco: 1, i: ['+', voz('Preguntar')], bajo: 1 }),
  p => ({ n: 'color', f: [mz(p.color, '#ffffff', .1), p.color, mz(p.color, '#a01070', .4), mz(p.color, '#b01030', .65)], caja: '#1c1b1d', tinta: '#e9e7ea', tc: '#fff', i: ['+'], diag: 1 }),
  p => ({ n: 'gris', f: ['#171717', '#1e1e1e', '#191919', '#131313'], caja: '#2b2b2c', tinta: '#e6e6e6', tc: '#f2f2f2', i: [voz('+ Adjuntar'), voz('Buscar')], p: 1, cuadro: 1 }),
  p => ({ n: 'negro', f: ['#020202', '#080808', '#050505', '#020202'], caja: '#242425', tinta: '#e8e8e8', tc: '#ececec', p: 1, redondo: 1, arriba: 1, i: [voz('Esta semana')] }),
];
['Preguntar', '+ Adjuntar', 'Buscar', 'Esta semana'].forEach(voz); // se anotan todos, aunque su cuadro no se mire al sacar los textos
// En qué cuadro entra cada una.
const ORDEN = [[38, 0], [45, 1], [48, 2], [51, 3], [54, 4], [58, 5], [61, 6], [64, 0], [67, 7], [70, 1], [74, 2], [77, 3], [80, 4], [83, 5], [86, 6], [89, 0], [92, 7], [96, 1]];
/** Pantalla que toca en el cuadro f: su aspecto y sus datos. */
export const cualPantalla = f => { const k = ORDEN.filter(o => o[0] <= f).at(-1)[1], d = pan(k); return { ...(C['as' + k] ||= ASPECTOS[k](d)), d, k }; };
/** Muñeco de cuadritos, 8 de ancho y 7 de alto, con antena. */
export function muneco(g, x, y, e, c) { g.fillStyle = c; ['00111100', '01111110', '11011011', '11111111', '11111111', '10111101', '10100101'].forEach((r, j) => [...r].forEach((v, i) => { if (v === '1') g.fillRect(x + i * e, y + j * e, e + .5, e + .5); })); g.fillRect(x + 3 * e, y - 2 * e, 2 * e, e); g.fillRect(x + 3.7 * e, y - e, .6 * e, e); }
/** Dibujos dentro de la caja: micrófono, lápiz, más. Devuelve cuánto avanza. */
export function chisme(g, t, x, y, k) { g.save(); g.translate(x, y); g.scale(k, k); g.lineCap = 'round'; if (t === 'lapiz') { rect(g, 20, -52, 70, 70, 16, '#ffffff22'); g.strokeStyle = '#ffffffb0'; g.lineWidth = 6; g.beginPath(); g.moveTo(42, 0); g.lineTo(68, -34); g.stroke(); } else if (t === 'mic') { rect(g, 14, -50, 26, 42, 13, '#bbb'); g.strokeStyle = '#bbb'; g.lineWidth = 5; g.beginPath(); g.arc(27, -22, 22, 0, Math.PI); g.moveTo(27, 0); g.lineTo(27, 12); g.stroke(); } else { g.strokeStyle = '#bbb'; g.lineWidth = 5; g.beginPath(); g.arc(26, -22, 26, 0, 7); g.moveTo(13, -22); g.lineTo(39, -22); g.moveTo(26, -35); g.lineTo(26, -9); g.stroke(); } g.restore(); return (t === 'lapiz' ? 120 : 94) * k; }

// ---------- manos hechas de letras ----------
/** Palma, cuatro dedos y pulgar, con volumen. */
export function mano(g, x, y, s, rot, flip, c0, ab = 1) {
  const a = W / 2, b = H / 2, n = C.mt ??= F.lienzo(a, b), q = n.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, a, b); q.translate(x / 2, y / 2); q.rotate(rot); q.scale(flip * s / 2, s / 2); q.lineCap = 'round'; q.lineJoin = 'round';
  const tubo = (p, w) => { q.globalCompositeOperation = 'destination-out'; q.lineWidth = w + 26; q.strokeStyle = '#000'; const t = () => { q.beginPath(); q.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) q.lineTo(p[i], p[i + 1]); q.stroke(); }; t(); q.globalCompositeOperation = 'source-over'; for (let i = 0; i < 5; i++) { q.lineWidth = w * (1 - i * .19); q.strokeStyle = `rgb(${c0.map(v => v * (.52 + i * .12) | 0)})`; t(); } };
  tubo([0, 300, 0, 60], 150); tubo([-60, 60, -160, -50, -232, -138], 60); for (const [i, j, r, l] of [[-92, -110, -.36 * ab, 232], [-32, -130, -.13 * ab, 282], [32, -130, .11 * ab, 268], [92, -108, .34 * ab, 204]]) { const m = l * .5; tubo([i, j, i + Math.sin(r) * m, j - Math.cos(r) * m, i + Math.sin(r * 1.15) * l, j - Math.cos(r * 1.15) * l], 52); }
  q.globalCompositeOperation = 'source-over'; q.filter = 'blur(3px)'; for (let i = 0; i < 5; i++) { const k = 1 - i * .17; q.fillStyle = `rgb(${c0.map(v => v * (.52 + i * .11) | 0)})`; q.beginPath(); q.roundRect(-116 * k, -55 - 95 * k, 232 * k, 210 * k, 62 * k); q.fill(); } q.filter = 'none'; q.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(n, 0, 0);
}
/** La imagen `sm` (a media medida) escrita con letras en abanico. */
export function letrasDe(sm, o = {}) {
  const a = W / 2, b = H / 2, d = sm.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, a, b).data, [c, q] = hoja(undefined, 2), R = ':;ITXHERASBDQ$&%'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '700 20px PiezaMono'; const cy = -1150, M = por([60, 84]);
  for (let r = 1130; r < por([3200, 2700]); r += 18.5) { const pa = 17.5 / Math.max(1500, r * .55 + 780); for (let i = -M; i <= M; i++) { const t = i * pa, x = CX + Math.sin(t) * r, y = cy + Math.cos(t) * r; if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue; const k = (cl(y / 2 | 0, 0, b - 1) * a + cl(x / 2 | 0, 0, a - 1)) * 4, m = Math.max(d[k], d[k + 1], d[k + 2]) / 255; if (m < .14 || azar(i, r | 0, o.sem || 0) < (o.hueco ?? .05)) continue; const l = cl(m * 1.12 + (azar(i, r) - .5) * .16, .05, .999), u = .55 + m * .55; q.fillStyle = `rgb(${[0, 1, 2].map(j => Math.min(245, d[k + j] * u * (o.br ?? 1.05)) | 0)})`; q.save(); q.translate(x, y); q.rotate(-t); q.fillText(R[l * 16 | 0], 0, 0); q.restore(); } }
  return c;
}
/** Colores de las manos, girados según la llama del estilo. */
export const manoCol = c => { if (!K.giro) return c; const n = F.lienzo(1, 1), g = n.getContext('2d'); g.filter = `hue-rotate(${K.giro}deg)`; g.fillStyle = `rgb(${c})`; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };

// ---------- malla de puntos doblada ----------
export function malla(sm, sem) {
  const [n, m] = por([[39, 70], [68, 40]]), p = F.lienzo(n, m), x = p.getContext('2d', { willReadFrequently: true }); x.drawImage(sm, 0, 0, n, m); const d = x.getImageData(0, 0, n, m).data, [c, g] = hoja(undefined, 2), w = (i, j) => { const u = i / n * 2 - 1, v = j / m * 2 - 1; return [CX + u * por([590, 1010]) + Math.sin(v * por([5.6, 4]) + sem) * 43 + Math.sin(i * .35 + sem) * 9, CY + v * por([1010, 590]) + Math.cos(u * por([2.6, 4.2]) + sem * 1.7) * 46 + Math.sin(j * .5 + u * 3) * 10]; };
  F.empieza(0, 0, 0); g.fillStyle = '#fff'; g.strokeStyle = '#e8e8e8'; g.lineWidth = 1.8;
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const on = d[(j * n + i) * 4 + 1] > 95, [a, b] = w(i + .5, j + .5); if (on) { const q = [w(i, j), w(i + 1, j), w(i + 1, j + 1), w(i, j + 1)]; g.beginPath(); q.forEach((k, t) => t ? g.lineTo(...k) : g.moveTo(...k)); g.closePath(); g.stroke(); if (azar(i, j, sem) > .93) { g.beginPath(); g.moveTo(...q[0]); g.lineTo(...q[2]); g.moveTo(...q[1]); g.lineTo(...q[3]); g.stroke(); } g.beginPath(); g.arc(a, b, 2.8, 0, 7); g.fill(); } else if (azar(i, j, sem) > .985) { g.beginPath(); g.moveTo(a - 15, b + 15); g.lineTo(a + 15, b - 15); g.stroke(); } else if (azar(i, j, 2) > .22) { g.beginPath(); g.ellipse(a, b, 4.2, 2.6, .7, 0, 7); g.fill(); } }
  F.plano(c); F.pantalla({ foco: .6, borde: .8, lineas: .01, grano: .008 });
}

// ---------- llamas ----------
/** roja: la del lanzamiento; si no, la primera. */
export function llama(f, roja, fondo = 1) {
  const c = F.lienzo(W, H), g = c.getContext('2d'), t = f * .55, w = (i, a) => Math.sin(t + i * 1.7) * a + Math.sin(t * 1.9 + i) * a * .5, Q = (x, y) => !V ? [x, y] : roja ? [(x - 310) * 1.3 + 56, (y - 572) * 2.16 + 772] : [(x - 1360) * 2.05 + 590, (y - 232) * 1.72 + 812], traza = L => { g.beginPath(); L.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); };
  if (roja) {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); const L = [[888 + w(1, 8), 572 + w(2, 10)], [800 + w(3, 8), 690], [700 + w(4, 10), 800], [545 + w(5, 8), 900], [410, 1000], [310, 1110], [735, 1110], [775 + w(6, 8), 960], [842 + w(7, 8), 840], [892 + w(8, 6), 700]].map(p => Q(...p)), tr = () => traza(L);
    g.filter = 'blur(46px)'; g.fillStyle = K.brasa; g.lineWidth = 60; g.strokeStyle = K.brasa0; tr(); g.stroke(); g.fill(); g.filter = 'blur(9px)'; g.fillStyle = K.fuego; tr(); g.fill(); g.filter = 'blur(4px)'; g.fillStyle = '#fff'; g.save(); g.translate(18, 14); tr(); g.fill(); g.restore(); g.filter = 'none'; g.strokeStyle = K.brasa0; g.globalAlpha = .75; g.lineWidth = 8; g.beginPath(); g.moveTo(...por([[812, 770], [890, 570]])); g.lineTo(...por([[1010, 300], [1050, 280]])); g.stroke(); g.globalAlpha = 1;
  } else {
    if (fondo) { const q = g.createRadialGradient(...por([[590, 1280, 60, 540, 1200, 1400], [1360, 520, 60, 1300, 540, 1300]])); [0, .3, 1].forEach((p, i) => q.addColorStop(p, K.noche[i])); g.fillStyle = q; } else g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.filter = 'blur(16px)'; g.fillStyle = '#040408'; for (const r of por([[[560, 1740, 170, 300], [490, 0, 70, 800]], [[1352, 770, 84, 400], [1312, 0, 40, 230]]])) g.fillRect(...r);
    const L = [[1290 + w(1, 4), 240], [1346 + w(2, 5), 232], [1392 + w(3, 7), 420], [1430 + w(4, 6), 620], [1436, 740], [1392, 806], [1330, 740], [1298 + w(5, 6), 560], [1284 + w(6, 6), 380]].map(p => Q(...p)), tr = () => traza(L);
    g.filter = 'blur(34px)'; g.fillStyle = K.llama; g.strokeStyle = K.llama0; g.lineWidth = 50; tr(); g.stroke(); g.fill(); g.filter = 'blur(12px)'; g.fillStyle = K.llama2; tr(); g.fill(); g.filter = 'blur(5px)'; g.fillStyle = '#fff'; g.save(); g.translate(...por([[590 * .24, 1240 * .12], [1360 * .24, 480 * .12]])); g.scale(.76, .86); tr(); g.fill(); g.restore(); g.filter = 'none';
  } return c;
}

// ---------- 354–391: formas de luz hechas de columnas ----------
const elip=(x,y,cx,cy,rx,ry)=>((x-cx)/rx)**2+((y-cy)/ry)**2;
export function luz(f){const al0=V?(f<371?1.3:f<376?.72:f<381?1.06:.84):1,ce=V?(f<371?.47:f<376?.5:f<381?.52:.47):.49,yo=y=>ce+(y/H-.49)*al0,N1=Math.ceil(W/17);const alas=(x,y)=>{let v=0;const i=x*N1|0;for(const s of[-1,1]){const u=s<0?x:1-x,cx=.245,cy=.455,ex=(u-cx)/.205,ey=(y-cy)/.265;if(Math.abs(ex)>=1)continue;const al=Math.sqrt(1-ex*ex),arr=-al*(1.02+.16*azar(i,4)),aba=al*(.86+.12*azar(i,5))-(ex>.35?(ex-.35)*.75:0);if(ey<arr||ey>aba)continue;const pluma=.5+.5*Math.sin(Math.atan2(ey+1.5,ex+.15)*46+Math.sin(ey*4)*1.2+f*.25),b=cl(ey*1.3+.35),w=(.34+.4*azar(i,6))*(1-b)+b*(.2+.95*pluma),fuera=.62+.5*cl(-ex+.1);v=Math.max(v,w*fuera*cl((ey-arr)*3.2+.25))}if(v<=0&&Math.abs(y-.655)<.03&&Math.abs(x-.5)<.13)v=.22*azar(i,8);return v*1.15},
  colA=(x,y,v)=>{const u=x<.5?x:1-x,ex=(u-.245)/.205,t=cl((y-.2)/.3),b=cl((y-.42)*3.2),fu=f>=362&&f<368&&f!=367?cl(1-elip(x,y,.17,.24,.07,.11))*.9:cl(1-elip(x,y,x<.5?.225:.735,.3,.07,.2))*1.25;let c=[mez(190,82,t),mez(18,40,t),mez(150,240,t)];const q=b*cl(.35-ex*.75);c=[mez(c[0],196,q),mez(c[1],205,q),mez(c[2],235,q)];return[c[0]+fu*150,c[1]+fu*(f>=368?200:50),c[2]*(1-cl(fu)*.85)].map(k=>k*v)},
  ani=(x,y)=>{const a=Math.atan2((y-.5)/.21,(x-.5)/.385),e=Math.sqrt(elip(x,y,.5,.5,.385,.21)),b=.5+.5*Math.sin(a*17+f*.2),g=.1+.12*b;let v=cl(1-Math.abs(e-.97)/g)*(y>.47?1:.35*(b>.55));if(elip(x,y,.5,.09,.17,.05)<1&&azar(x*40|0,3)>.3)v=Math.max(v,.25);return v*1.25},
  aro=(x,y)=>{const a=Math.atan2((y-.52)/.52,(x-.6)/.49),e=Math.sqrt(elip(x,y,.6,.52,.49,.52)),b=.5+.5*Math.sin(a*por([22,26])+f*.12);return cl(1-Math.abs(e-(1+.03*b))/(.075+.075*b))*(.55+.6*b)*(x>.95?.4:1)},
  gente=(x,y)=>{let v=0;const i=x*N1|0,G=[[.07,.36,1.05],[.235,.42,1.2],[.42,.33,.95],[.565,.37,1.15],[.735,.31,1],[.86,.36,.9],[.985,.33,1.1]];for(const[cx,cy0,t]of G){const cy=cy0+Math.sin(f*.3+cx*20)*.006,h=elip(x,y,cx,cy,.036*t,.088*t),hy=cl((y-cy-.06)/.16),an=mez(.03,.098,Math.sqrt(hy))*t,dx=Math.abs(x-cx)/an,fin=.79+.05*Math.cos(cl(dx)*1.5)+.025*azar(i,4);let q=0;if(h<1)q=(.24+.34*Math.sqrt(1-h))*(.6+.6*azar(i,3));else if(y>cy+.06&&dx<1&&y<fin){const b=cl((y-.52)*3.4),bor=dx>.86?.35:1;q=bor*(.2+.22*azar(i,5)+b*(.25+.75*azar(i,6)*(1-.4*dx)))}if(q)v=Math.max(v*(dx<1&&y>cy?.55:1),q)}return v},
  cian=(x,y,v)=>{const n=f<376&&x<.24&&y<.52&&f<374&&y>.2;return n?[230*v,120*v,50*v]:[mez(20,60,v)*v,mez(90,215,y)*v,mez(225,215,y)*v]},azul=(x,y,v)=>{const t=cl((y-.55)*2.4);return[mez(58,96,t*v)*v,mez(62,215,t*v)*v,mez(225,240,t)*v]};
 const inv=[369,371,373].includes(f),fo=f<371?[alas,colA]:f<376?[ani,cian]:f<381?[aro,cian]:[gente,azul],pw=17,ph=21.6,[c,g]=hoja();
 if(inv){F.empieza(1,1,1);const[d,h]=hoja(undefined,2);h.fillStyle='#050505';for(let y=0;y<H;y+=ph)for(let x=0;x<W;x+=pw+3){const v=fo[0](x/W,yo(y));if(v>.1){const r=cl(v*1.25)*11;h.beginPath();h.ellipse(x+10,y+11,Math.max(2,r),Math.max(2.4,r*1.55),.12,0,7);h.fill()}}if(f==369){h.strokeStyle=K.medida;h.lineWidth=3;for(const[x,y]of por([[[170,1270],[420,1180],[800,640]],[[300,680],[660,585],[1345,345]]])){h.strokeRect(x-22,y-12,44,24);F.punto(h,x,y,9,K.punto);h.fillStyle='#fff';marca(h,`x: ${x*2-80}  y: ${y*2-100}`,x-60,y-26,28)}h.strokeStyle='#fff';F.via(h,por([[170,1270,220,1100,330,1100,420,1180],[300,680,420,520,560,520,660,585]]),.5,[12,9],14)}F.punto(h,...por([[540,700],[965,378]]),9,K.punto);F.plano(d,undefined,por([[1.03,0,0,0,1.03,0,0,0,1],[1.04,0,0,0,1.04,0,0,0,1]]),por([[0,1.6,-.03,2.5],[0,1.4,-.06,1.96]]));return F.pantalla({foco:.8,borde:.6,lineas:.004,vineta:0,grano:.004})}
 const temprano=f<362,ent=tabla(f,[[354,.06],[355,.24],[356,.62],[358,.8],[361,1]]);g.font='700 19px PiezaMono';g.textAlign='center';
 for(let j=0;j<H/ph;j++)for(let i=0;i<N1;i++){const x=(i+.5)*pw/W,y=yo((j+.5)*ph);let v=fo[0](x,y);if(f<360){const G=i/5|0,ce=.26+azar(G,f>>1)*.36;v=v>0||f>355?(azar(G,3,f>>1)>.3&&azar(i,(j+(azar(i)*3|0))>>2,f)>.22&&Math.abs(y-ce)<.08+azar(i,G,f>>1)*.22&&Math.abs(y-.45)<.33?.75+.35*azar(i,j>>2,f):0):0}else if(temprano)v=v>0?(azar(i,(j+(azar(i)*4|0))>>2,f)>.36?.95:.12):0;if(temprano&&azar(i,11)>(f<360?por([.7,.6]):por([.6,.5])))v*=f<360?.12:.3;if(x>ent||v<.07)continue;const k=fo[1](x,y,cl(v,0,1.1)).map(t=>Math.min(255,t)|0),X=i*pw,Y=j*ph;if(temprano){g.globalCompositeOperation='lighter';const arr=y<.38+.08*azar(i,2),nu=azar(i,5)>.55,L3=[[-3,arr?[225,20,80]:nu?[210,30,70]:[90,20,60]],[1,y<.24&&x<.3?[190,150,0]:arr?[60,0,120]:nu?[70,200,140]:[20,30,110]],[4,[70,50,255]]];for(const[d,m]of L3){g.fillStyle=`rgba(${m},${cl(v)})`;g.fillRect(X+4+d,Y,5,ph+.5)}g.globalCompositeOperation='source-over'}else{g.fillStyle=`rgba(${k},.95)`;g.fillRect(X+2,Y,4,ph+.5);g.fillStyle=`rgba(${k},.6)`;g.fillRect(X+10.5,Y,4,ph+.5);g.fillStyle=`rgb(${k.map(t=>Math.min(255,t*1.3)|0)})`;if(v>.62)g.fillText('S0EDIXA'[(i*3+j*5+(f>>1))%7],X+8,Y+16)}}
 F.empieza(0,0,0);if(K.giro){const d=F.lienzo(W,H),h=d.getContext('2d');h.filter=`hue-rotate(${K.giro}deg)`;h.drawImage(c,0,0);g.clearRect(0,0,W,H);g.drawImage(d,0,0)}g.save();g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='lighter';g.filter='blur(16px)';g.globalAlpha=temprano?.9:.55;g.drawImage(c,0,0);g.restore();const osc=f==391?.35:1;if(osc<1){g.fillStyle='rgba(0,0,0,.65)';g.fillRect(0,0,W,H)}
 F.plano(c,undefined,I,[0,0,temprano?-.03:0,0]);
 F.pantalla({foco:.8,borde:.8,lineas:.01,vineta:.05,grano:.008})}

// ---------- reloj ----------
// [id, nota, desde, hasta, cuadro donde espera o tramo que repite, frase]
const TRAMOS = [
  ['anio', 'los años ruedan y el número se mide', 1, 37, 36, null], ['caja', 'una caja escribe la frase mientras cambian las pantallas', 38, 97, [84, 96], 'caja'], ['cada', 'las ventanas se apilan sobre la frase', 98, 167, 127, 'cada'], ['giro', 'palabra gigante en bloques', 168, 190, 187, 'giro'], ['muchos', 'el ojo refleja las ventanas', 191, 217, 214, 'muchos'], ['clave', 'la palabra en cuadritos', 218, 236, 234, 'clave'],
  ['producto', 'los iconos pasan en macro', 237, 262, [241, 262], 'producto'], ['empieza', 'manos hechas de letras', 263, 277, 277, 'empieza'], ['un', 'palabra corta en celdas', 278, 289, 284, 'un'], ['buen', 'una llama', 290, 319, [296, 315], 'buen'], ['lanzamiento', 'la llama del despegue', 320, 353, [328, 349], 'lanzamiento'], ['y_todo', 'formas de luz', 354, 390, [382, 390], 'y_todo'], ['empieza_2', 'el ojo se oscurece', 391, 407, 405, 'empieza_2'], ['video', 'las publicaciones pasan', 408, 459, [420, 455], 'video'],
];
const BASE = { cada: 8, giro: 8, muchos: 18, clave: 7, empieza: 4, un: 6, empieza_2: 10 }; // cuadros de espera del diseño
const VE = { cada: [98, 134] }; // hasta dónde se ve la frase cuando no es toda la escena
export const LECTURA = {}, ESCENAS = [], RELOJ = [];
{
  const mas = P.tiempos || {};
  for (const [id, nota, a, b, donde, k] of TRAMOS) {
    const t0 = RELOJ.length, [x, y] = VE[id] || [a, b], ve = y - x + 1 + (BASE[id] || 0), s = k ? FR[k] : '', extra = Math.max(0, Math.ceil(palabras(s) * 9 - ve)) + Math.max(0, Math.round((+mas[id] || 0) * 30)); let n = (BASE[id] || 0) + extra;
    for (let f = a; f <= b; f++) { RELOJ.push(f); if (Array.isArray(donde)) { if (f === donde[1]) for (let i = 0, m = donde[1] - donde[0] + 1; i < n; i++) RELOJ.push(donde[0] + i % m); } else if (f === donde) for (let i = 1; i <= n; i++) RELOJ.push(f + Math.min(i, 95) / 100); }
    ESCENAS.push({ id, a: +(t0 / 30).toFixed(2), b: +(RELOJ.length / 30).toFixed(2), nota, textos: k ? [String(s)] : [`${A.antes} ${A.numero}`.trim()] }); if (k) LECTURA[id] = (ve + extra) / 30;
  }
  const s = [CI.llamada, CI.palabra, CI.frase].join(' '), N = Math.max(104, Math.ceil(12 + String(CI.frase).length / 3.4) + 62, 14 + palabras(s) * 9) + Math.max(0, Math.round((+mas.cierre || 0) * 30)), t0 = RELOJ.length; for (let n = 0; n < N; n++) RELOJ.push(1000 + n);
  ESCENAS.push({ id: 'cierre', a: +(t0 / 30).toFixed(2), b: +(RELOJ.length / 30).toFixed(2), nota: 'la palabra para comentar y el logo', textos: [CI.llamada, CI.palabra, CI.frase] });
}
/** Segundo en que se ve por primera vez el cuadro f. */
export const segundoDe = f => RELOJ.indexOf(f) / 30;

// ---------- el guion: la frase, siempre quieta y legible ----------
export function guion(f) {
  const e = Math.floor(f), en = (...l) => l.includes(e);
  if (e >= 38 && e < 98) { const p = cualPantalla(f); return frase('caja', cl(1 + (f - 39) * 23 / 39, 1, 24) / 24, !(en(42, 43, 44) || parseInt(p.caja.slice(1, 3), 16) < 128), en(38, 40, 41, 97) ? .66 : 0); }
  if (en(98, 100, 101, 103, 104, 105, 106, 107, 128, 130)) return frase('cada', nCada(f) / GU.cada.largo, 1, .6);
  if (en(132, 134)) return frase('cada', 1, 1, .6, V && e === 134 ? [478, 640] : [480, 0]);
  if (e >= 191 && e < 218) return frase('muchos', (f - 190) / 19, 0);
  if (e >= 218 && e < 237) {
    const L = [...CLAVE].length, u = { 218: 0, 219: 1, 220: 1, 221: 2, 222: 2, 223: 3, 224: 3, 225: 3 }[e] ?? 5, n = Math.ceil(u / 5 * L), neg = en(231, 232, 235, 236), s = sitioClave(), c = neg ? NEGRO : '#f6f6f6'; if (!n) return; const R = cajasClave(n);
    encima(R, neg, neg ? .3 : en(219, 221, 224, 226) ? .45 : 0, g => bloques(g, CLAVE, s.x, s.b, s.cw, s.ch, .82, n, { tosco: 3 * Math.min(1, s.cw / 20), c })); if (n === L) { const a = R[0][0], z = R.at(-1); anota(CLAVE, 'frase', s.ch * 9 / .55, a, s.b - s.ch * 9, z[0] + z[2] - a, s.ch * 9, c); } return;
  }
  if (e >= 237 && e < 263) return frase('producto', 1, 0);
  if (V && e >= 263 && e < 278) return frase('empieza', 1, 0);
  if (e >= 284 && e < 290) { const R = uno(null, 1.06); encima([R], 0, en(286, 288, 289) ? .75 : 0, g => uno(g, 1.06, .88)); anota(UNO, 'frase', R[3], ...R, '#f1f1f1'); return; }
  if (e >= 290 && e < 320) return frase('buen', 1, en(316, 317));
  if (e >= 320 && e < 354) return frase('lanzamiento', 1, en(320, 321, 324, 325));
  if (e >= 357 && e < 391) return frase('y_todo', e < 359 ? .045 : e < 360 ? .27 : e < 361 ? .5 : 1, en(369, 371, 373), e < 359 || en(369, 371, 373) ? .8 : GU.y_todo.a);
  if (e >= 391 && e < 408) return frase('empieza_2', [0, 1, 2, 5, 6, 8, 9, 10, 11][cl(e - 391, 0, 8)] / 11, 0);
  if (e >= 408 && e < 460) return frase('video', e < 409 ? 0 : e < 411 ? .15 : e < 412 ? .38 : e < 413 ? .54 : e < 415 ? .7 : e < 417 ? .92 : 1, 0);
}
