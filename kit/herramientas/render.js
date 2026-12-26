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
//   --fps 24|30|60     fotogramas por segundo (30 por defecto). A 60 se piden 60 instantes reales a la línea de tiempo,
//                      no se duplican cuadros; el nivel H.264 sube solo a 4.2 cuando 4.0 no alcanza (1080×1920 a 60)
//   --workers N        cuántos Chrome dibujan a la vez (por defecto, según núcleos y memoria libre)
//   --doble            captura de control: repite cada fotograma hasta que dos capturas seguidas salgan idénticas
//                      (lo de antes; unas 3 veces más lento). Úsalo si ves un fotograma con ruido o piezas corridas
//   --png              captura sin pérdida en vez de JPEG 95 (más lento; --alfa ya lo usa)
//   --sin-camara       sin los zooms propios de la escena (.cam)
//   --escenas f.json --destino dir   después corta escenas: [["01_Hook", inicio, duracion], ...]
//   --portada t f.png  guarda el fotograma del segundo t como imagen
//
// Cómo va rápido: varios Chrome se reparten el video en bloques cortos de fotogramas seguidos, cada captura viaja por
// la tubería (nada en disco) y un solo ffmpeg las codifica en orden. Chrome dibuja sin esperar al refresco de pantalla.
// Mediciones y lo que se descartó: docs/08-herramientas.md.
//
// Variables de entorno:
//   CHROME=/ruta/a/chrome   si Chrome no está en la ruta de siempre
//   ESPERA=300              segundos que se espera a que la página termine de armarse (60 por defecto)
//   GPU_VULKAN=1            (Linux con AMD vieja) dibuja por Vulkan; en el resto se usa la GPU por defecto
//   VOLCAR=dir              además guarda cada captura en dir (para comparar dos renders fotograma a fotograma)
//   CPU_SWIFTSHADER=1       con --cpu, emula la GPU con SwiftShader como antes (2 a 3 veces más lento)
//
// Sirve la RAÍZ del repo en un servidor local, así una composición en proyectos/<p>/ puede usar ../../kit/...
// Salida: H.264 High, nivel 4.0 (4.2 si los fps lo piden), yuv420p, BT.709, +faststart (compatible con todo: Instagram, celulares, editores).
const puppeteer = require('puppeteer-core');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');

const argv = process.argv.slice(2);
const VALUED = ['workers', 'frames', 'escenas', 'destino', 'portada', 'crf', 'fotos', 'carpeta', 'fps'];
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const flag = n => argv.includes('--' + n);
const pos = argv.filter((a, i) => !a.startsWith('--') && !VALUED.includes((argv[i - 1] || '').slice(2)) && argv[i - 2] !== '--portada');
const [PROJ, COMP, OUT] = pos;
const FOTOS = opt('fotos');
const ESPERA = 1000 * (+process.env.ESPERA || 60);
if (!PROJ || !COMP || (!OUT && !FOTOS)) { console.error('Uso: node kit/herramientas/render.js <proyecto> <composicion.html> <salida.mp4> [--alfa] [--fotos t1,t2 --carpeta dir] [--frames a-b] [--fps 24|30|60] [--workers N] [--cpu] [--doble]'); process.exit(1); }
const ROOT = path.resolve(__dirname, '..', '..');   // raíz del repo
const REL = path.relative(ROOT, path.resolve(PROJ, COMP)).split(path.sep).join('/');
// tamaño de la composición (data-width/data-height del root): 1920x1080 las clases, 1080x1920 las capas de reels
const _html = fs.readFileSync(path.resolve(PROJ, COMP), 'utf8');
const VW = +((_html.match(/data-width="(\d+)"/) || [])[1] || 1920), VH = +((_html.match(/data-height="(\d+)"/) || [])[1] || 1080);
const FPS = +opt('fps', 30);
if (![24, 30, 60].includes(FPS)) { console.error(`--fps ${opt('fps')}: solo 24, 30 o 60`); process.exit(1); }
const CORES = os.cpus().length;
// Nivel H.264: el más bajo en el que caben el tamaño y los fps (macrobloques por fotograma y por segundo).
// 1080×1920 a 30 fps son 244 800 MB/s y entra en 4.0 (245 760); a 60 fps son 489 600 y hace falta 4.2 (522 240).
const MBS = Math.ceil(VW / 16) * Math.ceil(VH / 16);
const [NIVEL, NIVEL_N] = ([['4.0', 40, 245760, 8192], ['4.2', 42, 522240, 8704], ['5.1', 51, 983040, 36864]]
  .find(([, , mbps, fs]) => MBS * FPS <= mbps && MBS <= fs) || ['5.2', 52]);
