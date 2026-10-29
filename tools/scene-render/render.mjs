#!/usr/bin/env node
// Renders a scene HTML (from build_scene, or any page following the scene contract in docs/CONTRACT.md) to video on
// this machine, with the Chrome installed here. Not used by the server; it holds no templates and no runtime.
//
//   node render.mjs <scene.html> <out.mp4> [options]
//   node render.mjs <scene.html> --fotos 0.5,2,4 --carpeta <dir>      stills (PNG) + hoja.jpg contact sheet, no video
// Options:
//   --gpu auto|vulkan|swiftshader|default   how Chrome draws (default auto: vulkan on Linux with a GPU, else Chrome's own)
//   --workers N        Chrome processes, each renders one stretch (default: threads / 2, at most 4)
//   --alfa             also <out>.mov: transparent layer (PNG in MOV, RGBA) from the same frames
//   --fps N            frames per second (default: the root's data-fps, else 30)
//   --fonts dir        where fonts/<file> comes from when the scene does not have it (default: the repo's vendor/fonts)
//   --chrome path      Chrome / Chromium binary (default: auto-detected on Linux, Windows and macOS)
//   --frames a-b       only frames a..b-1 (a test render)
// Output: H.264 High (level 4.0 up to 1080p, 5.1 above), yuv420p, BT.709 tags, +faststart; checked with ffprobe
// afterwards (codec, level, pixel format, colour tags, exact frame count) - exit code 3 when it does not meet it.
// The page may load only its own folder (and the fonts folder): any other request is refused and fails the render.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, promises as fs, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const VALUED = ['gpu', 'workers', 'fps', 'fonts', 'chrome', 'frames', 'fotos', 'carpeta'];
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const flag = (n) => argv.includes('--' + n);
const pos = argv.filter((a, i) => !a.startsWith('--') && !VALUED.includes((argv[i - 1] || '').slice(2)));
const [SRC, OUT] = pos;
const FOTOS = opt('fotos');
if (!SRC || (!OUT && !FOTOS)) {
  console.error('usage: node render.mjs <scene.html> <out.mp4> [--gpu auto|vulkan|swiftshader|default] [--workers N] [--alfa] [--fps N] [--fonts dir] [--chrome path]\n       node render.mjs <scene.html> --fotos 0.5,2 --carpeta dir');
  process.exit(1);
}
const ENTRY = path.resolve(SRC);
const ROOT = path.dirname(ENTRY);
const FONTS = path.resolve(opt('fonts', path.join(HERE, '..', '..', 'vendor', 'fonts')));
const ALFA = flag('alfa');
const CORES = os.cpus().length || 2;
const ORIGIN = 'https://scene.invalid';

// ---------- Chrome ----------
function findChrome() {
  const given = opt('chrome') || process.env.REEL_CHROME || process.env.CHROME_PATH;
  if (given) return given;
  const c = [];
  if (process.platform === 'win32') {
    for (const b of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)) c.push(path.join(b, 'Google/Chrome/Application/chrome.exe'), path.join(b, 'Chromium/Application/chrome.exe'));
  } else if (process.platform === 'darwin') {
    c.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else c.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium');
  return c.find((p) => existsSync(p));
}
const CHROME = findChrome();
if (!CHROME) { console.error('Chrome not found: install Google Chrome or Chromium, or pass --chrome <path>'); process.exit(1); }

