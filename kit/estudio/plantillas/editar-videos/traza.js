// Convierte cualquier dibujo de canvas (texto o logo) en contornos vectoriales: marching squares con interpolación.
import * as THREE from 'three';
export function contornos(alfa, W, H, tol = 0.22) {
  const a = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0 : alfa[y * W + x];
  const sig = new Map(), pt = new Map(), K = 0.5;
  const eh = (x, y) => { const k = 'h' + x + ',' + y; if (!pt.has(k)) { const p = a(x, y), q = a(x + 1, y); pt.set(k, [x + (K - p) / (q - p), y]); } return k; };
  const ev = (x, y) => { const k = 'v' + x + ',' + y; if (!pt.has(k)) { const p = a(x, y), q = a(x, y + 1); pt.set(k, [x, y + (K - p) / (q - p)]); } return k; };
  for (let y = -1; y < H; y++) for (let x = -1; x < W; x++) {
    const c = (a(x, y) > K ? 8 : 0) | (a(x + 1, y) > K ? 4 : 0) | (a(x + 1, y + 1) > K ? 2 : 0) | (a(x, y + 1) > K ? 1 : 0);
    if (!c || c === 15) continue;
    const T = () => eh(x, y), B = () => eh(x, y + 1), L = () => ev(x, y), R = () => ev(x + 1, y);
    const s = (p, q) => sig.set(p, q);
    // el interior queda siempre del mismo lado
    switch (c) {
      case 1: s(L(), B()); break; case 2: s(B(), R()); break; case 3: s(L(), R()); break; case 4: s(R(), T()); break;
      case 5: s(L(), T()); s(R(), B()); break; case 6: s(B(), T()); break; case 7: s(L(), T()); break; case 8: s(T(), L()); break;
      case 9: s(T(), B()); break; case 10: s(T(), R()); s(B(), L()); break; case 11: s(T(), R()); break; case 12: s(R(), L()); break;
      case 13: s(R(), B()); break; case 14: s(B(), L()); break;
    }
  }
  const lazos = [];
  while (sig.size) {
    const ini = sig.keys().next().value; let k = ini; const l = [];
    while (sig.has(k)) { l.push(pt.get(k)); const n = sig.get(k); sig.delete(k); k = n; }
    if (l.length > 6) lazos.push(esquinas(rdpCerrado(l, tol)));
  }
  return lazos;
}
// el trazado achaflana las esquinas un píxel; aquí se devuelven a su vértice exacto (sin esto el bisel las rompe)
function esquinas(p) {
  let l = p.slice(); for (let v = 0; v < 2; v++) for (let i = 0; i < l.length; i++) {
    const n = l.length; if (n < 8) break; const a = l[(i + n - 1) % n], b = l[i], c = l[(i + 1) % n], d = l[(i + 2) % n]; const L = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L(b, c) > 2.6 || L(a, b) < 3.5 || L(c, d) < 3.5) continue; const u = [b[0] - a[0], b[1] - a[1]], w = [d[0] - c[0], d[1] - c[1]], x = u[0] * w[1] - u[1] * w[0], sen = x / (L(a, b) * L(c, d)); if (Math.abs(sen) < .5) continue;
    const t = ((c[0] - a[0]) * w[1] - (c[1] - a[1]) * w[0]) / x, q = [a[0] + u[0] * t, a[1] + u[1] * t]; if (Math.hypot(q[0] - b[0], q[1] - b[1]) > 4) continue; if (i === n - 1) { l[i] = q; l.shift(); } else l.splice(i, 2, q);
  }
  // puntos a menos de 3,2 px se funden: el bisel los cruzaría y taparía los huecos agudos (la V, la E)
  for (let i = 0; i < l.length && l.length > 6; i++) { const j = (i + 1) % l.length; if (Math.hypot(l[j][0] - l[i][0], l[j][1] - l[i][1]) < 3.2) { l[i] = [(l[i][0] + l[j][0]) / 2, (l[i][1] + l[j][1]) / 2]; l.splice(j, 1); i--; } }
  return l;
}
function rdpCerrado(l, tol) { const m = l.length >> 1; return rdp(l.slice(0, m + 1), tol).slice(0, -1).concat(rdp(l.slice(m).concat([l[0]]), tol).slice(0, -1)); }
function rdp(p, tol) {
  const sal = new Uint8Array(p.length); sal[0] = sal[p.length - 1] = 1; const pila = [[0, p.length - 1]];
  while (pila.length) {
    const [i, j] = pila.pop(); const [ax, ay] = p[i], [bx, by] = p[j]; const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1; let m = 0, k = -1;
    for (let q = i + 1; q < j; q++) { const h = Math.max(0, Math.min(1, ((p[q][0] - ax) * dx + (p[q][1] - ay) * dy) / (L * L))), d = Math.hypot(p[q][0] - ax - h * dx, p[q][1] - ay - h * dy); if (d > m) { m = d; k = q; } }
    if (m > tol) { sal[k] = 1; pila.push([i, k], [k, j]); }
  }
  return p.filter((_, i) => sal[i]);
}
const area = l => { let s = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) s += (l[j][0] * l[i][1] - l[i][0] * l[j][1]); return s / 2; };
const dentro = (p, l) => { let r = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) r = !r; return r; };
// lazos en píxeles -> THREE.Shape[], con f(x,y)->[X,Y]
export function formas(lazos, f) {
  const info = lazos.map(l => ({ l, a: Math.abs(area(l)) })).filter(o => o.a > 4).sort((p, q) => q.a - p.a);
  info.forEach((o, i) => { o.nivel = 0; o.padre = null; for (let j = 0; j < i; j++) if (dentro([o.l[0][0] + .0131, o.l[0][1] + .0173], info[j].l)) { o.nivel++; o.padre = info[j]; } });
  const V = l => l.map(([x, y]) => new THREE.Vector2(...f(x, y)));
  info.forEach(o => { if (o.nivel % 2 === 0) o.s = new THREE.Shape(V(o.l)); });
  info.forEach(o => { if (o.nivel % 2 === 1) o.padre.s.holes.push(new THREE.Path(V(o.l))); });
  return info.filter(o => o.s).map(o => o.s);
}
const memo = new Map();
export function texto(t, { fam = 'Outfit', peso = 800, esp = -0.015, ital = '', R = 260 } = {}) {
  const k = [t, fam, peso, esp, ital].join('|'); if (memo.has(k)) return memo.get(k);
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  const pon = () => { x.font = `${ital} ${peso} ${R}px ${fam}`; x.letterSpacing = (esp * R) + 'px'; x.textBaseline = 'alphabetic'; };
  pon(); const m = x.measureText(t); c.width = Math.ceil(m.width + R * .4); c.height = Math.ceil(R * 1.6); pon(); x.fillText(t, R * .15, R * 1.15);
  const d = x.getImageData(0, 0, c.width, c.height).data, A = new Float32Array(c.width * c.height); for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3] / 255;
  const lz = contornos(A, c.width, c.height); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; lz.forEach(l => l.forEach(([p, q]) => { x0 = Math.min(x0, p); x1 = Math.max(x1, p); y0 = Math.min(y0, q); y1 = Math.max(y1, q); }));
  // unidades: 1 = tamaño de letra; origen en la línea base, borde izquierdo de la tinta
  const r = { formas: formas(lz, (p, q) => [(p - x0) / R, (R * 1.15 - q) / R]), ancho: (x1 - x0) / R, sube: (R * 1.15 - y0) / R, baja: (y1 - R * 1.15) / R };
  memo.set(k, r); return r;
}
/** Un logo o una figura (SVG, PNG…) a contornos de alto 1. Devuelve también su imagen, con el color corrido un poco hacia afuera para que el borde no salga negro. */
export async function imagenFormas(url) {
  if (memo.has(url)) return memo.get(url); const im = new Image(); im.crossOrigin = 'anonymous'; im.src = url; await im.decode();
  const h = 460, w = Math.max(8, Math.round(h * (im.naturalWidth || 1) / (im.naturalHeight || 1))), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, A = new Float32Array(w * h); for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3] / 255;
  x.globalCompositeOperation = 'destination-over'; for (let i = 0; i < 16; i++) x.drawImage(im, Math.cos(i / 8 * Math.PI) * 3, Math.sin(i / 8 * Math.PI) * 3, w, h);
  const r = { formas: formas(contornos(A, w, h, .3), (p, q) => [p / h, 1 - q / h]), ancho: w / h, lienzo: c }; memo.set(url, r); return r;
}
