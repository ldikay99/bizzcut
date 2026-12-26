// Arma la hoja (storyboard o variantes) con las fotos que la página acaba de sacar.
import { ESTILOS, tema } from './estilos.js';
const M = 56, G = 30, TINTA = '#14121a', GRIS = '#5e5b69', FONDO = '#ecebf0', cm = v => v.toFixed(1).replace('.', ',');
let cv, x, H, imgs, W, A;
const parte = (t, w, max = 3) => { const r = [], ps = String(t).split(' '); let l = ''; for (const p of ps) { if (l && x.measureText(l + ' ' + p).width > w) { r.push(l); l = p; } else l = l ? l + ' ' + p : p; } r.push(l); if (r.length > max) { r.length = max; r[max - 1] = r[max - 1].replace(/.{2}$/, '…'); } return r; };
const f = (p, n) => { x.font = `${p} ${n}px Inter`; x.letterSpacing = -n * .022 + 'px'; };
function medidas() {
  const n = imgs.length, cw = H.cw, ch = Math.round(cw * H.alto / H.ancho);
  if (H.tipo === 'variantes') { const L = 400; W = M * 2 + L + H.columnas * (cw + G); A = M + 120 + H.filas.length * (ch + 44) + M - 20; return { cw, ch, L }; }
  const cols = H.cols, fil = Math.ceil(n / cols); W = M * 2 + cols * cw + (cols - 1) * G; f(400, 19); const pie = 40 + 26 * Math.max(...H.cuadros.map(c => parte(c.nota || '', cw).length)) + 26; const pr = H.proposito ? parte(H.proposito, W - 2 * M, 3).length : 0; A = M + 100 + pr * 32 + fil * (ch + pie) + M - 20; return { cw, ch, cols, pie, pr };
}
const foto = (i, a, b, w, h) => { x.save(); x.shadowColor = 'rgba(30,24,50,.22)'; x.shadowBlur = 22; x.shadowOffsetY = 8; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(a, b, w, h, 10); x.fill(); x.shadowColor = 'transparent'; x.clip(); x.imageSmoothingQuality = 'high'; x.drawImage(i, a, b, w, h); x.restore(); };
function dibuja() {
  const m = medidas(); x.fillStyle = FONDO; x.fillRect(0, 0, cv.width, cv.height); x.textBaseline = 'alphabetic'; x.fillStyle = TINTA; f(760, 46); x.fillText(H.titulo, M, M + 42); const lt = x.measureText(H.titulo).width; f(500, 22); x.fillStyle = GRIS; x.textAlign = 'right'; x.fillText(H.dato, W - M, lt + x.measureText(H.dato).width + 40 > W - 2 * M ? M - 10 : M + 40); x.textAlign = 'left';
  if (H.tipo === 'variantes') { H.filas.forEach((v, j) => { const y = M + 110 + j * (m.ch + 44), c = v.estilo && tema(v.estilo).color, L = ESTILOS[v.estilo] || v; let yy = y + Math.min(m.ch * .3, 230); x.fillStyle = TINTA; f(820, 110); x.fillText(v.letra, M, yy); yy += 52; f(720, 30); x.fillText(L.nombre, M, yy); f(450, 20); x.fillStyle = GRIS; yy += 34; parte(L.dice, m.L - 50, 7).forEach(l => { x.fillText(l, M, yy); yy += 27; }); f(600, 19); x.fillText(`"estilo": "${v.estilo || v.valor}"`, M, yy + 14); yy += 48; if (c) [c.fondo, c.principal, c.acento, c.tinta].forEach((k, i) => { x.fillStyle = k; x.strokeStyle = 'rgba(0,0,0,.16)'; x.lineWidth = 1.5; x.beginPath(); x.arc(M + 24 + i * 58, yy + 14, 23, 0, 7); x.fill(); x.stroke(); }); for (let i = 0; i < H.columnas; i++) { const k = j * H.columnas + i; if (imgs[k]) foto(imgs[k], M + m.L + i * (m.cw + G), y, m.cw, m.ch); } }); return; }
  if (H.proposito) { f(450, 23); x.fillStyle = GRIS; parte(H.proposito, W - 2 * M, 3).forEach((l, i) => x.fillText(l, M, M + 82 + i * 32)); } const y0 = M + 88 + m.pr * 32;
  H.cuadros.forEach((c, i) => { const a = M + (i % m.cols) * (m.cw + G), b = y0 + Math.floor(i / m.cols) * (m.ch + m.pie); foto(imgs[i], a, b, m.cw, m.ch); x.fillStyle = TINTA; f(720, 20); x.fillText(`${c.id} · ${cm(c.a)}–${cm(c.b)} s`, a, b + m.ch + 34); f(450, 19); x.fillStyle = GRIS; parte(c.nota || '', m.cw).forEach((l, k) => x.fillText(l, a, b + m.ch + 61 + k * 26)); });
}
/** Devuelve un lienzo con la hoja completa. `h` = { tipo, titulo, dato, proposito, cw, cols, columnas, filas, fotos }. */
export function armaHoja(h, l, Ds) {
  const E = Ds[0].escenas; H = { ...h, cuadros: h.fotos.map(p => { const e = p.t != null ? E.find(q => p.t < q.b) || E.at(-1) : E[p.i]; return { id: e.id, a: p.t ?? e.a, b: e.b, nota: p.nota || e.nota }; }) }; imgs = l; H.ancho = l[0].width; H.alto = l[0].height; cv = document.createElement('canvas'); x = cv.getContext('2d'); medidas(); cv.width = Math.ceil(W / 2) * 2; cv.height = Math.ceil(A / 2) * 2; dibuja(); return cv;
}