function gpuMode() {
  const g = opt('gpu', 'auto');
  if (g !== 'auto') return g;
  if (process.platform !== 'linux') return 'default';
  const icd = ['/usr/share/vulkan/icd.d', '/etc/vulkan/icd.d'].some((d) => { try { return readdirSync(d).some((f) => f.endsWith('.json') && !/lvp|swiftshader/i.test(f)); } catch { return false; } });
  return existsSync('/dev/dri/renderD128') && icd && !existsSync('/.dockerenv') ? 'vulkan' : 'swiftshader';
}
const GPU = gpuMode();
const ARGS = ['--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--force-color-profile=srgb',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-networking',
  '--disable-component-update', '--disable-sync', '--no-pings', '--deny-permission-prompts',
  // nothing leaves the machine: a dead proxy for everything (loopback too) and a resolver that resolves nothing
  '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND',
  ...(existsSync('/.dockerenv') ? ['--no-sandbox'] : []),
  // vulkan: ANGLE on Vulkan (GL-EGL hangs some AMD cards); swiftshader: CPU raster with SwiftShader WebGL (about 2x
  // faster than ANGLE-on-SwiftShader for blurred 2D scenes, measured); default: Chrome's own choice
  ...(GPU === 'vulkan' ? ['--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
    : GPU === 'swiftshader' ? ['--disable-gpu', '--enable-unsafe-swiftshader'] : [])];

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' };

const html = readFileSync(ENTRY, 'utf8');
const tag = /<[a-z][^>]*\bdata-composition-id\b[^>]*>/i.exec(html)?.[0] ?? '';
const attr = (k) => { const m = new RegExp(`\\bdata-${k}\\s*=\\s*["']?([\\d.]+)`, 'i').exec(tag); return m ? Number(m[1]) : null; };
const VW = attr('width') ?? 1920, VH = attr('height') ?? 1080;
const FPS = Number(opt('fps', attr('fps') ?? 30));
const blocked = new Set(), missing = new Set(), errors = new Set();
/** a failure with its exit code: thrown, so the Chrome profiles and chunks are always removed */
class Exit extends Error { constructor(code, msg) { super(msg); this.code = code; } }

function inside(dir, rel) {
  if (!rel || rel.includes('\0') || rel.includes('\\') || rel.split('/').some((p) => !p || p === '.' || p === '..')) return null;
  const abs = path.resolve(dir, rel);
  return abs.startsWith(path.resolve(dir) + path.sep) ? abs : null;
}

async function answer(req) {
  const url = req.url();
  if (url.startsWith('data:') || url.startsWith('blob:')) return req.continue();
  let u = null;
  try { u = new URL(url); } catch { /* refused */ }
  if (!u || u.origin !== ORIGIN) { blocked.add(url.slice(0, 160)); return req.abort('blockedbyclient'); }
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  let file = inside(ROOT, rel);
  if (file && !existsSync(file) && rel.startsWith('fonts/')) file = inside(FONTS, rel.slice(6));
  if (!file) { blocked.add(url.slice(0, 160)); return req.abort('blockedbyclient'); }
  let body;
  try { body = await fs.readFile(file); } catch { if (!/favicon/.test(rel)) missing.add(rel); return req.respond({ status: 404, body: '' }); }
  return req.respond({ status: 200, contentType: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', body });
}

const browsers = [], profiles = [];
async function openPage(transparent) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'scene-render-'));
  profiles.push(profile);
  const br = await puppeteer.launch({ executablePath: CHROME, headless: true, pipe: true, userDataDir: profile, args: ARGS, ignoreDefaultArgs: ['--disable-popup-blocking', '--enable-automation'],
    defaultViewport: { width: VW, height: VH, deviceScaleFactor: 1 }, protocolTimeout: 120000 });
  browsers.push(br);
  const p = (await br.pages())[0] || (await br.newPage());
  br.on('targetcreated', (t) => { if (t.type() === 'page' && t !== p.target()) { blocked.add('popup ' + t.url()); t.page().then((x) => x && x.close()).catch(() => {}); } });
  await (await br.target().createCDPSession()).send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
  await p.setRequestInterception(true);
  p.on('request', (r) => answer(r).catch(() => r.abort('failed').catch(() => {})));
  p.on('pageerror', (e) => errors.add(String(e.message || e).slice(0, 200)));
  await p.evaluateOnNewDocument('window.__timelines = window.__timelines || {};');
  const cdp = await p.createCDPSession();
  if (transparent) await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await p.goto(`${ORIGIN}/${encodeURIComponent(path.basename(ENTRY))}`, { waitUntil: 'load', timeout: 60000 });
  try {
    await p.waitForFunction(() => {
      const r = document.querySelector('[data-composition-id]');
      return document.fonts.status === 'loaded' && (r ? !!window.__timelines[r.dataset.compositionId] : typeof window.renderAt === 'function');
    }, { timeout: 60000, polling: 100 });
  } catch {
    throw new Error(`the scene never registered its timeline (window.__timelines[id]) within 60 s${errors.size ? `; page errors: ${[...errors].slice(0, 3).join(' | ')}` : ''}`);
  }
  const info = await p.evaluate(async () => {
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    const anims = () => (document.getAnimations ? document.getAnimations() : []);
    const root = document.querySelector('[data-composition-id]');
    if (root) {
      const tl = window.__timelines[root.dataset.compositionId];
      tl.pause();
      const clips = [...root.querySelectorAll('[data-start]')].map((el) => ({ el, s: +el.dataset.start || 0, e: (+el.dataset.start || 0) + (+el.dataset.duration || 1e9) }));
      window.__seek = (t) => {
        for (const c of clips) c.el.style.visibility = t >= c.s && t < c.e ? '' : 'hidden';
        tl.seek(t + 1e-4, true); // +0.1 ms: GSAP does not apply the set() of the exact instant it is parked on
        for (const a of anims()) { try { a.pause(); a.currentTime = t * 1000; } catch {} }
      };
      return { dur: +root.dataset.duration || tl.duration() };
    }
    // canvas contract: canvas#out, DUR, renderAt(t), optional ready promise
    if (window.ready && window.ready.then) await window.ready;
    window.__seek = (t) => window.renderAt(t);
    // eslint-disable-next-line no-undef
    return { dur: Number(typeof DUR !== 'undefined' ? DUR : window.DUR) || 0 };
  });
  return { p, cdp, info, br };
}

