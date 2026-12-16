/* Efectos de ambiente extra para imágenes fijas (solo canvas 2D, sin WebGL).
   Cada uno: fx_nombre(el, opciones) -> canvas pegado a `el` (ocupa todo `el`).
   Llamar ANTES de bizzcut() para que quede detrás, DESPUÉS para que quede delante.
   Opciones comunes: semilla, w, h (por defecto el tamaño de `el`), z (z-index). */
function _rng(s) { let a = (s || 1) >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function _lienzo(el, o, esc) {
  const w = o.w || el.clientWidth, hh = o.h || el.clientHeight, c = document.createElement('canvas');
  c.width = Math.round(w * (esc || 1)); c.height = Math.round(hh * (esc || 1));
  c.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${hh}px;pointer-events:none;` + (o.z != null ? `z-index:${o.z};` : '') + (o.css || '');
  el.appendChild(c); return c;
}
function _ruido(semilla) {
  const r = _rng(semilla), N = 256, t = new Float32Array(N * N); for (let i = 0; i < N * N; i++) t[i] = r();
  const v = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy), a = t[(yi & 255) * N + (xi & 255)], b = t[(yi & 255) * N + (xi + 1 & 255)], c = t[(yi + 1 & 255) * N + (xi & 255)], d = t[(yi + 1 & 255) * N + (xi + 1 & 255)]; return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w; };
  return (x, y, oct) => { let s = 0, a = .5, f = 1; for (let k = 0; k < (oct || 5); k++) { s += a * v(x * f, y * f); f *= 2.03; a *= .5; } return s; };
}
function _hex(c) { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

/* 1. HUMO / NIEBLA CON LUZ: densidad fbm con deformación de dominio; la luz se calcula
   por píxel con el gradiente de la densidad (lado que mira al foco se enciende). */
function fx_humo(el, o = {}) {
  const S = .5, c = _lienzo(el, o, S), W = c.width, H = c.height, g = c.getContext('2d'), n = _ruido(o.semilla || 7);
  const L = o.luz || { x: .72, y: .2 }, cl = _hex(o.colorLuz || '#FFB070'), ch = _hex(o.color || '#8E96A8'), dens = o.densidad ?? 1, esc = o.escala || 3.2;
  const D = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W * esc, v = y / H * esc * H / W, qx = n(u + 3.1, v + 1.7, 3), qy = n(u + 8.3, v + 2.8, 3);
    let d = n(u + 2.2 * qx, v * 1.5 + 2.2 * qy - .4, 5);
    d = Math.max(0, d - .36) * 2.6; const yy = y / H; d *= (o.piso ?? true) ? .25 + .95 * Math.pow(yy, 1.4) : 1;
    D[y * W + x] = Math.min(1, d * d * (3 - 2 * Math.min(1, d)) * dens);
  }
  const im = g.createImageData(W, H), p = im.data, lx = L.x * W, ly = L.y * H;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, d = D[i], gx = D[i + 3 > W * H - 1 ? i : Math.min(i + 3, y * W + W - 1)] - D[Math.max(i - 3, y * W)], gy = D[Math.min(i + 3 * W, W * H - 1)] - D[Math.max(i - 3 * W, 0)];
    let dx = lx - x, dy = ly - y; const r = Math.hypot(dx, dy) + 1; dx /= r; dy /= r;
    const cara = Math.max(0, -(gx * dx + gy * dy) * 4 + .35), caida = 1 / (1 + Math.pow(r / (W * .42), 2) * 2.2);
    const haz = caida * (.25 + 1.5 * cara), sombra = .32 + .5 * (1 - d);
    const k = i * 4;
    p[k] = Math.min(255, ch[0] * sombra + cl[0] * haz * 1.15); p[k + 1] = Math.min(255, ch[1] * sombra + cl[1] * haz * 1.15); p[k + 2] = Math.min(255, ch[2] * sombra + cl[2] * haz * 1.15);
    p[k + 3] = Math.min(255, (d * .92 + caida * caida * .16 * (o.halo ?? 1)) * 255);
  }
  g.putImageData(im, 0, 0); c.style.filter = 'blur(3px)'; return c;
}

/* 2. CHISPAS / BRASAS: estelas con núcleo blanco y cola que se enfría (blanco->ámbar->rojo),
   mezcla aditiva, y brasas desenfocadas por profundidad. */
function fx_chispas(el, o = {}) {
  const c = _lienzo(el, o), W = c.width, H = c.height, g = c.getContext('2d'), r = _rng(o.semilla || 11);
  const ox = (o.x ?? .5) * W, oy = (o.y ?? .62) * H, N = o.n || 150, K = W / 640;
  g.globalCompositeOperation = 'lighter';
  let gr = g.createRadialGradient(ox, oy, 0, ox, oy, W * .42); gr.addColorStop(0, 'rgba(255,150,50,.22)'); gr.addColorStop(.4, 'rgba(255,80,20,.10)'); gr.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < N; i++) {
    const a = -Math.PI / 2 + (r() - .5) * (o.abanico ?? 2.6), v = (90 + 430 * Math.pow(r(), 1.15)) * K, t = .25 + r() * .9, gv = 190 * K;
    const z = r(), lejos = z < .22, cerca = z > .9, largo = (lejos ? .03 : .05 + r() * .09), gros = (cerca ? 5 : lejos ? 1.1 : 1.4 + r() * 1.6) * K;
    const P = s => [ox + Math.cos(a) * v * s + (r() - .5) * 0, oy + Math.sin(a) * v * s + gv * s * s * .5];
    const pts = []; for (let k = 0; k <= 10; k++) pts.push(P(t - largo * (1 - k / 10)));
    const frio = Math.min(1, t / 1.1), col = frio < .45 ? [255, 214, 140] : frio < .8 ? [255, 140, 40] : [235, 62, 18];
    g.filter = cerca ? `blur(${5 * K}px)` : lejos ? `blur(${1.4 * K}px)` : 'none'; g.lineCap = 'round';
    for (let k = 1; k <= 10; k++) { const f = k / 10; g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${f * f * (cerca ? .5 : .9)})`; g.lineWidth = gros * (.3 + .7 * f); g.beginPath(); g.moveTo(pts[k - 1][0], pts[k - 1][1]); g.lineTo(pts[k][0], pts[k][1]); g.stroke(); }
    const [hx, hy] = pts[10], R = gros * (cerca ? 4 : 4.5);
    gr = g.createRadialGradient(hx, hy, 0, hx, hy, R); gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},.55)`); gr.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(hx, hy, R, 0, 7); g.fill();
    if (!cerca) { g.fillStyle = `rgba(255,250,235,${frio < .8 ? .95 : .4})`; g.beginPath(); g.arc(hx, hy, gros * .55, 0, 7); g.fill(); }
  }
  g.filter = 'none'; return c;
}

/* 3. NEÓN CON REFLEJO EN EL PISO: tubo = halo ancho + color + núcleo casi blanco;
   el piso lo refleja aplastado, borroso y roto por rugosidad, más el charco de luz. */
function fx_neon(el, o = {}) {
  const c = _lienzo(el, o), W = c.width, H = c.height, g = c.getContext('2d'), r = _rng(o.semilla || 5), col = o.color || '#FF2E88', rgb = _hex(col);
  const piso = (o.piso ?? .66) * H, K = W / 640, cx = (o.x ?? .5) * W, cy = (o.y ?? .3) * H, rw = (o.ancho ?? .62) * W / 2, rh = (o.alto ?? .36) * H / 2, rad = 46 * K;
  const traza = (q) => { q.beginPath(); q.roundRect(cx - rw, cy - rh, rw * 2, rh * 2, rad); if (o.trazo) o.trazo(q, W, H); };
  const tubo = (q, a) => {
    q.lineCap = 'round'; q.lineJoin = 'round'; q.globalCompositeOperation = 'lighter';
    [[60, .10], [30, .16], [14, .30]].forEach(([b, al]) => { q.filter = `blur(${b * K}px)`; q.strokeStyle = `rgba(${rgb},${al * a})`; q.lineWidth = 16 * K; traza(q); q.stroke(); });
    q.filter = `blur(${1.2 * K}px)`; q.strokeStyle = `rgba(${rgb},${a})`; q.lineWidth = 9 * K; traza(q); q.stroke();
    q.filter = `blur(${.8 * K}px)`; q.strokeStyle = `rgba(255,${200 + rgb[1] * .2 | 0},${215 + rgb[2] * .15 | 0},${.95 * a})`; q.lineWidth = 3.6 * K; traza(q); q.stroke(); q.filter = 'none';
  };
  // pared: baño de luz
  let gr = g.createRadialGradient(cx, cy, 0, cx, cy, W * .6); gr.addColorStop(0, `rgba(${rgb},.20)`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(0, 0, W, piso);
  // reflejo en el piso
  const t = document.createElement('canvas'); t.width = W; t.height = H; const q = t.getContext('2d');
  q.translate(0, piso); q.scale(1, -.62); q.translate(0, -piso); tubo(q, .9); q.setTransform(1, 0, 0, 1, 0, 0);
  const t2 = document.createElement('canvas'); t2.width = W; t2.height = H; const q2 = t2.getContext('2d');
  for (let y = Math.floor(piso); y < H; y++) { const d = (y - piso) / (H - piso), n = Math.sin(y * .9 + r() * 6) * (2 + 10 * d) * K * r(); q2.filter = `blur(${(1 + 7 * d) * K}px)`; q2.globalAlpha = .75 * Math.pow(1 - d, 1.3) + .05; q2.drawImage(t, 0, y, W, 1, n, y, W, 1); }
  g.fillStyle = 'rgba(6,6,10,.55)'; g.fillRect(0, piso, W, H - piso);
  g.globalCompositeOperation = 'lighter'; g.drawImage(t2, 0, 0);
  g.save(); g.translate(cx, piso + (H - piso) * .45); g.scale(1, .28); gr = g.createRadialGradient(0, 0, 0, 0, 0, W * .5); gr.addColorStop(0, `rgba(${rgb},.30)`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, W * .5, 0, 7); g.fill(); g.restore();
  gr = g.createLinearGradient(0, piso - 2, 0, piso + 3); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(.5, `rgba(${rgb},.22)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, piso - 2, W, 5);
  tubo(g, 1);
  // soportes del tubo
  g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(20,20,26,.9)'; [[-.6, -1], [.6, -1], [-.6, 1], [.6, 1]].forEach(([a, b]) => { g.fillRect(cx + a * rw - 3 * K, cy + b * rh - 7 * K, 6 * K, 14 * K); });
  return c;
}

