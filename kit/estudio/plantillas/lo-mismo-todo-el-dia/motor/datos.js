// DATOS: lee pieza.json, completa lo que falte (y lo dice) y reparte el tiempo según cuánto haya que leer.

/** Lo que trae la plantilla de fábrica. Sirve de medida: con estos textos cada escena dura lo que dice BASE. */
import { EN, cuenta } from '/kit/estudio/escena/idioma.js';
export const FABRICA = {
  textos: {
    gancho: { lineas: ['Si sigues', 'respondiendo…'] },
    repetido: { lineas: ['Respondiendo', 'lo mismo', 'todo el día'], preguntas: [{ texto: '¿Precio?', icono: 'precio' }, { texto: '¿Talla M?', icono: 'camiseta' }, { texto: '¿Envíos?', icono: 'envio' }, { texto: '¿Mi pedido?', icono: 'lugar' }] },
    golpe: { antes: 'Te escriben', despues: 'Se cansan.' },
    cinta: { lineas: ['Responder', 'lo mismo', 'no es vender.'], caja: '¿PRECIO?', chat: '¿Precio?' },
    horas: { lineas: ['Te quita', 'el día.'], filas: [['9:00 a. m.', '¿Precio?'], ['3:00 p. m.', '¿Precio?'], ['9:00 p. m.', '¿Precio?']] },
    letrero: { lineas: ['Hasta que', 'cambias', 'quién responde.'], opciones: [['Seguir', 'igual'], ['Que responda', 'la IA']] },
    asistente: { lineas: ['Ahora responde', 'la IA'] },
    pregunta: { lineas: ['¿Tienen', 'talla M', 'en el vestido', 'negro?'], datos: ['Negro', 'M'] },
    respuesta: { lineas: ['Sí, quedan', '5 en negro.'], frente: ['Talla M', 'Quedan 5'], otras: [['Talla S', 'Quedan 2'], ['Talla L', 'Quedan 6']], pie: ['Stock real,', 'por talla y color.'], cifra: '5', tras: 'en negro.', corto: 'Talla M · Stock real' },
    suma: { filas: [{ accion: 'Calcula', resto: 'el envío.', dato: 'A tu ciudad', valor: '$10.000', desde: '$0' }, { accion: 'Suma', resto: 'el total.', dato: 'Total', valor: '$149.900', desde: '$139.900' }] },
    creado: { lineas: ['Pedido', 'creado.'], detalle: 'Vestido de lino · Negro · M' },
    seguimiento: { lineas: ['¿Dónde está', 'mi pedido?'] },
    estado: { titulo: 'Pedido #0042', estado: 'Va en camino', etiqueta: 'Guía', valor: '0000123456', avance: .65 },
    importa: { lineas: ['A ti solo te llega', 'lo que', 'IMPORTA'], mensaje: ['Quiero', 'un cambio'] },
    remate: { lineas: ['La IA responde.', 'Tú vendes.'] },
    cierre: { invita: 'Comenta', palabra: 'TIENDA', cinta: 'PEDIDO' },
  },
  objetos: { cuatro: ['telefono', 'bolsa', 'despertador', 'arena'], cinta: 'caja', producto: { tipo: 'vestido' }, espera: 'arena', listo: 'caja', donde: 'pin', camino: 'camion', mesa: ['camion', 'rollo', 'caja', 'telefono'], venta: 'bolsa', remate: 'toldo' },
  tipografia: { A: { titulo: 'inter', cursiva: 'instrument-serif', golpe: 'anton' }, C: { titulo: 'archivo' } },
  marca: { nombre: '', logo: 'logo.svg', simbolo: 'simbolo.svg', cuenta: '@tumarca', colores: { A: { principal: '#6A16FF', acento: '#C8F31D' }, C: { principal: '#CB2700', acento: '#2FE0D0' } } },
};
export const ORDEN = ['gancho', 'repetido', 'golpe', 'cinta', 'horas', 'letrero', 'asistente', 'pregunta', 'respuesta', 'suma', 'creado', 'seguimiento', 'estado', 'importa', 'remate', 'cierre'];
export const BASE = { A: [1, 1.7, 2, 1.9, 1.8, 1.5, 1.1, 1.8, 2, 1.6, 1.7, 1.3, 2, 2.3, 1.4, 2.9], C: [.9, 1.7, 2.1, 2.2, 1.8, 1.8, 1.1, 2.3, 2, 1.6, 1.7, 1.5, 2.1, 2.6, 1.8, 2.7] };
const NOTAS = { A: ['Aros que se abren y el gancho entra con un barrido.', 'Las mismas preguntas corren en arco sin parar.', 'Se lee la primera frase y cambia de golpe a la segunda.', 'La cinta trae siempre lo mismo y el teléfono se dobla.', 'Titular quieto; las tres horas entran de a una.', 'La placa de color gira y señala el otro camino.', 'Un punto crece hasta ser el círculo con el asistente.', 'Llega la pregunta de verdad: qué, cuál y en qué medida.', 'Las tarjetas pasan sobre la banda y se detiene la que es.', 'Dos líneas con resaltador, cada una con su dato.', 'Los puntos se cierran alrededor de lo que quedó hecho.', 'La otra pregunta se escribe sola.', 'Mesa vista desde arriba: el estado y su dato.', 'Suben unas manos con el único mensaje que importa.', 'La píldora salta al centro y suelta los aros.', 'Cae el toldo sobre la palabra. Quieto para leer.'],
  C: ['Amanece la luz detrás de tres bolas que saltan.', 'El tambor gira y se clava siempre en lo mismo.', 'Se lee la primera frase; el objeto gira y ya es la segunda.', 'Cae la misma caja y el teléfono se dobla.', 'Tres horas se desdoblan hasta tapar la luz.', 'Interruptor a oscuras; «clac» y se enciende la luz.', 'La luz llena el cuadro y el asistente gira.', 'El producto enorme a contraluz con su dato colgado.', 'Cae la cifra gigante y se asienta.', 'Un rollo de papel deja escritas las dos cuentas.', 'Lo que quedó hecho se planta frente a la luz.', 'El objeto gira y la pregunta se escribe.', 'Sale de la luz, crece y frena de frente.', 'Del teléfono sale el único mensaje que importa.', 'La luz lo llena todo y la bolsa gira.', 'La luz se recoge detrás del globo. Quieto para leer.'] };
