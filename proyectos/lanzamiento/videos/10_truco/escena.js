// 10 · TRUCO: sala de museo con las cuatro estaciones reales del repo. Pregunta cuál se hizo solo con código, deja elegir,
// y la respuesta es «las cuatro». La prueba es el comienzo real de la función que hace la nieve (efectos.js).
(async () => {
await Promise.all(['400 60px Abril', '400 40px Maq'].map(f => document.fonts.load(f)));
const DUR = 22.2, REF = '../../../../kit/estilos/objeto-3d/estaciones/referencia/';
const OBRAS = [['A', 'Invierno', 'invierno'], ['B', 'Primavera', 'primavera'], ['C', 'Verano', 'verano'], ['D', 'Otoño', 'otono']];
const pared = $('pared'), hud = $('hud'), XI = i => 700 + (i % 2) * 960, YI = i => 560 + (i >> 1) * 760;   // colgadas en dos filas: así llenan la pantalla vertical
const Q = OBRAS.map(([l, n, f], i) => {
  const CYF = YI(i); const foco = crea('div', `left:${XI(i) - 560}px;top:${CYF - 520}px`, pared); foco.className = 'foco';
  const c = crea('div', `left:${XI(i) - 440}px;top:${CYF - 270}px`, pared, `<div class="paspartu"></div><img src="${REF}${f}.jpg">`); c.className = 'cuadro';
  const p = crea('div', `left:${XI(i) - 205}px;top:${CYF + 322}px`, pared, `<b>${l}</b>${n}<br><i>Técnica: <em>¿?</em></i>`); p.className = 'placa';
  const s = crea('div', `left:${XI(i) - 120}px;top:${CYF + 110}px`, pared, 'CÓDIGO'); s.className = 'sello';
  return { c, p, s, foco, em: p.querySelector('em') };
});
await Promise.all([...document.images].map(i => i.decode().catch(() => {})));

// cámara: [t, cx, cy, giro, z]
const OX = 1180, LEJOS = -1560, NX = 700, NY = 510, C1 = YI(0) - 60, C2 = YI(2) - 110;
const K = PORTADA ? [[0, OX, 740, 5, LEJOS + 40]] : [
  [0, OX, 900, 7, LEJOS + 240], [2.5, OX, 900, 3, LEJOS + 40],
  [3.2, XI(0), C1, 0, 100], [3.5, XI(0), C1, 0, 120], [4.2, NX - 20, NY, 0, 235], [5.4, NX + 20, NY, 0, 255],
  [6.0, XI(1), C1, 0, 100], [6.7, XI(1) + 20, C1, 0, 130], [7.2, XI(2), C2, 0, 100], [7.9, XI(2) + 20, C2, 0, 130], [8.4, XI(3), C2, 0, 100], [9.1, XI(3) + 20, C2, 0, 130],
  [9.95, OX, 900, -4, LEJOS], [12.0, OX, 900, -2, LEJOS + 50], [12.25, OX, 900, -2, LEJOS + 100], [14.5, OX, 900, 3, LEJOS + 140],
  [15.3, NX + 10, NY, 0, 235], [18.4, NX - 10, NY, 0, 255],
  [19.3, OX, 840, 4, LEJOS], [22.2, OX, 840, -2, LEJOS + 80]];
function camara(t) {
  let k = 0; while (k < K.length - 2 && t >= K[k + 1][0]) k++;
  const a = K[k], b = K[Math.min(K.length - 1, k + 1)], dt = b[0] - a[0], v = dt > 0 ? u(a[0], b[0], t) : 0, e = dt > 1.4 ? v : E.io3(v);   // tramos largos: deriva lenta; cortos: viaje
  return [1, 2, 3, 4].map(i => lerp(a[i], b[i], e));
}

// ---------- textos ----------
const h = (cls, css, html) => { const e = crea('div', css, hud, html); e.className = cls; return e; };
const H = {
  q: h('t1', '', '¿Cuál se hizo<br>solo con <em>código</em>?'), pista: h('t2', 'top:506px', 'Pista: mira bien la nieve.'),
  ya: h('t1', '', '¿Ya elegiste?'), n3: h('t1', 'top:392px;font-size:190px;color:#c8553d', '3'), n2: h('t1', 'top:392px;left:230px;font-size:190px;color:#c8553d', '2'), n1: h('t1', 'top:392px;left:380px;font-size:190px;color:#c8553d', '1'),
  las: h('t1', 'font-size:176px;top:262px', 'Las <em>cuatro</em>.'), ni: h('t2', 'top:468px;font-size:56px;line-height:1.2', 'Ni una foto.<br>Ni un programa de diseño.'),
  pr: h('t1', 'font-size:92px', 'La prueba:'), pr2: h('t2', 'top:388px', 'así empieza la nieve.'),
  co: h('t1', 'font-size:124px;top:258px', 'Comenta'), pal: h('', '', 'TRUCO'), en: h('t2', 'top:598px;font-size:52px', 'y te envío cómo se hace.'),
};
H.pal.id = 'pal';
const COD = ['<span class="c">// Masa con volumen (nieve):</span>', '<span class="c">// bolas fundidas en un mapa de alturas</span>', '<span class="c">// y luz calculada por píxel.</span>', '<span class="k">function</span> masa(cv, bolas, { funde = 5,', "  grano = 5, luz = '#ffffff',", "  sombra = '#8fb9e6', esc = .045, …"];
const carta = h('', '', ''); carta.id = 'carta';
const op = (e, v) => { e.style.opacity = cl(v).toFixed(3); e.style.visibility = v <= .001 ? 'hidden' : 'visible'; };
const entra = (e, t, a, b, dx = 50) => { const k = mov(t, a, a + .4), s = 1 - u(b - .18, b, t); op(e, u(a, a + .14, t) * s); e.style.transform = `translate(${((1 - k) * dx).toFixed(1)}px,0)`; };
const golpe = (e, t, a, b = 99) => { const k = mov(t, a, a + .3, E.back); op(e, u(a, a + .05, t) * (1 - u(b - .15, b, t))); e.style.transform = `scale(${lerp(1.7, 1, k).toFixed(4)})`; e.style.transformOrigin = '10% 60%'; };

function cuadro(t) {
  if (PORTADA) return portada();
  const [cx, cy, g, z] = camara(t);
  pared.style.transform = `translate3d(540px,960px,${z.toFixed(1)}px) rotateY(${g.toFixed(3)}deg) translate(${(-cx).toFixed(1)}px,${(-cy).toFixed(1)}px)`;
  entra(H.q, t, .15, 6.68); entra(H.pista, t, 3.6, 5.8, 30);
  entra(H.ya, t, 9.7, 12.0); golpe(H.n3, t, 10.15, 12.0); golpe(H.n2, t, 10.75, 12.0); golpe(H.n1, t, 11.35, 12.0);
  golpe(H.las, t, 12.0, 14.6); entra(H.ni, t, 13.35, 14.6, 30);
  entra(H.pr, t, 15.0, 19.0); entra(H.pr2, t, 15.35, 19.0, 30);
  Q.forEach((q, i) => { const a = .12 + i * .2; q.foco.style.opacity = (t < a ? .12 : t < a + .07 ? 1 : t < a + .13 ? .5 : 1); q.c.style.filter = t < a ? 'brightness(.62)' : 'none'; });   // las luces de la sala se encienden una por una
  // sellos y placas: caen uno por uno
  Q.forEach((q, i) => { const a = 12.0 + i * .34, k = mov(t, a, a + .26, E.back); op(q.s, u(a, a + .04, t)); q.s.style.transform = `translateZ(2px) rotate(${lerp(-30, -9, k).toFixed(2)}deg) scale(${lerp(4.2, 1.75, k).toFixed(4)})`; q.em.textContent = t >= a + .1 ? 'código' : '¿?'; });
  // la prueba: el código real, escrito línea a línea
  const kc = mov(t, 15.5, 16.0, E.out5), sc = 1 - mov(t, 18.75, 19.1, E.in2); op(carta, u(15.5, 15.6, t) * (sc > 0 ? 1 : 0)); carta.style.transform = `translate(0,${((1 - kc) * 700 + (1 - sc) * 900).toFixed(1)}px) rotate(${lerp(4, -1.2, kc).toFixed(2)}deg)`;
  const n = u(16.0, 17.9, t) * COD.length; carta.innerHTML = COD.map((l, i) => i < Math.floor(n) ? l : i === Math.floor(n) ? `<span style="opacity:${(n - i).toFixed(2)}">${l}</span>` : '').join('\n') + '<div class="ruta">kit/estilos/objeto-3d/estaciones/efectos.js</div>';
  // cierre
  entra(H.co, t, 19.5, 99, -50); const kp = mov(t, 19.95, 20.3, E.back), lat = 1 + .05 * Math.sin(Math.PI * u(21.4, 21.8, t)); op(H.pal, u(19.95, 20.02, t)); H.pal.style.transform = `scale(${(lerp(.5, 1, kp) * lat).toFixed(4)}) rotate(${lerp(-9, -2.5, kp).toFixed(2)}deg)`; entra(H.en, t, 20.5, 99, -40);
}
function portada() {
  const [cx, cy, g, z] = camara(0); pared.style.transform = `translate3d(540px,960px,${z}px) rotateY(${g}deg) translate(${-cx}px,${-cy}px)`;
  Object.values(H).forEach(e => op(e, 0)); op(carta, 0); Q.forEach(q => op(q.s, 0));
  h('t1', 'top:330px;font-size:112px', '¿Cuál se hizo<br>solo con <em>código</em>?'); h('t2', 'top:600px;font-size:46px', 'Elige una antes de ver la respuesta.');
}
registra(DUR, cuadro);
})();
