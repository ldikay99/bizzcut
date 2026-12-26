// La página: cumple kit/estudio/CONTRATO.md. Con ?ver se reproduce en el navegador; ?ver&t=3.2 la deja quieta en ese segundo.
import { D, E, DUR, ESCENAS, FPS, aBase, C, aLineal, avisa, avisos, ruta, q } from './datos.js';
import { Motor } from './motor.js';
import { cargaLetras } from './letras.js';
import { cargaIconos, abreLogo } from './tarjetas.js';
import { Persona } from './persona.js';
import { arma } from './escenas.js';
import { revisaPieza } from './revisa.js';
import * as T from 'three';
const escala = +q.get('escala') || 1, par = v => Math.max(2, Math.round(v * escala / 2) * 2), ancho = par(1080), alto = par(1920), cv = document.createElement('canvas'), M = new Motor(cv, ancho, alto); document.body.append(cv);
if ((q.get('formato') || D.formato || '9x16') !== '9x16') avisa('error', 'pieza', 'Esta plantilla solo sale en 9x16.');
const img = async f => { const r = await fetch(new URL(f, import.meta.url)); if (!r.ok) throw new Error(`Falta ${f}, que viene en la plantilla: copia la carpeta completa.`); const b = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' }), t = M.textura(b); t.userData = { w: b.width }; M.ren.initTexture(t); return t; };
const letra = (n, f) => new FontFace(n, `url("${new URL(f, import.meta.url)}")`, { weight: '300 800' }).load().then(x => document.fonts.add(x));
let K, P; const listo = (() => { let p; return () => p ||= (async () => {
  const iconos = [D.cliente.icono, 'visto', E.llamada.tarea?.icono || 'telefono', E.ia.chat?.icono || 'robot', E.cita.ficha?.icono || 'calendario', ...(E.cita.opciones || []).map(o => o.icono), ...[1, 2, 3, 4].map(i => E['lugar-' + i].dibujo?.icono)];
  const [sala, mesa, mascara, logo] = await Promise.all([img('sala/sala.webp'), img('sala/mesa.webp'), img('sala/mascara.webp'), abreLogo(D.marca), cargaLetras(), cargaIconos(iconos), letra('Pieza', 'letras/open-sans.woff2'), letra('Mano', '/kit/estilos/cuaderno-marcador/fuentes/caveat-var.woff2')]);
  { // la sala se dibujó con estos colores; si pieza.json trae otros, se cambia solo esa parte
    const de = { sofa: '#450d14', cojin: '#bfa98e', cortina: '#75685a' }, u = M.mFondo.uniforms, razon = k => { const a = aLineal(C[k]), b = aLineal(de[k]); return new T.Vector3(...a.map((v, i) => Math.min(5, v / b[i]))); }, otro = k => C[k].toLowerCase() !== de[k]; u.mk.value = mascara; if (otro('sofa')) { const a = aLineal(C.sofa), r = aLineal(de.sofa)[0]; u.cSofa.value.set(a[0] / r, a[1] / r * .82, a[2] / r * .66); } if (otro('cortina')) u.cCor.value = razon('cortina'); if (otro('cojin')) u.cCoj.value = razon('cojin'); u.tinte.value = ['sofa', 'cojin', 'cortina'].some(otro) ? 1 : 0; }
  K = await new Persona(M, D.persona, { ruta, avisa }).abre(); await K.pide(0, 0); const sola = K.tarjeta && await img('sala/sola.webp'); // sin la sombra de quien se sienta
  P = arma({ motor: M, capa: K, sala: sola || sala, mesa, logo, marcoSala: [-1.05, -.80, 2.10, 2.90], salaPx: (sola || sala).userData.w / 2.10 });
})(); })();
const CAL = escala > .8 ? [36, 6] : escala > .3 ? [24, 5] : [16, 4]; // pasadas por cuadro: máximo y mínimo
async function dibuja(t, { tope = CAL[0], piso = CAL[1], obt = .5, mira } = {}) { await listo(); t = Math.min(Math.max(0, t), DUR - 1e-3); const b = aBase(t); await K.pide(t, b); M.dibuja(b, x => { const S = P.pon(x); mira?.(S, x); return S; }, { tope, piso, obt, fps: FPS }); }
window.pieza = { ancho, alto, fps: FPS, dur: DUR, lienzo: cv, listo, dibuja, escenas: ESCENAS.map(({ base, ...e }) => e), revisa: async () => { await listo(); return [...avisos, ...await revisaPieza({ P, K, M, dibuja, ancho, alto, avisos })]; } };
if (q.has('ver')) { await listo(); const t0 = performance.now(), fijo = q.get('t'); for (;;) { await dibuja(fijo != null ? +fijo : (performance.now() - t0) / 1000 % DUR, fijo != null ? {} : { tope: 6, piso: 2 }); if (fijo != null) break; await new Promise(requestAnimationFrame); } }
