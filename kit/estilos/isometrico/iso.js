// Isométrico. El mundo se mide en casillas: x baja hacia la derecha, y baja hacia la izquierda, z sube.
//   const m = Iso.mundo(svg, { u: 52, ox: 540, oy: 120 })      u = px por casilla; (ox, oy) = dónde cae la casilla (0,0,0)
//   m.caja(x, y, z, ancho, fondo, alto, color, { sombra: true })   → grupo <g> (para animarlo)
//   m.tejado(x, y, z, ancho, fondo, alto, color)                    techo a dos aguas sobre esa planta
//   m.poli([[x,y,z],...], color, { sobre: grupo })                  cara suelta: puertas, ventanas, rayas (se pega al grupo)
//   m.grupo(...piezas)                                              une varias piezas en una que se mueve junta
//   m.ordenar()                    SIEMPRE al final: pinta de atrás hacia delante
//   m.px(x, y, z)                  → [px, py] dentro del svg: para poner marcadores y textos HTML encima
//   m.paso(dx, dy)                 → { x, y } en px de un desplazamiento en casillas (para animar un recorrido)
//   Iso.caer(tl, piezas, t)        las piezas caen una tras otra y se asientan
//   Iso.viajar(tl, m, pieza, { dx, dy }, t, dur)     recorre casillas en línea recta
// Regla de oro: todo comparte la misma proyección. Nada se gira ni se escala por su cuenta.
window.Iso = (() => {
  const NS = 'http://www.w3.org/2000/svg', C = Math.cos(Math.PI / 6), S = 0.5;
  const tono = (hex, f) => {            // f < 1 oscurece, f > 1 aclara
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(f <= 1 ? v * f : v + (255 - v) * (f - 1)));
    return `rgb(${c.join(',')})`;
  };
  function mundo(svg, { u = 52, ox = 540, oy = 100 } = {}) {
    const px = (x, y, z = 0) => [ox + (x - y) * C * u, oy + (x + y) * S * u - z * u];
    const d = pts => 'M' + pts.map(p => px(...p).map(v => v.toFixed(1)).join(' ')).join('L') + 'Z';
    const piezas = [];
    const nuevo = clave => { const g = document.createElementNS(NS, 'g'); g.dataset.clave = clave; svg.appendChild(g); piezas.push(g); return g; };
    const cara = (g, pts, color) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d(pts)); p.setAttribute('fill', color); g.appendChild(p); return p; };
    function caja(x, y, z, w, f, h, color, { sombra = false, clave } = {}) {
      const g = nuevo(clave ?? (x + w / 2 + y + f / 2) + z * 0.01);
      if (sombra) cara(g, [[x + .25, y + f, 0], [x + w + .45, y + f + .2, 0], [x + w + .45, y + .25, 0], [x + w, y + f, 0]], 'rgba(27,42,74,.13)');
      cara(g, [[x, y + f, z], [x + w, y + f, z], [x + w, y + f, z + h], [x, y + f, z + h]], tono(color, 0.86));          // cara izquierda (mira a +y)
      cara(g, [[x + w, y, z], [x + w, y + f, z], [x + w, y + f, z + h], [x + w, y, z + h]], tono(color, 0.70));          // cara derecha (mira a +x)
      cara(g, [[x, y, z + h], [x + w, y, z + h], [x + w, y + f, z + h], [x, y + f, z + h]], tono(color, 1.12));          // techo
      return g;
    }
    function tejado(x, y, z, w, f, h, color, { clave } = {}) {
      const g = nuevo(clave ?? (x + w / 2 + y + f / 2) + z * 0.01), my = y + f / 2;
      cara(g, [[x, y, z], [x + w, y, z], [x + w, my, z + h], [x, my, z + h]], tono(color, 1.1));                           // faldón de atrás
      cara(g, [[x, y + f, z], [x + w, y + f, z], [x + w, my, z + h], [x, my, z + h]], tono(color, 0.9));                   // faldón de delante
      cara(g, [[x + w, y, z], [x + w, y + f, z], [x + w, my, z + h]], tono(color, 0.68));                                  // hastial
      return g;
    }
    function poli(pts, color, { sobre, clave = 0 } = {}) {
      if (sobre) return cara(sobre, pts, color);
      const g = nuevo(clave); cara(g, pts, color); return g;
    }
    function grupo(...gs) {
      const g = nuevo(Math.max(...gs.map(e => +e.dataset.clave)));
      gs.sort((a, b) => a.dataset.clave - b.dataset.clave).forEach(e => { piezas.splice(piezas.indexOf(e), 1); g.appendChild(e); });
      return g;
    }
    const ordenar = () => piezas.sort((a, b) => a.dataset.clave - b.dataset.clave).forEach(g => svg.appendChild(g));
    const paso = (dx, dy) => ({ x: (dx - dy) * C * u, y: (dx + dy) * S * u });
    return { caja, tejado, poli, grupo, ordenar, px, paso, u };
  }
  const lista = p => (Array.isArray(p) ? p : [p]);
  function caer(tl, piezas, t, { cada = 0.09, desde = -260 } = {}) {
    lista(piezas).forEach((g, i) => {
      tl.set(g, { autoAlpha: 0 }, 0); tl.set(g, { autoAlpha: 1 }, t + i * cada);
      tl.fromTo(g, { y: desde }, { y: 0, duration: 0.42, ease: 'power3.in' }, t + i * cada);
      tl.to(g, { y: -14, duration: 0.1, ease: 'power2.out' }, t + i * cada + 0.42);
      tl.to(g, { y: 0, duration: 0.12, ease: 'power2.in' }, t + i * cada + 0.52);
    });
    return t + lista(piezas).length * cada + 0.64;
  }
  function viajar(tl, m, g, { dx = 0, dy = 0 }, t, dur = 1.2, ease = 'power2.inOut') {
    const p = m.paso(dx, dy);
    tl.to(g, { x: '+=' + p.x, y: '+=' + p.y, duration: dur, ease }, t);
  }
  return { mundo, caer, viajar, tono };
})();
