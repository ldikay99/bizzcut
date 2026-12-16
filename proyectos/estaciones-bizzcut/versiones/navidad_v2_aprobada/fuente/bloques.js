// Bloques de mensaje para las piezas de BizzCut: piezas chicas de interfaz con datos adentro,
// para el espacio debajo del logo (en vez de subtítulo + píldoras). Sin personas.
// Todas: bloque_x(el, x, y, o) → devuelve el nodo. Necesita h() de disp.js y base.css (Jakarta, Inter, Mono).
// Colores comunes en o: {tinta, acento, fondo, claro}; además ancho, rot (grados) y escala.
function _bq(o, def) {
  return Object.assign({ tinta: '#15131A', acento: '#FF7A1A', fondo: '#FFFFFF', claro: '#F1EEE7', rot: 0, escala: 1 }, def, o || {});
}
function _caja(el, x, y, o, alto, extra) {
  return h('div', `left:${x}px;top:${y}px;width:${o.ancho}px;${alto ? 'height:' + alto + 'px;' : ''}border-radius:30px;background:${o.fondo};color:${o.tinta};box-shadow:0 24px 50px rgba(0,0,0,.22),0 2px 0 rgba(255,255,255,.6) inset;transform:rotate(${o.rot}deg) scale(${o.escala});transform-origin:0 0;${extra || ''}`, el);
}
function _etq(p, css, txt, color) { return h('div', `font:600 13px Mono;letter-spacing:.14em;color:${color};white-space:nowrap;${css}`, p, txt); }
const _OK = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const _CHISPA = '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z" fill="currentColor"/></svg>';

// 1) Pedido → resultado: la burbuja «Tú a Claude» con la orden y 3 resultados conectados.
// o: {orden, resultados:[[titulo, detalle],…], ancho}
function bloque_pedido(el, x, y, o) {
  o = _bq(o, { ancho: 560, orden: 'Quita los silencios y ponle subtítulos.', resultados: [['Silencios fuera', '3 cortes limpios'], ['Subtítulos puestos', 'palabra por palabra'], ['Reel exportado', '9:16 · reel_final.mp4']] });
  const n = o.resultados.length, altoB = o.orden.length * 12.5 > o.ancho - 52 ? 132 : 100, paso = 78, alto = altoB + 30 + n * paso + 6;
  const c = h('div', `left:${x}px;top:${y}px;width:${o.ancho}px;height:${alto}px;transform:rotate(${o.rot}deg) scale(${o.escala});transform-origin:0 0`, el);
  // burbuja
  const b = h('div', `left:0;top:0;width:${o.ancho}px;height:${altoB}px;border-radius:30px 30px 30px 8px;background:${o.tinta};color:${o.fondo};box-shadow:0 24px 50px rgba(0,0,0,.25)`, c);
  h('div', `left:26px;top:22px;display:flex;align-items:center;gap:8px;font:600 13px Mono;letter-spacing:.14em;color:${o.acento}`, b, `<span style="width:16px;height:16px;display:inline-block">${_CHISPA}</span>TÚ A CLAUDE`);
  h('div', `left:26px;top:50px;right:24px;font:800 27px/1.18 Jakarta;letter-spacing:-.6px`, b, `«${o.orden}»`);
  // tronco del conector
  const tx = 34;
  h('div', `left:${tx}px;top:${altoB}px;width:4px;height:${30 + (n - 1) * paso + 32}px;border-radius:2px;background:${o.tinta};opacity:.85`, c);
  o.resultados.forEach(([t, d], i) => {
    const yy = altoB + 30 + i * paso;
    h('div', `left:${tx}px;top:${yy + 30}px;width:40px;height:4px;border-radius:2px;background:${o.tinta};opacity:.85`, c);
    const r = h('div', `left:${tx + 40}px;top:${yy}px;width:${o.ancho - tx - 40}px;height:64px;border-radius:20px;background:${o.fondo};color:${o.tinta};box-shadow:0 12px 26px rgba(0,0,0,.16)`, c);
    h('div', `left:14px;top:14px;width:36px;height:36px;border-radius:50%;background:${o.acento};color:${o.fondo};padding:8px`, r, _OK);
    h('div', `left:64px;top:11px;font:800 21px Jakarta;letter-spacing:-.4px;white-space:nowrap`, r, t);
    h('div', `left:64px;top:39px;font:500 13px Mono;letter-spacing:.04em;opacity:.6;white-space:nowrap`, r, d);
    _etq(r, 'right:18px;top:25px;opacity:.35', '0' + (i + 1), o.tinta);
  });
  return c;
}

