// Capa de textos en HTML, igual para los dos formatos. Cada línea entra desde su máscara; las palabras sueltas golpean con su objeto.
import { suave, sale, entra, muelle } from './curvas.js';
const SOMBRA = { arriba: { pregunta: .45, frase: .62 }, abajo: { golpe: .72, frase: .78 } };
/** Achica la letra hasta que la línea más larga quepa en la zona segura. Avisa si queda demasiado chica. */
function encaja(d, ancho, avisos, que) {
  const s = [...d.querySelectorAll('span')]; if (!s.length) return; const w = Math.max(...s.map(e => e.getBoundingClientRect().width / (window.__escala || 1))); if (w <= ancho) return;
  const f = parseFloat(getComputedStyle(d).fontSize), n = f * ancho / w * .995; d.style.fontSize = n + 'px'; if (n < 52) avisos.push(`«${que}» queda a ${Math.round(n)} px: es muy largo para una línea, pártelo en dos.`);
}
const lineas = ls => ls.map(l => `<div><span>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/(«[^»]+»)/g, '<b>$1</b>')}</span></div>`).join('');
export function crearTextos(raiz, g, marca) {
  const avisos = window.__avisos = window.__avisos || []; raiz.style.setProperty('--marca', marca.color_texto || marca.color);
  const tx = g.textos.map(t => { const d = document.createElement('div'); d.className = `tx ${t.est} ${t.sitio}`; d.innerHTML = lineas(t.l); raiz.append(d); encaja(d, 868, avisos, t.l.join(' ')); return { ...t, d, sp: [...d.querySelectorAll('span')] }; });
  const C = g.cierre, cie = document.createElement('div'); cie.className = 'cierre' + (C.alto ? ' alto' : ''); cie.innerHTML = `<div class="n">${lineas([C.nombre])}</div><div class="l">${lineas(C.lineas)}</div><div class="c">${lineas(C.accion)}</div>` + (C.aviso ? `<p>${C.aviso}</p>` : ''); raiz.append(cie);
  for (const k of ['n', 'l', 'c']) encaja(cie.querySelector('.' + k), 868, avisos, cie.querySelector('.' + k).textContent);
  const sp = k => [...cie.querySelectorAll('.' + k + ' span')], orden = [...sp('n').map(e => [e, C.a]), ...sp('l').map((e, i) => [e, C.a + .10 + i * .06]), ...sp('c').map((e, i) => [e, C.cta + i * .06])], p = cie.querySelector('p');
  // entre una frase de arriba y la siguiente la sombra se queda: si no, el fondo parpadea en cada cambio
  const arriba = tx.filter(x => x.sitio === 'arriba').sort((a, b) => a.a - b.a), sigue = new Set(arriba.filter((x, i) => (arriba[i + 1]?.a ?? C.a) - x.b < 1.6)), hasta = x => sigue.has(x) ? (arriba[arriba.indexOf(x) + 1]?.a ?? C.a) + .3 : x.b;
  /** Pinta los textos en t y devuelve cuánto hay que oscurecer arriba y abajo para que se lean. */
  return function pinta(t) {
    let ar = 0, ab = 0; const gol = tx.filter(x => x.est === 'golpe'); if (gol.length) ab = SOMBRA.abajo.golpe * suave((t - gol[0].a + .12) / .25) * (1 - suave((t - gol.at(-1).b) / .08));
    for (const x of tx) {
      const on = t >= x.a - .001 && t < x.b - .001, f = suave((t - x.a) / .3) * (1 - suave((t - (x.sitio === 'arriba' ? hasta(x) : x.b) + .06) / .2)), k = x.est === 'golpe' ? 0 : SOMBRA[x.sitio][x.est] || 0; if (x.sitio === 'arriba') ar = Math.max(ar, k * f); else ab = Math.max(ab, k * f);
      x.d.style.visibility = on ? 'visible' : 'hidden'; if (!on) continue; const fuera = entra((t - x.b + .13) / .13, 2);
      x.sp.forEach((e, i) => { if (x.est === 'golpe') e.style.transform = `scale(${1.20 - .20 * muelle(t - x.a + .012, 34, .60)})`; else e.style.transform = `translateY(${(1 - sale((t - x.a - i * .07) / .36, 4)) * 118 - fuera * 122}%)`; });
    }
    const f = suave((t - C.a) / .4); ar = Math.max(ar, .55 * f); if (!C.alto) ab = Math.max(ab, .84 * suave((t - C.cta + .1) / .4));
    cie.style.visibility = t >= C.a - .001 ? 'visible' : 'hidden'; cie.style.transform = `scale(${1 + .018 * Math.min(1, Math.max(0, (t - C.a) / 3.6))})`;   // nunca se congela
    for (const [e, a] of orden) e.style.transform = `translateY(${(1 - sale((t - a) / .40, 4)) * 118}%)`; if (p) p.style.opacity = suave((t - C.cta - .2) / .3); return [ar, ab];
  };
}