/* 4. VIDRIO ROTO: grietas radiales + anillos desde un impacto; cada trozo es un polígono con
   su propia inclinación (refleja distinto el cielo), canto claro por un lado y oscuro por el otro. */
function fx_vidrio(el, o = {}) {
  const c = _lienzo(el, o), W = c.width, H = c.height, g = c.getContext('2d'), r = _rng(o.semilla || 3), K = W / 640;
  const ix = (o.x ?? .63) * W, iy = (o.y ?? .38) * H, NR = o.radios || 17, NA = o.anillos || 5, R = Math.hypot(W, H);
  // lámina completa: tinte + reflejo diagonal de ventana
  let gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(.3, 'rgba(190,225,235,.05)'); gr.addColorStop(.5, 'rgba(255,255,255,.14)'); gr.addColorStop(.56, 'rgba(190,225,235,.04)'); gr.addColorStop(1, 'rgba(120,170,185,.12)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const ang = [], rr = [0]; let a0 = r() * 6; for (let i = 0; i < NR; i++) { a0 += (Math.PI * 2 / NR) * (.55 + r() * .9); ang.push(a0); }
  for (let j = 1; j <= NA; j++) rr.push(R * .5 * Math.pow(j / NA, 1.9) * (.85 + r() * .3) + 14 * K); rr.push(R);
  const V = (i, j) => { const i2 = (i + NR) % NR, s = _rng(i2 * 97 + j * 13 + (o.semilla || 3)), a = ang[i2] + (s() - .5) * .10 * j, d = rr[j] * (j ? .88 + s() * .24 : 0); return [ix + Math.cos(a) * d, iy + Math.sin(a) * d]; };
  const lx = -.6, ly = -.8;
  for (let i = 0; i < NR; i++) for (let j = 0; j < rr.length - 1; j++) {
    const P = [V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)], tilt = (r() - .5), tx = r() - .5, ty = r() - .5, cerca = 1 - j / rr.length;
    const cxp = (P[0][0] + P[2][0]) / 2, cyp = (P[0][1] + P[2][1]) / 2, off = cerca * cerca * 5 * K * (r() - .3), dx = (cxp - ix), dy = (cyp - iy), dl = Math.hypot(dx, dy) + 1;
    g.save(); g.translate(dx / dl * off, dy / dl * off); g.beginPath(); P.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
    const bri = Math.max(0, tilt * 2.2 * cerca + (r() < .14 ? .5 : 0));
    gr = g.createLinearGradient(cxp - tx * 160 * K, cyp - ty * 160 * K, cxp + tx * 160 * K, cyp + ty * 160 * K);
    gr.addColorStop(0, `rgba(255,255,255,${.04 + bri * .5})`); gr.addColorStop(.5, `rgba(200,235,240,${.03 + bri * .12})`); gr.addColorStop(1, `rgba(20,50,60,${.05 + Math.max(0, -tilt) * .28 * cerca})`);
    g.fillStyle = gr; g.fill();
    // cantos: claro si mira a la luz, oscuro si no
    for (let k = 0; k < 4; k++) { const A = P[k], B = P[(k + 1) % 4], ex = B[0] - A[0], ey = B[1] - A[1], el2 = Math.hypot(ex, ey) + .01, nx = ey / el2, ny = -ex / el2, d = nx * lx + ny * ly;
      g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineWidth = (d > 0 ? 1.5 : 1.1) * K * (.6 + cerca); g.strokeStyle = d > 0 ? `rgba(255,255,255,${.25 + d * .7})` : `rgba(10,30,40,${.25 - d * .4})`; g.stroke();
      if (d > .5 && r() < .5) { g.lineWidth = 3.2 * K; g.strokeStyle = `rgba(160,240,235,${.22 * cerca})`; g.stroke(); } }
    g.restore();
  }
  // polvo de vidrio en el impacto + astillas finas
  for (let i = 0; i < 260; i++) { const a = r() * 7, d = Math.pow(r(), 2.4) * 120 * K, s = (.5 + r() * 1.6) * K; g.fillStyle = `rgba(255,255,255,${.3 + r() * .6})`; g.fillRect(ix + Math.cos(a) * d, iy + Math.sin(a) * d, s, s); }
  for (let i = 0; i < 46; i++) { const a = ang[i % NR] + (r() - .5) * .5, d0 = r() * 60 * K, d1 = d0 + (20 + r() * 110) * K; g.beginPath(); g.moveTo(ix + Math.cos(a) * d0, iy + Math.sin(a) * d0); g.lineTo(ix + Math.cos(a + .03) * d1, iy + Math.sin(a + .03) * d1); g.lineWidth = .7 * K; g.strokeStyle = `rgba(255,255,255,${.25 + r() * .4})`; g.stroke(); }
  gr = g.createRadialGradient(ix, iy, 0, ix, iy, 30 * K); gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(.4, 'rgba(235,250,250,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(ix - 40 * K, iy - 40 * K, 80 * K, 80 * K);
  return c;
}

/* 5. CONFETI METÁLICO: láminas con orientación 3D real (se proyectan y se acortan); el brillo
   es una banda anisótropa cuya posición depende de la normal; dorso más oscuro; foco por profundidad. */
function fx_confeti(el, o = {}) {
  const c = _lienzo(el, o), W = c.width, H = c.height, g = c.getContext('2d'), r = _rng(o.semilla || 21), K = W / 640;
  const pal = o.colores || [[255, 196, 60], [255, 122, 26], [232, 232, 240], [255, 70, 120], [90, 150, 255]], N = o.n || 120, L = [-.45, -.6, .66];
  const piezas = []; for (let i = 0; i < N; i++) piezas.push({ x: r() * W, y: Math.pow(r(), .8) * H, z: r(), a: r() * 6.28, b: r() * 6.28, g: r() * 6.28, col: pal[r() * pal.length | 0], tira: r() < .25, s: r() });
  piezas.sort((p, q) => p.z - q.z);
  for (const p of piezas) {
    const foco = Math.abs(p.z - .55), tam = (13 + 30 * p.z * p.z) * K, w = p.tira ? tam * .35 : tam, hh = p.tira ? tam * 2.6 : tam * .72;
    const ca = Math.cos(p.a), sa = Math.sin(p.a), cb = Math.cos(p.b), sb = Math.sin(p.b), cg = Math.cos(p.g), sg = Math.sin(p.g);
    // ejes u,v de la lámina rotados (Z*Y*X) y su normal
    const u = [cg * cb, sg * cb, -sb], v = [cg * sb * sa - sg * ca, sg * sb * sa + cg * ca, cb * sa], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const frente = n[2] > 0, nz = Math.abs(n[2]), nl = (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) * (frente ? 1 : -1), dif = Math.max(0, nl);
    const Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [p.x + (u[0] * i * w + v[0] * j * hh) / 2, p.y + (u[1] * i * w + v[1] * j * hh) / 2]);
    g.filter = foco > .3 ? `blur(${(foco - .3) * 16 * K}px)` : 'none';
    if (p.z < .75 && foco <= .3) { g.fillStyle = 'rgba(40,25,10,.13)'; g.beginPath(); Q.forEach((q, k) => k ? g.lineTo(q[0] + 7 * K, q[1] + 11 * K) : g.moveTo(q[0] + 7 * K, q[1] + 11 * K)); g.fill(); }
    const m = frente ? 1 : .72, base = p.col.map(x => x * m * (.62 + .5 * dif)), hi = p.col.map(x => Math.min(255, x * .5 + 150)), pos = Math.min(.92, Math.max(.08, .5 + (n[0] * .9 - n[1] * .6)));
    const esp = Math.pow(Math.max(0, 1 - Math.abs(nl - .82) * 2.2), 2) * (frente ? 1 : .35);
    const gr = g.createLinearGradient(Q[0][0], Q[0][1], Q[2][0], Q[2][1]);
    gr.addColorStop(0, `rgb(${base.map(x => x * .7 | 0)})`); gr.addColorStop(Math.max(0, pos - .2), `rgb(${base.map(x => x | 0)})`);
    gr.addColorStop(pos, `rgb(${base.map((x, k) => Math.min(255, x + (hi[k] - x) * (.25 + esp * .75) + 255 * esp * .35) | 0)})`);
    gr.addColorStop(Math.min(1, pos + .16), `rgb(${base.map(x => x * .92 | 0)})`); gr.addColorStop(1, `rgb(${base.map(x => x * .55 | 0)})`);
    g.fillStyle = gr; g.beginPath(); Q.forEach((q, k) => k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill();
    if (nz < .25) { g.strokeStyle = `rgba(255,255,255,${.5 * (1 - nz * 4)})`; g.lineWidth = 1 * K; g.stroke(); }
    if (esp > .75 && foco < .3) { g.globalCompositeOperation = 'lighter'; const R = tam * 1.3, rg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, R); rg.addColorStop(0, 'rgba(255,250,230,.6)'); rg.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = rg; g.fillRect(p.x - R, p.y - R, 2 * R, 2 * R); g.globalCompositeOperation = 'source-over'; }
  }
  g.filter = 'none'; return c;
}

