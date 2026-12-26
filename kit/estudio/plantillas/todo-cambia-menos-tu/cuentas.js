// Cuentas comunes de movimiento. Todo sale del segundo t.
export const lim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), tr = (t, a, b) => lim((t - a) / (b - a)), mez = (a, b, k) => a + (b - a) * k;
export const sua = k => k * k * (3 - 2 * k), sale3 = k => 1 - Math.pow(1 - k, 3), entra3 = k => k * k * k, sale5 = k => 1 - Math.pow(1 - k, 5);
export const azar = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
/** 0 → 1 con un solo rebote corto. */
export const resorte = (t, a, d = .34) => { const x = (t - a) / d; return x <= 0 ? 0 : x >= 2.2 ? 1 : 1 - Math.exp(-5.2 * x) * Math.cos(6.2 * x); };
export const golpe = (t, t0, d = .13) => (t < t0 ? 0 : Math.pow(1 - lim((t - t0) / d), 1.6));
export const lista = v => (v == null || v === '' ? [] : [].concat(v));
export const limpio = v => lista(v).flat(3).join(' ').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
