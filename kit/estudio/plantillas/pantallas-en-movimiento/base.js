// Base de una plantilla en lienzo: lee pieza.json, carga letras y archivos, ajusta los textos, mezcla el desenfoque de movimiento y revisa.
// No sabe nada de las escenas. Reutiliza color, formatos y letras del motor (kit/estudio/escena).
import { FORMATOS } from '/kit/estudio/escena/formato.js';
import { FUENTES } from '/kit/estudio/escena/estilos.js';
import { lum, lumRGB } from '/kit/estudio/escena/color.js';
import { leePieza, letrasListas, letraPedida, claseDe, cabe as anotaCabe, EN, rtl, cuenta, grafemas, palabras as trozos } from '/kit/estudio/escena/datos.js';

export { EN, rtl, trozos };

// ---------- números ----------
export const lim = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, paso = (t, a, b) => lim((t - a) / (b - a));
export const sal = x => 1 - (1 - lim(x)) ** 3, sal5 = x => 1 - (1 - lim(x)) ** 5, ent = x => lim(x) ** 3, es = x => { x = lim(x); return x * x * (3 - 2 * x); };
/** Azar repetible: misma semilla, misma serie. */
export const dado = s => () => (s = s * 16807 % 2147483647) / 2147483647;
export const nuevo = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

// ---------- datos ----------
const q = new URLSearchParams(location.search), { P: crudo, ruta: completa } = await leePieza(); // ya en el idioma pedido
export const P = crudo, AVISOS = [], falta = (nivel, que, escena = 'pieza.json') => { if (!AVISOS.some(a => a.que === que)) AVISOS.push({ nivel, escena, que }); };
/** Dirección de un archivo nombrado en pieza.json: las rutas son relativas a ese archivo. */
export const ruta = completa;
const pideE = q.get('estilo'), estilos = P.estilos || {}, nombres = P.variantes || Object.keys(estilos), porLetra = /^[A-Z]$/.test(pideE || '') && nombres[pideE.charCodeAt(0) - 65];
export const ESTILO = porLetra || pideE || P.estilo || nombres[0]; if (!estilos[ESTILO]) throw new Error(`No hay estilo «${ESTILO}» en pieza.json. Hay: ${Object.keys(estilos).join(', ')}.`);
export const COLORES = estilos[ESTILO], FORMATO = q.get('formato') || P.formato || '9x16', formatos = P.formatos || ['9x16', '16x9'];
if (!formatos.includes(FORMATO)) throw new Error(`Esta plantilla está compuesta para ${formatos.join(' y ')}. Para ${FORMATO} hay que componerla aparte; no se recorta.`);
for (const [k, v] of Object.entries(COLORES)) if (k !== 'nombre' && !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`estilos.${ESTILO}.${k}: «${v}» no es un color. Escríbelo así: #E3008C.`);
export const F = FORMATOS[FORMATO], W = F.W, H = F.H, VERT = H > W;
export const PASADAS = +q.get('pasadas') || 0, VER = q.has('ver') ? { t: q.get('t') } : null;
const par = v => Math.round(v * (+q.get('escala') || 1) / 2) * 2;
/** Lienzo donde se dibuja, en medidas del formato (1080 o 1920 de ancho) sin importar la escala. */
export const cv = nuevo(par(W), par(H)), E = cv.width / W, X = cv.getContext('2d');

