// Solo los textos, con fondo transparente: va encima de los fotogramas de Blender («etapas») y sirve para medir si todo cabe.
import { guion } from './guion.js';
import { crearTextos } from './textos.js';
const raiz = document.getElementById('v'), W = +raiz.dataset.width; window.__escala = W / 1080; window.__avisos = [];
const c = await (await fetch(raiz.dataset.pieza)).json(); await Promise.all(['600 20px Jakarta', '800 20px Jakarta'].map(f => document.fonts.load(f)));
const g = guion(c), e = document.getElementById('e'); e.style.transform = `scale(${W / 1080})`; const textos = crearTextos(document.getElementById('textos'), g, c.marca), som = document.getElementById('sombra');
function seek(t0) { const t = Math.floor(t0 * 30 + .01) / 30, [a, b] = textos(t); som.style.background = `linear-gradient(to bottom,rgba(0,0,0,${a * .85}) 0,rgba(0,0,0,${a * .62}) 26%,transparent 44%,transparent 56%,rgba(0,0,0,${b * .7}) 74%,rgba(0,0,0,${b * .85}) 100%)`; }
seek(0); (window.__timelines ||= {}).v = { seek, duration: () => g.dur };
