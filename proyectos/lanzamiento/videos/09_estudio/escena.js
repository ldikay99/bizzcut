// 09 · ESTUDIO: qué hay detrás de 6 segundos de video. Una frase recorre los seis oficios del estudio (los agentes de
// .claude/agents); el revisor la devuelve una vez, y al final el video real («IDEA») se reproduce dentro del mundo.
(async () => {
await Promise.all(['800 60px Jak', '600 40px Jak'].map(f => document.fonts.load(f)));
const NF = 90, IDEA = await Promise.all(Array.from({ length: NF }, (_, i) => new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.src = `idea/f${String(i + 1).padStart(3, '0')}.jpg`; })));
const cv = $('c'), c = cv.getContext('2d'), hud = $('hud'), DUR = 23.6;
const A = 55.4, B = 32, U = 64, NAVY = '#1d2b53', CORAL = '#ff6b57', AMA = '#ffc93c', BLA = '#ffffff', VERDE = '#19b38a', ROJO = '#f0452e';
const iso = (x, y, z = 0) => [(x - y) * A, (x + y) * B - z * U];
const tono = (hex, f) => { const n = parseInt(hex.slice(1), 16), k = v => Math.round(cl(v * f, 0, 255)); return `rgb(${k(n >> 16)},${k(n >> 8 & 255)},${k(n & 255)})`; };
// camino: inicio, seis oficios y el teléfono
const N = [[0, 0], [6, 0], [6, 6], [12, 6], [12, 12], [18, 12], [18, 18], [25, 18]];
const OF = [['DIRECTOR', CORAL, 2.2], ['GUIONISTA', AMA, 1.5], ['ARTISTA', BLA, 1.9], ['ANIMADOR', CORAL, 1.4], ['SONIDISTA', AMA, 2.0], ['REVISOR', NAVY, 2.5]];
const LL = [5.4, 7.0, 8.6, 10.2, 11.8, 13.4];   // llegada a cada oficio
const RUTA = [[4.0, 0], [4.6, 0], [5.4, 1], [6.3, 1], [7.0, 2], [7.9, 2], [8.6, 3], [9.5, 3], [10.2, 4], [11.1, 4], [11.8, 5], [12.7, 5], [13.4, 6], [14.35, 6], [15.1, 4], [15.75, 4], [16.2, 5], [16.32, 5], [16.9, 6], [17.6, 6], [18.3, 7]];
const tramoS = t => { let k = 0; while (k < RUTA.length - 2 && t >= RUTA[k + 1][0]) k++; const a = RUTA[k], b = RUTA[k + 1]; return lerp(a[1], b[1], E.io(u(a[0], b[0], t))); };
const enRuta = s => { const i = Math.min(N.length - 2, Math.floor(s)), f = s - i; return [lerp(N[i][0], N[i + 1][0], f), lerp(N[i][1], N[i + 1][1], f)]; };

