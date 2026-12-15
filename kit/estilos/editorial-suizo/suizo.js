// Movimientos del estilo editorial suizo. Todo entra por máscara o por regla: nada rebota, nada se desvanece solo.
//   Suizo.titular(tl, el, t)   líneas que suben desde su máscara, una tras otra
//   Suizo.regla(tl, el, t)     la regla se dibuja de izquierda a derecha (o de arriba abajo si es .vertical)
//   Suizo.bloque(tl, el, t)    etiqueta o texto: sube 24 px con corte seco de opacidad
//   Suizo.tachar(tl, titular, t)  una barra de acento tacha CADA línea del titular por su centro (llámalo después de Suizo.titular)
window.Suizo = {
  E: 'expo.out',
  titular(tl, el, t, { cada = 0.09, dur = 0.7 } = {}) {
    const lineas = Pieza.partir(el);
    tl.fromTo(lineas, { yPercent: 150 }, { yPercent: 0, duration: dur, ease: this.E, stagger: cada }, t);
    return lineas;
  },
  regla(tl, el, t, dur = 0.6) {
    const v = el.classList.contains('vertical');
    tl.fromTo(el, v ? { scaleY: 0 } : { scaleX: 0 }, { scaleX: 1, scaleY: 1, duration: dur, ease: 'expo.inOut' }, t);
  },
  bloque(tl, els, t, cada = 0.06) {
    tl.fromTo(els, { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.45, ease: this.E, stagger: cada }, t);
  },
  tachar(tl, titular, t, { dur = 0.35, cada = 0.14, grosor = 0.11, sobra = 0.05 } = {}) {
    // Con la fuente ya cargada (document.fonts.ready). Mide cada línea ya partida y pone su barra en el centro de las mayúsculas. El padre del titular debe ser position: relative.
    const fs = parseFloat(getComputedStyle(titular).fontSize), barras = [];
    titular.querySelectorAll('.pz-linea').forEach(l => {
      const r = document.createRange(); r.selectNodeContents(l);
      const ancho = r.getBoundingClientRect().width, b = document.createElement('div');
      b.className = 'sz-tacha';
      b.style.cssText = `left:${l.offsetLeft - fs * sobra}px;width:${ancho + fs * sobra * 2}px;top:${l.offsetTop + l.offsetHeight / 2 - fs * grosor / 2 + fs * 0.035}px;height:${fs * grosor}px`;
      titular.parentNode.appendChild(b); barras.push(b);
    });
    tl.fromTo(barras, { scaleX: 0 }, { scaleX: 1, transformOrigin: '0 50%', duration: dur, ease: 'expo.inOut', stagger: cada }, t);
    return barras;
  },
};
