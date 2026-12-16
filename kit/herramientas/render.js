// Renderiza una composición (HTML + GSAP) a video, fotograma por fotograma, con Chrome sin ventana.
//
// Uso (desde la raíz del repo):
//   node kit/herramientas/render.js <carpeta del proyecto> <composicion.html> <salida.mp4> [opciones]
// Opciones:
//   --alfa             capa transparente (PNG con alfa dentro de .mov): subtítulos para poner encima del video
//   --fotos 1,5.5,10 --carpeta dir   solo captura esos segundos en PNG + hoja.jpg (revisión rápida, sin video)
//   --frames a-b       render parcial de prueba (fotogramas a..b)
//   --cpu              dibuja sin GPU, por si la GPU da problemas
//   --crf N            calidad H.264 (16 por defecto; menor = mejor)
//
// Variables de entorno:
//   CHROME=/ruta/a/chrome   si Chrome no está en la ruta de siempre
//   ESPERA=300              segundos que se espera a que la página termine de armarse (60 por defecto)
//   GPU_VULKAN=1            (Linux con AMD vieja) dibuja por Vulkan; en el resto se usa la GPU por defecto
//
// Sirve la RAÍZ del repo en un servidor local, así una composición en proyectos/<p>/ puede usar ../../kit/...
// Salida: H.264 High nivel 4.0, yuv420p, BT.709, 30 fps, +faststart (compatible con todo: Instagram, celulares, editores).
const puppeteer = require('puppeteer-core');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');

const argv = process.argv.slice(2);
const VALUED = ['workers', 'frames', 'escenas', 'destino', 'portada', 'crf', 'fotos', 'carpeta'];
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const flag = n => argv.includes('--' + n);
const pos = argv.filter((a, i) => !a.startsWith('--') && !VALUED.includes((argv[i - 1] || '').slice(2)) && argv[i - 2] !== '--portada');
const [PROJ, COMP, OUT] = pos;
const FOTOS = opt('fotos');
const ESPERA = 1000 * (+process.env.ESPERA || 60);
if (!PROJ || !COMP || (!OUT && !FOTOS)) { console.error('Uso: node kit/herramientas/render.js <proyecto> <composicion.html> <salida.mp4> [--alfa] [--fotos t1,t2 --carpeta dir] [--frames a-b] [--cpu]'); process.exit(1); }
const ROOT = path.resolve(__dirname, '..', '..');   // raíz del repo
const REL = path.relative(ROOT, path.resolve(PROJ, COMP)).split(path.sep).join('/');
// tamaño de la composición (data-width/data-height del root): 1920x1080 las clases, 1080x1920 las capas de reels
const _html = fs.readFileSync(path.resolve(PROJ, COMP), 'utf8');
const VW = +((_html.match(/data-width="(\d+)"/) || [])[1] || 1920), VH = +((_html.match(/data-height="(\d+)"/) || [])[1] || 1080);
const FPS = 30;
// 1 proceso por defecto: con 2 o más Chrome a la vez, a veces uno compone una franja de mosaicos de otra zona (piezas
// duplicadas y corridas por unos fotogramas; Día 3, v2_21 a los 23,6 s), incluso sin GPU. Más rápido no vale si sale roto.
// procesos en paralelo: 3 si sobra memoria (cada Chrome usa ~1,5 GB), 1 si no. --workers N lo fija a mano.
const WORKERS = +opt('workers', require('os').freemem() > 8e9 ? 3 : 1);
const RAPIDO = process.argv.includes('--rapido');   // sin doble captura (solo pruebas)
const GPU = !flag('cpu');
const ALFA = flag('alfa');   // capa transparente (subtítulos, flechas, callouts): PNG con alfa en .mov, para montarla en kit/editor
const PNG = flag('png') || ALFA;
const SIN_CAMARA = flag('sin-camara');   // versión para reels: sin los zooms propios de la escena; el encuadre lo hace kit/editor según el formato
const CRF = opt('crf', '16');
const CORES = os.cpus().length;
// Chrome del sistema
const CHROME = process.env.CHROME || ({
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
}[process.platform] || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(f => fs.existsSync(f)) || 'google-chrome');
if (!fs.existsSync(CHROME)) { console.error(`No encuentro Chrome en "${CHROME}". Instálalo o indica la ruta con CHROME=/ruta/a/chrome`); process.exit(1); }

