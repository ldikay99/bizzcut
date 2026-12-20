// Pieza: lo mínimo que comparten los estilos de kit/estilos/ hechos con HTML.
// Una pieza es una página con una raíz
//   <div data-composition-id="x" data-width="1080" data-height="1920" data-duration="5">
// y una línea de tiempo GSAP pausada que se registra con Pieza.registrar(tl).
// render.js la recorre fotograma por fotograma con seek(t): nada de azar por fotograma ni de temporizadores.
//
//   Pieza.registrar(tl, { pasos: 12, cuadro: t => {...} })
//       pasos  → la animación avanza a saltos (12 = stop motion a 12 por segundo); 0 = fluida
//       cuadro → función que se llama en cada fotograma con el tiempo (para canvas dibujado a mano)
//   Pieza.azar(semilla)       → generador de números repetible (nunca Math.random)
//   Pieza.grano(lado, opciones) → textura de papel como url(data:...), fabricada UNA vez al cargar
//   Pieza.partir(el)          → envuelve cada línea (<br>) de un texto en una máscara para revelarla
//   Pieza.encajar(raiz, caja, { mezcla }) → crea un lienzo dentro de la raíz, escalado y movido para que la caja
//       { x0, y0, x1, y1 } del diseño quepa centrada en la zona segura 9:16 (Pieza.ZONA). El fondo se queda en la raíz;
//       el contenido se cuelga del lienzo con sus coordenadas de siempre. mezcla: 'multiply' si las capas se multiplican con el papel.
//
// Al abrir la página en un navegador normal se reproduce en bucle y se ajusta a la ventana.
// Con #t=2.5 en la dirección queda quieta en ese segundo.
window.Pieza = (() => {
  const raiz = () => document.querySelector('[data-composition-id]');

  function azar(semilla) {
    let s = (semilla >>> 0) || 1;
    return () => {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Ruido fino en un mosaico pequeño que se repite. fuerza: 0 a 1. fibras: rayitas de papel.
  function grano(lado = 256, { semilla = 7, fuerza = 0.5, fibras = 0, claro = 255, oscuro = 0 } = {}) {
    const c = document.createElement('canvas'); c.width = c.height = lado;
    const x = c.getContext('2d'), img = x.createImageData(lado, lado), r = azar(semilla);
    for (let i = 0; i < lado * lado; i++) {
      const v = r() < 0.5 ? oscuro : claro, a = Math.pow(r(), 2.2) * 255 * fuerza;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = a;
    }
    x.putImageData(img, 0, 0);
    x.lineCap = 'round';
    for (let i = 0; i < fibras; i++) {
      const px = r() * lado, py = r() * lado, an = r() * Math.PI, l = 4 + r() * 14;
      x.strokeStyle = `rgba(${r() < 0.5 ? '90,70,50' : '255,255,255'},${0.05 + r() * 0.12})`; x.lineWidth = 0.6 + r();
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(an) * l, py + Math.sin(an) * l); x.stroke();
    }
    return `url(${c.toDataURL('image/png')})`;
  }

  function partir(el) {
    const lineas = el.innerHTML.split(/<br\s*\/?>/i);
    el.innerHTML = lineas.map(l => `<span class="pz-mascara"><span class="pz-linea">${l}</span></span>`).join('');
    return [...el.querySelectorAll('.pz-linea')];
  }

  const ZONA = { x0: 64, y0: 270, x1: 940, y1: 1440 };     // zona segura 9:16, la misma tabla de docs/06-piezas-html.md
  function encajar(r, caja, { zona = ZONA, mezcla = '' } = {}) {
    const k = Math.min(1, (zona.x1 - zona.x0) / (caja.x1 - caja.x0), (zona.y1 - zona.y0) / (caja.y1 - caja.y0));
    const dx = (zona.x0 + zona.x1) / 2 - k * (caja.x0 + caja.x1) / 2, dy = (zona.y0 + zona.y1) / 2 - k * (caja.y0 + caja.y1) / 2;
    const l = document.createElement('div'); l.className = 'pz-lienzo';
    l.style.cssText = `position:absolute;left:0;top:0;width:${r.dataset.width}px;height:${r.dataset.height}px;transform-origin:0 0;transform:translate(${dx}px,${dy}px) scale(${k})` + (mezcla ? `;mix-blend-mode:${mezcla}` : '');
    l.dataset.width = r.dataset.width; l.dataset.height = r.dataset.height;
    r.appendChild(l); return l;
  }

  function registrar(tl, { pasos = 0, cuadro = null } = {}) {
    const r = raiz(), dur = +r.dataset.duration || tl.duration();
    const ir = t => {
      const u = Math.min(dur, pasos ? Math.floor(t * pasos + 1e-6) / pasos : t);
      tl.seek(u + 1e-4, true);
      if (cuadro) cuadro(u);
    };
    (window.__timelines = window.__timelines || {})[r.dataset.compositionId] = { seek: ir, duration: () => dur };
    ir(0);
    if (navigator.webdriver) return;                       // render.js manda
    const W = +r.dataset.width, H = +r.dataset.height;
    const ajustar = () => {
      const k = Math.min(innerWidth / W, innerHeight / H);
      r.style.transformOrigin = '0 0'; r.style.transform = `scale(${k})`;
      document.body.style.cssText += ';margin:0;overflow:hidden;background:#222';
    };
    ajustar(); addEventListener('resize', ajustar);
    const fijo = /[#&]t=([\d.]+)/.exec(location.hash);
    if (fijo) return ir(+fijo[1]);
    const t0 = performance.now();
    const paso = () => { ir(((performance.now() - t0) / 1000) % (dur + 0.6)); requestAnimationFrame(paso); };
    requestAnimationFrame(paso);
  }

  return { azar, grano, partir, encajar, registrar, ZONA };
})();
