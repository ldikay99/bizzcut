// LO PLANO: textos, tarjetas y trazos, pintados en el lienzo. Se escriben en píxeles de un cuadro de 1080×1920; `V` es el trozo de ese mundo que se ve.
// Cada pieza quieta se dibuja una vez y se guarda; al moverse solo cambia dónde y a qué tamaño se pone.
export const V = { x: 0, y: 0, w: 1080, h: 1920, E: 1 };
export const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const M = lienzo(1, 1).getContext('2d'); let C, donde, ORDEN = 0; export const avisos = [], textos = [];
export const empieza = p => { C = p; textos.length = 0; };
/** Lo que se cree dentro de f queda en ese grupo. */
export const usa = (g, f) => { const a = donde; donde = g; try { return f(g); } finally { donde = a; } };
export const grupo2 = (o = {}) => pone({ hijos: [], x: 0, y: 0, w: 1080, h: 1920, ...o });
export const pone = n => { Object.assign(n, { ver: true, op: 1, k: 1, z: 0, tf: null, orden: ORDEN++, ...n }); if (donde) { donde.hijos.push(n); n.padre = donde; } return n; };

// ---------- animar ----------
export const barre = (n, k) => { n.k = Math.min(1, Math.max(0, k)); };                         // entra de izquierda a derecha, letra a letra
export const ve = (n, si) => { n.ver = !!si; }, op = (n, o) => { n.op = Math.min(1, Math.max(0, o)); };
export const mueve = (n, x = 0, y = 0, sx = 1, r = 0, sy = sx) => { n.tf = { x, y, sx, sy, r: r * Math.PI / 180 }; };
export const salta = (n, k, r = 0) => { mueve(n, 0, 0, Math.max(0, k), r); ve(n, k > .002); };

// ---------- rellenos ----------
const parada = (g, ps) => { let u = 0; for (const [p, c] of ps) g.addColorStop(u = Math.min(1, Math.max(u, p / 100)), c); return g; };
/** Degradado recto como en CSS: grados y paradas [%, color]. */
export const recto = (ang, ...ps) => (x, X, Y, w, h) => { const a = ang * Math.PI / 180, s = Math.sin(a), c = -Math.cos(a), L = (Math.abs(w * s) + Math.abs(h * c)) / 2, mx = X + w / 2, my = Y + h / 2; return parada(x.createLinearGradient(mx - s * L, my - c * L, mx + s * L, my + c * L), ps); };
/** Degradado redondo con centro en (cx %, cy %) que llega a la esquina más lejana. */
export const redondo = (cx, cy, ...ps) => (x, X, Y, w, h) => { const a = X + w * cx / 100, b = Y + h * cy / 100; return parada(x.createRadialGradient(a, b, 0, a, b, Math.hypot(Math.max(a - X, X + w - a), Math.max(b - Y, Y + h - b))), ps); };
export const relleno = (x, f, X, Y, w, h) => { x.fillStyle = typeof f === 'function' ? f(x, X, Y, w, h) : f; };
export const intenso = () => recto(150, [0, C.brillo], [48, C.v], [100, C.hondo]);
export const blanco = () => recto(150, [0, '#FFFFFF'], [55, C.K('#FBFAFE')], [100, C.K('#EDEAF6')]);