// ---------- archivos ----------
const abre = (u, crossOrigin) => new Promise((s, n) => { const i = new Image(); if (crossOrigin) i.crossOrigin = 'anonymous'; i.onload = () => s(i); i.onerror = n; i.src = u; });
/** Imagen de pieza.json. Si no abre, queda anotado para revisa() y devuelve null. */
export async function imagen(f, donde) { if (!f) return null; try { return await abre(ruta(f), /^https?:/.test(f)); } catch { falta('error', `${donde}: no existe o no se puede abrir «${f}».`); return null; } }
const I = '/kit/estilos/interfaz-ampliada/fuentes/inter-', CORTES = { Inter: [500, 600, 700].map(p => ({ src: `${I}${p}.woff2`, weight: String(p) })) };
export async function letras() {
  const T = P.tipografia || {}, fam = T.familia || 'Inter', L = T.archivo ? [{ src: ruta(T.archivo), weight: '100 900' }] : CORTES[fam] || FUENTES[fam]?.filter(f => !f.style)?.map(f => ({ ...f, src: new URL(f.src, new URL('/kit/estudio/escena/', location.href)).href }));
  if (!L) falta('error', `tipografia.familia: no hay «${fam}». Hay: ${Object.keys(FUENTES).join(', ')}. O pon tu archivo en tipografia.archivo.`);
  const pon = async (n, { src, ...o }) => { const f = new FontFace(n, `url("${src}")`, o); document.fonts.add(f); await f.load(); };
  const pesos = [500, 600, 700].map(peso => ({ peso })), pedida = await letraPedida('titulo', 'Pieza', pesos); /* «letras.titulo» en pieza.json: cualquiera del catálogo o un archivo */
  if (!pedida) try { await Promise.all((L || CORTES.Inter).map(f => pon('Pieza', f))); } catch { falta('error', `tipografia: no se pudo abrir la letra «${T.archivo || fam}».`); await Promise.all(CORTES.Inter.map(f => pon('Pieza', f))).catch(() => {}); }
  await pon('PiezaMono', { src: '/kit/estilos/objeto-3d/fuentes/jbmono-600.woff2' });
  await letrasListas({ Pieza: { ...(pedida ? { clase: claseDe('titulo') } : { familia: fam }), pesos }, PiezaMono: { clase: 'mono', pesos: [{ peso: 600 }] } });
}

