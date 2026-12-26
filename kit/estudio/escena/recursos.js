// Imágenes, iconos y logo. Todo se carga antes de dibujar.
import { lienzo, textura } from './tres.js';
import { lumRGB } from './color.js';
const memo = {}, una = (k, f) => memo[k] ||= f();
export const imagen = src => una('i' + src, () => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error(`No pude abrir la imagen «${decodeURI(src.split('/').slice(-2).join('/'))}». Revisa la ruta en pieza.json.`)); i.src = src; }));
const ICONOS = new URL('../../estilos/cine-producto/iconos/', import.meta.url);
const PROPIOS = new Set(['tijeras']); // dibujados aquí, en escena/iconos/: mandan sobre los del kit
/** Icono del kit (Lucide) en el color y grosor pedidos. */
export const icono = (n, color = '#000', grueso = 2, lado = 256) => una(`c${n}${color}${grueso}${lado}`, async () => {
  const r = await fetch(PROPIOS.has(n) ? new URL(`./iconos/${n}.svg`, import.meta.url) : new URL(n + '.svg', ICONOS)); if (!r.ok) throw new Error(`No hay icono «${n}». Los que hay: kit/estilos/cine-producto/iconos/`); const s = (await r.text()).replace(/currentColor/g, color).replace(/stroke-width="[^"]*"/, `stroke-width="${grueso}"`).replace(/width="24"/, `width="${lado}"`).replace(/height="24"/, `height="${lado}"`);
  return imagen('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s));
});
/** Mira un logo: proporción real sin aire alrededor y luminosidad media, para saber sobre qué fondo se lee. */
export const logo = src => una('l' + src, async () => {
  const i = await imagen(src), k = 640 / Math.max(i.width || 640, i.height || 640), w = Math.round((i.width || 640) * k), h = Math.round((i.height || 640) * k), c = lienzo(w, h, x => x.drawImage(i, 0, 0, w, h)), d = c.getContext('2d').getImageData(0, 0, w, h).data; let x0 = w, x1 = 0, y0 = h, y1 = 0, s = 0, n = 0; const tonos = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (y * w + x) * 4; if (d[q + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); const l = lumRGB(d[q], d[q + 1], d[q + 2]); s += l; if (n++ % 7 === 0) tonos.push(l); } }
  return { img: i, rec: [x0 / k, y0 / k, (x1 - x0 + 1) / k, (y1 - y0 + 1) / k], prop: (x1 - x0 + 1) / (y1 - y0 + 1), lum: s / Math.max(1, n),
    /** Parte del logo (0 a 1) que se perdería sobre un fondo de esa luminosidad. */
    pierde: f => tonos.filter(l => (Math.max(l, f) + .05) / (Math.min(l, f) + .05) < 2.2).length / Math.max(1, tonos.length) };
});
export const cubre = (c, img, x, y, w, h, fx = .5, fy = .5) => { const k = Math.max(w / img.width, h / img.height), a = w / k, b = h / k; c.drawImage(img, (img.width - a) * fx, (img.height - b) * fy, a, b, x, y, w, h); };
export { textura };
