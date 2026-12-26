// De un logo cualquiera (SVG o PNG) o un icono del kit a piezas con volumen y canto inflado, listas para metal o vidrio.
// Lo separa solo: por color y por manchas sueltas. Medida propia: el logo entero cabe en 5,6 × 4,5 unidades, centrado en el origen.
import { THREE, lienzo } from '../tres.js';
import { volumen } from '../traza.js';
import { imagen, icono, logo } from '../recursos.js';
import { hex, rgb } from '../color.js';
import { azar } from '../tiempo.js';
const AIRE = 14, TOPE = 28;
/** Colores planos del dibujo, del que más ocupa al que menos. Si son muchos (degradado o foto), devuelve uno solo. */
function colores(d, n) {
  const H = new Map(); let tot = 0; for (let i = 0; i < n; i++) if (d[i * 4 + 3] > 220) { const k = d[i * 4] >> 4 << 8 | d[i * 4 + 1] >> 4 << 4 | d[i * 4 + 2] >> 4, h = H.get(k) || [0, 0, 0, 0]; h[0]++; for (let c = 0; c < 3; c++) h[c + 1] += d[i * 4 + c]; H.set(k, h); tot++; }
  const C = []; for (const h of [...H.values()].sort((a, b) => b[0] - a[0])) { const c = [h[1] / h[0], h[2] / h[0], h[3] / h[0]], j = C.find(q => Math.hypot(...q.c.map((v, i) => v - c[i])) < 64); if (j) j.n += h[0]; else if (h[0] > tot * .006) C.push({ c, n: h[0] }); }
  const g = C.filter(q => q.n > tot * .02); return g.length > 5 || !g.length ? [C[0]?.c || [255, 255, 255]] : g.map(q => q.c);
}
/** Distancia de cada punto de la mancha a su borde. */
function distancia(A, w, h) {
  const d = new Float32Array(w * h).fill(1e4), r2 = Math.SQRT2, m = (i, j, c) => { if (d[j] + c < d[i]) d[i] = d[j] + c; }; for (let i = 0; i < w * h; i++) if (!A[i]) d[i] = 0;
  for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; m(i, i - 1, 1); m(i, i - w, 1); m(i, i - w - 1, r2); m(i, i - w + 1, r2); } for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; m(i, i + 1, 1); m(i, i + w, 1); m(i, i + w + 1, r2); m(i, i + w - 1, r2); } return d;
}
function suaviza(z, w, h, r) { const o = new Float32Array(z.length), q = new Float32Array(z.length), N = 2 * r + 1; for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x < w; x++) { s += (x + r < w ? z[y * w + x + r] : 0) - (x - r - 1 >= 0 ? z[y * w + x - r - 1] : 0); if (x >= 0) o[y * w + x] = s / N; } } for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h; y++) { s += (y + r < h ? o[(y + r) * w + x] : 0) - (y - r - 1 >= 0 ? o[(y - r - 1) * w + x] : 0); if (y >= 0) q[y * w + x] = s / N; } } return q; }
/** Mapa de normales de la mancha inflada: el canto se curva y el centro queda plano. */
function inflado(d, w, h, R, blur) {
  let z = new Float32Array(w * h); for (let i = 0; i < z.length; i++) { const q = 1 - Math.min(1, d[i] / R); z[i] = Math.sqrt(Math.max(0, 1 - q * q)) * R; } z = suaviza(suaviza(z, w, h, blur), w, h, blur);
  const N = lienzo(w, h, x => { const I = x.createImageData(w, h); for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const i = y * w + q, gx = (z[y * w + Math.min(w - 1, q + 1)] - z[y * w + Math.max(0, q - 1)]) / 2, gy = (z[Math.min(h - 1, y + 1) * w + q] - z[Math.max(0, y - 1) * w + q]) / 2, n = Math.hypot(gx, gy, 1); I.data[i * 4] = (-gx / n * .5 + .5) * 255; I.data[i * 4 + 1] = (gy / n * .5 + .5) * 255; I.data[i * 4 + 2] = (1 / n * .5 + .5) * 255; I.data[i * 4 + 3] = 255; } x.putImageData(I, 0, 0); });
  const t = new THREE.CanvasTexture(N); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
