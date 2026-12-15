// Datos que cuentan una historia.
//   const g = Datos.barras(contenedor, { datos: [{ e: '7:00', v: 8 }, { e: '10:00', v: 29, dato: true }, { e: '11:00', v: 0, vacio: 'sin pan' }], max: 32 })
//       → g.barras, g.valores, g.vacias, g.base, g.rejilla, g.x(i), g.y(v), g.svg     (dato: true = la única barra con color)
//   const l = Datos.linea(contenedor, { datos: [{ e, v }...], max, dato: índiceDelPuntoQueImporta })   → l.trazo, l.area, l.punto
//   Datos.nota(g, x, y, hastaX, hastaY, 'línea 1', 'línea 2')     anotación con su guía curva → [guía, textos]
//   Datos.crecer(tl, g, t)             las barras suben de izquierda a derecha; la del dato, al final y más despacio
//   Datos.trazar(tl, l, t, dur)        la línea se dibuja
//   Datos.contar(el, desde, hasta, t0, dur, formato)   número que corre. Necesita Pieza.registrar(tl, { cuadro: Datos.cuadro })
// OJO: dentro del SVG se animan ATRIBUTOS (attr: { y, height, r }), no transformaciones: scale sobre un <rect> lo saca de su sitio.
window.Datos = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const crea = (padre, tag, at = {}, txt) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; padre.appendChild(e); return e; };
  const contadores = [];

  function lienzo(cont, { izq = 0, der = 0, arriba = 60, abajo = 64 } = {}) {
    const W = cont.clientWidth, H = cont.clientHeight;
    const svg = crea(cont, 'svg', { viewBox: `0 0 ${W} ${H}` });
    return { svg, W, H, x0: izq, x1: W - der, y0: H - abajo, y1: arriba };
  }
  function barras(cont, { datos, max, hueco = 0.26, marcas = [], margen } = {}) {
    const L = lienzo(cont, margen), n = datos.length, paso = (L.x1 - L.x0) / n, ancho = paso * (1 - hueco);
    max = max || Math.max(...datos.map(d => d.v)) * 1.1;
    const x = i => L.x0 + paso * i + (paso - ancho) / 2, y = v => L.y0 - (L.y0 - L.y1) * v / max;
    const rejilla = marcas.map(m => [crea(L.svg, 'line', { x1: L.x0, x2: L.x1, y1: y(m), y2: y(m), stroke: 'var(--dt-linea)', 'stroke-width': 2 }),
      crea(L.svg, 'text', { x: L.x1, y: y(m) - 10, 'text-anchor': 'end', class: 'dt-eje' }, m)]).flat();
    const out = { ...L, x, y, ancho, barras: [], valores: [], vacias: [], etiquetas: [], rejilla };
    datos.forEach((d, i) => {
      out.etiquetas.push(crea(L.svg, 'text', { x: x(i) + ancho / 2, y: L.y0 + 44, 'text-anchor': 'middle', class: 'dt-eje' }, d.e));
      if (d.vacio != null) {
        const alto = (L.y0 - L.y1) * 0.2;
        const g = crea(L.svg, 'g');
        crea(g, 'rect', { x: x(i) + 2, y: L.y0 - alto, width: ancho - 4, height: alto, fill: 'none', stroke: 'var(--dt-apagado)', 'stroke-width': 3, 'stroke-dasharray': '10 9', rx: 4 });
        if (d.vacio) crea(g, 'text', { x: x(i) + ancho / 2, y: L.y0 - alto - 16, 'text-anchor': 'middle', class: 'dt-nota-2' }, d.vacio);
        out.vacias.push(g); return;
      }
      const b = crea(L.svg, 'rect', { x: x(i), y: y(d.v), width: ancho, height: L.y0 - y(d.v), fill: d.dato ? 'var(--dt-dato)' : 'var(--dt-apagado)', rx: 4 });
      b.dataset.dato = d.dato ? 1 : '';
      out.barras.push(b);
      out.valores.push(crea(L.svg, 'text', { x: x(i) + ancho / 2, y: y(d.v) - 16, 'text-anchor': 'middle', class: 'dt-valor' + (d.dato ? ' dato' : '') }, d.t || d.v));
    });
    out.base = crea(L.svg, 'line', { x1: L.x0, x2: L.x1, y1: L.y0, y2: L.y0, stroke: 'var(--dt-tinta)', 'stroke-width': 3 });
    return out;
  }
  function linea(cont, { datos, max, min = 0, dato = datos.length - 1, marcas = [], margen } = {}) {
    const L = lienzo(cont, margen), n = datos.length;
    max = max || Math.max(...datos.map(d => d.v)) * 1.1;
    const x = i => L.x0 + (L.x1 - L.x0) * i / (n - 1), y = v => L.y0 - (L.y0 - L.y1) * (v - min) / (max - min);
    const rejilla = marcas.map(m => [crea(L.svg, 'line', { x1: L.x0, x2: L.x1, y1: y(m), y2: y(m), stroke: 'var(--dt-linea)', 'stroke-width': 2 }),
      crea(L.svg, 'text', { x: L.x0, y: y(m) - 10, class: 'dt-eje' }, m)]).flat();
    const pts = datos.map((d, i) => `${x(i).toFixed(1)} ${y(d.v).toFixed(1)}`);
    const area = crea(L.svg, 'path', { d: `M${pts.join('L')}L${L.x1} ${L.y0}L${L.x0} ${L.y0}Z`, fill: 'var(--dt-dato)', opacity: .1 });
    const trazo = crea(L.svg, 'path', { d: 'M' + pts.join('L'), fill: 'none', stroke: 'var(--dt-dato)', 'stroke-width': 7, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
    const largo = trazo.getTotalLength(); trazo.dataset.largo = largo; trazo.style.strokeDasharray = largo + 2;
    const etiquetas = datos.map((d, i) => d.e ? crea(L.svg, 'text', { x: x(i), y: L.y0 + 44, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle', class: 'dt-eje' }, d.e) : null).filter(Boolean);
    const base = crea(L.svg, 'line', { x1: L.x0, x2: L.x1, y1: L.y0, y2: L.y0, stroke: 'var(--dt-tinta)', 'stroke-width': 3 });
    const punto = crea(L.svg, 'circle', { cx: x(dato), cy: y(datos[dato].v), r: 14, fill: 'var(--dt-dato)', stroke: 'var(--dt-fondo)', 'stroke-width': 6 });
    return { ...L, x, y, area, trazo, punto, etiquetas, rejilla, base };
  }
  // Anotación: texto en (x, y) y una guía curva hasta el punto que explica.
  function nota(g, x, y, hx, hy, l1, l2, ancla = 'start') {
    const guia = crea(g.svg, 'path', { d: `M${x + (ancla === 'end' ? 12 : -12)} ${y - 8} Q${(x + hx) / 2} ${y - 8} ${hx} ${hy}`, fill: 'none', stroke: 'var(--dt-tinta)', 'stroke-width': 2.5 });
    const L = guia.getTotalLength(); guia.dataset.largo = L; guia.style.strokeDasharray = L + 2;
    const t1 = crea(g.svg, 'text', { x, y, class: 'dt-nota', 'text-anchor': ancla }, l1);
    const t2 = l2 ? crea(g.svg, 'text', { x, y: y + 36, class: 'dt-nota-2', 'text-anchor': ancla }, l2) : null;
    return [guia, [t1, t2].filter(Boolean)];
  }
  function crecer(tl, g, t, { cada = 0.16, dur = 0.5 } = {}) {
    tl.fromTo(g.base, { attr: { x2: g.x0 } }, { attr: { x2: g.x1 }, duration: 0.5, ease: 'power3.inOut' }, t);
    tl.fromTo([...g.etiquetas, ...g.rejilla], { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, stagger: 0.04 }, t + 0.1);
    let u = t + 0.35;
    g.barras.forEach((b, i) => {
      const d = b.dataset.dato ? dur * 1.7 : dur;
      const y1 = +b.getAttribute('y'), h = +b.getAttribute('height');
      tl.fromTo(b, { attr: { y: y1 + h, height: 0 } }, { attr: { y: y1, height: h }, duration: d, ease: b.dataset.dato ? 'power4.out' : 'power3.out' }, u);
      tl.fromTo(g.valores[i], { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ease: 'power2.out' }, u + d * 0.55);
      u += cada;
    });
    return u + dur;
  }
  function trazar(tl, l, t, dur = 1.4) {
    const L = +l.trazo.dataset.largo;
    tl.fromTo(l.base, { attr: { x2: l.x0 } }, { attr: { x2: l.x1 }, duration: 0.5, ease: 'power3.inOut' }, t);
    tl.fromTo([...l.etiquetas, ...l.rejilla], { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, stagger: 0.04 }, t + 0.1);
    tl.fromTo(l.trazo, { strokeDashoffset: L + 2 }, { strokeDashoffset: 0, duration: dur, ease: 'power2.inOut' }, t + 0.3);
    tl.fromTo(l.area, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6 }, t + 0.3 + dur * 0.7);
    tl.fromTo(l.punto, { attr: { r: 0 } }, { attr: { r: 14 }, duration: 0.4, ease: 'back.out(2.5)' }, t + 0.3 + dur - 0.05);
    return t + 0.3 + dur;
  }
  function guiar(tl, n, t) {
    const L = +n[0].dataset.largo;
    tl.fromTo(n[0], { strokeDashoffset: L + 2 }, { strokeDashoffset: 0, duration: 0.45, ease: 'power2.inOut' }, t);
    tl.fromTo(n[1], { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.35, stagger: 0.08, ease: 'power2.out' }, t + 0.25);
  }
  // Los números que corren no pueden ir con onUpdate (render.js salta de fotograma en fotograma): se calculan del tiempo.
  function contar(el, desde, hasta, t0, dur, formato = v => Math.round(v).toLocaleString('es')) {
    contadores.push({ el, desde, hasta, t0, dur, formato });
  }
  function cuadro(t) {
    const vigente = new Map();          // por elemento: el último contador que ya empezó (o el primero, si ninguno)
    for (const c of contadores) if (!vigente.has(c.el) || t >= c.t0) vigente.set(c.el, c);
    for (const c of vigente.values()) {
      const k = Math.max(0, Math.min(1, (t - c.t0) / c.dur)), e = 1 - Math.pow(1 - k, 3);
      c.el.textContent = c.formato(c.desde + (c.hasta - c.desde) * e);
    }
  }
  return { barras, linea, nota, crecer, trazar, guiar, contar, cuadro };
})();
