// La página: lee pieza.json, arma cada escena cuando hace falta y cumple kit/estudio/CONTRATO.md.
import { normaliza } from './esquema.js';
import { tema, cargaLetras, conLetras, FUENTES } from './estilos.js';
import { FORMATOS } from './formato.js';
import { inicia, fotografia, lienzo, THREE, motor, compila } from './tres.js';
import { monta } from './compone.js';
import { Escenario, ayudas, limpio } from './escenario.js';
import { TIPOS } from './tipos/index.js';
import { cruza, FILTROS, PASOS_EFECTO } from './efectos/index.js';
import { limita } from './tiempo.js';
import { revisaPieza } from './revisa.js';
import { leePieza, letrasListas, LETRAS, carga, avisosIdioma } from './datos.js';
const q = new URLSearchParams(location.search), { P: crudo, original, ruta } = await leePieza(), escala = +q.get('escala') || 1, pedida = n => `Pedida ${n}`, lista = (q.get('estilos') || q.get('estilo') || '').split(',');
/** Una pieza en un estilo: datos completos y escenas que se arman la primera vez que se piden. */
function montaje(estilo) {
  const { pieza: D, errores } = normaliza(crudo, { estilo, formato: q.get('formato'), original: crudo === original ? undefined : original }); if (errores.length) throw new Error(errores.map(e => `${e.donde}: ${e.que}`).join(' · ')); const F = FORMATOS[D.formato], marca = { ...D.marca, logo: ruta(D.marca.logo) }, hechas = [];
  const rutas = o => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if ((k === 'imagen' || k === 'archivo') && typeof v === 'string') o[k] = ruta(v); else rutas(v); }; D.escenas.forEach(e => rutas(e.datos));
  const escena = i => hechas[i] ||= (async () => { const d = D.escenas[i], T = conLetras(tema(D.estilo, { tono: d.tono, marca: marca.colores }), LETRAS.roles, pedida), e = new Escenario(T, F, d, { marca, D }, i); e.a = d.a; e.antes = i && !['rafaga', 'propia'].includes(d.tipo) && d.transicion.dur ? +(d.transicion.dur / 2 + .14).toFixed(3) : 0; /* su reloj corre desde antes de que se vea: al cruzar ya trae algo a la vista */
    if (d.tipo === 'propia') { const m = await import(ruta(d.archivo)); if (typeof m.dibuja !== 'function' && typeof m.crea !== 'function') throw new Error(`Escena ${i + 1}: «${d.archivo}» tiene que exportar dibuja(ctx, t, ayudas) o crea(escenario, ayudas).`); if (m.crea) await m.crea(e, ayudas); else await e.fondo({}); if (m.dibuja) e.dibujos.push({ f: (x, t) => { x.save(); m.dibuja(x, t, { ...ayudas, e, T, F, W: F.W, H: F.H, dur: e.dur, datos: d.datos, textos: d.textos, luz: e.luz, zona: e.zona }); x.restore(); }, que: 'propia' }); }
    else await TIPOS[d.tipo].crea(e, d.composicion); if (d.filtro) e.filtro = FILTROS[d.filtro](e); e.momento = Math.min(e.momento ?? e.dur * .74, e.dur + e.antes - .05); return e; })();
  return { D, F, escena };
}
const M = lista.map(montaje), { D, F, escena } = M[0], par = v => Math.round(v * escala / 2) * 2, N = +q.get('pasadas') || undefined, OBT = .5 / D.fps;
const cv = inicia(F.W, F.H, par(F.W) / F.W); document.body.append(cv);
const capas = [0, 1].map(() => { const c = lienzo(cv.width, cv.height), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { c, x: c.getContext('2d'), t }; });
/** Capa de textos de una escena. */
function rotula(e, t, k, opts) { const { c, x, t: tx } = capas[k], fija = !opts && e.quieta(t); if (fija && capas[k].puesta === e.d.id + e.T.id + fija) return tx; capas[k].puesta = fija && e.d.id + e.T.id + fija; /* textos quietos: no se redibujan */ x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.scale(c.width / F.W, c.height / F.H); x.save(); e.capa(x, t, opts); x.restore(); tx.needsUpdate = true; return tx; }
function toma(e, t, k, n = N, obturador = OBT) { e.imprime(t); if (e.efecto || e.filtro) { const r = { imagen: e.efecto ? e.efecto(t, { n, obturador, destino: k }) : fotografia(e.p, t, { mueve: s => e.coloca(s), encuadre: s => e.encuadre(s), N: n, obturador, destino: k }), texto: rotula(e, t, k) }; return e.filtro ? e.filtro(r, t, k) : r; } return { imagen: fotografia(e.p, t, { mueve: s => e.coloca(s), encuadre: s => e.encuadre(s), N: n, obturador, destino: k }), texto: rotula(e, t, k) }; }
const cual = t => { let i = 0; while (i < D.escenas.length - 1 && t >= D.escenas[i].b) i++; return i; };
async function dibuja(t, o = {}) {
  t = limita(t, 0, D.dur - 1e-4); const i = cual(t), d = D.escenas[i], e = await escena(i), sig = D.escenas[i + 1], ant = D.escenas[i - 1]; let A, B, tr;
  if (!o.sola && sig && sig.transicion.tipo !== 'corte' && t > d.b - sig.transicion.dur / 2) tr = { i: i, j: i + 1, d: sig }; else if (!o.sola && ant && d.transicion.tipo !== 'corte' && t < d.a + d.transicion.dur / 2) tr = { i: i - 1, j: i, d };
  if (!tr) { A = toma(e, t - d.a + e.antes, 0, o.pasadas); monta(A, null, null, o); return; }
  const p = await escena(tr.i), s = await escena(tr.j), w = tr.d.transicion.dur, k = (t - tr.d.a + w / 2) / w, ta = t - D.escenas[tr.i].a + p.antes, tb = t - tr.d.a + s.antes; if (PASOS_EFECTO[tr.d.transicion.tipo]) return cruza(tr.d.transicion, { A: () => toma(p, ta, 0, o.pasadas), B: () => toma(s, tb, 1, o.pasadas), s: k * w, w, t, fps: D.fps, id: tr.j }, o.destino); const usaA = !(tr.d.transicion.tipo === 'zoom' && k > .55), usaB = !(tr.d.transicion.tipo === 'zoom' && k < .45); A = usaA ? toma(p, ta, 0, o.pasadas) : null; B = usaB ? toma(s, tb, 1, o.pasadas) : null; A ||= B; B ||= A;
  monta(A, B, { tipo: tr.d.transicion.tipo, k, dk: OBT / w, T: s.T.id === 'x' ? p.T : p.T, foco: tr.d.transicion.tipo === 'zoom' ? p.foco : p.luz[0] > 0 && p.luz[0] < F.W && p.luz[1] > 0 ? p.luz : p.foco, sentido: tr.j % 2 ? 1 : -1 });
}
// Fotos para la hoja: dibuja(-k) es la foto k de la lista `hoja` ({ i: escena, j: estilo } o { t }), quieta y sin transición; dibuja(-1000) arma la hoja con ellas.
let lista_ = false; const T = { carga: performance.now(), arma: 0, compila: 0, dibuja: 0 };
const pedido = q.has('hoja') ? JSON.parse(q.get('hoja')) : null, fotos = [];
/** Una ráfaga en la hoja: todas sus palabras en el mismo cuadro, en franjas o en cuartos. */
function golpes(e) {
  const { t, franja, y } = e.golpesHoja, n = t.length, W = cv.width, H = cv.height, g = Math.round(W * .012), fil = franja ? n : Math.ceil(n / 2), h = (H - g * (fil - 1)) / fil;
  return lienzo(W, H, x => { x.fillStyle = '#ecebf0'; x.fillRect(0, 0, W, H); t.forEach((s, i) => { monta(toma(e, s, 0, 8, 0)); if (franja) { const o = Math.max(0, Math.min(H - h, y / F.H * H - h / 2)); x.drawImage(cv, 0, o, W, h, 0, i * (h + g), W, h); return; } const sola = i === n - 1 && n % 2, w = sola ? W : (W - g) / 2, a = i % 2 && !sola ? w + g : 0, b = Math.floor(i / 2) * (h + g), k = Math.min(w / W, h / H); x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); x.drawImage(cv, 0, 0, 2, H, a, b, w, h); x.drawImage(cv, a + (w - W * k) / 2, b + (h - H * k) / 2, W * k, H * k); x.restore(); }); });
}
async function foto(k) {
  if (!lista_) { const m = pedido.fotos.filter(p => p.t == null); let a = performance.now(); const es = []; for (const p of m) es.push(await M[p.j || 0].escena(p.i)); T.arma = performance.now() - a; a = performance.now(); es.forEach(e => { e.imprime(e.momento); e.coloca(e.momento); }); await compila(es.map(e => e.p)); T.compila = performance.now() - a; lista_ = true; } const a = performance.now();
  if (k >= 1000) { const { armaHoja } = await import('./hoja.js'); window.pieza.lienzo = armaHoja(pedido, fotos, M.map(m => m.D)); return; }
  const p = pedido.fotos[k - 1], m = M[p.j || 0]; window.pieza.lienzo = cv; if (p.t != null) await dibuja(p.t); else { const e = await m.escena(p.i); if (e.golpesHoja) { fotos[k - 1] = golpes(e); window.pieza.lienzo = fotos[k - 1]; T.dibuja += performance.now() - a; return; } monta(toma(e, e.momento, 0, N, 0)); } const c = lienzo(cv.width, cv.height, x => x.drawImage(cv, 0, 0)); fotos[k - 1] = c; T.dibuja += performance.now() - a;
}
/** Las letras de los estilos que se van a ver, las que pide la pieza y las que suplan en otro idioma. */
async function cargaTodas() {
  const U = { Inter: { pesos: [{ peso: 700 }] } }; for (const m of M) { const T_ = conLetras(tema(m.D.estilo), LETRAS.roles, pedida).letra; for (const L of Object.values(T_)) { const u = U[L.fam] ||= { pesos: [], ...(L.propia ? { familia: L.propia } : {}) }; if (L === T_.acento && L.fam !== T_.titulo.fam) u.junta = true; if (!u.pesos.some(p => p.peso === L.peso && p.ital === (L.ital === 'italic'))) u.pesos.push({ peso: L.peso, ital: L.ital === 'italic', pedido: L.pedido }); } }
  await Promise.all([cargaLetras(Object.keys(U).filter(n => FUENTES[n])), ...Object.entries(U).filter(([, u]) => u.familia).map(([n, u]) => carga(n, LETRAS.familias[u.familia], u.pesos))]); await letrasListas(U);
}
window.pieza = {
  ancho: cv.width, alto: cv.height, fps: D.fps, dur: D.dur, lienzo: cv, D, tiempos: T, programas: () => motor().R.info.programs.length,
  async listo() { await cargaTodas(); await document.fonts.ready; },
  dibuja: (t, o) => (t < 0 && pedido ? foto(Math.round(-t)) : dibuja(t, o)),
  escena, cuenta: () => [fotografia.n, fotografia.d],
  escenas: D.escenas.map(e => ({ id: e.id, a: e.a, b: e.b, tipo: e.tipo, composicion: e.composicion, nota: e.nota, textos: e.todos.map(limpio) })),
  revisa: async o => [...await revisaPieza({ D, F, escena, dibuja, toma, rotula, capas, monta, cv, motor }, o), ...await avisosIdioma()], ajusta: () => revisaPieza.ajusta || {},
};
if (q.has('ver')) { await window.pieza.listo(); const t0 = performance.now(), fijo = q.get('t'); const bucle = async () => { await dibuja(fijo != null ? +fijo : (performance.now() - t0) / 1000 % D.dur); requestAnimationFrame(bucle); }; bucle(); }
