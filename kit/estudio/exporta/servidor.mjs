// Servidor local: entrega los archivos del repo a Chrome y recibe los cuadros que la página dibuja.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { EXTRA, RAIZ, rutaWeb } from './sistema.mjs';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webm': 'video/webm' };

export async function abreServidor() {
  const clave = randomBytes(12).toString('hex');       // solo nuestra página puede mandar cuadros
  const buzones = new Map();
  let siguiente = 0;

  const servidor = http.createServer((req, res) => {
    const fin = (codigo, texto = '') => { res.writeHead(codigo, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(texto); };
    let ruta;
    try { ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return fin(400); }
    if (req.method === 'POST') {
      const recibe = buzones.get(ruta);
      if (!recibe) { req.resume(); return fin(410, 'el tramo ya se cerró'); }
      return recibe(req).then(() => fin(204), e => { req.resume(); fin(500, String(e?.message || e)); });
    }
    const deExtra = EXTRA && ruta.startsWith('/__extra/'), base = deExtra ? EXTRA : RAIZ, archivo = path.join(base, deExtra ? ruta.slice(9) : ruta), rel = path.relative(base, archivo);
    // Nada fuera del repo o de EXPORTA_RAIZ, ni archivos ocultos (.env, .git).
    if (rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).some(p => p.startsWith('.'))) return fin(403);
    fs.stat(archivo, (e, s) => {
      if (e || !s.isFile()) return fin(404);
      const cab = { 'Content-Type': TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
      const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');   // los <video> piden por partes
      const a = r ? +r[1] : 0, b = r && r[2] ? Math.min(+r[2], s.size - 1) : s.size - 1;
      if (r && a >= s.size) return fin(416);
      res.writeHead(r ? 206 : 200, { ...cab, 'Content-Length': b - a + 1, ...(r ? { 'Content-Range': `bytes ${a}-${b}/${s.size}` } : {}) });
      if (!s.size) return res.end();
      fs.createReadStream(archivo, { start: a, end: b }).on('error', () => res.destroy()).pipe(res);
    });
  });
  servidor.keepAliveTimeout = 60000;
  await new Promise((ok, mal) => servidor.once('error', mal).listen(0, '127.0.0.1', ok));
  const origen = `http://127.0.0.1:${servidor.address().port}`;

  return {
    origen,
    /** Dirección de una página del repo o de EXPORTA_RAIZ. */
    direccion(pagina, consulta = {}) {
      const q = new URLSearchParams(Object.entries(consulta || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
      return `${origen}${rutaWeb(path.resolve(RAIZ, pagina))}${q ? '?' + q : ''}`;
    },
    /** Abre un buzón: `recibe(req)` se llama con cada envío. */
    buzon(recibe) {
      const ruta = `/__exporta/${clave}/${siguiente++}`;
      buzones.set(ruta, recibe);
      return { ruta, cierra: () => buzones.delete(ruta) };
    },
    cierra() { servidor.closeAllConnections(); return new Promise(ok => servidor.close(ok)); },
  };
}