const NO_LEE = { icono: 1, color: 1, avance: 1, desde: 1 }; // estos campos no son texto
const OPCIONAL = { icono: 1, desde: 1, color: 1 };
const SOLO = { A: { respuesta: ['cifra', 'tras', 'corto'] }, C: { respuesta: ['otras', 'pie', 'frente'], cinta: [], cierre: ['cinta'] } }; // y estos solo salen en el otro look
export const frases = (o, fuera = []) => (typeof o === 'string' ? [o] : Array.isArray(o) ? o.flatMap(v => frases(v)) : o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => (NO_LEE[k] || fuera.includes(k) ? [] : frases(v))) : []);
const palabras = l => !EN.original ? cuenta([...new Set(l)].join(' ')) : [...new Set(l.map(s => s.toLowerCase().replace(/ [ap]\. m\./, '')))].join(' ').replaceAll('*', '').split(/[\s·]+/).filter(Boolean).length;

const objeto = v => v && typeof v === 'object' && !Array.isArray(v);
/** Rellena con lo de fábrica lo que falte y anota qué faltó. Las listas de largo fijo se completan o se recortan, también con aviso. */
function completa(dado, base, ruta, avisa) {
  if (dado === undefined || dado === null) { avisa(ruta, 'falta; salió el texto de ejemplo'); return structuredClone(base); }
  if (Array.isArray(base)) { if (!Array.isArray(dado)) { avisa(ruta, 'debe ser una lista'); return structuredClone(base); } if (dado.length !== base.length && !/mensaje$|opciones\.\d$/.test(ruta)) { avisa(ruta, `lleva ${base.length} y tiene ${dado.length}`); return base.map((b, i) => dado[i] ?? (typeof b === 'string' ? '' : structuredClone(b))); } return dado.map((v, i) => completa(v, base[i] ?? base[0], `${ruta}.${i}`, avisa)); }
  if (objeto(base)) { if (!objeto(dado)) { avisa(ruta, 'no tiene la forma esperada'); return structuredClone(base); } const r = { ...dado }; for (const k in base) if (!OPCIONAL[k]) r[k] = completa(dado[k], base[k], ruta ? `${ruta}.${k}` : k, avisa); return r; }
  return typeof base === 'string' ? String(dado) : dado;
}
const mezcla = (a, b) => { const r = { ...b }; for (const k in a) r[k] = objeto(a[k]) && objeto(b?.[k]) ? mezcla(a[k], b[k]) : a[k]; return r; };