// ---------- formas ----------
const hx = a => Math.round(a * 255).toString(16).padStart(2, '0');
export const somb = (k = 1) => [[2, 3, 5, .16], [9, 13, 22, .13], [26, 38, 64, .13]].map(([x, y, b, a]) => [x * k, y * k, b * k, C.sombra + hx(a)]);
const ruta = (x, X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, Math.min(r, w / 2, h / 2)); };
const LEJOS = 6000;
/** Caja con esquinas, relleno, borde, sombras hacia fuera `sombra` y hacia dentro `dentro`: [[dx, dy, difumina, color]]. */
export const forma = ({ x, y, w, h, r = 0, fondo, borde, sombra = [], dentro = [], dibuja, filtro = 0, aire = 0, ...o }) => pone({ x, y, w, h, r, dibuja, filtro, ...o, aire: Math.max(aire, 3 * filtro + 4, ...sombra.map(s => Math.max(Math.abs(s[0]), Math.abs(s[1])) + s[2] * 1.6)), pinta(c, E) {
  for (const [dx, dy, b, k] of [...sombra].reverse()) { c.save(); c.shadowColor = k; c.shadowBlur = b * E; c.shadowOffsetX = (dx + LEJOS) * E; c.shadowOffsetY = dy * E; c.fillStyle = '#000'; ruta(c, x - LEJOS, y, w, h, r); c.fill(); c.restore(); }
  if (fondo) { relleno(c, fondo, x, y, w, h); ruta(c, x, y, w, h, r); c.fill(); }
  for (const [dx, dy, b, k] of dentro) { c.save(); ruta(c, x, y, w, h, r); c.clip(); c.shadowColor = k; c.shadowBlur = b * E; c.shadowOffsetX = (dx + LEJOS) * E; c.shadowOffsetY = dy * E; c.fillStyle = '#000'; c.beginPath(); c.rect(x - LEJOS - 200, y - 200, w + 400, h + 400); c.roundRect(x - LEJOS, y, w, h, Math.min(r, w / 2, h / 2)); c.fill('evenodd'); c.restore(); }
  if (borde) { c.strokeStyle = borde[1]; c.lineWidth = borde[0]; ruta(c, x + borde[0] / 2, y + borde[0] / 2, w - borde[0], h - borde[0], r - borde[0] / 2); c.stroke(); }
  dibuja?.(c);
} });
/** Tarjeta con canto de luz y sombra larga. `dibuja(ctx)` pinta su contenido en coordenadas del cuadro. */
export const tarjeta = (x, y, w, h, r, fondo, dibuja, { k = 1, ...o } = {}) => forma({ x, y, w, h, r, fondo, dibuja, sombra: somb(k), dentro: [[-2, -2, 3, 'rgba(30,15,69,.13)'], [2, 2, 1, 'rgba(255,255,255,.75)']], ...o });
export const circulo = (x, y, r, fondo, o = {}) => forma({ x: x - r, y: y - r, w: 2 * r, h: 2 * r, r, fondo, ...o });
/** Aro difuminado; `ponAro` le da radio y centro. */
export const aro = (col, g, b) => pone({ x: 0, y: 0, w: 0, h: 0, vivo: true, pinta(c, E) { if (this.r <= g / 2) return; c.filter = `blur(${b * E}px)`; c.strokeStyle = col; c.lineWidth = g; c.beginPath(); c.arc(this.cx, this.cy, this.r - g / 2, 0, 7); c.stroke(); c.filter = 'none'; } });
export const ponAro = (n, r, o = 1, x = 540, y = 850) => { n.r = r; n.cx = x; n.cy = y; op(n, o); };
const NS = 'http://www.w3.org/2000/svg', largos = {}, largo = d => largos[d] ||= (() => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); return p.getTotalLength(); })();
/** Trazos que se dibujan solos: [{ d, col, g, raya?, corta? }]. `traza(n, k, i)` dice cuánto va dibujado. */
export const trazos = (l, { filtro = 0, ...o } = {}) => { l = l.map(p => ({ k: 1, corta: 'round', ...p, P: new Path2D(p.d), L: largo(p.d) })); return pone({ x: 540, y: 850, w: 0, h: 0, vivo: true, l, ...o, pinta(c, E) { if (filtro) c.filter = `blur(${filtro * E}px)`; for (const p of l) { if (p.k <= 0) continue; c.strokeStyle = p.col; c.lineWidth = p.g; c.lineCap = p.corta; c.lineJoin = 'round'; if (p.raya) { let r = p.L * p.k; const q = []; while (r > 0) { q.push(Math.min(p.raya[0], r), p.raya[1]); r -= p.raya[0] + p.raya[1]; } c.setLineDash([...q, 0, 1e5]); } else c.setLineDash(p.k >= 1 ? [] : [p.L * p.k, p.L * 2]); c.stroke(p.P); } c.setLineDash([]); c.filter = 'none'; } }); };
export const traza = (n, k, i) => n.l.forEach((p, j) => { if (i === undefined || i === j) p.k = Math.min(1, Math.max(0, k)); });
/** Dibujo suelto dentro de una caja; `vivo` si cambia en el tiempo. */
export const dibujo = (x, y, w, h, pinta, o = {}) => pone({ x, y, w, h, pinta, ...o });

// ---------- texto ----------
// Familias por papel: Titulo, Cursiva y Golpe (look A) o Titulo (look C). Cuáles son lo dice pieza.json.
export const LETRAS = {
  g: { fam: 'Titulo', peso: 620, ls: -.055 }, s: { fam: 'Cursiva', peso: 400, ls: -.025, ital: true, trazo: .012 }, k: { fam: 'Golpe', peso: 400, ls: -.022 },
  A: { fam: 'Titulo', peso: 800, ls: -.05, ancha: 'expanded' }, B: { fam: 'Titulo', peso: 680, ls: -.04, ancha: 'semi-expanded' },
};
const fuente = (L, px, peso) => `${L.ital ? 'italic ' : ''}${peso || L.peso} ${L.ancha || 'normal'} ${px}px ${L.fam}`;
/** Prepara un contexto para escribir y devuelve el ancho de `txt` a ese tamaño. */
export const letra = (c, cl, px, { peso, ls } = {}) => { const L = LETRAS[cl]; c.font = fuente(L, px, peso); c.letterSpacing = px * (ls ?? L.ls) + 'px'; c.fontKerning = 'normal'; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; return txt => c.measureText(txt).width; };
const parte = s => { const r = []; String(s).split('*').forEach((t, i) => t && r.push([t, i % 2])); return r; };   // *así* va en el otro color
/** Tamaño que cabe: nunca más grande que `px`, y más pequeño si el texto es largo. */
export const cabe = (txt, cl, px, ancho, o) => Math.min(px, px * ancho / Math.max(1, letra(M, cl, px, o)(String(txt).replaceAll('*', ''))));
/**
 * Texto de una línea. (x, y) = donde empieza y el tope de su línea. `ancho`: hueco que llena, sin pasar de `px`; lo que sobra se reparte a los lados.
 * `centro`: centrado en 540 + dx. `max`: ancho máximo (si no, el que queda hasta el borde seguro). `rol`: 'frase' | 'apoyo' | 'cta' | 'cuenta' | 'dato' | 'adorno'.
 */
