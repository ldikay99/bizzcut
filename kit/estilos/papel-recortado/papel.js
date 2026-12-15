// Papel recortado. Cada pieza es un polígono con el borde irregular de la tijera, su grano y su sombra.
//   Papel.preparar(mesa, semilla)                 una vez: fabrica las texturas y el grano general
//   Papel.poligono(mesa, puntos, color, o)        pieza con la forma que quieras; puntos = [[x,y],...] en px
//   Papel.circulo(mesa, radio, color, o)          Papel.tira(mesa, ancho, alto, color, o)
//   Papel.hoja(mesa, largo, ancho, color, o)      hoja de planta con su nervio
//   Papel.letras(mesa, texto, o)                  una palabra: cada letra en su retazo
//   o = { x, y, giro, capa (z-index), sombra: 's0'|'s1'|'s2', texto, tam, tinta, lado: px entre cortes }
//   Papel.caer(tl, pieza, t, o)                   entrada: cae desde arriba con giro y se asienta
//   Papel.deslizar(tl, pieza, t, {dx, dy})        entra desde fuera
//   Papel.temblor(tl, piezas, desde, hasta)       el temblor leve del stop motion (úsalo con Pieza.registrar(tl,{pasos:12}))
window.Papel = (() => {
  let r = Pieza.azar(11), n = 0;
  const NS = 'http://www.w3.org/2000/svg';

  function preparar(mesa, semilla = 11) {
    r = Pieza.azar(semilla);
    const defs = document.createElementNS(NS, 'svg');
    defs.setAttribute('width', 0); defs.setAttribute('height', 0); defs.style.position = 'absolute';
    let h = '<defs>';
    for (let i = 0; i < 4; i++) {
      const url = Pieza.grano(220, { semilla: 30 + i * 7, fuerza: 0.16, fibras: 240 }).slice(4, -1);
      h += `<pattern id="pp-g${i}" width="220" height="220" patternUnits="userSpaceOnUse" patternTransform="rotate(${i * 37}) translate(${i * 53} ${i * 29})"><image href="${url}" width="220" height="220"/></pattern>`;
    }
    defs.innerHTML = h + '</defs>';
    mesa.appendChild(defs);
    const g = document.createElement('div'); g.className = 'pp-grano';
    g.style.backgroundImage = Pieza.grano(256, { semilla: 5, fuerza: 0.10, fibras: 120 });
    mesa.appendChild(g);
  }

  // Corta cada lado en tramos y mueve cada punto un poco: la tijera nunca hace una línea perfecta.
  function irregular(pts, lado = 30, desvio = 1.5) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      const L = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.round(L / lado));
      const nx = -(by - ay) / (L || 1), ny = (bx - ax) / (L || 1);
      out.push([ax + (r() - .5) * desvio, ay + (r() - .5) * desvio]);
      for (let j = 1; j < k; j++) {
        const f = (j + (r() - .5) * .5) / k, d = (r() - .5) * 2 * desvio;
        out.push([ax + (bx - ax) * f + nx * d, ay + (by - ay) * f + ny * d]);
      }
    }
    return out;
  }
  const camino = pts => 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';

  function pieza(mesa, w, h, interior, o = {}) {
    const el = document.createElement('div'); el.className = 'pp ' + (o.sombra || 's1');
    el.style.cssText = `width:${w}px;height:${h}px;z-index:${o.capa || 1}`;
    el.innerHTML = `<div class="pp-t"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${interior}</svg>` +
      (o.texto ? `<div class="pp-txt" style="font-size:${o.tam || 40}px;color:${o.tinta || 'var(--pp-tinta)'}">${o.texto}</div>` : '') + '</div>';
    gsap.set(el, { x: o.x || 0, y: o.y || 0, rotation: o.giro || 0 });
    (o.dentro || mesa).appendChild(el);
    el.dataset.n = ++n;
    return el;
  }
  // relleno + grano propio + filo claro arriba (el grosor del papel)
  const hoja2 = (d, color) => `<path d="${d}" fill="${color}"/><path d="${d}" fill="url(#pp-g${Math.floor(r() * 4)})"/>` +
    `<path d="${d}" fill="none" stroke="rgba(255,255,255,.32)" stroke-width="1.6" transform="translate(0 .8)"/>`;

  function poligono(mesa, puntos, color, o = {}) {
    const xs = puntos.map(p => p[0]), ys = puntos.map(p => p[1]);
    const w = Math.max(...xs), h = Math.max(...ys);
    return pieza(mesa, w, h, hoja2(camino(irregular(puntos, o.lado || 30, o.desvio || 1.5)), color) + (o.extra || ''), o);
  }
  function circulo(mesa, radio, color, o = {}) {
    const k = Math.max(14, Math.round(2 * Math.PI * radio / (o.lado || 26))), pts = [];
    for (let i = 0; i < k; i++) {
      const a = (i + (r() - .5) * .4) / k * Math.PI * 2, rr = radio * (1 + (r() - .5) * 0.022);
      pts.push([radio + Math.cos(a) * rr, radio + Math.sin(a) * rr]);
    }
    return pieza(mesa, radio * 2, radio * 2, hoja2(camino(pts), color) + (o.extra || ''), o);
  }
  const tira = (mesa, w, h, color, o = {}) => poligono(mesa, [[0, 0], [w, 0], [w, h], [0, h]], color, o);
  function hoja(mesa, largo, ancho, color, o = {}) {
    const pts = [], k = 9;
    for (let i = 0; i <= k; i++) { const f = i / k; pts.push([f * largo, ancho / 2 - Math.sin(f * Math.PI) ** 0.8 * ancho / 2]); }
    for (let i = k - 1; i > 0; i--) { const f = i / k; pts.push([f * largo, ancho / 2 + Math.sin(f * Math.PI) ** 0.8 * ancho / 2]); }
    const nervio = `<path d="M${largo * .06} ${ancho / 2} L${largo * .94} ${ancho / 2}" stroke="rgba(0,0,0,.16)" stroke-width="3" stroke-linecap="round"/>`;
    return poligono(mesa, pts, color, { lado: 60, desvio: 1, ...o, extra: nervio });
  }
  // Una palabra en retazos: cada letra con su papel, su tamaño y su giro. Devuelve las piezas.
  function letras(mesa, texto, { x = 0, y = 0, alto = 180, papeles = ['#fffaf0'], tinta, capa = 5, hueco = 10, giro = 5 } = {}) {
    const out = []; let cx = x;
    [...texto].forEach((ch, i) => {
      if (ch === ' ') { cx += alto * .32; return; }
      const estrecha = 'IÍ1.,!¡'.includes(ch), ancha = 'MWÑ'.includes(ch);
      const w = alto * (estrecha ? .5 : ancha ? .92 : .74) + (r() - .5) * 10, h = alto * (0.94 + r() * 0.12);
      const sesgo = (r() - .5) * 12;
      const p = poligono(mesa, [[sesgo > 0 ? sesgo : 0, 0], [w, r() * 6], [w - (sesgo < 0 ? -sesgo : 0), h], [r() * 6, h - r() * 5]], papeles[i % papeles.length],
        { x: cx, y: y + (r() - .5) * alto * .09, giro: (r() - .5) * 2 * giro, capa: capa + (i % 2), texto: `<span class="pp-letra">${ch}</span>`, tam: alto * .86, tinta, lado: 70 });
      out.push(p); cx += w + hueco;
    });
    return out;
  }

  const lista = p => (Array.isArray(p) ? p : [p]);
  function caer(tl, p, t, { desde = -260, giro = 14, cada = 0.085 } = {}) {
    lista(p).forEach((el, i) => {
      const g = +gsap.getProperty(el, 'rotation'), y = +gsap.getProperty(el, 'y'), s = (i % 2 ? -1 : 1);
      tl.set(el, { autoAlpha: 0 }, 0);
      tl.set(el, { autoAlpha: 1 }, t + i * cada);
      tl.fromTo(el, { y: y + desde, rotation: g + giro * s, scale: 1.16 }, { y, rotation: g, scale: 1, duration: 0.34, ease: 'power3.in' }, t + i * cada);
      tl.fromTo(el.firstChild, { scaleY: .93, scaleX: 1.05 }, { scaleY: 1, scaleX: 1, duration: 0.25, ease: 'back.out(3)', transformOrigin: '50% 100%' }, t + i * cada + 0.34);
    });
  }
  function deslizar(tl, p, t, { dx = 0, dy = 0, giro = 0, dur = 0.5, cada = 0.08 } = {}) {
    lista(p).forEach((el, i) => {
      const x = +gsap.getProperty(el, 'x'), y = +gsap.getProperty(el, 'y'), g = +gsap.getProperty(el, 'rotation');
      tl.set(el, { autoAlpha: 0 }, 0);
      tl.set(el, { autoAlpha: 1 }, t + i * cada);
      tl.fromTo(el, { x: x + dx, y: y + dy, rotation: g + giro }, { x, y, rotation: g, duration: dur, ease: 'back.out(1.25)' }, t + i * cada);
    });
  }
  // Cada 1/6 de segundo la pieza cambia apenas de giro y de lugar, como si la hubieran vuelto a poner para la foto.
  function temblor(tl, p, desde, hasta, fuerza = 1) {
    const az = Pieza.azar(91);
    lista(p).forEach(el => {
      for (let t = desde; t < hasta; t += 1 / 6)
        tl.set(el.firstChild, { rotation: (az() - .5) * 1.5 * fuerza, x: (az() - .5) * 2.4 * fuerza, y: (az() - .5) * 2.4 * fuerza }, t + az() * 0.05);
    });
  }
  return { preparar, poligono, circulo, tira, hoja, letras, caer, deslizar, temblor };
})();
