// 08 · CARA: la misma imagen de producto pasa de barata a cara con cuatro lecciones de docs/experiencia.md.
// La escena (lata, dos frutas, fondo) se calcula punto por punto: por eso se puede iluminar mal a propósito y arreglarla en vivo.
(async () => {
await Promise.all(['800 60px Tight', '500 40px Tight', '600 40px Tight'].map(f => document.fonts.load(f)));
const SW = 900, SH = 860, HOR = 560, ROJO = '#e10600', rad = g => g * Math.PI / 180, ELEV = rad(38), BUENA = -135;
const T = { p: [2.4, 6.0, 9.6, 13.2], comp: 16.5, cta: 19.2, dur: 21.8 };
const esc = $('esc'), c = esc.getContext('2d'), antes = $('antes'), sobre = $('sobre'), so = sobre.getContext('2d');
const lienzo = (w, h) => { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; };
const LATA = { x: 450, r: 118, top: 232, bot: 700, ry: 26, mala: 172 }, FA = { x: 196, y: 668, r: 90, mala: -38 }, FB = { x: 712, y: 706, r: 60, mala: 58 };
const luzDe = a => { const g = rad(a); return [Math.cos(g) * Math.cos(ELEV), Math.sin(g) * Math.cos(ELEV), Math.sin(ELEV)]; };

// etiqueta de la lata (se enrolla en el cilindro al pintar)
const TW = 740, TH = 468, tex = lienzo(TW, TH), tc = tex.getContext('2d', { willReadFrequently: true });
{ const g = tc.createLinearGradient(0, 0, 0, TH); g.addColorStop(0, '#ffc02a'); g.addColorStop(1, '#ffa60f'); tc.fillStyle = g; tc.fillRect(0, 0, TW, TH); tc.fillStyle = ROJO; tc.fillRect(0, 0, TW, 34); tc.fillRect(0, TH - 34, TW, 34);
  tc.fillStyle = '#fff6e2'; tc.beginPath(); tc.roundRect(TW / 2 - 168, 150, 336, 176, 20); tc.fill(); tc.fillStyle = ROJO; tc.textAlign = 'center'; tc.font = '800 104px Tight'; tc.letterSpacing = '-4px'; tc.fillText('mango', TW / 2 - 2, 262); tc.letterSpacing = '5px'; tc.font = '600 23px Tight'; tc.fillStyle = '#0c0c0c'; tc.fillText('SODA NATURAL', TW / 2 + 2, 304); }
const TX = tc.getImageData(0, 0, TW, TH).data;

function pintaLata(a) {
  const { r, top, bot, ry } = LATA, w = 2 * r + 4, h = bot - top + 2 * ry + 6, k = lienzo(w, h), x = k.getContext('2d'), im = x.createImageData(w, h), D = im.data, [lx, ly, lz] = luzDe(a), hm = 1 / Math.hypot(lx, ly, lz + 1), hx = lx * hm, hz = (lz + 1) * hm;
  const tapa = Math.max(0, -.92 * ly + .39 * lz);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const nx = (i - 2 - r + .5) / r, y = j - ry - 3 + .5, q = (j * w + i) * 4; if (Math.abs(nx) >= 1) continue;
    const nz = Math.sqrt(1 - nx * nx), yb = bot - top + ry * nz, yt = ry * nz, el = nx * nx + (y / ry) ** 2, lado = cl((1 - Math.abs(nx)) * r);
    if (el <= 1) { const m = 150 + 95 * tapa + 26 * Math.sin(nx * 5 + y * .2) - (el > .78 ? 46 : 0) + (el > .9 ? 70 : 0); D[q] = m; D[q + 1] = m; D[q + 2] = m * 1.02; D[q + 3] = 255 * cl((1 - el) * 9); if (y < 0) continue; if (el < .93) continue; }
    if (y < yt - 1 || y > yb) continue;
    const v = cl((y - yt) / (yb - yt)), uu = Math.asin(nx) / Math.PI + .5, p = (Math.min(TH - 1, v * TH | 0) * TW + Math.min(TW - 1, uu * TW | 0)) * 4;
    const dif = Math.max(0, nx * lx + nz * lz), s = (.3 + .86 * dif) * (y - yt < 6 || yb - y < 7 ? .72 : 1), br = Math.pow(Math.max(0, nx * hx + nz * hz), 26) * 120;
    const al = lado * cl(yb - y + .5); D[q] = TX[p] * s + br; D[q + 1] = TX[p + 1] * s + br; D[q + 2] = TX[p + 2] * s + br; D[q + 3] = Math.max(D[q + 3], 255 * al);
  }
  x.putImageData(im, 0, 0); return k;
}
function pintaFruta(o, a) {
  const r = o.r, w = 2 * r + 4, k = lienzo(w, w), x = k.getContext('2d'), im = x.createImageData(w, w), D = im.data, [lx, ly, lz] = luzDe(a), hm = 1 / Math.hypot(lx, ly, lz + 1), hx = lx * hm, hy = ly * hm, hz = (lz + 1) * hm;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const nx = (i - 2 - r + .5) / r, ny = (j - 2 - r + .5) / r, d = nx * nx + ny * ny; if (d >= 1) continue;
    const nz = Math.sqrt(1 - d), q = (j * w + i) * 4, dif = Math.max(0, nx * lx + ny * ly + nz * lz), s = .3 + .84 * dif, br = Math.pow(Math.max(0, nx * hx + ny * hy + nz * hz), 34) * 110, m = E.io(cl(ny * .7 + .52 + nx * .2)), reb = Math.max(0, ny) * 26;
    D[q] = lerp(255, 226, m) * s + br + reb; D[q + 1] = lerp(184, 58, m) * s + br + reb * .9; D[q + 2] = lerp(12, 34, m) * s + br + reb * .7; D[q + 3] = 255 * cl((1 - Math.sqrt(d)) * r);
  }
  x.putImageData(im, 0, 0); return k;
}
const memo = {}; const cache = (id, a, fn) => { const k = id + (Math.round(a * 2) / 2); return memo[k] || (memo[k] = fn(Math.round(a * 2) / 2)); };

