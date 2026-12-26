// La pieza: lee pieza.json, levanta la obra y cumple kit/estudio/CONTRATO.md. Aquí no hay textos ni colores: todo está en pieza.json.
import { leePieza, letrasListas, letraPedida, claseDe, soloProbada, EN, cuenta } from '/kit/estudio/escena/datos.js';
import { Foto, inicia, lienzo, THREE } from './motor3d.js';
import { levanta } from './obra.js';
import { crea, limpio, FORMATOS } from './capas.js';
import { logo } from '/kit/estudio/escena/recursos.js';
import { lumRGB, lum, contrasteL, contraste } from '/kit/estudio/escena/color.js';
import { limita, tramo, suave } from '/kit/estudio/escena/tiempo.js';

const q = new URLSearchParams(location.search), { P: leido, base } = await leePieza(); // ya en el idioma pedido
const junta = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? junta(a?.[k] || {}, v) : v; return o; };
let D = leido;
const est = q.get('estilo'); if (est && est !== 'A') { if (!D.variantes?.[est]) throw new Error(`No hay variante «${est}» en pieza.json. Las que hay: A, ${Object.keys(D.variantes || {}).join(', ')}`); D = junta(D, D.variantes[est]); }
if (!D.marca?.nombre) throw new Error('Falta marca.nombre en pieza.json');
const fmt = q.get('formato') || D.formato || '9x16', F = FORMATOS[fmt]; if (!F) throw new Error(`No conozco el formato «${fmt}». Los que hay: ${Object.keys(FORMATOS).join(', ')}`);
const escala = +q.get('escala') || 1, par = v => Math.round(v * escala / 2) * 2, ruta = s => new URL(s, base).href, extra = limita((D.tiempos?.escribir ?? 2.44) - 2.44, 0, 6), dur = 30 + extra, fps = 30, faltan = [];
const cv = inicia(F.W, F.H, par(F.W) / F.W); document.body.append(cv);

// letras: las del kit, o las que diga pieza.json
const KF = '/kit/estilos/interfaz-ampliada/fuentes/', tip = D.tipografia || {}, LET = [['SCTexto', 400, KF + 'inter-400.woff2'], ['SCTexto', 500, KF + 'inter-500.woff2'], ['SCTexto', 600, '/kit/fuentes/inter-600.woff2'], ['SCTitulo', 600, '/kit/fuentes/inter-600.woff2'], ['SCTitulo', 700, '/kit/fuentes/inter-700.woff2'], ['SCChat', 400, KF + 'instrument-serif.woff2']];
if (tip.titulos) LET.push(['SCPropia', 700, ruta(tip.titulos)]); if (tip.chat) LET.push(['SCPropiaChat', 400, ruta(tip.chat)]);
await Promise.all(LET.map(async ([f, w, u]) => { try { document.fonts.add(await new FontFace(f, `url("${u}")`, { weight: String(w) }).load()); } catch { faltan.push(`No pude abrir la letra «${decodeURI(u.split('/').pop())}»: se usa la del kit`); } }));
const pedida = { titulo: await letraPedida('titulo', 'SCPedida', [{ peso: 600 }, { peso: 700 }]), apoyo: await letraPedida('apoyo', 'SCApoyo', [{ peso: 400 }, { peso: 600 }]) };
soloProbada(); await letrasListas({ SCTexto: { clase: 'sans', pesos: [{ peso: 400 }, { peso: 600 }] }, SCTitulo: { clase: 'sans', pesos: [{ peso: 700 }] }, SCChat: { clase: 'serif', pesos: [{ peso: 400 }] }, ...(pedida.titulo ? { SCPedida: { clase: claseDe('titulo'), pesos: [{ peso: 700 }] } } : {}), ...(pedida.apoyo ? { SCApoyo: { clase: claseDe('apoyo'), pesos: [{ peso: 400 }] } } : {}) });
const fam = { texto: `${pedida.apoyo ? 'SCApoyo, ' : ''}SCTexto, Arial, sans-serif`, titulo: `${pedida.titulo ? 'SCPedida, ' : ''}${tip.titulos ? 'SCPropia, ' : ''}SCTitulo, Arial, sans-serif`, chat: `${tip.chat ? 'SCPropiaChat, ' : ''}SCChat, Georgia, serif`, mono: 'ui-monospace, Consolas, Menlo, monospace' };
let marca; try { marca = await logo(ruta(D.marca.logo)); } catch { faltan.push(`No pude abrir el logo «${D.marca.logo}»`); const c = lienzo(100, 100, x => { x.fillStyle = '#888'; x.fillRect(0, 0, 100, 100); }); marca = { img: c, rec: [0, 0, 100, 100], prop: 1, pierde: () => 0 }; }

