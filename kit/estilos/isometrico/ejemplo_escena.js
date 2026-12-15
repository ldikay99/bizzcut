// El mundo del ejemplo: el recorrido de un pedido de Envíos Colibrí (negocio ficticio). Lo usan la imagen y el video.
function mundoEnvios(svg, opciones) {
  const m = Iso.mundo(svg, opciones), K = { a: '#ff7a59', b: '#1fb5a3', c: '#ffc94a', blanco: '#ffffff', crema: '#fff3dc', carton: '#e3b57a', suelo: '#cdebe0', via: '#e8e2d4', tinta: '#1b2a4a', hoja: '#3fae6b', tronco: '#b9834f' };
  const e = {};
  e.suelo = m.caja(0, 0, -0.35, 12, 8, 0.35, K.suelo, { clave: -100 });
  e.via = m.poli([[0, 5.5, 0.01], [12, 5.5, 0.01], [12, 7.3, 0.01], [0, 7.3, 0.01]], K.via, { clave: -90 });
  for (let x = 0.5; x < 12; x += 1.5) m.poli([[x, 6.34, 0.02], [x + 0.8, 6.34, 0.02], [x + 0.8, 6.46, 0.02], [x, 6.46, 0.02]], '#ffffff', { sobre: e.via });
  // 1 · tienda
  const t1 = m.caja(0.9, 1.2, 0, 3, 3, 2.4, K.a, { sombra: true });
  m.poli([[1.4, 4.2, 0], [2.2, 4.2, 0], [2.2, 4.2, 1.5], [1.4, 4.2, 1.5]], K.tinta, { sobre: t1 });                       // puerta
  m.poli([[2.6, 4.2, 0.8], [3.5, 4.2, 0.8], [3.5, 4.2, 1.6], [2.6, 4.2, 1.6]], '#ffe9c9', { sobre: t1 });                // vitrina
  m.poli([[3.9, 1.8, 0.9], [3.9, 3.6, 0.9], [3.9, 3.6, 1.7], [3.9, 1.8, 1.7]], '#ffd9a8', { sobre: t1 });                // ventana lateral
  const toldo = m.caja(0.9, 4.2, 1.75, 3, 0.55, 0.14, K.blanco, { clave: 6.3 });
  const letrero = m.caja(1.5, 1.9, 2.4, 1.8, 0.5, 0.75, K.c, { clave: 6.31 });
  e.tienda = m.grupo(t1, toldo, letrero);
  // 2 · mesa de empaque con paquetes
  const mesa = m.caja(5, 2.2, 0, 2.3, 1.6, 0.8, K.blanco, { sombra: true });
  const paq = (x, y, z, l, col) => { const g = m.caja(x, y, z, l, l, l, col, { clave: x + y + l + 1 + z * 0.01 }); m.poli([[x + l * .42, y, z + l + .001], [x + l * .58, y, z + l + .001], [x + l * .58, y + l, z + l + .001], [x + l * .42, y + l, z + l + .001]], Iso.tono(col, 0.78), { sobre: g }); return g; };
  e.paquetes = [paq(5.2, 2.5, 0.8, 0.8, K.carton), paq(6.25, 2.6, 0.8, 0.7, K.c), paq(5.45, 2.7, 1.6, 0.6, K.b)];
  e.mesa = mesa;
  // 3 · casa
  const c1 = m.caja(8.6, 1.5, 0, 2.5, 2.6, 1.9, K.crema, { sombra: true });
  m.poli([[9.0, 4.1, 0], [9.75, 4.1, 0], [9.75, 4.1, 1.3], [9.0, 4.1, 1.3]], K.b, { sobre: c1 });                        // puerta
  m.poli([[10.1, 4.1, 0.7], [10.8, 4.1, 0.7], [10.8, 4.1, 1.35], [10.1, 4.1, 1.35]], '#bfe9f5', { sobre: c1 });          // ventana
  m.poli([[11.1, 2.1, 0.7], [11.1, 3.4, 0.7], [11.1, 3.4, 1.35], [11.1, 2.1, 1.35]], '#a5d8e8', { sobre: c1 });
  const techo = m.tejado(8.4, 1.3, 1.9, 2.9, 3.0, 1.2, K.b, { clave: 13 });
  e.casa = m.grupo(c1, techo);
  e.entrega = paq(9.1, 4.45, 0, 0.6, K.carton);                                                                         // el paquete en la puerta
  // árboles
  const arbol = (x, y, alto = 1) => m.grupo(m.caja(x + .22, y + .22, 0, .26, .26, .6, K.tronco, { sombra: true }), m.caja(x, y, .6, .7, .7, alto, K.hoja, { clave: x + y + .72 }));
  e.arboles = [arbol(4.4, 0.5, 1.1), arbol(7.6, 0.7, 0.8), arbol(11.2, 4.5, 0.9), arbol(0.3, 4.6, 0.7)];
  // camioneta, sobre la vía (siempre delante de los edificios)
  const vx = 1.0, vy = 5.95;
  const ruedas = [m.caja(vx + .3, vy + .9, 0, .5, .12, .42, K.tinta, { clave: 50 }), m.caja(vx + 1.9, vy + .9, 0, .5, .12, .42, K.tinta, { clave: 50 })];
  const carga = m.caja(vx, vy, 0.22, 1.8, 0.95, 1.15, K.blanco, { clave: 51 });
  m.poli([[vx, vy + .95, 0.62], [vx + 1.8, vy + .95, 0.62], [vx + 1.8, vy + .95, 0.92], [vx, vy + .95, 0.92]], K.a, { sobre: carga });
  const cabina = m.caja(vx + 1.8, vy, 0.22, 0.8, 0.95, 0.85, K.a, { clave: 52 });
  m.poli([[vx + 2.0, vy + .95, 0.62], [vx + 2.5, vy + .95, 0.62], [vx + 2.5, vy + .95, 0.95], [vx + 2.0, vy + .95, 0.95]], '#bfe9f5', { sobre: cabina });
  m.poli([[vx + 2.6, vy + .1, 0.62], [vx + 2.6, vy + .85, 0.62], [vx + 2.6, vy + .85, 0.95], [vx + 2.6, vy + .1, 0.95]], '#a5d8e8', { sobre: cabina });
  const sombraV = m.poli([[vx + .2, vy + 1.0, 0.02], [vx + 2.8, vy + 1.0, 0.02], [vx + 2.8, vy + 1.2, 0.02], [vx + .2, vy + 1.2, 0.02]], 'rgba(27,42,74,.14)', { clave: 49 });
  e.camioneta = m.grupo(sombraV, ...ruedas, carga, cabina);
  m.ordenar();
  e.m = m; e.vx = vx;
  return e;
}