// fondos: el plano (pared y piso con costura) y el iluminado (sinfín, con una sola luz)
const fPlano = lienzo(SW, SH), fLuz = lienzo(SW, SH);
{ const x = fPlano.getContext('2d'); x.fillStyle = '#e7dfd2'; x.fillRect(0, 0, SW, HOR); x.fillStyle = '#ddd4c5'; x.fillRect(0, HOR, SW, SH - HOR);
  const y = fLuz.getContext('2d'), g = y.createLinearGradient(0, 0, 0, SH); g.addColorStop(0, '#ebe3d6'); g.addColorStop(.6, '#e2d9ca'); g.addColorStop(.72, '#e6decf'); g.addColorStop(1, '#f1eadf'); y.fillStyle = g; y.fillRect(0, 0, SW, SH);
  const l = y.createRadialGradient(150, 120, 40, 150, 120, 900); l.addColorStop(0, 'rgba(255,252,244,.75)'); l.addColorStop(.5, 'rgba(255,252,244,.12)'); l.addColorStop(1, 'rgba(70,50,30,.2)'); y.fillStyle = l; y.fillRect(0, 0, SW, SH); }
const R = azar(8), GOTAS = Array.from({ length: 40 }, () => ({ u: .2 + R() * .6, v: .04 + R() * .9, s: 3.5 + R() * 6.5 })).filter(g => !(g.u > .29 && g.u < .71 && g.v > .3 && g.v < .72));
const BASES = [[FA.x, FA.y + FA.r - 8, FA.r, FA, [150, 60, 20]], [LATA.x, LATA.bot + 8, LATA.r, LATA, [150, 90, 10]], [FB.x, FB.y + FB.r - 6, FB.r, FB, [150, 60, 20]]];
const dirSombra = a => { const g = rad(a); return [-Math.cos(g), -Math.sin(g) * .42]; };

