// Lo que recibe cada tipo de escena: coloca textos, objetos, fondo y cámara en píxeles del formato, y anota todo para poder medirlo.
import { THREE, X, Y, U, plato, grupo, brillo, motor, malla, material } from './tres.js';
import { compone, pinta, finEntrada, limpio } from './texto.js';
import { creaObjeto } from './objetos.js';
import { tarjeta, placa, placaUna } from './tarjeta.js';
import { ponFondo, gobo } from './fondos.js';
import { reparto } from './formato.js';
import { EN, rtl, voz, lado, unaSola } from './idioma.js';
import { logo, icono, imagen } from './recursos.js';
import { contraste, tintaSobre, mez, alfa, firme, tintaCon } from './color.js';
import * as tiempo from './tiempo.js';
import * as piezas from './piezas.js';
const { resorte, caida, limita, sale, suave, vaiven, temblor, mezcla, tramo } = tiempo;
export class Escenario {
  constructor(T, F, d, P, i) {
    T._foco = { value: new THREE.Vector3(...T.luz.dir).multiplyScalar(6) }; T._libres = { value: [0, 1, 2].map(() => new THREE.Vector4(-9e3, -9e3, 1, 1)) }; Object.assign(this, { T, F, d, P, i, W: F.W, H: F.H, dur: d.dur, textos: [], mov: [], golpes: [], llegadas: [], tarjetas: [], dibujos: [], ancho: F.W > F.H, vertical: F.H > 1700 });
    this.haz = ayudas; this.p = plato(T, { mapa: T.luz.gobo && gobo(T.luz.gobo) }); this.e = this.p.e; this.camara = d.camara || 'lado'; this.alto = 0; this.foco = [F.W / 2, F.H / 2]; this.luz = [F.W * .2, 0];
  }
  reparto(modo, k) { return reparto(this.F, modo, k); }
  /** Zona segura completa como caja. */
  get zona() { const [a, b, c, d] = this.F.zona; return { x: a, y: b, w: c - a, h: d - b }; }
  mueve(f) { this.mov.push(f); return this; }
  async fondo(o = {}) { if (o.suelo != null) o = { ...o, sep: Math.max(5.5, o.sep ?? this.T.fondo.sep) }; /* la curva del suelo queda detrás del objeto */ this.sep = (o.sep ?? this.T.fondo.sep) - (this.T.fondo.tipo === 'relieve' ? .7 : 0); if (o.suelo != null) this.alto = o.alto ?? 4.5; if (o.punto && this.T.luz.punto) o = { ...o, foco: o.punto }; if (this.T.fondo.disco && o.foco && o.radio) for (const q of this.textos) { const dx = Math.max(q.x - o.foco[0], 0, o.foco[0] - q.x - q.w), dy = Math.max(q.y - o.foco[1], 0, o.foco[1] - q.y - q.h), l = Math.hypot(dx, dy) - (this.vertical ? 24 : this.T.tono === 'noche' ? 110 : 40); if (l > 0) o = { ...o, radio: Math.max(o.radio * .45, Math.min(o.radio, l)) }; } /* el disco no se mete debajo de las letras: les baja el contraste */ const f = await ponFondo(this.p, this.T, { i: this.i, ...o }); this.luz = f.luz; this.f = f; return f; }
  /** Texto plano y quieto sobre la escena, o en hoja o placas si el estilo lo pide. Devuelve la caja que ocupa. */
  titular(l, caja, { desde = .06, rol = 'titulo', clase = 'frase', ancla = 'arriba', alinea = this.T.texto.alinea, plano = false, entra = this.T.texto.entra, max, min, trazo, fondo, tinta, hasta = 99, giro = 0, ...o } = {}) {
    l = [].concat(l || []).filter(Boolean); if (this.i === 0 && this.d.tipo === 'gancho') desde -= .4; /* el primer cuadro ya se lee: es la portada */ if (!l.length) return { ...caja, h: 0, w: 0, y: caja.y + (ancla === 'abajo' ? caja.h : 0), nada: true };
    const { T, F } = this, m = min ?? (l.length === 1 && unaSola(limpio(l[0].t ?? l[0])) && clase === 'frase' && rol === 'titulo' ? Math.min(F.min.sola, 110) : F.min[clase] ?? 72), M = max ?? (rol === 'apoyo' ? 78 : this.ancho ? 190 : 200), hoja = T.texto.hoja && !plano && rol !== 'apoyo', pl = T.texto.placas && !plano, aire = hoja ? 46 : 0;
    const B = compone(T, l, { w: caja.w * (pl ? .92 : 1) - 2 * aire, h: caja.h - 1.6 * aire, max: M, min: m, rol, alinea, una: l.length === 1 && !!(EN.lee || EN.corrida) && unaSola(limpio(l[0].t ?? l[0])), ...(pl ? { inter: 1.62, modo: 'parejo' } : {}), ...o }), w = B.w + 2 * aire, h = B.h + 1.7 * aire, x = alinea === 'centro' ? caja.x + (caja.w - w) / 2 : lado(alinea) === 'der' ? caja.x + caja.w - w : caja.x, y = caja.y + (ancla === 'medio' ? (caja.h - h) / 2 : ancla === 'abajo' ? caja.h - h : 0);
    if (hoja) {
      const c = tarjeta(T, { w, h, color: fondo || T.color.papel, tinta }); c.texto(l, { x: aire, y: aire * .9, w: B.w + 6, h: B.h + 60, max: M, min: m, rol, alinea, clase, modo: o.modo || T.texto.modo, ...o }); c.textos[0].B = B; c.textos[0].x = aire; c.textos[0].y = aire * .85; this.cuelga(c, x + w / 2, y + h / 2, { desde, giro: giro || (this.i % 2 ? .018 : -.022), z: -.55 }); return { x, y, w, h, B };
    }
    if (pl) { let k = 0; B.lineas.forEach((q, j) => { const res = q.resalta, px = q.px, ax = px * .3, col = res ? T.color.principal : T.color.papel, lw = q.w - (res ? px * .34 : 0) + 2 * ax, alto = px * B.cap + px * .74, cx = lado('izq') === 'der' ? x + q.x + q.w - lw / 2 : x + q.x + lw / 2, cy = y + q.y - px * B.cap / 2 + px * .02; const c = tarjeta(T, { w: lw, h: alto, color: col, tinta: res ? T.color.sobre_principal : T.color.tinta, radio: px * .16, grosor: .5 }), txt = q.runs.map(r => (r.c === 'acento' ? `*${r.t}*` : r.t)).join(''); c.texto(txt, { x: ax, y: px * .37, w: rtl() ? lw - 2 * ax + 4 : lw, h: alto * 2, max: px, min: Math.min(m, px), rol, clase, alinea: 'izq' }); this.cuelga(c, cx, cy, { desde: desde + k++ * T.ritmo.paso, z: 0 }); }); return { x, y: y - B.px * .3, w, h: h + B.px * .5, B }; }
    const it = { capa: 'plano', B, x, y, desde, hasta, entra, clase, fondo, tinta, trazo: trazo && T.texto.trazo, fin: desde + finEntrada(B, entra), w: B.w, h: B.h }; this.textos.push(it); if (T._libres) { const q = T._libres.value[this.textos.length % 3]; q.set(x + B.w / 2, y + B.h / 2, B.w / 2 - 20, B.h / 2); } return { x, y, w: B.w, h: B.h, B, it };
  }
  /** Dibujo plano en la capa de textos: f(ctx, t). caja = para medir encimados (opcional). */
  dibuja(f, caja, que = 'dibujo') { this.dibujos.push({ f, caja, que }); }
  /** Cuelga una tarjeta con su centro en (px, py). entra: 'pega' (llega de frente), 'cae', 'sube', 'lado', 'gira', 'nada'. */
  cuelga(c, px, py, { desde = 0, entra = 'pega', z = 0, giro = 0, escala = 1, ry = 0, rx = 0, sentido = 1, vive = 0 } = {}) {
    this.tarjetas.push(c); if (entra !== 'nada') this.llegadas.push([desde, desde + this.T.ritmo.entra]); const k = (30 - z) / 30, g = grupo(c.g); g.position.set(X(px) * k, Y(py) * k, z); this.e.add(g); const R = this.T.ritmo, x0 = g.position.x, y0 = g.position.y, n = this.tarjetas.length;
    const pone = t => { const q = t - desde, r = entra === 'nada' ? 1 : resorte(q, R.entra, R.rebote), v = entra === 'nada' || q > 0; g.visible = v; g.rotation.set(rx, ry, giro); g.scale.setScalar(escala * k); g.position.set(x0, y0, z);
      if (entra === 'pega') { g.position.z = z + (1 - r) * 5; g.rotation.x = rx + (1 - r) * .5; } if (entra === 'cae') { const h = caida(q, R.entra * .72, .05); g.position.y = y0 + h.alto * 13; g.rotation.z = giro + h.alto * .16 * sentido; } if (entra === 'sube') { g.position.y = y0 - (1 - r) * 12; g.rotation.x = rx - (1 - r) * .5; } if (entra === 'lado') { g.position.x = x0 + (1 - r) * 12 * sentido; g.rotation.z = giro - (1 - r) * .14 * sentido; } if (entra === 'gira') { g.rotation.y = ry + (1 - r) * Math.PI * .95 * sentido; g.scale.setScalar(escala * k * mezcla(.7, 1, limita(r))); }
      if (vive) { g.position.y += vaiven(t, n, .8) * .06 * vive; g.rotation.y += vaiven(t, n + 2, .7) * .035 * vive; } }; this.mueve(pone); c.grupo = g; c.desde = desde; g.userData.nombre = 'tarjeta'; return g;
  }
  /** Pone un objeto dentro de una caja en píxeles. `suelo`: se apoya en la base de la caja. */
  async objeto(o, caja, { desde = 0, entra, z = 0, suelo = false, llena = 1, giro, vive = 1, escala = 1, fijo = false } = {}) {
    const q = o?.g ? o : await creaObjeto(this.T, o, this.P), k = Math.min(caja.w / U / q.w, caja.h / U / q.h) * llena * escala, g = grupo(q.g), G = grupo(g), h = q.h * k; g.scale.setScalar(k); const cx = X(caja.x + caja.w / 2), cy = suelo ? Y(caja.y + caja.h) + (q.base ?? q.h / 2) * k : Y(caja.y + caja.h / 2) + ((q.base ?? q.h / 2) - q.h / 2) * k * 1, a = giro ?? q.giro ?? 0, R = this.T.ritmo; if (!suelo && this.sep) z = Math.max(z, q.w * k / 2 * Math.sin(Math.min(1.2, Math.abs(a) + .16)) + .45 - this.sep); /* girado, que no se meta en la pared */ G.position.set(cx, cy, z); this.e.add(G); q.tarjetas?.forEach(c => { c.desde = desde; this.tarjetas.push(c); });
    entra ||= suelo ? 'cae' : { violeta: 'sube', contraluz: 'gira', ventana: 'cae', punto: 'sube', brasa: 'emerge', fucsia: 'gira', papel: 'lado' }[this.T.id] || 'sube'; if (q.tipo === 'letrero' && entra !== 'nada') entra = 'cae'; if (entra === 'cae') this.golpes.push({ t: desde + R.entra * .72, f: suelo ? .1 : .05 }); if (entra !== 'nada') this.llegadas.push([desde, desde + R.entra * 1.3]); const n = this.mov.length;
    this.mueve(t => { const s = t - desde, r = entra === 'nada' ? 1 : resorte(s, R.entra * 1.25, R.rebote), av = fijo ? 0 : (limita(t / this.dur, -.2, 1.2) - .5) * .3 * vive; G.visible = entra === 'nada' || s > -.001; G.position.set(cx, cy, z); g.rotation.set(suelo || fijo ? 0 : (q.cabeceo || 0), a + av, 0); g.scale.setScalar(k); q.anima?.(s, q.tipo === 'calendario' ? .75 : 0);
      if (entra === 'cae') { const c = caida(s, R.entra * .72, suelo ? .06 : .03); G.position.y = cy + c.alto * (this.H / U * .8); g.scale.set(k * (1 + c.aplasta * .5), k * (1 - c.aplasta), k * (1 + c.aplasta * .5)); if (suelo) G.position.y -= c.aplasta * h * .5; g.rotation.z = c.alto * .12; }
      if (entra === 'sube') { G.position.y = cy - (1 - r) * (this.H / U * .75); g.rotation.y += (1 - r) * .9; } if (entra === 'gira') { g.rotation.y += (1 - r) * 2.6; g.scale.setScalar(k * mezcla(.35, 1, limita(r, 0, 1.2))); } if (entra === 'emerge') { G.position.z = z - (1 - sale(limita(s / 1))) * 6; g.rotation.y -= (1 - sale(limita(s / 1.1))) * .6; } if (entra === 'lado') { G.position.x = cx + (1 - r) * (this.W / U); g.rotation.z = -(1 - r) * .3; }
      if (vive && !suelo && !fijo && q.tipo !== 'letrero') { G.position.y += vaiven(t, n, .9) * .07; g.rotation.x += vaiven(t, n + 3, .7) * .03; } });
    q.grupo = G; q.caja = caja; G.userData.nombre = q.tipo; this.foco = [caja.x + caja.w / 2, caja.y + caja.h / 2]; return q;
  }
  /** Logo de la marca (o su nombre con icono, si aún no hay logo). Si no se lee sobre el fondo, va en una placa clara. */
  async logo(caja, { desde = .05, alinea = this.T.texto.alinea, fondo = this.T.color.fondo } = {}) {
    const { T, P } = this, c = T.color, fo = fondo; let w, h = caja.h, pintar; if (P.marca?.logo) { const l = await logo(P.marca.logo); w = h * l.prop; if (w > caja.w) { w = caja.w; h = w / l.prop; } const clara = l.pierde(1) <= l.pierde(lumF(c.oscuro)), chapa = l.pierde(lumF(fo)) > Math.max(.1, 1.7 * l.pierde(clara ? 1 : lumF(c.oscuro))); if (chapa) { h *= .72; w *= .72; } pintar = (x, X0, Y0) => { if (chapa) { x.fillStyle = clara ? '#ffffff' : c.oscuro; x.beginPath(); x.roundRect(X0 - h * .3, Y0 - h * .24, w + h * .6, h * 1.48, h * .3); x.fill(); } x.drawImage(l.img, ...l.rec, X0, Y0, w, h); }; }
    else { const q = P.marca?.icono || 'estrella', t = tintaSobre(c.principal, ['#ffffff', c.tinta]), i = await icono(q, t, 2.4, 256), B = compone(T, P.marca?.nombre || voz('Tu marca'), { w: caja.w - h * 1.3, h, max: h * .66, min: 40, rol: 'apoyo', modo: 'parejo', alinea: 'izq' }), tn = contraste(c.tinta, fo) > 4.5 ? c.tinta : tintaSobre(fo); w = h * 1.26 + B.w; pintar = (x, X0, Y0) => { const g = x.createLinearGradient(X0, Y0, X0 + h, Y0 + h); g.addColorStop(0, mez(c.principal, '#ffffff', .12)); g.addColorStop(1, c.principal); x.fillStyle = g; x.beginPath(); x.roundRect(X0, Y0, h, h, h * .28); x.fill(); x.drawImage(i, X0 + h * .18, Y0 + h * .18, h * .64, h * .64); pinta(x, B, X0 + h * 1.26, Y0 + (h - B.lineas[0].y) / 2, { entra: 'nada', fondo: fo === c.fondo ? undefined : fo, tinta: tn, sombra: false }); }; }
    const ap = P.marca?.logo && h < caja.h * .8 ? h * .3 : 0, x = alinea === 'centro' ? caja.x + (caja.w - w) / 2 : lado('izq') === 'der' ? caja.x + caja.w - w - ap : caja.x + ap, y = caja.y + ap * .8; this.dibuja((g, t) => { const k = sale(limita((t - desde) / .45)); if (k <= 0) return; g.save(); g.globalAlpha = limita(k * 1.6); g.translate(0, (1 - k) * 40); pintar(g, x, y); g.restore(); }, { x, y, w, h }, 'logo'); return { x, y, w, h, pintar };
  }
  /** Colores de una placa que se note sobre el fondo de la escena. */
  par(n = 'principal') { const c = this.T.color, k = contraste(c[n], c.fondo) < 1.25 && !this.T.material.vidrio ? 'papel' : n; const tinta = tintaCon(this.T, c[k], c['sobre_' + k]); return { color: firme(c[k], tinta, 4.9), tinta }; }
  encuadre(t) {
    const k = limita(t / this.dur, -.15, 1.15), s = suave(limita(k)), o = { x: 0, y: this.alto, zoom: 1, fx: (this.foco[0] - this.W / 2) / U, fy: (this.H / 2 - this.foco[1]) / U }, c = this.camara; if (c === 'acerca') o.zoom = 1 + .09 * k; else if (c === 'aleja') o.zoom = 1.1 - .1 * sale(limita(k)); else if (c === 'orbita') o.x = mezcla(-6, 6, s); else if (c === 'lado') o.x = mezcla(-1.5, 1.5, k); else if (c === 'sube') o.y += mezcla(-3, 2, s);
    if (c !== 'quieta') this.golpes.forEach(g => { const f = temblor(t - g.t, g.f); o.sy = (o.sy || 0) + f; o.zoom *= 1 + Math.abs(f) * .06; }); o.zoom = Math.max(1, o.zoom); return o;
  }
  coloca(t, br = 1) { this.mov.forEach(f => f(t)); this.f?.mueve(t, br); if (br !== this._br) { brillo(this.p, br); this._br = br; } }
  /** Si en t la capa de textos no cambia, una clave que dice cuáles se ven; si algo entra o sale, nada. */
  quieta(t) { let k = '|'; for (const i of this.textos) { if (t < i.desde || t > i.hasta) k += 0; else if (t > Math.max(i.fin + .35, i.desde + 1)) k += 1; else return ''; } for (const d of this.dibujos) { if (d.que !== 'logo' || t < 1) return ''; k += 'L'; } return k; }
  imprime(t) { this.tarjetas.forEach(c => c.pon?.(t - 0)); }
  capa(x, t, opts = {}) { this.dibujos.forEach(d => !d.encima && !opts.mascara && d.f(x, t)); this.textos.forEach(i => { if (t >= i.desde && t <= i.hasta) if (i.pinta) i.pinta(x, t); else pinta(x, i.B, i.x, i.y, { t: t - i.desde, entra: i.entra, fondo: i.fondo, tinta: i.tinta, luz: this.luz, trazo: i.trazo, cursor: true, ...opts }); }); this.dibujos.forEach(d => d.encima && d.f(x, t)); }
}
import { lum as lumF } from './color.js';
/** Lo que recibe una escena `propia`, además del escenario. */
export const ayudas = { ...piezas, THREE, ...tiempo, compone, pinta, tarjeta, placa, placaUna, creaObjeto, material, malla, grupo, icono, imagen, X, Y, U, contraste, tintaSobre, mez, alfa, motor, tramo };
export { creaObjeto, tarjeta, placa, icono, imagen, compone, pinta, limpio, finEntrada };
