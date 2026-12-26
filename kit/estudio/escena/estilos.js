// Estilos: solo datos. Un estilo decide paleta, letras, luz, materiales, fondo y ritmo; las escenas no saben cuál les tocó.
// Para uno nuevo, copia un bloque y cambia los valores. `tonos` son cambios de color dentro de la misma pieza (campo «tono» de la escena).
import { legibleEn, tintaSobre, contraste, mez } from './color.js';
const K = '../../'; // desde kit/estudio/escena/
export const FUENTES = {
  Inter: [{ src: K + 'estilos/explicador-tarjetas/fuentes/inter-var.woff2', weight: '100 900' }],
  'Instrument Serif': [{ src: K + 'estilos/interfaz-ampliada/fuentes/instrument-serif-italic.woff2', style: 'italic' }, { src: K + 'estilos/interfaz-ampliada/fuentes/instrument-serif.woff2' }],
  Archivo: [{ src: K + 'estilos/editorial-suizo/fuentes/archivo-var.woff2', weight: '100 900', stretch: '62% 125%' }],
  Outfit: [{ src: K + 'estilos/isometrico/fuentes/outfit-var.woff2', weight: '100 900' }],
  Fraunces: [{ src: K + 'imagenes/fuentes/fraunces.woff2', weight: '100 900' }],
  Anton: [{ src: K + 'imagenes/fuentes/anton.woff2' }],
  Bricolage: [{ src: K + 'estilos/papel-recortado/fuentes/bricolage-var.woff2', weight: '200 800' }],
};
const F = (fam, peso, o = {}) => ({ fam, peso, esp: 0, inter: 1.06, escala: 1, ...o });
export const ESTILOS = {
  violeta: { serie: 0,
    nombre: 'Estudio claro', dice: 'Blanco con violeta y lima. Luz de estudio suave, letra grotesca con cursiva y tarjetas satinadas.',
    color: { fondo: '#ffffff', fondo2: '#ece6fb', tinta: '#130b22', principal: '#6411ff', acento: '#c6f81c', papel: '#ffffff', oscuro: '#1d1429', tercero: '#ff5c8a' },
    tonos: { vivo: { fondo: '#6411ff', fondo2: '#4303c4', tinta: '#ffffff', principal: '#ffffff', acento: '#c6f81c', papel: '#ffffff', letraAcento: '#d9ff5a' }, noche: { fondo: '#1c1230', fondo2: '#0d0719', tinta: '#ffffff', principal: '#8b4dff', acento: '#c6f81c', papel: '#ffffff', letraAcento: '#c6f81c' } },
    letra: { titulo: F('Inter', 700, { esp: -.055 }), acento: F('Instrument Serif', 400, { ital: 'italic', esp: -.03, escala: 1.24 }), apoyo: F('Inter', 600, { esp: -.035, inter: 1.14 }), cifra: F('Inter', 800, { esp: -.06 }) },
    texto: { modo: 'parejo', resalte: 'marcador', entra: 'sube', alinea: 'centro' },
    luz: { dir: [-7, 10, 11], clave: .62, blando: 3.6, colorClave: '#ffffff', colorSombra: '#b3a2e6', contra: [{ color: '#b79bff', fuerza: 1.5, pos: [9, 4, -5] }] },
    material: { rug: .42, barniz: .35, metal: 0, grosor: .34, radio: .36, filo: .12 }, fondo: { tipo: 'ciclorama', sep: 4 },
    ritmo: { entra: .55, paso: .07, rebote: .3, transicion: .42 }, transiciones: ['latigo', 'luz', 'sube'],
  },
  contraluz: { serie: 1,
    nombre: 'Contraluz', dice: 'Bermellón y turquesa. Un disco de luz detrás de un solo objeto enorme; letra ancha en mayúsculas.',
    color: { fondo: '#ffffff', fondo2: '#dff1ef', tinta: '#170d0b', principal: '#d4260c', acento: '#22dccb', papel: '#f3f3f1', oscuro: '#25282a', tercero: '#ffb800', letraAcento: '#b81c06' },
    tonos: { vivo: { fondo: '#25dccb', fondo2: '#a9f7ee', tinta: '#170d0b', principal: '#d4260c', acento: '#ffffff', papel: '#ffffff', letraAcento: '#8c1000' }, noche: { fondo: '#17201f', fondo2: '#070b0b', tinta: '#ffffff', principal: '#e8361b', acento: '#22dccb', papel: '#f3f3f1', letraAcento: '#37eadb' } },
    letra: { titulo: F('Archivo', 800, { ancho: 'expanded', esp: -.028, mayus: true, inter: 1.02 }), acento: F('Archivo', 800, { ancho: 'expanded', esp: -.028, mayus: true }), apoyo: F('Archivo', 650, { ancho: 'semi-expanded', esp: -.02, inter: 1.14 }), cifra: F('Archivo', 900, { ancho: 'expanded', esp: -.03 }) },
    texto: { modo: 'bloque', resalte: 'marcador', entra: 'golpe', alinea: 'centro' },
    luz: { dir: [-5, 11, 10], clave: .5, blando: 3.2, colorClave: '#ffffff', colorSombra: '#9bbdb9', contra: [{ color: '#22dccb', fuerza: 5, pos: [-9, 5, -7] }, { color: '#22dccb', fuerza: 5, pos: [9, 3, -7] }] },
    material: { rug: .3, barniz: .6, metal: 0, grosor: .7, radio: .34, filo: .1 }, fondo: { tipo: 'ciclorama', sep: 5, disco: true },
    ritmo: { entra: .5, paso: .05, rebote: .22, transicion: .5 }, transiciones: ['latigo', 'zoom', 'luz', 'sube'],
  },
  ventana: { serie: 0,
    nombre: 'Sol de ventana', dice: 'Amarillo y azul. El sol entra por una ventana y todo deja sombra larga en la pared; letra redonda y gruesa.',
    color: { fondo: '#ffc814', fondo2: '#ffae00', tinta: '#1d140a', principal: '#1b34f0', acento: '#ff3f6c', papel: '#fff8e6', oscuro: '#241a10', tercero: '#1fb567' },
    tonos: { vivo: { fondo: '#ff5a4e', fondo2: '#f23a4c', tinta: '#22100a', principal: '#1b34f0', acento: '#ffd21f', papel: '#fff8e6', letraAcento: '#22100a' }, noche: { fondo: '#2f3df0', fondo2: '#1d1fae', tinta: '#ffffff', principal: '#ffc814', acento: '#ff3f6c', papel: '#fff8e6', letraAcento: '#ffd84a' } },
    letra: { titulo: F('Outfit', 800, { esp: -.025, inter: 1.04 }), acento: F('Outfit', 800, { esp: -.025 }), apoyo: F('Outfit', 700, { esp: -.012, inter: 1.14 }), cifra: F('Outfit', 900, { esp: -.03 }) },
    texto: { modo: 'parejo', resalte: 'rotulo', entra: 'golpe', alinea: 'izq', sombra: 'dura' },
    luz: { dir: [-7, 9, 9], clave: .74, blando: .55, colorClave: '#fff1cf', colorSombra: '#e58a00', gobo: 'ventana', contra: [] },
    material: { rug: .55, barniz: .1, metal: 0, grosor: .3, radio: .34, filo: .06 }, fondo: { tipo: 'ciclorama', sep: 1.5 },
    ritmo: { entra: .6, paso: .08, rebote: .45, transicion: .4 }, transiciones: ['sube', 'latigo', 'zoom'],
  },
  punto: { serie: 2,
    nombre: 'Punto de luz', dice: 'Azul de noche. Un punto encendido recorre una conversación en relieve; las frases van en placas y la clave se enciende en ámbar.',
    color: { fondo: '#0a1a4f', fondo2: '#02040f', tinta: '#fff1da', principal: '#ffac26', acento: '#46a0ff', papel: '#0c1a44', oscuro: '#050a1f', tercero: '#ff6a3d' },
    tonos: { vivo: { fondo: '#16409c', fondo2: '#06123a', tinta: '#fff1da', principal: '#ffac26', acento: '#7cc0ff', papel: '#0c1a44' }, noche: { fondo: '#070d26', fondo2: '#010207', tinta: '#fff1da', principal: '#ffac26', acento: '#46a0ff', papel: '#0a1330' } },
    letra: { titulo: F('Archivo', 700, { ancho: 'semi-expanded', esp: -.02, inter: 1.08 }), acento: F('Archivo', 700, { ancho: 'semi-expanded', esp: -.02 }), apoyo: F('Archivo', 650, { esp: -.012, inter: 1.16 }), cifra: F('Archivo', 800, { ancho: 'expanded', esp: -.03 }) },
    texto: { modo: 'parejo', resalte: 'rotulo', entra: 'foco', alinea: 'izq', placas: true },
    luz: { dir: [-6, 9, 9], clave: .2, blando: 1.5, colorClave: '#8fb4ff', colorSombra: '#24428f', punto: '#ffc26b', contra: [{ color: '#2f6bff', fuerza: .7, pos: [-9, -3, 1] }] },
    material: { rug: .5, barniz: .2, metal: 0, grosor: .4, radio: .26, filo: 1.4 }, fondo: { tipo: 'relieve', sep: 3.2 },
    ritmo: { entra: .5, paso: .09, rebote: .2, transicion: .5 }, transiciones: ['apaga', 'luz', 'latigo'],
  },
  brasa: { serie: 1,
    nombre: 'Vidrio y brasa', dice: 'Casi negro con luz cálida. Placas de vidrio oscuro con el canto encendido y letra dorada, ancha y tranquila.',
    color: { fondo: '#3a1c07', fondo2: '#060303', tinta: '#ffeccb', principal: '#1f63e6', acento: '#ffb24a', papel: '#1a1620', oscuro: '#0c0a10', tercero: '#ff6a3d', letraAcento: '#ffbe66' },
    tonos: { vivo: { fondo: '#6b3409', fondo2: '#160a03', tinta: '#fff0d6', principal: '#1f63e6', acento: '#ffc163', papel: '#1a1620' }, noche: { fondo: '#101624', fondo2: '#030408', tinta: '#dfe7fb', principal: '#1f63e6', acento: '#9db8ff', papel: '#141722', gradiente: ['#f3f6ff', '#93a3c9'] } },
    letra: { titulo: F('Archivo', 520, { ancho: 'expanded', esp: -.015, inter: 1.12 }), acento: F('Archivo', 640, { ancho: 'expanded', esp: -.015 }), apoyo: F('Archivo', 600, { ancho: 'semi-expanded', esp: -.008, inter: 1.2 }), cifra: F('Archivo', 560, { ancho: 'expanded', esp: -.03 }) },
    texto: { modo: 'parejo', resalte: 'rotulo', entra: 'foco', alinea: 'izq', gradiente: ['#fff3d8', '#d99a4e'] },
    luz: { dir: [8, 7, 8], clave: .34, blando: 1.6, colorClave: '#ffd7a0', colorSombra: '#5a3a22', contra: [{ color: '#ff9a3c', fuerza: 7, pos: [9, 5, -4] }, { color: '#4468c8', fuerza: 1, pos: [-9, -2, -4] }] },
    material: { rug: .26, barniz: .8, metal: 0, grosor: .22, radio: .34, filo: 1.1, vidrio: true }, fondo: { tipo: 'ciclorama', sep: 5, brasa: true },
    ritmo: { entra: .7, paso: .1, rebote: .08, transicion: .6 }, transiciones: ['apaga', 'zoom', 'luz'],
  },
  fucsia: { serie: 2,
    nombre: 'Taquilla', dice: 'Fucsia, cobalto y amarillo sobre casi blanco. Letra enorme y apretada, tarjetas planas de color y cintas que barren.',
    color: { fondo: '#f5f5f3', fondo2: '#e4e4e4', tinta: '#0b0d1a', principal: '#e3008c', acento: '#1f35ff', papel: '#ffffff', oscuro: '#0b0d1a', tercero: '#ffe500' },
    tonos: { vivo: { fondo: '#e3008c', fondo2: '#a80068', tinta: '#ffffff', principal: '#ffe500', acento: '#1f35ff', papel: '#ffffff', letraAcento: '#ffe500' }, noche: { fondo: '#1d22c9', fondo2: '#0b0e66', tinta: '#ffffff', principal: '#e3008c', acento: '#ffe500', papel: '#ffffff', letraAcento: '#ffe500' } },
    letra: { titulo: F('Inter', 700, { esp: -.065, inter: .98 }), acento: F('Inter', 800, { esp: -.065 }), apoyo: F('Inter', 600, { esp: -.035, inter: 1.12 }), cifra: F('Inter', 800, { esp: -.07 }) },
    texto: { modo: 'bloque', resalte: 'rotulo', entra: 'sube', alinea: 'izq', trazo: true },
    luz: { dir: [-5, 10, 12], clave: .55, blando: 2.2, colorClave: '#ffffff', colorSombra: '#b3b3c6', contra: [{ color: '#ff7ad0', fuerza: 1.6, pos: [9, 3, -4] }] },
    material: { rug: .34, barniz: .3, metal: 0, grosor: .16, radio: .3, filo: .08 }, fondo: { tipo: 'ciclorama', sep: 3 },
    ritmo: { entra: .45, paso: .05, rebote: .35, transicion: .44 }, transiciones: ['cinta', 'zoom', 'latigo'],
  },
  papel: { serie: 0,
    nombre: 'Papel al sol', dice: 'Turquesa, frambuesa y limón. Hojas de papel superpuestas con sombra de palma; mayúsculas altas y apretadas.',
    color: { fondo: '#14b8a8', fondo2: '#0b9a90', tinta: '#0f2f2d', principal: '#d61c68', acento: '#ffdf1f', papel: '#fbfdfb', oscuro: '#123b39', tercero: '#ff7a2f' },
    tonos: { vivo: { fondo: '#ffd81a', fondo2: '#ffc000', tinta: '#1d2321', principal: '#d61c68', acento: '#14b8a8', papel: '#fffdf4' }, noche: { fondo: '#b3134f', fondo2: '#860a3a', tinta: '#ffffff', principal: '#ffdf1f', acento: '#14b8a8', papel: '#fffdf4', letraAcento: '#ffdf1f' } },
    letra: { titulo: F('Anton', 400, { esp: -.004, mayus: true, inter: 1.12 }), acento: F('Anton', 400, { esp: -.004, mayus: true }), apoyo: F('Bricolage', 700, { esp: -.02, inter: 1.12 }), cifra: F('Anton', 400, { esp: -.01 }) },
    texto: { modo: 'bloque', resalte: 'rotulo', entra: 'golpe', alinea: 'izq', hoja: true },
    luz: { dir: [-6, 9, 9], clave: .66, blando: .8, colorClave: '#fffbe8', colorSombra: '#077a72', gobo: 'palma', contra: [] },
    material: { rug: .85, barniz: 0, metal: 0, grosor: .05, radio: .03, filo: .03 }, fondo: { tipo: 'ciclorama', sep: 1.1 },
    ritmo: { entra: .5, paso: .07, rebote: .4, transicion: .42 }, transiciones: ['hoja', 'latigo', 'sube'],
  },
};
/** Estilo listo para dibujar: aplica el tono, los colores de la marca y calcula tintas que siempre se leen. */
export function tema(id, { tono, marca } = {}) {
  const b = ESTILOS[id], c = { ...b.color, ...(tono && tono !== 'base' ? b.tonos[tono] : {}) };
  if (marca?.principal && (!tono || tono === 'base')) c.principal = marca.principal; if (marca?.acento && (!tono || tono === 'base')) c.acento = marca.acento;
  if (marca?.principal && tono === 'vivo') { c.fondo = marca.principal; c.tinta = tintaSobre(c.fondo); c.fondo2 = mez(marca.principal, c.tinta === '#ffffff' ? '#000000' : '#ffffff', .24); if (contraste(c.principal, c.fondo) < 1.6) c.principal = c.papel; }
  for (const k of ['principal', 'acento', 'papel', 'oscuro', 'tercero']) c['sobre_' + k] = tintaSobre(c[k], [b.color.tinta, '#ffffff', c.tinta, '#0c0a12']);
  c.tinta = legibleEn(c.tinta, [c.fondo, c.fondo2], 7); c.letraAcento = legibleEn(c.letraAcento || c.principal, [c.fondo, c.fondo2], 4.7);
  const sombra = c === b.color || !tono || tono === 'base' ? b.luz.colorSombra : mez(c.fondo2, '#000000', .3); return { ...b, id, sombra, tono: tono || 'base', color: c, texto: { ...b.texto, gradiente: c.gradiente || b.texto.gradiente } };
}
/** Pone en un estilo las letras que pide la pieza: `roles` = { titulo: { familia, peso, cursiva }, apoyo, datos, acento }. Lo que no se diga queda como lo trae el estilo. */
export function conLetras(T, roles, puesta) {
  if (!roles || !Object.keys(roles).length) return T; const b = T.letra, pon = (L, r) => (r ? { ...L, fam: puesta(r.familia), peso: r.peso || L.peso, esp: L.esp * .4, escala: 1, ital: r.cursiva ? 'italic' : undefined, propia: r.familia, pedido: !!r.peso } : L), sigue = L => L.fam === b.titulo.fam;
  return { ...T, id: T.id, letra: { titulo: pon(b.titulo, roles.titulo), acento: pon(b.acento, roles.acento || sigue(b.acento) && roles.titulo), apoyo: pon(b.apoyo, roles.apoyo), cifra: pon(b.cifra, roles.datos) } };
}
const cargadas = {};
/** Carga las letras del kit: solo las familias de `usa`, y cada una una vez. Solo en la página. */
export function cargaLetras(usa = Object.keys(FUENTES)) {
  return Promise.all(Object.entries(FUENTES).filter(([n]) => usa.includes(n)).map(([fam, l]) => cargadas[fam] ||= Promise.all(l.map(async ({ src, ...d }) => { const f = new FontFace(fam, `url(${new URL(src, import.meta.url)})`, d); document.fonts.add(await f.load()); }))));
}
