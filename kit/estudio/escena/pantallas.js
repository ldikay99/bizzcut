// Pantallas de apoyo dibujadas con datos, vistas de cerca y en ángulo: muestrario (cuadrícula de estilos), linea (cuadrícula con una celda elegida y su línea de tiempo),
// ajustes (vista previa con rueda de color) o un archivo propio (imagen o video).
import { lienzo } from './tres.js';
import { componeTexto, pintaTexto } from './estilos_texto.js';
import { limita, suave, sale, mezcla } from './tiempo.js';
import { alfa, mez } from './color.js';
import { voz, EN } from './idioma.js';
export const PANTALLAS = { muestrario: 'cuadrícula de estilos que se desplaza', linea: 'una celda elegida junto a la línea de tiempo', ajustes: 'vista previa y rueda de color' };
const letra = (x, s, px, c, X, Y, peso = 600) => { x.font = `${peso} ${px}px Inter`; x.letterSpacing = `${-px * .02}px`; x.fillStyle = c; x.textBaseline = 'middle'; x.fillText(s, X, Y); };
/** Pestañas en fila. En otro idioma, cada una empieza donde termina la anterior. */
const fichas = (x, l, X, Y, L) => l.reduce((a, [s, en], i) => { const t = voz(s); letra(x, t, 25, i ? L.letra : L.clara, X + (EN.original ? en : a), Y, i ? 600 : 750); return a + x.measureText(t).width + 26; }, 0);
const caja = (x, c, X, Y, w, h, r = 8) => { x.fillStyle = c; x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); }, bola = (x, c, X, Y, r) => { x.fillStyle = c; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); };
const NEGRO = '#060607', fotos = {};
/** Miniatura de un estilo, ya terminada: se dibuja una vez. */
const mini = (T, m, w, h) => fotos[[T.id, m.estilo, m.lineas, w, h].join('|')] ||= lienzo(w * 2, h * 2, x => { x.scale(2, 2); x.fillStyle = NEGRO; x.fillRect(0, 0, w, h); const C = componeTexto(T, { ...m, caja: { x: w * .1, y: h * .14, w: w * .8, h: h * .72 }, max: h * .5, min: 1 }); pintaTexto(x, C, C.fin + .6); });
function ventana(x, L, w, h, titulo) {
  x.save(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 60; caja(x, L.panel, 0, 0, w, h, 14); x.restore(); caja(x, L.barra, 0, 0, w, 58, [14, 14, 0, 0]); [L.acento, L.segundo, alfa(L.oscuro, .35)].forEach((c, i) => bola(x, c, 34 + i * 30, 29, 9)); letra(x, titulo, 27, L.oscuro, 140, 30, 700);
}
/** Cuadrícula: la misma para «muestrario» y «linea». */
function cuadricula(x, T, L, M, X, Y, w, h, baja, elegida, k) {
  const n = 3, g = 14, a = (w - g * (n + 1)) / n, b = a * .62, paso = b + 46, f0 = Math.floor(baja / paso), filas = Math.ceil(h / paso) + 2; x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip();
  for (let f = 0; f < filas; f++) for (let c = 0; c < n; c++) {
    const i = ((f0 + f) * n + c) % M.length, m = M[i], cx = X + g + c * (a + g), cy = Y + g + f * paso - (baja - f0 * paso); caja(x, L.celda, cx, cy, a, b + 36, 6); x.drawImage(mini(T, m, a, b), cx + 3, cy + 3, a - 6, b - 4); letra(x, voz(m.estilo[0].toUpperCase() + m.estilo.slice(1)), 19, L.letra, cx + 9, cy + b + 18);
    if (elegida === (f0 + f) * n + c && k > 0) { x.save(); x.strokeStyle = L.acento; x.lineWidth = 7 * k; x.shadowColor = L.acento; x.shadowBlur = 24; x.beginPath(); x.roundRect(cx, cy, a, b + 36, 6); x.stroke(); x.restore(); }
  } x.restore();
}
function muestrario(x, T, L, M, t, w, h) {
  const W = w * 1.12, H = h * 1.08; ventana(x, L, W, H, voz('Estilos de texto')); fichas(x, [['Todos', 0], ['Recientes', 102], ['Guardados', 252]], 26, 96, L); x.fillStyle = L.acento; x.fillRect(26, 118, 74, 5);
  caja(x, L.celda, 24, 140, W - 48, 46, 23); letra(x, voz('Buscar un estilo'), 22, L.letra, 52, 164, 500); cuadricula(x, T, L, M, 10, 204, W - 20, H - 214, 60 + 190 * suave(limita(t / 1.1)), -1, 0);
}
function linea(x, T, L, M, t, w, h) {
  const W = w * 1.5, H = h * .86, q = W * .42, e = M[4 % M.length], y = 92 + H * .52, A = q - 32; ventana(x, L, W, H, voz('Mi video')); x.fillStyle = NEGRO; x.fillRect(16, 74, A, H * .52); pintaTexto(x, (linea.C ||= {})[T.id] ||= componeTexto(T, { ...e, caja: { x: 40, y: 74 + H * .16, w: q - 80, h: H * .2 }, max: 90, min: 1 }), t - .18);
  caja(x, L.celda, 16, y, A, H - y - 16, 4); for (let i = 0; i < 4; i++) { x.fillStyle = alfa(L.letra, .14); x.fillRect(16, y + 48 + i * 62, A, 2); } for (const [a, b, f, c] of [[.05, .42, 0, L.acento], [.52, .3, 0, L.segundo], [.12, .55, 1, L.tercero], [.05, .8, 2, mez(L.acento, L.panel, .45)]]) caja(x, c, 16 + a * A, y + 54 + f * 62, b * A, 50, 7);
  const p = 16 + A * (.1 + .32 * t); x.fillStyle = L.clara; x.fillRect(p, y + 12, 4, H - y - 36); bola(x, L.clara, p + 2, y + 14, 11); cuadricula(x, T, L, M, q, 70, W - q - 10, H - 84, 120, 4, sale(limita((t - .12) / .2)));
}
let rueda_; const rueda = () => rueda_ ||= lienzo(400, 400, (x, w) => { const m = w / 2, g = x.createConicGradient(0, m, m), r = x.createRadialGradient(m, m, 0, m, m, m); for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, `hsl(${i * 30} 100% 52%)`); bola(x, g, m, m, m); r.addColorStop(0, '#fff'); r.addColorStop(.85, 'rgba(255,255,255,0)'); bola(x, r, m, m, m); });
const hex = a => { const f = n => { const q = (n + a / 30) % 12; return Math.round((.54 - .46 * Math.max(-1, Math.min(q - 3, 9 - q, 1))) * 255).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
function ajustes(x, T, L, M, t, w, h, p) {
  const W = w * 1.12, H = h * .84, q = W * .56, k = suave(limita(t / 2.2)), an = mezcla(...(p.tonos || [16, 52]), k), tono = hex(an), s = p.palabra || voz('brillo'), X = q + 6, A = W - q - 26; ventana(x, L, W, H, voz('Color del texto')); x.fillStyle = NEGRO; x.fillRect(18, 80, q - 36, H - 130);
  const C = componeTexto(T, { estilo: 'pluma', lineas: [`*${s}*`], color: tono, caja: { x: 40, y: H * .36, w: q - 80, h: H * .2 }, max: 150, min: 1 }); C.L[0].r = { ...C.L[0].r, tinte: 'oro', halo: 'halo' }; pintaTexto(x, C, 3 + t * .4); caja(x, L.celda, 18, H - 38, q - 36, 14, 7); caja(x, L.acento, 18, H - 38, (q - 36) * (.15 + .6 * t / 2.8), 14, 7);
  fichas(x, [['Texto', 0], ['Movimiento', 92]], X, 108, L); caja(x, L.celda, X, 138, A, 120); letra(x, s, 29, L.clara, X + 18, 172);
  const barra = (y, n, v) => { letra(x, voz(n), 21, L.letra, X, y); caja(x, L.celda, X + A * .42, y - 5, A * .58, 10, 5); caja(x, L.acento, X + A * .42, y - 5, A * .58 * v, 10, 5); bola(x, L.clara, X + A * (.42 + .58 * v), y, 12); }; barra(300, 'Tamaño', .62); barra(344, 'Espacio', .34);
  const R = A * .4, cx = X + A / 2, cy = 392 + R, g = an * Math.PI / 180, dx = cx + Math.cos(g) * R * .68, dy = cy + Math.sin(g) * R * .68; x.drawImage(rueda(), cx - R, cy - R, 2 * R, 2 * R); x.strokeStyle = '#111'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(dx, dy); x.stroke(); bola(x, '#fff', dx, dy, 20); bola(x, tono, dx, dy, 15);
  barra(cy + R + 48, 'Brillo', .4 + .4 * k); barra(cy + R + 92, 'Sombra', .3); barra(cy + R + 136, 'Trazo', .18);
}
const HACE = { muestrario, linea, ajustes };
/** Pinta la pantalla `p` en 0,0–w,h, `t` segundos después de aparecer y `falta` antes de irse. L: colores. */
export function pintaPantalla(x, T, p, M, L, t, falta, w, h) {
  const E = Math.hypot(x.getTransform().a, x.getTransform().b), g = x.createLinearGradient(0, 0, w, h), k = limita(t / (t + falta)), bl = (p.entra === 'corte' ? 0 : 1 - limita(t / .16)) * 13 + (p.sale === 'corte' ? 0 : 1 - limita(falta / .14)) * 11; g.addColorStop(0, mez(L.acento, '#050309', .86)); g.addColorStop(1, '#050309'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.save(); if (bl > .4) x.filter = `blur(${(bl * E).toFixed(1)}px)`;
  if (p.medio) { const m = p.medio(t), s = Math.max(w / m.width, h / m.height) * (1 + .06 * k); x.drawImage(m, (w - m.width * s) / 2, (h - m.height * s) / 2, m.width * s, m.height * s); x.restore(); return; }
  const c = lienzo(w * E, h * E), y = c.getContext('2d'); y.scale(E, E); y.translate(w / 2, h / 2); // en ángulo, como si se grabara el monitor
  if (p.tipo === 'muestrario') { const s = 1 + .03 * k; y.transform(s, -.115 * s, .15 * s, s, 12, 40 + 30 * (1 - k)); y.translate(-w * .54, -h * .42); } else if (p.tipo === 'linea') { y.transform(1, -.035, .02, 1, -w * (.08 + .34 * suave(k)), -8); y.translate(-w * .34, -h * .44); } else { const s = .8 + .2 * suave(k); y.transform(s, .035 * s, -.02 * s, s, 0, 26 - 30 * k); y.translate(-w * .5, -h * .42); }
  HACE[p.tipo](y, T, L, M, t, w, h, p); x.drawImage(c, 0, 0, w, h); x.filter = 'none'; const lz = x.createLinearGradient(0, 0, w, h * .8); lz.addColorStop(0, 'rgba(255,255,255,.07)'); lz.addColorStop(.5, 'rgba(255,255,255,0)'); lz.addColorStop(1, 'rgba(0,0,0,.28)'); x.fillStyle = lz; x.fillRect(0, 0, w, h); x.restore();
}
