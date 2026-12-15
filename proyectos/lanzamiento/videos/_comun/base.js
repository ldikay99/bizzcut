// Base común de los videos 06 a 10: cada escena es una función pura cuadro(t). El mismo segundo da siempre la misma imagen.
window.__timelines = window.__timelines || {};
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const u = (a, b, t) => cl((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const E = {
  lin: v => v, in2: v => v * v, in3: v => v * v * v, out2: v => 1 - (1 - v) ** 2, out3: v => 1 - (1 - v) ** 3, out5: v => 1 - (1 - v) ** 5,
  io: v => v * v * (3 - 2 * v), io3: v => v < .5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2,
  back: (v, k = 1.7) => v <= 0 ? 0 : v >= 1 ? 1 : 1 + (k + 1) * (v - 1) ** 3 + k * (v - 1) ** 2,
  rebota: v => { const n = 7.5625, d = 2.75; if (v < 1 / d) return n * v * v; if (v < 2 / d) return n * (v -= 1.5 / d) * v + .75; if (v < 2.5 / d) return n * (v -= 2.25 / d) * v + .9375; return n * (v -= 2.625 / d) * v + .984375; },
  resorte: v => v <= 0 ? 0 : v >= 1 ? 1 : 1 - Math.cos(v * Math.PI * 3.2) * Math.exp(-v * 5.2),
};
const mov = (t, a, b, e = E.out3) => e(u(a, b, t));          // 0→1 entre a y b con la curva e
const tramo = (t, a, b, fa = .25, fb = .25) => Math.min(u(a, a + fa, t), 1 - u(b - fb, b, t));   // 0→1→0: visible entre a y b
const $ = i => document.getElementById(i);
function crea(tag, css = '', padre, html) { const e = document.createElement(tag); e.style.cssText = css; if (html != null) e.innerHTML = html; (padre || document.body).appendChild(e); return e; }
function azar(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let k = Math.imul(s ^ s >>> 15, 1 | s); k = k + Math.imul(k ^ k >>> 7, 61 | k) ^ k; return ((k ^ k >>> 14) >>> 0) / 4294967296; }; }
const PORTADA = !!window.__PORTADA;
function registra(dur, cuadro) {
  const r = document.querySelector('[data-composition-id]');
  cuadro(0);
  window.__timelines[r.dataset.compositionId] = { seek: t => cuadro(cl(t, 0, dur)), duration: () => dur };
}
const escribe = (txt, k) => txt.slice(0, Math.round(cl(k) * txt.length));   // máquina de escribir
