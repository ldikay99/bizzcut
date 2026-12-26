// PIEZA: junta los datos, el look y la película y cumple el acuerdo window.pieza del estudio.
//   ?pieza=ruta/pieza.json  ?estilo=A|C  ?formato=9x16|4x5|1x1|16x9  ?escala=0.5     (para medir: ?patron=48 fotografía como el video de origen)
import { V, empieza, lienzo as nuevo } from './plano.js';
import { paleta } from './marca.js';
import { lee } from './datos.js';
import { prepara, CAL } from './foto.js';
import * as O from './objetos.js';
import * as M from './mundo.js';
import { pelicula } from './pelicula.js';
import { revisa } from './revisa.js';
import { logo } from '/kit/estudio/escena/recursos.js';
import { leePieza, letrasListas, letraPedida, claseDe, soloProbada } from '/kit/estudio/escena/datos.js';

const P = new URLSearchParams(location.search), { P: J, base: dir } = await leePieza(); // ya en el idioma pedido
const look = String(P.get('estilo') || J.estilo || 'A').toUpperCase(); if (!['A', 'C'].includes(look)) throw new Error(`No existe el estilo «${look}». Los que hay: A y C.`);
// el mundo mide 1080×1920; cada formato mira un trozo. En los anchos sobra fondo a los lados y la columna queda al centro.
const FORMATOS = { '9x16': [1080, 1920, 0, 0, 1080], '4x5': [1080, 1350, 0, 184, 1080], '1x1': [1080, 1080, -108, 196, 1296], '16x9': [1920, 1080, -612, 196, 2304] }, formato = P.get('formato') || J.formato || '9x16', F = FORMATOS[formato]; if (!F) throw new Error(`No existe el formato «${formato}». Los que hay: ${Object.keys(FORMATOS).join(', ')}.`);
const escala = Math.min(2, Math.max(.1, +P.get('escala') || 1)), par = v => 2 * Math.round(v * escala / 2), ancho = par(F[0]), alto = par(F[1]); Object.assign(V, { x: F[2], y: F[3], w: F[4], h: F[4] * alto / ancho, E: ancho / F[4] });
CAL.patron = +P.get('patron') || 0; CAL.tope = +P.get('pasadas') || 0;

const ruta = s => (/^(data:|https?:|\/)/.test(s) ? s : new URL(s, dir).href), D = lee(J, look, ruta), avisos = [...D.avisos];
D.falta = (que, escena = 'todas') => { if (!avisos.some(a => a.que === que)) avisos.push({ nivel: 'error', escena, que }); };
const C = paleta(look, D.marca.colores[look]); empieza(C);
for (const [k, v] of Object.entries(D.marca.colores[look])) if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`«marca.colores.${look}.${k}» debe ser un color como #1A73E8.`);

// ---------- letras ----------
const KIT = { inter: ['explicador-tarjetas/fuentes/inter-var.woff2', { weight: '100 900' }], archivo: ['editorial-suizo/fuentes/archivo-var.woff2', { weight: '100 900', stretch: '62% 125%' }], 'instrument-serif': ['interfaz-ampliada/fuentes/instrument-serif-italic.woff2', { style: 'italic' }], anton: ['/kit/imagenes/fuentes/anton.woff2', {}] }, SUPLE = { titulo: look === 'C' ? 'archivo' : 'inter', cursiva: 'instrument-serif', golpe: 'anton' };
const LISTAS = {};
async function letras() { for (const papel of look === 'A' ? ['titulo', 'cursiva', 'golpe'] : ['titulo']) { const NOM = papel[0].toUpperCase() + papel.slice(1), DE = { titulo: 'titulo', cursiva: 'acento', golpe: 'titulo' }[papel], CL = { titulo: 'sans', cursiva: 'serif', golpe: 'display' }[papel], pesos = papel === 'titulo' ? [500, 720, 800].map(peso => ({ peso })) : [{ peso: 400, ital: papel === 'cursiva' }]; if (papel !== 'golpe' && await letraPedida(DE, NOM, pesos)) { LISTAS[NOM] = { clase: claseDe(DE), pesos }; continue; } LISTAS[NOM] = { clase: CL, pesos, junta: papel === 'cursiva' }; const pide = D.tipografia[papel] || SUPLE[papel], pon = async n => { const k = KIT[n], url = k ? (k[0][0] === '/' ? k[0] : '/kit/estilos/' + k[0]) : ruta(n), f = new FontFace(papel[0].toUpperCase() + papel.slice(1), `url("${url}")`, k ? k[1] : papel === 'cursiva' ? { style: 'italic' } : papel === 'titulo' ? { weight: '100 900' } : {}); await f.load(); document.fonts.add(f); }; try { await pon(pide); } catch { D.falta(`No pude abrir la letra «${pide}» (tipografia.${look}.${papel}); salió la de fábrica.`); await pon(SUPLE[papel]); } } soloProbada(); await letrasListas(LISTAS); }
async function marca() { for (const k of ['logo', 'simbolo']) { const dada = J.marca?.[k] || k + '.svg'; try { const l = await logo(D.marca[k]); if (k === 'logo' && l.pierde(1) > .25) avisos.push({ nivel: 'aviso', escena: '16', que: `Parte del logo «${dada}» casi no se ve sobre el fondo claro del cierre. Usa la versión oscura.` }); } catch { D.falta(`Falta el archivo «${dada}» (marca.${k}).`, k === 'logo' ? '16' : '07'); D.marca[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><path d="M8 8h284v84H8zM8 8l284 84M292 8L8 92" fill="none" stroke="#c00" stroke-width="10"/></svg>'); } } }

const lienzo = nuevo(ancho, alto); lienzo.id = 'pieza'; document.body.append(lienzo); let peli, listo;
const abre = () => listo ||= (async () => {
  await letras(); await marca(); prepara(); O.prepara({ C, D, look }); M.prepara(C); const L = await import(look === 'A' ? '../looks/a.js' : '../looks/c.js'), ctx = { C, D };
  peli = pelicula({ lienzo, escenas: L.escenas(ctx), tiempos: D.tiempos, cortes: L.cortes, fondo: L.fondo(C), luz: L.luz?.(ctx), bola: L.bola?.(ctx), alArmar: (id, g) => { D.grupo = g; D.escena = id; } }); peli.contexto = lienzo.getContext('2d');
})();
window.pieza = {
  ancho, alto, fps: 30, dur: Math.round(D.dura * 30) / 30, lienzo, titulo: J.titulo, estilo: look, formato, listo: abre,
  async dibuja(t) { await abre(); await peli.dibuja(t); },
  escenas: Object.entries(D.tiempos).sort((a, b) => a[0] - b[0]).map(([id, e]) => ({ id, a: e.t[0], b: e.t[1], nota: e.nota, textos: e.textos })),
  async revisa() { await abre(); return revisa({ peli, D, previos: () => avisos }); }, calibra: CAL,
};
// abierta en un navegador, sin exportador: se reproduce sola en vueltas
if (P.has('ver')) { await abre(); const t0 = performance.now(), sigue = async () => { await pieza.dibuja((performance.now() - t0) / 1000 % pieza.dur); requestAnimationFrame(sigue); }; sigue(); }