// p: { m1 una sola luz · m2 dos sombras · m3 texto en la escena · m4 detalle vivo · t }
function escena(x, p) {
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.drawImage(fPlano, 0, 0); if (p.m1 > 0) { x.globalAlpha = p.m1; x.drawImage(fLuz, 0, 0); x.globalAlpha = 1; }
  const ang = o => lerp(o.mala, BUENA, p.m1);
  // la palabra, en la pared, detrás del producto
  if (p.m3 > .3) { const k = E.out5(u(.3, 1, p.m3)); x.save(); x.beginPath(); x.rect(0, 0, SW, HOR + 6); x.clip(); x.font = '800 212px Tight'; x.letterSpacing = '-9px'; x.textAlign = 'center'; x.fillStyle = ROJO; x.fillText('MANGO', 446, 232 + (1 - k) * 420); x.restore(); x.letterSpacing = '0px'; }
  // sombras
  for (const [bx, by, w, o, tinte] of BASES) {
    const [ox, oy] = dirSombra(ang(o)), g = Math.atan2(oy, ox);
    if (p.m2 < 1) { x.filter = 'blur(5px)'; x.fillStyle = `rgba(0,0,0,${.4 * (1 - p.m2)})`; x.beginPath(); x.ellipse(bx + ox * w * .62, by + oy * w * .62, w * 1.02, w * .3, 0, 0, 7); x.fill(); }
    if (p.m2 > 0) { x.filter = 'blur(24px)'; x.fillStyle = `rgba(${tinte},${.36 * p.m2})`; x.beginPath(); x.ellipse(bx + ox * w * 1.25, by + oy * w * 1.25, w * 1.9, w * .4, g, 0, 7); x.fill();
      x.filter = 'blur(5px)'; x.fillStyle = `rgba(34,16,4,${.66 * p.m2})`; x.beginPath(); x.ellipse(bx + ox * 10, by + oy * 5, w * .93, w * .17, 0, 0, 7); x.fill(); }
    x.filter = 'none';
  }
  x.drawImage(cache('a', ang(FA), a => pintaFruta(FA, a)), FA.x - FA.r - 2, FA.y - FA.r - 2);
  x.drawImage(cache('l', ang(LATA), pintaLata), LATA.x - LATA.r - 2, LATA.top - LATA.ry - 3);
  x.drawImage(cache('b', ang(FB), a => pintaFruta(FB, a)), FB.x - FB.r - 2, FB.y - FB.r - 2);
  // un detalle vivo: gotas de frío, y una que resbala
  if (p.m4 > 0) {
    const { r, top, bot, ry } = LATA, gota = (uu, v, s, k) => { const nx = Math.sin((uu - .5) * Math.PI), nz = Math.sqrt(1 - nx * nx), gx = LATA.x + r * nx, gy = top + ry * nz + v * (bot - top); if (k <= 0) return;
      x.save(); x.translate(gx, gy); x.scale(k * (nz * .7 + .3), k); const g = x.createRadialGradient(-s * .25, -s * .3, s * .1, 0, 0, s * 1.15); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(.55, 'rgba(255,236,190,.28)'); g.addColorStop(1, 'rgba(110,50,0,.5)');
      x.fillStyle = 'rgba(70,30,0,.3)'; x.beginPath(); x.ellipse(s * .22, s * .34, s, s * 1.14, 0, 0, 7); x.fill(); x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, s, s * 1.16, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(-s * .34, -s * .42, s * .22, 0, 7); x.fill(); x.restore(); return [gx, gy]; };
    GOTAS.forEach((g, i) => gota(g.u, g.v, g.s, E.back(u(i * .016, i * .016 + .2, p.m4))));
    const res = E.in2(u(.45, 1, p.m4)), v0 = .1, v1 = v0 + .62 * res; if (p.m4 > .4) { const nx = Math.sin(.24 * Math.PI), gx = LATA.x + r * nx, y0 = top + ry * .7 + v0 * (bot - top), y1 = top + ry * .7 + v1 * (bot - top), g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,248,225,.5)'); x.strokeStyle = g; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(gx, y0); x.lineTo(gx, y1); x.stroke(); gota(.74, v1, 11, u(.4, .5, p.m4)); }
  }
  // el letrero pegado encima (lo barato)
  if (p.m3 < 1) { const k = E.in2(u(0, .45, p.m3)); x.save(); x.translate(450 + k * 60, 118 + k * 1000); x.rotate(rad(-7 + 50 * k)); x.font = '800 92px Tight'; x.textAlign = 'center'; x.lineJoin = 'round';
    x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineWidth = 18; x.strokeText('¡NUEVO SABOR!', 9, 11); x.strokeText('¡NUEVO SABOR!', 0, 0); const g = x.createLinearGradient(0, -70, 0, 10); g.addColorStop(0, '#fff200'); g.addColorStop(1, '#ff7a00'); x.fillStyle = g; x.fillText('¡NUEVO SABOR!', 0, 0); x.restore(); }
}

