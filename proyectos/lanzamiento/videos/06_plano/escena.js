// 06 · PLANO: un botón de la consola de BizzCut sale de un plano en cuatro pasos. Todo lo que se ve se calcula aquí:
// la forma, el mapa de alturas, la luz punto por punto y el material. Las cuatro líneas que salen en pantalla son las de este archivo.
(async () => {
await Promise.all(['600 40px Mono', '400 40px Mono', '600 40px Inter', '700 40px Inter'].map(f => document.fonts.load(f)));
await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
const CX = 540, CY = 900, KW = 620, KH = 460, KR = 92, OX = 110, OY = 550, OW = 860, OH = 700, N = OW * OH, PASO = 4.6, AM = '#ffd84a';
const T = { g: 0, p1: 1.7, p2: 4.7, p3: 8.2, p4: 12.4, fin: 15.35, cta: 17.5, dur: 20 };

// ---------- 1 · forma ----------
const redondo = (x, y, a, b, r) => { const qx = Math.abs(x) - a + r, qy = Math.abs(y) - b + r; return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r; };
const domo = d => d <= 0 ? 0 : d >= 54 ? 1 : Math.sqrt(1 - (1 - d / 54) ** 2);
const tinta = (blur) => { const cv = document.createElement('canvas'); cv.width = OW; cv.height = OH; const c = cv.getContext('2d', { willReadFrequently: true }); if (blur) c.filter = `blur(${blur}px)`; c.font = '600 96px Mono'; c.letterSpacing = '14px'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText('CORTE', OW / 2 + 7, OH / 2 + 6); const d = c.getImageData(0, 0, OW, OH).data, o = new Float32Array(N); for (let k = 0; k < N; k++) o[k] = d[k * 4 + 3] / 255; return o; };
const letra = tinta(0), letras = tinta(5);
// ---------- 2 · altura ----------
const alto = new Float32Array(N), borde = new Float32Array(N), nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N), pend = new Float32Array(N);
for (let j = 0, k = 0; j < OH; j++) for (let i = 0; i < OW; i++, k++) {
  const x = i - OW / 2 + .5, y = j - OH / 2 + .5;
  const forma = redondo(x, y, 310, 230, 92);
  const p = domo(-forma);
  alto[k] = 40 * p + 6 * p * (1 - (x * x / 96100 + y * y / 52900) * .5) + 7 * letras[k] * p;
  borde[k] = cl(.5 - forma);
}
for (let j = 1; j < OH - 1; j++) for (let i = 1; i < OW - 1; i++) {
  const k = j * OW + i, dx = (alto[k + 1] - alto[k - 1]) / 2, dy = (alto[k + OW] - alto[k - OW]) / 2, m = 1 / Math.hypot(dx, dy, 1);
  nx[k] = -dx * m; ny[k] = -dy * m; nz[k] = m; pend[k] = Math.hypot(dx, dy);
}
// ---------- 3 y 4 · luz y material, punto por punto ----------
const obj = $('obj'), oc = obj.getContext('2d'), img = oc.createImageData(OW, OH), D = img.data, som = $('som'), sc = som.getContext('2d');
let firma = '';
function pinta(o) {
  const f = [o.iso, o.K, o.luz, o.rx, o.ry, o.rr, o.mat, o.az, o.parte].map(v => (+v || 0).toFixed(3)).join();
  if (f === firma) return; firma = f;
  const el = .82, lx = Math.cos(o.az) * Math.cos(el), ly = Math.sin(o.az) * Math.cos(el), lz = Math.sin(el);
  const hm = 1 / Math.hypot(lx, ly, lz + 1), hx = lx * hm, hy = ly * hm, hz = (lz + 1) * hm, frente = o.mat * (OW + OH * .6 + 220) - 110;
  for (let j = 0, k = 0; j < OH; j++) for (let i = 0; i < OW; i++, k++) {
    const a = borde[k], q = k * 4;
    if (a <= 0) { D[q + 3] = 0; continue; }
    let R = 0, G = 0, B = 0, al = 0, la = 0;
    const der = o.parte ? cl((i - OW / 2) / 2 + .5) : 1;                     // portada: mitad plano, mitad terminado
    if (o.luz > 0) {
      const rv = o.rr > 1e4 ? 1 : cl((o.rr - Math.hypot(i - o.rx, j - o.ry)) / 50);
      if (rv > 0) {
        const luz = Math.max(0, nx[k] * lx + ny[k] * ly + nz[k] * lz);
        const cc = .26 + .86 * luz; R = 238 * cc; G = 235 * cc; B = 226 * cc;
        const m = cl((frente - (i + (OH - j) * .6)) / 90);
        if (m > 0) {
          const brillo = Math.pow(Math.max(0, nx[k] * hx + ny[k] * hy + nz[k] * hz), 60) * 150 + Math.pow(Math.max(0, nx[k] * hx + ny[k] * hy + nz[k] * hz), 7) * 46, t = letra[k], dd = .34 + .84 * luz;
          const cr = lerp(255, 255, t) * dd + brillo, cg = lerp(112, 246, t) * dd + brillo, cb = lerp(16, 236, t) * dd + brillo * .9;
          R = lerp(R, cr, m); G = lerp(G, cg, m); B = lerp(B, cb, m);
        }
        al = rv * o.luz * der;
      }
    }
    const iso = o.iso * (o.parte ? 1 - der : 1);
    if (iso > 0) {
      al = Math.max(al, .16 * iso * alto[k] / 53 * (1 - al));                // relieve tenue: más claro cuanto más alto
      if (al < .2) { R = G = B = 255; }
      if (pend[k] > .03) { const fl = alto[k] / PASO, kf = Math.round(fl); if (kf >= 1 && kf <= o.K + 1) la = cl(1.5 - Math.abs(fl - kf) * PASO / pend[k]) * iso * cl(o.K + 1 - kf); }
    }
    const A = 1 - (1 - al) * (1 - la);
    if (A <= 0) { D[q + 3] = 0; continue; }
    D[q] = (R * al * (1 - la) + 255 * la) / A; D[q + 1] = (G * al * (1 - la) + 255 * la) / A; D[q + 2] = (B * al * (1 - la) + 255 * la) / A; D[q + 3] = 255 * A * a;
  }
  oc.putImageData(img, 0, 0);
  // dos sombras: una corta y oscura donde toca, otra larga y suave
  sc.clearRect(0, 0, 1080, 1100);
  const sa = o.luz * (o.rr > 1e4 ? 1 : cl(o.rr / 500)) * (o.parte ? 0 : 1);
  if (sa > 0) for (const [blur, d, op] of [[36, 50 * (1 - .45 * o.hund), .5], [8, 10, .55]]) {
    sc.filter = `blur(${blur}px)`; sc.fillStyle = `rgba(3,44,28,${op * sa})`; sc.beginPath(); sc.roundRect(CX - KW / 2 - lx * d, CY - 350 - KH / 2 - ly * d, KW, KH, KR); sc.fill();
  }
  sc.filter = 'none';
}

// ---------- trazos del plano (SVG) ----------
const lin = $('lin'), NS = 'http://www.w3.org/2000/svg';
const s = (tag, at, padre = lin, txt) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; padre.appendChild(e); return e; };
const X0 = CX - KW / 2, X1 = CX + KW / 2, Y0 = CY - KH / 2, Y1 = CY + KH / 2;
const diag = s('g', { stroke: 'rgba(255,255,255,.2)', 'stroke-width': 2 }); s('line', { x1: -200, y1: 1700, x2: 1280, y2: 220 }, diag); s('line', { x1: -200, y1: 300, x2: 1280, y2: 1780 }, diag);
const contorno = s('rect', { x: X0, y: Y0, width: KW, height: KH, rx: KR, fill: 'none', stroke: '#fff', 'stroke-width': 5, pathLength: 1, 'stroke-dasharray': 1, 'stroke-linecap': 'round' });
const rotulo = s('text', { x: CX + 7, y: CY + 6, 'font-family': 'Mono', 'font-weight': 600, 'font-size': 96, 'letter-spacing': 14, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': 520 }, lin, 'CORTE');
const punta = s('circle', { r: 11, fill: AM });
const LARGO = contorno.getTotalLength();
// cotas
const cotas = s('g', { stroke: AM, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' });
const cota = (x1, y1, x2, y2, txt, tx, ty, giro) => {
  const g = s('g', {}, cotas), h = x1 === x2 ? 0 : 1, f = 16;
  const ln = s('line', { x1, y1, x2, y2, pathLength: 1, 'stroke-dasharray': 1 }, g);
  const fl = s('path', { d: h ? `M${x1 + f} ${y1 - 9}L${x1} ${y1}L${x1 + f} ${y1 + 9}M${x2 - f} ${y2 - 9}L${x2} ${y2}L${x2 - f} ${y2 + 9}` : `M${x1 - 9} ${y1 + f}L${x1} ${y1}L${x1 + 9} ${y1 + f}M${x2 - 9} ${y2 - f}L${x2} ${y2}L${x2 + 9} ${y2 - f}` }, g);
  const ex = s('path', { d: h ? `M${x1} ${y1 - 18}V${Y0 - 14}M${x2} ${y2 - 18}V${Y0 - 14}` : `M${x1 - 18} ${y1}H${X0 - 14}M${x2 - 18} ${y2}H${X0 - 14}`, 'stroke-width': 2, opacity: .8 }, g);
  const t = s('text', { x: tx, y: ty, 'font-family': 'Mono', 'font-weight': 600, 'font-size': 36, 'text-anchor': 'middle', fill: AM, stroke: 'none', transform: giro ? `rotate(-90 ${tx} ${ty})` : '' }, g, txt);
  return { ln, fl, ex, t };
};
const cA = cota(X0, Y0 - 62, X1, Y0 - 62, '620', CX, Y0 - 80), cB = cota(X0 - 62, Y0, X0 - 62, Y1, '460', X0 - 80, CY, 1);
const cR = s('g', {}, cotas); const rL = s('path', { d: `M${X1 - 27} ${Y0 + 27}L${X1 + 46} ${Y0 - 14}h56`, pathLength: 1, 'stroke-dasharray': 1 }, cR), rT = s('text', { x: X1 + 44, y: Y0 - 28, 'font-family': 'Mono', 'font-weight': 600, 'font-size': 36, fill: AM, stroke: 'none' }, cR, 'R92');
// corte A–A y perfil
const corte = s('g', { stroke: AM, 'stroke-width': 3, fill: 'none' });
const cLin = s('line', { x1: X0 - 44, y1: CY - 118, x2: X1 + 44, y2: CY - 118, 'stroke-dasharray': '22 12 4 12' }, corte);
s('text', { x: X0 - 62, y: CY - 106, 'font-family': 'Mono', 'font-weight': 600, 'font-size': 34, 'text-anchor': 'middle', fill: AM, stroke: 'none' }, corte, 'A'); s('text', { x: X1 + 62, y: CY - 106, 'font-family': 'Mono', 'font-weight': 600, 'font-size': 34, 'text-anchor': 'middle', fill: AM, stroke: 'none' }, corte, 'A');
const PB = 1262, PK = 1.75, fila = Math.round(OH / 2 - 118);
let dp = `M${X0 - 30} ${PB}`; for (let x = X0 - 30; x <= X1 + 30; x += 3) dp += `L${x} ${(PB - alto[fila * OW + Math.round(x - OX)] * PK).toFixed(1)}`;
const perfil = s('g', { fill: 'none' }); s('line', { x1: X0 - 60, y1: PB, x2: X1 + 60, y2: PB, stroke: 'rgba(255,255,255,.55)', 'stroke-width': 2 }, perfil);
const pCur = s('path', { d: dp, stroke: '#fff', 'stroke-width': 5, pathLength: 1, 'stroke-dasharray': 1, 'stroke-linejoin': 'round' }, perfil);
const pTxt = s('text', { x: X1 + 50, y: PB - 34, 'font-family': 'Mono', 'font-weight': 600, 'font-size': 32, fill: AM }, perfil, 'A–A');
// lámpara
const lamp = s('g', {}); const rayo = s('line', { stroke: AM, 'stroke-width': 3, 'stroke-dasharray': '4 14', 'stroke-linecap': 'round' }, lamp); const foco = s('g', {}, lamp);
for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; s('line', { x1: Math.cos(a) * 44, y1: Math.sin(a) * 44, x2: Math.cos(a) * 62, y2: Math.sin(a) * 62, stroke: AM, 'stroke-width': 6, 'stroke-linecap': 'round' }, foco); }
s('circle', { r: 32, fill: AM, stroke: '#fff', 'stroke-width': 5 }, foco);
const lTxt = s('text', { 'font-family': 'Mono', 'font-weight': 600, 'font-size': 34, fill: AM, 'text-anchor': 'middle' }, lamp, 'LUZ');

// ---------- textos ----------
const hud = $('hud');
const cab = (chip, tit, sub) => crea('div', 'opacity:0', hud, `<div class="cab">${chip ? `<div class="chip">${chip}</div>` : ''}<div class="${chip ? 'tit' : 'gan'}">${tit}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`);
const C = [cab('', 'Esto va a ser<br>un botón.'), cab('PASO 1 DE 4', 'FORMA', 'Primero, un contorno con medidas.'), cab('PASO 2 DE 4', 'ALTURA', 'Después, qué tan alto es cada punto.'), cab('PASO 3 DE 4', 'LUZ', 'Una lámpara calcula cada sombra.'), cab('PASO 4 DE 4', 'MATERIAL', 'Y al final, el color y el brillo.'), cab('', 'Así se hizo<br>toda la consola.', 'No se dibujó: la calculó el código.')];
const LIN = ['forma = redondo(x, y, 310, 230, 92)', 'alto = 40 * domo(forma) + letras', 'luz = nx * lx + ny * ly + nz * lz', 'color = naranja * luz + brillo'];
const cod = crea('div', '', hud); cod.id = 'cod';
const pasos = crea('div', '', hud, '<i><s></s></i><i><s></s></i><i><s></s></i><i><s></s></i>'); pasos.id = 'pasos'; const barras = [...pasos.querySelectorAll('s')];
const caj = crea('div', '', hud, `<div class="f1"><span>HOJA 06</span><span>HECHO CON CÓDIGO</span></div><div class="com">Comenta</div><div class="pal">PLANO</div><div class="env">y te envío el plano.</div>`); caj.id = 'caj';
const [cCom, cPal, cEnv] = ['.com', '.pal', '.env'].map(q => caj.querySelector(q));
const cam = $('cam'), mat = $('mat'), GA = $('A'), GB = $('B'), con = $('con'), halo = $('halo');
const op = (e, v) => { e.style.opacity = v.toFixed(3); e.style.visibility = v <= .001 ? 'hidden' : 'visible'; };
const trazo = (e, k) => e.setAttribute('stroke-dashoffset', (1 - cl(k)).toFixed(4));
const INI = [T.g, T.p1, T.p2, T.p3, T.p4, T.fin + .45], FIN = [T.p1, T.p2, T.p3, T.p4, T.fin - .1, T.dur + 1];

function cuadro(t) {
  if (PORTADA) return portada();
  // cabeceras
  C.forEach((e, i) => { const a = mov(t, INI[i], INI[i] + .32), b = u(FIN[i] - .16, FIN[i], t); op(e, i === 0 ? 1 - b : a * (1 - b)); e.style.transform = `translate(${((1 - a) * 70 - b * 50).toFixed(1)}px,0)`; });
  // línea de código y barras de avance
  const p = t < T.p2 ? 0 : t < T.p3 ? 1 : t < T.p4 ? 2 : 3, ti = INI[p + 1];
  op(cod, u(T.p1 + .1, T.p1 + .4, t) * (1 - u(T.fin - .25, T.fin - .05, t))); op(pasos, u(T.p1 + .1, T.p1 + .4, t) * (1 - u(T.fin - .25, T.fin - .05, t)));
  const txt = escribe(LIN[p], u(ti + .3, ti + 1.25, t)); cod.innerHTML = `<b>› </b>${txt}${txt.length < LIN[p].length && t > ti + .2 ? '<b>▌</b>' : ''}`;
  barras.forEach((b, i) => { b.style.width = (100 * u(INI[i + 1], FIN[i + 1], t)).toFixed(1) + '%'; });
  // paso 1: contorno, cotas y rótulo
  const kc = mov(t, .08, 1.05, E.io), pt = contorno.getPointAtLength(kc * LARGO);
  trazo(contorno, kc); punta.setAttribute('cx', pt.x); punta.setAttribute('cy', pt.y); punta.setAttribute('opacity', kc > 0 && kc < 1 ? 1 : 0);
  const fuera = 1 - u(T.p3 + .5, T.p3 + 1.3, t), tenue = lerp(1, .5, u(T.p2, T.p2 + .4, t)) * fuera;
  contorno.setAttribute('opacity', (lerp(1, .55, u(T.p2 + .2, T.p2 + 1, t)) * fuera).toFixed(3));
  [[cA, 1.85], [cB, 2.2]].forEach(([c, a]) => { trazo(c.ln, mov(t, a, a + .45)); c.fl.setAttribute('opacity', u(a + .35, a + .5, t)); c.ex.setAttribute('opacity', u(a - .1, a + .1, t) * .8); c.t.setAttribute('opacity', u(a + .3, a + .5, t)); });
  trazo(rL, mov(t, 2.6, 2.95)); rT.setAttribute('opacity', u(2.9, 3.05, t)); cotas.setAttribute('opacity', tenue.toFixed(3));
  rotulo.setAttribute('stroke-dashoffset', (520 * (1 - mov(t, 3.0, 4.1, E.io))).toFixed(1)); rotulo.setAttribute('opacity', (u(3.0, 3.05, t) * (1 - u(T.p2 + .3, T.p2 + 1.2, t))).toFixed(3));
  // paso 2: curvas de nivel, corte A–A y perfil
  const iso = u(T.p2 + .15, T.p2 + .4, t) * (1 - u(T.p3 + .5, T.p3 + 1.4, t)), K = lerp(0, 12, mov(t, T.p2 + .25, T.p2 + 1.9, E.io));
  const vc = u(T.p2 + 1.5, T.p2 + 1.75, t) * (1 - u(T.p3 + .3, T.p3 + .8, t)); corte.setAttribute('opacity', vc.toFixed(3)); perfil.setAttribute('opacity', vc.toFixed(3));
  trazo(pCur, mov(t, T.p2 + 1.8, T.p2 + 2.9, E.io)); pTxt.setAttribute('opacity', u(T.p2 + 2.8, T.p2 + 3, t));
  // paso 3: la lámpara entra, revela el volumen y viaja
  const viaje = mov(t, T.p3 + 1.5, T.p3 + 3.9, E.io), vuelta = mov(t, T.p4 + .1, T.p4 + 1.5, E.io);
  const az = (-142 + 104 * viaje - 76 * vuelta) * Math.PI / 180, lx = CX + Math.cos(az) * 452, ly = CY + Math.sin(az) * 300 + 44;
  const le = mov(t, T.p3 + .1, T.p3 + .55, E.back), ls = 1 - u(T.fin - .5, T.fin - .2, t);
  lamp.setAttribute('opacity', (u(T.p3 + .1, T.p3 + .25, t) * ls).toFixed(3)); foco.setAttribute('transform', `translate(${lx.toFixed(1)} ${ly.toFixed(1)}) scale(${(le * (1 + .1 * Math.sin(t * 7))).toFixed(3)}) rotate(${(t * 40).toFixed(1)})`);
  const dx = CX - lx, dy = CY - ly, dl = Math.hypot(dx, dy); rayo.setAttribute('x1', lx + dx / dl * 80); rayo.setAttribute('y1', ly + dy / dl * 80); rayo.setAttribute('x2', lx + dx / dl * (80 + (dl - 330) * mov(t, T.p3 + .4, T.p3 + .9))); rayo.setAttribute('y2', ly + dy / dl * (80 + (dl - 330) * mov(t, T.p3 + .4, T.p3 + .9)));
  rayo.setAttribute('stroke-dashoffset', (-t * 60).toFixed(1)); lTxt.setAttribute('x', lx); lTxt.setAttribute('y', ly - 82); lTxt.setAttribute('opacity', le);
  const luz = t >= T.p3 + .5 ? 1 : 0, rr = t > T.p3 + 1.5 ? 1e5 : 900 * mov(t, T.p3 + .5, T.p3 + 1.5, E.io);
  // paso 4: material y pulsación
  const mat4 = mov(t, T.p4 + .25, T.p4 + 1.35, E.io), hund = Math.min(mov(t, 14.25, 14.37, E.out2), 1 - mov(t, 14.5, 14.85, E.resorte));
  pinta({ iso, K, luz, rx: lx - OX, ry: ly - OY, rr, mat: mat4, az, hund });
  obj.style.transform = `translate(0,${(hund * 7).toFixed(2)}px) scale(${(1 - hund * .028).toFixed(4)})`;
  op(halo, u(14.3, 14.45, t) * (.75 + .25 * Math.sin((t - 14.3) * 5)));
  // cámara: se aleja del trazo, empuja en cada paso y hace un barrido hacia la consola
  let z = lerp(1.16, 1, mov(t, 0, 1.6, E.io)), cy = lerp(60, 0, mov(t, 0, 1.6, E.io));
  for (let i = 1; i < 5; i++) z += .05 * mov(t, INI[i], INI[i] + .45) * (1 - mov(t, FIN[i] - .3, FIN[i], E.io)) + .035 * u(INI[i], FIN[i], t) * (1 - mov(t, FIN[i] - .3, FIN[i], E.io));
  z += .06 * hund;
  const w = mov(t, T.fin, T.fin + .55, E.io3), sube = -2300 * w;
  cam.style.transform = `scale(${z.toFixed(4)}) rotate(${(-.7 + 1.4 * u(T.p1, T.fin, t)).toFixed(3)}deg) translate(0,${cy.toFixed(1)}px)`;
  mat.style.backgroundPosition = `0 ${sube.toFixed(1)}px`; GA.style.transform = `translate(0,${sube.toFixed(1)}px)`; GA.style.visibility = w >= 1 ? 'hidden' : 'visible';
  // la consola real y el cierre
  const ent = mov(t, T.fin + .2, T.fin + .95, E.back), c2 = mov(t, T.cta, T.cta + .6, E.io);
  GB.style.visibility = w <= 0 ? 'hidden' : 'visible'; GB.style.transform = `translate(0,${(2300 * (1 - w)).toFixed(1)}px)`;
  con.style.transform = `translate(0,${(330 - 398 * c2 + Math.sin(t * 1.6) * 6 * (1 - .6 * c2)).toFixed(1)}px) rotate(${(lerp(7, -2, ent) + Math.sin(t * 1.1) * .5).toFixed(2)}deg) scale(${(lerp(.86, .96, ent) * lerp(1, .5, c2)).toFixed(4)})`;
  C[5].style.transform += ` scale(${lerp(1, .82, c2).toFixed(3)})`; C[5].style.transformOrigin = '90px 266px';
  const sc2 = mov(t, T.cta + .05, T.cta + .65, E.out5); op(caj, u(T.cta, T.cta + .12, t)); caj.style.transform = `translate(0,${((1 - sc2) * 620).toFixed(1)}px)`;
  op(cCom, u(T.cta + .4, T.cta + .55, t)); cCom.style.transform = `translate(${((1 - mov(t, T.cta + .4, T.cta + .7)) * -40).toFixed(1)}px,0)`;
  const pp = mov(t, T.cta + .7, T.cta + 1.1, E.back), lat = 1 + .05 * Math.sin(Math.PI * u(19.0, 19.4, t)); op(cPal, u(T.cta + .7, T.cta + .8, t)); cPal.style.transform = `scale(${(lerp(.6, 1, pp) * lat).toFixed(4)}) rotate(${lerp(-5, 0, pp).toFixed(2)}deg)`;
  op(cEnv, u(T.cta + 1.15, T.cta + 1.35, t)); cEnv.style.transform = `translate(${((1 - mov(t, T.cta + 1.15, T.cta + 1.5)) * -40).toFixed(1)}px,0)`;
}

// Portada: el mismo botón, mitad plano y mitad terminado.
function portada() {
  [cod, pasos, caj, lamp, corte, perfil, punta, GB, cA.ex].forEach(e => { e.style.display = 'none'; }); C.forEach(e => op(e, 0));
  trazo(contorno, 1); contorno.setAttribute('opacity', .9); [cA, cB].forEach(c => { trazo(c.ln, 1); }); trazo(rL, 1); cA.ex.style.display = ''; cA.t.setAttribute('opacity', 0);
  rotulo.setAttribute('stroke-dashoffset', 0); rotulo.setAttribute('opacity', 0);
  pinta({ iso: 1, K: 12, luz: 1, rr: 1e5, mat: 1, az: -128 * Math.PI / 180, parte: 1, hund: 0 });
  s('line', { x1: CX, y1: Y0 - 150, x2: CX, y2: Y1 + 150, stroke: '#fff', 'stroke-width': 4, 'stroke-dasharray': '22 14' });
  cam.style.transform = 'translate(0,60px) scale(1.18)'; cam.style.transformOrigin = '50% 50%';
  crea('div', 'position:absolute;left:90px;top:262px;width:900px;font:600 100px/1.1 Mono;letter-spacing:-3px', hud, 'Así se hace<br>con <span style="background:#ffd84a;color:#0d5e40;padding:0 16px">código</span>');
  crea('div', 'position:absolute;left:90px;top:1400px;width:900px;font:700 54px/1.2 Inter', hud, 'Forma, altura, luz y material.<br><span style="color:#ffd84a">4 pasos, ni una foto.</span>');
}
registra(T.dur, cuadro);
})();
