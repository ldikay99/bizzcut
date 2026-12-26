// Cuándo pasa cada cosa. Sin voz, cada parte dura lo que tarda en leerse. Con voz, los mismos tiempos se estiran o se encogen para que cada texto caiga cuando suena.
import { cuenta } from '/kit/estudio/escena/datos.js';
import { lim, lista, limpio } from './cuentas.js';
export const FPS = 30, leer = s => Math.max(1, .3 * cuenta(limpio(s)));
const llano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Una lista de frases, y cada frase es un texto o una lista de renglones. */
const frases = v => (Array.isArray(v) ? v : v ? [v] : []);

export function tiempos(D, palabras) {
  const X = [], pr = D.problema, pon = (id, s, a, extra = {}) => { const g = lista(s).map((t, i, l) => ({ s: String(t), a: a(i, l.length) })); if (g.length) X.push({ id, g, ...extra }); return g; };
  let c = 0; const K = { temas: [], pasos: [] };
  { const s = D.entrada.texto, d = Math.max(1.9, leer(s) + .4); pon('entrada', s, (i, n) => (n > 1 && i === n - 1 ? d * .5 : 0)); K.entrada = [0, d]; c = d; }
  D.temas.forEach((q, i) => { const d = lim(q.fotos.length * .21, .72, 1.15); pon(`tema-${i + 1}`, q.palabra, () => c); K.temas.push([c, c + d]); c += d; });
  if (pr.foto) { const d = Math.max(1.2, leer(pr.texto) + .25); pon('problema', pr.texto, i => c + .16 + i * .36); K.foto = [c, c + d]; c += d; }
  for (const [k, o] of [['mensajes', pr.mensajes], ['hoja', pr.hoja]]) if (o) { const F = frases(o.textos), a = c; let q = c + .06; F.forEach((f, i) => { const d = Math.max(i ? 1.25 : 1, leer(f) + .15); pon(`${k}-${i + 1}`, f, j => q + j * .07); q += d; }); c = Math.max(q, a + 2.35); K[k] = [a, c]; }
  c += .3; K.fin1 = c;
  { const s = D.solucion.giro, d = Math.max(1.4, leer(s) + .45); pon('giro', s, i => c + .16 + i * .44); K.giro = [c, c + d]; c += d; }
  D.solucion.pasos.forEach((p, i) => { const d = lim(.65 + .18 * cuenta(limpio([p.texto, p.aviso, ...lista(p.mensajes).flatMap(m => Object.values(m)), p.cita?.nombre, p.cita?.hora, p.confirma])), 1.6, 2.7); pon(`paso-${i + 1}`, p.texto, () => c + .14); K.pasos.push([c, c + d]); c += d; });
  { const s = D.solucion.presenta, n = lista(s).length; pon('marca', s, i => c + .3 + i * .26); K.logo = c; K.arma = c + .36; K.listo = c + 1.08; pon('nombre', D.marca.nombre, () => c + 1.24, { oculto: true }); c += Math.max(2.1, leer(s) + .9 + (n > 1 ? .2 : 0)); }
  { const f = D.cierre; K.cierre = c; pon('sigue', f.sigue, () => c + .2); pon('cuenta', f.cuenta, () => c + .28, { oculto: true }); K.otras = lista(f.otras).map((_, i) => c + .4 + i * .06); pon('final', f.llamada, () => c + .72); c += .72 + 2.05; }
  const E = X.flatMap(x => x.g), sueltos = [], A = [[0, 0]]; let p = 0;
  for (const x of X) x.g.forEach((g, i) => { // el segundo de cada renglón: el que escribió la persona, el que suena en la voz, o el propio
    const pide = lista(D.tiempos?.[x.id])[i], tk = g.s.replace(/\*/g, '').split(/\s+/).map(llano).filter(Boolean); let v = typeof pide === 'number' ? pide : null;
    if (v == null && palabras?.length && tk.length) { const n = Math.min(2, tk.length); let k = -1; for (let j = p; j < palabras.length && k < 0; j++) if (tk.slice(0, n).every((q, m) => palabras[j + m]?.t === q)) k = j; for (let j = p; j < Math.min(palabras.length, p + 14) && k < 0; j++) if (tk[0].length > 3 && palabras[j].t === tk[0]) k = j; if (k >= 0) { v = palabras[k].a; p = k + 1; } else if (!(x.id === 'cuenta' || x.id === 'nombre')) sueltos.push(g.s); }
    if (v != null && !(x.id === 'entrada' && i === 0)) A.push([g.a, v]); });
  const B = [A[0]]; for (const q of A.slice(1)) { const u = B.at(-1); if (q[0] > u[0] + .001 && q[1] > u[1] + .001) B.push(q); }
  const w = t => { if (B.length < 2) return t; let i = 1; while (i < B.length - 1 && B[i][0] < t) i++; const [a, b] = B[i - 1], [m, n] = B[i]; return t > m ? n + (t - m) : b + (t - a) / (m - a) * (n - b); }, w2 = q => q.map(w);
  const finVoz = palabras?.length ? palabras.at(-1).b + .7 : 0, R = { entrada: w2(K.entrada), temas: K.temas.map(w2), foto: K.foto && w2(K.foto), mensajes: K.mensajes && w2(K.mensajes), hoja: K.hoja && w2(K.hoja), giro: w2(K.giro), pasos: K.pasos.map(w2), logo: w(K.logo), cierre: w(K.cierre), otras: K.otras.map((q, i) => w(K.cierre) + .4 + i * .06), textos: X, sueltos, voz: B.length > 1 };
  E.forEach(g => { g.a = w(g.a); }); const de = id => X.find(x => x.id === id);
  { const u = R.hoja || R.mensajes || R.foto; u[1] = R.giro[0]; R.apaga = [R.giro[0] - .3, R.giro[0]]; } R.arma = R.logo + .36; R.nombre = Math.max(de('nombre').g[0].a, R.arma + .8); R.listo = Math.min(R.arma + .72, R.nombre - .1); R.cuenta = de('cuenta')?.g[0].a; R.sigue = de('sigue')?.g[0].a; R.final = de('final')?.g[0].a;
  R.dur = Math.ceil(Math.max(w(c), finVoz) * FPS) / FPS; if (palabras?.length) R.dur = Math.ceil(Math.max(finVoz, (R.final ?? R.cierre + .9) + 1.4) * FPS) / FPS;
  // hasta cuándo se ve cada texto: hasta el siguiente de su escena o el corte
  const fin = { entrada: R.entrada[1], problema: R.foto?.[1], giro: R.giro[1] + .02, marca: R.cierre + .3, sigue: R.dur + 1, final: R.dur + 1, cuenta: R.dur + 1, nombre: R.cierre + .3 }; R.temas.forEach((q, i) => { fin[`tema-${i + 1}`] = q[1]; }); R.pasos.forEach((q, i, l) => { fin[`paso-${i + 1}`] = i < l.length - 1 ? q[1] - .02 : R.logo + .08; });
  for (const k of ['mensajes', 'hoja']) { const l = X.filter(x => x.id.startsWith(k + '-')); l.forEach((x, i) => { fin[x.id] = l[i + 1] ? l[i + 1].g[0].a - .05 : R[k][1]; }); } X.forEach(x => { x.b = fin[x.id]; x.a = x.g[0].a; }); return R;
}
/** La lista de palabras de la voz: [["Hola", 0.2], …], [{ p, d, h }], [{ word, start, end }] o { words: […] }. */
export const lee = (j, desde = 0) => lista(Array.isArray(j) ? j : j?.words || j?.palabras || j?.segments?.flatMap(s => s.words)).map((q, i, l) => { const [s, a, b] = Array.isArray(q) ? q : [q.p ?? q.word ?? q.palabra ?? q.text, q.d ?? q.start ?? q.a, q.h ?? q.end ?? q.b]; return { t: llano(s), a: +a - desde, b: +(b ?? +a + .35) - desde }; }).filter(q => q.t && Number.isFinite(q.a));