const CHROME_ARGS = ['--no-sandbox', '--mute-audio', '--no-first-run', '--disable-extensions', '--hide-scrollbars',
  '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  ...(GPU ? (process.env.GPU_VULKAN ? ['--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
      : ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'])
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])];

// Codificación final: la única que reproduce sin problemas la RX 560 (nivel 4.0, no 5.0).
// capa alfa: PNG dentro de MOV (sin pérdida, RGBA). MLT 7.22 no lee el alfa de ProRes 4444 (lo pinta negro).
const ENC = threads => ALFA ? ['-c:v', 'png', '-pix_fmt', 'rgba', '-threads', String(threads)] : ['-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.0', '-preset', 'medium', '-refs', '3', '-bf', '2',
  '-g', '60', '-keyint_min', '60', '-sc_threshold', '0', '-crf', CRF, '-threads', String(threads),
  '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];
// setparams: los JPEG/PNG de Chrome no traen transferencia ni primarios, y ffmpeg usa los del fotograma antes que -color_trc.
// Sin esto el MP4 sale con trc/primaries "unknown" y el reproductor de la RX 560 (Celluloid/mpv) colgó la GPU (Día 2).
const TAGS = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';
const SCALE_IN = ALFA ? 'format=rgba' : (PNG ? 'scale=out_color_matrix=bt709:out_range=tv'
  : 'scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv') + ',' + TAGS;

// ---------- servidor local de la carpeta del proyecto ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

// ---------- en la página: replica del runtime de HyperFrames (clips por tiempo + timeline GSAP) ----------
async function prepare(page, url) {
  await page.setViewport({ width: VW, height: VH, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(sc => { window.__timelines = {}; window.__sinCamara = sc; }, SIN_CAMARA);
  await page.goto(url, { waitUntil: 'networkidle0', timeout: ESPERA });
  await page.waitForFunction(() => {
    const r = document.querySelector('[data-composition-id]');
    return r && window.__timelines[r.dataset.compositionId] && document.fonts.status === 'loaded';
  }, { timeout: ESPERA, polling: 100 });
  return page.evaluate(async () => {
    await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
    const root = document.querySelector('[data-composition-id]');
    const tl = window.__timelines[root.dataset.compositionId];
    const clips = [...root.querySelectorAll('[data-start]')].map(el => ({ el, s: +el.dataset.start, e: +el.dataset.start + (+el.dataset.duration || 1e9) }));
    window.__seek = t => {
      for (const c of clips) c.el.style.visibility = t >= c.s && t < c.e ? '' : 'hidden';
      tl.seek(t + 1e-4, true);   // +0,1 ms: GSAP no aplica los set() del instante exacto si ya está parado ahí
      if (window.__sinCamara) document.querySelectorAll('.cam').forEach(c => { c.style.transform = 'none'; });
    };
    // foco de la acción en px de salida (1920x1080): punta del cursor visible; si no hay, el caret visible donde se escribe.
    // Lo usa el editor (kit/editor/mlt.py) para recortar en vertical siguiendo la acción.
    const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getClientRects().length;
    // zona de interés: el bloque (fila, tarjeta, diálogo, línea) bajo el punto, subiendo hasta el más grande que siga siendo "una pieza"
    const zona = (x, y) => {
      const el = document.elementsFromPoint(x, y).find(e => !e.closest('.cursor') && visible(e));   // páginas apiladas invisibles no cuentan
      const cam = el && el.closest('.cam');
      const sc = cam ? cam.getBoundingClientRect().width / window.innerWidth : 1;   // zoom de la cámara de la escena: los límites van en tamaño real
      // cadena de piezas de menor a mayor (botón → fila → lista → tarjeta); el editor elige la más grande que quepa en su ventana
      const cadena = [];
      for (let e = el; e && e !== document.body; e = e.parentElement) {
        const r = e.getBoundingClientRect();
        if (r.width / sc > 1400 || r.height / sc > 800) break;
        const z = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
        const prev = cadena[cadena.length - 1];
        if (r.width / sc >= 60 && !(prev && Math.abs(prev[2] - z[2]) < 8 && Math.abs(prev[3] - z[3]) < 8)) cadena.push(z);
      }
      return cadena.length ? cadena : null;
    };
    window.__foco = () => {
      const cur = [...document.querySelectorAll('.cursor')].filter(visible).pop();
      if (cur) {   // flecha o mano (M.mano oculta una de las dos): la punta de la que se vea
        const forma = [...cur.querySelectorAll('.c-arrow, .c-hand')].find(e => e.getClientRects().length) || cur;
        const r = forma.getBoundingClientRect(), mano = forma.classList.contains('c-hand');
        const p = [Math.round(r.left + (mano ? r.width * 0.35 : 2)), Math.round(r.top + 2)];
        return { p, z: zona(p[0], p[1]) };
      }
      const car = [...document.querySelectorAll('.caret, .icaret')].filter(visible).pop();
      if (car) { const r = car.getBoundingClientRect(); const p = [Math.round(r.left), Math.round(r.top + r.height / 2)]; return { p, z: zona(p[0] - 4, p[1]) }; }
      return null;
    };
    return { dur: +root.dataset.duration || tl.duration() };
  });
}

// Progreso: en la terminal, una línea que se reescribe; en un registro (segundo plano), una línea nueva cada 10 s para poder seguirlo.
let ultimoAviso = -1;
function avance(n, total, seg) {
  const falta = n ? Math.round((total - n) * seg / n) : 0;
  const txt = `  ${n}/${total} fotogramas · ${Math.round(100 * n / total)} % · ${(n / seg).toFixed(2)} fps · van ${Math.floor(seg / 60)}m${String(Math.floor(seg % 60)).padStart(2, '0')}s` + (n ? ` · faltan ~${falta < 60 ? falta + ' s' : Math.ceil(falta / 60) + ' min'}` : '');
  if (process.stdout.isTTY) return '\r' + txt + '   ';
  const k = Math.floor(seg / 10);
  if (k === ultimoAviso) return '';
  ultimoAviso = k;
  return txt + '\n';
}

const FOCO = [];   // foco por fotograma (índice = fotograma de la línea de tiempo)
async function renderChunk(page, cdp, a, b, file, threads, prog) {
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', PNG ? 'png' : 'mjpeg', '-i', '-',
    '-vf', SCALE_IN, ...ENC(threads), '-r', String(FPS), file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, ko) => ff.on('close', c => (c === 0 ? ok() : ko(new Error(`ffmpeg salió con ${c}`)))));
  const shot = () => cdp.send('Page.captureScreenshot', PNG ? { format: 'png', optimizeForSpeed: true } : { format: 'jpeg', quality: 95, optimizeForSpeed: true });
  // fotograma de sacrificio: la primera captura tras cargar puede salir incompleta
  await page.evaluate(t => window.__seek(t), a / FPS); await shot();
  // Captura estable: la RX 560 a veces pinta un fotograma con ruido o bloques de otro instante. Tras cada seek se esperan
  // dos requestAnimationFrame y se captura hasta que dos capturas seguidas salgan idénticas (máx. 6). --rapido la salta.
  const pintado = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  for (let f = a; f < b; f++) {
    FOCO[f] = await page.evaluate(t => { window.__seek(t); return window.__foco(); }, f / FPS);
    await pintado();
    let { data } = await shot();
    if (!RAPIDO) {
      for (let k = 0; k < 5; k++) {
        await pintado();
        const otra = (await shot()).data;
        if (otra === data) break;
        data = otra; prog.reintentos = (prog.reintentos || 0) + 1;
      }
    }
    if (!ff.stdin.write(Buffer.from(data, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
    prog.n++;
  }
  ff.stdin.end();
  await done;
}

// Control de salida: cada MP4 debe ser H.264 High nivel 4.0, yuv420p, BT.709 completo (sin "unknown") y con los fotogramas exactos.
function verificar(file, frames) {
  if (ALFA) {
    const v = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries',
      'stream=codec_name,pix_fmt,width,height,nb_read_packets', '-of', 'json', file]).toString()).streams[0];
    const ok = v.codec_name === 'png' && v.pix_fmt === 'rgba' && v.width === VW && v.height === VH && (!frames || +v.nb_read_packets === frames);
    if (!ok) { console.error(`\n✗ ${file} NO cumple (capa alfa): ${JSON.stringify(v)}`); process.exit(3); }
    return console.log(`\n  ✓ verificado: capa PNG/MOV con alfa · ${VW}x${VH} · ${v.nb_read_packets} fotogramas`);
  }
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries',
    'stream=codec_name,profile,level,pix_fmt,width,height,color_primaries,color_transfer,color_space,nb_read_packets', '-of', 'json', file]).toString();
  const v = JSON.parse(out).streams[0];
  const mal = [];
  if (v.codec_name !== 'h264' || v.profile !== 'High') mal.push(`códec ${v.codec_name} ${v.profile}`);
  if (v.level !== 40) mal.push(`nivel ${v.level} (debe ser 40)`);
  if (v.pix_fmt !== 'yuv420p') mal.push(`pix_fmt ${v.pix_fmt}`);
  if (v.width !== VW || v.height !== VH) mal.push(`tamaño ${v.width}x${v.height} (debe ser ${VW}x${VH})`);
  for (const k of ['color_primaries', 'color_transfer', 'color_space']) if (v[k] !== 'bt709') mal.push(`${k}=${v[k] || 'unknown'}`);
  if (frames && Number(v.nb_read_packets) !== frames) mal.push(`${v.nb_read_packets} fotogramas (deben ser ${frames})`);
  if (mal.length) { console.error(`\n✗ ${file} NO cumple: ${mal.join(', ')}`); process.exit(3); }
  console.log(`\n  ✓ verificado: H.264 High 4.0 · yuv420p · BT.709 · ${v.nb_read_packets} fotogramas`);
}