// 2) Antes / después de la línea de tiempo: arriba la toma con silencios rayados, abajo ya cerrada.
// o: {silencios:[[inicio, fin],…] en 0–100, etiquetas:[antes, despues], nota, ancho}
function bloque_antes_despues(el, x, y, o) {
  o = _bq(o, { ancho: 620, silencios: [[14, 24], [41, 49], [66, 80]], etiquetas: ['ANTES', 'DESPUÉS'], nota: 'Los silencios se cierran solos' });
  const c = _caja(el, x, y, o, 316), X0 = 28, W = o.ancho - 56, A = 62;
  const sil = o.silencios.slice().sort((a, b) => a[0] - b[0]);
  const habla = []; let p = 0;
  sil.forEach(([a, b]) => { if (a > p) habla.push([p, a]); p = b; });
  if (p < 100) habla.push([p, 100]);
  const fila = (yy, nombre, color) => {
    _etq(c, `left:${X0}px;top:${yy}px`, nombre, color);
    return h('div', `left:${X0}px;top:${yy + 24}px;width:${W}px;height:${A}px;border-radius:14px;background:${o.claro};overflow:hidden`, c);
  };
  const ondas = (clip, ancho, semilla) => {
    let s = semilla;
    for (let k = 6; k < ancho - 6; k += 7) {
      s = (s * 9301 + 49297) % 233280;
      const a = 8 + (A - 26) * (s / 233280) * (.35 + .65 * Math.abs(Math.sin(k / 19 + semilla)));
      h('div', `left:${k}px;top:${(A - a) / 2}px;width:3px;height:${a}px;border-radius:2px;background:${o.fondo};opacity:.85`, clip);
    }
  };
  // antes
  const f1 = fila(24, o.etiquetas[0], o.tinta + '99');
  habla.forEach(([a, b], i) => ondas(h('div', `left:${a * W / 100}px;top:0;width:${(b - a) * W / 100 - 3}px;height:${A}px;border-radius:10px;background:${o.tinta};overflow:hidden`, f1), (b - a) * W / 100, i + 3));
  sil.forEach(([a, b]) => {
    h('div', `left:${a * W / 100}px;top:0;width:${(b - a) * W / 100 - 3}px;height:${A}px;border-radius:10px;border:2px dashed ${o.acento};background:repeating-linear-gradient(135deg,${o.acento}55 0 6px,transparent 6px 12px)`, f1);
  });
  // flechas que cierran: de cada silencio hacia su corte
  let usado = 0; const total = habla.reduce((s, [a, b]) => s + b - a, 0), W2 = W * total / 100;
  // después
  const f2 = fila(186, o.etiquetas[1], o.acento);
  f2.style.width = W2 + 'px';
  habla.forEach(([a, b], i) => {
    const w = (b - a) * W / 100;
    ondas(h('div', `left:${usado}px;top:0;width:${w - (i < habla.length - 1 ? 3 : 0)}px;height:${A}px;border-radius:10px;background:${o.acento};overflow:hidden`, f2), w, i + 3);
    usado += w;
  });
  // uniones: guía de cada silencio a su punto de corte
  let ac = 0;
  const svg = [];
  habla.forEach(([a, b], i) => {
    ac += (b - a) * W / 100;
    const s = sil.find(v => v[0] === b); if (!s) return;
    const xa = X0 + s[0] * W / 100, xb = X0 + s[1] * W / 100 - 3, xc = X0 + ac - 1.5;
    svg.push(`<path d="M${xa} 112 L${xc} 208 L${xb} 112Z" fill="${o.acento}" opacity=".16"/><path d="M${xa} 112 L${xc} 208 M${xb} 112 L${xc} 208" stroke="${o.acento}" stroke-width="2" stroke-dasharray="3 5" fill="none"/>`);
    h('div', `left:${xc - 2}px;top:204px;width:4px;height:${A + 12}px;border-radius:2px;background:${o.tinta}`, c);
  });
  h('div', 'left:0;top:0;pointer-events:none', c, `<svg width="${o.ancho}" height="316" style="display:block">${svg.join('')}</svg>`);
  // lo que sobró
  h('div', `left:${X0 + W2 + 10}px;top:210px;width:${W - W2 - 10}px;height:${A}px;border-radius:14px;border:2px dashed ${o.tinta}33;display:grid;place-items:center;font:600 12px Mono;letter-spacing:.1em;color:${o.tinta}88`, c, 'MÁS CORTO');
  h('div', `left:${X0}px;top:284px;font:600 15px Inter;color:${o.tinta};opacity:.75;white-space:nowrap`, c, o.nota);
  return c;
}

