// De pieza.json salen aquí TODOS los tiempos, los textos y los sucesos. Lo usan la página, Blender y el sonido: así nunca se desajustan.
// Sin dibujo ni navegador: también corre en Node (cine.mjs).
import { simular, colocar, pose, salida } from './fisica.js';
export const FPS = 30, QUIETA = 11 / 30;                       // lo que la cámara se queda en cada objeto; su palabra dura exactamente eso
const c30 = x => Math.round(x * 30) / 30, ult = a => a[a.length - 1];
export const palabras = ls => (ls || []).join(' ').split(/\s+/).filter(Boolean).length;
export const leer = ls => .9 + palabras(ls) * .28;             // segundos para leer un texto corto sin prisa
const linea = x => x == null ? [] : Array.isArray(x) ? x : [x];

// ---------- formato «caidas»: varios problemas, una solución ----------
// Dos filas: al parar en un objeto, por debajo solo hay mesa y nunca otro objeto cortado.   x, z, giro, semilla de la caída
export const SITIO = [[-1.0, 2.45, .13], [1.0, 2.10, -.11], [-1.0, -1.75, .09], [1.0, -2.10, -.12]];
const SEMILLA = [842, 34879, 13510, 15709], FUERZA = [.8, .8, .85, 1.25];
export const SOLA = { x: .05, z: .75, giro: .10, semilla: 34879, k: 1, fuerza: 1.5 };   // el bloque del final, si no hay maqueta
export const DELANTE = { ...SOLA, x: -1.12, z: 2.95, giro: .20 };            // con maqueta: cae delante y le deja el sitio
export const MAQUETA = { x: .10, z: -.55, ancho: 3.5, fondo: 2.7, alto: 1.75 };  // dónde se levanta el resultado y cuánto puede medir
export const FICHA = { w: 2.0, h: 2.0 * 16 / 9, z: -9.2 };      // la pantalla que se enciende sobre la mesa

