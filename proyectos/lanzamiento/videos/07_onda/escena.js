// 07 · ONDA: una sola línea continua recorre las cuatro partes de un sonido (golpe, cuerpo, aire, cola), muestra dónde va
// en un reel y termina escribiendo la palabra. Plano secuencia horizontal: la cámara viaja de izquierda a derecha.
(async () => {
await Promise.all(['400 60px Anton', '800 60px Tight', '600 40px Mono'].map(f => document.fonts.load(f)));
const TINTA = '#1b1140', CREMA = '#fff4e0', YC = 985, AN = 1080, DUR = 25.6;
const TI = [0, 2.8, 6.1, 9.4, 12.7, 15.8, 18.7, 22.6];
const cv = $('lienzo'), c = cv.getContext('2d'), mundo = $('mundo'), cam = $('cam');
const hash = (n, k = 0) => { let h = Math.imul((n | 0) * 374761393 + (k | 0) * 668265263 ^ 0x5bd1e995, 1274126177); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return ((h >>> 0) % 20001) / 10000 - 1; };
const ruido = (x, k = 0) => { const i = Math.floor(x), f = x - i; return lerp(hash(i, k), hash(i + 1, k), f); };
// el «pop» completo: golpe + cuerpo + aire, todo dentro de una cola
const pop = (s, cola = 1) => s < 0 ? 0 : -300 * Math.exp(-s / 11) * Math.cos(s * .3) + 215 * Math.sin(.11 * s - .00006 * s * s) * Math.exp(-s / (165 * cola)) * (1 - Math.exp(-s / 14)) + 60 * ruido(s / 4) * Math.exp(-s / 120) * (1 - Math.exp(-s / 20));
const camp = l => l < 150 || l > 930 ? 0 : Math.sin(Math.PI * (l - 150) / 780) ** .7;
const pulso = (t, a, d = .32) => Math.sin(Math.PI * u(a, a + d, t));

function onda(x, t) {
  const i = Math.floor(x / AN), l = x - i * AN, ti = TI[i] || 0, s = t - ti;
  if (i === 0) return pop(l - 250) * (PORTADA ? 1 : E.resorte(u(.2, .95, t)) * (1 + .22 * pulso(t, 1.25)));
  if (i === 1) { const d = l - 430; return d < 0 ? 0 : -330 * Math.exp(-d / 17) * Math.cos(d * .33) * (1 + .4 * pulso(t, ti + 1.9)); }
  if (i === 2) { const d = l - 150; return 205 * camp(l) * Math.sin(.094 * d - .000038 * d * d - s * 4.2); }
  if (i === 3) return 165 * camp(l) * ruido(l / 5, Math.floor(t * 15));
  if (i === 4) { const d = l - 190, dec = lerp(205, 62, E.io(pulso(t, ti + 1.75, 1.3))); return d < 0 ? 0 : -300 * Math.exp(-d / dec) * Math.sin(d * .078); }
  if (i === 5) { const d = Math.floor((l - 250) / 13) * 13; return Math.round(pop(d) / 34) * 34 * (1 + .25 * pulso(t, ti + 1.75)); }
  if (i === 6) { const en = lerp(372, 540, mov(t, ti + 1.25, ti + 1.6, E.back)), k = mov(t, ti + 2.35, ti + 2.6); return .72 * pop(l - en) * (1 - k * u(en + 215, en + 245, l)); }
  return 0;
}

// la palabra escrita con la misma línea (puntos a mano, unidos con una curva suave)
const P = [[0, 0], [70, 0], [118, -30], [168, -150], [215, -212], [150, -205], [92, -120], [150, -6], [228, -60], [238, -170], [205, -212], [262, -168], [318, -200], [345, -205], [348, -100], [350, 0], [352, -110], [392, -196], [446, -208], [480, -150], [482, -60], [500, -8], [545, -22], [610, -150], [668, -212], [600, -208], [548, -118], [602, -6], [690, -70], [722, -260], [730, -428], [733, -260], [733, -60], [752, -8], [800, -22], [868, -150], [928, -212], [860, -208], [806, -118], [860, -6], [948, -80], [968, -210], [970, -100], [975, -30], [1006, -2], [1060, 0], [1110, 0]];
const ESC = .8, PX0 = 96, W6 = 7 * AN, CUR = [];
for (let k = 0; k < P.length - 1; k++) { const a = P[Math.max(0, k - 1)], b = P[k], d = P[k + 1], e = P[Math.min(P.length - 1, k + 2)]; for (let q = 0; q < 14; q++) { const v = q / 14, v2 = v * v, v3 = v2 * v; CUR.push([.5 * (2 * b[0] + (d[0] - a[0]) * v + (2 * a[0] - 5 * b[0] + 4 * d[0] - e[0]) * v2 + (3 * b[0] - a[0] - 3 * d[0] + e[0]) * v3), .5 * (2 * b[1] + (d[1] - a[1]) * v + (2 * a[1] - 5 * b[1] + 4 * d[1] - e[1]) * v2 + (3 * b[1] - a[1] - 3 * d[1] + e[1]) * v3)]); } }
const YP = 110, PX1 = PX0 + 1110 * ESC;   // la palabra va un poco más abajo que la línea: la línea baja a escribirla

// ---------- textos del mundo ----------
const sec = i => crea('div', `left:${i * AN}px`, mundo); const S = TI.map((_, i) => { const e = sec(i); e.className = 'sec'; return e; });
const pon = (i, cls, css, html) => { const e = crea('div', css, S[i], html); e.className = cls; return e; };
const X = {};
X.h1 = pon(0, 'fr', 'top:246px;font-size:74px', 'Esto es'); X.h2 = pon(0, 'nom', 'top:330px', 'UN POP.'); X.h3 = pon(0, 'fr caja', 'top:1352px;font:400 92px/1.1 Anton;letter-spacing:2px;transform-origin:10% 50%', 'TIENE 4 PARTES');
const DATOS = [['GOLPE', 'Lo primero que oyes.', 'Dura 3 milésimas.'], ['CUERPO', 'El tono.', 'Grave pesa, agudo brilla.'], ['AIRE', 'La textura:', 'papel, agua, viento.'], ['COLA', 'Lo que tarda', 'en apagarse.']];
const SEC = DATOS.map(([n, a, b], k) => ({ num: pon(k + 1, 'num', '', `${k + 1} DE 4`), nom: pon(k + 1, 'nom', '', n), a: pon(k + 1, 'fr', 'top:1326px', a), b: pon(k + 1, 'fr', 'top:1412px', b) }));
X.r0 = pon(6, 'num', '', 'EN UN REEL'); X.r1 = pon(6, 'nom', 'top:326px;font-size:176px', '¿DÓNDE VA?');
X.r2 = pon(6, 'fr', 'top:1262px;font-size:64px', 'El golpe, justo en el corte.'); X.r3 = pon(6, 'fr', 'top:1340px;font-size:64px', 'La cola, recortada.'); X.r4 = pon(6, 'fr caja', 'top:1436px;font-size:54px;padding:8px 24px 12px;box-shadow:6px 7px 0 #1b1140', 'Así pone los efectos BizzCut');
X.e0 = pon(5, 'num', '', 'Y ESTE POP'); X.e1 = pon(5, 'nom', 'top:326px;font-size:150px;line-height:1.04', 'NO SE GRABÓ.<br>SE ESCRIBIÓ.'); X.e2 = pon(5, 'fr caja', 'top:1318px;font:600 44px/1.5 Mono;letter-spacing:-1px;transform-origin:10% 50%', 'pop(f0=400, salto=1.9, t60=0.055)'); X.e3 = pon(5, 'fr', 'top:1440px;font-size:56px', 'La receta real de nuestro banco.');
X.c1 = pon(7, 'nom', 'top:300px;font-size:230px', 'COMENTA'); X.c2 = pon(7, 'fr caja', 'top:1236px;font-size:66px;transform-origin:10% 50%', 'y te envío la guía de sonido');
const op = (e, v) => { e.style.opacity = v.toFixed(3); };
const sube = (e, t, a, d = 34) => { const k = mov(t, a, a + .3); op(e, u(a, a + .12, t)); e.style.transform = `translate(0,${((1 - k) * d).toFixed(1)}px)`; };
const planta = (e, t, a) => { const k = mov(t, a, a + .34, E.back); op(e, u(a, a + .06, t)); e.style.transform = `scale(1,${k.toFixed(4)})`; };
const salta = (e, t, a) => { const k = mov(t, a, a + .36, E.back); op(e, u(a, a + .08, t)); e.style.transform = `scale(${lerp(.5, 1, k).toFixed(4)}) rotate(${lerp(-6, -2, k).toFixed(2)}deg)`; };

function trazo(pts) {
  if (pts.length < 2) return;
  for (const [dx, dy, col, w] of [[8, 10, TINTA, 19], [0, 0, CREMA, 16]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(pts[0][0] + dx, pts[0][1] + dy); for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0] + dx, pts[k][1] + dy); c.stroke(); }
}
function rayos(x, y, k, n = 12, r = 1) { if (k <= 0 || k >= 1) return; c.strokeStyle = TINTA; c.lineWidth = 11 * (1 - k * .6); c.beginPath(); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + .26, r1 = lerp(70, 250, E.out3(k)) * r, r2 = r1 + lerp(90, 20, k) * r; c.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2); } c.stroke(); }

