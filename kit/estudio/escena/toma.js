// Una toma grabada (o un avatar) como capa: cualquier video, cuadro exacto, en cualquier orden. Los cuadros los deja listos tomas.mjs.
// Anclas opcionales, de 0 a 1 sobre el cuadro de la toma: { cabeza: [x, y, radio], hombros: [[x, y], [x, y]] }. Con ellas la luz de color respeta a la persona y el acercamiento va a la cara.
import { lienzo } from './tres.js';
import { alfa, mez } from './color.js';
import { limita } from './tiempo.js';
import { nombreToma } from './toma_nombre.js';
const base = () => new URL(new URLSearchParams(location.search).get('pieza'), location.href), memo = {};
const baja = async (u, tipo) => { let mal; for (let i = 0; i < 4; i++) try { const r = await fetch(u); if (r.ok) return await r[tipo](); mal = new Error(`No está ${u.pathname}`); if (r.status === 404) break; } catch (e) { mal = e; await new Promise(k => setTimeout(k, 400 * (i + 1))); } throw mal; }; // con el computador cargado, una bajada puede fallar: se repite
/**
 * Abre una toma. Antes de dibujar, `await trae(de, a)` baja solo los segundos que hacen falta; `cuadro(t)` devuelve el lienzo con el cuadro exacto de ese segundo.
 * Pasado el final, vuelve yendo y viniendo, para que no salte.
 */
