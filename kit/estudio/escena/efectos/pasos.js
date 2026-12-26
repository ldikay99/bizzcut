// Transiciones de efecto. Reciben las dos escenas ya fotografiadas y pintan el cuadro final.
import { monta } from '../compone.js';
import { destino } from './cuadro.js';
import { quemado } from './quema.js';
import { pasoTele, pasoRebobina } from './televisor.js';
/** `s`: segundos desde que empieza el cruce; `w`: cuánto dura; `A` y `B`: funciones que devuelven { imagen, texto }. `sal`: a dónde pinta (nada = pantalla). */
export function cruza({ tipo, desde, semilla }, { A, B, s, w, t, fps, id }, sal = null) {
  if (tipo === 'quema') {
    const a = destino('hojaA', { tipo: 'color' }), b = destino('hojaB', { tipo: 'color' }), dur = w - .32, n = Math.max(0, Math.round(s * fps)); if (n / fps < dur + .06) monta(A(), null, null, { destino: a }); monta(B(), null, null, { destino: b });
    quemado(id, n, { A: a.texture, B: b.texture, destino: sal, dur, desde, sem: semilla ?? 5, fps, resta: w - s }); return;
  }
  const k = s / w; if (tipo === 'tele') pasoTele(k < .74 ? A() : null, k < .74 ? null : B(), k, t, sal); else pasoRebobina(k < .56 ? A() : null, k < .56 ? null : B(), k, t, sal);
}
