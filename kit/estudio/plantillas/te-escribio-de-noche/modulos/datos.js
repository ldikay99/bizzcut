// DATOS: lee pieza.json, completa lo que falte con un aviso y calcula cuánto dura cada momento según lo que hay que leer.
const arg = new URLSearchParams(location.search), esO = o => o && typeof o === 'object' && !Array.isArray(o), junta = (a, b) => { const r = { ...a }; for (const k in b || {}) r[k] = esO(b[k]) && esO(a?.[k]) ? junta(a[k], b[k]) : b[k]; return r; };
const sitio = new URL(arg.get('pieza') || 'pieza.json', location.href), leido = await fetch(sitio).catch(() => null); if (!leido?.ok) throw new Error(`No encontré los datos en «${decodeURI(sitio.pathname)}».`);
let J; try { J = JSON.parse((await leido.text()).replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`pieza.json tiene un error de escritura: ${e.message}`); }
export const ruta = a => new URL(a, sitio).href, AVISOS = [], avisa = (que, escena = '', nivel = 'error') => { if (!AVISOS.some(a => a.que === que)) AVISOS.push({ nivel, escena, que }); };
const V = J.variantes, hay = Array.isArray(V) ? V.map(String) : [...new Set(['A', ...Object.keys(V || {})])]; export const estilo = arg.get('estilo') || J.estilo || hay[0], formato = arg.get('formato') || J.formato || '9x16';
if (!hay.includes(estilo)) throw new Error(`No hay una variante «${estilo}». Las que hay: ${hay.join(', ')}.`); if (formato !== '9x16') throw new Error(`Esta plantilla solo está compuesta en vertical (9x16); pediste «${formato}».`);
J = junta(J, V?.[estilo]?.cambia);

