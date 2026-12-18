// Video de verdad dentro de una composición GSAP, cuadro a cuadro, a partir de las hojas de hoja_video.py.
//   HV.video(el, 'nombre', tl, { desde: 2.5, hasta: 6, inicio: 0, vel: 1, bucle: true })
//     el      contenedor (se le pone overflow hidden); su tamaño manda: debe tener la proporción del cuadro
//     desde/hasta   segundos de la composición en que se reproduce
//     inicio  segundo del clip que suena en «desde»;  vel  velocidad;  bucle  vuelve a empezar al terminar
// Cada hoja es una <img> que el motor decodifica al cargar; avanzar es solo mover la hoja: no hay saltos ni esperas.
window.HV = {
  montar(el, nombre) {
    if (el.__hv && el.__hv.nombre === nombre) return el.__hv;
    const m = (window.HOJAS || {})[nombre];
    if (!m) throw new Error('HV: falta la hoja ' + nombre + ' (¿cargaste ' + nombre + '.js?)');
    el.style.overflow = 'hidden';
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const imgs = m.hojas.map(src => {
      const i = document.createElement('img');
      i.src = m.base + src; i.alt = ''; i.draggable = false;
      Object.assign(i.style, { position: 'absolute', left: 0, top: 0, width: m.cols * 100 + '%', height: m.filas * 100 + '%',
        maxWidth: 'none', visibility: 'hidden', willChange: 'transform' });
      el.appendChild(i); return i;
    });
    return (el.__hv = { nombre, m, imgs });
  },
  video(el, nombre, tl, o = {}) {
    const { m, imgs } = HV.montar(el, nombre);
    const desde = o.desde || 0, hasta = o.hasta != null ? o.hasta : desde + m.n / m.fps, inicio = o.inicio || 0,
      vel = o.vel || 1, bucle = o.bucle !== false;
    let hojaAnt = -1;
    const k0 = Math.floor(inicio * m.fps), k1 = Math.ceil((inicio + (hasta - desde) * vel) * m.fps);
    for (let k = k0; k <= k1; k++) {
      const t = Math.max(desde, desde + (k / m.fps - inicio) / vel);
      if (t > hasta) break;
      let i = bucle ? ((k % m.n) + m.n) % m.n : Math.min(Math.max(k, 0), m.n - 1);
      const h = Math.floor(i / m.por), j = i % m.por;
      if (h !== hojaAnt) { tl.set(imgs, { visibility: 'hidden' }, t); tl.set(imgs[h], { visibility: 'inherit' }, t); hojaAnt = h; }
      tl.set(imgs[h], { xPercent: -(j % m.cols) * 100 / m.cols, yPercent: -Math.floor(j / m.cols) * 100 / m.filas }, t);
    }
  },
};
