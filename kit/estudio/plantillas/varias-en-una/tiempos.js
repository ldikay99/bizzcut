// Todos los tiempos salen de cuántas cosas hay y de lo que tarda en leerse cada frase. Un segundo de más se pide con `dura` en pieza.json.
import { lim } from './curvas.js';
export const FPS = 30, cuadro = t => Math.round(t * FPS) / FPS;
export const limpio = s => [s ?? ''].flat().join(' ').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
/** 0,3 s por palabra y nunca menos de uno. */
export const leer = s => { const n = limpio(s).split(' ').filter(Boolean).length; return n ? Math.max(1, n * .3) : 0; };
export function tiempos(D) {
  const n = D.cosas.length, S = D.solucion, sep = { 2: .5, 3: .4, 4: .325, 5: .28 }[n], K = { n }; K.quieta = lim(D.tiempos?.palabra ?? .367, .3, 1.2);
  K.golpes = D.cosas.map((_, i) => .27 + i * sep); K.baja = cuadro(Math.max(K.golpes[n - 1] + 1.18, leer(D.pregunta) + .05));
  K.paradas = D.cosas.map((_, i) => cuadro(K.baja + .28 + i * (K.quieta + .233))); K.salidas = K.paradas.map(t => t + K.quieta);
  K.lampara = cuadro(K.paradas[n - 1] + Math.max(.52, K.quieta + .1)); K.linea = K.lampara + .08; K.dibuja = cuadro(K.lampara + .68);
  const U = S.en_uso, dur = { dibuja: Math.max(4.2, leer(S.se_dibuja.texto) + 1.6), cerca: S.de_cerca ? Math.max(3, leer(S.de_cerca.texto) + .7, S.de_cerca.cambia ? 3.4 : 0) : 0, uso: U ? Math.max(1.7 * U.tomas.length, leer(U.texto) + .7) : 0, ventana: Math.max(2.5, leer(S.ventana.texto) + 1.3) };
  K.cerca = cuadro(K.dibuja + (S.se_dibuja.dura || dur.dibuja)); K.cerca2 = cuadro(K.cerca + (S.de_cerca?.dura || dur.cerca) * .5); K.uso = cuadro(K.cerca + (S.de_cerca?.dura || dur.cerca)); K.ventana = cuadro(K.uso + (U?.dura || dur.uso));
  K.tomas = (U?.tomas || []).map((_, i) => cuadro(K.uso + (K.ventana - K.uso) * i / U.tomas.length));
  K.plegar = cuadro(K.ventana + (S.ventana.dura || dur.ventana) - .38); K.mesa2 = K.plegar + .38; K.golpe2 = K.mesa2 + .42; K.lineas = K.golpe2 + .03; K.sube = K.golpe2 + .40; K.luces = K.golpe2 + .85;
  K.cierre = K.golpe2 + 1.2; K.cta = K.cierre + .4; K.dur = cuadro(K.cta + .46 + Math.max(2.5, leer(D.cierre.llamada) + .3, D.cierre.dura || 0));
  K.cortes = [K.dibuja, K.cerca, ...K.tomas, K.ventana, K.mesa2].filter((v, i, a) => a.indexOf(v) === i);
  return K;
}
