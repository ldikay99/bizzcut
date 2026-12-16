// Efectos de ambiente en CSS/SVG/canvas. Todo con semilla fija: la misma ficha da siempre la misma imagen.
let _s = 11; const sem = n => { _s = n; }; const az = (a = 1, b) => { _s = (_s * 16807) % 2147483647; const r = _s / 2147483647; return b == null ? r * a : a + r * (b - a); };
const de = A => A[Math.floor(az(A.length))];
const lz = (W, H, css, padre) => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.style.cssText = 'position:absolute;' + css; padre.appendChild(c); return c; };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), suave = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const _R = new Float32Array(65536).map(() => Math.random()); (() => { let s = 5; for (let i = 0; i < 65536; i++) { s = (s * 16807) % 2147483647; _R[i] = s / 2147483647; } })();
function ruido(x, y) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const g = (a, b) => _R[((a & 255) + (b & 255) * 256)]; return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; }
const nube = (x, y, o = 4) => { let s = 0, a = .5; for (let k = 0; k < o; k++) { s += a * ruido(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= .5; } return s; };

// Masa con volumen (nieve): bolas fundidas en un mapa de alturas y luz calculada por píxel.
function masa(cv, bolas, { funde = 5, grano = 5, luz = '#ffffff', sombra = '#8fb9e6', esc = .045, plano = .5, huellas } = {}) {
  const W = cv.width, H = cv.height, h = new Float32Array(W * H), t = new Float32Array(W * H);
  for (const [cx, cy, r, a = 1] of bolas) for (let y = Math.max(0, cy - r | 0); y < Math.min(H, cy + r); y++) for (let x = Math.max(0, cx - r | 0); x < Math.min(W, cx + r); x++) { const d = r * r - (x - cx) ** 2 - (y - cy) ** 2; if (d > 0) { const z = Math.sqrt(d) * a, i = y * W + x; if (z > h[i]) h[i] = z; } }
  const pasa = (A, B, n, m, sx, sy) => { const q = 2 * funde + 1; for (let j = 0; j < m; j++) { let s = 0; for (let i = -funde; i <= funde; i++) s += A[Math.min(n - 1, Math.max(0, i)) * sx + j * sy]; for (let i = 0; i < n; i++) { B[i * sx + j * sy] = s / q; s += A[Math.min(n - 1, i + funde + 1) * sx + j * sy] - A[Math.max(0, i - funde) * sx + j * sy]; } } };
  for (let k = 0; k < 2; k++) { pasa(h, t, W, H, 1, W); pasa(t, h, H, W, W, 1); }
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (h[i] > .2) h[i] += (nube(x * esc, y * esc, 4) - .47) * grano * 4 * Math.min(1, h[i] / 8) + (ruido(x * .7, y * .7) - .5) * .22;
  if (huellas) for (const [x0, y0, x1, y1, w, p] of huellas) for (let y = Math.min(y0, y1) - 12 | 0; y < Math.max(y0, y1) + 12; y++) for (let x = Math.min(x0, x1) - 12 | 0; x < Math.max(x0, x1) + 12; x++) { if (x < 1 || y < 1 || x >= W || y >= H) continue; const ux = x1 - x0, uy = y1 - y0, t = Math.min(1, Math.max(0, ((x - x0) * ux + (y - y0) * uy) / (ux * ux + uy * uy))), d = Math.hypot(x - x0 - ux * t, y - y0 - uy * t), q = -p * Math.exp(-d * d / (2 * w * w)) + p * .07 * Math.exp(-((d - w * 2.4) ** 2) / (2 * w * w)); h[y * W + x] = Math.max(.5, h[y * W + x] + q); }
  const g = cv.getContext('2d'), im = g.createImageData(W, H), D = im.data, a = hex(luz), b = hex(sombra);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (h[i] < .3) continue; const nx = (h[i - 1] - h[i + 1]) * plano, ny = (h[i - W] - h[i + W]) * plano, n = 1 / Math.sqrt(nx * nx + ny * ny + 1);
    let l = (-.46 * nx - .6 * ny + .66) * n; l = suave(-.25, .92, l); l = .12 + .88 * l; const br = _R[(x * 7 + y * 131) & 65535] > .9975 ? .25 : 0, o = i * 4;
    for (let c = 0; c < 3; c++) D[o + c] = Math.min(255, b[c] + (a[c] - b[c]) * l + br * 255); D[o + 3] = 255 * suave(.6, 4, h[i]);
  }
  g.putImageData(im, 0, 0); return cv;
}
// Escarcha: cristales que entran desde los bordes de un rectángulo.
function escarcha(cv, ancho, fuerza = .95) {
  const W = cv.width, H = cv.height, g = cv.getContext('2d'), im = g.createImageData(W, H), D = im.data;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    const d = Math.min(x, y, W - 1 - x, H - 1 - y) / ancho; if (d > 1.9) continue;
    const w1 = nube(x * .012, y * .012, 3) * 5, r1 = 1 - Math.abs(2 * ruido(x * .05 + w1, y * .05 - w1) - 1), r2 = 1 - Math.abs(2 * ruido(x * .13 - w1, y * .13 + w1) - 1), c = Math.pow(r1, 5) * .75 + Math.pow(r2, 4) * .5;
    const base = suave(0, 1, 1 - d * 1.25 + (nube(x * .02, y * .02, 4) - .47) * 1.3), e = Math.min(1, base * .8 + c * suave(0, .7, 1 - d * .55 + (w1 - 2.4) * .25));
    D[i] = 226 + 29 * c; D[i + 1] = 243 + 12 * c; D[i + 2] = 255; D[i + 3] = 255 * fuerza * e;
  }
  g.putImageData(im, 0, 0); return cv;
}
// ---- piezas en SVG (se arman una vez y se reutilizan como imagen) ----
const uri = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
const svg = (vb, c) => uri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='${vb}'>${c}</svg>`);
const grad = (id, A, t = 'linearGradient', x = "x1='0' y1='0' x2='1' y2='1'") => `<${t} id='${id}' ${x}>${A.map(([o, c, a = 1]) => `<stop offset='${o}' stop-color='${c}' stop-opacity='${a}'/>`).join('')}</${t}>`;
function flor(c1, c2, c3) {
  const P = 'M0 2C-30-14-37-52-14-78-8-83-3-78 0-70 3-78 8-83 14-78 37-52 30-14 0 2z'; let s = `<defs>${grad('p', [[0, c3], [.35, c2], [1, c1]], 'radialGradient', "gradientUnits='userSpaceOnUse' cx='0' cy='0' r='84'")}${grad('q', [[0, '#fff', .55], [.6, '#fff', 0]], 'linearGradient', "x1='0' y1='0' x2='1' y2='.6'")}</defs>`;
  for (let k = 0; k < 5; k++) s += `<g transform='rotate(${k * 72 + 6})'><path d='${P}' fill='#8a1f4d' opacity='.22' transform='translate(2 4)'/><path d='${P}' fill='url(#p)'/><path d='${P}' fill='url(#q)'/><path d='M0-8Q-5-38-9-62M0-8V-60M0-8Q5-38 9-62' stroke='${c3}' stroke-width='1' fill='none' opacity='.45'/></g>`;
  for (let k = 0; k < 14; k++) { const a = k * .449 + .1, r = 17 + (k % 3) * 6; s += `<path d='M0 0L${Math.cos(a) * r} ${Math.sin(a) * r}' stroke='#fff3d8' stroke-width='1.3'/><circle cx='${Math.cos(a) * r}' cy='${Math.sin(a) * r}' r='2.8' fill='#ffc23d' stroke='#c77a12' stroke-width='.6'/>`; }
  return svg('-90 -90 180 180', s + `<circle r='7' fill='${c3}'/>`);
}
const petalo = (c1, c2) => svg('-40 -90 80 100', `<defs>${grad('p', [[0, c2], [1, c1]], 'linearGradient', "x1='.5' y1='1' x2='.3' y2='0'")}</defs><path d='M0 2C-30-14-37-52-14-78-8-83-3-78 0-70 3-78 8-83 14-78 37-52 30-14 0 2z' fill='url(#p)'/><path d='M0 0C-24-16-30-50-13-74-12-50-8-24 0 0z' fill='#fff' opacity='.45'/>`);
function hoja(c1, c2, vena) { let v = ''; for (let k = 1; k < 8; k++) { const y = 80 - k * 20; v += `M0 ${y}Q${22 - k} ${y - 12} ${36 - Math.abs(k - 3.4) * 6} ${y - 26}M0 ${y}Q${-22 + k} ${y - 12} ${-36 + Math.abs(k - 3.4) * 6} ${y - 26}`; }
  return svg('-50 -105 100 220', `<defs>${grad('a', [[0, c1], [1, c2]])}</defs><path d='M0 84C-46 48-50-34 0-100 50-34 46 48 0 84z' fill='url(#a)'/><path d='M0 84C46 48 50-34 0-100z' fill='#000' opacity='.13'/><path d='M0 84C-36 46-44-20-8-84-26-20-18 40 0 84z' fill='#fff' opacity='.16'/><path d='${v}' stroke='${vena}' stroke-width='1.5' fill='none' opacity='.6'/><path d='M0-96V112' stroke='${vena}' stroke-width='3.4' stroke-linecap='round'/>`); }
function arce(c1, c2, vena) { const M = [[13, -74], [27, -81], [21, -45], [42, -66], [48, -52], [74, -57], [63, -33], [76, -25], [38, 5], [43, 19], [4, 13]], d = `M0-102L${M.map(p => p.join(' ')).join('L')}L${[...M].reverse().map(([x, y]) => `${-x} ${y}`).join('L')}z`, m = `M0-102L${M.map(p => p.join(' ')).join('L')}L0 13z`;
  return svg('-84 -108 168 180', `<defs>${grad('a', [[0, c1], [.55, c2], [1, c1]], 'linearGradient', "x1='0' y1='0' x2='.9' y2='1'")}</defs><g stroke-linejoin='round'><path d='${d}' fill='url(#a)' stroke='url(#a)' stroke-width='5'/><path d='${m}' fill='#000' opacity='.14'/></g><path d='M0 12L-30 2L-60-28M0 12L-30-28L-36-54M0 12L30-28L36-54M0 12L60-28' stroke='#fff' stroke-width='5' opacity='.12' fill='none'/><path d='M0 66Q4 40 0 12V-92M0 12L-66-40M0 12L66-40M0-14L-34-54M0-14L34-54M0-46L-14-68M0-46L14-68M0 12L-34 12M0 12L34 12' stroke='${vena}' stroke-width='2.4' fill='none' stroke-linecap='round' opacity='.75'/>`); }
function citrico(c, pulpa, borde) { let s = `<defs>${grad('g', [[0, '#fff3c4'], [.25, pulpa], [1, c]], 'radialGradient', "gradientUnits='userSpaceOnUse' cx='0' cy='0' r='82'")}</defs><circle r='100' cy='9' fill='${borde}'/><circle r='100' cy='9' fill='#000' opacity='.2'/><circle r='100' fill='${c}'/><circle r='93' fill='#fff6da'/>`;
  for (let k = 0; k < 10; k++) { let l = ''; for (let j = 0; j < 9; j++) { const x = -18 + j * 4.5; l += `M${x * .25} ${-18 - (j % 3) * 5}Q${x * .7} -44 ${x} ${-70 - (j % 2) * 5}`; } s += `<g transform='rotate(${k * 36})'><path d='M0-9L-22-72Q-24-82-13-84 0-87 13-84 24-82 22-72z' fill='url(#g)' stroke='url(#g)' stroke-width='3' stroke-linejoin='round'/><path d='${l}' stroke='#fff' stroke-width='1.5' opacity='.38' fill='none'/></g>`; }
  return svg('-104 -104 208 220', s + `<path d='M-84-38A92 92 0 0 1 -10-92' stroke='#fff' stroke-width='7' stroke-linecap='round' fill='none' opacity='.55'/>`); }
function palma(c1, c2) { let s = `<defs>${grad('v', [[0, c1], [1, c2]], 'linearGradient', "x1='0' y1='0' x2='0' y2='1'")}</defs>`;
  for (let k = 0; k < 30; k++) { const t = k / 29, x = 30 + t * 640, y = 200 - Math.sin(t * 1.9) * 95, L = 185 * Math.sin(Math.PI * (.12 + t * .83)) + 24; for (const q of [-1, 1]) { const a = q * (72 - t * 46) + (-26 + t * 60); s += `<g transform='translate(${x} ${y}) rotate(${a})'><path d='M0 0Q${L * .4} ${-13} ${L} 4Q${L * .4} ${15} 0 0z' fill='url(#v)'/><path d='M0 0Q${L * .5} 0 ${L} 4' stroke='#fff' stroke-width='1.2' opacity='.28' fill='none'/></g>`; } }
  let d = 'M0 206'; for (let k = 0; k <= 30; k++) { const t = k / 29; d += `L${30 + t * 640} ${200 - Math.sin(t * 1.9) * 95}`; } return svg('-40 -80 860 480', s + `<path d='${d}' stroke='${c2}' stroke-width='7' fill='none' stroke-linecap='round'/>`); }
// pone una pieza: x,y es el centro
function pon(el, u, x, y, w, pr, { g = az(360), rx = 0, ry = 0, des = 0, som = '0 10px 10px rgba(0,0,0,.3)', op = 1, z } = {}) {
  return h('div', `left:${x - w / 2}px;top:${y - w * pr / 2}px;width:${w}px;height:${w * pr}px;background:${u} center/100% 100% no-repeat;opacity:${op};filter:${som ? `drop-shadow(${som})` : ''} ${des ? `blur(${des}px)` : ''};transform:${z ? `translateZ(${z}px) ` : 'perspective(900px) '}rotate(${g}deg) rotateX(${rx}deg) rotateY(${ry}deg)`, el); }
// gota de agua sobre una superficie
function gota(el, x, y, r, z = 1) { const k = () => 44 + az(14); h('div', `left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r * az(.9, 1.15)}px;border-radius:${k()}% ${k()}% ${k()}% ${k()}%/${k()}% ${k()}% ${k()}% ${k()}%;transform:translateZ(${z}px);background:radial-gradient(circle at 30% 24%,#fff 0 7%,rgba(255,255,255,.35) 11%,transparent 20%),radial-gradient(circle at 68% 80%,rgba(255,246,214,.75),rgba(255,230,170,.18) 34%,transparent 56%),linear-gradient(145deg,rgba(0,0,0,.42),rgba(255,255,255,.1) 62%,rgba(255,255,255,.34));box-shadow:${r * .14}px ${r * .3}px ${r * .38}px rgba(0,0,0,.5),inset 0 0 ${r * .22}px rgba(255,255,255,.35)`, el); }
