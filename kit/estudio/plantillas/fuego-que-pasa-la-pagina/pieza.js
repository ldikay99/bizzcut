// ENTRADA. Lee pieza.json, carga lo que nombra y cumple el acuerdo del estudio (kit/estudio/CONTRATO.md). Todo lo que se cambia está en pieza.json.
import { W, H, lienzo } from './modulos/base.js'; import { cargaLetras, faltan } from './modulos/letra.js'; import { imagen, logo } from '/kit/estudio/escena/recursos.js';
const arg = new URLSearchParams(location.search), esObjeto = o => o && typeof o === 'object' && !Array.isArray(o);
/** Pone `b` encima de `a`, campo por campo. Las listas se reemplazan enteras. */
const junta = (a, b) => { const r = { ...a }; for (const k in b || {}) r[k] = esObjeto(b[k]) && esObjeto(a?.[k]) ? junta(a[k], b[k]) : b[k]; return r; };
const sitio = new URL(arg.get('pieza') || 'pieza.json', location.href), ruta = a => new URL(a, sitio).href;
const leido = await fetch(sitio); if (!leido.ok) throw new Error(`No encontré los datos en «${decodeURI(sitio.pathname)}».`);
let D; try { D = JSON.parse((await leido.text()).replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`pieza.json tiene un error de escritura: ${e.message}`); }
const estilo = arg.get('estilo') || D.estilo || 'B', formato = arg.get('formato') || D.formato || '9x16', escala = Math.min(1, Math.max(.1, +(arg.get('escala') || 1)));
if (!D.estilos?.[estilo]) throw new Error(`No hay un estilo «${estilo}». Los que hay: ${Object.keys(D.estilos || {}).join(', ')}.`);
if (formato !== '9x16') throw new Error(`Esta plantilla solo está compuesta en vertical (9x16); pediste «${formato}».`);
D = junta(D, D.estilos[estilo].cambia);
for (const [c, n] of [['clientes', 8]]) if (!Array.isArray(D[c]) || D[c].length < n) throw new Error(`«${c}» necesita ${n} fichas.`);
const abre = async (f, a) => { if (!a) return null; try { return await f(ruta(a)); } catch { faltan.push(a); return null; } };
await cargaLetras(D.tipografia, ruta);
D.img = { logo: await abre(logo, D.negocio.logo), simbolo: await abre(logo, D.negocio.simbolo), foto: await abre(imagen, D.pantallas.respuesta.foto) };
const { creaPelicula, VALIDOS } = await import('./modulos/pelicula.js'); if (!VALIDOS.includes(estilo)) throw new Error(`El estilo se llama A, B o C; «${estilo}» no existe.`);
const F = creaPelicula(D, estilo), grande = lienzo(), k = grande.getContext('2d'), sale = escala === 1 ? grande : lienzo(Math.round(W * escala / 2) * 2, Math.round(H * escala / 2) * 2), s = sale.getContext('2d'); s.imageSmoothingQuality = 'high';
document.body.append(sale);
window.pieza = {
  ancho: sale.width, alto: sale.height, fps: 30, dur: F.T.fin / 30, lienzo: sale, escenas: F.escenas, async listo() {},
  dibuja(t) { F.dibuja(k, t * 30); if (sale !== grande) s.drawImage(grande, 0, 0, sale.width, sale.height); },
  async revisa() { const { revisa } = await import('./modulos/revisa.js'); return revisa(D, F, estilo); }
};
