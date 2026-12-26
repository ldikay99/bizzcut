// Ejemplo de escena propia: una persiana que se abre y deja leer la frase. Todo sale del segundo t.
export async function crea(e) { await e.fondo({ sep: 2 }); e.titular(e.d.textos.titular, { ...e.zona, h: e.zona.h * .5 }, { ancla: 'medio', desde: .7 }); await e.objeto({ tipo: 'icono', icono: 'tienda' }, { x: e.W * .15, y: e.H * .5, w: e.W * .7, h: e.H * .4 }, { desde: .5 }); }
export function dibuja(ctx, t, { W, H, T, tramo, sale, mez }) {
  const k = sale(tramo(t, .15, 1.1)), n = 14, h = H / n; for (let i = 0; i < n; i++) { const y = i * h - k * (H + h * (n - i) * .2); const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, mez(T.color.principal, '#ffffff', .12)); g.addColorStop(1, mez(T.color.principal, '#000000', .22)); ctx.fillStyle = g; ctx.fillRect(0, y, W, h - 4); }
}