export function lee(J, look, ruta) {
  const avisos = [], avisa = (campo, que) => { const i = ORDEN.indexOf(campo.split('.')[0]); avisos.push({ nivel: 'error', escena: i < 0 ? 'todas' : String(i + 1).padStart(2, '0'), que: `«textos.${campo}» ${que}.` }); };
  const textos = completa(J.textos ?? {}, FABRICA.textos, '', avisa), objetos = { ...FABRICA.objetos, ...J.objetos }, marca = mezcla(J.marca || {}, FABRICA.marca), propios = J.tiempos?.[look] || J.tiempos || {}, tiempos = {};
  for (const [k, n] of [['cuatro', 4], ['mesa', 4]]) if (objetos[k].length !== n) { avisos.push({ nivel: 'error', escena: 'todas', que: `«objetos.${k}» lleva ${n} objetos y tiene ${objetos[k].length}.` }); objetos[k] = Array.from({ length: n }, (_, i) => objetos[k][i] || FABRICA.objetos[k][i]); }
  for (const k of ['logo', 'simbolo']) marca[k] = ruta(marca[k]);
  let t = 0; ORDEN.forEach((k, i) => { // más palabras que la pieza de fábrica = más tiempo; con menos se conserva el ritmo
    const id = String(i + 1).padStart(2, '0'), fuera = SOLO[look][k] || [], extra = palabras(frases(textos[k], fuera)) - palabras(frases(FABRICA.textos[k], fuera)), pide = Math.round((BASE[look][i] + .3 * Math.max(0, extra)) * 30) / 30, d = +propios[k] || pide;
    if (d < pide - .05) avisos.push({ nivel: 'aviso', escena: id, que: `Dura ${d} s y su texto pide ${pide.toFixed(1)} s: puede no alcanzar a leerse.` }); if (k === 'cierre' && d < 2.4) avisos.push({ nivel: 'error', escena: id, que: 'El cierre necesita al menos 2,4 s para quedarse quieto y leerse.' });
    tiempos[id] = { t: [+t.toFixed(4), +(t + d).toFixed(4)], clave: k, nota: NOTAS[look][i], textos: frases(textos[k], fuera).map(s => s.replaceAll('*', '')).filter(Boolean) }; t += d;
    if (k === 'golpe') { const w = palabras([textos.golpe.antes]); tiempos[id].cambio = Math.round(Math.min(d * .6, .95 + .3 * Math.max(0, w - 2)) * 30) / 30; }
  });
  if (t > 30.5) avisos.push({ nivel: 'aviso', escena: 'todas', que: `Dura ${t.toFixed(1)} s. Con más de 30 s baja la retención: acorta los textos.` });
  return { textos, objetos, marca, tiempos, avisos, ruta, tipografia: mezcla(J.tipografia || {}, FABRICA.tipografia)[look], tiempo: id => tiempos[id], dura: t, look };
}
