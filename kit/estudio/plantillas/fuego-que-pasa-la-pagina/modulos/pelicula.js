// MONTAJE. Cada escena es una función del cuadro `t` (admite decimales: así se promedian los desenfoques).
import { W, H, S, h2, pinza, paso, sale, suave, mezcla, ruido, una, lienzo, limpia, capa, promedio, grano } from './base.js'; import { letra, cabe, parrafo, ancho } from './letra.js';
import { EN, cuenta } from '/kit/estudio/escena/idioma.js';
import { noche, paredClara, desde, enPantalla, ponFosforo, tuesta, fosforoNuevo, CABEZA, PUNTA, raspon, oro } from './noche.js'; import { prende } from './llama.js'; import { humo, brasa } from './humo.js'; import { incendio } from './incendio.js';
import { creaCaja, fotoCaja } from './caja.js'; import * as M from './tarjetas.js'; import { creaPantallas } from './pantallas.js'; import { rgb, mez } from '/kit/estudio/escena/color.js';
export const PAR = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], CLAVE = { A: 'bandeja', B: 'respuesta', C: 'agenda', D: 'recordatorio', E: 'espera_larga', F: 'interruptor', G: 'seguimiento', H: 'tablero' };
const MX = 43, AT = 584, LIBRE = 634; // margen, ancho de los titulares y ancho libre, en la base de 720×1280
const PQ = { x: 360, b: 990, e: 1.304 }, PC = { x: 420, b: 1254, e: 1.2 }; // el fósforo en el centro y en el cierre
export const palabras = (...t) => !EN.original ? Math.round(cuenta(t.flat(9).join(' '))) : t.flat(9).join(' ').split(/\s+/).filter(p => /[\p{L}\d]/u.test(p)).length;

/** Cuadro en que empieza cada escena. Las escenas duran lo del original y se alargan si el texto pide más tiempo o si `tiempos` lo dice. */
export function reparte(D) {
  const mas = k => Math.round(30 * (D.tiempos?.[k] || 0)), sobra = (n, normal) => Math.max(0, n - normal) * 9, lee = (...t) => Math.max(30, 9 * palabras(...t)), T = { estalla: 5 }; let n = 0; const suma = (k, d) => { T[k] = n; n += Math.round(d); };
  suma('abre', 90 + sobra(palabras(D.apertura.hora, D.apertura.frase), 7) + mas('apertura')); suma('caja', Math.max(60, 18 + lee(D.espera.ficha, D.espera.palabra)) + mas('espera'));
  T.pausa1 = lee(D.silencio.frase) - 25 + mas('silencio'); T.pausa2 = sobra(palabras(D.silencio.final), 3); suma('sin', 66 + T.pausa1 + T.pausa2); suma('quema', 51);
  const base = { A: 60, B: 66, C: 57, D: 66, E: 57, F: 57, G: 66, H: 69 }; for (const k of PAR) { const q = D.pantallas[CLAVE[k]]; suma(k, Math.max(base[k], 15 + lee(q.titulo) + (k === 'E' ? sobra(palabras(q.cuenta[1], q.apoyo), 4) : 0)) + mas(CLAVE[k])); }
  suma('cta', Math.max(90, 15 + lee(D.cierre.antes, D.cierre.palabra, D.cierre.despues, D.negocio.cuenta)) + mas('cierre')); T.fin = n; return T;
}

