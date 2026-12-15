#!/usr/bin/env node
// Imágenes fijas de páginas HTML/CSS/canvas, rápido: un solo Chrome (solo CPU), páginas en paralelo,
// sin esperas fijas (document.fonts.ready + window.LISTO si la página la define), un .jpg por imagen a tamaño exacto.
//   node rapido.mjs --tam 1080x1920 --salida carpeta/ pagina.html#tema1 pagina.html#tema2 otra.html
//   → carpeta/tema1.jpg, carpeta/tema2.jpg, carpeta/otra.jpg
// Opciones: --vista (todo a media escala en una sola hoja: carpeta/vista.jpg)  --escala N (render interno, def. 1;
//   2 = supermuestreo reducido dentro de Chrome)  --paralelo N (def. 4)  --calidad N (def. 93)  --png (sin pérdida)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(aqui, '../../herramientas/') + '/');
const puppeteer = require('puppeteer-core');

const o = { tam: '1080x1920', salida: '.', escala: 1, paralelo: Math.min(4, Math.max(1, os.cpus().length >> 1)), calidad: 93, vista: false, png: false };
const entradas = [];
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) {
  const k = a[i];
  if (k === '--vista' || k === '--png') o[k.slice(2)] = true;
  else if (k.startsWith('--')) { if (!(k.slice(2) in o) || a[i + 1] === undefined) { console.error('opción desconocida o sin valor: ' + k); process.exit(2); } o[k.slice(2)] = a[++i]; }
  else entradas.push(k);
}
const [W, H] = String(o.tam).toLowerCase().split('x').map(Number);
if (!entradas.length || !W || !H) { console.error('uso: node rapido.mjs --tam 1920x1080 --salida carpeta/ [--vista] pagina.html#tema ...'); process.exit(2); }
const escala = o.vista ? 0.5 : Number(o.escala), calidad = Number(o.calidad), ext = o.png ? 'png' : 'jpg';
const salida = path.resolve(o.salida); fs.mkdirSync(salida, { recursive: true });

const usados = new Set();
const trabajos = entradas.map(e => {
  const j = e.indexOf('#'), arch = path.resolve(j < 0 ? e : e.slice(0, j)), tema = j < 0 ? '' : e.slice(j + 1);
  if (!fs.existsSync(arch)) { console.error('no existe: ' + arch); process.exit(2); }
  let n = (tema || path.basename(arch, path.extname(arch))).replace(/[^\w.-]+/g, '_'), b = n, k = 2;
  while (usados.has(n)) n = b + '_' + k++;
  usados.add(n);
  return { url: pathToFileURL(arch).href + (tema ? '#' + tema : ''), n };
});

const t0 = performance.now(), ms = t => ((performance.now() - t) / 1000).toFixed(2) + ' s';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true,
  args: ['--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--no-first-run', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio', '--force-color-profile=srgb'],
});
const tChrome = ms(t0);
const tipo = o.png ? { type: 'png' } : { type: 'jpeg', quality: calidad };
let aux = null;                      // página auxiliar: arma la hoja de --vista dentro de Chrome
const auxiliar = async () => aux ??= browser.newPage();
const reducir = async (page, b64) => page.evaluate(async (b64, W, H, mime, q) => {
  const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob(), { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' });
  const c = new OffscreenCanvas(W, H); c.getContext('2d').drawImage(bm, 0, 0);
  const u = new Uint8Array(await (await c.convertToBlob({ type: mime, quality: q })).arrayBuffer());
  let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return btoa(s);
}, b64, W, H, o.png ? 'image/png' : 'image/jpeg', calidad / 100);

const hechas = [];
let cola = Promise.resolve();
const turno = () => { let soltar; const antes = cola; cola = new Promise(r => soltar = r); return antes.then(() => soltar); };
async function una({ url, n }, i) {
  const t = performance.now(), page = await browser.newPage();
  try {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewport({ width: W, height: H, deviceScaleFactor: escala });
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      if (window.LISTO && typeof window.LISTO.then === 'function') await window.LISTO;
      await Promise.all([...document.images].map(im => im.decode ? im.decode().catch(() => {}) : 0));
      await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 250); });  // rAF no corre en pestañas de fondo
    });
    const soltar = await turno();      // cargar va en paralelo; la foto, de una en una (Chrome solo pinta la pestaña activa)
    try {
    await page.bringToFront();
    const clip = { x: 0, y: 0, width: W, height: H }, dest = path.join(salida, n + '.' + ext);
    if (o.vista) hechas[i] = { n, b64: await page.screenshot({ type: 'jpeg', quality: 85, clip, encoding: 'base64', optimizeForSpeed: true }) };
    else if (escala === 1) await page.screenshot({ ...tipo, clip, path: dest });
    else fs.writeFileSync(dest, Buffer.from(await reducir(page, await page.screenshot({ type: 'png', clip, encoding: 'base64', optimizeForSpeed: true })), 'base64'));
    console.log(`  ${ms(t).padStart(8)}  ${o.vista ? n : dest}${errores.length ? '   [error en la página: ' + errores[0] + ']' : ''}`);
    } finally { soltar(); }
  } finally { await page.close().catch(() => {}); }
}
let sig = 0, fallo = 0;
await Promise.all(Array.from({ length: Math.min(Number(o.paralelo), trabajos.length) }, async () => {
  while (sig < trabajos.length) { const i = sig++; try { await una(trabajos[i], i); } catch (e) { fallo = 1; console.error(`  FALLO ${trabajos[i].n}: ${e.message}`); } }
}));
if (o.vista) {
  const ok = hechas.filter(Boolean), w = Math.round(W * escala), h = Math.round(H * escala), g = 12, rot = 26;
  const cols = Math.min(ok.length, Math.max(1, Math.round(Math.sqrt(ok.length * h / w) * (w > h ? 0.75 : 1.6))));
  const b64 = await (await auxiliar()).evaluate(async (ims, w, h, g, rot, cols) => {
    const fil = Math.ceil(ims.length / cols), c = new OffscreenCanvas(g + cols * (w + g), g + fil * (h + rot + g)), x = c.getContext('2d');
    x.fillStyle = '#1b1b1b'; x.fillRect(0, 0, c.width, c.height); x.font = '600 16px sans-serif'; x.textBaseline = 'middle';
    for (let i = 0; i < ims.length; i++) {
      const X = g + (i % cols) * (w + g), Y = g + Math.floor(i / cols) * (h + rot + g);
      x.drawImage(await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + ims[i].b64)).blob()), X, Y + rot);
      x.fillStyle = '#eee'; x.fillText(ims[i].n, X + 2, Y + rot / 2);
    }
    const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .86 })).arrayBuffer());
    let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  }, ok, w, h, g, rot, cols);
  fs.writeFileSync(path.join(salida, 'vista.jpg'), Buffer.from(b64, 'base64'));
  console.log('  hoja: ' + path.join(salida, 'vista.jpg'));
}
await browser.close();
console.log(`total ${ms(t0)}  (${trabajos.length} imágenes, Chrome arrancó en ${tChrome}, escala ${escala}, paralelo ${o.paralelo}, carga del sistema ${os.loadavg()[0].toFixed(1)})`);
process.exit(fallo);