function caidas(c) {
  const n = c.objetos.length, aj = c.tiempos || {}, ini = linea(c.textos.inicio);
  const golpes = Array.from({ length: n }, (_, i) => .27 + i * .335), baja = c30(Math.max(ult(golpes) + 1.0, .5 + leer(ini) * .72, aj.inicio || 0));
  const paso = c30(aj.por_objeto || .6), paradas = golpes.map((_, i) => c30(baja + .28 + i * paso)), SAL = paradas.map((t, i) => i < n - 1 ? t + QUIETA : t + .52);
  const lampara = ult(SAL), K = { golpes, baja, paradas, salidas: SAL, lampara, apaga: golpes.map((_, i) => lampara - .02 + i * .04), linea: lampara + .08 };
  K.enciende = c30(lampara + .95); K.dentro = K.enciende + .55;
  let t = K.enciende; const tomas = (c.tomas || []).map((m, i) => { const l = linea(m.texto), dura = c30(Math.max(m.dura || 0, leer(l) + (i ? .5 : .95), 2.2)); const r = { ...m, i, a: t, b: t + dura, texto: l }; t += dura; return r; });
  K.fuera = c30(t); K.vuelve = K.fuera + .40; K.unico = c30(K.fuera + 1.0); K.cierre = K.unico + .26; K.cta = c30(K.unico + .95); K.fin = c30(K.cta + Math.max(2.7, leer(linea(c.textos.accion)) + .9));
  if (c.maqueta) { K.sube = K.unico + .43; K.luces = K.unico + 1.06; K.cierre = c30(K.unico + 1.36); K.cta = c30(K.unico + 1.85); K.fin = c30(K.cta + Math.max(2.9, leer(linea(c.textos.accion)) + 1.1)); }
  const textos = [{ a: -.6, b: baja + .04, l: ini, est: 'pregunta', sitio: 'arriba' }];
  c.objetos.forEach((o, i) => textos.push({ a: paradas[i], b: i < n - 1 ? paradas[i] + QUIETA : lampara, l: linea(o.palabra), est: 'golpe', sitio: 'abajo' }));
  tomas.forEach((m, i) => m.texto.length && textos.push({ a: m.a + (i ? .16 : .45), b: m.b - .06, l: m.texto, est: 'frase', sitio: m.sitio || 'abajo' }));
  return { K, tomas, textos, dur: K.fin };
}
/** Simulación de cada bloque, ya colocada en la mesa, y todos sus contactos. La usan el dibujo y el sonido. */
export function bloques(c, K) {
  const n = c.objetos.length, b = SITIO.slice(0, n).map(([x, z, g], k) => ({ t0: K.golpes[k], fuerza: k === n - 1 ? FUERZA[3] : FUERZA[k], sim: colocar(simular(SEMILLA[k], 1.9, salida(k, SEMILLA[k])), x, z, g) }));
  const F = c.maqueta ? DELANTE : SOLA; b.push({ t0: K.unico, fuerza: F.fuerza, solo: true, sim: colocar(simular(F.semilla, 1.9, salida(F.k, F.semilla)), F.x, F.z, F.giro) });
  const golpes = b.flatMap((o, k) => o.sim.golpes.filter(g => g[1] > 1.4).map(g => { const p = pose(o.sim, g[0]).p, pri = Math.abs(g[0] - o.sim.toque) < .01; return { t: o.t0 + g[0] - o.sim.toque, x: p[0], z: p[2], f: o.fuerza * Math.max(.06, Math.min(1, g[1] / 22)), k, pri, solo: !!o.solo }; })).sort((a, b) => a.t - b.t);
  return { b, golpes };
}
// Sonido: UNO por acción que el ojo está mirando. Lo que rebota, tiembla o pasa al fondo no suena; las palabras y la cámara tampoco.
function sucesosCaidas(c, g) {
  const { K, tomas } = g, S = [], pon = (t, que, o = {}) => S.push({ t: +t.toFixed(4), que, ...o }), mat = k => (k < c.objetos.length ? c.objetos[k].material : c.marca.material) || 'vidrio';
  for (const p of bloques(c, K).golpes) if (p.pri) pon(p.t, p.solo ? 'golpe_final' : 'golpe', { material: mat(p.k), x: Math.max(-.7, Math.min(.7, p.x * .42)), f: p.f, nota: p.solo ? c.marca.nombre : c.objetos[p.k].palabra });
  K.salidas.slice(0, -1).forEach((t, k) => pon(t, 'papel', { x: k % 2 ? .3 : -.3 }));        // la hoja corre de un objeto al siguiente
  pon(K.lampara, 'interruptor', { x: -.2 }); pon(K.enciende, 'enciende');
  tomas.forEach((m, i) => { const q = m.lista ? llega(m.lista) : -1; if (i) pon(m.a + .06, 'desliza'); else if (m.lista) pon(filaEntra(m, i, q ? 0 : 1) + .12, 'fila'); if (q >= 0) pon(filaEntra(m, i, q) + .12, 'llega'); (m.sonidos || []).forEach(s => pon(m.a + s.t, 'suelto', s)); });
  pon(K.vuelve, 'interruptor', { x: -.2 }); if (c.maqueta) { pon(K.sube + .50, 'levanta'); pon(K.luces, 'luces'); }
  return S;
}
/** Las filas entran seguidas, menos una que llega a mitad de la toma y se ilumina: así la pantalla no se queda quieta y se ve pasar lo que dice el texto. */
export const llega = l => l.filas.length < 3 ? -1 : (l.llega ?? l.filas.length) - 1;
export const filaEntra = (m, i, j) => { const q = llega(m.lista); return j === q ? m.a + (m.b - m.a) * .46 : m.a + (i ? .22 : .50) + (q >= 0 && j > q ? j - 1 : j) * .17; };