const O = levanta(D), base3d = O.camara, K = crea({ D, F, fam, logo: marca, extra }), foto = new Foto(O); K.prepara(O);
const c2 = lienzo(cv.width, cv.height), x2 = c2.getContext('2d'), tex = new THREE.CanvasTexture(c2); tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = true; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
// en formatos anchos, el plano se corre a un lado de la frase y el cierre deja aire para el texto
if (F.plano || F.fin) O.camara = t => { const c = base3d(t), k = 1 - suave(tramo(t, 5.75, 7.1)), q = suave(tramo(t, 25.6, 27.2)), [e, dx] = F.plano, [fx, fy] = F.fin || [0, 0], x = dx * k + fx * q; return { ...c, p: [c.p[0] + x, c.p[1], c.p[2]], m: [c.m[0] + x, c.m[1] + fy * q, c.m[2]], fov: 2 * Math.atan(Math.tan(c.fov * Math.PI / 360) * (1 + (e - 1) * k)) * 180 / Math.PI }; };
const INI = 3.86, UI = 5.55; // el plano aparece y luego se borra su fondo; en el reloj de la obra
function dibuja(seg, o = {}) {
  seg = limita(seg, 0, dur - 1e-4); const t = seg - extra, cam = O.camara; x2.setTransform(1, 0, 0, 1, 0, 0); x2.clearRect(0, 0, c2.width, c2.height); x2.scale(c2.width / F.W, c2.height / F.H); const opaca = t < UI;
  if (t < INI) { // la tarjeta del chat crece hasta llenar la pantalla: por ahí se entra al plano
    const g = suave(tramo(t, 3.5, INI)), [cx, cy, cw, ch, cr] = K.tarjeta(), mx = cx + cw / 2, my = cy + ch / 2, z = 1 + g; x2.save(); x2.fillStyle = K.C.fondo_chat; x2.fillRect(0, 0, F.W, F.H); x2.translate(mx, my); x2.scale(z, z); x2.translate(-mx, -my); K.chat(x2, seg); x2.restore();
    if (g > 0) { const l = (a, b) => a + (b - a) * g, X = l(cx, 0), Y = l(cy, 0), w = l(cw, F.W), h = l(ch, F.H); x2.save(); x2.beginPath(); x2.roundRect(X, Y, w, h, l(cr, 0)); x2.clip(); x2.globalAlpha = suave(tramo(g, 0, .3)); x2.fillStyle = K.C.fondo_plano; x2.fillRect(X, Y, w, h); x2.globalAlpha = suave(tramo(g, .3, .9)); const e = w / F.W; x2.translate(X, Y + h / 2 - F.H * e / 2); x2.scale(e, e); K.plano(x2, t, O, p => foto.proyecta(cam(t), p), x2.globalAlpha); x2.restore(); }
  } else { const fondo = 1 - suave(tramo(t, UI, UI + .45)); if (t < 8 && !o.sinPlano) K.plano(x2, t, O, p => foto.proyecta(cam(t), p), fondo); K.frases(x2, t, o.sinTexto); }
  tex.needsUpdate = true; foto.dispara(t, { camara: cam, exposicion: O.exposicion, N: o.pasadas || +q.get('pasadas') || 0, obturador: .5 / fps, capa: tex, opaca });
}
const T = D.textos || {}, s = v => +(v + extra).toFixed(2), escenas = [
  ['01', 0, 2.92, 'Se escribe el pedido en el chat', [limpio(K.P.split('\n')[0])]], ['02', 2.92, 3.86, 'El asistente contesta y abre el plano', [D.chat?.respuesta || '']], ['03', 3.86, 5.6, 'El plano se dibuja', [limpio(T.plano || '')]], ['04', 5.6, 8, 'Las líneas caen al terreno y se excava', []], ['05', 8, 10.4, 'Hierro, formaleta y cimiento', []], ['06', 10.4, 14.8, 'Placas, columnas, cubierta y muros', [limpio(T.modelo || '')]], ['07', 14.8, 17, 'Adentro: redes', []], ['08', 17, 18.7, 'Entran los vidrios', []], ['09', 18.7, 20.4, 'Pintura y piso', []], ['10', 20.4, 23.3, 'Muebles y luces', [limpio(T.recorrido || '')]], ['11', 23.3, 26.6, 'Se sale al patio; atardece', []], ['12', 26.6, 30, 'Noche y cierre', [D.marca.nombre, limpio(T.lema || ''), limpio(T.llamada || '')]],
].map(([id, a, b, nota, textos]) => ({ id, a: a ? s(a) : 0, b: s(b), nota, textos: textos.filter(Boolean) }));

