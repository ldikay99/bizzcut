// Fuego: un fósforo encendido es la única luz. A: arde junto a la frase. B: arde y se apaga, con humo; sirve para lo que se pierde o se acaba.
import { noche } from '../efectos/noche.js'; import { viste } from '../efectos/cuadro.js'; import { mezcla, tramo, suave, sale } from '../tiempo.js';
const cuantas = l => l.join(' ').split(/\s+/).length;
export default {
  async crea(e, comp) {
    const { d, W, H } = e, z = e.zona, an = e.ancho, v = e.vertical, x = d.textos, c = viste(e, { fondo: '#3a2109', fondo2: '#120a03', tinta: '#ffeccb', acento: '#ffc163' }); c.acento = '#ffb24a'; e.T.texto.gradiente = ['#d9a868', '#ffefcf']; e.T.texto.alinea = an ? 'izq' : 'centro';
    const P = an ? { x: W * .73, b: H * .80, e: 1.12 } : v ? { x: 540, b: 1570, e: 1.22 } : { x: W * .5, b: H * .86, e: .86 }, apaga = comp === 'B' ? +(d.datos.apaga ?? Math.max(1.05, .35 + .3 * cuantas(x.titular))) : 1e9, hT = an ? z.h : P.b - 586.5 * P.e * 1.12 - z.y;
    const caja = { x: z.x, y: z.y, w: an ? z.w * .56 : z.w, h: an ? z.h : hT }, M = v ? 190 : 170, rem = x.abajo.length;
    if (comp === 'B' && rem) { e.titular(x.titular, caja, { ancla: an ? 'medio' : 'arriba', max: M, hasta: e.antes + apaga - .02 }); e.titular(x.abajo, caja, { ancla: an ? 'medio' : 'arriba', max: M, desde: e.antes + apaga, entra: 'foco' }); } // al apagarse, el remate ocupa el lugar de la frase
    else { const t = e.titular(x.titular, { ...caja, h: caja.h * (rem ? an ? .54 : .7 : 1) }, { ancla: an ? rem ? 'abajo' : 'medio' : 'arriba', max: M }); if (rem) e.titular(x.abajo, { ...caja, y: t.y + t.h + 34, h: z.y + caja.h - t.y - t.h - 34 }, { desde: .4, rol: 'apoyo', clase: 'apoyo' }); }
    const sem = +(d.datos.semilla ?? 1 + e.i % 5), fuerza = t => { const s = t - e.antes, en = e.antes ? 1 : mezcla(.35, 1, sale(tramo(t, 0, .35))) + .16 * Math.exp(-(((t - .2) / .1) ** 2)); return en * (1 - .12 * suave(tramo(s, apaga - .7, apaga - .3))) * (1 - suave(tramo(s, apaga - .3, apaga)) ** 1.5); };
    e.efecto = (t, o) => noche(17.5 + t, fuerza(t), P, { sem, h: t - e.antes - apaga, k: o.destino }); e.momento = comp === 'B' ? e.antes + apaga + (e.dur - apaga) * .6 : undefined;
  },
};
