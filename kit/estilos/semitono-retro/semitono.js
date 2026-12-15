// Semitono retro.
//   Semitono.preparar(papel)                    motas y grano (una vez)
//   Semitono.trama(ancho, alto, { paso, angulo, tono })   imagen de puntos de semitono → url para background o <image>
//        tono: (u, v) => 0..1   tamaño del punto en cada lugar (u, v van de 0 a 1). Ej.: (u, v) => 1 - v  = degradado hacia abajo
//        Devuelve negro con alfa: úsala como máscara (mask-image) sobre un bloque de color de la tinta.
//   Semitono.estrella(cx, cy, r, puntas)        camino SVG de una estrella o de un sello dentado
//   Semitono.pasada(tl, capa, t)                la tinta entra como una pasada de rasqueta, de arriba abajo
//   Semitono.registrar(tl, capa, t)             la capa llega corrida y cae en su sitio (queda en la corrida del CSS)
//   Semitono.sello(tl, el, t)                   un sello que golpea el papel
//   Semitono.vibrar(tl, capa, desde, hasta)     la corrida cambia apenas cada 1/6 s, como hojas distintas del mismo tiraje
window.Semitono = (() => {
  function preparar(papel) {
    const m = document.createElement('div'); m.className = 'st-motas';
    m.style.backgroundImage = Pieza.grano(300, { semilla: 41, fuerza: 0.55, claro: 242, oscuro: 242 });
    const g = document.createElement('div'); g.className = 'st-grano';
    g.style.backgroundImage = Pieza.grano(256, { semilla: 12, fuerza: 0.12, fibras: 90 });
    papel.append(m, g);
  }
  function trama(ancho, alto, { paso = 16, angulo = 45, tono = () => 0.5, min = 0.04 } = {}) {
    const c = document.createElement('canvas'); c.width = ancho; c.height = alto;
    const x = c.getContext('2d'), a = angulo * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
    const R = Math.hypot(ancho, alto), n = Math.ceil(R / paso);
    x.fillStyle = '#000';
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const px = ancho / 2 + (i * co - j * si) * paso, py = alto / 2 + (i * si + j * co) * paso;
      if (px < -paso || py < -paso || px > ancho + paso || py > alto + paso) continue;
      const v = Math.max(0, Math.min(1, tono(px / ancho, py / alto)));
      if (v < min) continue;
      x.beginPath(); x.arc(px, py, paso * 0.72 * Math.sqrt(v), 0, 7); x.fill();   // área proporcional al tono
    }
    return `url(${c.toDataURL('image/png')})`;
  }
  function estrella(cx, cy, r, puntas = 4, dentro = 0.38) {
    let d = '';
    for (let i = 0; i < puntas * 2; i++) {
      const a = i * Math.PI / puntas - Math.PI / 2, rr = i % 2 ? r * dentro : r;
      d += (i ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(1) + ' ' + (cy + Math.sin(a) * rr).toFixed(1);
    }
    return d + 'Z';
  }
  function pasada(tl, capa, t, dur = 0.55) {
    tl.fromTo(capa, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: dur, ease: 'power2.inOut' }, t);
  }
  function registrar(tl, capa, t, { dx = 70, dy = -46, dur = 0.5 } = {}) {
    tl.fromTo(capa, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, t);
    const x0 = +gsap.getProperty(capa, 'x'), y0 = +gsap.getProperty(capa, 'y');   // la corrida del CSS se conserva
    tl.fromTo(capa, { x: x0 + dx, y: y0 + dy }, { x: x0, y: y0, duration: dur, ease: 'back.out(1.6)' }, t);
  }
  function sello(tl, el, t, giro = -12) {
    tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, t);
    tl.fromTo(el, { scale: 1.9, rotation: giro - 14 }, { scale: 1, rotation: giro, duration: 0.2, ease: 'power3.in' }, t);
    tl.to(el, { scale: 1.06, duration: 0.07, ease: 'power1.out' }, t + 0.2);
    tl.to(el, { scale: 1, duration: 0.14, ease: 'power1.inOut' }, t + 0.27);
  }
  function vibrar(tl, capa, desde, hasta, fuerza = 2.2) {
    const r = Pieza.azar(77);
    const x0 = +gsap.getProperty(capa, 'x'), y0 = +gsap.getProperty(capa, 'y');
    for (let t = desde; t < hasta; t += 1 / 6) tl.set(capa, { x: x0 + (r() - .5) * 2 * fuerza, y: y0 + (r() - .5) * 2 * fuerza }, t);
  }
  return { preparar, trama, estrella, pasada, registrar, sello, vibrar };
})();