export function T(txt, x, y, px, cl = 'g', col = C.tinta, o = {}) {
  txt = String(txt ?? ''); const pide = px, limpio = txt.replaceAll('*', ''), max = o.ancho || o.max || (o.centro ? 880 - Math.abs(o.dx || 0) * .6 : 948 - x); px = cabe(txt, cl, px, max, o); const L = LETRAS[cl], w = letra(M, cl, px, o)(limpio), q = M.measureText('Hg'), A = q.fontBoundingBoxAscent, B = q.fontBoundingBoxDescent;
  if (o.centro) x = 540 + (o.dx || 0) - w / 2 - .1 * px; else if (o.ancho && w < o.ancho - 1) x += (o.ancho - w) / 2; if (px < pide) y += (pide - px) * .5; // el más pequeño queda a media altura del hueco
  const cy = o.sy || 1, by = y - .12 * px, base = y + (px - A - B) / 2 + A, grad = col === C.vt && !o.liso ? recto(160, [0, C.vtLuz], [45, C.vt], [100, C.vtHondo]) : o.grad;
  const n = pone({ tipo: 'texto', txt: limpio, px: px * cy, cl, col, rol: o.rol || 'frase', x: x - .1 * px, y: by, w: w + .2 * px, h: 1.34 * px * cy, aire: px * .3, x0: x, base: by + (base - by) * cy, letraPx: px, pesoL: o.peso, lsL: o.ls, z: o.z || 0, sobre: o.sobre, pinta(c) {
    c.save(); if (cy !== 1) { c.translate(0, by); c.scale(1, cy); c.translate(0, -by); } const an = letra(c, cl, px, o); let X = x; for (const [s, alt] of parte(txt)) { const k = alt ? o.alterno || C.vt : col; if (grad && !alt || alt && k === C.vt) relleno(c, grad || recto(160, [0, C.vtLuz], [45, C.vt], [100, C.vtHondo]), n.x, by, n.w, 1.34 * px); else c.fillStyle = k; c.fillText(s, X, base); if (L.trazo) { c.strokeStyle = k; c.lineWidth = px * L.trazo; c.lineJoin = 'miter'; c.strokeText(s, X, base); } X += an(s); } c.restore();
  } }); textos.push(n); return n;
}
export const caja = n => ({ left: n.x, right: n.x + n.w, top: n.y, width: n.w, px: n.letraPx });
/** Escribe `txt` dentro de una tarjeta o textura; lo achica si no cabe y lo anota para la revisión. `cy` = centro vertical de las mayúsculas. */
export function escribe(c, txt, X, cy, px, cl = 'g', col = C.tinta, { al = 'left', ancho = 1e4, ...o } = {}) { px = cabe(txt, cl, px, ancho, o); const an = letra(c, cl, px, o)(txt), ls = px * (o.ls ?? LETRAS[cl].ls); c.fillStyle = col; c.fillText(txt, al === 'center' ? X - (an - ls) / 2 : al === 'right' ? X - an + ls : X, cy + px * (LETRAS[cl].fam === 'Golpe' ? .43 : .36)); return px; }
/** Marcador de color detrás de un texto. */
export const resalta = (n, z = 0) => { const p = n.letraPx, x = n.x - p * .06, y = n.y + p * .34, w = n.w + p * .02, h = p * .74; n.z = z + 1; return pone({ x, y, w, h, z, k: 1, vivo: true, pinta(c) { if (this.k <= 0) return; const W = w * this.k, g = c.createLinearGradient(x, 0, x + W, 0); g.addColorStop(0, C.a); g.addColorStop(.72, C.a); g.addColorStop(1, C.a + '99'); c.fillStyle = g; ruta(c, x, y, W, h, p * .05); c.fill(); } }); };
/** Se escribe letra a letra: deja ver n letras y devuelve dónde va el cursor. */
export const teclea = (t, n) => { n = Math.floor(n + 1e-6); ve(t, n > 0); const w = n <= 0 ? 0 : letra(M, t.cl, t.letraPx, { peso: t.pesoL, ls: t.lsL })(t.txt.slice(0, n)); t.corta = n >= t.txt.length ? null : t.x0 + w + .01 * t.letraPx; return t.x0 + w; };

