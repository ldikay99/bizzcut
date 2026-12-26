// Lee pieza.json, completa lo que falte y reparte los tiempos. Aquí no se dibuja nada.
import { contraste, mez, rgb } from '/kit/estudio/escena/color.js';
export const q = new URLSearchParams(location.search), base = new URL(q.get('pieza') || 'pieza.json', location.href);
export const ruta = r => (!r || /^(data:|https?:|\/)/.test(r) ? r : new URL(r, base).href);
export const avisos = []; export const avisa = (nivel, escena, que) => avisos.push({ nivel, escena, que });
const r = await fetch(base).catch(() => ({ ok: false })); if (!r.ok) throw new Error(`No encontré ${base.pathname}`); const crudo = await r.json().catch(e => { throw new Error(`pieza.json está mal escrito: ${e.message}. Casi siempre es una coma o una comilla.`); });
const estilo = q.get('estilo') || crudo.estilo || 'A', V = crudo.variantes?.[estilo] ?? {}; if (crudo.variantes && !crudo.variantes[estilo]) avisa('error', 'pieza', `No hay variante «${estilo}». Hay: ${Object.keys(crudo.variantes).join(', ')}.`);
const junta = (a = {}, b = {}) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? junta(a[k], v) : v; return o; };
export const D = junta(crudo, Object.fromEntries(['colores', 'letra', 'persona', 'objeto', 'marca'].filter(k => V[k]).map(k => [k, V[k]])));
D.marca = { nombre: '', cuenta: '', ...D.marca, logo: ruta(D.marca?.logo) }; D.palabra ||= 'EDITA'; D.objeto = { tipo: 'cactus', ...D.objeto }; D.persona ||= {};

// ---------- formatos: qué ventana del cuadro vertical se ve ----------
const FORMATOS = { '9x16': [1080, 1920, { x: 0, y: 0, w: 1080, h: 1920 }], '4x5': [1080, 1350, { x: -40, y: 212, w: 1160, h: 1450 }], '1x1': [1080, 1080, { x: -185, y: 212, w: 1450, h: 1450 }], '16x9': [1920, 1080, { x: -749, y: 212, w: 2578, h: 1450 }] };
const f = q.get('formato') || D.formato || '9x16'; if (!FORMATOS[f]) avisa('error', 'pieza', `«${f}» no es un formato. Hay: ${Object.keys(FORMATOS).join(', ')}.`); const [W, H, vista] = FORMATOS[f] ?? FORMATOS['9x16'];
export const F = { id: f, W, H, vista, k: W / vista.w };

// ---------- colores ----------
const DE_FABRICA = { pared: '#ffb800', acento: '#0a2af0', tinta: '#17110a', claro: '#fff9ea', carpeta: '#960a42', sello: '#ff2f7e', visto: '#0a8f4b', maquina: '#0a2350' };
const c = { ...DE_FABRICA, ...D.colores }, mejor = (fondo, a, b, min) => (contraste(a, fondo) >= min ? a : b), lin = v => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), des = v => 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
for (const k of Object.keys(DE_FABRICA)) if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c[k])) { avisa('error', 'colores', `"${k}" es «${c[k]}» y tiene que ser un color como #ffb800.`); c[k] = DE_FABRICA[k]; }
const oklch = h => { const [r, g, b] = rgb(h).map(lin), l = Math.cbrt(.4122 * r + .5363 * g + .0815 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b), A = 1.978 * l - 2.4286 * m + .4506 * s, B = .0259 * l + .7828 * m - .8087 * s; return [.2105 * l + .7936 * m - .0041 * s, Math.hypot(A, B), Math.atan2(B, A)]; };
const deLch = ([L, C, h]) => { const A = C * Math.cos(h), B = C * Math.sin(h), l = (L + .3963 * A + .2158 * B) ** 3, m = (L - .1056 * A - .0639 * B) ** 3, s = (L - .0895 * A - 1.2915 * B) ** 3; return '#' + [4.0767 * l - 3.3077 * m + .231 * s, -1.2685 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s].map(v => Math.round(Math.min(255, Math.max(0, des(Math.max(0, v))))).toString(16).padStart(2, '0')).join(''); };
const matiz = (a, b, k) => { const p = oklch(a), s = oklch(b); let d = s[2] - p[2]; d -= 2 * Math.PI * Math.round(d / 2 / Math.PI); const m = Math.sin(Math.PI * k); return deLch([p[0] + (s[0] - p[0]) * k + .05 * m, (p[1] + (s[1] - p[1]) * k) * (1 + .2 * m), p[2] + d * k]); }; // a mitad de camino gana luz y color, para que no se apague
// la pared a lo largo de la tarde: del color de la marca al coral, el violeta y la noche
const tarde = D.colores?.tarde ?? (c.pared.toLowerCase() === '#ffb800' ? ['#ffac10', '#ff8f2c', '#f7605e', '#a848b0', '#4a43d6'] : [matiz(c.pared, '#f7605e', .2), matiz(c.pared, '#f7605e', .62), '#f7605e', '#a848b0', '#4a43d6']);
export const C = { ...c, blanco: '#fffdf6', tarde: [c.pared, ...tarde], sobreAcento: mejor(c.acento, '#ffffff', c.tinta, 3.4), sobreCarpeta: mejor(c.carpeta, '#ffffff', c.tinta, 3.4), carpetaAtras: mez(c.carpeta, '#000000', .27), etiqueta: c.pared.toLowerCase() === '#ffb800' ? '#ffc400' : c.pared, noche: '#ffffff' };
C.sobrePared = D.colores?.sobrePared ?? mejor(c.pared, c.tinta, '#ffffff', 4.5); C.sobreEtiqueta = mejor(C.etiqueta, c.tinta, '#ffffff', 4.5); C.acentoLetra = contraste(c.acento, C.blanco) >= 4.5 ? c.acento : mez(c.acento, '#000000', .35);
export const LETRA = { peso: D.letra?.peso ?? 800, archivo: D.letra?.archivo ? ruta(D.letra.archivo) : '/kit/estilos/isometrico/fuentes/outfit-var.woff2' };

