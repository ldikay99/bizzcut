// INCENDIO: lleva la cuenta de una hoja que se quema. La simulación avanza en orden; si se pide un cuadro anterior, empieza de nuevo, y así el resultado es siempre el mismo.
import { Quema } from './quema.js'; import { pavesas, chispazo } from './chispas.js'; import { W, H, h2, paso, suave, mezcla, lienzo, limpia } from './base.js';
let vivo = null; const sale = lienzo();
/** Fogonazo de la cabeza de un fósforo: unas décimas muy anchas y luminosas; luego la llama se asienta. */
const fogonazo = (v, [x, y]) => { if (v < 0 || v > 13) return []; const f = Math.exp(-v / 3.2), k = (v < 1 ? .7 : 1) * (1 - paso(v, 7, 13)); return [{ x: x + 5 * Math.sin(v * .9), y: H - y - 6, r: 66 + 86 * f, vy: 480 + 620 * f, k, alto: .8, z: .66, h: .5 + .4 * f }, ...(v < 8 ? [0, 1, 2, 3, 4].map(i => ({ x: x + 195 * (h2(i + v, 3) - .5), y: H - y + 10 - 60 * (h2(i + v, 5) - .5), r: 44 * (1 - v / 9), vy: 900 * h2(i, v) - 100, k: 1, alto: 1, z: .7, h: .85 })) : [])]; };
/**
 * Cuadro `n` del incendio `id`. `o` = {
 *   focos: [[x, y, segundo], …]   dónde prende el papel, con «y» hacia abajo
 *   papel, dur                    cuadro en que empieza a quemarse y segundos que tarda
 *   capas(n)                      { A: el papel, B: lo de atrás, M: lo de encima }
 *   luz(n)                        { amb, kA, kB, negro }: luz de alrededor y cuánto alumbra el fuego cada capa
 *   fosforo                       opcional: { prende: cuadro, punta: [x, y], base: [x, y], alto, sem, mueve(z) → [dx, dy] }
 * }
 */
export function incendio(id, n, o) {
  if (vivo && (vivo.id !== id || n <= vivo.n)) { vivo.sim.libera(); vivo = null; }
  vivo ??= { id, n: -1, sim: new Quema({ sem: o.sem ?? 3, negro: o.negro ?? 0, dur: o.dur, focos: o.focos.map(([x, y, t]) => [x, H - y, t]), libre: o.fosforo ? [o.fosforo.punta[0], H - o.fosforo.punta[1], 195] : [0, 0, 0] }) };
  const { sim } = vivo, F = o.fosforo;
  for (let m = vivo.n + 1; m <= n; m++) {
    const z = F ? m - F.prende : -1, [dx, dy] = F?.mueve?.(z) || [0, 0];
    sim.avanza(F ? fogonazo(z, F.punta) : [], (m - o.papel) / 30, { llamas: z < 2 ? [] : [{ x: F.base[0] + dx, y: H - F.base[1] - dy, alto: F.alto * mezcla(.45, 1.22, suave(paso(z, 2, 9))) * mezcla(1, .82, suave(paso(z, 10, 26))), sem: F.sem, k: paso(z, 2, 6) }] });
  }
  vivo.n = n; const tq = (n - o.papel) / 30, k = limpia(sale.getContext('2d')); k.drawImage(sim.compone({ ...o.capas(n), ...o.luz(n), n }), 0, 0); if (tq > 0) pavesas(k, sim, tq); if (F) chispazo(k, n - F.prende, ...F.punta); return sale;
}