// ---------- texto ----------
const mx = nuevo(8, 8).getContext('2d'), fuente = (x, tam, peso, mono, esp = 0) => { if (EN.escritura === 'Arab') peso = Math.min(800, peso + 100); /* el trazo árabe se ve más delgado a igual peso */ x.font = `${peso} ${tam}px ${mono ? 'PiezaMono' : 'Pieza'}`; x.letterSpacing = '0px'; x.wordSpacing = `${esp < -.03 ? .07 * tam : 0}px`; }; // con letras muy juntas, la palabra necesita más aire
/** Ancho de tinta de un texto; `esp` es el espacio entre letras como parte del tamaño. */
export function mide(s, tam, peso = 600, esp = 0, mono) { esp *= EN.junta; fuente(mx, tam, peso, mono, esp); const m = mx.measureText(s), a = m.actualBoundingBoxLeft, b = m.actualBoundingBoxRight; return { w: a + b + esp * tam * ([...s].length - 1), a, prefijo: n => { fuente(mx, tam, peso, mono, esp); return mx.measureText(s.slice(0, n)).width + esp * tam * n; } }; }
export const REG = { lista: null, solo: false }; // revisa() pone aquí una lista y cada texto se anota con lo que mide en pantalla
const anota = (x, s, px, py, w, tam, col, rol, pedido) => {
  if (!REG.lista || x !== X || !rol) return; const m = x.getTransform(), k = Math.hypot(m.a, m.b) / E, p = (a, b) => [(m.a * a + m.c * b + m.e) / E, (m.b * a + m.d * b + m.f) / E], Q = [p(px, py - tam * .73), p(px + w, py - tam * .73), p(px + w, py), p(px, py)], xs = Q.map(v => v[0]), ys = Q.map(v => v[1]);
  REG.lista.push({ s, rol, px: tam * k, queda: tam / (pedido || tam), col, alfa: x.globalAlpha, x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
};
/** Escribe una línea. `max`: ancho que no puede pasar; si no cabe, baja de tamaño. al: 'izq' | 'cen' | 'der'. Devuelve { w, tam }. */
export function letra(x, s, px, py, tam, peso, col, { esp = 0, al = 'izq', max = 0, rol, mono } = {}) {
  s = String(s ?? ''); if (!s) return { w: 0, tam }; if (max) anotaCabe(s, { ancho: max, px: tam * .85 }); const pedido = tam; let m = mide(s, tam, peso, esp, mono); if (max && m.w > max) { tam *= max / m.w; m = mide(s, tam, peso, esp, mono); }
  const x0 = al === 'der' ? px - m.w : al === 'cen' ? px - m.w / 2 : px; esp *= EN.junta; fuente(x, tam, peso, mono, esp); x.fillStyle = col; x.textAlign = 'left'; x.letterSpacing = `${esp * tam}px`; x.fillText(s, x0 + m.a, py); x.letterSpacing = '0px'; anota(x, s, x0, py, m.w, tam, col, rol, pedido); return { w: m.w, tam };
}
const FLOJAS = /(^|\s)(a|al|con|de|del|el|en|la|las|lo|los|no|o|para|por|que|se|sin|su|tu|un|una|y)$/i; // palabras que quedan mal al final de un renglón
/** Reparte una frase en renglones para que quede lo más grande posible. Si viene como lista, respeta los renglones. */
export function bloque(texto, { max, tam, peso = 600, esp = 0, renglones = 3, inter = 1, alto = 1e9 }) {
  const pedido = tam; if (EN.llena && tam > 100) tam *= .74; /* cada letra llena su cuadro: al mismo número se ve mucho más grande */ inter += EN.aire || 0;
  const cabe = L => { const a = Math.max(...L.map(l => mide(l, 100, peso, esp).w)) / 100; return Math.min(tam, max / a, alto / (inter * L.length)); };
  anotaCabe(texto, { ancho: max, renglones: Array.isArray(texto) ? texto.length : renglones, px: tam * .8 }); let L; if (Array.isArray(texto)) L = texto.filter(Boolean); else { const p = EN.original ? String(texto || '').trim().split(/\s+/) : trozos(String(texto || '').trim()), une = l => (EN.original ? l.join(' ') : l.join('').trim()), sale = [[une(p)]]; const parte = (i, h) => { if (h.length < renglones) for (let j = i + 1; j <= p.length; j++) { const n = [...h, une(p.slice(i, j))]; j === p.length ? sale.push(n) : parte(j, n); } }; parte(0, []); const o = sale.map(l => ({ l, t: cabe(l), d: l.reduce((a, s, i) => a + (Math.max(...l.map(z => z.length)) - s.length) ** 2 + (i < l.length - 1 && EN.id === 'es' && FLOJAS.test(s) ? 40 : 0) + (EN.llena && l.length > 1 && grafemas(s).filter(c => /\p{L}/u.test(c)).length < 2 ? 400 : 0), 0) })).sort((a, b) => b.t - a.t || a.l.length - b.l.length || a.d - b.d); /* entre los que quedan casi igual de grandes, el mejor partido */ L = o.filter(v => v.t >= o[0].t * (EN.llena ? .7 : .94)).sort((a, b) => a.d - b.d)[0].l; }
  const t = L.length ? cabe(L) : tam; return { L, tam: t, inter: inter * t, w: L.map(l => mide(l, t, peso, esp).w), pedido, peso, esp };
}
/** Cuánto se corre el renglón `i` de un bloque para que todos empiecen en el mismo borde: 0, salvo en árabe y hebreo, que empiezan a la derecha. */
export const borde = (b, i = 0, w = Math.max(...b.w)) => (rtl() ? w - b.w[i] : 0);
/** La frase sube letra por letra. t0: segundo en que empieza. */
export function sube(s, px, py, tam, t0, t, { peso = 600, esp = 0, paso: p = .047, dur = .36, alto = 300, color, rol = 'frase', pedido } = {}) {
  const m = mide(s, tam, peso, esp), n = [...s].length; let i = 0; fuente(X, tam, peso); X.fillStyle = color; X.textAlign = 'left';
  if (!EN.original) { // lo que se enlaza o va de derecha a izquierda entra por palabras; lo demás, por letras completas
    let j = 0; for (const u of EN.une || rtl() ? trozos(s) : grafemas(s)) { const v = u.trim(), a = m.prefijo(j), w = m.prefijo(j + v.length) - a, q = (t - t0 - i * p) / dur; j += u.length; i += grafemas(v).length; if (!v || q <= 0) continue; const k = 1 - sal(q); X.save(); X.globalAlpha *= lim(q * 2.1); X.translate(rtl() ? px + m.w - a - w : px + m.a + a, py + k * k * alto + k * 20); X.rotate(k * .12); X.fillText(v, 0, 0); X.restore(); fuente(X, tam, peso); }
    if (t > t0 + n * p + dur) anota(X, s, px, py, m.w, tam, color, rol, pedido); return;
  }
  for (let j = 0; j < s.length; j++) { if (s[j] === ' ') continue; const u = (t - t0 - i++ * p) / dur; if (u <= 0) continue; const k = 1 - sal(u); X.save(); X.globalAlpha *= lim(u * 2.1); X.translate(px + m.a + m.prefijo(j), py + k * k * alto + k * 20); X.rotate(k * .12); X.fillText(s[j], 0, 0); X.restore(); fuente(X, tam, peso); }
  if (t > t0 + n * p + dur) anota(X, s, px, py, m.w, tam, color, rol, pedido);
}
/** Las primeras n letras de un texto, sin partir una letra con su acento. */
export const corta = (s, n) => { if (EN.original) return s.slice(0, Math.max(0, n)); let r = ''; for (const c of grafemas(s)) { if (r.length + c.length > n) break; r += c; } return r; };
/** Una palabra en las piezas que se dibujan sueltas: sus letras, o entera donde las letras se enlazan (árabe, hindi). */
export const piezas = s => (EN.original ? [...s] : EN.une ? [s] : rtl() ? grafemas(s).reverse() : grafemas(s));
export const listaEn = (s, p = .047, dur = .36) => [...String(s).replace(/\s/g, '')].length * p + dur; // cuánto tarda en estar completa
export const palabras = s => !EN.original ? cuenta([s].flat().join(' ')) : [s].flat().join(' ').split(/\s+/).filter(v => /[\p{L}\d]/u.test(v)).length, leer = s => Math.max(1, .3 * palabras(s));

// ---------- dibujo ----------
export const caja = (x, a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, r); };
/** Sombra en medidas del formato (la del lienzo no sigue la escala). */
export const sombra = (x, color, borra, dx = 0, dy = 0) => { x.shadowColor = color; x.shadowBlur = borra * E; x.shadowOffsetX = dx * E; x.shadowOffsetY = dy * E; };

/** Desenfoque de movimiento: promedia en la tarjeta gráfica varios instantes dentro del obturador. Su lienzo es el que se exporta. */
export function mezclador() {
  const c = nuevo(cv.width, cv.height), g = c.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true }); if (!g) throw new Error('Este navegador no abre WebGL2.');
  g.getExtension('EXT_color_buffer_float'); const fino = g.getExtension('EXT_float_blend'), sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); return o; }, p = g.createProgram();
  g.attachShader(p, sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(q,0.,1.);}'));
  g.attachShader(p, sh(g.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform sampler2D t;uniform float k;uniform int v;out vec4 o;void main(){ivec2 a=ivec2(gl_FragCoord.xy);if(v==1)a.y=textureSize(t,0).y-1-a.y;o=vec4(texelFetch(t,a,0).rgb*k,1.);}')); g.linkProgram(p); g.useProgram(p);
  const tex = f => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST); if (f) g.texStorage2D(g.TEXTURE_2D, 1, f, c.width, c.height); return t; };
  const e = tex(), a = tex(fino ? g.RGBA32F : g.RGBA16F), fb = g.createFramebuffer(), k = g.getUniformLocation(p, 'k'), v = g.getUniformLocation(p, 'v'); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, a, 0); g.viewport(0, 0, c.width, c.height); g.blendFunc(g.ONE, g.ONE);
  return { lienzo: c, mezcla(instantes, pinta) {
    const n = instantes.length; g.bindFramebuffer(g.FRAMEBUFFER, fb); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.enable(g.BLEND); g.uniform1f(k, 1 / n); g.uniform1i(v, 0);
    for (const s of instantes) { pinta(s); g.bindTexture(g.TEXTURE_2D, e); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, cv); g.drawArrays(g.TRIANGLES, 0, 3); }
    g.disable(g.BLEND); g.bindFramebuffer(g.FRAMEBUFFER, null); g.bindTexture(g.TEXTURE_2D, a); g.uniform1f(k, 1); g.uniform1i(v, 1); g.drawArrays(g.TRIANGLES, 0, 3);
  } };
}