// ---------- escenas: cuánto dura cada una y dónde espera si hay más texto que leer ----------
export const ORDEN = [['gancho', 2.3, 5, ['titulo', 'placa']], ['tropiezo', 1.5, 3, ['etiqueta', 'grito']], ['olvido', 1.3, 4, ['etiqueta', 'frase']], ['cansancio', 1.8, 7, ['etiqueta', 'titulo']], ['cuenta', 1.8, 4, ['titulo']], ['pedido', 3.2, 10, ['carpeta', 'mensaje'], 1.9], ['revisa', 1.8, 6, ['titulo']], ['elige', 1.7, 5, ['titulo', 'etiqueta']], ['silencios', 2.2, 10, ['titulo', 'cinta', 'dice']], ['subtitulos', 1.7, 6, ['titulo', 'subtitulo']], ['escena', 1.7, 6, ['etiqueta', 'frase']], ['revision', 1.7, 6, ['titulo', 'placa']], ['resultado', 1.8, 5, ['titulo', 'placa']], ['cierre', 3.5, 9, ['titulo', 'llamada']]];
const palabras = v => [v].flat().filter(Boolean).join(' ').split(/\s+/).filter(p => /[\p{L}\d]/u.test(p)).length; let a = 0, t0 = 0;
export const ESCENAS = ORDEN.map(([id, d0, n0, campos, espera]) => {
  const e = (D.escenas ?? []).find(x => x.id === id) ?? {}; for (const k of campos) if (!palabras(e[k]) && !String(e[k] ?? '').trim()) { avisa('error', id, `Falta "${k}".`); e[k] = '·'; }
  const n = campos.reduce((s, k) => s + palabras(e[k]), 0) + (id === 'cierre' ? 1 : 0), pide = +(d0 + .3 * Math.max(0, n - n0)).toFixed(2); let dur = e.dur ?? pide; if (dur < d0) { avisa('error', id, `"dur" es ${dur} y el movimiento necesita ${d0} s. Bórralo y se calcula solo.`); dur = d0; } if (dur < pide - .01) avisa('error', id, `Tiene ${n} palabras: necesita ${pide} s y le diste ${dur}. Quita texto o sube "dur".`);
  const r = { ...e, id, t0, d0, dur, a, b: +(a + dur).toFixed(3), espera: espera ?? d0 - .03 }; t0 = +(t0 + d0).toFixed(3); a = r.b; return r;
});
for (const e of D.escenas ?? []) if (!ORDEN.some(o => o[0] === e.id)) avisa('error', 'escenas', `No existe la escena «${e.id}». Son: ${ORDEN.map(o => o[0]).join(', ')}.`);
export const DUR = a; if (DUR > 30.05) avisa('aviso', 'pieza', `Dura ${DUR.toFixed(1)} s. Para un reel conviene 30 o menos: acorta los textos más largos.`);
export const esc = id => ESCENAS.find(e => e.id === id);
/** El segundo de la escena, en el tiempo de la coreografía aprobada: si dura más, se detiene en `espera` y luego sigue. */
export const reloj = (e, t) => { const x = e.dur - e.d0; return t <= e.espera ? t : t <= e.espera + x ? e.espera : t - x; };
