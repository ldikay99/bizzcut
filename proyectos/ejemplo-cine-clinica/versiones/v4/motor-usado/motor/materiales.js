// Texturas y piezas hechas por código: mesa, hoja, bloque con icono o logo, lápiz, y la pantalla de «lista».
import * as T from 'three';
import { azar } from './fisica.js';
const AQUI = new URL('..', import.meta.url).href;
export const lienzo = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return tex(c); };
export const tex = c => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 16; return t; };
export const img = async u => { const i = new Image(); i.src = u; try { await i.decode(); } catch { throw new Error(`No pude abrir la imagen «${u}». Revisa el nombre en pieza.json.`); } return i; };
/** «icono:cafe» o un archivo del proyecto → imagen. Los iconos se pintan del color pedido. */
export async function dibujo(ref, base, color = '#fff') {
  if (!ref.startsWith('icono:')) return { im: await img(new URL(ref, base).href), icono: false };
  const u = `${AQUI}iconos/${ref.slice(6)}.svg`, r = await fetch(u); if (!r.ok) throw new Error(`No existe el icono «${ref.slice(6)}». Los que hay: kit/estilos/cine-producto/iconos/`);
  const s = (await r.text()).replace('currentColor', color).replace(/width="24"/, 'width="960"').replace(/height="24"/, 'height="960"').replace('stroke-width="2"', 'stroke-width="1.9"');
  return { im: await img('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s)), icono: true };
}
const mezcla = (a, b, k) => { const p = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }, A = p(a), B = p(b); return `rgb(${A.map((x, i) => Math.round(x + (B[i] - x) * k)).join(',')})`; };
export { mezcla };

// ---------- mesa ----------
const MESAS = { madera: ['#4a2e1c', [15, 7, 3], [176, 116, 70]], 'madera-clara': ['#9a7348', [60, 34, 14], [226, 184, 132]], negra: ['#17181b', [0, 0, 0], [70, 74, 82]] };
export function mesa(o = {}) {
  const nom = o.material || 'madera', lisa = nom === 'color', [f0, osc, cla] = MESAS[nom] || [o.color || '#23303f', [0, 0, 0], [255, 255, 255]];
  if (!MESAS[nom] && !lisa) throw new Error(`mesa.material «${nom}» no existe: usa ${Object.keys(MESAS).join(', ')} o color`);
  const pinta = (fondo, os, cl) => lienzo(2048, 2048, (x, w, h) => {
    x.fillStyle = fondo; x.fillRect(0, 0, w, h); const q = azar(9); if (lisa) { for (let i = 0; i < 26000; i++) { x.fillStyle = q() < .5 ? os(.05) : cl(.04); x.fillRect(q() * w, q() * h, 1 + q() * 3, 1 + q() * 3); } return; }
    for (let i = 0; i < 5200; i++) {
      const y = q() * h, a = .02 + q() * .09; x.strokeStyle = q() < .58 ? os(a) : cl(a * .7); x.lineWidth = .5 + q() * q() * 4;
      x.beginPath(); const f = .0010 + q() * .0010, k = 6 + q() * 16, p = y * .005, a0 = q() * w * .6, a1 = a0 + w * (.25 + q() * .75); for (let u = a0; u <= a1; u += 24) x.lineTo(u, y + Math.sin(u * f * 2 + p) * k + Math.sin(u * f * 7 + p * 2) * k * .18); x.stroke();
    }
    for (let i = 0; i < 9000; i++) { x.fillStyle = os(.10 + q() * .22); x.fillRect(q() * w, q() * h, 5 + q() * 26, .8 + q()); }
  });
  const c = pinta(f0, a => `rgba(${osc},${a})`, a => `rgba(${cla},${a})`), b = pinta('#999', a => `rgba(0,0,0,${a * 1.6})`, a => `rgba(255,255,255,${a})`); b.colorSpace = T.NoColorSpace;
  for (const t of [c, b]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 3); } return [c, b];
}

