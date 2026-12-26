// Un objeto delante de una tarjeta, a propósito: sirve para comprobar que revisa dice qué tapa el texto.
export async function crea(e, { tarjeta }) {
  await e.fondo({ sep: 2 }); const c = tarjeta(e.T, { w: 800, h: 300 }); c.texto('Pan apartado', { x: 60, y: 60, w: 680, h: 180, max: 110, min: 72, ancla: 'medio', clase: 'frase' }); e.cuelga(c, 520, 800, { desde: 0 });
  await e.objeto({ tipo: 'bolsa', icono: 'visto' }, { x: 420, y: 650, w: 460, h: 520 }, { desde: 0, z: 3, entra: 'nada' });
}