// ---------- cómo se ve cada parada en cada estilo ----------
// `o` = la pose quieta; `d` = de dónde viene (se suma y se va perdiendo); `op` = tamaño y alcance de la llama; `c` = su fuerza
const VISTAS = X => ({
  B: { A: { o: { x: 548, y: 1000, d: 1.0, ax: 14, ay: 13, az: 3 }, d: { d: .05, ay: 3 }, op: { llama: 1.05, rad: 2.0 }, c: 2.3 }, B: { o: { x: 520, y: 950, d: .97, ax: 10, ay: 16, az: 3 }, d: { d: .05, ay: -4 }, op: { llama: 1.35, rad: 2.6 }, c: 2.6 }, C: { o: { x: 550 + X.X, y: 810 - X.Y, d: .56, ax: 63, az: -12 }, d: { d: .03, az: 4 }, op: { llama: 1.2, rad: 1.7 }, c: 2.5 }, D: { o: { x: 530, y: 955, d: .98, ax: 11, ay: -13, az: -3 }, d: { d: .05, ay: 4 }, op: { llama: 1.15, rad: 2.5 }, c: 2.6 },
    E: { o: { d: 1 }, d: { d: -.10 }, op: { llama: 1.1, rad: 1.6 }, c: 2.3 }, F: { o: { x: 500, y: 935, d: 1.0, ax: 15, ay: 15, az: -5 }, d: { d: .05, ay: -4 }, op: { llama: 1.2, rad: 2.6 }, c: 2.3 }, G: { o: { x: 530, y: 932, d: .98, ax: 10, ay: -14, az: 3 }, d: { d: .05, ay: 4 }, op: { llama: .96, rad: 3.0 }, c: 2.6 }, H: { o: { x: 556, y: 925, d: 1.56, ax: 30, az: 3 }, d: { d: .06, az: -3 }, op: { llama: 1, rad: 1.25 }, c: 1.5 } },
  A: { A: { o: { x: 540, y: 1010, d: 1.02, ax: -10, ay: 13, az: -2 }, d: { d: .05, ay: 3 } }, B: { o: { d: 1, ax: -2, ay: -7 }, d: { d: .05, ay: -4 } }, C: { o: { x: 570 + X.X, y: 900 - X.Y, d: .66, ax: 44, az: 7 }, d: { d: .03, az: 4 } }, D: { o: { d: 1, ax: 4, ay: 9 }, d: { d: .05, ay: 4 } }, E: { o: { d: 1 }, d: { d: -.10 } }, F: { o: { d: .98, ax: -7, ay: -13, az: 3 }, d: { d: .05, ay: -4 } }, G: { o: { d: 1, ax: 3, ay: 8 }, d: { d: .05, ay: 4 } }, H: { o: { x: 548, y: 985, d: 1.58, ax: 44, az: -5 }, d: { d: .06, az: -3 } } },
  C: { A: { o: { x: 560, y: 960, d: 1.06 } }, B: { o: { d: .97 } }, C: { o: { x: 540 + X.X, y: 490, d: .75 } }, D: { o: { d: 1 } }, E: { o: { d: 1 } }, F: { o: { d: 1 } }, G: { o: { d: 1 } }, H: { o: { y: 840, d: 1.72 } } } });
const ESTILOS = { B: { amb: null }, A: { amb: [.86, .90, .985] }, C: { amb: [1.02, 1.02, 1.02], pagina: true } };
export const VALIDOS = Object.keys(ESTILOS);