// Lo que se usa si falta un texto. Es neutro a propósito: sirve para que se vea el hueco, no para publicar.
const BASE = {
  marca: { nombre: 'Tu marca', logo: 'logo.svg', cuenta: '@tumarca' }, producto: { nombre: 'PRODUCTO', dice: 'Contesta el chat de tu negocio' }, negocio: { nombre: 'Tu negocio', icono: 'tienda' }, canal: { icono: 'chat', color: '#0C9A55' },
  cliente: { nombre: 'Un cliente', color: '#D9601A', escribe: '¿Tienen disponible?', foto: '', encuadre: [.5, .5] },
  problema: { hora: '23:00', hora_siguiente: '08:00', titulo: 'Te escribió de noche', se_fue: 'Ya compré en otro lado', final: 'Y perdiste *al cliente*' },
  solucion: { titulo: 'Ahora *sí contesta*', respuesta: 'Sí, está disponible', pregunta: '¿Cuándo paso?', resultado: ['Cita agendada', 'Mañana · 10:00 a. m.'] },
  panel: { titulo: 'Todo en *un solo panel*', en_vivo: 'En vivo' }, cierre: { frase: 'Atiende a tus clientes', invita: 'Comenta', palabra: 'INFO' },
};
const MAS = {
  grupo: { titulo: 'También en *tu grupo*', nombre: 'Tu equipo', equipo: ['AB', 'CD', 'EF'], menciona: '@Asistente', pide: '¿qué hay mañana?', lista: [['9:00', 'Cliente']] },
  etiquetas: { titulo: 'Etiquetas *de color*', chats: [{ nombre: 'Un cliente', mensaje: 'Gracias', etiqueta: 'Nuevo', color: '#1F5BFF' }] },
  foto: { titulo: 'Arregla *tus fotos*', pide: 'Súbele la luz', foto: '', encuadre: [.5, .5] },
  anuncio: { titulo: 'Y te crea *anuncios*', pide: 'Créame un anuncio', foto: '', encuadre: [.5, .5], frase: 'Tu frase', dato: '', boton: 'Escríbenos' },
}, EMPIEZA = { titulo: 'Lo conectas *con un QR*', qr: 'Comenta INFO', imagen_qr: '', celular: 'Vincular un dispositivo', listo: '¡Todo *conectado!*' };
const llena = (base, dado, donde) => { const r = { ...dado }; for (const k in base) { if (esO(base[k])) { r[k] = llena(base[k], dado?.[k], donde ? `${donde}.${k}` : k); continue; } const v = dado?.[k]; if (k === 'logo' && v === '') continue; if (v == null || (v === '' && base[k] !== '') || (Array.isArray(base[k]) && !(Array.isArray(v) && v.length))) { r[k] = base[k]; if (base[k] !== '' && !['encuadre', 'color', 'equipo'].includes(k)) avisa(`Falta «${donde ? donde + '.' : ''}${k}» en pieza.json. Puse «${String([].concat(base[k])[0]?.nombre || [].concat(base[k])[0])}» para que se vea el hueco.`); } } return r; };
export const D = { ...J, ...llena(BASE, J, '') };
const mas = J.que_mas_hace || {}; D.mas = {}; for (const k in mas) { if (!MAS[k]) throw new Error(`En «que_mas_hace» no existe «${k}». Las que hay: ${Object.keys(MAS).join(', ')}.`); if (mas[k] && mas[k].usar !== false) D.mas[k] = llena(MAS[k], mas[k], 'que_mas_hace.' + k); }
D.empieza = J.empieza && J.empieza.usar !== false ? llena(EMPIEZA, J.empieza, 'empieza') : null;
D.colores = { acento: '#FFB42E', punto: '#FF8A24', principal: '#26477F', confirma: '#0C7F45', burbuja: '#DCFBD6', noche: '#2A2352', ...J.colores }; D.fondos = { noche: 'luces', ...J.fondos }; D.tipografia ||= {}; D.tiempos = J.tiempos || {};
const color = (v, n) => { if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`«${n}» debe ser un color como #1A73E8; dice «${v}».`); }; for (const k in D.colores) color(D.colores[k], 'colores.' + k); color(D.canal.color, 'canal.color'); color(D.cliente.color, 'cliente.color');
if (D.mas.etiquetas) { if (D.mas.etiquetas.chats.length > 2) avisa('En «etiquetas» caben 2 chats: usé los dos primeros.', 'etiquetas', 'aviso'); D.mas.etiquetas.chats = D.mas.etiquetas.chats.slice(0, 2).map((c, i) => ({ nombre: '', mensaje: '', etiqueta: '', ...c, color: c.color || ['#FFC02E', '#1F5BFF'][i] })); D.mas.etiquetas.chats.forEach(c => color(c.color, 'etiquetas.chats.color')); }
if (D.mas.grupo) { if (D.mas.grupo.lista.length > 2) avisa('En la lista del grupo caben 2 renglones: usé los dos primeros.', 'grupo', 'aviso'); D.mas.grupo.lista = D.mas.grupo.lista.slice(0, 2); D.mas.grupo.equipo = D.mas.grupo.equipo.slice(0, 3); }
const min = (h, n) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(h).trim()); if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`«problema.${n}» debe ser una hora de 24 horas, como 23:00; dice «${h}».`); return +m[1] * 60 + +m[2]; };
D.h1 = min(D.problema.hora, 'hora'); D.h2 = min(D.problema.hora_siguiente, 'hora_siguiente'); if (D.h2 <= D.h1) D.h2 += 1440;