function cutScenes(master, list, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const [name, ss, dur] of list) {
    const out = path.join(dest, `${name}.mp4`);
    // corte exacto por número de fotograma (con -ss/-t a veces sobraba o faltaba uno)
    const a = Math.round(ss * FPS), b = a + Math.round(dur * FPS);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', master, '-vf', `trim=start_frame=${a}:end_frame=${b},setpts=PTS-STARTPTS,${TAGS}`,
      ...ENC(CORES), '-r', String(FPS), '-an', '-movflags', '+faststart', out]);
    console.log(`  → ${out}`);
    verificar(out, b - a);
  }
}

async function fotos(url) {
  const dir = path.resolve(opt('carpeta', 'fotos'));
  fs.mkdirSync(dir, { recursive: true });
  const br = await puppeteer.launch({ executablePath: CHROME, headless: true, args: CHROME_ARGS, protocolTimeout: 120000 });
  try {
    const p = (await br.pages())[0] || await br.newPage();
    await prepare(p, url);
    const cdp = await p.createCDPSession();
    // --alfa también en las fotos: PNG transparente, para ponerlo encima de un cuadro del video y revisarlo de verdad
    if (ALFA) await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    const ts = FOTOS.split(',').map(Number);
    await p.evaluate(t => window.__seek(t), ts[0]); await cdp.send('Page.captureScreenshot', { format: 'png' });
    for (const [i, t] of ts.entries()) {
      await p.evaluate(t => window.__seek(t), t);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const f = path.join(dir, `f${String(i + 1).padStart(3, '0')}_${t}s.png`);
      fs.writeFileSync(f, Buffer.from(data, 'base64'));
      console.log(`  ${t}s → ${f}`);
    }
    const cols = Math.min(3, ts.length), rows = Math.ceil(ts.length / cols);
    // sin -pattern_type glob (no existe en el ffmpeg de Windows): copias numeradas en una carpeta temporal
    const seq = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-'));
    fs.readdirSync(dir).filter(f => /^f\d{3}_.*\.png$/.test(f)).sort().forEach((f, i) => fs.copyFileSync(path.join(dir, f), path.join(seq, `t${String(i + 1).padStart(3, '0')}.png`)));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(seq, 't%03d.png'),
      '-vf', `scale=640:-1,tile=${cols}x${rows}:padding=6:color=0x222222`, '-frames:v', '1', path.join(dir, 'hoja.jpg')]);
    fs.rmSync(seq, { recursive: true, force: true });
    console.log(`  hoja de contacto → ${path.join(dir, 'hoja.jpg')} (orden de izquierda a derecha, arriba a abajo)`);
  } finally { await br.close(); server.close(); }
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/${REL}`;
  if (FOTOS) return fotos(url);
  // un Chrome por proceso: las pestañas en segundo plano no pintan y la captura se cuelga
  const browsers = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'render-rapido-'));
  const T = Date.now();
  try {
    const pages = await Promise.all(Array.from({ length: WORKERS }, async () => {
      const br = await puppeteer.launch({ executablePath: CHROME, headless: true, args: CHROME_ARGS, protocolTimeout: 120000 });
      browsers.push(br);
      const p = (await br.pages())[0] || await br.newPage();
      const info = await prepare(p, url);
      const cdp = await p.createCDPSession();
      if (ALFA) await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      return { p, cdp, info };
    }));
    const total = Math.round(pages[0].info.dur * FPS);
    var cues = await pages[0].p.evaluate(() => window.__sonidos || []);
    const [fa, fb] = (opt('frames') || `0-${total}`).split('-').map(Number);
    const per = Math.ceil((fb - fa) / WORKERS), threads = Math.max(1, Math.round(CORES / WORKERS));
    console.log(`${COMP} · ${(fb - fa)} fotogramas · ${WORKERS} procesos · ${GPU ? (process.env.GPU_VULKAN ? 'GPU (Vulkan)' : 'GPU') : 'CPU'} · ${PNG ? 'PNG' : 'JPEG 95'}`);
    const prog = { n: 0 };
    let last = -1, lastT = Date.now();
    const tick = setInterval(() => {
      if (prog.n !== last) { last = prog.n; lastT = Date.now(); }
      else if (Date.now() - lastT > 90000) { console.error('\nSin avance en 90 s: prueba con --workers 2 o --cpu.'); process.exit(2); }
      process.stdout.write(avance(prog.n, fb - fa, (Date.now() - T) / 1000));
    }, 500);
    const chunks = [];
    try {
      await Promise.all(pages.map(async ({ p, cdp }, wi) => {
        const a = fa + wi * per, b = Math.min(fb, a + per);
        if (a >= b) return;
        chunks[wi] = path.join(tmp, `c${wi}.${ALFA ? "mov" : "mp4"}`);
        await renderChunk(p, cdp, a, b, chunks[wi], threads, prog);
      }));
    } finally { clearInterval(tick); }
    const list = path.join(tmp, 'list.txt');
    fs.writeFileSync(list, chunks.filter(Boolean).map(c => `file '${c}'`).join('\n'));
    fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', OUT]);
    verificar(OUT, fb - fa);
    const secs = (Date.now() - T) / 1000;
    console.log(`\r  ${fb - fa} fotogramas en ${secs.toFixed(1)} s (${((fb - fa) / secs).toFixed(1)} fps) → ${OUT}${prog.reintentos ? ` · ${prog.reintentos} capturas inestables repetidas` : ""}          `);
  } finally {
    await Promise.all(browsers.map(b => b.close().catch(() => {}))); server.close();
    // en Windows Chrome puede tardar en soltar los archivos: reintentar y no tapar el error real del render
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); }
    catch (e) { console.error(`  (no se pudo borrar ${tmp}: ${e.code})`); }
  }
  if (opt('escenas')) cutScenes(OUT, JSON.parse(fs.readFileSync(opt('escenas'))), opt('destino'));
  const pi = argv.indexOf('--portada');
  if (pi >= 0) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', argv[pi + 1], '-i', OUT, '-frames:v', '1', argv[pi + 2]]);
    console.log(`  → ${argv[pi + 2]} (portada)`);
  }
})().catch(e => { console.error('\n' + (e.stack || e)); process.exit(1); });