const level = () => (Math.ceil(VW / 16) * Math.ceil(VH / 16) <= 8192 ? ['4.0', 40] : ['5.1', 51]);
const TAGS = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';
const X264 = (threads) => ['-c:v', 'libx264', '-profile:v', 'high', '-level:v', level()[0], '-preset', 'medium', '-refs', '3', '-bf', '2', '-g', '60', '-keyint_min', '60',
  '-sc_threshold', '0', '-crf', '16', '-threads', String(threads), '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];

function verify(file, frames) {
  const v = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries',
    'stream=codec_name,profile,level,pix_fmt,width,height,color_primaries,color_transfer,color_space,nb_read_packets', '-of', 'json', file]).toString()).streams[0];
  const bad = [];
  if (v.codec_name !== 'h264' || v.profile !== 'High') bad.push(`codec ${v.codec_name} ${v.profile}`);
  if (v.level !== level()[1]) bad.push(`level ${v.level} (must be ${level()[1]})`);
  if (v.pix_fmt !== 'yuv420p') bad.push(`pix_fmt ${v.pix_fmt}`);
  if (v.width !== VW || v.height !== VH) bad.push(`size ${v.width}x${v.height} (must be ${VW}x${VH})`);
  for (const k of ['color_primaries', 'color_transfer', 'color_space']) if (v[k] !== 'bt709') bad.push(`${k}=${v[k] || 'unknown'}`);
  if (Number(v.nb_read_packets) !== frames) bad.push(`${v.nb_read_packets} frames (must be ${frames})`);
  if (bad.length) throw new Exit(3, `FAILED check of ${file}: ${bad.join(', ')}`);
  console.log(`  checked: H.264 High ${level()[0]}, yuv420p, BT.709, ${v.nb_read_packets} frames`);
}

function ffmpeg(args) {
  const p = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
  return { p, done: new Promise((ok, ko) => p.on('close', (c) => (c === 0 ? ok() : ko(new Error(`ffmpeg exited with ${c}`))))) };
}

async function stills() {
  const dir = path.resolve(opt('carpeta', 'fotos'));
  await fs.mkdir(dir, { recursive: true });
  const { p, cdp } = await openPage(false);
  const ts = FOTOS.split(',').map(Number);
  await p.evaluate((t) => window.__seek(t), ts[0]);
  await cdp.send('Page.captureScreenshot', { format: 'png' });
  const files = [];
  for (const [i, t] of ts.entries()) {
    await p.evaluate((x) => window.__seek(x), t);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const f = path.join(dir, `f${String(i + 1).padStart(3, '0')}_${t}s.png`);
    await fs.writeFile(f, Buffer.from(data, 'base64'));
    files.push(f);
    console.log(`  ${t}s -> ${f}`);
  }
  const cols = Math.min(3, files.length);
  const at = (n, u) => (n ? Array.from({ length: n }, () => u).join('+') : '0');
  const scaled = files.map((_, i) => `[${i}:v]scale=480:-2,setsar=1,pad=iw+6:ih+6:3:3:color=0x222222[s${i}]`).join(';');
  const filter = files.length > 1 ? `${scaled};${files.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${files.length}:layout=${files.map((_, i) => `${at(i % cols, 'w0')}_${at(Math.floor(i / cols), 'h0')}`).join('|')}:fill=0x222222` : scaled.replace('[s0]', '');
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', filter, '-frames:v', '1', '-q:v', '3', path.join(dir, 'hoja.jpg')]);
  console.log(`  contact sheet -> ${path.join(dir, 'hoja.jpg')} (left to right, top to bottom)`);
}