// ---------- revisión ----------
const MIN = { frase: F.min.frase, apoyo: F.min.apoyo, cta: F.min.cta, ficha: 44, boton: 44, cifra: 72 }, cm = (v, n = 1) => v.toFixed(n).replace('.', ',');
/** momentos: [{ t, escena }] que se miran de verdad. lecturas: [{ escena, s, desde, hasta, quieta }]. pinta(t) dibuja sin desenfoque en `lienzo`. */
export function revisa({ momentos, lecturas, pinta, lienzo = cv }) {
  const A = [...AVISOS], di = (nivel, escena, que) => { if (!A.some(a => a.escena === escena && a.que === que)) A.push({ nivel, escena, que }); }, ojo = nuevo(cv.width, cv.height).getContext('2d', { willReadFrequently: true });
  for (const { t, escena } of momentos) {
    REG.lista = []; pinta(t); const L = REG.lista; REG.lista = null; ojo.drawImage(lienzo, 0, 0, cv.width, cv.height);
    for (const i of L) {
      const s = `«${i.s.length > 34 ? i.s.slice(0, 32) + '…' : i.s}»`, min = MIN[i.rol]; if (i.alfa < .9) continue;
      if (min && i.px < min * .94) di(i.px < min * .75 ? 'error' : 'aviso', escena, `${s} mide ${Math.round(i.px)} px y lo mínimo es ${min}. ${EN.original ? 'Acorta el texto' : `Le sobran unas ${Math.max(1, Math.ceil(i.s.length * (1 - i.px / min)))} letras: acórtalo en idiomas/${EN.id}.json`}.`);
      if (i.x < -2 || i.y < -2 || i.x + i.w > W + 2 || i.y + i.h > H + 2) di('error', escena, `${s} se sale del cuadro.`);
      else { const [a, b, c, d] = F.zona, z = Math.max(a - i.x, b - i.y, i.x + i.w - c, i.y + i.h - d); if (z > 70 && i.rol !== 'ficha') di('aviso', escena, `${s} se sale ${Math.round(z)} px de la zona segura.`); }
      const n = Math.max(1, Math.round(i.w / 160)), tinta = lum(i.col); let peor = 99; for (let j = 0; j < n; j++) { const x0 = Math.max(0, Math.round((i.x + i.w * j / n) * E)), y0 = Math.max(0, Math.round((i.y - i.h * .15) * E)), w = Math.min(cv.width - x0, Math.round(i.w / n * E)), h = Math.min(cv.height - y0, Math.round(i.h * 1.3 * E)); if (w < 3 || h < 3) continue; const D = ojo.getImageData(x0, y0, w, h).data, V = []; for (let p = 0; p < D.length; p += 16) V.push(lumRGB(D[p], D[p + 1], D[p + 2])); V.sort((p, q) => p - q); const f = V[Math.floor(V.length * ((EN.llena ? tinta - V[V.length * .05 | 0] > V[V.length * .95 | 0] - tinta /* un carácter denso tapa más de la mitad */ : tinta > V[V.length >> 1]) ? .3 : .7))]; peor = Math.min(peor, (Math.max(tinta, f) + .05) / (Math.min(tinta, f) + .05)); }
      const pide = i.px >= 240 ? 3 : i.px >= 66 ? 4.5 : i.rol === 'apoyo' ? 7 : 4.5; if (peor < pide * .93) di(peor < 3 ? 'error' : 'aviso', escena, `${s} tiene contraste ${cm(peor)}:1 y pide ${cm(pide)}:1. Cambia los colores del estilo «${ESTILO}».`);
    }
    for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) { const p = L[a], z = L[b], w = Math.min(p.x + p.w, z.x + z.w) - Math.max(p.x, z.x), h = Math.min(p.y + p.h, z.y + z.h) - Math.max(p.y, z.y); if (w > 6 && h > 6) di('error', escena, `«${p.s}» y «${z.s}» se enciman. Acorta uno.`); }
  }
  for (const l of lecturas) { const ve = l.hasta - l.desde, pide = l.pide ?? leer(l.s); if (ve < pide - .06) di(ve < pide * .7 ? 'error' : 'aviso', l.escena, `«${[l.s].flat().join(' ')}» se ve completa ${cm(ve)} s y necesita ${cm(pide)}. Acórtala o súbele segundos en «tiempos».`); }
  for (const a of AVISOS) di(a.nivel, a.escena, a.que); // los que aparecieron al dibujar
  return A;
}

/** Vista en el navegador: video.html?ver=1 (o &t=3.2 para un instante). */
export function vista(pieza) { document.body.append(pieza.lienzo); if (!VER) return; pieza.listo().then(() => { const t0 = performance.now(), b = () => { pieza.dibuja(VER.t != null ? +VER.t : (performance.now() - t0) / 1000 % pieza.dur); requestAnimationFrame(b); }; b(); }); }
