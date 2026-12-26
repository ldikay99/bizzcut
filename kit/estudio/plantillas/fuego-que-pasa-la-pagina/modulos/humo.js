// HUMO de algo que se acaba de apagar: un hilo que sube, serpentea y se abre. Y la brasa que tarda en morir.
import { ruido } from './base.js';
/** `x`, `y` = de dónde sale; `alto` = hasta dónde sube; `t` = segundo; `a` = cuánto se ve; `e` = tamaño. */
export function humo(k, x, y, alto, t, { a = 1, e = 1 } = {}) {
  if (a <= 0) return; k.save(); k.translate(x, y); k.scale(e, e); k.globalCompositeOperation = 'screen'; k.lineCap = k.lineJoin = 'round'; alto /= e;
  for (const [n, gr, al, bl] of [[7, 30, .045, 12], [18, 6, .10, 3], [11, 2.25, .20, 1.05]]) {
    k.filter = `blur(${bl}px)`;
    for (let i = 0; i < n; i++) {
      const q = (i / (n - 1) - .5) * 2, g = k.createLinearGradient(0, 0, 0, -alto); g.addColorStop(0, 'rgba(178,190,208,0)'); g.addColorStop(.05, `rgba(178,190,208,${al * a})`); g.addColorStop(.45, `rgba(178,190,208,${al * a * .6})`); g.addColorStop(1, 'rgba(178,190,208,0)'); k.strokeStyle = g; k.lineWidth = gr; k.beginPath();
      for (let j = 0; j <= 60; j++) { const u = j / 60, ab = 4.5 + 87 * u * u; k.lineTo(78 * u * ruido(u * 3.1 - t * .9, 1, 3) + 51 * u * Math.sin(u * 7.5 - t * 1.7) + q * ab * Math.cos(u * 6.2 - t * 1.3 + .5 * q), -alto * u); } k.stroke();
    }
  }
  k.restore();
}
/** Punto rojo que se enfría. `k0` va de 1 (recién apagado) a 0. */
export function brasa(k, x, y, r, k0) { if (k0 <= .02) return; k.save(); k.globalCompositeOperation = 'screen'; const g = k.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,70,20,${.8 * k0})`); g.addColorStop(1, 'rgba(160,20,0,0)'); k.fillStyle = g; k.fillRect(x - r, y - r, 2 * r, 2 * r); k.restore(); }