export function creaPelicula(D, estilo) {
  const T = reparte(D), Q = D.pantallas, PD = creaPantallas(D), VISTA = VISTAS(PD.C)[estilo], E0 = ESTILOS[estilo], CE = D.estilos[estilo], pag = !!E0.pagina, col = D.colores, EN = [[T.sin - 7, T.sin + 7, 32]], IDA = 7, ABRE = 12; // ABRE: cuadros antes del cambio en que prende cada página
  for (const k of PAR) VISTA[k] = { d: {}, op: pag ? { llama: k >= 'E' && k < 'H' ? 1 : 0, rad: 1 } : { llama: 1, rad: 1 }, c: 1, ...VISTA[k] };
  const MEMO = new Map(), foto = (id, f) => { if (!MEMO.has(id)) { if (MEMO.size > 10) MEMO.delete(MEMO.keys().next().value); MEMO.set(id, f()); } return MEMO.get(id); }, copia = q => { const z = lienzo(); z.getContext('2d').drawImage(q, 0, 0); return z; };
  const plano = (k, c) => { k.fillStyle = c; k.fillRect(0, 0, W, H); }, zum = (k, im, x, y, z) => { k.save(); k.translate(x, y); k.scale(z, z); k.translate(-x, -y); k.drawImage(im, 0, 0); k.restore(); };
  // letrero que llena el ancho sin pasar de `tope`; medidas en la base
  const letrero = (k, t, y, tope, color, nota) => { const px = cabe(k, t, tope * S, AT * S, {}, nota), m = k.measureText(t); k.fillStyle = color; k.fillText(t, MX * S + m.actualBoundingBoxLeft, y * S); return px; };
  const renglon = (k, t, x, y, px, color, peso = 640) => { letra(k, px, { peso, aire: .06 }); k.letterSpacing = '-1px'; k.fillStyle = color; k.fillText(t, x, y); };

  // ================= la caja, esperando =================
  const RC = { x: 360, y: 592, l: 240 }, O = creaCaja({ nombre: D.espera.caja, color: col.caja, simbolo: D.img.simbolo, chispa: D.negocio.chispa === undefined ? [.5, .25] : D.negocio.chispa });
  const linea = (k, x0, y0, x1, y1, c, g = 1, d = []) => { k.save(); k.strokeStyle = c; k.lineWidth = g * S; k.setLineDash(d.map(v => v * S)); k.beginPath(); k.moveTo(x0 * S, y0 * S); k.lineTo(x1 * S, y1 * S); k.stroke(); k.restore(); };
  const reticula = (k, x0, y0, x1, y1, c, { a = 1, t = 9 } = {}) => { const g = `rgba(20,18,14,${.6 * a})`; for (const x of [x0, x1]) linea(k, x, 0, x, 1280, g, .9); for (const y of [y0, y1]) linea(k, 0, y, 720, y, g, .9); k.save(); k.globalAlpha = .62 * a; linea(k, x0, y0, x1, y1, c, 1, [5, 4]); linea(k, x1, y0, x0, y1, c, 1, [5, 4]); k.strokeStyle = c; k.lineWidth = S; k.setLineDash([5 * S, 4 * S]); k.beginPath(); k.arc((x0 + x1) / 2 * S, (y0 + y1) / 2 * S, (x1 - x0) / 2 * S, 0, 7); k.stroke(); k.restore(); k.save(); k.globalAlpha = a; k.fillStyle = c; for (const x of [x0, x1]) for (const y of [y0, y1]) k.fillRect((x - t / 2) * S, (y - t / 2) * S, t * S, t * S); k.restore(); };
  const poseC = t => { const v = t - T.caja, e = Math.pow(1 - pinza(v / 8), 2.6); return { x: 366 + 400 * e, y: 592 - 60 * e, k: 70, giro: -.92 + .7 * e + .0022 * v, ix: -.52 + .0012 * v, iy: .16 - .002 * v, brillo: 1.05 + .010 * v }; };
  const imC = (n, solo = false) => foto(`C${n}${solo}`, () => fotoCaja(O, poseC, n, solo ? { solo, sombra: .26, N: 24 } : { N: 56 }));
  function sCaja(k, t, n, sinTexto = false) {
    const v = t - T.caja, im = imC(n), [hx, hy] = im.punta, s = 3 + v / 30; plano(k, col.papel); reticula(k, RC.x - RC.l, RC.y - RC.l, RC.x + RC.l, RC.y + RC.l, col.caja); k.save(); k.globalAlpha = pinza(v / 6); k.filter = 'blur(20px)'; k.drawImage(imC(n, true), -26, 22); k.restore();
    k.save(); k.globalCompositeOperation = 'multiply'; const g = k.createRadialGradient(hx, hy - 60, 15, hx, hy - 60, mezcla(1950, 1650, paso(v, 8, 40))); g.addColorStop(0, '#FFF3DC'); g.addColorStop(.28, '#FFE7C2'); g.addColorStop(1, '#8E96A8'); k.fillStyle = g; k.fillRect(0, 0, W, H); k.restore();
    if (!sinTexto) { letrero(k, D.espera.palabra, 944, 150, col.tinta, { id: 'espera', escena: '02', rol: 'titular' }); let q = 63; D.espera.ficha.forEach((l, i) => { q = Math.min(q, cabe(k, l, 63, LIBRE * S, { peso: 620 }, { id: 'ficha' + i, escena: '02', rol: 'apoyo' })); }); letra(k, q, { peso: 620 }); k.fillStyle = col.tinta; let m = Math.floor(paso(v, 4, 12) * D.espera.ficha.join('').length); D.espera.ficha.forEach((l, i) => { const s = l.slice(0, Math.max(0, m)); m -= l.length; k.fillText(s, MX * S, (222 + 58 * i) * S); }); }
    k.drawImage(im, 0, 0); prende(k, hx, hy + 12, mezcla(210, 156, paso(v, 6, 46)) * (1 + .05 * ruido(s * 4, 1, 1)), s);
  }
  // la cámara se mete en la llama de la caja y sale en la llama grande: es la misma
  function sCajaSale(k, t, n) { const im = capa('cs', z => sCaja(z, n, n)), [hx, hy] = imC(n).punta, u = Math.pow(paso(t, EN[0][0], T.sin), 2.4), z = 1 + 3.6 * u, X = mezcla(hx, PQ.x * S, u), Y = mezcla(hy - 60, (PQ.b - 200) * S, u); plano(k, '#1a0d05'); k.save(); k.translate(X - hx, Y - (hy - 60)); zum(k, im, hx, hy - 60, z); k.restore(); }

  // ================= se apaga =================
  const [px0, py0] = enPantalla(PQ, 1006, 474), [bx, by] = enPantalla(PQ, 1014, 494), APAGA = 21;
  /** Tiempo propio de la escena: se detiene mientras se lee cada texto, si hay que alargarla. */
  const quieto = v => { if (v > 20) v = Math.max(20, v - T.pausa1); if (v > 50) v = Math.max(50, v - T.pausa2); return v; };
  const fuerza = v => v >= 37 ? 0 : v < 24 ? mezcla(.98, .50, suave(paso(v, 0, 17))) : Math.max(0, .50 * (1 - Math.pow(paso(v, 24, 37), 1.5)) + .05 * ruido(v * .7, 1, 2) * paso(v, 24, 27) * (1 - paso(v, 33, 37)));
  const oroSin = () => oro('sin', D.silencio.frase, MX, 320, AT, { nota: { id: 'sin', escena: '03', rol: 'frase' } }), letrasFin = k => { const g = k.createLinearGradient(MX * S, 0, 640 * S, 0); g.addColorStop(0, '#A9B4C6'); g.addColorStop(1, '#E6ECF5'); letrero(k, D.silencio.final, 372, 132, g, { id: 'final', escena: '03', rol: 'frase' }); };
  const restos = (k, t, a) => { humo(k, px0, py0, 600 * PQ.e, t / 30, { a: 1.5 * a, e: PQ.e }); const v = quieto(t - T.sin) - APAGA; if (v > 13) brasa(k, bx, by, 90 * PQ.e, Math.exp(-(v - 13) / 14) * (a < 1 ? a : 1)); };
  function sSin(k, t, n, sinTexto = false) {
    const v = quieto(t - T.sin), w = v - APAGA; if (v < 7) { const im = capa('sn', z => noche(z, 17.5 + n / 30, fuerza(n - T.sin), PQ)); plano(k, '#0a0502'); zum(k, im, PQ.x * S, (PQ.b - 200) * S, Math.max(1, 1.5 - .5 * sale(paso(v, -1, 7)))); } else noche(k, 17.5 + t / 30, fuerza(v), PQ);
    if (w > 9) restos(k, t, paso(w, 9, 19)); if (sinTexto) return; const a = sale(paso(v, 4, 10)) * (1 - suave(paso(v, 33, 38))), b = sale(paso(v, 38, 43));
    if (a > 0) { k.save(); k.globalAlpha = a; k.drawImage(oroSin(), 0, (20 * (1 - sale(paso(v, 4, 10))) - 14 * paso(v, 33, 38)) * S); k.restore(); } if (b > 0) { k.save(); k.globalAlpha = b; letrasFin(k); k.restore(); } grano(k, .05);
  }

  // ================= las paradas =================
  const PASO = k => T[k], finDe = i => i < 7 ? T[PAR[i + 1]] : T.cta, OPS = Object.fromEntries(PAR.map(k => [k, VISTA[k].op])), poseP = (k, u) => { const { o, d } = VISTA[k], q = Math.pow(1 - pinza(u), 2), r = { ...o }; for (const j in d) r[j] = (r[j] || 0) + d[j] * q; return M.pose(PD[k].g, r); };
  const n1 = c => rgb(c).map(v => v / 255), media = c => { const a = n1(c[0]), b = n1(c[1]); return a.map((v, i) => (v + b[i]) / 2); }, tine = (c, k, b) => { const a = n1(c), m = Math.max(...a, .01); return a.map(v => k * v / m + b); }; // luz de alrededor del color del cielo
  const NOCHE = { amb: tine(D.estilos.B.cielo[0], .272, .088), cielo: D.estilos.B.cielo }, NORMAL = { amb: estilo === 'B' ? NOCHE.amb : pag ? E0.amb : tine(CE.cielo[1], .985, 0), cielo: CE.cielo }, OSCURO = CE.cielo_oscuro && { amb: tine(CE.cielo_oscuro[0], .45, .17), cielo: CE.cielo_oscuro }, TARDE = CE.cielo_tarde && { amb: tine(CE.cielo_tarde[0], .86, 0), cielo: CE.cielo_tarde };
  const entreLuz = (a, b, q) => ({ amb: a.amb.map((v, i) => mezcla(v, b.amb[i], q)), cielo: a.cielo.map((c, i) => mez(c, b.cielo[i], q)) }), luzDe = (k, v) => k === 'E' && CE.cielo_oscuro ? OSCURO : k === 'F' && CE.cielo_tarde ? entreLuz(TARDE, NORMAL, suave(paso(v, PD.F.t0, PD.F.t0 + 9))) : NORMAL;
  // la última vista: dentro de una llama del tablero, justo donde arde la del cierre
  const dentro = () => una('dentro', () => { const L = PD.H.L[1]; return M.ante(PD.H.g, L.x - 232, L.y + 66, 64, .275, 86, 20, 90, 921); });
  function vuela(t) {
    let i = PAR.length - 1; while (i > 0 && t < T[PAR[i]]) i--; const k = PAR[i], f = finDe(i), u = (t - T[k]) / (f - T[k]), sig = PAR[i + 1], v = t - T[k], r = { ojo: poseP(k, u), cal: VISTA[k].c, luz: luzDe(k, v), vis: { [k]: v } }; if (pag) return r;
    const cruza = (a, b, q) => { const z = M.vuelo(q); r.ojo = M.entre(poseP(a, 1), poseP(b, 0), z, 500); r.cal = mezcla(VISTA[a].c, VISTA[b].c, z); r.luz = entreLuz(luzDe(a, t - T[a]), luzDe(b, t - T[b]), z); };
    if (sig && t > f - IDA) { cruza(k, sig, (t - f + IDA) / (2 * IDA)); r.vis[sig] = t - f; } else if (i && t < T[k] + IDA) { cruza(PAR[i - 1], k, (v + IDA) / (2 * IDA)); r.vis[PAR[i - 1]] = t - T[PAR[i - 1]]; }
    else if (!sig && t > f - 15) { const q = pinza((t - f + 15) / 15), z = q * q * q * (q * (6 * q - 15) + 10); r.ojo = M.entre(poseP(k, 1), dentro(), z, 0); r.luz = entreLuz(r.luz, NOCHE, z); } return r;
  }
  // los títulos entran cuando la cámara frena y salen cuando arranca; mientras se leen están quietos
  // en la agenda de noche la llama sube por la derecha: su título usa menos ancho
  const tamTitulo = (k, c) => { let px = 94; Q[CLAVE[k]].titulo.forEach((l, j) => { px = Math.min(px, cabe(c, l, 94, k === 'C' && estilo === 'B' ? 590 : 952, { peso: 640, aire: .06 }, { id: `tit${k}${j}`, escena: k, rol: 'frase' })); }); return px; };
  function titulos(c, t) {
    const v0 = pag ? PAR.filter((k, i) => t < finDe(i)).slice(0, 1) : PAR; for (const k of v0) {
      const i = PAR.indexOf(k), a = T[k], b = finDe(i) - (i < 7 ? 6 : 15), fijo = !i || pag, sa = pag ? 0 : Math.pow(paso(t, b, b + 6), 2); if (!pag && (i && t < a + 1 || t >= b + 6)) continue; const px = tamTitulo(k, c), osc = k === 'E' && CE.cielo_oscuro, claro = osc ? '#F3F6FC' : CE.titulo, L = Q[CLAVE[k]].titulo;
      L.forEach((l, j) => { const e = fijo ? 1 : sale(paso(t, a + 1 + j * 2, a + 8 + j * 2)); c.save(); c.globalAlpha = e * (1 - sa); renglon(c, l, 64, 346 + 98 * j + 90 * (1 - e) - 130 * sa, px, j && k !== 'E' ? CE.titulo_fuerte : claro); c.restore(); });
      if (k !== 'E') continue; const v = t - a, q = Q.espera_larga, d = finDe(4) - a, en = sale(paso(v, 3, 10)), sb = pag ? 0 : Math.pow(paso(v, d - 6, d), 2), g = suave(paso(v, 27, 32)); if (v <= 2) continue; // los días pasan como un contador
      const p1 = Math.min(...q.cuenta.map((s, j) => cabe(c, s, 128, 952, { peso: 640, aire: .06 }, { id: 'cuenta' + j, escena: 'E', rol: 'frase' }))), p2 = cabe(c, q.apoyo, 66, 952, { peso: 640, aire: .06 }, { id: 'cuentaA', escena: 'E', rol: 'apoyo' }), tono = pag ? '#FFFFFF' : '#F3F6FC';
      c.save(); c.globalAlpha = en * (1 - sb); c.beginPath(); c.rect(0, 1222, W, 142); c.clip(); renglon(c, q.cuenta[0], 64, 1340 - 150 * g, p1, tono); renglon(c, q.cuenta[1], 64, 1340 + 150 * (1 - g), p1, tono); c.restore(); c.save(); c.globalAlpha = en * (1 - sb); renglon(c, q.apoyo, 66, 1422, p2, pag ? '#FFFFFF' : '#D3DEF4'); c.restore();
    }
  }
  function producto(c, t, n, sinTitulos = false) { const { ojo, cal, vis, luz } = vuela(t), g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, luz.cielo[0]); g.addColorStop(1, luz.cielo[1]); c.fillStyle = g; c.fillRect(0, 0, W, H); c.drawImage(M.mundo({ paradas: PD, vis, ops: OPS, ojo, amb: luz.amb, lejos: media(luz.cielo), calor: cal, ...(E0.amb ? { tinte: [.62, .36, .10], piso: [.2, .2, .2], techo: [1.5, 1.4, 1.25] } : {}), t: 50 + (n - T.cta) / 30 }), 0, 0); if (!sinTitulos) titulos(c, t); }
  // cuántos instantes pide cada momento: muchos en los vuelos, algunos cuando algo cae o se toca
  const cerca = (n, a, b) => n >= a && n < b, MOV = [['A', -12, 3], ['B', 7, 34], ['B', 40, 47], ['C', 7, 20], ['D', 7, 18], ['D', 22, 40], ['E', 26, 33], ['F', 10, 28], ['G', 7, 24], ['G', 28, 36]];
  const subs = n => { if (!pag && (PAR.some((k, i) => i && cerca(n, T[k] - IDA, T[k] + IDA)) || cerca(n, T.cta - 15, T.cta))) return 16; return MOV.some(([k, a, b]) => cerca(n, T[k] + a, T[k] + b)) || (pag && PAR.some(k => cerca(n, T[k] - 6, T[k] + 14))) ? 8 : 1; };
  const productoEn = n => { const K = subs(n); return K > 1 ? promedio((j, k) => producto(k, n + .5 * j / K, n), K) : capa('prod', k => producto(k, n, n)); };

  // ================= cierre =================
  const cta = () => una('cta', () => { const k = lienzo(8, 8).getContext('2d'), z = D.cierre, o = { peso: 560 }; return { despues: parrafo(k, z.despues, 69, LIBRE * S, 172, o, { id: 'ctaD', escena: '13', rol: 'apoyo' }, 1.217) }; });
  function logoEn(k, x, y, w, h) { const L = D.img.logo; if (!L) { cabe(k, D.negocio.nombre, 66, w, { peso: 640 }, { id: 'marca', escena: '13', rol: 'apoyo' }); k.fillStyle = '#FBE7C2'; k.fillText(D.negocio.nombre, x, y + h * .8); return; } const im = una('logoC', () => { const q = lienzo(L.img.width || 640, L.img.height || 640), z = q.getContext('2d'); z.drawImage(L.img, 0, 0, q.width, q.height); if (D.negocio.logo_en_claro) { z.globalCompositeOperation = 'source-in'; z.fillStyle = '#FBE7C2'; z.fillRect(0, 0, q.width, q.height); } return q; }), [a, b, c, d] = L.rec, e = Math.min(w / c, h / d); k.drawImage(im, a, b, c, d, x, y + h - d * e, c * e, d * e); }
  function sCierre(k, t, sinTexto = false) {
    const v = t - T.cta, z = D.cierre, a = q => paso(v, q, q + 6), lin = (s, y, px, c, q, nota) => { if (q <= 0) return; cabe(k, s, px, LIBRE * S, { peso: 560 }, nota); k.save(); k.globalAlpha = pinza(q); k.fillStyle = c; k.fillText(s, MX * S, y + 15 * (1 - sale(pinza(q)))); k.restore(); }; noche(k, 50 + v / 30, 1 + .13 * Math.exp(-Math.pow((v - 3) / 3.2, 2)), PC); if (sinTexto) return;
    k.save(); k.globalAlpha = a(4); k.drawImage(oro('cta', [z.palabra], MX, 512, AT, { px: 178, nota: { id: 'cta', escena: '13', rol: 'cta' } }), 0, 0); k.restore(); k.save(); k.globalAlpha = a(6); logoEn(k, MX * S, 270, 480, 108); k.restore();
    lin(z.antes, 552, 99, '#FBE7C2', a(6), { id: 'ctaA', escena: '13', rol: 'cta' }); const q = cta().despues; q.ls.forEach((l, i) => lin(l, 867 + i * q.salto, q.px, '#FFF0D2', a(8))); lin(D.negocio.cuenta, 1068, 69, '#FFF5E2', a(8), { id: 'cuenta', escena: '13', rol: 'apoyo' }); grano(k, .05);
  }

  // ================= las quemas =================
  // el fósforo recorre el papel crema hasta su sitio y ahí prende
  const F1 = [PQ.x + 1.3, PQ.b - 62 * PQ.e], GI = 1.0, ES = .8, YR = 479, gira = ([x, y]) => { const a = (x - PUNTA[0]) * ES, b = (y - PUNTA[1]) * ES; return [F1[0] + a * Math.cos(GI) - b * Math.sin(GI), F1[1] + a * Math.sin(GI) + b * Math.cos(GI)]; };
  const cabQ = t => { if (t >= 5) { const k = suave(paso(t, 5, 9)); return [mezcla(1000, PUNTA[0], k), mezcla(480, PUNTA[1], k)]; } const k = pinza((t + 1.4) / 6.4), q = k * k * (3 - 2 * k) * .5 + k * .5; return [mezcla(60, 1000, q), 480 + 6 * Math.sin(k * 3)]; }, cabV = t => gira(cabQ(t));
  const ponCab = (k, im, n) => { const K = n < 5 ? 16 : 1; for (let j = 0; j < K; j++) { const [x, y] = cabV(n + .5 * j / K); k.globalAlpha = 1 / K; k.drawImage(im, (x - CABEZA[0]) * S, (y - CABEZA[1]) * S); } k.globalAlpha = 1; };
  const etiquetaHora = k => { const o = { peso: 640 }; cabe(k, D.apertura.hora, 58.5, 560, o, { id: 'hora', escena: '01', rol: 'apoyo' }); const w = ancho(k, D.apertura.hora) + 51; k.fillStyle = '#FFB23E'; k.fillRect(MX * S, 285, w, 90); k.fillStyle = '#1C0C03'; k.fillText(D.apertura.hora, MX * S + 25.5, 351); };
  const detrasA = () => una('dA', () => { const q = lienzo(), k = q.getContext('2d'); paredClara(k, PQ); k.drawImage(oro('gancho', D.apertura.frase, MX, 342, AT, { nota: { id: 'gancho', escena: '01', rol: 'frase' } }), 0, 0); etiquetaHora(k); return q; });
  const PRENDE = { punta: [544, 1364], base: [PQ.x * S, PQ.b * S], alto: 769 };
  const QA = { sem: 3, dur: 2.15, papel: 9, focos: [[552, 1318, 0], [520, 1240, .01], [250, 660, .55], [320, 610, .57], [860, 480, 1.0], [890, 420, 1.05], [110, 1560, 1.15], [930, 1790, 1.4], [120, 120, 1.75]], fosforo: { ...PRENDE, prende: T.estalla, sem: 1 },
    luz: n => { const v = n - T.estalla; return { amb: mezcla(1, .52, suave(paso(v, 1, 40))), kA: mezcla(.5, .85, paso(v, 4, 30)), kB: .10, negro: 0 }; },
    capas: n => { const v = n - T.estalla, f = fosforoNuevo(PQ.e), [hx] = cabQ(n), [vx, vy] = cabV(n), cam = suave(paso(v, 1, 9)); return { B: detrasA(),
      A: capa('qA', k => { plano(k, col.papel); const r = 1 - paso(n, 5, 10); if (r > 0) reticula(k, vx - 78, vy - 80, vx + 78, vy + 76, '#DC1A28', { a: .8 * r }); k.save(); k.translate(F1[0] * S, F1[1] * S); k.rotate(GI); k.scale(ES, 1.25); k.translate(-PUNTA[0] * S, -PUNTA[1] * S); raspon(k, 56, Math.max(60, Math.min(hx - 10, 990)), YR); k.restore(); k.filter = 'blur(5px)'; ponCab(k, f.sombra, n); }),
      M: capa('qM', k => { if (n < 5) k.globalCompositeOperation = 'lighter'; ponCab(k, f.luz, n); if (n < 5) return; const [x, y] = cabV(n); if (cam > 0) { k.globalAlpha = cam; ponFosforo(k, { ...PQ, x: PQ.x + x - F1[0], b: PQ.b + y - F1[1] }, false); k.globalAlpha = 1; } desde(k, PQ, () => tuesta(k, cam)); }) }; } };
  // el mismo fósforo quema el negro y se retira cuando ya se ve lo de atrás
  const retira = z => { const k = Math.pow(paso(z, 15, 36), 2.2); return [560 * k, 1500 * k]; };
  const QB = { sem: 11, negro: 1, dur: 1.55, papel: 13, focos: [[552, 1318, 0], [560, 1230, .01], [700, 560, .62], [640, 500, .64], [150, 1250, 1.0], [190, 1300, 1.05], [250, 210, 1.3], [900, 1800, 1.4], [90, 1800, 1.9]], fosforo: { ...PRENDE, prende: 9, sem: 2, mueve: retira },
    luz: n => ({ amb: mezcla(1, .9, paso(n, 0, 12)), kA: 2.6, kB: .10, negro: suave(paso(n, 0, 12)) }),
    capas: n => { const v = n - 9, [dx, dy] = retira(v); return { A: una('papN', () => { const q = lienzo(), k = q.getContext('2d'); plano(k, '#050506'); letrasFin(k); return q; }), B: productoEn(T.quema + n), M: capa('qM', k => { if (dy > 1300) return; k.translate(dx, dy); k.filter = `brightness(${mezcla(.074, 1, suave(paso(v, 0, 7)))})`; ponFosforo(k, PQ); }) }; } };
  // estilo C: cada pantalla es una hoja que se quema desde el centro y descubre la siguiente
  const vacio = lienzo(), pagina = i => ({ sem: 5 + i * 3, dur: 1.25, papel: 1, focos: [[540, 960, 0], [300, 640, .02], [760, 620, .04], [320, 1260, .05], [760, 1280, .03], [330, 400, .10], [700, 380, .14], [540, 1480, .2]].map(([x, y, t], j) => [x + 160 * (h2(i, j) - .5), y + 200 * (h2(i, j + 20) - .5), t]), luz: () => ({ amb: .9, kA: .6, kB: .06, negro: 0 }),
    capas: n => { const f = finDe(i); return { A: foto('hoja' + i, () => copia(productoEn(f - ABRE))), B: i < 7 ? productoEn(f - ABRE + n) : capa('qC', k => sCierre(k, f - ABRE + n)), M: vacio }; } });
  const PAGS = PAR.map((_, i) => pagina(i));

  // ================= montaje =================
  const pone = (k, q) => { limpia(k); k.drawImage(q, 0, 0); };
  function cuadro(k, t, n) {
    if (n < T.caja) return pone(k, incendio('a', n, QA)); if (n < EN[0][0]) return sCaja(k, t, n); if (n < T.sin) return sCajaSale(k, t, n); if (n < T.quema) return sSin(k, t, n);
    if (n < T.B - (pag ? ABRE : IDA)) { const m = n - T.quema; pone(k, incendio('b', m, QB)); if (m < 11) restos(k, n, 1 - paso(m, 4, 11)); return; }
    if (pag) { const i = PAR.findIndex((_, j) => n >= finDe(j) - ABRE && n < finDe(j) + 34); if (i >= 0) return pone(k, incendio('p' + i, n - finDe(i) + ABRE, PAGS[i])); return n < T.cta ? pone(k, productoEn(n)) : sCierre(k, t); }
    if (n < T.cta) return pone(k, productoEn(n)); sCierre(k, t); const a = 1 - suave(paso(t, T.cta - 1, T.cta + 7)); if (a > 0) { const q = foto('ult', () => copia(capa('pu', z => producto(z, T.cta - .01, n)))); k.globalAlpha = a; k.drawImage(q, 0, 0); k.globalAlpha = 1; }
  }
  function dibuja(k, n) { n = pinza(Math.round(n), 0, T.fin - 1); const r = EN.find(q => n >= q[0] && n < q[1]); limpia(k); if (r) pone(k, promedio((j, z) => cuadro(z, n + .5 * j / r[2], n), r[2])); else cuadro(k, n, n); limpia(k); }
  // ================= lo que ve quien revisa =================
  const NOTAS = { A: 'El mensaje cae en la bandeja', B: 'Contesta con foto y horarios', C: 'La cita cae en su hora', D: 'El cliente confirma', E: 'Otro cliente se queda callado', F: 'Un toque enciende el seguimiento', G: 'Sale el mensaje y la llama vuelve', H: 'Todos encendidos' };
  const escenas = [['01', T.abre, T.caja, 'Se raspa el fósforo y el papel se quema', [D.apertura.hora, ...D.apertura.frase]], ['02', T.caja, T.sin, 'La caja espera', [...D.espera.ficha, D.espera.palabra]], ['03', T.sin, T.quema, 'La llama se encoge y se apaga', [...D.silencio.frase, D.silencio.final]], ['04', T.quema, T.A, 'El fuego quema el negro y deja ver lo que sigue', Q.bandeja.titulo], ...PAR.map((k, i) => [String(5 + i).padStart(2, '0'), T[k], finDe(i), NOTAS[k], k === 'E' ? [...Q.espera_larga.titulo, ...Q.espera_larga.cuenta, Q.espera_larga.apoyo] : Q[CLAVE[k]].titulo]), ['13', T.cta, T.fin, 'Cierre', [D.cierre.antes, D.cierre.palabra, D.cierre.despues, D.negocio.cuenta]]].map(([id, a, b, nota, textos]) => ({ id, a: a / 30, b: b / 30, nota, textos }));
  return { T, dibuja, escenas, VISTA, finDe, mide: { detrasA, paredClara: k => paredClara(k, PQ), sCaja, sSin, producto, sCierre, tamTitulo } };
}
