// Estilo explicador-tarjetas: el motor de movimiento. Ficha: docs/estilos/explicador-tarjetas.md
// Necesita gsap.min.js y pieza.js (kit/estilos/comun/) cargados antes.
//
//   EX.montar()                 crea las capas fijas: subtítulo, cursor, onda del clic, mascota, recuadro de la persona y CTA
//   const ex = EX.crear(tl)     ayudantes atados a tu línea de tiempo (todos usan segundos absolutos):
//     ex.escenas({ s1: [0, 4.2], ... }, { lentas: ['s1'] })   muestra/oculta cada <section class="ex-escena" id="s1">;
//                                 al cortar, el lienzo da un punch-in (1,05 → 1) y deriva; las «lentas» solo se acercan despacio
//     ex.persona({ partida: [[a, b]], completa: [[a, b]] })    recuadro abajo que crece desde su esquina, o pantalla completa
//     ex.subtitulos([[t, 'texto'], ...], fin)                 una píldora por bloque de 1 a 4 palabras, con pop
//     ex.pop(sel, t)  ex.revela(sel, t, d)  ex.marca(sel, t)  ex.empuja(sale, entra, t)  ex.endereza(sel, t)
//     ex.cur(t, x, y, d)  ex.clic(t)  ex.fuera(t)  ex.teclea(sel, texto, a, b)  ex.interruptor(sel, t)
//     ex.masc(t, x, y, accesorios, cara, giro, cae)  ex.nomasc(t)   x, y = dónde pisa (centro de los pies)
//     ex.cta(t, 'PALABRA')        «Comenta» + la palabra
//     ex.cerrar(fin)              SIEMPRE al final: vida de la mascota (flota, se ladea, parpadea) y duración total
//   EX.ACC / EX.OJOS / EX.colores(...)   la mascota se puede recolorear y vestir con accesorios nuevos
window.EX = (() => {
  // ── mascota pixel: cuerpo 9×5,6 con brazos y 4 patas, volumen (luz arriba, sombra abajo) y contorno de sticker ──
  const P = { color: '#da7455', luz: '#e98b6c', sombra: '#c25e3f', tinta: '#231009', contorno: '#fffaf1' };
  const NEGRO = '#1d0e09', G = 'shape-rendering="geometricPrecision"', PATAS = [1.2, 3.2, 6.65, 8.65];
  const cuerpo = () => `<g fill="${P.color}"><rect x="1" y="0" width="9" height="5.6"/><rect x="-.2" y="2" width="1.3" height="1.9"/><rect x="9.9" y="2" width="1.3" height="1.9"/>`
    + PATAS.map(x => `<rect x="${x}" y="5.5" width="1.15" height="2.35"/>`).join('') + `</g>`
    + `<g fill="${P.luz}"><rect x="1" y="0" width="9" height=".32"/><rect x="-.2" y="2" width="1.3" height=".25"/><rect x="9.9" y="2" width="1.3" height=".25"/></g>`
    + `<g fill="${P.sombra}"><rect x="1" y="5.25" width="9" height=".35"/><rect x="-.2" y="3.65" width="1.3" height=".25"/><rect x="9.9" y="3.65" width="1.3" height=".25"/>`
    + PATAS.map(x => `<rect x="${x + .85}" y="5.6" width=".3" height="2.25"/>`).join('') + `</g>`;
  const OJOS = {
    normal: () => `<g fill="${P.tinta}"><rect x="2.45" y="1.45" width="1.1" height="1.1"/><rect x="7.45" y="1.45" width="1.1" height="1.1"/></g>`,
    cerrado: () => `<g fill="${P.tinta}"><rect x="2.3" y="1.95" width="1.4" height=".38"/><rect x="7.3" y="1.95" width="1.4" height=".38"/></g>`,
    feliz: () => `<g fill="none" stroke="${P.tinta}" stroke-width=".36" stroke-linecap="round" ${G}><path d="M2.3 2.5Q3 1.3 3.7 2.5M7.3 2.5Q8 1.3 8.7 2.5"/></g>`,
    esfuerzo: () => `<g fill="none" stroke="${P.tinta}" stroke-width=".42" ${G}><path d="M2.5 1.35 3.5 2 2.5 2.65M8.5 1.35 7.5 2 8.5 2.65"/></g>`,
    sorpresa: () => `<g fill="${P.tinta}"><rect x="2.35" y="1.25" width="1.3" height="1.5"/><rect x="7.35" y="1.25" width="1.3" height="1.5"/></g><rect x="4.9" y="3.4" width="1.2" height=".9" fill="${P.tinta}"/>`,
    duda: () => `<g fill="${P.tinta}"><rect x="2.45" y="1.6" width="1.1" height=".9"/><rect x="7.45" y="1.25" width="1.1" height="1.25"/><rect x="7.2" y=".55" width="1.6" height=".32"/></g>` };
  // accesorios: coordenadas del cuerpo (0–11 de ancho, 0–7,85 de alto). Contorno negro y colores planos, como stickers.
  const ACC = {
    resaltador: `<g transform="rotate(22 1 3.5) translate(1 3.5) scale(1.15) translate(-1 -3.5)" ${G}><rect x="-3.7" y="2.55" width="4.7" height="1.8" fill="#f6d93b" stroke="${NEGRO}" stroke-width=".38"/><rect x="-3.3" y="2.95" width="3.8" height=".42" fill="#fff08a"/><rect x="-4.85" y="2.7" width="1.15" height="1.5" fill="${NEGRO}"/><path d="M-4.85 2.98H-5.75V3.95H-4.85Z" fill="#f5c518"/></g>`,
    gafas: `<g fill="${NEGRO}"><rect x=".7" y="1" width="9.9" height=".55"/><rect x="1.35" y="1" width="3.4" height="1.75"/><rect x="1.75" y="2.7" width="2.7" height=".45"/><rect x="6.15" y="1" width="3.4" height="1.75"/><rect x="6.55" y="2.7" width="2.7" height=".45"/></g><g fill="#e4e9ee"><rect x="1.85" y="1.45" width=".8" height=".38"/><rect x="2.65" y="1.83" width=".4" height=".38"/><rect x="3.05" y="2.21" width=".4" height=".38"/><rect x="6.65" y="1.45" width=".8" height=".38"/><rect x="7.45" y="1.83" width=".4" height=".38"/><rect x="7.85" y="2.21" width=".4" height=".38"/></g>`,
    moneda: `<g transform="translate(.45 -.2)" ${G}><circle cx="-.12" cy=".14" r="1.62" fill="#c9891c"/><circle r="1.6" fill="#f7cd43" stroke="#dca12e" stroke-width=".2"/><circle r="1.15" fill="none" stroke="#fbe07c" stroke-width=".14"/><path d="M0-.95.2-.2.95 0 .2.2 0 .95-.2.2-.95 0-.2-.2Z" fill="#9c5c08"/></g>`,
    lentes: `<g ${G}><rect x="1.45" y=".8" width="2.95" height="2.65" fill="#e88d72" stroke="${NEGRO}" stroke-width=".4"/><rect x="6.6" y=".8" width="2.95" height="2.65" fill="#e88d72" stroke="${NEGRO}" stroke-width=".4"/><path d="M4.4 2.1H6.6" stroke="${NEGRO}" stroke-width=".32"/><rect x="2.3" y="1.85" width=".95" height=".95" fill="${NEGRO}"/><rect x="7.4" y="1.85" width=".95" height=".95" fill="${NEGRO}"/><rect x="3.45" y="1.25" width=".42" height=".3" fill="#fff"/><rect x="8.55" y="1.25" width=".42" height=".3" fill="#fff"/></g>`,
    libro: `<g transform="rotate(-7 -2.4 3.6)" ${G}><rect x="-4.5" y="2.2" width="3.9" height="2.75" fill="#fff" stroke="${NEGRO}" stroke-width=".36"/><path d="M-2.55 2.3V4.85" stroke="${NEGRO}" stroke-width=".3"/><path d="M-4.1 2.8H-2.9M-4.1 3.35H-2.9M-4.1 3.9H-2.9M-4.1 4.45H-2.9M-2.2 2.8H-1M-2.2 3.35H-1M-2.2 3.9H-1M-2.2 4.45H-1" stroke="#7b7b7b" stroke-width=".2"/></g>`,
    casco: `<g><rect x="1.3" y="-1.9" width="8.4" height="2.2" fill="#f6c823"/><rect x="1.3" y="-1.9" width="8.4" height=".35" fill="#ffe37a"/><rect x=".75" y="-.05" width="9.5" height=".55" fill="#e4a913"/><rect x="5" y="-2.75" width="1" height=".9" fill="#f6c823"/><rect x="5" y="-2.75" width="1" height=".3" fill="#ffe37a"/></g>`,
    martillo: `<g transform="rotate(22 11.1 4.3)" ${G}><rect x="11.1" y="4.0" width="3.4" height=".62" fill="#8a5c36" stroke="${NEGRO}" stroke-width=".22"/><rect x="14.35" y="3.05" width=".95" height="2.55" fill="#bcc3cc" stroke="${NEGRO}" stroke-width=".26"/><rect x="14.5" y="3.2" width=".3" height="2.25" fill="#e3e8ee"/></g>`,
    // más para adaptar el estilo a otros temas
    taza: `<g ${G}><rect x="10.9" y="2.6" width="2.4" height="2.5" fill="#fff" stroke="${NEGRO}" stroke-width=".32"/><path d="M13.3 3.2h.6a.7.7 0 0 1 0 1.4h-.6" fill="none" stroke="${NEGRO}" stroke-width=".3"/><path d="M11.6 2.2q.3-.6 0-1.1M12.5 2.2q.3-.6 0-1.1" fill="none" stroke="#b9b2a6" stroke-width=".22" stroke-linecap="round"/></g>`,
    gorro: `<g><rect x="1.6" y="-2.3" width="7.8" height="2.5" fill="${'#2f6fe6'}"/><rect x="1.6" y="-2.3" width="7.8" height=".35" fill="#6fa0f5"/><rect x="5.5" y="-.2" width="5.6" height=".6" fill="#1f56c4"/></g>`,
    corona: `<g ${G}><path d="M2 .2 2.4-2.4 4-1 5.5-3 7-1 8.6-2.4 9 .2Z" fill="#f7cd43" stroke="${NEGRO}" stroke-width=".3" stroke-linejoin="round"/><circle cx="5.5" cy="-.7" r=".42" fill="#e0533d"/></g>`,
    lupa: `<g ${G}><circle cx="-2" cy="2.2" r="1.5" fill="#d9f0ff" fill-opacity=".8" stroke="${NEGRO}" stroke-width=".38"/><path d="M-.9 3.3.4 4.6" stroke="${NEGRO}" stroke-width=".55" stroke-linecap="round"/></g>`,
    cohete: `<g transform="rotate(-35 -2.5 3)" ${G}><path d="M-2.5.4q1.2 1.3 1.2 3.4h-2.4q0-2.1 1.2-3.4Z" fill="#fff" stroke="${NEGRO}" stroke-width=".3"/><circle cx="-2.5" cy="2.2" r=".45" fill="#2f86f1"/><path d="M-3.7 3.8h2.4l-.4.8h-1.6Z" fill="#f4612c"/></g>` };
  const DEFS = () => `<defs><filter id="ex-pegat" x="-25%" y="-25%" width="150%" height="150%"><feMorphology in="SourceAlpha" operator="dilate" radius=".5" result="d"/><feFlood flood-color="${P.contorno}"/><feComposite in2="d" operator="in" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
  const TAPAN = ['gafas', 'lentes'];          // accesorios que tapan los ojos (no parpadea)
  const svg = (acc = [], cara = 'normal') => DEFS() + '<g filter="url(#ex-pegat)">' + cuerpo()
    + (acc.some(a => TAPAN.includes(a)) ? '' : (OJOS[cara] || OJOS.normal)()) + acc.map(a => ACC[a] || '').join('') + '</g>';
  const colores = c => Object.assign(P, c);

  // ── capas fijas ──
  function montar(raiz = document.querySelector('[data-composition-id]')) {
    raiz.insertAdjacentHTML('beforeend', `
      <svg width="0" height="0" style="position:absolute"><defs><filter id="ex-mb" x="-25%" y="-5%" width="150%" height="110%"><feGaussianBlur id="ex-mbg" stdDeviation="0 0"/></filter></defs></svg>
      <div class="ex-completa" id="ex-completa"><div class="ex-silueta" style="left:90px;top:300px;width:900px;height:1620px;visibility:inherit"><svg viewBox="0 0 300 540"><circle cx="150" cy="150" r="100" fill="#9aa3b0"/><path d="M-10 540c0-170 70-270 160-270s160 100 160 270z" fill="#9aa3b0"/></svg></div><div class="ex-rotulo" style="left:64px;top:100px;visibility:inherit">TU TOMA · pantalla completa</div></div>
      <div class="ex-camara" id="ex-camara"><div class="ex-guia-fondo"></div></div>
      <div class="ex-silueta" id="ex-silueta"><svg viewBox="0 0 300 414"><circle cx="150" cy="100" r="88" fill="#9aa3b0"/><path d="M-30 414c0-150 75-220 180-220s180 70 180 220z" fill="#9aa3b0"/></svg></div>
      <div class="ex-rotulo" id="ex-rotulo">TU TOMA · recortada · la cabeza sale del marco</div>
      <div class="ex-comenta" id="ex-comenta">Comenta</div><div class="ex-palabra" id="ex-palabra"></div>
      <div class="ex-pildora" id="ex-sub"></div>
      <svg class="ex-cursor" id="ex-cursor" viewBox="0 0 26 32"><path d="M2 2v24l6.5-6 4.4 9.5 4.4-2-4.3-9.3H22z" fill="#111" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>
      <div class="ex-flota" id="ex-flota"><svg class="ex-mascota" id="ex-mascota" viewBox="-6 -6 23 15" width="295" height="192" shape-rendering="crispEdges"></svg></div>
      <div class="ex-onda-clic" id="ex-rip"></div>`);
    // ondas de voz repetibles: <div class="ex-onda" data-n="30" data-color="#f4612c" data-sim="1">
    const az = Pieza.azar(7);
    raiz.querySelectorAll('.ex-onda').forEach(o => { const n = +o.dataset.n || 30, c = o.dataset.color || '#f4612c', sim = o.dataset.sim;
      o.innerHTML = Array.from({ length: n }, (_, i) => `<i style="height:${sim ? 12 + Math.sin(Math.PI * i / (n - 1)) * (30 + az() * 58) : 22 + az() * 78}%;background:${c}"></i>`).join(''); });
    gsap.set(['#ex-sub', '#ex-palabra'], { xPercent: -50 });
    gsap.set('#ex-flota', { transformOrigin: '50% 85%' });
  }

  function crear(tl) {
    const ex = {}, ESTADOS = [];
    let cx = 0, cy = 0, partida = [];

    ex.escenas = (ESC, { lentas = [] } = {}) => {
      for (const [k, [a, b]] of Object.entries(ESC)) {
        tl.set('#' + k, { visibility: 'visible' }, a); tl.set('#' + k, { visibility: 'hidden' }, b);
        const l = `#${k} .ex-lienzo`; if (!document.querySelector(l)) continue;
        if (lentas.includes(k)) tl.fromTo(l, { scale: 1 }, { scale: 1.035, duration: b - a, ease: 'none' }, a);
        else { tl.fromTo(l, { scale: 1.05 }, { scale: 1, duration: .32, ease: 'expo.out' }, a); tl.to(l, { scale: 1.03, duration: Math.max(.01, b - a - .32), ease: 'none' }, a + .32); } } };

    // la persona: el recuadro (y su silueta/rótulo guía) crece desde la esquina inferior izquierda en 0,42 s
    ex.persona = ({ partida: P2 = [], completa = [] } = {}) => { partida = P2;
      const VIS = ['#ex-camara', '#ex-silueta', '#ex-rotulo'], esq = [109, 2005];
      for (const [a, b] of P2) { tl.set(VIS, { visibility: 'visible' }, a);
        VIS.forEach(v => { const e = document.querySelector(v); tl.fromTo(v, { scale: .2, transformOrigin: `${esq[0] - e.offsetLeft}px ${esq[1] - e.offsetTop}px` }, { scale: 1, duration: .42, ease: 'power2.out' }, a); });
        tl.set(VIS, { visibility: 'hidden' }, b); }
      for (const [a, b] of completa) { tl.set('#ex-completa', { visibility: 'visible' }, a); tl.set('#ex-completa', { visibility: 'hidden' }, b); } };

    // subtítulos: con la persona en recuadro van encima de ella (965); a pantalla completa, a la altura del pecho (1286)
    ex.subtitulos = (SUBS, fin, { arriba = 965, abajo = 1286 } = {}) => {
      const alto = t => partida.some(([a, b]) => t >= a && t < b) ? arriba : abajo;
      SUBS.forEach(([t, txt]) => { tl.set('#ex-sub', { textContent: txt, top: alto(t), visibility: 'visible' }, t); tl.fromTo('#ex-sub', { scale: .84 }, { scale: 1, duration: .18, ease: 'back.out(2.6)' }, t); });
      partida.flat().forEach(t => tl.set('#ex-sub', { top: alto(t + .01) }, t));
      if (fin != null) tl.set('#ex-sub', { visibility: 'hidden' }, fin); };

    // nada entra con fundido: crece, se desliza, se revela o ya está al corte
    ex.pop = (el, t, d = .3, de = .5) => { gsap.set(el, { autoAlpha: 0 }); tl.set(el, { autoAlpha: 1 }, t); tl.fromTo(el, { scale: de }, { scale: 1, duration: d, ease: 'back.out(1.7)' }, t); };
    ex.revela = (el, t, d = .35) => { gsap.set(el, { autoAlpha: 0 }); tl.set(el, { autoAlpha: 1 }, t); tl.fromTo(el, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: d, ease: 'none' }, t); };
    ex.marca = (el, t, d = .3) => tl.fromTo(el, { scaleX: 0 }, { scaleX: 1, duration: d, ease: 'power2.out' }, t);   // el resaltado amarillo se pinta
    ex.endereza = (el, t, d = .3) => { gsap.set(el, { transformPerspective: 1600 }); tl.fromTo(el, { rotationY: -24, rotationX: 10, rotationZ: -2 }, { rotationY: 0, rotationX: 0, rotationZ: 0, duration: d, ease: 'power2.out' }, t); };
    ex.sube = (el, t, d = .4) => tl.fromTo(el, { y: 380, rotation: 3 }, { y: 0, rotation: 0, duration: d, ease: 'back.out(1.4)' }, t);
    ex.barrido = (els, t, d = .38, fuerza = 20) => { tl.set(els, { filter: 'url(#ex-mb)' }, t); tl.to('#ex-mbg', { attr: { stdDeviation: fuerza + ' 0' }, duration: d / 2, ease: 'power1.in' }, t); tl.to('#ex-mbg', { attr: { stdDeviation: '0 0' }, duration: d / 2, ease: 'power1.out' }, t + d / 2); tl.set(els, { filter: 'none' }, t + d); };
    ex.empuja = (sale, entra, t, d = .38) => { tl.to(sale, { x: -1150, duration: d, ease: 'power2.inOut' }, t); tl.fromTo(entra, { x: 1150 }, { x: 0, duration: d, ease: 'power2.inOut' }, t); ex.barrido([sale, entra], t, d); };
    ex.teclea = (sel, txt, a, b) => { for (let i = 0; i <= txt.length; i++) tl.set(sel, { textContent: txt.slice(0, i) }, a + (b - a) * i / txt.length); };
    ex.interruptor = (sel, t, color = '#1b8a4f') => { tl.to(`${sel} i`, { x: 82, duration: .32, ease: 'back.out(2)' }, t); tl.fromTo(`${sel} i`, { scaleX: 1 }, { scaleX: 1.25, duration: .12, yoyo: true, repeat: 1 }, t); tl.to(sel, { backgroundColor: color, duration: .2 }, t); };

    // cursor en arco y clic con onda
    ex.cur = (t, x, y, d = .5) => { cx = x; cy = y; tl.set('#ex-cursor', { visibility: 'visible' }, t); tl.to('#ex-cursor', { left: x, duration: d, ease: 'power3.inOut' }, t); tl.to('#ex-cursor', { top: y, duration: d, ease: 'power1.inOut' }, t); };
    ex.ponCursor = (t, x, y) => { cx = x; cy = y; tl.set('#ex-cursor', { left: x, top: y, visibility: 'visible' }, t); };
    ex.clic = t => { tl.to('#ex-cursor', { scale: .82, duration: .07, yoyo: true, repeat: 1, transformOrigin: '10% 10%' }, t); tl.set('#ex-rip', { left: cx - 39, top: cy - 39 }, t); tl.fromTo('#ex-rip', { scale: .25, opacity: .95 }, { scale: 1.35, opacity: 0, duration: .38, ease: 'power2.out', immediateRender: false }, t + .04); };
    ex.fuera = t => tl.set('#ex-cursor', { visibility: 'hidden' }, t);

    // mascota: x, y = el punto donde pisa (centro de los pies). Cae y se aplasta, o solo cambia con un saltito.
    ex.masc = (t, x, y, acc = [], cara = 'normal', giro = 0, cae = true) => { ESTADOS.push([t, acc, cara]);
      tl.set('#ex-flota', { left: x - 147, top: y - 178 }, t); tl.set('#ex-mascota', { rotation: giro, visibility: 'visible', innerHTML: svg(acc, cara) }, t);
      if (cae) { tl.fromTo('#ex-mascota', { y: -60 }, { y: 0, duration: .26, ease: 'power2.in' }, t); tl.fromTo('#ex-mascota', { scaleX: 1.18, scaleY: .78, transformOrigin: '50% 75%' }, { scaleX: 1, scaleY: 1, duration: .4, ease: 'elastic.out(1.1,.45)' }, t + .26); }
      else tl.fromTo('#ex-mascota', { scale: .86, transformOrigin: '50% 75%' }, { scale: 1, duration: .3, ease: 'back.out(3)' }, t); };
    ex.salta = (t, x, y, d = .3) => tl.to('#ex-flota', { left: x - 147, top: y - 178, duration: d, ease: 'power2.inOut' }, t);
    ex.nomasc = t => { ESTADOS.push([t, null]); tl.set('#ex-mascota', { visibility: 'hidden' }, t); };

    ex.cta = (t, palabra) => { tl.set('#ex-palabra', { textContent: `“${palabra}”` }, 0);
      tl.set('#ex-comenta', { visibility: 'visible' }, t); tl.fromTo('#ex-comenta', { y: 24, scale: .9 }, { y: 0, scale: 1, duration: .35, ease: 'back.out(2)' }, t);
      tl.set('#ex-palabra', { visibility: 'visible' }, t + .13); tl.fromTo('#ex-palabra', { scale: .4, rotation: -8 }, { scale: 1, rotation: 0, duration: .6, ease: 'elastic.out(1,.5)' }, t + .13); };

    // vida: flota, se ladea a saltitos (no se queda tiesa al lado de lo que se mueve) y parpadea si no tiene lentes
    ex.cerrar = fin => {
      tl.to('#ex-flota', { y: -8, duration: .34, ease: 'sine.inOut', yoyo: true, repeat: Math.max(1, Math.floor(fin / .34) - 1) }, 0);
      const az = Pieza.azar(31); let sg = 1;
      for (let t = .05; t < fin - .2; t += .2 + az() * .12) { sg = -sg; tl.to('#ex-flota', { rotation: sg * (2.5 + az() * 5), duration: .09, ease: 'power2.out' }, t); }
      ESTADOS.sort((a, b) => a[0] - b[0]);
      for (let tb = .9; tb < fin; tb += 1.55) { const i = ESTADOS.findLastIndex(e => e[0] <= tb); if (i < 0) continue; const [t0, acc, cara] = ESTADOS[i];
        if (!acc || acc.some(a => TAPAN.includes(a)) || cara !== 'normal' || tb - t0 < .45 || (ESTADOS[i + 1] && ESTADOS[i + 1][0] - tb < .25)) continue;
        tl.set('#ex-mascota', { innerHTML: svg(acc, 'cerrado') }, tb); tl.set('#ex-mascota', { innerHTML: svg(acc, cara) }, tb + .1); }
      tl.set({}, {}, fin); };
    return ex;
  }
  return { montar, crear, ACC, OJOS, colores, svg };
})();
