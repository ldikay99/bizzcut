// Ayudas para imágenes fijas. Última línea de cada página: window.LISTO = Imagen.listo();
const Imagen = {
  // Ajusta la letra al hueco: data-ajustar="ancho" (llena el ancho, con tope --tope) o "caja" (cabe en ancho y alto).
  // data-a="0.94" = qué parte del lienzo llena cuando el titular es libre (k-gigante).
  ajustar(el) {
    const im = el.closest('.im'), cs = getComputedStyle(el), tope = parseFloat(cs.getPropertyValue('--tope')) || 900, vert = cs.writingMode.startsWith('vertical'), libre = cs.position === 'absolute', r = document.createRange();
    const caja = el.dataset.ajustar === 'caja', A = libre ? im.clientWidth * (parseFloat(el.dataset.a) || .94) : vert ? im.clientHeight - parseFloat(getComputedStyle(im).paddingTop) - parseFloat(getComputedStyle(im).paddingBottom) : el.parentElement === im ? el.clientWidth : el.parentElement.clientWidth, H = el.clientHeight;
    const cabe = t => { el.style.fontSize = t + 'px'; if (vert) return el.scrollHeight <= A + 1 && el.offsetHeight <= A + 1; r.selectNodeContents(el); const b = el.style.whiteSpace; let w = 0; if (caja) return el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= H + 1; el.style.whiteSpace = 'nowrap'; const x = [...r.getClientRects()]; w = x.length ? Math.max(...x.map(q => q.right)) - Math.min(...x.map(q => q.left)) : 0; el.style.whiteSpace = b; return w <= A + 1; };
    const antes = libre && el.style.transform; if (libre) el.style.transform = 'none';
    let a = 12, b = tope; for (let k = 0; k < 22; k++) { const m = (a + b) / 2; cabe(m) ? a = m : b = m; } el.style.fontSize = Math.floor(a * 2) / 2 + 'px'; if (libre) el.style.transform = antes || '';
  },
  azar(s) { return () => (s = (s * 16807) % 2147483647) / 2147483647; },
  // grano de papel o de película encima de todo
  grano(im, { fuerza = .1, modo = 'overlay', semilla = 7 } = {}) { const c = document.createElement('canvas'), W = c.width = im.clientWidth, H = c.height = im.clientHeight, g = c.getContext('2d'), d = g.createImageData(W, H), r = this.azar(semilla); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = (r() + r() + r()) * 85; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); c.style.cssText = `position:absolute;inset:0;pointer-events:none;z-index:50;opacity:${fuerza};mix-blend-mode:${modo}`; c.dataset.adorno = 1; im.appendChild(c); },
  async listo(extra) { await Promise.all([...document.fonts].map(f => f.load().catch(() => {}))); await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode().catch(() => {}))); document.querySelectorAll('[data-ajustar]').forEach(e => this.ajustar(e)); const im = document.querySelector('.im'); if (im && im.dataset.grano) this.grano(im, { fuerza: parseFloat(im.dataset.grano) }); if (extra) await extra(im); },
};