function cara(pts, col) { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); }
function caja(x, y, z, w, d, h, col, borde = true) {
  const p = (dx, dy, dz) => iso(x + dx, y + dy, z + dz);
  cara([p(0, d, 0), p(w, d, 0), p(w, d, h), p(0, d, h)], tono(col, col === NAVY ? .72 : .86)); cara([p(w, 0, 0), p(w, d, 0), p(w, d, h), p(w, 0, h)], tono(col, col === NAVY ? .5 : .7)); cara([p(0, 0, h), p(w, 0, h), p(w, d, h), p(0, d, h)], col === NAVY ? '#2b3c70' : col);
  if (borde) { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2.2; c.beginPath(); const a = p(0, d, h), b = p(w, d, h), e = p(w, 0, h); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.stroke(); }
}
const sombra = (x, y, w, d, a = .2) => { cara([iso(x + .35, y + .35), iso(x + w + .5, y + .35), iso(x + w + .5, y + d + .5), iso(x + .35, y + d + .5)], `rgba(20,90,80,${a})`); };
// dibujar plano sobre una cara superior: unidades de cuadrícula
const sobre = (x, y, z, fn) => { const [ox, oy] = iso(x, y, z); c.save(); c.transform(A, B, -A, B, ox, oy); fn(); c.restore(); };
const ICONO = [
  () => { c.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? .36 : .82, a = k * Math.PI / 5 - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); },
  () => { for (const [y, w] of [[-.5, 1.5], [0, 1.5], [.5, .9]]) { c.beginPath(); c.roundRect(-.75, y - .13, w, .26, .13); c.fill(); } },
  () => { c.beginPath(); c.arc(-.3, -.3, .42, 0, 7); c.fill(); c.beginPath(); c.moveTo(-.8, .8); c.lineTo(.1, -.1); c.lineTo(.8, .8); c.closePath(); c.fill(); },
  () => { c.beginPath(); c.moveTo(-.5, -.72); c.lineTo(.78, 0); c.lineTo(-.5, .72); c.closePath(); c.fill(); },
  (t) => { for (let k = 0; k < 5; k++) { const h = .35 + .55 * Math.abs(Math.sin(k * 1.7 + (t || 0) * 7)); c.beginPath(); c.roundRect(-.8 + k * .34, -h, .22, 2 * h, .11); c.fill(); } },
  () => { c.lineWidth = .3; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-.7, .05); c.lineTo(-.2, .55); c.lineTo(.75, -.55); c.stroke(); },
];
function oficio(k, t) {
  const [nx, ny] = N[k + 1], [nom, col, alt] = OF[k], w = 2.4, x = nx - 3.1, y = ny - 3.1, nace = mov(t, 2.5 + k * .1, 2.95 + k * .1, E.back);
  if (nace <= 0) return;
  let trab = 0; for (const a of (k === 3 ? [LL[3], 15.1] : k === 5 ? [LL[5], 16.9] : k === 4 ? [LL[4]] : [LL[k]])) { const q = t - a; if (q > 0 && q < 1) trab += Math.sin(q * 16) * Math.exp(-q * 3.2) * (1 - u(.8, 1, q)); }
  const h = alt * nace * (1 + .16 * trab), an = w * (1 - .05 * trab);
  sombra(x, y, w, w, .2 * nace); caja(x + (w - an) / 2, y + (w - an) / 2, 0, an, an, h, col);
  sobre(x + w / 2, y + w / 2, h, () => { const s = .95 * nace * (1 + .12 * Math.abs(trab)); c.scale(s, s); c.fillStyle = c.strokeStyle = col === AMA || col === BLA ? NAVY : '#fff'; if (k === 2) c.fillStyle = CORAL; ICONO[k](t); });
  // letrero
  const [sx, sy] = iso(x + w / 2, y + w / 2, h + 1.15), kk = mov(t, 2.75 + k * .1, 3.1 + k * .1, E.back); if (kk > 0) { c.save(); c.translate(sx, sy); c.scale(kk, kk); c.font = '800 30px Jak'; const tw = c.measureText(nom).width + 34; c.fillStyle = 'rgba(20,90,80,.22)'; c.beginPath(); c.roundRect(-tw / 2 + 3, -21 + 5, tw, 46, 23); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.roundRect(-tw / 2, -23, tw, 46, 23); c.fill(); c.fillStyle = NAVY; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(nom, 0, 1); c.restore(); }
}
function ficha(t) {
  if (t < 4.0 || t > 18.3) return;
  const s = tramoS(t), [x, y] = enRuta(s), cae = t < 4.6 ? 7 * (1 - E.rebota(u(4.0, 4.6, t))) : 0, flota = .34 + .06 * Math.sin(t * 6) + cae;
  let etapa = 0; [5.95, 7.55, 9.15, 10.75, 12.35].forEach((a, i) => { if (t >= a) etapa = i + 1; });
  const cambios = [5.95, 7.55, 9.15, 10.75, 12.35, 14.0, 15.4, 17.25]; let pum = 0; cambios.forEach(a => { pum += Math.sin(Math.PI * u(a, a + .3, t)); });
  const w = 1.6 * (1 + .22 * pum), h = .22, x0 = x - w / 2, y0 = y - w / 2, capas = etapa >= 4 ? 3 : 1;
  sombra(x0 - .1, y0 - .1, w, w, .22);
  for (let q = 0; q < capas; q++) { const z = flota + q * .3, col = etapa === 1 ? AMA : BLA; caja(x0, y0, z, w, w, h, col);
    if (q === capas - 1) sobre(x, y, z + h, () => { c.scale(w / 1.36, w / 1.36);
      if (etapa === 0) { c.fillStyle = '#c9d3e6'; c.beginPath(); c.roundRect(-.48, -.08, .96, .16, .08); c.fill(); }
      else if (etapa === 1) { c.fillStyle = NAVY; c.scale(.6, .6); ICONO[0](); }
      else if (etapa === 2) { c.fillStyle = NAVY; c.scale(.55, .55); ICONO[1](); }
      else { c.fillStyle = '#8fd8ff'; c.fillRect(-.56, -.56, 1.12, 1.12); c.fillStyle = AMA; c.beginPath(); c.arc(-.2, -.2, .22, 0, 7); c.fill(); c.fillStyle = CORAL; c.beginPath(); c.moveTo(-.56, .56); c.lineTo(.08, -.1); c.lineTo(.56, .56); c.closePath(); c.fill(); } }); }
  const zt = flota + capas * .3 + .0;
  if (etapa >= 5) for (let k = 0; k < 4; k++) { const hh = .25 + .4 * Math.abs(Math.sin(t * 9 + k * 1.9)); caja(x0 + w + .12, y0 + .1 + k * .32, flota, .2, .2, hh, VERDE, false); }
  // sello del revisor
  const mal = t >= 14.0 && t < 15.4, bien = t >= 17.25;
  if (mal || bien) { const [sx, sy] = iso(x, y, zt + .9), k = mov(t, mal ? 14.0 : 17.25, (mal ? 14.0 : 17.25) + .3, E.back); c.save(); c.translate(sx, sy - 6); c.scale(k, k); c.fillStyle = 'rgba(20,60,60,.25)'; c.beginPath(); c.arc(3, 6, 36, 0, 7); c.fill(); c.fillStyle = mal ? ROJO : VERDE; c.beginPath(); c.arc(0, 0, 36, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); if (mal) { c.moveTo(-14, -14); c.lineTo(14, 14); c.moveTo(14, -14); c.lineTo(-14, 14); } else { c.moveTo(-17, 1); c.lineTo(-5, 13); c.lineTo(17, -12); } c.stroke(); c.restore(); }
  // aros al transformarse
  cambios.forEach(a => { const k = u(a, a + .45, t); if (k > 0 && k < 1) { const [sx, sy] = iso(x, y, flota + .3); c.strokeStyle = `rgba(255,255,255,${1 - k})`; c.lineWidth = 7 * (1 - k); c.beginPath(); c.ellipse(sx, sy, 60 + 120 * E.out3(k), 34 + 70 * E.out3(k), 0, 0, 7); c.stroke(); } });
}
const TEL = { w: 156, h: 300 };
function telefono(t) {
  const [bx, by] = iso(N[7][0] + .4, N[7][1] + .4), nace = PORTADA ? 1 : t < 2.4 ? 1 : 1, x = bx - TEL.w / 2, y = by - TEL.h - 14;
  cara([iso(N[7][0] - .9, N[7][1] - .2), iso(N[7][0] + 1.7, N[7][1] - .2), iso(N[7][0] + 1.7, N[7][1] + 1.6), iso(N[7][0] - .9, N[7][1] + 1.6)], 'rgba(20,90,80,.24)');
  caja(N[7][0] - .7, N[7][1] - .3, 0, 2.0, 1.5, .28, NAVY);
  c.fillStyle = 'rgba(20,90,80,.25)'; c.beginPath(); c.roundRect(x + 10, y + 12, TEL.w, TEL.h, 22); c.fill();
  c.fillStyle = NAVY; c.beginPath(); c.roundRect(x, y, TEL.w, TEL.h, 22); c.fill();
  const prende = t < 2.6 || t >= 18.3, f = prende ? Math.floor(((t < 2.6 ? t : t - 18.3) * 15) % 59) : 0;   // el bucle evita el cierre de IDEA, que trae su propia palabra
  c.save(); c.beginPath(); c.roundRect(x + 7, y + 7, TEL.w - 14, TEL.h - 14, 16); c.clip(); c.drawImage(IDEA[f], x + 7, y + 7 + (TEL.h - 14 - (TEL.w - 14) * 16 / 9) / 2, TEL.w - 14, (TEL.w - 14) * 16 / 9); if (!prende) { c.fillStyle = 'rgba(29,43,83,.78)'; c.fillRect(x, y, TEL.w, TEL.h); c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.moveTo(bx - 16, y + TEL.h / 2 - 24); c.lineTo(bx + 26, y + TEL.h / 2); c.lineTo(bx - 16, y + TEL.h / 2 + 24); c.closePath(); c.fill(); } c.restore();
  const k = u(18.3, 18.8, t); if (k > 0 && k < 1) { c.strokeStyle = `rgba(255,255,255,${1 - k})`; c.lineWidth = 8 * (1 - k); c.beginPath(); c.roundRect(x - 40 * k, y - 40 * k, TEL.w + 80 * k, TEL.h + 80 * k, 22 + 40 * k); c.stroke(); }
}
function mundo(t) {
  // puntos de la cuadrícula
  c.fillStyle = 'rgba(255,255,255,.6)'; for (let x = -14; x <= 40; x += 2) for (let y = -16; y <= 36; y += 2) { const [sx, sy] = iso(x, y); c.beginPath(); c.ellipse(sx, sy, 5, 2.9, 0, 0, 7); c.fill(); }
  // banda
  for (let i = 0; i < N.length - 1; i++) { const [x1, y1] = N[i], [x2, y2] = N[i + 1], hx = x1 === x2 ? .62 : 0, hy = x1 === x2 ? 0 : .62, e = .62;
    const ax = Math.min(x1, x2) - (hx ? hx : e), ay = Math.min(y1, y2) - (hy ? hy : e), w = Math.abs(x2 - x1) + 2 * (hx || e), d = Math.abs(y2 - y1) + 2 * (hy || e); sombra(ax, ay, w, d, .14); caja(ax, ay, 0, w, d, .16, BLA, false); }
  c.fillStyle = 'rgba(29,43,83,.3)'; for (let i = 0; i < N.length - 1; i++) { const [x1, y1] = N[i], [x2, y2] = N[i + 1], L = Math.hypot(x2 - x1, y2 - y1), dx = (x2 - x1) / L, dy = (y2 - y1) / L; for (let s = ((t * 1.6) % .8); s < L; s += .8) { const px = x1 + dx * s, py = y1 + dy * s; cara([iso(px - .09 * dx - .34 * dy, py - .09 * dy - .34 * dx, .16), iso(px + .09 * dx - .34 * dy, py + .09 * dy - .34 * dx, .16), iso(px + .09 * dx + .34 * dy, py + .09 * dy + .34 * dx, .16), iso(px - .09 * dx + .34 * dy, py - .09 * dy + .34 * dx, .16)], 'rgba(29,43,83,.22)'); } }
  // casilla de salida
  caja(-1.0, -1.0, 0, 2, 2, .3, VERDE); sobre(0, 0, .3, () => { c.fillStyle = '#fff'; c.scale(.55, .55); ICONO[3](); });
  const s = tramoS(t), [fx, fy] = enRuta(s); let puesto = false;
  for (let k = 0; k < 6; k++) { if (!puesto && fx + fy < N[k + 1][0] + N[k + 1][1] - 5) { ficha(t); puesto = true; } oficio(k, t); }
  if (!puesto) ficha(t);
  telefono(t);
}