const DOBLE = flag('doble');   // --rapido (sin doble captura) se sigue aceptando: ahora es lo normal
const GPU = !flag('cpu');
const ALFA = flag('alfa');   // capa transparente (subtítulos, flechas, callouts): PNG con alfa en .mov, para montarla en kit/editor
const PNG = flag('png') || ALFA;
const SIN_CAMARA = flag('sin-camara');   // versión para reels: sin los zooms propios de la escena; el encuadre lo hace kit/editor según el formato
const CRF = opt('crf', '16');
// Chrome del sistema
const CHROME = process.env.CHROME || ({
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
}[process.platform] || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(f => fs.existsSync(f)) || 'google-chrome');
if (!fs.existsSync(CHROME)) { console.error(`No encuentro Chrome en "${CHROME}". Instálalo o indica la ruta con CHROME=/ruta/a/chrome`); process.exit(1); }

// --disable-frame-rate-limit y --disable-gpu-vsync: sin ellos cada captura espera unos tres refrescos de una pantalla
// de 60 Hz que no existe (85 ms por captura aunque la página esté vacía; con ellos, unos 35).
// Sin GPU (--cpu) compone Skia por software (--disable-gpu): el doble de rápido que emular una GPU con SwiftShader,
// que solo queda para el WebGL de la página, si lo hay.
const CHROME_ARGS = ['--no-sandbox', '--mute-audio', '--no-first-run', '--disable-extensions', '--hide-scrollbars',
  '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', '--disable-frame-rate-limit', '--disable-gpu-vsync',
  ...(GPU ? (process.env.GPU_VULKAN ? ['--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
      : ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'])
    : process.env.CPU_SWIFTSHADER ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-gpu', '--enable-unsafe-swiftshader'])];

// Codificación final: la que reproduce sin problemas la RX 560 (nivel 4.0 o 4.2, no 5.0). Un punto de corte cada 2 s.
// capa alfa: PNG dentro de MOV (sin pérdida, RGBA). MLT 7.22 no lee el alfa de ProRes 4444 (lo pinta negro).
const ENC = threads => ALFA ? ['-c:v', 'png', '-pix_fmt', 'rgba', '-threads', String(threads)] : ['-c:v', 'libx264', '-profile:v', 'high', '-level:v', NIVEL, '-preset', 'medium', '-refs', '3', '-bf', '2',
  '-g', String(2 * FPS), '-keyint_min', String(2 * FPS), '-sc_threshold', '0', '-crf', CRF, '-threads', String(threads),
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
    return { dur: +root.dataset.duration || tl.duration() };
  });
}

// Progreso: en la terminal, una línea que se reescribe; en un registro (segundo plano), una línea nueva cada 5 s para poder seguirlo.
let ultimoAviso = -1;
function avance(n, total, seg) {
  const falta = n ? Math.round((total - n) * seg / n) : 0;
  const txt = `  ${n}/${total} fotogramas · ${Math.round(100 * n / total)} % · ${(n / seg).toFixed(1)} fotogramas/s · van ${Math.floor(seg / 60)}m${String(Math.floor(seg % 60)).padStart(2, '0')}s` + (n ? ` · faltan ~${falta < 60 ? falta + ' s' : Math.ceil(falta / 60) + ' min'}` : '');
  if (process.stdout.isTTY) return '\r' + txt + '   ';
  const k = Math.floor(seg / 5);
  if (k === ultimoAviso) return '';
  ultimoAviso = k;
  return txt + '\n';
}

// Un Chrome dibuja los bloques que va sacando de la cola. Dentro del bloque los fotogramas van seguidos.
const BLOQUE = 16;
async function dibujar(page, cdp, cola, entregar, prog) {
  const shot = async () => (await cdp.send('Page.captureScreenshot', PNG ? { format: 'png', optimizeForSpeed: true } : { format: 'jpeg', quality: 95, optimizeForSpeed: true })).data;
  const raf = () => page.evaluate(() => new Promise(r => requestAnimationFrame(r)));
  for (let blq; (blq = await cola());) {
    for (let f = blq[0]; f < blq[1]; f++) {
      // Tras el seek se espera un requestAnimationFrame: Chrome ya calculó estilos y pintura del instante nuevo. Sin esa
      // espera, 1 de cada 850 capturas salió con un mosaico sin dibujar (cuadritos) y la mitad con diferencias mínimas.
      await page.evaluate(t => new Promise(r => { window.__seek(t); requestAnimationFrame(r); }), f / FPS);
      let data = await shot();
      // Captura de control: se repite hasta que dos seguidas salgan idénticas (máx. 6). Siempre en el primer fotograma
      // de cada bloque (la página viene de otro instante, o recién cargada); con --doble, en todos.
      if (DOBLE || f === blq[0]) {
        for (let k = 0; k < 5; k++) {
          await raf();
          const otra = await shot();
          if (otra === data) break;
          data = otra; if (DOBLE) prog.reintentos = (prog.reintentos || 0) + 1;
        }
      }
      entregar(f, Buffer.from(data, 'base64'));
    }
  }
}

// Control de salida: cada MP4 debe ser H.264 High del nivel que toca (4.0; 4.2 a 60 fps), yuv420p, BT.709 completo (sin "unknown") y con los fotogramas exactos.
function verificar(file, frames) {
  if (ALFA) {
    const v = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries',
      'stream=codec_name,pix_fmt,width,height,nb_read_packets', '-of', 'json', file]).toString()).streams[0];
    const ok = v.codec_name === 'png' && v.pix_fmt === 'rgba' && v.width === VW && v.height === VH && (!frames || +v.nb_read_packets === frames);
    if (!ok) { console.error(`\n✗ ${file} NO cumple (capa alfa): ${JSON.stringify(v)}`); process.exit(3); }
    return console.log(`\n  ✓ verificado: capa PNG/MOV con alfa · ${VW}x${VH} · ${v.nb_read_packets} fotogramas`);
  }
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries',
    'stream=codec_name,profile,level,pix_fmt,width,height,r_frame_rate,color_primaries,color_transfer,color_space,nb_read_packets', '-of', 'json', file]).toString();
  const v = JSON.parse(out).streams[0];
  const mal = [];
  if (v.codec_name !== 'h264' || v.profile !== 'High') mal.push(`códec ${v.codec_name} ${v.profile}`);
  if (v.level !== NIVEL_N) mal.push(`nivel ${v.level} (debe ser ${NIVEL_N} a ${FPS} fps)`);
  if (v.r_frame_rate !== `${FPS}/1`) mal.push(`${v.r_frame_rate} fps (deben ser ${FPS})`);
  if (v.pix_fmt !== 'yuv420p') mal.push(`pix_fmt ${v.pix_fmt}`);
  if (v.width !== VW || v.height !== VH) mal.push(`tamaño ${v.width}x${v.height} (debe ser ${VW}x${VH})`);
  for (const k of ['color_primaries', 'color_transfer', 'color_space']) if (v[k] !== 'bt709') mal.push(`${k}=${v[k] || 'unknown'}`);
  if (frames && Number(v.nb_read_packets) !== frames) mal.push(`${v.nb_read_packets} fotogramas (deben ser ${frames})`);
  if (mal.length) { console.error(`\n✗ ${file} NO cumple: ${mal.join(', ')}`); process.exit(3); }
  console.log(`\n  ✓ verificado: H.264 High ${NIVEL} · yuv420p · BT.709 · ${FPS} fps · ${v.nb_read_packets} fotogramas`);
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
  } finally { await cerrar(br); server.close(); }
}