// ---------- página ----------
const cab = $('cab'), pie = $('pie');
const bloque = html => crea('div', 'position:absolute;inset:0', cab, html);
const G = bloque('<div class="gan">¿Por qué se ve<b>barata?</b></div>');
const TIT = [['Una sola<br>luz.', 'Todas las sombras, hacia el mismo lado.'], ['Dos sombras<br>por objeto.', 'Una corta y oscura. Otra larga y suave.'], ['El texto, dentro<br>de la escena.', 'Detrás del producto, no pegado encima.'], ['Un detalle<br>vivo.', 'Unas gotas. Algo pequeño que se mueva.']];
const F = TIT.map(([a, b], i) => bloque(`<div class="num">0${i + 1}</div><div class="tit">${a}</div><div class="sub">${b}</div>`));
const M = bloque('<div class="gan">Mismo producto.<b>4 cambios.</b></div>'), K = bloque('<div class="gan">Comenta<b style="font-size:176px">CARA</b></div>');
const cort = crea('div', '', cab); cort.id = 'cort';
const CAB = [G, ...F, M, K], CORTES = [0, ...T.p, T.comp, T.cta];
const ver = (e, v) => { e.style.visibility = v ? 'visible' : 'hidden'; };
const div = $('div'), ca = $('ca'), cd = $('cd');
const flecha = (x, bx, by, ox, oy, k, col) => { const n = Math.hypot(ox, oy), dx = ox / n, dy = oy / n, L = 150 * k, ex = bx + dx * L, ey = by + dy * L; if (k <= 0) return; x.strokeStyle = col; x.fillStyle = col; x.lineWidth = 10; x.lineCap = 'round'; x.beginPath(); x.moveTo(bx, by); x.lineTo(ex, ey); x.stroke(); x.beginPath(); x.moveTo(ex + dx * 26, ey + dy * 26); x.lineTo(ex - dy * 20, ey + dx * 20); x.lineTo(ex + dy * 20, ey - dx * 20); x.fill(); };

antes.getContext('2d').drawImage((() => { const k = lienzo(SW, SH); escena(k.getContext('2d'), { m1: 0, m2: 0, m3: 0, m4: 0 }); return k; })(), 0, 0);