// ---------- cámara: sigue a la ficha con retraso, y abre y cierra el plano ----------
const [TX, TY] = (() => { const [x, y] = iso(N[7][0] + .4, N[7][1] + .4); return [x, y - TEL.h / 2 - 14]; })();
const CEN = [170, 610];
function camara(t) {
  let sx = 0, sy = 0; for (let q = 0; q < 6; q++) { const [x, y] = enRuta(tramoS(Math.max(4, t - q * .07))), p = iso(x, y, .5); sx += p[0] / 6; sy += p[1] / 6; } sx -= 60; sy -= 110;
  const K = [[0, TX, TY - 62, 3.3], [2.3, TX, TY - 58, 3.5], [3.2, CEN[0], CEN[1] - 120, .66], [3.5, CEN[0], CEN[1] - 120, .67], [4.05, 0, -90, 1.5], [4.6, 0, -90, 1.55], [5.0, null, null, 1.55], [17.7, null, null, 1.55], [18.75, TX, TY - 62, 3.2], [20.6, TX, TY - 58, 3.35], [21.2, TX - 20, TY - 110, 2.25], [23.6, TX - 20, TY - 110, 2.35]];
  let k = 0; while (k < K.length - 2 && t >= K[k + 1][0]) k++;
  const a = K[k], b = K[k + 1], v = u(a[0], b[0], t), e = (b[0] - a[0] > 1.3 ? v : E.io3(v)), X = q => q[1] == null ? sx : q[1], Y = q => q[2] == null ? sy : q[2];
  const z = Math.exp(lerp(Math.log(a[3]), Math.log(b[3]), e));
  return [lerp(X(a), X(b), e), lerp(Y(a), Y(b), e), z, 900];
}