// ---------- tiempos ----------
/** Palabras que se leen en un texto (o en varios). «10:00 a. m.» cuenta como una. */
export const palabras = (...t) => t.flat(9).filter(Boolean).join(' ').replace(/\*/g, '').replace(/\s([ap])\.\s?m\./gi, '').split(/\s+/).filter(p => /[\p{L}\p{N}]/u.test(p)).length;
// cada momento: lo que dura con `w0` palabras, y 0,3 s más (o menos, hasta `m`) por cada palabra de diferencia
const d = (base, w, w0, m) => Math.max(m, base + .3 * (w - w0)), X = D, M = D.mas, p = palabras, r3 = x => Math.round(x * 30) / 30;
export const B = {};   // instantes dentro de cada escena
B.corre = r3(d(2.2, p(X.problema.titulo, X.cliente.escribe), 6, 2)); const dura = { gancho: B.corre + d(2.7, p(X.problema.se_fue, X.problema.final), 7, 2.4) };
dura.producto = d(2.8, p(X.producto.nombre, X.producto.dice), 7, 2.3);
B.c2 = 1.65; B.c3 = r3(B.c2 + d(1.05, p(X.solucion.respuesta), 4, 1)); B.c4 = r3(B.c3 + d(.9, p(X.solucion.pregunta), 3, .8)); dura.chat = B.c4 + d(1.75, p(X.solucion.resultado), 4, 1.5);
if (M.grupo) { B.g2 = r3(.65 + d(.75, p(M.grupo.menciona, M.grupo.pide), 5, .75)); dura.grupo = B.g2 + d(1.75, p(M.grupo.lista), 4, 1.5); }
if (M.etiquetas) dura.bandeja = d(2.2, p(M.etiquetas.titulo, M.etiquetas.chats.map(c => [c.nombre, c.mensaje, c.etiqueta])), 17, 2.1);
if (M.foto) dura.foto = d(1.9, p(M.foto.titulo, M.foto.pide), 6, 1.8);
if (M.anuncio) dura.pieza = d(2, p(M.anuncio.titulo, M.anuncio.pide, M.anuncio.frase, M.anuncio.dato, M.anuncio.boton), 16, 1.9);
dura.panel = d(2.2, p(X.panel.titulo), 5, 2.1);
if (X.empieza) { B.gira = r3(d(1.4, p(X.empieza.celular), 3, 1.4)); dura.qr = B.gira + d(1.25, p(X.empieza.listo), 2, 1.35); }
dura.cierre = d(3, p(X.cierre.frase, X.cierre.invita, X.cierre.palabra), 6, 2.9);
// nombres que ve la persona ↔ nombres de las escenas en el código
export const NOMBRE = { gancho: 'problema', producto: 'producto', chat: 'solucion', grupo: 'grupo', bandeja: 'etiquetas', foto: 'foto', pieza: 'anuncio', panel: 'panel', qr: 'empieza', cierre: 'cierre' }, CODIGO = Object.fromEntries(Object.entries(NOMBRE).map(([a, b]) => [b, a]));
export const CELDAS = [...(X.empieza ? ['qr'] : []), 'chat', ...Object.keys(M).map(k => CODIGO[k])], ORDEN = ['gancho', 'producto', 'chat', ...Object.keys(M).map(k => CODIGO[k]), 'panel', ...(X.empieza ? ['qr'] : []), 'cierre'];
for (const k in D.tiempos) { const q = CODIGO[k]; if (!q) throw new Error(`En «tiempos» no existe «${k}». Las que hay: ${Object.values(NOMBRE).join(', ')}.`); if (!(q in dura)) continue; if (+D.tiempos[k] < dura[q] - .02) avisa(`«tiempos.${k}» pide ${D.tiempos[k]} s y sus textos necesitan ${dura[q].toFixed(1)}: dejé los que se necesitan.`, k, 'aviso'); else dura[q] = +D.tiempos[k]; }
export const T = {}; let s = 0; for (const q of ORDEN) { T[q] = s; s = r3(s + dura[q]); } T.fin = s; T.finPanel = T.qr ?? T.cierre;
if (T.fin > 30.02) avisa(`Dura ${T.fin.toFixed(1)} s y el máximo son 30. Acorta los textos más largos o quita una función de «que_mas_hace» (sobran unas ${Math.ceil((T.fin - 30) / .3)} palabras).`, '', T.fin > 33 ? 'error' : 'aviso');