/** Avisos: lo que no cabe, lo que no se alcanza a leer, lo que falta y el contraste medido en el cuadro de verdad. */
function revisa() {
  const A = [], pon = (nivel, escena, que) => A.push({ nivel, escena, que }), corto = t => `«${limpio(t).slice(0, 40)}${limpio(t).length > 40 ? '…' : ''}»`; faltan.forEach(f => pon('error', '—', f)); if (marca.pierde(.01) > .35) pon('aviso', '12', 'El logo se pierde de noche: usa una versión clara en marca.logo'); if (marca.pierde(lum(K.C.caja_chat)) > .35) pon('aviso', '02', 'El logo casi no se ve sobre la tarjeta clara del chat');
  const ESC = { plano: '03', modelo: '06', recorrido: '10', nombre: '12', lema: '12', llamada: '12' }, Y = { plano: F.bajo, modelo: F.frase, recorrido: F.frase, nombre: F.marca, lema: F.marca + 134 * F.k, llamada: F.cta };
  for (const [k, B] of Object.entries(K.B)) { const txt = k === 'nombre' ? D.marca.nombre : T[k]; if (!txt) { pon('aviso', ESC[k], `Falta textos.${k}`); continue; } if (!B.cabe) pon('error', ESC[k], `${corto(txt)} no cabe: acórtala (textos.${k})`); if (/\*/.test(limpio(txt))) pon('aviso', ESC[k], `${corto(txt)} tiene un asterisco suelto`); const [a, b] = K.tiempos[k], hay = Math.min(b, 30) - a - .2, pide = Math.max(1, (EN.original ? limpio(txt).split(/\s+/).length : cuenta(limpio(txt))) * .3); if (hay < pide - .05 && k !== 'nombre') pon('aviso', ESC[k], `${corto(txt)} necesita ${pide.toFixed(1)} s y está ${hay.toFixed(1)} s: quítale palabras`); }
  if (Y.lema + K.B.lema.h > F.cta - 40 && fmt !== '9x16') pon('error', '12', 'El lema choca con la llamada: acorta textos.lema'); if (!K.P.trim()) pon('error', '01', 'Falta chat.pedido'); if (K.G.px < 40) pon('aviso', '01', `El pedido quedó en letra de ${K.G.px} px (${K.G.L.length} renglones): acórtalo a unas 330 letras`); if (K.G.L.length > 11) pon('error', '01', 'El pedido no cabe en la caja: acórtalo'); const cps = K.P.length / (2.44 + extra); if (cps > 150) pon('aviso', '01', `El pedido se escribe a ${Math.round(cps)} letras por segundo: acórtalo o sube tiempos.escribir`);
  for (const [B, n, t] of [[K.saludo, 'chat.saludo', D.chat?.saludo], [K.resp, 'chat.respuesta', D.chat?.respuesta], [K.hNom, 'chat.herramienta.nombre', ''], [K.hDet, 'chat.herramienta.detalle', ''], ...O.plano.textos.map(e => [e.B, 'plano.espacios', e.t])]) if (!B.cabe) pon('error', n === 'plano.espacios' ? '03' : '02', `${n} ${t ? corto(t) : ''} no cabe: acórtalo`); if (contraste(K.C.tinta_chat, K.C.caja_chat) < 7) pon('aviso', '01', 'La letra del chat tiene poco contraste: revisa colores.tinta_chat');
  if (O.solidos.length > 128) pon('aviso', '06', `Hay ${O.solidos.length} cuerpos para la luz y el tope es 128: los últimos no hacen sombra indirecta`); if (D.obra?.ancho && (D.obra.ancho < 9.6 || D.obra.ancho > 13.2)) pon('aviso', '06', 'obra.ancho va de 9,6 a 13,2 m: se ajustó al límite');
  const ojo = lienzo(cv.width, cv.height), ox = ojo.getContext('2d', { willReadFrequently: true }), k = cv.width / F.W, mira = (B, X, y0, seg, esc, txt, color, min) => { const X0 = Math.max(0, Math.round(X * k)), Y0 = Math.max(0, Math.round(y0 * k)), d = ox.getImageData(X0, Y0, Math.max(1, Math.min(cv.width - X0, Math.round(B.w * k))), Math.max(1, Math.min(cv.height - Y0, Math.round(B.h * k)))).data, v = []; for (let i = 0; i < d.length; i += 16) v.push(lumRGB(d[i], d[i + 1], d[i + 2])); v.sort((a, b) => a - b); const c = contrasteL(lum(color), v[Math.floor(v.length * .92)] * .86); if (c < min) pon(c < min * .75 ? 'error' : 'aviso', esc, `${corto(txt)}: contraste ${c.toFixed(1)}:1 en el segundo ${s(seg)}; hace falta ${min}:1. Baja «brillo» o cambia colores_obra`); };
  for (const [seg, ks] of [[4.6, ['plano']], [12.1, ['modelo']], [13.8, ['modelo']], [21.2, ['recorrido']], [22.7, ['recorrido']], [28.5, ['nombre', 'lema', 'llamada']]]) { dibuja(seg + extra, { sinTexto: true, pasadas: 3 }); ox.drawImage(cv, 0, 0); for (const n of ks) { const t = n === 'nombre' ? D.marca.nombre : T[n]; if (t) mira(K.B[n], F.x, Y[n], seg, ESC[n], t, '#ffffff', n === 'lema' ? 7 : 4.5); if (t && /\*[^*]+\*/.test(t)) mira(K.B[n], F.x, Y[n], seg, ESC[n], t, K.C.resalte, 4.5); } }
  return A;
}
window.pieza = { ancho: cv.width, alto: cv.height, fps, dur, lienzo: cv, listo: () => foto.listo(), dibuja, escenas, revisa, D, O, foto };
