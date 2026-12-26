// Ráfaga de fotos con una palabra fija. A: televisor viejo, con destello y colores corridos en cada cambio. B: limpio, corte seco y un empujón de cámara.
import { hoja, une, viste, golpe, imagen } from '../efectos/cuadro.js'; import { filtroTele } from '../efectos/televisor.js'; import { limita, sale, mezcla } from '../tiempo.js';
export default {
  async crea(e, comp) {
    const { d, W, H } = e, z = e.zona, v = e.vertical, an = e.ancho, fs = d.datos.fotos, ims = await Promise.all(fs.map(f => imagen(f.imagen))), n = ims.length, tele = comp === 'A', c = viste(e, { fondo: '#1b161c', fondo2: '#6a6166', tinta: tele ? '#efe7cf' : '#ffffff' }), pal = d.textos.titular, junto = !d.datos.por_foto; void c;
    const ini = e.antes, fin = ini + e.dur, paso = (fin - ini) / n, cual = t => limita(Math.floor((t - ini) / paso + 1e-6), 0, n - 1), lu = ['arriba', 'medio', 'abajo'].indexOf(d.datos.lugar || 'medio'), medio = v ? 880 : H / 2, AL = lu === 1 ? (v ? 660 : z.h) : z.h * .44, CY = lu === 1 ? medio : lu ? z.y + z.h - AL / 2 : z.y + AL / 2, F = hoja(), S = hoja();
    // la palabra: siempre en el mismo sitio y del mismo tamaño
    const caja = { x: v ? 80 : z.x, y: lu === 1 && !v ? z.y : CY - AL / 2, w: v ? 840 : z.w, h: AL }, op = { ancla: 'medio', entra: 'nada', desde: -1, modo: 'parejo', max: v ? 226 : an ? 240 : 190 }; let B = { x: caja.x, y: CY - 120, w: caja.w, h: 240 };
    if (pal.length) { if (junto) B = e.titular(pal, caja, op); else { const pp = pal.map((p, i) => e.titular([p], caja, { ...op, clase: 'golpe', desde: i ? ini + paso * n / pal.length * i : -1, hasta: i === pal.length - 1 ? 99 : ini + paso * n / pal.length * (i + 1) - .001 })), w = Math.max(...pp.map(q => q.w)), h = Math.max(...pp.map(q => q.h)); B = { x: caja.x + (caja.w - w) / 2, y: CY - h / 2, w, h }; } }
    // sombra suave y ancha detrás de la palabra, medida para la foto más clara
    const sombra = pal.length ? 1 : 0; { const x = S.limpia(), rx = B.w * .5 + 260, ry = B.h * .5 + 220; if (sombra) { x.translate(B.x + B.w / 2, B.y + B.h / 2); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, 'rgba(8,5,9,.74)'); g.addColorStop(.45, 'rgba(8,5,9,.66)'); g.addColorStop(1, 'rgba(8,5,9,0)'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); } S.lista(); }
    let puesta = -1; const pone = (i, k) => { const cl = i + '|' + k.toFixed(4); if (cl === puesta) return; puesta = cl; const x = F.limpia(), im = ims[i], f = fs[i], q = Math.max(W / im.width, H / im.height) * (f.zoom || 1) * (1 + (tele ? .05 : .07) * k), a = im.width * q, b = im.height * q; x.imageSmoothingQuality = 'high'; x.drawImage(im, limita(W / 2 - (f.x ?? .5) * a, W - a, 0), limita(H / 2 - (f.y ?? .5) * b, H - b, 0), a, b); F.lista(); };
    const toque = t => { const i = cual(t), a = ini + i * paso; return { g: golpe(t, a, i ? .1 : .16), i, k: limita((t - a) / paso) }; };
    e.efecto = (t, o) => { const { g, i, k } = toque(t), emp = tele ? 0 : (1 - sale(limita(k * paso / .16))) * .05; pone(i, k + emp * 10); return une({ F: F.t, G: S.t, croma: tele ? 0 : g * 5, destello: tele ? 0 : g * (i ? .1 : .5), t }, o.destino); };
    if (tele) e.filtro = filtroTele(e, t => { const { g, i } = toque(t); return { destello: g * (i ? .22 : .4), croma: g * (i ? 9 : 18) }; });
    e.momento = ini + paso * (Math.floor(n / 2) + .7); void mezcla;
  },
};
