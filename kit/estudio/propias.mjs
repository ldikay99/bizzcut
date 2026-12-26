// Piezas con página propia: su pieza.json trae "pagina" y el dibujo viene en la misma carpeta. Se manejan con las mismas órdenes; lo que cambia es que los datos los entiende la página, no el motor de escenas.
import fs from 'node:fs'; import path from 'node:path';
import { FORMATOS } from './escena/formato.js'; import { preparaTomas } from './tomas.mjs'; import { rutaWeb } from './exporta/sistema.mjs'; import { enIdioma, avisoVoz, paraPagina } from './idiomas.mjs';
const MONTAJE = 'kit/estudio/escena/montaje.html', FPS = 30, ESCENAS = 'pieza.escenas.map(e => ({ t: e.foto ?? e.a + (e.b - e.a) * .75, id: e.id, a: e.a, b: e.b, nota: e.nota || e.nombre || "" }))';
const lee = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
export const esPropia = carpeta => { try { return !!lee(path.join(path.resolve(carpeta), 'pieza.json')).pagina; } catch { return false; } };
/** Las variantes que tiene: «variantes» es una lista de nombres, o un objeto con lo que cambia en cada letra (la A es la base). */
export const letras = j => (Array.isArray(j.variantes) ? j.variantes.map(String) : [...new Set(['A', ...Object.keys(j.variantes || {})])]);
const letra = i => String.fromCharCode(65 + i);
export function abrePropia(carpeta, { estilo, formato, idioma, tolera } = {}, mal) {
  const dir = path.resolve(carpeta), f = path.join(dir, 'pieza.json'), j = lee(f), pag = path.join(dir, j.pagina), hay = letras(j), F = j.formatos || Object.keys(FORMATOS), pide = estilo || j.estilo || hay[0], es = hay.includes(pide) ? pide : hay[/^[A-Z]$/.test(pide) ? pide.charCodeAt(0) - 65 : -1] ?? pide, fo = formato || j.formato || '9x16';
  if (!fs.existsSync(pag)) mal(`No existe la página «${j.pagina}» que pide pieza.json. Está en la plantilla: copia la carpeta completa.`); if (!hay.includes(es)) mal(`«${es}» no es una variante de esta pieza. Hay: ${hay.join(', ')}.`); if (!F.includes(fo)) mal(`Esta pieza no tiene el formato «${fo}». Hay: ${F.join(', ')}.`);
  preparaTomas(dir, { fps: FPS, escenas: [{ datos: j }] }, v => !/\.webm$/i.test(v)); // un .webm puede traer transparencia y el JPEG la pierde: ese lo lee la página
  const I = enIdioma(dir, j, idioma, mal, { tolera }), P = { dir, f, pag, j, I, idioma: I.id, avisos: [...(I.avisos || []), ...avisoVoz(j, I.id)], estilo: es, formato: fo, F: FORMATOS[fo], salida: path.join(dir, 'salida'), consulta: async o => ({ pieza: rutaWeb(f), estilo: es, formato: fo, ...await paraPagina(P, undefined, mal), ...o }) }; return P;
}
const guarda = (D, n, r) => { const f = path.join(D, n); fs.writeFileSync(f, r.datos); return rutaWeb(f); }, corta = s => String(s).replace(/\s+/g, ' ');
/** Pide los cuadros de cada variante, los guarda y arma la hoja con ellos. `cual`: qué escenas (todas si falta); `t`: segundos sueltos. */
export async function sacaHoja(Ps, nombre, { cw, cual, t, tipo, cols, dato }, { carpetaLibre, cuadros }) {
  const P0 = Ps[0], D = carpetaLibre(P0.salida, nombre), imagenes = [], N = []; let escenas;
  for (const P of Ps) { const r = await cuadros(P.pag, await P.consulta({ escala: (cw * 1.2 / P.F.W).toFixed(4) }), t ? `(E => ${JSON.stringify(t)}.map(t => ({ ...(E.find(e => t < e.b) || E.at(-1)), t })))(${ESCENAS})` : cual ? `(E => ${JSON.stringify(cual)}.map(i => E[i]).filter(Boolean))(${ESCENAS})` : ESCENAS, { tipo: 'image/jpeg' }); escenas ||= r.map(({ id, a, b, nota }) => ({ id, a, b, nota: corta(nota) })); N.push(r.length); r.forEach(c => imagenes.push(guarda(D, `${Ps.length > 1 ? P.estilo + '_' : ''}${t ? c.t : c.id}.jpg`, c))); }
  const n = N[0], H = { tipo, titulo: P0.j.titulo || path.basename(P0.dir), proposito: P0.j.proposito, dato, cw, cols: cols(n), columnas: n, filas: Ps.map(P => ({ letra: P.estilo.length > 1 ? letra(letras(P.j).indexOf(P.estilo)) : P.estilo, nombre: P.estilo.length > 1 ? P.estilo : `Variante ${P.estilo}`, valor: P.estilo, dice: P.j.variantes?.[P.estilo]?.dice || '' })), fotos: escenas.map((_, i) => (t ? { t: t[i] } : { i })), escenas, imagenes };
  const [r] = await cuadros(MONTAJE, { hoja: JSON.stringify(H) }, [0], { tipo: 'image/jpeg' }); fs.writeFileSync(D + '.jpg', r.datos, { flag: 'wx' }); return { f: D + '.jpg', D, n };
}
