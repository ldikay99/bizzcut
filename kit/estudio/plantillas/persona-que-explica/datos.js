// Lee pieza.json, completa lo que falte y reparte los tiempos. Aquí no se dibuja nada.
import { contraste, mez, rgb } from '/kit/estudio/escena/color.js';
export const q = new URLSearchParams(location.search), base = new URL(q.get('pieza') || 'pieza.json', location.href);
export const ruta = r => (!r || /^(data:|https?:|\/)/.test(r) ? r : new URL(r, base).href);
export const avisos = []; export const avisa = (nivel, escena, que) => { if (!avisos.some(a => a.escena === escena && a.que === que)) avisos.push({ nivel, escena, que }); };
const r = await fetch(base).catch(() => ({ ok: false })); if (!r.ok) throw new Error(`No encontré ${base.pathname}`);
const crudo = await r.json().catch(e => { throw new Error(`pieza.json está mal escrito: ${e.message}. Casi siempre es una coma o una comilla.`); });
const junta = (a = {}, b = {}) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? junta(a[k], v) : v; return o; };
const estilo = q.get('estilo') || crudo.estilo || 'A', V = crudo.variantes?.[estilo] ?? {}; if (crudo.variantes && !crudo.variantes[estilo]) avisa('error', 'pieza', `No hay variante «${estilo}». Hay: ${Object.keys(crudo.variantes).join(', ')}.`);
export const D = junta(crudo, Object.fromEntries(['colores', 'persona', 'marca'].filter(k => V[k]).map(k => [k, V[k]])));
D.marca = { nombre: '', cuenta: '', ...D.marca, logo: ruta(D.marca?.logo) }; D.palabra ||= 'ORDEN'; D.persona ||= {}; D.cliente = { nombre: 'Cliente', icono: 'chat', ...D.cliente };

// ---------- colores ----------
const DE_FABRICA = { acento: '#ffb800', claro: '#ffffff', papel: '#fffaf2', tinta: '#2a1a10', hecho: '#2f7d3a', sofa: '#450d14', cojin: '#bfa98e', cortina: '#75685a', placa: '#1c0f07' }, c = { ...DE_FABRICA, ...D.colores };
for (const k of Object.keys(DE_FABRICA)) if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c[k])) { avisa('error', 'colores', `"${k}" es «${c[k]}» y tiene que ser un color como #ffb800.`); c[k] = DE_FABRICA[k]; }
const lin = v => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), des = v => 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
const oklch = h => { const [r, g, b] = rgb(h).map(lin), l = Math.cbrt(.4122 * r + .5363 * g + .0815 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b), A = 1.978 * l - 2.4286 * m + .4506 * s, B = .0259 * l + .7828 * m - .8087 * s; return [.2105 * l + .7936 * m - .0041 * s, Math.hypot(A, B), Math.atan2(B, A)]; };
const deLch = ([L, C, h]) => { const A = C * Math.cos(h), B = C * Math.sin(h), l = (L + .3963 * A + .2158 * B) ** 3, m = (L - .1056 * A - .0639 * B) ** 3, s = (L - .0895 * A - 1.2915 * B) ** 3; return '#' + [4.0767 * l - 3.3077 * m + .231 * s, -1.2685 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s].map(v => Math.round(Math.min(255, Math.max(0, des(Math.max(0, v))))).toString(16).padStart(2, '0')).join(''); };
/** Del acento salen el degradado de las letras grandes, su costado y su filo. El ámbar de fábrica es el que se aprobó a ojo. */
function metal(a) { if (a.toLowerCase() === '#ffb800') return { oro: ['#ff7a00', '#ffb800', '#ffe75a'], lado: '#a84a00', filo: '#fff0b0' }; const [L, C, h] = oklch(a), g = C < .03 ? 0 : .32; return { oro: [deLch([L - .09, C * 1.06, h - g]), a, deLch([Math.min(.97, L + .11), C * .82, h + g * .6])], lado: deLch([L * .55, C * .8, h - g]), filo: deLch([Math.min(.98, L + .19), C * .45, h + g * .4]) }; }
const oscura = contraste(c.acento, c.tinta) >= 4 ? c.tinta : contraste(c.acento, '#ffffff') > contraste(c.acento, '#160b04') ? '#ffffff' : '#160b04';
export const C = { ...c, letras: { ...metal(c.acento), claro: c.claro, tinta: oscura }, sobreAcento: oscura, suave: mez(c.tinta, c.papel, .36), linea: mez(c.papel, c.tinta, .13), acentoClaro: mez(c.acento, c.papel, .62), acentoLetra: [0, .15, .3, .45, .6, .75].map(k => mez(c.acento, c.tinta, k)).find(x => contraste(x, c.papel) >= 4.6) ?? c.tinta };
export const aLineal = h => rgb(h).map(lin);

