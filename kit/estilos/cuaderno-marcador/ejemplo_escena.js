// La hoja del ejemplo: tres cuidados de una suculenta, del vivero ficticio Verde Vivo.
// La usan la imagen (1080×1350, dy = 0) y el video (1080×1920, dy = 290 y una caja para Pieza.encajar). Devuelve los grupos en el orden en que se dibujan.
function hojaSuculenta(hoja, dy = 0, caja = null) {       // caja: lo que ocupa el diseño; en 9:16 se encaja en la zona segura
  const c = Cuaderno.abrir(hoja, 14, caja ? Pieza.encajar(hoja, caja, { mezcla: 'multiply' }) : hoja), V = 'var(--cd-verde)', R = 'var(--cd-rojo)', A = 'var(--cd-azul)', e = {};
  // título
  e.titulo = [c.texto('¿Se te muere', 160, 70 + dy, 'cd-titulo', -2), c.texto('la suculenta?', 160, 172 + dy, 'cd-titulo', -2)];
  e.resalta = c.resaltar(150, 186 + dy, 640, 92);
  e.sub = [c.texto('casi siempre es por una de estas tres:', 168, 292 + dy, 'cd-chica', -1.5)];

  // la planta, a la derecha: maceta y roseta
  const px = 836, py = 846 + dy;
  const hojaP = (an, largo, ancho) => {
    const a = an * Math.PI / 180, cx = Math.cos(a), cy = Math.sin(a), nx = -cy, ny = cx;
    return c.trazo([[px + nx * ancho * .45, py + ny * ancho * .45 - 4], [px + cx * largo * .55 + nx * ancho, py + cy * largo * .55 + ny * ancho],
      [px + cx * largo, py + cy * largo], [px + cx * largo * .55 - nx * ancho, py + cy * largo * .55 - ny * ancho], [px - nx * ancho * .45, py - ny * ancho * .45 - 4]], { color: V, grosor: 9 });
  };
  e.planta = [hojaP(-90, 205, 40), hojaP(-128, 180, 34), hojaP(-52, 180, 34), hojaP(-160, 140, 28), hojaP(-20, 140, 28)];
  e.maceta = [c.trazo([[px - 140, py], [px + 140, py + 3], [px + 134, py + 46], [px - 134, py + 44], [px - 142, py - 6]], { recto: true, grosor: 9 }),
    c.trazo([[px - 116, py + 46], [px - 86, py + 214], [px + 86, py + 216], [px + 116, py + 48]], { recto: true, grosor: 9 }),
    c.trazo([[px - 70, py + 96], [px - 58, py + 170]], { grosor: 6, opacidad: .55 })];
  e.sombra = [c.trazo([[px - 150, py + 236], [px - 40, py + 244], [px + 60, py + 238], [px + 170, py + 246]], { grosor: 6, opacidad: .5 })];

  // las tres notas
  const nota = (n, y, l1, l2, color) => ({
    num: [c.circulo(204, y + 44, 44, 40, { color, grosor: 7 })],
    txt: [c.texto(String(n), 186, y - 2, 'cd-num', -4), c.texto(l1, 276, y - 8, 'cd-nota', -1.5), c.texto(l2, 278, y + 56, 'cd-nota', -1.5)],
  });
  e.n1 = nota(1, 430 + dy, 'Riégala solo cuando', 'la tierra esté <span class="cd-azul">seca</span>.', A);
  e.gota = [c.trazo([[742, 470 + dy], [762, 506 + dy], [754, 536 + dy], [730, 536 + dy], [722, 506 + dy]], { color: A, cerrar: true, grosor: 7, pulso: 1 })];
  e.n2 = nota(2, 640 + dy, 'Mucha luz,', 'junto a la ventana.', R);
  e.sol = [c.circulo(580, 668 + dy, 21, 21, { color: R, grosor: 7 }), ...c.rayos(580, 668 + dy, 34, 50, 8, { color: R, grosor: 6, pulso: 1 })];
  e.n3 = nota(3, 850 + dy, 'Maceta con', 'hueco abajo.', V);
  e.flecha = c.flecha(566, 968 + dy, 800, 1104 + dy, { curva: 50, color: V, grosor: 7 });
  e.gotitas = [[826, 1108], [850, 1120], [836, 1142]].map(([x, y]) => c.trazo([[x, y + dy], [x + 2, y + 14 + dy]], { color: A, grosor: 7, recto: true }));

  // cierre
  e.caja = [c.caja(160, 1096 + dy, 470, 150, { grosor: 7 })];
  e.cierre = [c.texto('Guárdalo para tu', 192, 1106 + dy, 'cd-nota', -1), c.texto('próxima planta', 192, 1166 + dy, 'cd-nota', -1)];
  e.firma = [c.texto('Verde Vivo · vivero', 700, 1204 + dy, 'cd-chica cd-verde', -3)];
  e.raya = [c.subrayado(700, 1270 + dy, 300, { color: V, grosor: 5 })];
  return e;
}
