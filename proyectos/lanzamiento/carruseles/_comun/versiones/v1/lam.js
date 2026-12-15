// Una lámina por #NN. <template id="pan"> = capa panorámica (x global a lo largo de todo el carrusel).
function h(tag, css, padre, html) { const e = document.createElement(tag); e.style.cssText = 'position:absolute;' + css; if (html != null) e.innerHTML = html; padre.appendChild(e); return e; }
addEventListener('DOMContentLoaded', () => {
  const n = parseInt(location.hash.slice(1)) || 1, S = [...document.querySelectorAll('section')];
  document.body.dataset.n = n; window.N = n; window.TOTAL = S.length;
  S.forEach((s, i) => {
    if (i + 1 !== n) return s.remove();
    s.style.display = 'block';
    document.querySelectorAll('template.pan').forEach(p => {
      const d = document.createElement('div'); d.className = 'pan'; d.style.left = -(i * 1080) + 'px'; d.style.zIndex = p.dataset.z || 0;
      d.appendChild(p.content.cloneNode(true));
      p.dataset.encima ? s.appendChild(d) : s.insertBefore(d, s.firstChild);
    });
    if (window.alCargar) window.alCargar(s, n);
  });
});
