#!/usr/bin/env node
// Cine de producto: un reel cinematográfico a partir de UN archivo, proyectos/<p>/pieza.json. Windows, Linux y macOS.
//   node kit/estilos/cine-producto/cine.mjs <orden> proyectos/<p> [opciones]
// Órdenes, en el orden en que se usan:
//   nueva     crea la carpeta y copia un ejemplo:  --como clinica | hamburguesa | casa
//   revisa    lee pieza.json, avisa de lo que está mal y escribe el guion con sus tiempos (salida/guion.md)
//   fotos     fotogramas clave (storyboard):  [--t 0.5,3,8] [--ancho 540]
//   mide      cuánto va a tardar el video, medido en fotogramas de verdad
//   borrador  video chico, mudo:  [--tramo 0-6] [--version v2b] [--sonido, solo si lo piden]
//   sonido    solo la mezcla:  [--video borrador_2] se la pone a un video ya hecho, sin repetir la imagen
//   siseo     mide si un video o audio suena a estática:  siseo <archivo>
//   final     1080×1920 a 30 fps, mudo:  [--sonido, solo si lo piden].  «etapas»: --rapido calcula más chico y amplía
//   instala   blender (formato «etapas») | sonido (banco de efectos). Una sola vez
// Nunca pisa nada. Cada video completo queda además en proyectos/<p>/versiones/v1, v2, v3… con la fuente y el motor que usó.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { spawnSync, spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { guion, FPS } from './motor/guion.js';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), RAIZ = (() => { let d = AQUI; while (!fs.existsSync(path.join(d, 'kit/herramientas/render.js')) && path.dirname(d) !== d) d = path.dirname(d); return d; })(), HER = path.join(RAIZ, 'kit/herramientas'), WIN = process.platform === 'win32';
const [orden, P1] = process.argv.slice(2), P0 = P1 && !/[\\/.]/.test(P1) && orden !== 'instala' && !fs.existsSync(P1) ? 'proyectos/' + P1 : P1, op = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const mal = m => { console.error('\n✗ ' + m); process.exit(1); }, rel = f => path.relative(RAIZ, f).split(path.sep).join('/'), cm = (v, n = 1) => v.toFixed(n).replace('.', ',');
const corre = (x, a, o = {}) => { const r = spawnSync(x, a, { stdio: 'inherit', cwd: RAIZ, ...o, env: { ...process.env, PYTHONIOENCODING: 'utf-8', ...o.env } }); if (r.error) mal(`No pude ejecutar «${x}»: ${r.error.message}`); if (r.status) mal(`Falló ${path.basename(x)} (código ${r.status}). El motivo está arriba.`); return r; };
const enVenv = d => path.join(d, WIN ? 'Scripts/python.exe' : 'bin/python'), primero = l => l.find(f => f && fs.existsSync(f));
const BLENDER = path.join(RAIZ, 'kit/estilos/objeto-render/.venv'), CACHE = path.join(os.homedir(), '.cache/bizzcut'), BANCO = process.env.BANCO || path.join(CACHE, 'banco');
const pyBlender = () => primero([process.env.PY_BLENDER, enVenv(BLENDER)]) || mal('Falta Blender para el formato «etapas». Instálalo una vez (unos 900 MB):\n  node kit/estilos/cine-producto/cine.mjs instala blender');
const pySonido = () => primero([process.env.PY_SONIDO, enVenv(path.join(RAIZ, '.venv')), enVenv(path.join(CACHE, 'sonido'))]);

