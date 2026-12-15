// La mesa del ejemplo: «Jugo del día» de La Huerta de Lola (negocio ficticio). La usan la imagen y el video.
// dy baja toda la escena; caja = { x0, y0, x1, y1 } es lo que ocupa el diseño: si se pasa, Pieza.encajar lo mete en la zona segura 9:16.
function escenaJugo(mesa, dy = 0, caja = null) {
  const P = Papel, C = { crema: '#fffaf0', sol: '#f7c948', naranja: '#f08a1c', naranja2: '#e0651b', pulpa: '#fcd581', verde: '#3f9455', verde2: '#2d7048',
    rosa: '#f39aa6', agua: '#2f918c', vaso: '#e4f1ee' };
  P.preparar(mesa, 23);
  const L = caja ? Pieza.encajar(mesa, caja) : mesa;        // en 9:16 las piezas van en un lienzo que cabe en la zona segura; el fondo sigue en la mesa
  const e = {};
  e.sol = P.circulo(L, 420, C.sol, { x: 120, y: 330 + dy, sombra: 's0', capa: 1, lado: 24 });
  // confeti: recortes sobrantes
  e.confeti = [[70, 640, C.rosa, 20], [960, 560, C.agua, -30], [905, 1010, C.rosa, 50], [60, 1075, C.agua, 12], [985, 800, C.crema, -15], [120, 520, C.crema, 40]]
    .map(([x, y, c, g]) => P.poligono(L, [[0, 8], [44, 0], [30, 40]], c, { x, y: y + dy, giro: g, capa: 2, sombra: 's0', lado: 60 }));
  // vaso, pitillo, jugo
  e.vaso = P.poligono(L, [[0, 0], [310, 0], [268, 440], [42, 440]], C.vaso, { x: 385, y: 590 + dy, capa: 3, giro: -1.5 });
  const rayas = [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<path d="M-4 ${28 + i * 60} L34 ${8 + i * 60} L34 ${32 + i * 60} L-4 ${52 + i * 60}Z" fill="#fffaf0" opacity=".92"/>`).join('');
  e.pitillo = P.tira(L, 30, 470, C.rosa, { x: 590, y: 440 + dy, giro: 13, capa: 4, extra: `<clipPath id="cp"><rect width="30" height="470"/></clipPath><g clip-path="url(#cp)">${rayas}</g>` });
  e.jugo = P.poligono(L, [[0, 0], [276, 0], [243, 330], [32, 330]], C.naranja, { x: 401, y: 682 + dy, capa: 5, giro: -1.5, sombra: 's0' });
  // rodaja en el borde
  const gajos = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4 + .2; return `<path d="M100 100 L${100 + Math.cos(a) * 78} ${100 + Math.sin(a) * 78}" stroke="${C.naranja}" stroke-width="7" stroke-linecap="round"/>`; }).join('');
  e.rodaja = P.circulo(L, 100, C.naranja, { x: 300, y: 500 + dy, capa: 7, giro: -12, sombra: 's2',
    extra: `<circle cx="100" cy="100" r="80" fill="${C.pulpa}"/>${gajos}<circle cx="100" cy="100" r="9" fill="${C.crema}"/>` });
  // naranja entera con su hoja
  e.naranja = P.circulo(L, 128, C.naranja2, { x: 96, y: 800 + dy, capa: 6, extra: '<path d="M70 62 Q104 36 150 50" stroke="rgba(255,255,255,.35)" stroke-width="12" fill="none" stroke-linecap="round"/>' });
  e.hoja1 = P.hoja(L, 150, 74, C.verde, { x: 196, y: 742 + dy, giro: -34, capa: 7 });
  e.hoja2 = P.hoja(L, 110, 54, C.verde2, { x: 150, y: 770 + dy, giro: -118, capa: 7 });
  // zanahoria
  e.zana = P.poligono(L, [[0, 44], [250, 0], [282, 46], [250, 92]], C.naranja2, { x: 716, y: 928 + dy, giro: -152, capa: 6, lado: 46,
    extra: '<path d="M70 30 L78 52 M130 22 L137 48 M190 16 L196 40" stroke="rgba(0,0,0,.14)" stroke-width="4" stroke-linecap="round"/>' });
  e.zh1 = P.hoja(L, 120, 44, C.verde, { x: 668, y: 850 + dy, giro: -160, capa: 5 });
  e.zh2 = P.hoja(L, 110, 40, C.verde2, { x: 700, y: 812 + dy, giro: -120, capa: 5 });
  // titular en retazos
  e.l1 = P.letras(L, 'JUGO', { x: 196, y: 92 + dy, alto: 212, papeles: [C.crema, C.rosa, C.crema, C.agua], capa: 9 });
  e.l2 = P.letras(L, 'DEL DÍA', { x: 150, y: 338 + dy, alto: 150, papeles: [C.agua, C.crema, C.sol, C.crema, C.rosa, C.crema], capa: 9, hueco: 8 });
  // rótulos
  e.tira = P.tira(L, 800, 112, C.crema, { x: 140, y: 1085 + dy, giro: -2, capa: 10, sombra: 's2', texto: 'naranja + zanahoria + jengibre', tam: 50 });
  e.marca = P.poligono(L, [[0, 0], [330, 0], [362, 38], [330, 76], [0, 76]], C.agua, { x: 604, y: 1218 + dy, giro: 3, capa: 11, texto: 'La Huerta de Lola', tam: 33, tinta: C.crema });
  e.hoy = P.tira(L, 400, 76, C.rosa, { x: 122, y: 1212 + dy, giro: -3, capa: 11, texto: 'Hoy, hasta que se acabe', tam: 33 });
  return e;
}