/* 6. LÍQUIDO BRILLANTE (mapa de alturas): las manchas se pintan como campo, se convierte en
   altura con borde redondeado (menisco), y cada píxel se ilumina con su normal:
   difusa + especular Blinn + reflejo de un estudio falso (softboxes) + Fresnel + sombra de contacto.
   o.formas(pinta, W, H, rnd) permite dibujar la silueta; pinta(x,y,radio) suma una gota al campo. */
function fx_liquido(el, o = {}) {
  const c = _lienzo(el, o), W = c.width, H = c.height, g = c.getContext('2d'), r = _rng(o.semilla || 9), K = W / 640, col = _hex(o.color || '#FF7A1A');
  const f = document.createElement('canvas'); f.width = W; f.height = H; const q = f.getContext('2d'); q.globalCompositeOperation = 'lighter';
  const pinta = (x, y, R) => { const gr = q.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.beginPath(); q.arc(x, y, R, 0, 7); q.fill(); };
  if (o.formas) o.formas(pinta, W, H, r); else {
    const cx = (o.x ?? .5) * W, cy = (o.y ?? .62) * H;
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = r() * 150 * K; pinta(cx + Math.cos(a) * d * 1.5, cy + Math.sin(a) * d * .5, (50 + r() * 60) * K); }
    for (let i = 0; i < 11; i++) { const a = r() * 6.28, n = 8 + r() * 10 | 0, cur = (r() - .5) * .05; let x = cx + Math.cos(a) * 190 * K, y = cy + Math.sin(a) * 70 * K, R = (26 + r() * 20) * K, aa = a;
      for (let k = 0; k < n; k++) { pinta(x, y, R); x += Math.cos(aa) * R * .55 * 1.4; y += Math.sin(aa) * R * .55 * .6; aa += cur; R *= .9; }
      pinta(x + Math.cos(aa) * 14 * K, y + Math.sin(aa) * 6 * K, R * 2.1); }
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = (250 + r() * 130) * K; pinta(cx + Math.cos(a) * d * 1.2, cy + Math.sin(a) * d * .52, (8 + r() * r() * 26) * K); }
  }
  const src = q.getImageData(0, 0, W, H).data, Hm = new Float32Array(W * H), A = new Float32Array(W * H), um = o.umbral ?? .5, alto = (o.alto ?? 40) * K;
  for (let i = 0; i < W * H; i++) { const v = src[i * 4] / 255 * (src[i * 4 + 3] / 255), t = (v - um) / (1 - um); A[i] = Math.min(1, Math.max(0, (v - um) * 34 + .5)); Hm[i] = t > 0 ? Math.sqrt(1 - Math.pow(1 - Math.min(1, t * 2.4), 2)) * alto * (.75 + .25 * Math.min(1, t * 1.4)) : 0; }
  // suavizado del mapa de alturas (2 pasadas de caja separable) para que la normal no tenga dientes
  const T = new Float32Array(W * H); for (let pasa = 0; pasa < 2; pasa++) { for (let y = 0; y < H; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; T[i] = (Hm[i - 2] + Hm[i - 1] + Hm[i] + Hm[i + 1] + Hm[i + 2]) / 5; } for (let y = 2; y < H - 2; y++) for (let x = 0; x < W; x++) { const i = y * W + x; Hm[i] = (T[i - 2 * W] + T[i - W] + T[i] + T[i + W] + T[i + 2 * W]) / 5; } }
  // sombra de contacto debajo
  g.save(); g.filter = `blur(${9 * K}px)`; g.globalAlpha = o.sombra ?? .34; const sm = document.createElement('canvas'); sm.width = W; sm.height = H; const sq = sm.getContext('2d'), sd = sq.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { sd.data[i * 4] = 30; sd.data[i * 4 + 1] = 15; sd.data[i * 4 + 2] = 5; sd.data[i * 4 + 3] = A[i] * 255; } sq.putImageData(sd, 0, 0); g.drawImage(sm, 8 * K, 13 * K); g.restore();
  const im = g.createImageData(W, H), p = im.data, Lx = -.42, Ly = -.62, Lz = .66, hx = Lx, hy = Ly, hz = Lz + 1, hl = Math.hypot(hx, hy, hz);
  const estudio = (rx, ry, rz) => { // softboxes: tira larga arriba, ventana a la izquierda, rebote cálido abajo
    let e = 0; const u = rx / (rz + 1.2), v = ry / (rz + 1.2);
    e += (Math.abs(u + .1) < .42 && v < -.22 && v > -.46 ? 1 : 0) * 1.25; e += (u < -.34 && u > -.52 && Math.abs(v + .02) < .2 ? 1 : 0) * .7;
    e += (u > .3 && u < .36 && Math.abs(v) < .3 ? .45 : 0); return e + Math.max(0, -ry) * .18 + .05; };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (A[i] <= 0) continue;
    let nx = -(Hm[i + 1] - Hm[i - 1]) * .5, ny = -(Hm[i + W] - Hm[i - W]) * .5, nz = 1; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    const dif = Math.max(0, nx * Lx + ny * Ly + nz * Lz), esp = Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) / hl), 90);
    const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1, fres = .06 + .94 * Math.pow(1 - nz, 3.2), env = estudio(rx, ry, rz);
    const grosor = Math.min(1, Hm[i] / alto), osc = .5 + .5 * dif, sss = (1 - grosor) * .32; // borde fino deja pasar luz
    const k = i * 4, refl = env * (.2 + fres * .8) * 255 + esp * 300;
    p[k] = Math.min(255, col[0] * (osc + sss) + refl); p[k + 1] = Math.min(255, col[1] * (osc * .95 + sss) + refl); p[k + 2] = Math.min(255, col[2] * (osc * .9 + sss) + refl); p[k + 3] = A[i] * 255;
  }
  const t = document.createElement('canvas'); t.width = W; t.height = H; t.getContext('2d').putImageData(im, 0, 0); g.drawImage(t, 0, 0);
  return c;
}