// ---------- pintar ----------
const aux = []; const auxiliar = (i, w, h) => { let c = aux[i]; if (!c || c.width < w || c.height < h) c = aux[i] = lienzo(Math.max(w, c?.width || 0), Math.max(h, c?.height || 0)); const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.filter = 'none'; x.clearRect(0, 0, w, h); return x; };
/** Imagen guardada de una pieza, alineada al píxel para que quieta salga nítida. */
const imagenDe = n => n.img ||= (() => { const { E } = V, a = n.aire || 0, X0 = Math.floor((n.x - a - V.x) * E), Y0 = Math.floor((n.y - a - V.y) * E), w = Math.ceil((n.x + n.w + a - V.x) * E) - X0, h = Math.ceil((n.y + n.h + a - V.y) * E) - Y0, c = lienzo(w, h), x = c.getContext('2d'); x.setTransform(E, 0, 0, E, -V.x * E - X0, -V.y * E - Y0); n.pinta(x, E);
  if (n.filtro) { const d = lienzo(w, h), y = d.getContext('2d'); y.filter = `blur(${n.filtro * E}px)`; y.drawImage(c, 0, 0); return { c: d, x: X0 / E + V.x, y: Y0 / E + V.y, w: w / E, h: h / E }; } return { c, x: X0 / E + V.x, y: Y0 / E + V.y, w: w / E, h: h / E }; })();
export function pinta(c, n, sin) {
  if (!n.ver || n.op <= .002 || n.k <= 0 && n.tipo === 'texto' || sin?.(n)) return; const { E } = V; c.save(); c.globalAlpha *= n.op;
  if (n.tf) { const { x, y, sx, sy, r } = n.tf, [ox, oy] = n.org || [n.x + n.w / 2, n.y + n.h / 2]; if (!sx || !sy) return c.restore(); c.translate(ox + x, oy + y); if (r) c.rotate(r); c.scale(sx, sy); c.translate(-ox, -oy); }
  if (n.hijos) { for (const h of n.hijos.sort((a, b) => a.z - b.z || a.orden - b.orden)) pinta(c, h, sin); }
  else if (n.lienzo) { if (n.lista) c.drawImage(n.lienzo, n.x, n.y, n.w, n.h); }
  else if (n.vivo) n.pinta(c, E);
  else { const i = imagenDe(n);
    if (n.vuelca) vuelca(c, n, i); else if (n.tipo === 'texto' && n.k < 1) { const x = auxiliar(0, i.c.width, i.c.height), p = -22 + 124 * n.k, g = x.createLinearGradient((n.x - i.x) * E, 0, (n.x + n.w - i.x) * E, 0), q = v => Math.min(1, Math.max(0, v / 100)); x.drawImage(i.c, 0, 0); x.globalCompositeOperation = 'destination-in'; g.addColorStop(0, `rgba(0,0,0,${p >= 0 ? 1 : Math.max(0, 1 + p / 22)})`); if (p > 0) g.addColorStop(q(p), '#000'); g.addColorStop(q(p + 22), `rgba(0,0,0,${p + 22 > 100 ? (p + 22 - 100) / 22 : 0})`); x.fillStyle = g; x.fillRect(0, 0, i.c.width, i.c.height); c.drawImage(x.canvas, 0, 0, i.c.width, i.c.height, i.x, i.y, i.w, i.h); }
    else { if (n.corta) { c.beginPath(); c.rect(n.x - n.aire, n.y - n.aire, n.corta - n.x + n.aire, n.h + 2 * n.aire); c.clip(); } c.drawImage(i.c, i.x, i.y, i.w, i.h); } }
  c.restore();
}
/** Gira la tarjeta sobre su borde de arriba, con perspectiva: tiras finas, cada una con su ancho. `vuelca` = grados. */
function vuelca(c, n, i) { const a = n.vuelca * Math.PI / 180, P = 1400, cx = n.x + n.w / 2, p = y => { const d = y - n.y, f = P / (P - d * Math.sin(a)); return [n.y + d * Math.cos(a) * f, f]; }, H = i.c.height, D = 2; for (let v = 0; v < H; v += D) { const h = Math.min(D, H - v), [y0, f] = p(i.y + v / V.E), [y1] = p(i.y + (v + h) / V.E); c.drawImage(i.c, 0, v, i.c.width, h, cx + (i.x - cx) * f, y0, i.w * f, y1 - y0 + .6 / V.E); } }
export { auxiliar };