/** Separa el dibujo en manchas. Cada una: { m: máscara, x, y, w, h, n, color, dentro }. */
function manchas(c) {
  const { width: w, height: h } = c, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, n = w * h; let C = colores(d, n);
  const separa = C => {
    const L = new Int8Array(n).fill(-1), cola = []; for (let i = 0; i < n; i++) { if (d[i * 4 + 3] < 128) continue; L[i] = 100; let m = 1e9, b = 0; C.forEach((q, j) => { const e = Math.hypot(q[0] - d[i * 4], q[1] - d[i * 4 + 1], q[2] - d[i * 4 + 2]); if (e < m) { m = e; b = j; } }); if (m < 34 || C.length < 2) { L[i] = b; cola.push(i); } }
    for (let k = 0; k < cola.length; k++) { const i = cola[k]; for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && L[j] === 100) { L[j] = L[i]; cola.push(j); } } // el borde suavizado se lo queda el color de al lado
    const v = new Uint8Array(n), P = []; for (let s = 0; s < n; s++) { if (L[s] < 0 || L[s] === 100 || v[s]) continue; const l = [s], q = L[s]; v[s] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let k = 0; k < l.length; k++) { const i = l[k], x = i % w, y = i / w | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && !v[j] && L[j] === q) { v[j] = 1; l.push(j); } } if (l.length > n * .00012 + 40) P.push({ l, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n: l.length, color: hex(C[q]) }); } return P;
  };
  let P = separa(C); if (P.length > TOPE) P = separa(C = [C[0]]); if (P.length > TOPE) { const F = 8, g = Array.from({ length: F }, () => []); P.forEach(p => g[Math.min(F - 1, Math.floor((p.x + p.w / 2) / w * F))].push(p)); P = g.filter(q => q.length).map(q => { const x = Math.min(...q.map(p => p.x)), y = Math.min(...q.map(p => p.y)); return { l: q.flatMap(p => p.l), x, y, w: Math.max(...q.map(p => p.x + p.w)) - x, h: Math.max(...q.map(p => p.y + p.h)) - y, n: 0, color: q[0].color }; }); }
  P.forEach(p => { p.dentro = P.some(o => o !== p && o.color !== p.color && o.x < p.x && o.y < p.y && o.x + o.w > p.x + p.w && o.y + o.h > p.y + p.h); }); return P;
}
/** Un PNG con fondo liso: se le quita desde las orillas. */
function sinFondo(c) {
  const { width: w, height: h } = c, x = c.getContext('2d'), I = x.getImageData(AIRE, AIRE, w - 2 * AIRE, h - 2 * AIRE), a = I.width, b = I.height, d = I.data, es = [0, a - 1, (b - 1) * a, b * a - 1], d0 = d.slice(0, 3), igual = i => d[i * 4 + 3] > 200 && Math.hypot(d[i * 4] - d0[0], d[i * 4 + 1] - d0[1], d[i * 4 + 2] - d0[2]) < 40; if (!es.every(igual)) return;
  const v = new Uint8Array(a * b), l = []; for (let i = 0; i < a * b; i++) { const q = i % a, y = i / a | 0; if ((!q || !y || q === a - 1 || y === b - 1) && igual(i)) { v[i] = 1; l.push(i); } } for (let k = 0; k < l.length; k++) { const i = l[k], q = i % a; for (const j of [q ? i - 1 : -1, q < a - 1 ? i + 1 : -1, i - a, i + a]) if (j >= 0 && j < a * b && !v[j] && igual(j)) { v[j] = 1; l.push(j); } } if (l.length > a * b * .97) return; for (const i of l) d[i * 4 + 3] = 0; x.putImageData(I, AIRE, AIRE);
}
/** Lee el dibujo de la escena: datos.logo, datos.icono, el logo de la marca o su icono. */
export async function dibujoDe(e) {
  const { d, P } = e, src = d.datos.logo?.imagen || (!d.datos.icono && P.marca?.logo); let c; const lado = (a, b) => 1080 / Math.max(a, b * 5.6 / 4.5);
  if (src) { const L = await logo(src), i = await imagen(src), [x0, y0, a, b] = L.rec, k = lado(a, b); c = lienzo(a * k + 2 * AIRE, b * k + 2 * AIRE, x => { x.imageSmoothingQuality = 'high'; x.drawImage(i, x0, y0, a, b, AIRE, AIRE, a * k, b * k); }); sinFondo(c); }
  else { const i = await icono(d.datos.icono || P.marca?.icono || 'estrella', '#ffffff', 2.7, 900), l = await logo(i.src), [x0, y0, a, b] = l.rec, k = lado(a, b); c = lienzo(a * k + 2 * AIRE, b * k + 2 * AIRE, x => { x.imageSmoothingQuality = 'high'; x.drawImage(i, x0, y0, a, b, AIRE, AIRE, a * k, b * k); }); }
  return c;
}
/**
 * Piezas con volumen. `mat(normales, pieza)` da el material. Devuelve { G, piezas, entero, w, h }: cada pieza es un grupo con userData { cx, cy, n, color, dentro }.
 * Si el logo es de una sola mancha, se parte en cuatro para que se arme, y `entero` lo reemplaza al quedar listo (así no queda ninguna junta).
 */
