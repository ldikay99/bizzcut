// Gancho: la primera frase, enorme. A: texto y un objeto gigante cortado por el borde. B: palabras en placas que se clavan. C: carrusel de tarjetas.
import { THREE, X, Y } from '../tres.js';
import { resorte, mezcla } from '../tiempo.js';
import { voz } from '../idioma.js';
export default {
  async crea(e, comp) {
    const { d, T, F, W, H } = e, x = d.textos, o = d.datos.objeto || { tipo: 'icono', icono: e.P.marca?.icono || 'chat' };
    if (comp === 'B') {
      const z = e.zona, B = { x: z.x, y: z.y, w: e.ancho ? z.w * .6 : z.w, h: z.h * (e.ancho ? 1 : .66) }, n = x.titular.length, marca = l => /==|\*/.test(l), hay = x.titular.some(marca), con = e.ancho || F.H > F.W; await e.fondo({ sep: .6, foco: T.fondo.disco && con && !e.ancho ? [W * .68, H * .8] : undefined, punto: [B.x + B.w * .98, B.y + B.h * .72] });
      const ls = x.titular.map((l, i) => e.haz.placaUna(T, l.replace(/==|\*/g, ''), { px: e.ancho ? 190 : 220, min: F.min.frase, max: B.w, ...e.par(marca(l) || (!hay && i === n - 1) ? 'principal' : 'papel'), grosor: Math.max(.5, T.material.grosor), aire: .3, bisel: .1 })), alto = ls.reduce((a, c) => a + c.ph + 14, 0), k = Math.min(1, B.h / alto); let y = B.y + (B.h - alto * k) * (e.ancho ? .5 : n < 3 ? .55 : .25);
      ls.forEach((c, i) => { e.cuelga(c, B.x + c.pw * k / 2 + (i % 2 && !e.ancho ? Math.min(60, B.w - c.pw * k) : 0), y + c.ph * k / 2, { desde: (e.i ? .05 : -.3) + i * .16, entra: 'pega', escala: k, z: .3, ry: -.1, giro: T.fondo.tipo === 'relieve' ? 0 : [-.035, .02, -.018, .03][i % 4] }); e.golpes.push({ t: (e.i ? .05 : -.3) + i * .16 + .16, f: .05 }); y += (c.ph + 14) * k; });
      if (e.ancho || con && H - y > 260) await e.objeto(o, e.ancho ? { x: W * .6, y: H * .08, w: W * .38, h: H * .84 } : { x: W * .3, y: y + 60, w: W * .76, h: H * 1.03 - y - 60 }, { desde: .4, z: 1.2 }); return;
    }
    if (comp === 'C') {
      const l = d.datos.tarjetas?.length ? d.datos.tarjetas : [{ icono: 'chat', texto: voz('Hola') }, { icono: 'etiqueta', texto: voz('Precio') }, { icono: 'reloj', texto: voz('Hora') }], R = e.reparto('partido', T.texto.hoja && x.titular.length > 2 && !e.vertical && !e.ancho ? .72 : x.titular.length > 2 || !e.vertical && !e.ancho && !x.abajo.length ? .6 : .46), solo = !x.abajo.length && !e.ancho, /* sin remate, las tarjetas crecen y ocupan su lugar */ a = e.ancho ? R.objeto : { ...R.objeto, y: R.objeto.y - 20, h: solo ? e.zona.y + e.zona.h - R.objeto.y + 20 : R.objeto.h + 40 }, cx = a.x + a.w * (e.ancho ? .62 : .5), cy = a.y + a.h * (e.ancho ? .5 : .4); await e.fondo({ sep: Math.max(5, T.fondo.sep), foco: T.fondo.disco ? [cx, cy + 10] : undefined, radio: Math.min(a.w * .44, a.h * .5), punto: [F.zona[2] - 40, a.y + 30] }); e.titular(x.titular, R.texto, { ancla: e.ancho ? 'abajo' : 'arriba' }); e.titular(x.abajo, R.abajo, { desde: .55, ancla: e.ancho ? 'arriba' : 'medio', hojaPlana: true });
      const n = l.length * Math.ceil(8 / l.length), /* vueltas completas: dos iguales nunca quedan a los dos lados */ w = Math.min(a.w * (e.ancho ? .36 : solo ? .52 : .45), a.h * .8), h = w * .94, Rr = w / 100 * .5 / Math.tan(Math.PI / n) * 1.1, giro = new THREE.Group(), eje = new THREE.Group(); giro.add(eje); giro.position.set(X(cx), Y(cy), -Rr); giro.rotation.x = .24; e.e.add(giro);
      for (let i = 0; i < n; i++) { const c = await e.haz.ficha(T, l[i % l.length], w, h, { ...e.par((l.length % 2 ? i % l.length : i % 2) ? 'papel' : 'principal'), grosor: Math.max(.3, T.material.grosor), bisel: .09 }), an = i / n * Math.PI * 2, g = new THREE.Group(); c.adorno = i > 0; g.add(c.g); g.position.set(Math.sin(an) * Rr, 0, Math.cos(an) * Rr); g.rotation.y = an; eje.add(g); e.tarjetas.push(c); c.desde = 0; }
      e.mueve(t => { const v = resorte(t - .05, .8, .3); eje.rotation.y = mezcla(-Math.PI * 1.4, 0, v) + .1 - .085 * t /* sigue girando despacio: nunca se queda quieto */; giro.position.y = Y(cy) - (1 - v) * 3; }); return;
    }
    if (comp === 'D') {
      const R = e.reparto('texto-abajo', e.vertical ? .4 : .42), t = e.titular(x.titular, R.texto, { ancla: e.ancho ? 'medio' : 'abajo', trazo: true, max: 250 }), g = e.ancho ? { x: -W * .05, y: -H * .06, w: W * .56, h: H * 1.04 } : { x: W * .02, y: -H * .06, w: W * .96, h: t.y - 50 + H * .06 }; await e.fondo({ foco: T.fondo.disco ? [g.x + g.w / 2, g.y + g.h * .52] : undefined, radio: Math.min(W * .45, g.h * .46), punto: [Math.min(W - 80, g.x + g.w * .9), g.y + g.h * .8] }); await e.objeto(o, g, { desde: e.i ? .1 : -.2, entra: 'cae' }); return;
    }
    const v = F.H > F.W, g = e.ancho ? { x: W * .47, y: H * .05, w: W * .58, h: H * 1.02 } : { x: W * .1, y: H * .5, w: W * .98, h: H * .6 }, R = e.reparto('texto-arriba', v ? .46 : .5); const t = e.titular(x.titular, R.texto, { ancla: e.ancho ? 'medio' : 'arriba', trazo: true, max: e.ancho ? 220 : 250 }); if (!e.ancho && !t.nada) { const y = Math.max(t.y + t.h + 60, H * .36); g.h = H * 1.06 - y; g.y = y; }
    await e.fondo({ foco: T.fondo.disco ? [g.x + g.w * .46, g.y + g.h * .44] : undefined, radio: Math.min(W, H) * .42, punto: [g.x + g.w * .72, g.y + 30] }); await e.objeto(o, g, { desde: .1 });
  },
};
