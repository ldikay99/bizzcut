// Curvas de movimiento del video aprobado. Todo depende solo del segundo t.
export const pin = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), paso = (t, a, b) => pin((t - a) / (b - a)), mez = (a, b, k) => a + (b - a) * k;
export const suave = x => x * x * (3 - 2 * x), sale = x => 1 - (1 - x) ** 4, entra = x => x ** 3, vaiven = x => x < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2;
export const rebote = (x, z = 1.6) => x <= 0 ? 0 : x >= 1 ? 1 : 1 + (z + 1) * (x - 1) ** 3 + z * (x - 1) ** 2;   // llega, se pasa un poco y vuelve
export const muelle = (t, f = 2.2, a = 5) => t <= 0 ? 0 : 1 - Math.exp(-a * t) * Math.cos(2 * Math.PI * f * t); // oscila y se asienta
/** Cae acelerando, golpea y rebota un poco. Devuelve la altura que falta. */
export const golpe = (t, t0, dur, alto, z = 4.2, a = 9) => { const k = paso(t, t0, t0 + dur); return k < 1 ? alto * (1 - k * k) : Math.abs(Math.sin((t - t0 - dur) * z * 3.1416)) * alto * .05 * Math.exp(-a * (t - t0 - dur)); };
export const r3 = v => +v.toFixed(3);