// ---------- hoja: lo que hay sobre la mesa ----------
export const HOJA = [1914, 1371];
const TRAZOS = {
  semana(x, w, h) { const a = 96, b = 150, cw = (w - a * 2) / 7, ch = (h - b - a) / 6; x.lineWidth = 9; x.strokeRect(a, 60, w - a * 2, h - 60 - a); x.lineWidth = 4; for (let i = 1; i < 7; i++) { x.beginPath(); x.moveTo(a + cw * i, 60); x.lineTo(a + cw * i, h - a); x.stroke(); } for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(a, b + ch * i); x.lineTo(w - a, b + ch * i); x.stroke(); }
    const q = azar(4); x.lineWidth = 7; for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) if (q() < .45) garabato(x, a + cw * i + 26, b + ch * j + ch * .5, cw * (.35 + q() * .35), q); },
  lista(x, w, h) { const q = azar(8); x.lineWidth = 10; garabato(x, 150, 140, 620, q); for (let i = 0; i < 9; i++) { const y = 270 + i * 112; x.lineWidth = 7; x.strokeRect(150, y - 28, 52, 52); if (q() < .5) { x.beginPath(); x.moveTo(160, y); x.lineTo(175, y + 16); x.lineTo(200, y - 26); x.stroke(); } garabato(x, 250, y, 500 + q() * 900, q); x.lineWidth = 2; x.beginPath(); x.moveTo(120, y + 52); x.lineTo(w - 120, y + 52); x.stroke(); } },
  cuadricula(x, w, h) { for (let i = 0; i * 64 < w; i++) { x.lineWidth = i % 4 ? 1.5 : 4; x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.stroke(); } for (let i = 0; i * 64 < h; i++) { x.lineWidth = i % 4 ? 1.5 : 4; x.beginPath(); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); } },
};
function garabato(x, a, y, largo, q) { x.beginPath(); x.moveTo(a, y); for (let u = 0; u < largo; u += 16) x.lineTo(a + u, y + Math.sin(u * .19 + q() * 2) * (5 + q() * 11)); x.stroke(); }
/** → { papel, lineas }: la hoja normal y sus líneas solas (se encienden al final). */
export async function hoja(o = {}, base) {
  const [w, h] = HOJA; if (o.imagen) { const im = await img(new URL(o.imagen, base).href), pon = (x, f) => { const e = Math.max(w / im.width, h / im.height); x.filter = f; x.drawImage(im, (w - im.width * e) / 2, (h - im.height * e) / 2, im.width * e, im.height * e); x.filter = 'none'; }; return { papel: lienzo(w, h, x => pon(x, 'none')), lineas: lienzo(w, h, x => pon(x, 'grayscale(1) invert(1) contrast(1.8) brightness(.8)')) }; }
  const f = TRAZOS[o.dibujo || 'semana']; if (!f) throw new Error(`hoja.dibujo «${o.dibujo}» no existe: usa ${Object.keys(TRAZOS).join(', ')} o hoja.imagen`);
  const pon = (fondo, tinta) => lienzo(w, h, x => { x.fillStyle = fondo; x.fillRect(0, 0, w, h); x.strokeStyle = tinta; x.lineCap = x.lineJoin = 'round'; f(x, w, h); }); return { papel: pon(o.color || '#f2efe8', o.tinta || '#44546b'), lineas: pon('#000', '#fff') };
}

// ---------- bloque ----------
export const redondo = (w, h, r) => { const s = new T.Shape(), a = -w / 2, b = -h / 2; s.moveTo(a + r, b); s.lineTo(a + w - r, b); s.quadraticCurveTo(a + w, b, a + w, b + r); s.lineTo(a + w, b + h - r); s.quadraticCurveTo(a + w, b + h, a + w - r, b + h); s.lineTo(a + r, b + h); s.quadraticCurveTo(a, b + h, a, b + h - r); s.lineTo(a, b + r); s.quadraticCurveTo(a, b, a + r, b); return s; };
export const uv = (g, w, h) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); return g; };
export const E = .86;
/** o: { dibujo: 'icono:…' | archivo, color, material, lleno } */
export async function bloque(o, base) {
  const col = o.color || '#3b6fd4', { im, icono } = await dibujo(o.dibujo, base, o.tinta || '#ffffff');
  const t = lienzo(1024, 1024, x => {
    if (icono) { const g = x.createLinearGradient(0, 0, 700, 1024); g.addColorStop(0, mezcla(col, '#ffffff', .16)); g.addColorStop(1, mezcla(col, '#000000', .22)); x.fillStyle = g; } else x.fillStyle = o.fondo || '#ffffff';
    x.fillRect(0, 0, 1024, 1024); x.imageSmoothingQuality = 'high'; const L = icono ? 560 : o.lleno ? 1024 : 720, w = im.naturalWidth || 1024, h = im.naturalHeight || 1024, e = (o.lleno ? Math.max : Math.min)(L / w, L / h);   // siempre a escala uniforme: un logo no se deforma
    x.drawImage(im, 512 - w * e / 2, 512 - h * e / 2, w * e, h * e); });
  const g = new T.Group(), L = 1.5, cara = new T.Mesh(uv(new T.ShapeGeometry(redondo(L, L, .33), 32), L, L), new T.MeshPhysicalMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .4, roughness: .46, clearcoat: .5, clearcoatRoughness: .12, color: 0x595959, toneMapped: false, envMapIntensity: .6 }));
  cara.position.z = .2315; g.add(cara);
  const M = { vidrio: () => ({ transmission: .9, thickness: .35, ior: 1.45, roughness: .07, attenuationColor: new T.Color(mezcla(col, '#ffffff', .25)), attenuationDistance: 1.1, envMapIntensity: 1.8 }), metal: () => ({ color: 0xc9ccd2, metalness: 1, roughness: .28, envMapIntensity: 2.4 }), madera: () => ({ color: 0xa9774a, roughness: .62 }), plastico: () => ({ color: new T.Color(col), roughness: .34, clearcoat: .8, clearcoatRoughness: .15 }), ceramica: () => ({ color: 0xf1ede4, roughness: .25, clearcoat: 1, clearcoatRoughness: .08 }) }[o.material || 'vidrio'];
  if (!M) throw new Error(`material «${o.material}» no existe para un bloque: vidrio, metal, madera, plastico o ceramica`);
  const v = new T.Mesh(new T.ExtrudeGeometry(redondo(L, L, .34), { depth: .34, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelSegments: 6, curveSegments: 20 }).translate(0, 0, -.17), new T.MeshPhysicalMaterial(M()));
  v.castShadow = true; g.add(v); g.scale.setScalar(E); return { g, cara };
}
export function lapiz(color = '#1d3a5f') {
  const g = new T.Group(), m = (c, r = .5, me = 0) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: me }), c = (a, b, l, y, mat, n = 6) => { const o = new T.Mesh(new T.CylinderGeometry(a, b, l, n), mat); o.position.y = y; o.castShadow = true; g.add(o); };
  c(.07, .07, 3.2, 0, m(color, .35)); c(.072, .072, .25, 1.72, m(0xb8b8b8, .3, 1), 24); c(.066, .066, .2, 1.94, m(0xb05a50, .9), 24); c(.07, .018, .32, -1.76, m(0xd2a679, .8), 24); c(.018, .003, .09, -1.96, m(0x151515, .5), 12);
  const h = new T.Group(); g.rotation.x = Math.PI / 2; h.add(g); h.scale.setScalar(.78); return { h, g };
}