// ---------- leer y comprobar pieza.json ----------
function abrir() {
  if (!P0) mal('Falta la carpeta del proyecto: node kit/estilos/cine-producto/cine.mjs ' + orden + ' proyectos/<p>');
  const dir = path.resolve(P0), f = path.join(dir, 'pieza.json'); if (!fs.existsSync(f)) mal(`No existe ${rel(f)}. Créala con:\n  node kit/estilos/cine-producto/cine.mjs nueva ${P0}`);
  let c; try { c = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { mal(`pieza.json está mal escrito: ${e.message}. Casi siempre es una coma o una comilla.`); }
  const E = [], A = [], hay = (r, q) => { if (r && !r.startsWith('icono:') && !fs.existsSync(path.join(dir, r))) E.push(`${q}: no existe el archivo «${r}»`); if (r?.startsWith('icono:') && !fs.existsSync(path.join(AQUI, 'iconos', r.slice(6) + '.svg'))) E.push(`${q}: no hay icono «${r.slice(6)}». Lista: kit/estilos/cine-producto/iconos/`); };
  if (!['caidas', 'etapas'].includes(c.formato)) E.push('formato: tiene que ser «caidas» (varios problemas, una solución) o «etapas» (se construye solo)');
  if (!c.marca?.nombre) E.push('marca.nombre: falta'); if (!/^#[0-9a-f]{6}$/i.test(c.marca?.color || '')) E.push('marca.color: escribe un color como "#12a594"');
  if (!c.textos?.inicio?.length) E.push('textos.inicio: falta el gancho'); if (!c.textos?.accion?.length) E.push('textos.accion: falta la llamada a la acción'); if (!c.textos?.cierre?.length) E.push('textos.cierre: falta la frase del final');
  if (c.formato === 'caidas') {
    if (!(c.objetos?.length >= 2 && c.objetos.length <= 4)) E.push('objetos: van de 2 a 4'); hay(c.marca?.logo, 'marca.logo'); if (!c.marca?.logo) E.push('marca.logo: pon el archivo del logo (marca/logo.png) o un icono («icono:cafe»)');
    (c.objetos || []).forEach((o, i) => { if (!o.palabra) E.push(`objetos[${i + 1}]: falta la palabra`); if (!o.dibujo) E.push(`objetos[${i + 1}]: falta el dibujo`); hay(o.dibujo, `objetos[${i + 1}]`); if (String(o.palabra).trim().split(/\s+/).length > 2) A.push(`«${o.palabra}»: está 0,4 s en pantalla. Déjala en una palabra.`); });
    if (!c.tomas?.length) E.push('tomas: falta mostrar la solución (imagen, video o lista)');
    (c.tomas || []).forEach((m, i) => { const q = `tomas[${i + 1}]`; if (['imagen', 'video', 'lista'].filter(k => m[k]).length !== 1) E.push(`${q}: lleva una sola cosa: imagen, video o lista`); hay(m.imagen, q); hay(m.video, q); if (m.lista && !(m.lista.filas?.length && m.lista.filas.length <= 5)) E.push(`${q}.lista: de 1 a 5 filas`); }); hay(c.hoja?.imagen, 'hoja.imagen');
    const q = c.maqueta, listas = fs.readdirSync(path.join(AQUI, 'maquetas')).map(f => f.replace('.json', '')); if (!q) A.push(`Falta «maqueta»: el final queda con el bloque solo. Pon ${listas.map(l => `"${l}"`).join(' o ')}, tus piezas o un modelo .glb.`); else if (typeof q === 'string' ? !listas.includes(q) : !(q.modelo || q.piezas?.length)) E.push(`maqueta: usa ${listas.map(l => `"${l}"`).join(', ')}, { "piezas": […] } o { "modelo": "marca/x.glb" }`); hay(q?.modelo, 'maqueta.modelo');
  } else if (c.formato === 'etapas') { if (!(c.etapas?.length >= 2)) E.push('etapas: pon al menos 2'); (c.etapas || []).forEach((e, i) => { if (!e.piezas?.length) E.push(`etapas[${i + 1}]: no tiene piezas`); (e.piezas || []).forEach((p, j) => { if (p.modelo) hay(p.modelo, `etapas[${i + 1}].piezas[${j + 1}]`); }); }); }
  if (E.length) mal(`pieza.json tiene ${E.length} ${E.length > 1 ? 'cosas' : 'cosa'} por corregir:\n  - ` + E.join('\n  - '));
  const T = path.join(dir, 'salida/_trabajo'); fs.mkdirSync(T, { recursive: true }); const g = guion(c);
  if (g.dur > 32) A.push(`Dura ${cm(g.dur)} s. Por encima de 30 s mucha gente se va: quita una toma o una etapa.`); if (/[?¿]/.test(c.textos.accion.join(''))) A.push('La llamada a la acción es una pregunta: di qué hacer.'); if (!c.aviso && /ejemplo|demo/i.test(c.marca.nombre)) A.push('Parece un negocio de ejemplo y no hay «aviso» que lo diga.');
  return { dir, c, g, A, T, S: path.join(dir, 'salida') };
}
const siguiente = (S, n, ext) => { let i = 1; while (fs.existsSync(path.join(S, `${n}_${i}.${ext}`))) i++; return path.join(S, `${n}_${i}.${ext}`); };

// ---------- versiones: cada video completo, con número nuevo y junto a su fuente ----------
const enVersion = d => path.basename(path.dirname(d)) === 'versiones';      // repetir una versión guardada no crea otra dentro
const libre = V => 'v' + (1 + Math.max(0, ...(fs.existsSync(V) ? fs.readdirSync(V) : []).map(f => +(/^v(\d+)/.exec(f)?.[1] || 0))));
function pideVersion(x) { const n = op('version'); if (n === undefined) return; if (!/^v\d+[a-z]?$/.test(n)) mal('--version: escribe v2, v2b, v3…'); if (fs.existsSync(path.join(x.dir, 'versiones', n))) mal(`La versión ${n} ya existe y no se reemplaza. Usa otra, o quita --version y toma la siguiente libre.`); return n; }
/** La fuente se copia al EMPEZAR: si alguien cambia pieza.json mientras se calcula, la versión guarda lo que de verdad se ve. */
function guardaFuente(x) {
  const F = path.join(x.T, `fuente_${Date.now()}`); fs.mkdirSync(F, { recursive: true }); fs.copyFileSync(path.join(x.dir, 'pieza.json'), path.join(F, 'pieza.json')); const m = path.join(x.dir, 'marca'); if (fs.existsSync(m)) fs.cpSync(m, path.join(F, 'marca'), { recursive: true });
  fs.cpSync(AQUI, path.join(F, 'motor-usado'), { recursive: true, filter: f => !/__pycache__|[\\/]ejemplos$|referencia\w*\.jpg$|LEEME\.md$/.test(path.relative(AQUI, f) ? f : "") }); return F;
}
function guardaVersion(x, F, out, tipo, pedida) {
  const V = path.join(x.dir, 'versiones'); fs.mkdirSync(V, { recursive: true }); let n = pedida || libre(V);
  for (;;) { try { fs.mkdirSync(path.join(V, n)); break; } catch (e) { if (e.code !== 'EEXIST') throw e; n = libre(V); } }
  const D = path.join(V, n), r = rel(D); fs.cpSync(F, D, { recursive: true }); fs.rmSync(F, { recursive: true, force: true });
  for (const e of ['mp4', 'wav', 'md']) { const f = out.replace(/mp4$/, e); if (fs.existsSync(f)) fs.copyFileSync(f, path.join(D, `${n}.${e}`)); }
  fs.writeFileSync(path.join(D, 'LEEME.md'), `# ${x.c.marca.nombre} · ${n}\n\n${tipo === 'final' ? 'Final 1080×1920' : 'Borrador'} de ${cm(x.g.dur)} s, del ${new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}. **No se edita ni se borra:** los cambios van en una versión nueva.\n\n- Video: \`${n}.mp4\`. Lista de sonidos: \`${n}.md\`.\n- Fuente: \`pieza.json\`, \`marca/\` y \`motor-usado/\` (el estilo tal como estaba ese día).\n\n**Volver a sacarla igual:** \`node ${r}/motor-usado/cine.mjs ${tipo} ${r}\` (queda en \`${r}/salida/\`).\n\n**Seguir desde aquí:** guarda aparte el \`pieza.json\` actual, copia el de esta carpeta (y \`marca/\`) a \`${rel(x.dir)}/\` y cambia lo que haga falta. El siguiente video toma un número nuevo.\n`);
  return D;
}

// ---------- página ----------
function pagina(x, tipo, W, inst) {
  const K = path.relative(x.T, AQUI).split(path.sep).join('/'), H = Math.round(W * 16 / 9 / 2) * 2, f = `${tipo}_${W}_${inst}.html`; x.c.formato === 'caidas' && preparaTomas(x);
  fs.writeFileSync(path.join(x.T, f), `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${x.c.marca.nombre}</title><link rel="stylesheet" href="${K}/motor/cine.css"><script type="importmap">{"imports":{"three":"${K}/vendor/three/three.module.js"}}</script></head>
<body class="${tipo}"><div id="v" style="width:${W}px;height:${H}px" data-composition-id="v" data-width="${W}" data-height="${H}" data-duration="${x.g.dur.toFixed(4)}" data-pieza="../../pieza.json" data-instantes="${inst}"><div id="e"><div id="sombra"></div><div id="textos"></div></div></div>
<script type="module" src="${K}/motor/${tipo}.js"></script></body></html>`); return f;
}
/** Los videos de las tomas se vuelven fotogramas a 1080×1920 (recorte centrado). Solo se repite si cambió algo. */
function preparaTomas(x) {
  if (x.listo) return; x.listo = true;
  const tomas = x.g.tomas.map(({ a, b, ...m }) => { delete m.i; if (!m.video) return m; const n = Math.ceil((b - a + .5) * FPS), v = path.join(x.dir, m.video), firma = `${m.video}|${fs.statSync(v).mtimeMs}|${m.desde || 0}|${n}`, d = `toma_${Buffer.from(firma).toString('hex').slice(-24)}`, D = path.join(x.T, d);
    if (!fs.existsSync(path.join(D, 'listo.txt'))) { fs.mkdirSync(D, { recursive: true }); corre('ffmpeg', ['-v', 'error', '-y', '-ss', String(m.desde || 0), '-i', v, '-frames:v', String(n), '-vf', 'fps=30,scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920', '-q:v', '3', path.join(D, 'f_%04d.jpg')]); fs.writeFileSync(path.join(D, 'listo.txt'), firma); }
    const hay = fs.readdirSync(D).filter(f => f.endsWith('.jpg')).length; if (hay < n - 16) x.A.push(`«${m.video}» solo da ${cm(hay / 30)} s desde el segundo ${m.desde || 0} y la toma dura ${cm(b - a)} s: se queda quieta al final.`); return { ...m, carpeta: `salida/_trabajo/${d}`, n: hay }; });
  fs.writeFileSync(path.join(x.T, 'pieza_lista.json'), JSON.stringify({ tomas }));
}
/** render.js del kit, por turnos donde existe flock (Linux). En Windows y macOS va directo. Con la máquina cargada, Chrome a veces no abre: si falla en los primeros minutos se repite una vez. */
function render(tipo, args) {
  const a = [path.join(HER, 'render.js'), ...args], turno = !WIN && !spawnSync('flock', ['--version']).error && !spawnSync('ionice', ['--version']).error, [x, l] = turno ? ['bash', [path.join(HER, 'turno.sh'), tipo, process.execPath, ...a]] : [process.execPath, a], env = { ESPERA: '120' }, t = Date.now();
  const r = spawnSync(x, l, { stdio: 'inherit', cwd: RAIZ, env: { ...process.env, ...env } }); if (r.status === 0) return r; if (Date.now() - t < 240000) console.log('  No abrió bien. Lo intento otra vez…'); else mal('El render se cortó a la mitad. El motivo está arriba.'); return corre(x, l, { env });
}
const RAPIDO = [720, 20];       // ancho y muestras de «final --rapido» en «etapas»: se amplía a 1080 al montar
const BORRADOR = [360, 8];      // ancho e instantes por fotograma del borrador de «caidas»
const GPU = process.argv.includes('--cpu') ? ['--cpu'] : [];
async function medirTextos(x) {   // abre los textos en Chrome y dice cuáles no caben
  const req = createRequire(path.join(HER, 'package.json')); let pp; try { pp = req('puppeteer-core'); } catch { mal('Falta instalar el kit: (cd kit/herramientas && npm install)'); }
  const chrome = primero([process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) || mal('No encuentro Chrome. Instálalo o indica la ruta con CHROME=…');
  const http = await import('node:http'), M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }, s = http.createServer((q, r) => { const f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(RAIZ + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': M[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); const b = await pp.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
  try { const p = await b.newPage(), err = []; p.on('pageerror', e => err.push(e.message)); await p.goto(`http://127.0.0.1:${s.address().port}/${rel(path.join(x.T, pagina(x, 'capa', 1080, 1)))}`); await p.waitForFunction(() => window.__timelines?.v, { timeout: 60000 }).catch(() => mal('La página de textos no abrió: ' + err.join(' · '))); x.A.push(...await p.evaluate(() => window.__avisos)); } finally { await b.close(); s.close(); }
}

// ---------- guion en tabla ----------
function escribeGuion(x) {
  const f = path.join(x.S, 'guion.md'), g = x.g, L = [`# Guion · ${x.c.marca.nombre}`, '', `${cm(g.dur)} s · ${x.c.formato} · hecho por \`cine.mjs revisa\` desde \`pieza.json\` (no se edita aquí)`, '', '| Segundo | Se lee | Se ve |', '|---|---|---|'], ve = [];
  if (x.c.formato === 'caidas') { g.K.golpes.forEach((t, i) => ve.push([t, `cae «${x.c.objetos[i].palabra}»`])); g.tomas.forEach(m => ve.push([m.a, m.imagen || m.video || `lista: ${m.lista.titulo || m.lista.filas[0][1]}`])); ve.push([g.K.lampara, 'se apaga la lámpara; la luz dibuja la pantalla'], [g.K.vuelve, 'vuelve la lámpara: misma mesa, ya vacía'], [g.K.unico, 'cae el bloque de la marca y la hoja se enciende']); if (g.K.sube) ve.push([g.K.sube, 'el resultado se levanta como maqueta y enciende sus luces']); } else { g.piezas.forEach(p => ve.push([p.t1, `${p.nombre || p.forma}: ${p.entra}`])); ve.push([g.K.cierre, 'el objeto terminado, desde donde empezó']); }
  const filas = [...g.textos.map(t => [Math.max(0, t.a), t.l.join(' '), '']), [g.cierre.a, [g.cierre.nombre, ...g.cierre.lineas].join(' '), ''], [g.cierre.cta, g.cierre.accion.join(' '), ''], ...ve.map(v => [v[0], '', v[1]])].sort((a, b) => a[0] - b[0]); L.push(...filas.map(f => `| ${cm(f[0], 2)} | ${f[1]} | ${f[2]} |`));
  fs.writeFileSync(f, L.join('\n') + '\n'); return f;
}

// ---------- Blender («etapas») ----------
const datosEtapas = (x, W, m, fps, tramo) => { const f = path.join(x.T, `etapas_${W}.json`); fs.writeFileSync(f, JSON.stringify({ pieza: x.c, base: x.dir, piezas: x.g.piezas, K: x.g.K, dur: x.g.dur, W, H: Math.round(W * 16 / 9 / 2) * 2, muestras: m, fps, tramo, hilos: +(process.env.HILOS || Math.max(2, Math.floor(os.cpus().length / 2))) })); return f; };
const blender = (x, modo, W, m, fps, tramo, extra = []) => corre(pyBlender(), [path.join(AQUI, 'etapas/etapas.py'), datosEtapas(x, W, m, fps, tramo), modo, ...extra]);
const claves = x => { const g = x.g, K = g.K; return x.c.formato === 'caidas' ? [.4, K.baja - .5, K.paradas[0] + .2, K.paradas.at(-1) + .2, (K.linea + K.enciende) / 2 + .1, ...g.tomas.map(m => m.b - .7), K.fuera + .3, K.unico + .3, ...(K.sube ? [K.sube + .4] : []), K.fin - .4] : [.5, ...K.etapas.map(e => e.b - .25), K.fin - .4]; };

const ORD = {
  nueva() {
    if (!P0) mal('Di dónde: … nueva proyectos/<nombre>'); const suelto = process.argv[4], como = op('como', suelto && !suelto.startsWith('--') ? suelto : 'clinica'), o = path.join(AQUI, 'ejemplos', como + '.json'), d = path.resolve(P0), f = path.join(d, 'pieza.json'); if (!fs.existsSync(o)) mal(`No hay ejemplo «${como}». Hay: ${fs.readdirSync(path.join(AQUI, 'ejemplos')).map(q => q.replace('.json', '')).join(', ')}`); if (fs.existsSync(f)) mal(`${rel(f)} ya existe: no la piso.`);
    fs.mkdirSync(path.join(d, 'marca'), { recursive: true }); fs.copyFileSync(o, f); console.log(`✓ ${rel(f)} creada a partir de «${como}».\n  Cambia ahí textos, colores, objetos y tomas; deja las imágenes en ${rel(d)}/marca/.\n  Después: node kit/estilos/cine-producto/cine.mjs revisa ${rel(d)}`);
  },
  async revisa() { const x = abrir(); await medirTextos(x); const f = escribeGuion(x); console.log(fs.readFileSync(f, 'utf8')); if (x.A.length) console.log('Avisos:\n  - ' + x.A.join('\n  - ')); else console.log('✓ Sin avisos: los textos caben en la zona segura.'); console.log(`→ ${rel(f)}`); },
  fotos() {
    const x = abrir(), ts = (op('t') || claves(x).map(t => (Math.round(t * FPS) / FPS).toFixed(2)).join(',')), W = +op('ancho', 540), n = siguiente(x.S, 'fotos', 'jpg'), D = n.slice(0, -4); fs.mkdirSync(D, { recursive: true });
    if (x.c.formato === 'caidas') render('foto', [x.T, pagina(x, 'pagina', W, 16), '-', '--fotos', ts, '--carpeta', D, ...GPU]);
    else { const F = path.join(x.T, `fotos_${Date.now()}`), C = path.join(F, 'capa'); fs.mkdirSync(C, { recursive: true }); blender(x, 'fotos', W, +op('muestras', 24), 30, null, [F, ts]); render('foto', [x.T, pagina(x, 'capa', W, 1), '-', '--alfa', '--fotos', ts, '--carpeta', C, '--cpu']); ts.split(',').forEach((t, i) => corre('ffmpeg', ['-v', 'error', '-y', '-i', path.join(F, `t${i}.png`), '-i', path.join(C, `f${String(i + 1).padStart(3, '0')}_${+t}s.png`), '-filter_complex', 'overlay', path.join(D, `f${String(i + 1).padStart(3, '0')}_${+t}s.png`)])); }
    const N = ts.split(',').length, c = Math.min(N, N > 8 ? 5 : 4), L = fs.readdirSync(D).filter(f => f.endsWith('.png')).sort(), seq = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-')); L.forEach((f, i) => fs.copyFileSync(path.join(D, f), path.join(seq, `t${String(i).padStart(3, '0')}.png`)));
    corre('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(seq, 't%03d.png'), '-vf', `scale=360:-2,tile=${c}x${Math.ceil(N / c)}:padding=8:color=0x222222`, '-frames:v', '1', '-q:v', '2', n]); fs.rmSync(seq, { recursive: true, force: true }); console.log(`✓ Fotogramas clave en ${rel(n)} (segundos ${ts})`);
  },
  mide() {
    const x = abrir(); let r; if (x.c.formato === 'etapas') { const d = path.join(x.T, 'mide'); fs.mkdirSync(d, { recursive: true }); for (const [n, W, m] of [['borrador', 270, 12], ['final --rapido', ...RAPIDO], ['final', 1080, 48]]) { blender(x, 'mide', W, m, 30, null, [path.join(d, String(W))]); const s = +fs.readFileSync(path.join(d, W + '.txt'), 'utf8'), N = Math.round(x.g.dur * (n === 'borrador' ? 15 : 30)); console.log(`  ${n}: ${cm(s)} s por fotograma × ${N} = ${Math.ceil(s * N / 60)} min`); } return; }
    const tarda = (p, f, n, otra) => { const r = spawnSync(process.execPath, [path.join(HER, 'render.js'), x.T, p, path.join(x.T, 'mide.mp4'), '--frames', `${f}-${f + n}`, '--workers', '1', ...GPU], { cwd: RAIZ, encoding: 'utf8', env: { ...process.env, ESPERA: '90' } }), m = (r.stdout || '').match(/\d+ fotogramas en ([\d.]+) s/); if (!m) return otra ? mal(`No pude medir: ${(r.stderr || r.stdout).slice(0, 600)}`) : tarda(p, f, n, true); return +m[1]; };
    const K = x.g.K, zonas = [[K.baja, .1], [x.g.tomas[0].b - .5, 0], [K.unico, -.1]].map(([t, d]) => Math.round((t + d) * 30)), N = x.g.dur * 30, quietos = (K.fuera - K.dentro) * 30;      // dentro de la pantalla cuesta mucho menos: se mide aparte
    for (const [n, W, i] of [['borrador', ...BORRADOR], ['final', 1080, 256]]) { const p = pagina(x, 'pagina', W, i), abre = tarda(p, zonas[1], 1), [m, q, v] = zonas.map(f => Math.max(.01, (tarda(p, f, 4) - abre) / 3)), s = (m + v) / 2 * (N - quietos) + q * quietos; console.log(`  ${n}: ${cm((m + v) / 2, 2)} s por fotograma con movimiento, ${cm(q, 2)} en pantalla · ${Math.round(N)} fotogramas = unos ${Math.ceil((s + abre) / 60)} min`); }
  },
  sonido(x = abrir(), sal) {
    if (!sal && op('video')) {
      const v = [op('video'), path.join(x.S, op('video')), path.join(x.S, op('video') + '.mp4'), path.join(x.dir, 'versiones', op('video'), op('video') + '.mp4')].map(f => path.resolve(f)).find(f => fs.existsSync(f) && fs.statSync(f).isFile()); if (!v) mal(`No encuentro el video «${op('video')}»`);
      const d = +spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=duration', '-of', 'csv=p=0', v], { encoding: 'utf8' }).stdout; if (Math.abs(d - x.g.dur) > .1) mal(`Ese video dura ${cm(d, 2)} s y pieza.json da ${cm(x.g.dur, 2)} s: no son la misma versión y el sonido quedaría corrido. Haz un borrador nuevo.`);
      const nv = pideVersion(x), F = enVersion(x.dir) ? null : guardaFuente(x), out = siguiente(x.S, 'borrador', 'mp4'), w = ORD.sonido(x, out.replace(/\.mp4$/, '.wav')); if (!w) return;
      corre('ffmpeg', ['-v', 'error', '-y', '-i', v, '-i', w, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', String(d), '-movflags', '+faststart', out]); console.log(`✓ ${rel(out)} (imagen de ${rel(v)}, sonido nuevo)`); if (F) console.log(`✓ Guardada como ${rel(guardaVersion(x, F, out, 'borrador', nv))}, con su fuente`); return;
    }
    const py = pySonido(), S = sal || siguiente(x.S, 'sonido', 'wav'), f = path.join(x.T, 'sucesos.json'); fs.writeFileSync(f, JSON.stringify({ dur: x.g.dur, sucesos: x.g.sucesos, ajustes: x.c.sonido || {}, base: x.dir }));
    if (!py || !fs.existsSync(path.join(BANCO, 'golpes'))) { if (sal) { console.log('  (sin sonido: falta el banco. Instálalo con: node kit/estilos/cine-producto/cine.mjs instala sonido)'); return null; } mal('Falta el banco de sonidos: node kit/estilos/cine-producto/cine.mjs instala sonido'); }
    corre(py, [path.join(AQUI, 'sonido/mezcla.py'), f, S, S.replace(/\.wav$/, '.md')], { env: { BANCO, OPENBLAS_NUM_THREADS: '1' } }); if (x.g.mudos.length) console.log(`  Sin sonido a propósito, por ir pegados a otro: ${x.g.mudos.map(e => `${e.nota || e.que} (${cm(e.t)} s)`).join(', ')}`); return S;
  },
  siseo() { if (!P0) mal('Di qué archivo: … siseo proyectos/<p>/salida/borrador_1.mp4'); if (!fs.existsSync(P0) || !fs.statSync(P0).isFile()) mal(`No existe el archivo ${P0}`); corre(pySonido() || mal('Falta el entorno de sonido: node kit/estilos/cine-producto/cine.mjs instala sonido'), [path.join(AQUI, 'sonido/piso.py'), path.resolve(P0)]); },
  borrador() { video('borrador'); }, final() { video('final'); },
  instala() {
    const que = P0; if (que === 'blender') { if (spawnSync('uv', ['--version']).error) mal('Falta uv: https://docs.astral.sh/uv/'); if (!fs.existsSync(enVenv(BLENDER))) corre('uv', ['venv', '-q', '--python', '3.11', BLENDER]); corre('uv', ['pip', 'install', '-q', '--python', enVenv(BLENDER), 'bpy==4.5.17', 'pillow']); corre(enVenv(BLENDER), ['-c', "import bpy; print('Blender', bpy.app.version_string, 'listo')"]); }
    else if (que === 'sonido') { let py = pySonido(); if (!py) { corre('uv', ['venv', '-q', '--python', '3.12', path.join(CACHE, 'sonido')]); py = enVenv(path.join(CACHE, 'sonido')); } if (spawnSync(py, ['-c', 'import numpy,scipy,soundfile,pyloudnorm']).status) corre('uv', ['pip', 'install', '-q', '--python', py, 'numpy', 'scipy', 'soundfile', 'pyloudnorm']); corre(py, [path.join(AQUI, 'sonido/banco.py'), BANCO]); } else mal('Di qué: instala blender | instala sonido');
  },
};
function video(tipo) {
  const x = abrir(), nv = pideVersion(x), fuente = op('tramo') || enVersion(x.dir) ? null : guardaFuente(x), fin = tipo === 'final', out = siguiente(x.S, tipo, 'mp4'), tr = op('tramo')?.split('-').map(Number), [a, b] = tr ? [Math.round(tr[0] * 30), Math.round(Math.min(tr[1], x.g.dur) * 30)] : [0, Math.round(x.g.dur * 30)], im = path.join(x.T, `imagen_${tipo}_${Date.now()}.mp4`), t0 = Date.now();
  if (x.c.formato === 'caidas') render('video', [x.T, pagina(x, 'pagina', fin ? 1080 : +op('ancho', BORRADOR[0]), fin ? 256 : BORRADOR[1]), im, '--workers', '1', '--crf', fin ? '16' : '20', ...(tr ? ['--frames', `${a}-${b}`] : []), ...GPU]);
  else {
    const [W0, m0] = !fin ? [270, 12] : process.argv.includes('--rapido') ? RAPIDO : [1080, 48], W = +op('ancho', W0), paso = fin ? 1 : 2, m = +op('muestras', m0), F = path.join(x.T, `cuadros_${W}_${m}`), capa = path.join(x.T, `capa_${Date.now()}.mov`), Wc = fin ? 1080 : 540; fs.mkdirSync(F, { recursive: true }); blender(x, 'video', W, m, 30, [a, b, paso], [F]);
    render('video', [x.T, pagina(x, 'capa', Wc, 1), capa, '--alfa', '--workers', '1', '--cpu', '--frames', `${a}-${b}`]); const Hc = Math.round(Wc * 16 / 9 / 2) * 2, bt = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';
    const l = path.join(F, `lista_${Date.now()}.txt`), fr = []; for (let i = a; i < b; i += paso) fr.push(`file 'f_${String(i).padStart(5, '0')}.png'`, `duration ${paso / 30}`); fr.push(fr.at(-2)); fs.writeFileSync(l, fr.join('\n'));
    corre('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', l, '-i', capa, '-filter_complex', `[0:v]fps=30,scale=${Wc}:${Hc}:flags=lanczos[f];[f][1:v]overlay=shortest=1,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,${bt}`, '-frames:v', String(b - a), '-c:v', 'libx264', '-preset', 'medium', '-crf', fin ? '16' : '20', '-profile:v', 'high', '-level:v', '4.0', '-r', '30', im]);
  }
  const pide = process.argv.includes('--sonido'), w = pide ? ORD.sonido(x, out.replace(/\.mp4$/, '.wav')) : null; corre('ffmpeg', w ? ['-v', 'error', '-y', '-i', im, ...(a ? ['-ss', String(a / 30)] : []), '-i', w, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', String((b - a) / 30), '-movflags', '+faststart', out] : ['-v', 'error', '-y', '-i', im, '-c', 'copy', '-movflags', '+faststart', out]);
  if (x.A.length) console.log('Avisos:\n  - ' + x.A.join('\n  - ')); console.log(`✓ ${rel(out)} · ${cm((b - a) / 30)} s · tardó ${Math.ceil((Date.now() - t0) / 1000)} s${w ? '' : pide ? ' · SALIÓ SIN SONIDO: falta el banco' : ' · mudo (si piden sonido: --sonido)'}`); if (fuente) console.log(`✓ Guardada como ${rel(guardaVersion(x, fuente, out, tipo, nv))}, con su fuente`);
}
if (!ORD[orden]) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 15).filter(l => l.startsWith('//')).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(orden ? 1 : 0); }
await ORD[orden]();