function cuadro(t) {
  if (PORTADA) return portada();
  let cx = 0; for (let i = 1; i < 8; i++) cx += AN * mov(t, TI[i] - .62, TI[i], E.io3);
  let pen = AN + 70; for (let i = 1; i < 8; i++) if (t >= TI[i] - .5) pen = i * AN + lerp(70, 1210, mov(t, TI[i] - .5, TI[i] + (i === 7 ? .0 : 1.2), E.io));
  const k6 = mov(t, TI[7] - .15, TI[7] + 1.75, E.io), sale6 = mov(t, TI[7] + 1.75, TI[7] + 2.0);
  const tiemblo = t > .2 ? 24 * Math.exp(-(t - .2) * 7) * Math.sin((t - .2) * 58) : 0;
  let z = 1; for (let i = 1; i < 8; i++) z += .03 * pulso(t, TI[i] - .05, .4); for (let i = 0; i < 8; i++) z += .05 * u(TI[i], (TI[i + 1] || DUR) - .6, t) * (1 - mov(t, (TI[i + 1] || 99) - .6, (TI[i + 1] || 99) - .2, E.io));
  cam.style.transform = `translate(${tiemblo.toFixed(1)}px,${(tiemblo * .4).toFixed(1)}px) scale(${z.toFixed(4)})`;
  mundo.style.transform = `translate(${(-cx).toFixed(1)}px,0)`;
  // ----- lienzo -----
  c.clearRect(0, 0, 1200, 1920); c.lineCap = 'round'; c.lineJoin = 'round';
  const X0 = cx - 60, aS = x => x - cx + 60;
  // tomas y marca de corte (sección 5), detrás de la línea
  const t5 = t - TI[6];
  if (t5 > -.7 && t < TI[7]) {
    const b = 6 * AN, j = mov(t, TI[6] + .15, TI[6] + .5, E.out5), golpe = pulso(t, TI[6] + 1.5, .5);
    c.setLineDash([18, 16]); c.strokeStyle = TINTA; c.lineWidth = 6; c.beginPath(); c.moveTo(aS(b + 540), 622); c.lineTo(aS(b + 540), 1240); c.stroke(); c.setLineDash([]);
    for (const [x0, txt, dir] of [[112, 'TOMA 1', -1], [546, 'TOMA 2', 1]]) {
      const x = aS(b + x0 + dir * (1 - j) * 500), y = 640; c.globalAlpha = u(TI[6] + .15, TI[6] + .25, t);
      c.fillStyle = TINTA; c.beginPath(); c.roundRect(x + 7, y + 9, 422, 104, 18); c.fill(); c.fillStyle = dir < 0 ? CREMA : '#ffd0e4'; c.beginPath(); c.roundRect(x, y, 422, 104, 18); c.fill(); c.strokeStyle = TINTA; c.lineWidth = 6; c.stroke();
      c.fillStyle = TINTA; c.font = '400 54px Anton'; c.textBaseline = 'middle'; c.fillText(txt, x + 28, y + 56); c.globalAlpha = 1;
    }
    c.fillStyle = TINTA; c.font = '400 44px Anton'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = u(TI[6] + .5, TI[6] + .6, t); c.fillText('CORTE', aS(b + 540), 588); c.globalAlpha = 1; c.textAlign = 'left';
    rayos(aS(b + 540), YC, u(TI[6] + 1.52, TI[6] + 2.0, t), 12, .8);
    const kt = mov(t, TI[6] + 2.35, TI[6] + 2.6); if (kt > 0) { const xt = aS(b + 540 + 230); c.strokeStyle = TINTA; c.lineWidth = 8; c.beginPath(); c.moveTo(xt, YC - 90 * kt); c.lineTo(xt, YC + 90 * kt); c.stroke(); }
  }
  rayos(aS(250), YC, u(.2, .75, t), 14, 1.5); rayos(aS(AN + 430), YC, u(TI[1] + .62, TI[1] + 1.1, t)); rayos(aS(AN + 430), YC, u(TI[1] + 1.9, TI[1] + 2.4, t));
  // la línea
  const fin = Math.min(pen, X0 + 1200), ini = Math.max(0, X0 - 20), pts = [];
  const bajada = x => YP * E.io(u(W6 - 220, W6 + PX0, x)) - YP * E.io(u(W6 + PX1, W6 + PX1 + 200, x));   // la línea baja a escribir y vuelve a subir
  for (let x = ini; x <= Math.min(fin, W6 + PX0); x += 2) pts.push([aS(x), YC + onda(x, t) + bajada(x)]);
  let punta = pts.length ? pts[pts.length - 1] : null;
  if (pen >= W6 + PX0 && k6 > 0) {
    const n = Math.round(k6 * (CUR.length - 1)); for (let k = 0; k <= n; k++) pts.push([aS(W6 + PX0 + CUR[k][0] * ESC), YC + YP + CUR[k][1] * ESC]);
    punta = pts[pts.length - 1];
    if (sale6 > 0) { for (let x = W6 + PX1; x <= W6 + PX1 + 260 * sale6; x += 4) pts.push([aS(x), YC + bajada(x)]); punta = null; }
  }
  trazo(pts);
  if (punta && pen < X0 + 1190 && t > .0 && (t < .2 || pen > AN + 80)) { c.fillStyle = TINTA; c.beginPath(); c.arc(punta[0], punta[1], 19, 0, 7); c.fill(); c.fillStyle = CREMA; c.beginPath(); c.arc(punta[0], punta[1], 9, 0, 7); c.fill(); }
  // ----- textos -----
  op(X.h1, t >= .2 ? 1 : 0); salta(X.h2, t, .2); X.h2.style.transformOrigin = '20% 60%'; salta(X.h3, t, 1.25);
  SEC.forEach((q, k) => { const a = TI[k + 1]; salta(q.num, t, a - .22); planta(q.nom, t, a - .12); sube(q.a, t, a + 1.0); sube(q.b, t, a + 1.62); });
  salta(X.r0, t, TI[6] - .22); planta(X.r1, t, TI[6] - .12); sube(X.r2, t, TI[6] + 1.5); sube(X.r3, t, TI[6] + 2.45); salta(X.r4, t, TI[6] + 3.0);
  salta(X.e0, t, TI[5] - .22); planta(X.e1, t, TI[5] - .12); salta(X.e2, t, TI[5] + 1.0); sube(X.e3, t, TI[5] + 1.7);
  planta(X.c1, t, TI[7] - .12); salta(X.c2, t, TI[7] + 1.85);
  X.c2.style.transform += ` scale(${(1 + .05 * pulso(t, 25.2, .4)).toFixed(4)})`; X.c1.style.transform += ` translate(0,${(-10 * pulso(t, 24.5, .35)).toFixed(1)}px)`;
}

function portada() {
  mundo.style.transform = 'none'; Object.values(X).forEach(e => op(e, 0)); SEC.forEach(q => Object.values(q).forEach(e => op(e, 0)));
  c.clearRect(0, 0, 1200, 1920); c.lineCap = 'round'; c.lineJoin = 'round';
  rayos(60 + 250, YC + 40, .5, 14, 1.02);
  const pts = []; for (let x = -60; x <= 1140; x += 2) pts.push([x + 60, YC + 40 + onda(Math.max(0, Math.min(1079, x)), 1) * 1.12]); trazo(pts);
  pon(0, 'fr', 'top:300px;font-size:84px;line-height:1.1', '¿De qué está hecho'); pon(0, 'nom', 'top:400px;font-size:196px', 'UN SONIDO?');
  pon(0, 'fr caja', 'top:1400px;font:400 96px/1.1 Anton;letter-spacing:2px;transform:rotate(-2deg)', 'TIENE 4 PARTES');
}
registra(DUR, cuadro);
})();