// 3) Subtítulo animado congelado: la frase a medio aparecer, con la palabra activa resaltada.
// o: {palabras:[…], activa (índice), ancho, etiqueta}
function bloque_subtitulo(el, x, y, o) {
  o = _bq(o, { ancho: 520, fondo: '#15131A', tinta: '#FFFFFF', palabras: ['Grabas', 'una', 'vez.', 'Publicas', 'hoy.'], activa: 3, etiqueta: 'SUBTÍTULOS · PALABRA POR PALABRA' });
  const c = _caja(el, x, y, o, 0, 'padding:24px 28px 26px');
  c.style.height = 'auto';
  const cab = h('div', `display:flex;justify-content:space-between;align-items:center;font:600 13px Mono;letter-spacing:.12em;color:${o.tinta};opacity:.55;white-space:nowrap`, c, `<span>${o.etiqueta}</span><span>● 00:04</span>`);
  cab.style.position = 'relative';
  const f = h('div', `display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:18px;font:800 46px/1.1 Jakarta;letter-spacing:-1.4px`, c);
  f.style.position = 'relative';
  o.palabras.forEach((w, i) => {
    const s = document.createElement('span');
    s.textContent = w;
    s.style.cssText = i === o.activa
      ? `background:${o.acento};color:${o.sobreAcento || '#15131A'};padding:2px 14px 6px;border-radius:14px;transform:rotate(-2deg) scale(1.06);box-shadow:0 8px 20px ${o.acento}66;display:inline-block`
      : `padding:2px 0 6px;display:inline-block;opacity:${i < o.activa ? 1 : .28}`;
    f.appendChild(s);
  });
  // barrita de avance de la frase
  const b = h('div', `height:6px;border-radius:3px;background:${o.tinta}22;margin-top:20px`, c);
  b.style.position = 'relative';
  h('div', `left:0;top:0;height:6px;border-radius:3px;background:${o.acento};width:${Math.round((o.activa + .6) / o.palabras.length * 100)}%`, b);
  return c;
}

// 4) Mini celular 9:16 con el reel listo: clips abstractos, subtítulo y sello «Listo». Sin personas.
// o: {alto, titular:[…], activa, archivo, grad:[c1, c2], sello}
function bloque_celular(el, x, y, o) {
  o = _bq(o, { alto: 470, titular: ['Tu', 'reel', 'listo'], activa: 2, archivo: 'reel_final.mp4', sello: 'Listo para publicar', grad: null });
  const A = o.alto, W = Math.round(A * 9 / 16) + 20, g = o.grad || [o.acento, o.tinta];
  const c = h('div', `left:${x}px;top:${y}px;width:${W}px;height:${A}px;transform:rotate(${o.rot}deg) scale(${o.escala});transform-origin:0 0`, el);
  h('div', `inset:0;border-radius:44px;background:${o.tinta};box-shadow:0 28px 56px rgba(0,0,0,.32),inset 0 0 0 2px rgba(255,255,255,.18)`, c);
  const p = h('div', `left:10px;top:10px;right:10px;bottom:10px;border-radius:35px;overflow:hidden;background:linear-gradient(160deg,${g[0]},${g[1]})`, c);
  // formas abstractas: el «video» es color y forma, nunca una persona
  h('div', `left:-30%;top:14%;width:110%;height:46%;border-radius:50%;background:${o.fondo};opacity:.16;transform:rotate(-18deg)`, p);
  h('div', `right:-22%;top:34%;width:70%;height:40%;border-radius:40px;background:${o.fondo};opacity:.14;transform:rotate(24deg)`, p);
  h('div', `left:50%;top:10px;width:64px;height:16px;margin-left:-32px;border-radius:8px;background:${o.tinta}`, p);
  // barras de avance tipo historia
  for (let k = 0; k < 4; k++) h('div', `left:${5 + k * 23.2}%;top:38px;width:20.6%;height:4px;border-radius:2px;background:${o.fondo};opacity:${k < 3 ? .95 : .35}`, p);
  h('div', `left:16px;top:54px;font:600 11px Mono;letter-spacing:.1em;color:${o.fondo};white-space:nowrap`, p, '9:16 · ' + o.archivo);
  // botón de reproducir
  h('div', `left:50%;top:36%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;background:${o.fondo};box-shadow:0 10px 24px rgba(0,0,0,.25)`, p, `<svg viewBox="0 0 24 24" width="64" height="64"><path d="M9.5 7.5v9l7.5-4.5z" fill="${o.tinta}"/></svg>`);
  // subtítulo dentro del reel
  const s = h('div', `left:8px;right:8px;top:58%;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 6px;font:800 ${Math.round(A / 15)}px/1.05 Jakarta;letter-spacing:-.8px;color:${o.fondo}`, p);
  o.titular.forEach((w, i) => { const u = document.createElement('span'); u.textContent = w; u.style.cssText = i === o.activa ? `background:${o.fondo};color:${o.tinta};padding:1px 9px 4px;border-radius:9px;transform:rotate(-3deg);display:inline-block` : 'padding:1px 0 4px;text-shadow:0 2px 10px rgba(0,0,0,.25)'; s.appendChild(u); });
  // onda de audio abajo
  let sem = 11;
  for (let k = 0; k < 26; k++) { sem = (sem * 9301 + 49297) % 233280; const a = 5 + 22 * (sem / 233280); h('div', `left:${7 + k * 3.35}%;bottom:${26 - a / 2 + 14}px;width:2.2%;height:${a}px;border-radius:2px;background:${o.fondo};opacity:.8`, p); }
  // sello por fuera
  h('div', `left:${W - 46}px;top:${A * .74}px;display:flex;align-items:center;gap:8px;padding:10px 16px 10px 10px;border-radius:999px;background:${o.fondo};color:${o.tinta};font:700 15px Inter;white-space:nowrap;box-shadow:0 14px 30px rgba(0,0,0,.24);transform:rotate(-4deg)`, c,
    `<span style="width:26px;height:26px;border-radius:50%;background:${o.acento};color:${o.fondo};padding:5px;display:inline-block">${_OK}</span>${o.sello}`);
  return c;
}