export const abreToma = (archivo, fps = 30) => memo[archivo + fps] ||= (async () => {
  const raiz = new URL('.', base()).href, rel = decodeURI(archivo.startsWith(raiz) ? archivo.slice(raiz.length) : archivo), dir = new URL(`salida/_tomas/${encodeURIComponent(nombreToma(rel, fps))}/`, base()), { n, trozo } = await baja(new URL('toma.json', dir), 'json').catch(() => { throw new Error(`La toma «${rel}» no está preparada. Usa las órdenes de estudio.mjs, que la preparan solas.`); });
  const fotos = [], trozos = {}, cual = t => { const v = Math.max(1, 2 * n - 2); let i = Math.floor(t * fps + 1e-3); i = ((i % v) + v) % v; return i >= n ? v - i : i; };
  const trozoDe = k => trozos[k] ||= (async () => {
    const d = new Uint8Array(await baja(new URL(`${k}.cuadros`, dir), 'arrayBuffer')), cortes = [0]; for (let i = d.indexOf(0xff); i >= 0 && i < d.length - 3; i = d.indexOf(0xff, i + 1)) if (d[i + 1] === 0xd9 && d[i + 2] === 0xff && d[i + 3] === 0xd8) cortes.push(i + 2); cortes.push(d.length);
    await Promise.all(cortes.slice(1).map((fin, i) => new Promise((ok, mal) => { const f = new Image(); f.onload = () => { fotos[k * trozo + i] = f; ok(); }; f.onerror = () => mal(new Error(`Cuadro ${k * trozo + i} de «${rel}» dañado.`)); f.src = URL.createObjectURL(new Blob([d.subarray(cortes[i], fin)], { type: 'image/jpeg' })); })));
  })();
  await trozoDe(0); const w = fotos[0].naturalWidth, h = fotos[0].naturalHeight, c = lienzo(w, h), x = c.getContext('2d', { alpha: false }); let puesto = -1;
  return { n, w, h, dur: n / fps, async trae(de = 0, a = n / fps) { const k = new Set(); for (let t = de - .1; t <= a + .1; t += 1 / fps) k.add(Math.floor(cual(t) / trozo)); await Promise.all([...k].map(trozoDe)); return this; },
    cuadro(t) { const i = cual(t); if (i !== puesto) { if (!fotos[i]) throw new Error(`Falta traer el segundo ${t.toFixed(2)} de «${rel}»: await toma.trae(de, a) antes de dibujar.`); x.drawImage(fotos[i], 0, 0); puesto = i; } return c; } };
})();
/** Qué parte de la toma se ve en una caja w×h: llena la caja, con `zoom` hacia el foco y la cara siempre dentro. */
export function encuadreToma(M, w, h, { zoom = 1, foco = [.5, .42] } = {}) { const k = Math.max(w / M.w, h / M.h) * zoom, a = w / k, b = h / k, fx = limita(foco[0] * M.w - a / 2, 0, M.w - a), fy = limita(foco[1] * M.h - b * .42, 0, M.h - b); return [fx, fy, a, b]; }
/** Luz de la toma editada: dos luces de color a los lados que tiñen el fondo y respetan a la persona, y una lámpara. Se calcula una vez. */
export function luzDeToma(L, anclas) {
  const W = 270, H = 480, tinte = lienzo(W, H, x => { const g = x.createLinearGradient(0, H * .3, W, H * .5); g.addColorStop(0, L.izq); g.addColorStop(.42, mez(L.izq, L.der, .55)); g.addColorStop(1, L.der); x.fillStyle = g; x.fillRect(0, 0, W, H); const s = x.createLinearGradient(0, 0, 0, H); s.addColorStop(0, alfa(L.arriba, .8)); s.addColorStop(.34, alfa(L.arriba, .05)); s.addColorStop(.62, alfa(L.arriba, .1)); s.addColorStop(1, alfa(L.arriba, .85)); x.fillStyle = s; x.fillRect(0, 0, W, H);
    if (anclas?.cabeza) { const [cx, cy, r = .2] = anclas.cabeza, hs = anclas.hombros || [[cx - .3, cy + .3], [cx + .3, cy + .3]], piel = mez('#ffffff', L.izq, .06), suave = (x0, y0, rx, ry) => { x.save(); x.translate(x0 * W, y0 * H); x.scale(1, ry * H / (rx * W)); const q = x.createRadialGradient(0, 0, rx * W * .45, 0, 0, rx * W * 1.12); for (let i = 0; i <= 8; i++) { const k = i / 8; q.addColorStop(k, alfa(piel, (1 - k * k * (3 - 2 * k)))); } x.fillStyle = q; x.beginPath(); x.arc(0, 0, rx * W * 1.15, 0, 7); x.fill(); x.restore(); };
      const mx = (hs[0][0] + hs[1][0]) / 2, my = (hs[0][1] + hs[1][1]) / 2, an = Math.abs(hs[1][0] - hs[0][0]) / 2; suave(mx, my + .16, an * .92, .22); suave(cx, cy, r, r * W / H * 1.16); } });
  const brillo = lienzo(W, H, x => { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); for (const [a, b, r, c, k] of [[-.04, .34, .62, L.lampara || L.izq, .62], [1.06, .5, .5, L.der, .4]]) { const g = x.createRadialGradient(a * W, b * H, 0, a * W, b * H, r * W); for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, alfa(c, k * Math.exp(-i * i / 22) * (1 - i / 10))); x.fillStyle = g; x.fillRect(0, 0, W, H); } });
  return { tinte, brillo, filtro: L.filtro || 'contrast(1.16) saturate(1.12) brightness(1.03)' };
}
/** Pinta la toma en 0,0 – w,h. Con `luz` (de luzDeToma) sale editada; sin ella, cruda. */
export function pintaToma(x, M, t, w, h, { zoom, foco, luz } = {}) {
  const c = M.cuadro(t), q = encuadreToma(M, w, h, { zoom, foco }); if (!luz) { x.drawImage(c, ...q, 0, 0, w, h); return; } x.save(); x.filter = luz.filtro; x.drawImage(c, ...q, 0, 0, w, h); x.filter = 'none'; const kx = luz.tinte.width / M.w, ky = luz.tinte.height / M.h, r = [q[0] * kx, q[1] * ky, q[2] * kx, q[3] * ky];
  x.globalCompositeOperation = 'multiply'; x.drawImage(luz.tinte, ...r, 0, 0, w, h); x.globalCompositeOperation = 'screen'; x.drawImage(luz.brillo, ...r, 0, 0, w, h); x.restore();
}