// ---------- textos ----------
const T = [[.15, 1.5, 'Este video dura<br><em>6 segundos.</em>'], [1.5, 4.0, 'Detrás hay<br><em>6 oficios.</em>'], [4.0, 5.35, 'Todo empieza<br>con <em>una frase.</em>'],
  [5.4, 6.95, 'El <em>director</em><br>decide la idea.'], [7.0, 8.55, 'El <em>guionista</em><br>la deja corta.'], [8.6, 10.15, 'El <em>artista</em><br>le da luz y color.'], [10.2, 11.75, 'El <em>animador</em><br>la pone a moverse.'], [11.8, 13.35, 'El <em>sonidista</em><br>le pone cada golpe.'],
  [13.4, 14.0, 'El <em>revisor</em><br>busca lo que falla.'], [14.0, 15.7, 'Y la <em>devuelve.</em>'], [15.7, 17.2, 'Se corrige<br>y vuelve a pasar.'], [17.25, 18.3, '<em>Ahora sí.</em>'], [18.3, 21.0, '6 segundos.<br><em>6 oficios.</em>'], [21.05, 99, 'Comenta']].map(([a, b, h]) => { const e = crea('div', '', hud, h); e.className = 't'; return [a, b, e]; });
const pal = crea('div', '', hud, 'ESTUDIO'); pal.id = 'pal'; const env = crea('div', '', hud, 'y te envío el mapa.'); env.id = 'env';
const op = (e, v) => { e.style.opacity = cl(v).toFixed(3); e.style.visibility = v <= .001 ? 'hidden' : 'visible'; };

