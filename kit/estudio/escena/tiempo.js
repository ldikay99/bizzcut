// Tiempo y curvas. Todo es función del segundo t: sin relojes ni estado, el mismo t da siempre lo mismo.
export const limita = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mezcla = (a, b, k) => a + (b - a) * k;
/** Avance de 0 a 1 entre los segundos a y b. */
export const tramo = (t, a, b) => limita((t - a) / Math.max(1e-6, b - a));
export const suave = k => k * k * (3 - 2 * k);
export const sale = k => 1 - (1 - k) ** 4;            // llega rápido y frena
export const entra = k => k ** 3;                      // arranca lento
export const pasa = k => (k < .5 ? 8 * k ** 4 : 1 - 8 * (1 - k) ** 4); // arranca y frena: cámaras y barridos
/** Retrocede un poco antes de salir: anticipación. */
export const toma = (k, c = 1.4) => k * k * ((c + 1) * k - c);
/** Resorte amortiguado: 0 → 1 pasándose un poco y asentándose. `rebote` 0 = seco, 1 = muy elástico. */
export function resorte(t, dur = .6, rebote = .35) {
  if (t <= 0) return 0; const z = mezcla(.95, .32, rebote), w = 6.5 / (dur * z), wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t));
}
/** Caída con peso: altura que falta (1 → 0), con dos botes cortos, y el aplaste del golpe. */
export function caida(t, dur = .42, bote = .09) {
  if (t < 0) return { alto: 1, aplasta: 0 }; if (t < dur) return { alto: 1 - (t / dur) ** 2, aplasta: 0 };
  let q = t - dur, h = bote, d = dur * 2 * Math.sqrt(bote); const golpe = Math.exp(-q * 14) * Math.cos(q * 34) * .06;
  for (let i = 0; i < 2; i++) { if (q < d) { const k = q / d; return { alto: h * 4 * k * (1 - k), aplasta: golpe }; } q -= d; h *= .22; d *= .47; }
  return { alto: 0, aplasta: golpe };
}
/** Temblor que se apaga tras un golpe en t = 0. */
export const temblor = (t, fuerza = 1, f = 26) => (t < 0 ? 0 : fuerza * Math.exp(-t * 9) * Math.sin(t * f));
/** Azar repetible. */
export const azar = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** Vaivén suave y continuo entre -1 y 1, distinto por semilla. */
export const vaiven = (t, s = 0, f = 1) => Math.sin(t * f * 1.3 + s * 2.1) * .6 + Math.sin(t * f * .77 + s * 4.7) * .4;
export const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