// A veces, en Windows, Chrome termina pero la librería nunca se entera y el comando se queda esperando con el archivo ya hecho.
// Se le dan 15 s para cerrar; solo si no cierra, el programa sale por su cuenta al acabar lo que falte.
let colgado = false;
const cerrar = br => { let t; return Promise.race([br.close().catch(() => {}), new Promise(ok => { t = setTimeout(() => { colgado = true; ok(); }, 15000); })]).finally(() => clearTimeout(t)); };

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/${REL}`;
  if (FOTOS) return fotos(url);
  const browsers = [];
  const T = Date.now();
  let ff;
  try {
    // un Chrome por proceso: las pestañas en segundo plano no pintan y la captura se cuelga
    const abrir = async () => {
      const br = await puppeteer.launch({ executablePath: CHROME, headless: true, args: CHROME_ARGS, protocolTimeout: 120000 });
      browsers.push(br);
      const p = (await br.pages())[0] || await br.newPage();
      const info = await prepare(p, url);
      const cdp = await p.createCDPSession();
      if (ALFA) await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      return { p, cdp, info };
    };
    // Procesos: uno por cada dos núcleos (x264 necesita la otra mitad), sin pasar de la memoria libre (~1 GB por Chrome)
    // ni abrir uno para menos de 40 fotogramas. --workers N lo fija a mano.
    const cuantos = n => Math.max(1, Math.min(+opt('workers', 0) || Math.min(Math.max(1, Math.floor(CORES / 2)), Math.floor(os.freemem() / 1.2e9)), Math.ceil(n / 40)));
    // Si la duración está escrita en la página (data-duration) se abren todos los Chrome a la vez; si no, el primero la dice.
    const durHtml = +((_html.match(/data-composition-id[^>]*data-duration="([\d.]+)"/) || _html.match(/data-duration="([\d.]+)"[^>]*data-composition-id/) || [])[1] || 0);
    const tramo = total => (opt('frames') || `0-${total}`).split('-').map(Number);
    const previsto = durHtml ? tramo(Math.round(durHtml * FPS)) : null;
    const pages = await Promise.all(Array.from({ length: previsto ? cuantos(previsto[1] - previsto[0]) : 1 }, abrir));
    const total = Math.round(pages[0].info.dur * FPS);
    const [fa, fb] = tramo(total);
    const N = fb - fa;
    const W = cuantos(N);
    if (pages.length < W) pages.push(...await Promise.all(Array.from({ length: W - pages.length }, abrir)));
    console.log(`${COMP} · ${N} fotogramas a ${FPS} fps · ${W} ${W > 1 ? 'procesos' : 'proceso'} · ${GPU ? (process.env.GPU_VULKAN ? 'GPU (Vulkan)' : 'GPU') : 'CPU'} · ${PNG ? 'PNG' : 'JPEG 95'}${DOBLE ? ' · doble captura' : ''}`);
    fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
    ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', PNG ? 'png' : 'mjpeg', '-i', '-',
      '-vf', SCALE_IN, ...ENC(CORES), '-r', String(FPS), '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
    let ffError = null;
    const codificado = new Promise(ok => ff.on('close', c => { if (c !== 0) ffError = new Error(`ffmpeg salió con ${c}`); ok(); }));
    ff.stdin.on('error', e => { ffError = ffError || e; });

    // Cola de bloques y entrega en orden: los fotogramas llegan desordenados y se escriben a ffmpeg del primero al último.
    // Quien se adelanta demasiado espera, para no llenar la memoria si ffmpeg se queda atrás.
    const prog = { n: 0 };
    const listos = new Map(), esperan = [];
    let sig = fa, pedido = fa, lleno = false;
    const VOLCAR = process.env.VOLCAR;
    if (VOLCAR) fs.mkdirSync(VOLCAR, { recursive: true });
    const soltar = () => { while (esperan.length) esperan.shift()(); };
    const cola = async () => {
      while (!ffError && (lleno || pedido - sig > W * BLOQUE * 4)) await new Promise(r => esperan.push(r));
      if (ffError || pedido >= fb) return null;
      const a = pedido; pedido = Math.min(fb, a + BLOQUE);
      return [a, pedido];
    };
    const entregar = (f, buf) => {
      listos.set(f, buf);
      if (VOLCAR) fs.writeFileSync(path.join(VOLCAR, `f${String(f).padStart(5, '0')}.${PNG ? 'png' : 'jpg'}`), buf);
      while (listos.has(sig) && !ffError) {
        if (!ff.stdin.write(listos.get(sig)) && !lleno) { lleno = true; ff.stdin.once('drain', () => { lleno = false; soltar(); }); }
        listos.delete(sig); sig++; prog.n++;
      }
      soltar();
    };
    let last = -1, lastT = Date.now();
    const tick = setInterval(() => {
      if (prog.n !== last) { last = prog.n; lastT = Date.now(); }
      else if (Date.now() - lastT > 90000) { console.error('\nSin avance en 90 s: prueba con --workers 1 o --cpu.'); process.exit(2); }
      process.stdout.write(avance(prog.n, N, (Date.now() - T) / 1000));
    }, 500);
    try {
      await Promise.all(pages.slice(0, W).map(({ p, cdp }) => dibujar(p, cdp, cola, entregar, prog)));
      ff.stdin.end();
      await codificado;
      if (ffError) throw ffError;
      if (sig !== fb) throw new Error(`se entregaron ${sig - fa} fotogramas de ${N}`);
    } finally { clearInterval(tick); soltar(); }
    verificar(OUT, N);
    const secs = (Date.now() - T) / 1000;
    console.log(`\r  ${N} fotogramas en ${secs.toFixed(1)} s (${(N / secs).toFixed(1)} fotogramas/s) → ${OUT}${prog.reintentos ? ` · ${prog.reintentos} capturas inestables repetidas` : ''}          `);
  } finally {
    if (ff && ff.exitCode === null) ff.kill();
    await Promise.all(browsers.map(cerrar)); server.close();
  }
  if (opt('escenas')) cutScenes(OUT, JSON.parse(fs.readFileSync(opt('escenas'))), opt('destino'));
  const pi = argv.indexOf('--portada');
  if (pi >= 0) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', argv[pi + 1], '-i', OUT, '-frames:v', '1', argv[pi + 2]]);
    console.log(`  → ${argv[pi + 2]} (portada)`);
  }
})().then(() => { if (colgado) process.exit(process.exitCode || 0); }).catch(e => { console.error('\n' + (e.stack || e)); process.exit(1); });