// 5) Medidor de tiempo: dial con la aguja en «minutos» y dos filas que comparan a mano vs. con BizzCut.
// o: {valor (0–1, dónde cae la aguja), titulo, unidad, filas:[[nombre, largo 0–1, texto],…], ancho}
function bloque_medidor(el, x, y, o) {
  o = _bq(o, { ancho: 440, valor: .16, titulo: 'minutos', unidad: 'no horas', filas: [['A MANO', 1, 'toda la tarde'], ['CON BIZZCUT', .16, 'un rato']] });
  const c = _caja(el, x, y, o, 396), cx = o.ancho / 2, cy = 190, R = 138, G = 22;
  const pt = (t, r) => [cx - r * Math.cos(Math.PI * t), cy - r * Math.sin(Math.PI * t)];
  const arco = (a, b, col) => { const [x1, y1] = pt(a, R), [x2, y2] = pt(b, R); return `<path d="M${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2}" stroke="${col}" stroke-width="${G}" stroke-linecap="round" fill="none"/>`; };
  let marcas = '';
  for (let k = 0; k <= 12; k++) { const [a, b] = pt(k / 12, R - 22), [e, f] = pt(k / 12, R - (k % 3 ? 30 : 38)); marcas += `<path d="M${a} ${b}L${e} ${f}" stroke="${o.tinta}" stroke-opacity="${k % 3 ? .25 : .6}" stroke-width="3" stroke-linecap="round"/>`; }
  const [ax, ay] = pt(o.valor, R - 44);
  h('div', 'left:0;top:0', c, `<svg width="${o.ancho}" height="230" style="display:block">${arco(0, 1, o.claro)}${arco(0, o.valor, o.acento)}${marcas}<path d="M${cx} ${cy}L${ax} ${ay}" stroke="${o.tinta}" stroke-width="7" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="13" fill="${o.tinta}"/><circle cx="${cx}" cy="${cy}" r="5" fill="${o.fondo}"/></svg>`);
  _etq(c, `left:${cx - R - 10}px;top:${cy + 20}px`, 'YA', o.acento);
  _etq(c, `left:${cx + R - 52}px;top:${cy + 20}px`, 'MAÑANA', o.tinta + '77');
  h('div', `left:0;width:100%;top:${cy + 40}px;text-align:center;font:800 40px Jakarta;letter-spacing:-1.2px;white-space:nowrap`, c, `${o.titulo}<span style="font:600 17px Inter;letter-spacing:0;opacity:.55">  ${o.unidad}</span>`);
  o.filas.forEach(([n, l, t], i) => {
    const yy = 304 + i * 40, on = i === o.filas.length - 1, x0 = 150, w = o.ancho - x0 - 28;
    _etq(c, `left:28px;top:${yy + 7}px`, n, on ? o.acento : o.tinta + '88');
    h('div', `left:${x0}px;top:${yy}px;width:${w}px;height:28px;border-radius:14px;background:${o.claro}`, c);
    h('div', `left:${x0}px;top:${yy}px;width:${Math.max(28, w * l)}px;height:28px;border-radius:14px;background:${on ? o.acento : o.tinta + '55'}`, c);
    h('div', `left:${on ? x0 + Math.max(28, w * l) + 10 : x0 + 14}px;top:${yy + 5}px;font:600 14px Inter;white-space:nowrap;color:${on ? o.tinta : o.fondo}`, c, t);
  });
  return c;
}