function cuadro(t) {
  if (PORTADA) return portada();
  const [cx, cy, z, py] = camara(t), tiembla = t > 14.0 && t < 14.5 ? Math.sin((t - 14) * 60) * 12 * (1 - u(14, 14.5, t)) : 0;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#bfeee2'; c.fillRect(0, 0, 1080, 1920);
  c.setTransform(z, 0, 0, z, 540 - cx * z + tiembla, py - cy * z); mundo(t);
  c.setTransform(1, 0, 0, 1, 0, 0); const g = c.createLinearGradient(0, 300, 0, 640); const hh = lerp(500, 690, mov(t, 21.0, 21.3)); g.addColorStop(0, 'rgba(191,238,226,1)'); g.addColorStop(.7, 'rgba(191,238,226,.97)'); g.addColorStop(1, 'rgba(191,238,226,0)'); c.save(); c.translate(0, 0); c.scale(1, (hh + 110) / 640); c.translate(0, -200 * 0); c.fillStyle = g; c.fillRect(0, 0, 1080, 640); c.restore();
  T.forEach(([a, b, e]) => { const k = mov(t, a, a + .3, E.out5); op(e, u(a, a + .1, t) * (t < b ? 1 : 0)); e.style.transform = `translate(${(tiembla * .6).toFixed(1)}px,${((1 - k) * 44).toFixed(1)}px)`; });
  const kp = mov(t, 21.3, 21.65, E.back), lat = 1 + .05 * Math.sin(Math.PI * u(22.7, 23.1, t)); op(pal, u(21.3, 21.35, t)); pal.style.transform = `scale(${(lerp(.5, 1, kp) * lat).toFixed(4)}) rotate(${lerp(-8, -2, kp).toFixed(2)}deg)`;
  op(env, u(21.8, 22.0, t)); env.style.transform = `translate(0,${((1 - mov(t, 21.8, 22.15)) * 30).toFixed(1)}px)`;
}
function portada() {
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#bfeee2'; c.fillRect(0, 0, 1080, 1920); const z = .64; c.setTransform(z, 0, 0, z, 540 - 170 * z, 1150 - 610 * z); mundo(13.0);
  c.setTransform(1, 0, 0, 1, 0, 0); T.forEach(([, , e]) => op(e, 0)); op(pal, 0); op(env, 0);
  const e = crea('div', 'top:300px;font-size:98px', hud, 'Detrás de<br><em>6 segundos</em><br>de video'); e.className = 't';
}
registra(DUR, cuadro);
})();