// ---------- pantalla «lista»: una app de ejemplo dibujada, para cuando no hay captura ----------
export function lista(o, marca, t, W = 1080, H = 1920) {
  if (!o._c) { o._c = document.createElement('canvas'); o._c.width = W; o._c.height = H; o._x = o._c.getContext('2d'); }
  const x = o._x, col = marca.color; x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#e9edf4'; x.fillRect(0, 0, W, H);
  x.fillStyle = mezcla(col, '#000000', .74); x.beginPath(); x.roundRect(0, 1160, W, H, [44, 44, 0, 0]); x.fill();   // abajo va el texto
  x.fillStyle = col; x.fillRect(0, 0, W, 330); x.fillStyle = 'rgba(255,255,255,.75)'; x.font = '600 34px Jakarta'; x.textBaseline = 'alphabetic'; x.fillText(marca.nombre, 84, 226); x.fillStyle = '#fff'; x.font = '800 62px Jakarta'; x.fillText(o.titulo || '', 84, 296);
  x.save(); x.beginPath(); x.rect(0, 0, W, 1160); x.clip();      // las filas entran desde abajo sin cruzar el texto
  const n = o.filas.length, alto = Math.min(172, 770 / n - 20);
  o.filas.forEach((f, j) => { const k = 1 - Math.pow(1 - Math.min(1, Math.max(0, (t - o._t[j]) / .34)), 4); if (k <= 0) return; const y = 366 + j * (alto + 20) + (1 - k) * 260; x.globalAlpha = Math.min(1, k * 1.6);
    x.shadowColor = 'rgba(20,34,60,.16)'; x.shadowBlur = 26; x.shadowOffsetY = 8; const luz = o._llega === j ? Math.min(1, k * 2) * Math.exp(-Math.max(0, t - o._t[j] - .5) * 1.5) : 0; x.fillStyle = mezcla('#ffffff', f[3] || col, .30 * luz); x.beginPath(); x.roundRect(76, y, W - 152, alto, 28); x.fill(); x.shadowColor = 'transparent';
    x.fillStyle = f[3] || col; x.beginPath(); x.roundRect(76, y, 14, alto, [28, 0, 0, 28]); x.fill(); x.fillStyle = '#16233a'; x.font = '800 44px Jakarta'; x.fillText(f[0], 124, y + alto * .43 + 14); x.fillText(f[1], 312, y + alto * .43); if (f[2]) { x.fillStyle = '#5b6b84'; x.font = '600 34px Jakarta'; x.fillText(f[2], 312, y + alto * .43 + 48); } x.globalAlpha = 1; });
  x.restore(); return o._c;
}