async function video() {
  const T = Date.now();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'scene-chunks-'));
  try {
    const first = await openPage(ALFA);
    const total = Math.round(first.info.dur * FPS);
    const [fa, fb] = (opt('frames') || `0-${total}`).split('-').map(Number);
    const workers = Math.max(1, Math.min(Number(opt('workers', Math.max(1, Math.min(4, Math.floor(CORES / 2))))), Math.ceil((fb - fa) / 45)));
    const pages = [first, ...(await Promise.all(Array.from({ length: workers - 1 }, () => openPage(ALFA))))];
    const per = Math.ceil((fb - fa) / pages.length), threads = Math.max(1, Math.round(CORES / pages.length));
    console.log(`${path.basename(ENTRY)}: ${VW}x${VH}, ${fb - fa} frames at ${FPS} fps, ${pages.length} Chrome, ${GPU}, ${ALFA ? 'PNG + alpha' : 'JPEG 95'}`);
    let n = 0, last = -1, lastT = Date.now(), stalled = false;
    const tick = setInterval(() => {
      if (n !== last) { last = n; lastT = Date.now(); } else if (Date.now() - lastT > 90000 && !stalled) {
        // stuck: close the browsers, the waiting calls fail and the error below carries exit code 2
        stalled = true;
        browsers.forEach((b) => b.process()?.kill('SIGKILL'));
      }
      process.stdout.write(`\r  ${n}/${fb - fa}  ${(n / ((Date.now() - T) / 1000)).toFixed(1)} fps   `);
    }, 500);
    const chunks = [];
    try {
      await Promise.all(pages.map(async ({ p, cdp }, wi) => {
        const a = fa + wi * per, b = Math.min(fb, a + per);
        if (a >= b) return;
        const c = { mp4: path.join(tmp, `c${wi}.mp4`), mov: path.join(tmp, `c${wi}.mov`) };
        chunks[wi] = c;
        const input = ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', ALFA ? 'png' : 'mjpeg', '-i', 'pipe:0'];
        const ff = ffmpeg(ALFA
          ? [...input, '-filter_complex', `[0:v]format=rgba,split=2[a][b];color=c=black:s=${VW}x${VH}:r=${FPS}[bg];[bg][a]overlay=shortest=1,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,${TAGS}[v]`,
              '-map', '[v]', ...X264(threads), '-r', String(FPS), c.mp4, '-map', '[b]', '-c:v', 'png', '-pix_fmt', 'rgba', '-r', String(FPS), c.mov]
          : [...input, '-vf', `scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv,${TAGS}`, ...X264(threads), '-r', String(FPS), c.mp4]);
        const shot = () => cdp.send('Page.captureScreenshot', ALFA ? { format: 'png', optimizeForSpeed: true } : { format: 'jpeg', quality: 95, optimizeForSpeed: true });
        await p.evaluate((t) => window.__seek(t), a / FPS);
        await shot(); // sacrificial frame: the first capture after loading can come out incomplete
        for (let f = a; f < b; f++) {
          await p.evaluate((t) => window.__seek(t), f / FPS);
          const { data } = await shot();
          if (!ff.p.stdin.write(Buffer.from(data, 'base64'))) await new Promise((r) => ff.p.stdin.once('drain', r));
          n++;
        }
        ff.p.stdin.end();
        await ff.done;
      }));
    } catch (e) {
      if (stalled) throw new Exit(2, 'no progress for 90 s: try --workers 2 or --gpu swiftshader');
      throw e;
    } finally { clearInterval(tick); }
    if (blocked.size || missing.size) {
      throw new Exit(4, `the scene asked for files it does not have${blocked.size ? ` - refused: ${[...blocked].slice(0, 5).join(', ')}` : ''}${missing.size ? ` - missing: ${[...missing].slice(0, 5).join(', ')}` : ''}`);
    }
    const join = (files, out, extra) => {
      const list = path.join(tmp, path.basename(out) + '.txt');
      return fs.writeFile(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'))
        .then(() => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', ...extra, out]));
    };
    await fs.mkdir(path.dirname(path.resolve(OUT)), { recursive: true });
    const parts = chunks.filter(Boolean);
    await join(parts.map((c) => c.mp4), OUT, ['-movflags', '+faststart']);
    if (ALFA) await join(parts.map((c) => c.mov), OUT.replace(/\.[a-z0-9]+$/i, '') + '.mov', []);
    const secs = (Date.now() - T) / 1000;
    console.log(`\r  ${fb - fa} frames in ${secs.toFixed(1)} s (${((fb - fa) / secs).toFixed(1)} fps) -> ${OUT}          `);
    verify(OUT, fb - fa);
    if (errors.size) console.log(`  page errors: ${[...errors].slice(0, 5).join(' | ')}`);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {});
  }
}

try {
  await (FOTOS ? stills() : video());
} catch (e) {
  console.error('\n' + (e instanceof Exit ? e.message : e.stack || e));
  process.exitCode = e instanceof Exit ? e.code : 1;
} finally {
  await Promise.all(browsers.map((b) => b.close().catch(() => {})));
  for (const p of profiles) await fs.rm(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {});
}
