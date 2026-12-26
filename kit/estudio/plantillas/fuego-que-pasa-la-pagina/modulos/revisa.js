// REVISIÓN. Mira los cuadros de verdad: textos encogidos, tiempo de lectura, archivos que faltan, colores y contraste. Devuelve [{ nivel, escena, que }].
import { W, H, lienzo } from './base.js'; import { medidas, faltan } from './letra.js'; import { EN } from '/kit/estudio/escena/idioma.js'; import { palabras, PAR, CLAVE } from './pelicula.js'; import { lumRGB, contraste, contrasteL } from '/kit/estudio/escena/color.js';
// tamaño en pantalla, en píxeles de 1080: por debajo del primero es error; por debajo del segundo, aviso
const MIN = { titular: [90, 110], frase: [66, 72], cta: [66, 72], apoyo: [50, 56], mensaje: [48, 58], dato: [34, 40], fondo: [22, 28], objeto: [42, 48] };
const corto = s => `«${s.length > 36 ? s.slice(0, 34) + '…' : s}»`, NUM = Object.fromEntries(PAR.map((k, i) => [k, String(5 + i).padStart(2, '0')]));
const RAROS = /[^\u0009-\u00FF\u0131\u0152\u0153\u02C6\u02DA\u02DC\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]/;
/** Compara el cuadro con y sin letras: donde cambia está la letra, y lo de abajo es su fondo. Devuelve el contraste que supera el 85 % de la letra. */
function mide(con, sin, [y0, y1] = [0, H]) {
  const z = .5, w = W * z, h = (y1 - y0) * z, lee = f => { const c = lienzo(); f(c.getContext('2d')); const q = lienzo(w, h), k = q.getContext('2d', { willReadFrequently: true }); k.drawImage(c, 0, y0, W, y1 - y0, 0, 0, w, h); return k.getImageData(0, 0, w, h).data; }, a = lee(con), b = lee(sin), D = []; let mx = 0;
  for (let i = 0; i < a.length; i += 4) { const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); if (d > 60) { D.push([i, d]); } } if (D.length < 200) return null; const o = D.map(d => d[1]).sort((p, q) => p - q); mx = o[Math.floor(o.length * .9)];
  const C = D.filter(d => d[1] > mx * .8).map(([i]) => contrasteL(lumRGB(a[i], a[i + 1], a[i + 2]), lumRGB(b[i], b[i + 1], b[i + 2]))).sort((p, q) => p - q); return C[Math.floor(C.length * .15)];
}
export function revisa(D, F, estilo) {
  const A = [], di = (nivel, escena, que) => A.push({ nivel, escena, que }), { T, VISTA, mide: G } = F;
  for (const f of new Set(faltan)) di('error', '', `No se pudo abrir «${f}». Revisa la ruta en pieza.json.`);
  // pinta los textos que solo se miden al dibujarse
  const p = lienzo().getContext('2d'); G.detrasA(); G.sCaja(p, T.caja + 40, T.caja + 40); G.sSin(p, T.sin + 20, T.sin + 20); G.sSin(p, T.quema - 1, T.quema - 1); G.sCierre(p, T.cta + 40); for (const k of PAR) G.producto(p, T[k] + 25, T[k] + 25);
  for (const m of medidas.values()) {
    const k = m.k ?? (/^[A-H]$/.test(m.escena) && !/^(tit|cuenta)/.test(m.id) ? 1 / (VISTA[m.escena].o.d || 1) : 1), px = m.px * k, [mal, justo] = MIN[m.rol] || MIN.dato, e = NUM[m.escena] || m.escena;
    if (m.pedido * k > mal + .5 && px < mal) di('error', e, `${corto(m.texto)} no cabe: habría que bajarlo a ${Math.round(px)} px. Acórtalo.`); else if (m.pedido * k > justo + .5 && px < justo) di('aviso', e, `${corto(m.texto)} queda pequeño (${Math.round(px)} px). Con menos letras se lee mejor.`); if (EN.original && RAROS.test(m.texto)) /* en otro idioma lo mira el kit, letra por letra */ di('aviso', e, `${corto(m.texto)} tiene un signo que la letra no trae; se verá con otra.`);
  }
  // tiempo: 0,3 s por palabra y al menos 1 s, contando solo lo que el texto está quieto
  const lee = (e, t, ...x) => { const n = palabras(...x), pide = Math.max(1, .3 * n); if (t + .02 < pide) di('aviso', e, `${corto(x.flat(9).join(' '))} se lee en ${t.toFixed(1)} s y pide ${pide.toFixed(1)} s. Suma tiempo en «tiempos».`); };
  lee('01', (T.caja - 36) / 30, D.apertura.frase); lee('02', (T.sin - T.caja - 17) / 30, D.espera.ficha, D.espera.palabra); lee('03', (25 + T.pausa1) / 30, D.silencio.frase); PAR.forEach((k, i) => lee(NUM[k], (F.finDe(i) - T[k] - (estilo === 'C' ? 0 : i ? 15 : i < 7 ? 6 : 15)) / 30, D.pantallas[CLAVE[k]].titulo)); lee('13', (T.fin - T.cta - 14) / 30, D.cierre.antes, D.cierre.palabra, D.cierre.despues, D.negocio.cuenta); if (T.fin - T.cta < 74) di('error', '13', 'El cierre necesita al menos 2 s quieto.');
  // contraste medido en el cuadro
  const cm = (e, que, min, con, sin, franja) => { const c = mide(con, sin, franja); if (c !== null && c < min) di(c < min * .8 ? 'error' : 'aviso', e, `${que}: contraste ${c.toFixed(1).replace('.', ',')}; pide ${String(min).replace('.', ',')}. Cambia el color.`); };
  cm('01', 'El titular', 4.5, k => k.drawImage(G.detrasA(), 0, 0), k => G.paredClara(k), [390, 720]); const c1 = T.caja + 40, s1 = T.sin + 20, s2 = T.quema - 1, z1 = T.cta + 40;
  cm('02', 'Las dos líneas de arriba', 7, k => G.sCaja(k, c1, c1), k => G.sCaja(k, c1, c1, true), [250, 440]); cm('02', corto(D.espera.palabra), 4.5, k => G.sCaja(k, c1, c1), k => G.sCaja(k, c1, c1, true), [1200, 1440]); cm('03', corto(D.silencio.frase.join(' ')), 4.5, k => G.sSin(k, s1, s1), k => G.sSin(k, s1, s1, true), [350, 640]); cm('03', corto(D.silencio.final), 4.5, k => G.sSin(k, s2, s2), k => G.sSin(k, s2, s2, true), [350, 600]);
  for (const k of PAR) { const n = T[k] + 25, q = D.pantallas[CLAVE[k]].titulo; q.forEach((l, j) => cm(NUM[k], corto(l), 4.5, c => G.producto(c, n, n), c => G.producto(c, n, n, true), [270 + 98 * j, 348 + 98 * j])); }
  cm('13', corto(D.cierre.palabra), 4.5, k => G.sCierre(k, z1), k => G.sCierre(k, z1, true), [600, 772]); cm('13', corto(D.cierre.despues), 7, k => G.sCierre(k, z1), k => G.sCierre(k, z1, true), [800, 980]); cm('13', 'La cuenta', 7, k => G.sCierre(k, z1), k => G.sCierre(k, z1, true), [1010, 1090]); cm('13', 'El logo', 4.5, k => G.sCierre(k, z1), k => G.sCierre(k, z1, true), [265, 385]);
  // colores que llevan letra blanca encima
  for (const [n, c] of [['marca', D.colores.marca], ['confirma', D.colores.confirma]]) { const v = contraste(c, '#FFFFFF'); if (v < 7) di(v < 4.5 ? 'error' : 'aviso', '', `colores.${n} (${c}) lleva letra blanca y da ${v.toFixed(1).replace('.', ',')}; con la luz de noche conviene 7. Usa un tono más oscuro.`); } D.clientes.forEach(c => { if (contraste(c.color, '#FFFFFF') < 3) di('aviso', '05', `El color de ${c.nombre} es muy claro para sus iniciales blancas.`); });
  // que los datos no se contradigan entre pantallas
  const Q = D.pantallas; if (!Q.respuesta.horarios[0].includes(Q.agenda.cita.hora)) di('aviso', '07', `La cita dice «${Q.agenda.cita.hora}», pero el horario elegido es «${Q.respuesta.horarios[0]}».`); if (!Q.agenda.cita.hora.startsWith(Q.agenda.horas[1])) di('aviso', '07', `La cita cae en el segundo renglón de la agenda («${Q.agenda.horas[1]}») y dice «${Q.agenda.cita.hora}».`); if (!Q.respuesta.horarios[0].startsWith(Q.agenda.dias[2])) di('aviso', '07', `La cita cae en la tercera columna («${Q.agenda.dias[2]}») y el horario elegido es «${Q.respuesta.horarios[0]}».`);
  return A.filter((a, i) => A.findIndex(b => b.que === a.que && b.escena === a.escena) === i);
}
