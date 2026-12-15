// Interfaz real ampliada.
//   Interfaz.encuadre(camara, ventana, { x, y, zoom, cx, cy })   → { x, y, scale } para que el punto (x, y) de la interfaz
//        quede en (cx, cy) de la ventana (por defecto, su centro). Úsalo con gsap.set o con Interfaz.camara.
//   Interfaz.camara(tl, camara, ventana, destino, t, dur)        la cámara viaja hasta ese encuadre
//   Interfaz.centro(el, camara)                                  centro de un elemento en coordenadas de la interfaz (sin zoom)
//   Interfaz.toque(tl, dedo, onda, { x, y }, t)                  el dedo llega, toca y suelta. Devuelve el instante del toque
//   Interfaz.cambio(tl, sale, entra, t)                          un estado de la interfaz reemplaza a otro (libre → reservado)
//   Interfaz.escribir(tl, el, t, cps)                            escribe letra por letra el texto que ya tiene el elemento
window.Interfaz = {
  encuadre(camara, ventana, { x, y, zoom = 1, cx = ventana.clientWidth / 2, cy = ventana.clientHeight / 2 }) {
    return { x: cx - x * zoom, y: cy - y * zoom, scale: zoom };
  },
  camara(tl, camara, ventana, destino, t, dur = 0.9) {
    tl.to(camara, { ...this.encuadre(camara, ventana, destino), duration: dur, ease: 'power3.inOut' }, t);
  },
  centro(el, camara) {          // offsetLeft/Top acumulados: no dependen del zoom actual
    let x = el.offsetWidth / 2, y = el.offsetHeight / 2;
    for (let e = el; e && e !== camara; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
    return { x, y };
  },
  toque(tl, dedo, onda, { x, y }, t, { desdeX = x + 260, desdeY = y + 420 } = {}) {
    const golpe = t + 0.5;
    tl.set([dedo, onda], { autoAlpha: 0 }, 0);
    tl.set(dedo, { autoAlpha: 1 }, t);
    tl.fromTo(dedo, { x: desdeX, y: desdeY, scale: 1.25 }, { x, y, scale: 1, duration: 0.5, ease: 'power3.out' }, t);
    tl.to(dedo, { scale: 0.78, duration: 0.09, ease: 'power2.in' }, golpe);
    tl.to(dedo, { scale: 1, duration: 0.2, ease: 'power2.out' }, golpe + 0.09);
    tl.set(onda, { autoAlpha: 1, x, y }, golpe + 0.05);
    tl.fromTo(onda, { scale: 0.6, opacity: 0.9 }, { scale: 2.6, opacity: 0, duration: 0.5, ease: 'power2.out' }, golpe + 0.05);
    tl.to(dedo, { autoAlpha: 0, y: y + 60, duration: 0.3, ease: 'power2.in' }, golpe + 0.45);
    return golpe + 0.09;
  },
  cambio(tl, sale, entra, t) {
    tl.set(entra, { autoAlpha: 0 }, 0);
    tl.to(sale, { autoAlpha: 0, scale: 0.96, duration: 0.16, ease: 'power2.in' }, t);
    tl.fromTo(entra, { autoAlpha: 0, scale: 1.06, y: -10 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.42, ease: 'back.out(2)' }, t + 0.14);
  },
  escribir(tl, el, t, cps = 22) {
    const letras = [...el.textContent];
    el.innerHTML = letras.map(l => `<span style="visibility:hidden">${l === ' ' ? '&nbsp;' : l}</span>`).join('');
    [...el.children].forEach((s, i) => tl.set(s, { visibility: 'visible' }, t + i / cps));
    return t + letras.length / cps;
  },
};