export function piezas(c, mat, { grosor = .3, bisel = .022, blur = 6, parte = true, infla = .8 } = {}) {
  const w = c.width, h = c.height, U = 5.6 / 1080, G = new THREE.Group(), R = [], px = x => (x - w / 2) * U, py = y => (h / 2 - y) * U; let P = manchas(c), entero = null;
  const arma = (p, A, W, H, ox, oy, nm, dd, B = A) => { // B: lo que se ve; A: de donde sale el relieve
    const pinta = x => { const I = x.createImageData(W, H); for (let i = 0; i < W * H; i++) I.data[i * 4 + 3] = B[i] * 255; x.putImageData(I, 0, 0); const s = lienzo(W, H, y => { y.filter = 'blur(1.3px)'; y.drawImage(x.canvas, 0, 0); }); x.clearRect(0, 0, W, H); x.drawImage(s, 0, 0); }, v = volumen(W, H, pinta, { alto: 1, grosor: 1, bisel: 0, tol: .45 }); if (!v.w) return null;
    const alto = v.h / v.k * U, b = Math.min(bisel, dd * U * .3), q = volumen(W, H, pinta, { alto, grosor, bisel: b, tol: .45 }), p0 = q.g.attributes.position, u = q.g.attributes.uv; for (let i = 0; i < p0.count; i++) u.setXY(i, (p0.getX(i) / q.k + q.cx) / W, 1 - (q.cy - p0.getY(i) / q.k) / H);
    const m = new THREE.Mesh(q.g, [mat(nm, p), mat(null, p)]), g = new THREE.Group(); g.add(m); g.userData = { cx: px(ox + q.cx), cy: py(oy + q.cy), n: p.n, color: p.color, dentro: p.dentro }; g.position.set(g.userData.cx, g.userData.cy, p.dentro ? grosor * .22 : 0); return g;
  };
  for (const p of P) {
    const W = p.w + 2 * AIRE, H = p.h + 2 * AIRE, ox = p.x - AIRE, oy = p.y - AIRE, A = new Uint8Array(W * H); for (const i of p.l) A[((i / w | 0) - oy) * W + i % w - ox] = 1; const D = distancia(A, W, H); let dd = 0; for (const v of D) dd = Math.max(dd, v); const nm = inflado(D, W, H, Math.max(3, Math.min(dd * infla, 170)), Math.max(1, Math.min(blur, Math.round(dd * .16)))), g = arma(p, A, W, H, ox, oy, nm, dd); if (!g) continue;
    if (P.length === 1 && parte) { entero = g; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const B = new Uint8Array(W * H), mx = W * .5, my = H * .5; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A[y * W + x] && (a ? x > mx + 1 : x < mx - 1) && (b ? y > my + 1 : y < my - 1)) B[y * W + x] = 1; const q = arma(p, A, W, H, ox, oy, nm, dd, B); if (q) { q.userData.n = p.n / 4; R.push(q); G.add(q); } } entero.visible = false; G.add(entero); } else { R.push(g); G.add(g); }
  }
  return { G, piezas: R, entero, w: (w - 2 * AIRE) * U, h: (h - 2 * AIRE) * U };
}
const D = [[5.5, 3.6, 9, .2, 2.6, .5], [-7, 1.2, 8, 1.2, -2.4, .6], [-5, 5, 9, -1.8, 1.4, 1], [-6, -5, 9, 1.6, 2.2, -.8], [-1, 7, 10, 2.4, .6, .9], [-2, -7, 10, -2.2, -1.2, -.9], [7, -3, 9, -.8, 2.1, -.6], [4, 6.5, 9, 1.7, -1.6, .8]];
/** Reparte de dónde llega cada pieza y en qué momento: las chicas primero y la más grande al final. Devuelve pon(k), con k de 0 a 1. */
export function llegada(L, semilla = 1) {
  const r = azar(semilla * 97 + 5), n = L.piezas.length, ord = L.piezas.map((g, i) => i).sort((a, b) => L.piezas[a].userData.n - L.piezas[b].userData.n), sitio = []; ord.forEach((i, j) => { sitio[i] = n > 1 ? .34 * j / (n - 1) : .1; });
  const V = L.piezas.map((g, i) => { const { cx } = g.userData, d = [...D[(i * 3 + semilla) % 8]], lado = Math.abs(cx) > .3 ? Math.sign(cx) : r() < .5 ? -1 : 1; d[0] = Math.abs(d[0]) * lado * (.8 + .4 * r()); d[1] *= .8 + .4 * r(); return d; }), z0 = L.piezas.map(g => g.position.z);
  return k => { const fin = L.entero && k >= 1; if (L.entero) L.entero.visible = fin; L.piezas.forEach((g, i) => { const q = Math.min(1, Math.max(0, (k - sitio[i]) / .66)), f = (1 - q) ** 3.4, a = f < .002 ? 0 : f, d = V[i], u = g.userData; g.visible = q > 0 && !fin; g.position.set(u.cx + d[0] * a, u.cy + d[1] * a, z0[i] + d[2] * a); g.rotation.set(d[3] * a * 1.4, d[4] * a * 1.4, d[5] * a * 1.4); }); };
}
/** El mismo color de luz, llevado al tono de la marca. Con una marca gris, la luz queda blanca. */
export function tine(c, marca) { const a = new THREE.Color(c), b = new THREE.Color(marca), h = {}, m = {}; a.getHSL(h); b.getHSL(m); if (h.s < .25) return c; return '#' + a.setHSL(m.h, Math.min(1, h.s * Math.min(1, m.s * 1.5)), Math.min(.8, h.l * (m.h > .1 && m.h < .5 ? .86 : 1))).getHexString(); }
void rgb;
