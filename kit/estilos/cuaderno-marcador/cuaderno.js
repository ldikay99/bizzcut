// Cuaderno y marcador. Los dibujos son listas de puntos que se unen con una curva suave y un pulso imperfecto.
//   const c = Cuaderno.abrir(hoja, semilla, lienzo)    crea las capas (resaltador, tinta, grano); lienzo opcional: Pieza.encajar(hoja, caja, { mezcla: 'multiply' })
//   c.trazo(puntos, o)          línea a mano por esos puntos        o = { color, grosor, cerrar, pulso, capa: 'fondo' }
//   c.circulo(cx, cy, rx, ry, o)   círculo a mano: no cierra justo, se pasa un poco
//   c.flecha(x1, y1, x2, y2, o)    flecha curva con su punta        o.curva = cuánto se arquea
//   c.subrayado(x, y, ancho, o)    raya ondulada      c.caja(x, y, w, h, o)   recuadro que no cierra perfecto
//   c.resaltar(x, y, ancho, alto, o)   pasada de resaltador (va debajo del texto)
//   c.rayos(cx, cy, r1, r2, n, o)      rayitas alrededor de un punto (sol, énfasis)
//   c.texto(html, x, y, clase, giro)   texto a mano
// Animación (todas devuelven el segundo en que terminan):
//   Cuaderno.dibujar(tl, trazos, t, { vel: 1500 })     se dibujan en orden, a px por segundo
//   Cuaderno.escribir(tl, textos, t, { vel: 900 })     el texto aparece de izquierda a derecha, como escrito
//   Cuaderno.encajar(tl, fin, segundos)                acelera o frena todo para que termine en el segundo que quieras
window.Cuaderno = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const suave = (p, cerrar) => {           // Catmull-Rom → Bézier
    const n = p.length, g = i => p[cerrar ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
    let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
    for (let i = 0; i < (cerrar ? n : n - 1); i++) {
      const a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2);
      d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
    }
    return d;
  };
  function abrir(raiz, semilla = 3, hoja = raiz) {       // hoja: dónde se cuelga lo escrito (la raíz, o un lienzo de Pieza.encajar)
    const r = Pieza.azar(semilla);
    const W = +hoja.dataset.width, H = +hoja.dataset.height;
    const capa = cl => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', cl); s.setAttribute('viewBox', `0 0 ${W} ${H}`); hoja.appendChild(s); return s; };
    const fondo = capa('cd-fondo'), tinta = capa('cd-tinta');
    const g = document.createElement('div'); g.className = 'cd-grano';
    g.style.backgroundImage = Pieza.grano(256, { semilla: 9, fuerza: 0.09, fibras: 70 }); raiz.appendChild(g);

    function trazo(puntos, { color = 'var(--cd-negro)', grosor = 8, cerrar = false, pulso = 2.2, capa = 'tinta', opacidad = .93, recto = false } = {}) {
      const pts = puntos.map(([x, y]) => [x + (r() - .5) * 2 * pulso, y + (r() - .5) * 2 * pulso]);
      const el = document.createElementNS(NS, 'path');
      el.setAttribute('d', recto ? 'M' + pts.map(p => p.join(' ')).join('L') + (cerrar ? 'Z' : '') : suave(pts, cerrar));
      el.setAttribute('stroke', color); el.setAttribute('stroke-width', grosor); el.setAttribute('stroke-opacity', opacidad);
      (capa === 'fondo' ? fondo : tinta).appendChild(el);
      const L = el.getTotalLength(); el.dataset.largo = L;
      el.style.strokeDasharray = L + 2; el.style.strokeDashoffset = 0;
      return el;
    }
    function circulo(cx, cy, rx, ry = rx, o = {}) {
      const pts = [], a0 = -2.2 + r() * .5, k = 11;
      for (let i = 0; i <= k + 1; i++) { const a = a0 + i / k * Math.PI * 2, f = 1 + (i > k - 1 ? .06 * (i - k + 1) : 0); pts.push([cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f]); }
      return trazo(pts, { pulso: Math.max(1, rx * .03), ...o });
    }
    function flecha(x1, y1, x2, y2, { curva = 40, punta = 30, ...o } = {}) {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, L = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / L, ny = (x2 - x1) / L;
      const cuerpo = trazo([[x1, y1], [mx + nx * curva, my + ny * curva], [x2, y2]], o);
      const a = Math.atan2(y2 - (my + ny * curva), x2 - (mx + nx * curva));
      const cab = trazo([[x2 - Math.cos(a - .5) * punta, y2 - Math.sin(a - .5) * punta], [x2, y2], [x2 - Math.cos(a + .5) * punta, y2 - Math.sin(a + .5) * punta]], { ...o, recto: true, pulso: 1 });
      return [cuerpo, cab];
    }
    function subrayado(x, y, ancho, o = {}) {
      const k = Math.max(3, Math.round(ancho / 70)), pts = [];
      for (let i = 0; i <= k; i++) pts.push([x + ancho * i / k, y + (i % 2 ? -5 : 5)]);
      return trazo(pts, o);
    }
    const caja = (x, y, w, h, o = {}) => trazo([[x + 4, y], [x + w, y + 5], [x + w - 5, y + h], [x, y + h - 4], [x + 2, y - 14]], { recto: true, pulso: 3, ...o });
    function resaltar(x, y, ancho, alto = 54, { color = 'var(--cd-resalta)', ...o } = {}) {
      return [trazo([[x, y + alto * .3], [x + ancho * .5, y + alto * .22], [x + ancho, y + alto * .34]], { color, grosor: alto * .6, capa: 'fondo', opacidad: .85, pulso: 3, ...o }),
              trazo([[x + ancho, y + alto * .68], [x + ancho * .5, y + alto * .74], [x + 6, y + alto * .66]], { color, grosor: alto * .6, capa: 'fondo', opacidad: .85, pulso: 3, ...o })];
    }
    function rayos(cx, cy, r1, r2, n = 8, o = {}) {
      return Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2 + .2; return trazo([[cx + Math.cos(a) * r1, cy + Math.sin(a) * r1], [cx + Math.cos(a) * r2, cy + Math.sin(a) * r2]], { recto: true, ...o }); });
    }
    function texto(html, x, y, clase = 'cd-nota', giro = -1.5) {
      const el = document.createElement('div'); el.className = 'cd-t ' + clase; el.innerHTML = html;
      el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.transform = `rotate(${giro}deg)`;
      hoja.appendChild(el); return el;
    }
    return { trazo, circulo, flecha, subrayado, caja, resaltar, rayos, texto, azar: r };
  }

  const lista = p => (Array.isArray(p) ? p.flat(3) : [p]);
  function dibujar(tl, trazos, t, { vel = 1500, pausa = 0.03, min = 0.08 } = {}) {
    for (const el of lista(trazos)) {
      const L = +el.dataset.largo, d = Math.max(min, L / vel);
      tl.set(el, { autoAlpha: 0 }, 0); tl.set(el, { autoAlpha: 1 }, t);
      tl.fromTo(el, { strokeDashoffset: L + 2 }, { strokeDashoffset: 0, duration: d, ease: 'power1.inOut' }, t);
      t += d + pausa;
    }
    return t;
  }
  function escribir(tl, textos, t, { vel = 900, pausa = 0.08 } = {}) {
    for (const el of lista(textos)) {
      const d = Math.max(0.15, el.offsetWidth / vel);
      tl.set(el, { autoAlpha: 0 }, 0); tl.set(el, { autoAlpha: 1 }, t);
      tl.fromTo(el, { clipPath: 'inset(-20% 100% -20% -2%)' }, { clipPath: 'inset(-20% -2% -20% -2%)', duration: d, ease: 'none' }, t);
      t += d + pausa;
    }
    return t;
  }
  // Encaja todo lo escrito en una duración exacta: construye en una línea normal y pásala por aquí.
  //   const tl = gsap.timeline(); ...dibujar/escribir...; const total = Cuaderno.encajar(tl, fin, 5.2)  → línea pausada para Pieza.registrar
  function encajar(tl, fin, segundos) {
    const total = gsap.timeline({ paused: true });
    tl.timeScale(fin / segundos); total.add(tl, 0);
    return total;
  }
  return { abrir, dibujar, escribir, encajar };
})();
