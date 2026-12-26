// CHISPAS. Lo que salta y lo que flota. Todo depende del segundo que se pide.
import { h2 } from './base.js';
/** Pavesas que nacen donde pasa el frente del papel. `sim` = la Quema; `tq` = segundos de quema. */
export function pavesas(k, sim, tq, W, H) {
  const L = sim.pav ??= [...Array(60)].map((_, i) => { const x = 30 + (W - 60) * h2(i, 61), y = H * .06 + H * .92 * h2(i, 62), t0 = sim.horas[Math.min(sim.TH - 1, (H - y) / 4 | 0) * sim.TW + Math.min(sim.TW - 1, x / 4 | 0)] + .02 * h2(i, 60); return { x, y, t0, vy: 240 + 520 * h2(i, 63), am: 26 + 70 * h2(i, 64), fr: 2.4 + 4 * h2(i, 65), fa: 6.28 * h2(i, 66), vi: .45 + .8 * h2(i, 67), cer: h2(i, 68) > .9 ? 1 : h2(i, 68) < .3 ? -1 : 0, ce: h2(i, 69) < .28, z: .8 + 1.9 * Math.pow(h2(i, 70), 2) }; });
  for (const p of L) {
    const v = tq - p.t0; if (v < 0 || v > p.vi) continue; const pos = q => [p.x + p.am * (Math.sin(p.fr * q + p.fa) - Math.sin(p.fa)) + 18 * Math.sin(p.fr * 3.1 * q + p.fa), p.y - p.vy * q * (1 - .22 * q)], [x, y] = pos(v), [xa, ya] = pos(Math.max(0, v - .017)), e = v / p.vi, br = (.55 + .45 * Math.sin(v * 41 + p.fa * 7)) * (1 - e * e); k.lineCap = 'round';
    if (p.ce && !p.cer) { // ceniza
      k.globalCompositeOperation = 'source-over'; k.fillStyle = `rgba(16,13,12,${.62 * (1 - e)})`; k.save(); k.filter = `blur(${.8 + p.z * .7}px)`; k.translate(x, y); k.rotate(p.fa + v * 7); k.scale(1, .35 + .5 * Math.abs(Math.sin(v * 9 + p.fa))); k.beginPath(); for (let j = 0; j < 11; j++) { const a = j / 11 * 6.283, r = p.z * (1.4 + 4.2 * h2(j, p.x)); k.lineTo(r * Math.cos(a) * 1.5, r * Math.sin(a) * .7); } k.fill(); k.restore(); continue;
    }
    k.globalCompositeOperation = 'lighter'; const g = 150 - 90 * e, w = p.z * (p.cer === 1 ? 6.5 : p.cer === -1 ? .8 : 1.15);
    if (p.cer === 1) { const r = 9 + 7 * p.z, q = k.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,${g + 20 | 0},40,${.20 * br})`); q.addColorStop(.7, `rgba(255,${g | 0},30,${.15 * br})`); q.addColorStop(1, 'rgba(255,90,10,0)'); k.fillStyle = q; k.fillRect(x - r, y - r, 2 * r, 2 * r); }
    else { k.strokeStyle = `rgba(255,${g | 0},${50 - 40 * e | 0},${br * (p.cer ? .6 : .95)})`; k.lineWidth = w; k.beginPath(); k.moveTo(xa, ya); k.lineTo(x + .1, y); k.stroke(); }
  }
  k.globalCompositeOperation = 'source-over';
}
/** Estallido al prender, en el punto (cx, cy). `v` = cuadros desde que prende. */
export function chispazo(k, v, cx, cy) {
  if (v < 0 || v > 15) return; k.globalCompositeOperation = 'lighter'; k.lineCap = 'round';
  for (let i = 0; i < 58; i++) { const t = (v - 1.6 * h2(i, 91)) / 30, vi = .10 + .34 * Math.pow(h2(i, 92), 1.6); if (t < 0 || t > vi) continue; const a = -Math.PI / 2 + 3.6 * (h2(i, 93) - .5), s = 650 + 2900 * Math.pow(h2(i, 94), 1.8), fr = q => (1 - Math.exp(-4.2 * q)) / 4.2, pos = q => [cx + 24 * (h2(i, 95) - .5) + Math.cos(a) * s * fr(q), cy - 20 + Math.sin(a) * s * fr(q) + 900 * q * q], [x, y] = pos(t), [xa, ya] = pos(Math.max(0, t - .013)), e = t / vi; k.strokeStyle = `rgba(255,${230 - 120 * e | 0},${150 - 130 * e | 0},${1 - e * e})`; k.lineWidth = (1 + 1.8 * h2(i, 96)) * (1 - .5 * e); k.beginPath(); k.moveTo(xa, ya); k.lineTo(x, y); k.stroke(); }
  k.globalCompositeOperation = 'source-over';
}