// ---------- escenas ----------
// La coreografía está medida en segundos «base». L: cuándo entra cada texto. Con "dur" y "tiempos" se estira o se encoge para caer con la voz.
export const BASE = [
  ['gancho', 0, .92, [.10, .339, .578], .66, 'Las palabras llegan en escalera hacia la cámara y pasan de largo'],
  ['mirada', .92, 2.32, [.93, 1.42], 2.1, 'La palabra se levanta detrás, con un brillo que la cruza'],
  ['falso', 2.32, 3.42, [2.32, 2.44], 3.1, 'El problema no es el que parece'],
  ['perdida', 3.42, 4.72, [3.57, 4.03], 4.46, 'Acercamiento: la palabra gira sobre la cabeza, sus letras se caen y dos clientes se van'],
  ['esfuerzo', 4.72, 7.72, [4.90, 5.48, 6.04, 6.26, 6.94], 7.5, 'El cuadro gira y se vuelve estrella'],
  ['lugar-1', 7.72, 8.98, [7.80, 8.24], 8.8, 'Primer lugar donde se pierde alguien'],
  ['lugar-2', 8.98, 10.02, [9.02, 9.12], 9.8, 'Segundo lugar'],
  ['lugar-3', 10.02, 11.04, [10.02, 10.20], 10.8, 'Tercer lugar, por detrás de la cabeza'],
  ['lugar-4', 11.04, 12.08, [11.04, 11.24], 11.8, 'Cuarto lugar'],
  ['enfria', 12.08, 13.62, [12.15, 12.50, 12.86], 13.3, 'La palabra pierde el color'],
  ['marca', 13.62, 14.68, [13.62, 13.85], 14.4, 'Destello: el nombre se arma sobre la cabeza'],
  ['solucion', 14.68, 16.38, [14.80, 15.30], 16.1, 'La solución, con un trazo de luz'],
  ['quien', 16.38, 17.86, [16.42, 16.75], 17.6, 'De la cabeza sale la luz y llega el mensaje'],
  ['etapa', 17.86, 19.72, [18.02, 18.576], 19.3, 'La tarjeta cambia de columna'],
  ['llamada', 19.72, 21.42, [19.82, 20.46], 21.2, 'La tarea de hoy se marca como hecha'],
  ['ia', 21.42, 23.12, [21.50, 21.93], 22.95, 'La cara en recortes mientras la IA responde'],
  ['cita', 23.12, 25.16, [23.24, 24.09], 24.85, 'El cursor recorre las tarjetas y abre la cita'],
  ['tu', 25.16, 26.32, [25.24, 25.40], 26.05, 'Lo que hace la persona ahora'],
  ['cierre', 26.32, 29.9, [26.34, 26.75, 27.2], 29, 'La persona señala abajo. Todo queda quieto'],
].map(([id, a, b, L, foto, nota]) => ({ id, a, b, L, foto, nota }));
export const FIN = BASE.at(-1).b, FPS = 30;
const dadas = new Map((D.escenas || []).map(e => [e.id, e])); for (const k of dadas.keys()) if (!BASE.some(e => e.id === k)) avisa('error', k, `No hay una escena «${k}». Hay: ${BASE.map(e => e.id).join(', ')}.`);
const limpio = s => String(s ?? '').replace(/\s+/g, ' ').trim(), cu = Math.round;
export const E = {}; export const ESCENAS = []; const KB = [0], KR = [0]; let real = 0;
for (const b of BASE) {
  const d = { ...dadas.get(b.id) }; if (!dadas.has(b.id)) avisa('error', b.id, 'Falta esta escena en pieza.json. El orden y los "id" no cambian.');
  // cada texto: { s, oro }. Entre *asteriscos* sale en el color de acento.
  const T = b.L.map((_, i) => { let s = limpio([].concat(d.textos ?? [])[i]); if (b.id === 'cierre' && i === 1) s = `*${limpio(D.palabra)}*`; if (b.id === 'cierre' && i === 2) s = limpio(D.promesa); if (b.id === 'marca' && i === 1 && !s) s = `*${limpio(D.marca.nombre).toUpperCase()}*`; const oro = /^\*.*\*$/.test(s); return { s: s.replace(/\*/g, ''), oro, i }; });
  if ([].concat(d.textos ?? []).length > b.L.length) avisa('error', b.id, `Tiene ${[].concat(d.textos).length} textos y caben ${b.L.length}. Une o quita.`); if (!T.some(x => x.s)) avisa('error', b.id, 'No tiene ningún texto.');
  const db = b.b - b.a, palabras = T.map(x => x.s).join(' ').split(' ').filter(Boolean).length; let dur = +d.dur || Math.max(db, .205 * palabras); if (!(dur >= .5)) { avisa('error', b.id, '"dur" tiene que ser de medio segundo o más.'); dur = db; } dur = cu(dur * FPS) / FPS;
  let ti = b.L.map(l => l - b.a); const cabe = Math.min(1, (dur - .45) / (ti.at(-1) || 1)); ti = ti.map(x => x * Math.max(.2, cabe)); if (d.tiempos) [].concat(d.tiempos).forEach((x, i) => { if (i < ti.length && x != null) ti[i] = +x; });
  if (ti.some((x, i) => !(x >= 0) || x > dur - .25 || (i && x < ti[i - 1]))) { avisa('error', b.id, `"tiempos" (${ti.map(x => x.toFixed(2)).join(', ')}) tiene que ir de menor a mayor y terminar un cuarto de segundo antes de "dur" (${dur.toFixed(2)}).`); ti = b.L.map(l => (l - b.a) * dur / db); }
  if (d.tiempos && dur - ti.at(-1) < .55 && b.id !== 'gancho') avisa('aviso', b.id, `El último texto entra ${(dur - ti.at(-1)).toFixed(2).replace('.', ',')} s antes de que termine: no alcanza a leerse.`);
  const pon = (x, y) => { if (x > KB.at(-1) + .012 && y > KR.at(-1) + .012) { KB.push(x); KR.push(y); } }; b.L.forEach((l, i) => pon(l, real + ti[i])); const ul = b.L.at(-1) + .42, ur = real + ti.at(-1) + .42; if (ul < b.b - .22 && ur < real + dur - .22) pon(ul, ur); if (real + dur - .2 > KR.at(-1) + .05) pon(b.b - .2, real + dur - .2); KB.push(b.b); KR.push(real + dur);
  E[b.id] = { ...d, id: b.id, a: b.a, b: b.b, T, L: b.L }; ESCENAS.push({ id: String(ESCENAS.length + 1).padStart(2, '0'), nombre: b.id, a: real, b: real + dur, base: b, nota: d.nota || b.nota, textos: T.map(x => x.s).filter(Boolean) }); real += dur;
}
export const DUR = real; const mapa = (A, B) => t => { let i = 1; while (i < A.length - 1 && t > A[i]) i++; return B[i - 1] + (t - A[i - 1]) * (B[i] - B[i - 1]) / (A[i] - A[i - 1]); };
/** De segundos del video a segundos de la coreografía, y al revés. */
export const aBase = mapa(KR, KB), aReal = mapa(KB, KR); for (const e of ESCENAS) e.foto = Math.min(e.b - .05, aReal(e.base.foto));
