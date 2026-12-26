#!/usr/bin/env node
// Estudio: de pieza.json a la hoja, las variantes y el video. Windows, Linux y macOS. Las órdenes, con ejemplos: kit/estudio/LEEME.md
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { normaliza, estiloDe } from './escena/esquema.js'; import { ESTILOS } from './escena/estilos.js'; import { FORMATOS } from './escena/formato.js'; import { CATALOGO, OBJETOS } from './escena/catalogo.js'; import { preparaTomas } from './tomas.mjs'; import { rutaWeb, sirveTambien } from './exporta/sistema.mjs'; import { esPropia, abrePropia, letras, sacaHoja as hojaPropia } from './propias.mjs';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), RAIZ = path.resolve(AQUI, '../..'), PAGINA = 'kit/estudio/escena/pagina.html', VALOR = ['plantilla', 'estilos', 'estilo', 'tramo', 'formato', 'escenas', 'ancho', 't', 'variantes', 'calidad'];
const args = process.argv.slice(2), orden = args[0], op = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; }, libres = args.slice(1).filter((a, i, l) => !a.startsWith('--') && !VALOR.includes((l[i - 1] || '').replace(/^--/, ''))), T0 = Date.now(), seg = () => ((Date.now() - T0) / 1000).toFixed(1).replace('.', ',') + ' s', cm = v => v.toFixed(1).replace('.', ',');
const rel = f => path.relative(process.cwd(), f).split(path.sep).join('/') || '.', web = f => rutaWeb(f), lista = v => String(v).split(',').map(s => s.trim()).filter(Boolean);
class Mal extends Error {} const mal = m => { throw new Mal(m); };
const exporta = () => import('./exporta/index.mjs');
function abre(carpeta, o = {}) {
  if (!carpeta) mal(`Falta la carpeta de la pieza: node kit/estudio/estudio.mjs ${orden} proyectos/mi-video`); const dir = path.resolve(carpeta), f = path.join(dir, 'pieza.json'); if (!fs.existsSync(f)) mal(`No existe ${rel(f)}. Créala con:\n  node kit/estudio/estudio.mjs nueva ${carpeta}`);
  let j; try { j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { mal(`${rel(f)} está mal escrito: ${e.message}. Casi siempre es una coma o una comilla.`); } const r = normaliza(j, o), falta = []; const ve = (v, d) => { if (typeof v === 'string' && v && !/^(https?:|data:)/.test(v) && !fs.existsSync(path.join(dir, v))) falta.push({ donde: d, que: `no existe el archivo «${v}» en ${rel(dir)}.` }); }; ve(r.pieza?.marca?.logo, 'marca.logo'); r.pieza?.escenas?.forEach(e => { ve(e.archivo, `escena ${e.id}, archivo`); const b = (o, d) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) (k === 'imagen' || k === 'archivo') && typeof v === 'string' ? ve(v, `${d}.${k}`) : b(v, `${d}.${k}`); }; b(e.datos, `escena ${e.id}, datos`); });
  const E = [...r.errores, ...falta]; if (E.length) mal(`${rel(f)} tiene ${E.length} ${E.length > 1 ? 'cosas' : 'cosa'} por corregir:\n` + E.map(e => `  - ${e.donde}: ${e.que}`).join('\n')); preparaTomas(dir, r.pieza); return { dir, f, D: r.pieza, crudo: j, avisos: r.avisos, salida: path.join(dir, 'salida') };
}
/** Reserva un nombre con número nuevo. Nunca pisa. */
function libre(dir, nombre, ext) { fs.mkdirSync(dir, { recursive: true }); for (let i = 1; ; i++) { const f = path.join(dir, `${nombre}_v${i}${ext}`); if (!fs.existsSync(f)) return f; } }
function carpetaLibre(dir, nombre) { fs.mkdirSync(dir, { recursive: true }); for (let i = 1; ; i++) { const f = path.join(dir, `${nombre}_v${i}`); try { fs.mkdirSync(f); return f; } catch (e) { if (e.code !== 'EEXIST') throw e; } } }
const consulta = (P, o) => ({ pieza: web(P.f), ...o });
/** Una sola página: saca cada foto y, al final, la hoja armada con ellas. */
async function sacaHoja(P, nombre, q, H) {
  const { cuadros } = await exporta(), n = H.fotos.length, r = await cuadros(PAGINA, consulta(P, { ...q, hoja: JSON.stringify(H) }), [...H.fotos.map((_, i) => -i - 1), -1000], { tipo: 'image/jpeg' }), D = carpetaLibre(P.salida, nombre), f = D + '.jpg';
  H.fotos.forEach((p, i) => fs.writeFileSync(path.join(D, `${p.letra ? p.letra + '_' : ''}${String(p.t ?? p.i + 1).padStart(2, '0')}.jpg`), r[i].datos)); fs.writeFileSync(f, r[n].datos, { flag: 'wx' }); return { f, D };
}
const ORDENES = {
  nueva() {
    const c = libres[0] || mal('Di dónde: node kit/estudio/estudio.mjs nueva proyectos/mi-video [--plantilla nombre]'), hay = fs.readdirSync(path.join(AQUI, 'plantillas')).filter(d => fs.existsSync(path.join(AQUI, 'plantillas', d, 'pieza.json'))), n = op('plantilla', hay.includes('salon-de-belleza') ? 'salon-de-belleza' : hay[0]), dir = path.resolve(c); if (!hay.includes(n)) mal(`No hay plantilla «${n}». Hay: ${hay.join(', ')}.`); if (fs.existsSync(path.join(dir, 'pieza.json'))) mal(`${rel(dir)}/pieza.json ya existe y no se pisa. Usa otra carpeta.`);
    fs.mkdirSync(dir, { recursive: true }); for (const f of fs.readdirSync(path.join(AQUI, 'plantillas', n))) if (!['salida', 'referencia.jpg'].includes(f) && !fs.existsSync(path.join(dir, f))) fs.cpSync(path.join(AQUI, 'plantillas', n, f), path.join(dir, f), { recursive: true, force: false }); console.log(`✓ ${rel(dir)}/pieza.json, a partir de «${n}» (otras: ${hay.filter(h => h !== n).join(', ')}).\n  Cambia textos y datos, y mira la hoja:\n  node kit/estudio/estudio.mjs hoja "${rel(dir)}"`);
  },
  async revisa() {
    if (esPropia(libres[0])) return PROPIA.revisa();
    const P0 = abre(libres[0]), varios = (v, todos) => (v === 'todos' ? todos : lista(v)), es = varios(op('estilos', op('estilo', P0.D.estilo)), Object.keys(ESTILOS)), fs_ = varios(op('formato', P0.D.formato), Object.keys(FORMATOS)), { evaluar } = await exporta(), solo = es.length * fs_.length === 1; let malas = 0;
    for (const v of es) for (const formato of fs_) {
      const P = abre(libres[0], { estilo: estiloDe(v, P0.crudo), formato }), t0 = Date.now(); console.log(`${solo ? '' : '\n'}${P.D.titulo || path.basename(P.dir)} · ${P.D.estilo} · ${P.D.formato} · ${cm(P.D.dur)} s${solo ? '\n' : ''}`); if (solo) P.D.escenas.forEach(e => console.log(`  ${e.id}  ${cm(e.a)}–${cm(e.b)} s  ${e.tipo} ${e.composicion}  ${e.todos.join(' / ').replace(/[*=~]/g, '')}`));
      const A = [...P.avisos.map(a => ({ nivel: 'aviso', escena: a.donde, que: a.que })), ...await evaluar(PAGINA, consulta(P, { estilo: P.D.estilo, formato, escala: .5 }), 'pieza.revisa()')], e = A.filter(a => a.nivel === 'error').length; if (solo) console.log(''); A.forEach(a => console.log(`  ${a.nivel === 'error' ? '✗' : '·'} ${a.escena}: ${a.que}`)); malas += e;
      const tarda = cm((Date.now() - t0) / 1000) + ' s'; console.log(e ? `${solo ? '\n' : '  '}${e} por corregir. (${tarda})` : `${solo && A.length ? '\n' : solo ? '' : '  '}✓ Textos, tiempos, contraste y zona segura en orden${A.length ? `, con ${A.length} ${A.length > 1 ? 'avisos' : 'aviso'}` : ''}. (${tarda})`);
    }
    if (malas) process.exitCode = 1;
  },
  async hoja() {
    if (esPropia(libres[0])) return PROPIA.hoja();
    const P = abre(libres[0], { estilo: op('estilo'), formato: op('formato') }), D = P.D, F = FORMATOS[D.formato], n = D.escenas.length, an = F.W > F.H, cw = +op('ancho', an ? 620 : 400), fotos = op('t') ? lista(op('t')).map(t => ({ t: +t })) : D.escenas.map((_, i) => ({ i })), k = fotos.length, cols = an ? Math.min(k <= 4 ? 2 : 4, k) : k <= 7 ? k : Math.min(7, Math.ceil(k / 2));
    const { f, D: dir } = await sacaHoja(P, 'hoja', { estilo: D.estilo, formato: D.formato, escala: (cw * 1.2 / F.W).toFixed(4) }, { tipo: 'hoja', titulo: D.titulo || path.basename(P.dir), proposito: D.proposito, dato: `${D.tipo === 'generado' ? '100 % generado' : D.tipo === 'persona' ? 'con persona' : 'mixto'} · ${F.W}×${F.H} · ${cm(D.dur)} s · ${ESTILOS[D.estilo].nombre}`, cw, cols, fotos }); console.log(`✓ ${rel(f)}  (${n} escenas, ${seg()})\n  Cuadros sueltos: ${rel(dir)}/`); P.avisos.forEach(a => console.log(`  · ${a.donde}: ${a.que}`)); if (op('variantes')) await ORDENES.variantes(op('variantes')); // las dos hojas con un solo Chrome
  },
  async variantes(cuales = op('estilos')) {
    if (esPropia(libres[0])) return PROPIA.variantes(cuales); cuales ||= 'A,B,C';
    const P = abre(libres[0]), pide = lista(cuales), F0 = op('formato', P.D.formato), F = FORMATOS[F0] || mal(`«${F0}» no es un formato. Hay: ${Object.keys(FORMATOS).join(', ')}.`), n = P.D.escenas.length, cual = op('escenas') ? lista(op('escenas')).map(v => +v - 1) : [...new Set([0, Math.max(1, Math.round((n - 1) * .5)), n - 1])].filter(i => i >= 0 && i < n), cw = +op('ancho', F.W > F.H ? 560 : 400); if (cual.some(i => !P.D.escenas[i])) mal(`--escenas: la pieza tiene ${n} escenas.`);
    const filas = pide.map((v, j) => { const estilo = estiloDe(v, P.crudo); abre(libres[0], { estilo, formato: F0 }); return { letra: /^[A-Z]$/.test(v) ? v : String.fromCharCode(65 + j), estilo }; }), fotos = filas.flatMap((v, j) => cual.map(i => ({ i, j, letra: v.letra })));
    const { f } = await sacaHoja(P, 'variantes', { estilos: filas.map(v => v.estilo).join(','), formato: F0, escala: (cw * 1.2 / F.W).toFixed(4) }, { tipo: 'variantes', titulo: `${P.D.titulo || path.basename(P.dir)} · variantes`, dato: 'Elige una o combina', cw, columnas: cual.length, filas, fotos }); console.log(`✓ ${rel(f)}  (${filas.length} estilos, ${seg()})`);
  },
  borrador: () => video('borrador'), final: () => video('final'),
  async mide() { const { medir } = await exporta(); console.log(JSON.stringify(await medir(), null, 2)); },
  ayuda() { console.log('Órdenes: nueva, revisa, hoja, variantes, borrador, final, mide. Detalle: kit/estudio/LEEME.md\n  final --calidad maxima: de 4 a 5 veces más pesado, para archivar o volver a editar.\n\nEscenas:'); for (const [k, c] of Object.entries(CATALOGO)) console.log(`  ${k.padEnd(13)}${c.dice}\n${Object.entries(c.composiciones).map(([a, b]) => `      ${a}: ${b}`).join('\n')}\n      textos: ${c.textos}\n      datos: ${Object.entries(c.datos).map(([a, b]) => `${a} = ${b}`).join('; ')}`); console.log(`\nObjetos: ${OBJETOS.join(', ')}\n\nEstilos:`); for (const [k, e] of Object.entries(ESTILOS)) console.log(`  ${k.padEnd(13)}${e.dice}`); },
};
// Las mismas órdenes para una pieza con página propia (propias.mjs).
const propia = o => abrePropia(libres[0], o, mal), datoPropia = P => `${P.F.W}×${P.F.H} · variante ${P.estilo}`, PROPIA = {
  async revisa() {
    const P0 = propia(), { evaluar } = await exporta(), todos = (v, t) => (v === 'todos' ? t : lista(v)); let malas = 0;
    for (const estilo of todos(op('estilos', op('estilo', P0.estilo)), letras(P0.j))) for (const formato of todos(op('formato', P0.formato), P0.j.formatos || Object.keys(FORMATOS))) {
      const P = propia({ estilo, formato }), { A, E, dur } = await evaluar(P.pag, P.consulta({ escala: .5 }), '(async () => ({ A: await pieza.revisa(), E: pieza.escenas, dur: pieza.dur }))()'), e = A.filter(a => a.nivel === 'error').length; malas += e; console.log(`\n${P.j.titulo || path.basename(P.dir)} · ${datoPropia(P)} · ${cm(dur)} s\n`); E.forEach(x => console.log(`  ${x.id}  ${cm(x.a)}–${cm(x.b)} s  ${(x.textos || []).join(' / ').replace(/[*=~]/g, '')}`)); console.log('');
      if (dur > 30.05) A.push({ nivel: 'aviso', escena: 'todo', que: `dura ${cm(dur)} s y para Instagram se recomiendan 30 como máximo: acorta los textos.` }); A.forEach(a => console.log(`  ${a.nivel === 'error' ? '✗' : '·'} ${a.escena}: ${a.que}`)); console.log(e ? `\n${e} por corregir.` : `✓ La página no encontró errores${A.length ? `, con ${A.length} ${A.length > 1 ? 'avisos' : 'aviso'}` : ''}. (${seg()})`);
    }
    if (malas) process.exitCode = 1;
  },
  async hoja() {
    const P = propia({ estilo: op('estilo'), formato: op('formato') }), an = P.F.W > P.F.H, { f, D, n } = await hojaPropia([P], 'hoja', { tipo: 'hoja', cw: +op('ancho', an ? 620 : 400), t: op('t') && lista(op('t')).map(Number), cols: k => (an ? Math.min(k <= 4 ? 2 : 4, k) : k <= 7 ? k : Math.min(7, Math.ceil(k / 2))), dato: datoPropia(P) }, { carpetaLibre, ...await exporta() });
    console.log(`✓ ${rel(f)}  (${n} cuadros, ${seg()})\n  Cuadros sueltos: ${rel(D)}/`); if (op('variantes')) await PROPIA.variantes(op('variantes'));
  },
  async variantes(cuales) {
    const P0 = propia(), formato = op('formato'), Ps = (cuales ? lista(cuales) : letras(P0.j)).map(estilo => propia({ estilo, formato })), n = (await (await exporta()).evaluar(P0.pag, P0.consulta({ escala: .1 }), 'pieza.escenas.length')), cual = op('escenas') ? lista(op('escenas')).map(v => +v - 1) : [...new Set([0, Math.round((n - 1) * .35), Math.round((n - 1) * .7), n - 1])]; if (cual.some(i => !(i >= 0 && i < n))) mal(`--escenas: la pieza tiene ${n} escenas.`);
    const { f } = await hojaPropia(Ps, 'variantes', { tipo: 'variantes', cw: +op('ancho', Ps[0].F.W > Ps[0].F.H ? 560 : 400), cual, cols: k => k, dato: 'Elige una o combina' }, { carpetaLibre, ...await exporta() }); console.log(`✓ ${rel(f)}  (${Ps.length} variantes, ${seg()})`);
  },
};
async function video(modo) {
  if (!libres.length) mal(`Falta la carpeta: node kit/estudio/estudio.mjs ${modo} proyectos/mi-video`); const cal = op('calidad', 'final'), { exportar } = await exporta(), jobs = []; if (!['final', 'maxima'].includes(cal)) mal(`--calidad «${cal}» no vale. Usa final (liviano, para publicar) o maxima (de 4 a 5 veces más pesado, para archivar o volver a editar).`); if (cal === 'maxima' && modo !== 'final') mal('--calidad maxima es para final; un borrador siempre sale liviano.');
  for (const c of libres.filter(esPropia)) { const P0 = abrePropia(c, {}, mal); for (const formato of lista(op('formato', P0.formato))) for (const estilo of lista(op('estilos', op('estilo', P0.estilo)))) { const P = abrePropia(c, { estilo, formato }, mal), f = libre(P.salida, [modo === 'final' && cal === 'maxima' ? 'final_maxima' : modo, path.basename(P.dir), formato, estilo].join('_'), '.mp4'); if (!jobs.some(j => j.salida === f)) jobs.push({ pagina: P.pag, consulta: P.consulta({ escala: modo === 'borrador' ? 540 / Math.min(P.F.W, P.F.H) : 1, ...(modo === 'borrador' ? { pasadas: 4 } : {}) }), salida: f, calidad: modo === 'final' ? cal : modo, ...(op('tramo') ? { tramo: op('tramo') } : {}) }); } }
  for (const c of libres.filter(c => !esPropia(c))) { const P0 = abre(c); for (const fo of lista(op('formato', P0.D.formato))) for (const es of lista(op('estilos', op('estilo', P0.D.estilo)))) { const est = estiloDe(es, P0.crudo), P = abre(c, { estilo: est, formato: fo }), F = FORMATOS[fo], n = [modo === 'final' && cal === 'maxima' ? 'final_maxima' : modo, path.basename(P.dir), fo, est].join('_'); const f = libre(P.salida, n, '.mp4'); if (jobs.some(j => j.salida === f)) continue; jobs.push({ pagina: PAGINA, consulta: consulta(P, { estilo: est, formato: fo, escala: modo === 'borrador' ? 540 / Math.min(F.W, F.H) : 1, ...(modo === 'borrador' ? { pasadas: 2 } : {}) }), salida: f, calidad: modo === 'final' ? cal : modo, ...(op('tramo') ? { tramo: op('tramo') } : {}) }); } }
  const dice = r => r.forEach((x, i) => { if (x?.error || !x?.salida || x.ok === false) console.log(`✗ ${rel(jobs[i].salida)}: ${x?.error?.message || x?.error || 'no salió'}`); else console.log(`✓ ${rel(x.salida)}`); }); let r; try { r = await exportar(jobs); } catch (e) { if (!e.resultados) throw e; dice(e.resultados); mal(`Falló ${e.resultados.filter(x => x?.error || !x?.salida).length} de ${jobs.length}. Los demás quedaron guardados.\n${e.message}`); } dice([r].flat()); console.log(`Listo en ${seg()}.`);
}
try { if (!['nueva', 'mide', 'ayuda', undefined].includes(orden)) sirveTambien(libres); if (orden && !ORDENES[orden]) mal(`No existe la orden «${orden}». Hay: ${Object.keys(ORDENES).join(', ')}.`); await ORDENES[orden || 'ayuda'](); } catch (e) { console.error(`\n✗ ${e instanceof Mal || e.name === 'ErrorExporta' ? e.message : e.stack}`); process.exitCode = 1; }
finally { if (orden && !['nueva', 'ayuda'].includes(orden)) await (await exporta()).cerrar?.().catch(() => {}); }