function cuadro(t) {
  if (PORTADA) return portada();
  // cabecera con cortinilla
  let act = 0; CORTES.forEach((s, i) => { if (t >= s) act = i; });
  CAB.forEach((e, i) => ver(e, i === act));
  let cx = -900; CORTES.slice(1).forEach(s => { if (t > s - .22 && t < s + .26) cx = lerp(-900, 900, mov(t, s - .22, s + .26, E.io)); }); cort.style.transform = `translate(${cx.toFixed(1)}px,0)`;
  const s0 = CORTES[act], e = CAB[act], k = mov(t, s0 + .04, s0 + .4);
  [...e.querySelectorAll('.tit,.sub,.gan')].forEach((q, j) => { q.style.transform = `translate(${((1 - mov(t, s0 + .04 + j * .08, s0 + .45 + j * .08)) * 46).toFixed(1)}px,0)`; });
  const n = e.querySelector('.num'); if (n) { n.style.transform = `scale(${lerp(1.25, 1, k).toFixed(4)})`; n.style.transformOrigin = '0 60%'; }
  const sb = e.querySelector('.sub'); if (sb) sb.style.opacity = u(s0 + .55, s0 + .75, t).toFixed(3);
  if (act === 0) { const b = G.querySelector('b'); b.style.transform = `translate(${((1 - mov(t, .12, .42, E.out5)) * -60).toFixed(1)}px,0) scale(${(1 + .06 * Math.sin(Math.PI * u(1.3, 1.6, t))).toFixed(4)})`; b.style.transformOrigin = '0 50%'; b.style.opacity = u(.1, .2, t); }
  if (act === 6) { const b = K.querySelector('b'); b.style.transform = `scale(${(lerp(.7, 1, mov(t, T.cta + .25, T.cta + .6, E.back)) * (1 + .05 * Math.sin(Math.PI * u(20.7, 21.05, t)))).toFixed(4)})`; b.style.transformOrigin = '0 50%'; }
  // pie
  if (t < T.p[0]) { pie.innerHTML = 'Mismo producto. 4 cambios.'; pie.style.opacity = u(1.3, 1.5, t); pie.style.color = '#0c0c0c'; }
  else if (t < T.cta) { pie.style.opacity = 1; pie.innerHTML = [0, 1, 2, 3].map(i => `<span style="color:${t >= (T.p[i + 1] || T.comp) ? '#0c0c0c' : t >= T.p[i] ? ROJO : '#b9b6ae'}">0${i + 1}</span>`).join(''); }
  else { pie.innerHTML = 'y te envío la lista de revisión.'; pie.style.color = '#0c0c0c'; pie.style.fontSize = '50px'; pie.style.opacity = u(T.cta + .75, T.cta + .95, t); pie.style.transform = `translate(${((1 - mov(t, T.cta + .75, T.cta + 1.1)) * 40).toFixed(1)}px,0)`; }
  if (t < T.cta) { pie.style.transform = 'none'; pie.style.fontSize = t < T.p[0] ? '46px' : '36px'; }
  // la escena
  const [p1, p2, p3, p4] = T.p;
  const m1 = mov(t, p1 + .7, p1 + 1.7, E.io), m2 = mov(t, p2 + .8, p2 + 1.7, E.io), m3 = mov(t, p3 + .7, p3 + 2.0, E.lin), m4 = u(p4 + .7, p4 + 3.0, t);
  escena(c, { m1, m2, m3, m4 });
  // cámara dentro del marco
  const enf = (a, b, z, fx, fy) => { const k = Math.min(mov(t, a, a + .6, E.io), 1 - mov(t, b - .55, b, E.io)); return [k * (z - 1), fx, fy, k]; };
  let z = 1 + .1 * (1 - mov(t, 0, 1.3, E.io)) + .04 * u(p1, p2, t) * (1 - u(p2 - .3, p2, t)), fx = 450, fy = 560;
  for (const [dz, x, y, k] of [enf(p2 + .3, p3 - .1, 1.34, 450, 800), enf(p3 + .5, p4 - .1, 1.12, 450, 120), enf(p4 + .3, T.comp - .15, 1.75, 470, 440)]) if (k > 0) { z += dz; fx = x; fy = y; }
  z += .05 * u(T.cta, T.dur, t);
  const tr = `translate(${(fx * (1 - z)).toFixed(2)}px,${(fy * (1 - z)).toFixed(2)}px) scale(${z.toFixed(4)})`; esc.style.transform = tr; sobre.style.transform = tr; antes.style.transform = tr;
  // marcas rojas: hacia dónde cae cada sombra
  so.clearRect(0, 0, SW, SH);
  const fa = 1 - u(p1 + 2.5, p1 + 2.9, t), fl = Math.sin(Math.PI * u(p1 + 1.7, p1 + 2.1, t));
  if (fa > 0) BASES.forEach(([bx, by, w, o], i) => { const [ox, oy] = dirSombra(lerp(o.mala, BUENA, m1)), k = mov(t, .2 + i * .22, .46 + i * .22, E.back) * fa; so.globalAlpha = fa; flecha(so, bx + ox * w * .5, by + oy * w * .5, ox, oy, k * (1 + .18 * fl), ROJO);
    const kc = mov(t, .14 + i * .22, .4 + i * .22, E.back) * (1 - u(p1 + .3, p1 + .7, t)); if (kc > 0) { so.strokeStyle = ROJO; so.lineWidth = 8; so.beginPath(); so.ellipse(bx + ox * w * .62, by + oy * w * .62, (w * 1.25 + 26) * kc, (w * .42 + 22) * kc, 0, 0, 7); so.stroke(); } });
  so.globalAlpha = 1; ver(sobre, fa > 0);
  // comparación en pantalla partida
  const q = t - T.comp, sal = mov(t, T.cta - .1, T.cta + .4, E.io);
  const dx = q < 0 ? 0 : lerp(lerp(lerp(lerp(0, 450, mov(q, 0, .55, E.out5)), 770, mov(q, .95, 1.4, E.io)), 150, mov(q, 1.5, 2.05, E.io)), 450, mov(q, 2.15, 2.5, E.io)) * (1 - sal);
  ver(antes, dx > 0); ver(div, dx > 0); antes.style.clipPath = `inset(0 ${(SW - dx).toFixed(1)}px 0 0)`; div.style.left = (dx - 3).toFixed(1) + 'px';
  ver(ca, dx > 190); ver(cd, q > .3 && dx < 690 && sal < .5); ca.style.left = '24px'; cd.style.left = (SW - 24 - 196) + 'px';
}

function portada() {
  CAB.forEach(e => ver(e, false)); ver(cort, false); ver(sobre, false); bloque('<div class="gan">¿Se ve barata<b>o cara?</b></div>');
  pie.innerHTML = 'Mismo producto. <span style="color:#e10600;width:auto">4 cambios.</span>'; pie.style.color = '#0c0c0c'; pie.style.fontSize = '46px';
  escena(c, { m1: 1, m2: 1, m3: 1, m4: .99 }); antes.style.clipPath = `inset(0 450px 0 0)`; div.style.left = '447px'; ca.style.left = '24px'; cd.style.left = (SW - 24 - 196) + 'px';
}
registra(T.dur, cuadro);
})();