// ---------- formato «etapas»: se construye solo ----------
// Cuánto rebota y cuánto se aplasta cada material al caer. blando = se queda donde cae.
export const FISICO = { pan: [.05, .10], blando: [0, .16], carne: [.02, .08], madera: [.10, 0], metal: [.12, 0], vidrio: [.08, 0], plastico: [.16, .02], piedra: [.03, 0], ceramica: [.06, 0], carton: [.05, .04], tela: [0, .12], liquido: [0, 0] };
function etapas(c) {
  const ini = linea(c.textos.inicio); let t = 0; const piezas = [], E = c.etapas.map((e, i) => {
    const l = linea(e.texto), n = e.piezas.length, sep = e.cada ?? Math.min(.22, 1.1 / Math.max(1, n)), a = t, retraso = i ? .30 : .42; let fin = a;
    e.piezas.forEach((p, j) => {
      const m = p.material || 'plastico', [reb, blando] = FISICO[p.fisico || c.materiales?.[m]?.fisico || m] || FISICO.plastico, entra = p.entra || 'cae', veces = p.repite?.n || 1, lapso = p.repite?.lapso ?? 0;
      const alto = p.alto_caida ?? 3.2, cae = entra === 'cae' ? .20 + .075 * Math.sqrt(alto * 2) : p.tarda || .55, t1 = c30(a + (p.t ?? retraso + j * sep) + (entra === 'cae' ? 0 : cae)), hb = entra === 'cae' ? alto * reb : 0, db = hb ? 2 * cae * Math.sqrt(hb / alto) : 0;
      const q = { ...p, i, j, entra, material: m, sonido: p.sonido || p.fisico || c.materiales?.[m]?.fisico || m, caida_de: alto, cae, t1, hb, db, blando, peso: p.peso ?? .6, veces, lapso }; piezas.push(q); fin = Math.max(fin, t1 + db + lapso);
    });
    const dura = c30(Math.max(e.dura || 0, fin - a + .35, l.length ? leer(l) + .45 : 0, i ? 0 : ini.length ? leer(ini) + .3 : 0)); t = c30(a + dura); return { i, a, b: t, l, sitio: e.sitio };
  });
  // lo que se enciende ya estaba ahí, apagado: aparece al final de la etapa «aparece» (por defecto, justo antes de encenderse)
  for (const p of piezas) if (p.entra === 'enciende') p.aparece_t = p.aparece ? E[p.aparece - 1].b - .55 : p.t1 - .5;
  const K = { etapas: E, cierre: t, unico: t, cta: c30(t + .75) }; K.fin = c30(K.cta + Math.max(2.7, leer(linea(c.textos.accion)) + .9));
  const textos = []; if (ini.length) textos.push({ a: -.6, b: E[0].l.length ? E[0].a + leer(ini) : E[0].b - .06, l: ini, est: 'pregunta', sitio: 'arriba' });
  E.forEach((e, i) => e.l.length && (i || !ini.length) && textos.push({ a: Math.max(e.a + .06, Math.min(e.a + .6, ...piezas.filter(p => p.i === i).map(p => p.t1))), b: e.b - .06, l: e.l, est: 'frase', sitio: 'arriba' }));
  return { K, piezas, textos, tomas: [], dur: K.fin };
}
function sucesosEtapas(c, g) {      // cada pieza, una vez: cuando toca. Muchas piezas pequeñas juntas (granos, tejas) son un solo sonido
  return g.piezas.filter(p => p.sonido !== 'nada').map(p => ({ t: +p.t1.toFixed(4), que: p.entra === 'enciende' ? 'luces' : 'golpe', material: p.sonido, x: Math.max(-.6, Math.min(.6, (p.pos?.[0] || 0) * .15)), f: Math.min(1.4, .45 + p.peso * .7) * (p.veces > 1 || !['cae', 'enciende'].includes(p.entra) ? .6 : 1), nota: p.nombre || p.forma }));
}
/** Como mucho 3 sonidos en un segundo, separados al menos 0,1 s, y ninguno desde la llamada a la acción. Si no caben, se queda el que más importa. */
const IMPORTA = { suelto: 9, golpe_final: 8, golpe: 7, llega: 6, interruptor: 5, luces: 5, enciende: 4, levanta: 4, desliza: 3, fila: 2, papel: 1 };
function pocos(S, K) {
  const van = [], mudos = []; for (const e of [...S].sort((a, b) => IMPORTA[b.que] - IMPORTA[a.que] || (b.f || 1) - (a.f || 1) || a.t - b.t)) {
    const n = [...van.filter(v => Math.abs(v.t - e.t) < 1), e].map(v => v.t).sort((a, b) => a - b), junta = n.some((t, i) => n[i + 3] - t < 1), pega = van.some(v => Math.abs(v.t - e.t) < .1);
    (e.que === 'suelto' || (e.t < K.cta && !junta && !pega) ? van : mudos).push(e);
  }
  return [van.sort((a, b) => a.t - b.t), mudos.sort((a, b) => a.t - b.t)];
}

// ---------- común ----------
export function guion(c) {
  const g = c.formato === 'etapas' ? etapas(c) : caidas(c), K = g.K;
  g.cierre = { a: K.cierre, cta: K.cta, nombre: c.marca.nombre, lineas: linea(c.textos.cierre), accion: linea(c.textos.accion), aviso: c.aviso || '', alto: !!(c.maqueta && c.formato !== 'etapas') };
  [g.sucesos, g.mudos] = pocos((c.formato === 'etapas' ? sucesosEtapas : sucesosCaidas)(c, g), K); return g;
}
