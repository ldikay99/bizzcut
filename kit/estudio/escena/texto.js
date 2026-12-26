// Texto: varias líneas, pesos y letras en una misma frase, ajuste al ancho, resaltados y entradas. Plano, de frente y quieto al leerse.
//   *palabra*    acento del estilo (cursiva, color o ancho)      ==palabra==  resaltado (marcador, rótulo o placa)      ~palabra~  más suave
import { limita, tramo, sale, resorte, suave } from './tiempo.js';
import { mez, alfa, contraste, legibleEn } from './color.js';
import { EN, rtl, lado, mayus, letras, palabras as trozos, pegado, deshace, MIRA } from './idioma.js';
const mide = document.createElement('canvas').getContext('2d');
export function analiza(s) {
  const r = [], re = /==([^=]+)==|\*([^*]+)\*|~([^~]+)~|([^=*~]+|[=*~])/g; let m;
  s = String(s).replace(/([*~])==([^=]+)==\1/g, '==$1$2$1=='); while ((m = re.exec(s))) { const t = m[1] ?? m[2] ?? m[3] ?? m[4]; if (m[1] != null) r.push({ t: t.replace(/[*~]/g, ''), c: 'resalte', ac: /\*[^*]+\*/.test(t) }); else r.push({ t, c: m[2] != null ? 'acento' : m[3] != null ? 'suave' : 'normal' }); }
  return r;
}
export const limpio = s => analiza(s).map(r => r.t).join('');
/** Pone en el contexto la letra de un rol y una clase; devuelve su definición. */
export function letra(ctx, T, rol, clase, px) {
  const b = T.letra[rol] || T.letra.titulo, L = clase === 'acento' && rol !== 'cifra' ? { ...T.letra.acento, inter: b.inter } : clase === 'suave' ? { ...b, peso: Math.max(400, b.peso - 250) } : b, q = px * (EN.original || EN.escritura === 'Latn' ? L.escala || 1 : 1) /* la escala compensa a la cursiva latina */, esp = (L.esp || 0) * EN.junta;
  ctx.font = `${L.ital || 'normal'} ${L.peso} ${q}px "${L.fam}"`; ctx.fontStretch = L.ancho || 'normal'; ctx.letterSpacing = esp * q + 'px'; ctx.fontKerning = 'normal'; if (rtl()) { ctx.direction = 'rtl'; if (ctx.textAlign === 'start') ctx.textAlign = 'left'; } return { ...L, esp, px: q };
}
const pone = (L, s) => (L.mayus ? mayus(s) : s);
const caps = {}; const capAlta = (T, rol) => caps[T.id + rol] ??= (letra(mide, T, rol, 'normal', 1000), mide.measureText(EN.muestra || 'H').actualBoundingBoxAscent / 1000);
const DER = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
const PAD = .17; // aire a cada lado de un resaltado, en em
function mideLinea(T, rol, runs, px) {
  let x = 0; const out = runs.map((r, i) => { const L = letra(mide, T, rol, r.ac ? 'acento' : r.c, px), s = pone(L, r.t), w = mide.measureText(s).width - (L.esp || 0) * L.px, caja = r.c === 'resalte'; if (caja && i) x += px * .02; const o = { ...r, s, x: x + (caja ? PAD * px : 0), w, L }; x += w + (caja ? 2 * PAD * px : 0) + (i < runs.length - 1 ? (L.esp || 0) * L.px : 0); return o; });
  if (rtl()) out.forEach(o => { o.x = x - o.x - o.w; }); return { runs: out, w: x };
}
const palabras = runs => runs.flatMap(r => (r.c === 'resalte' ? [{ ...r }] : trozos(r.t).map(t => ({ t, c: r.c })))); // un resaltado no se parte
/** Lo que no se separa al cambiar de renglón va junto: en español, cada palabra por su lado; en otro idioma, el signo con su palabra. */
const grupos = ws => ws.reduce((g, p, i) => { if (!EN.original && i && pegado(ws[i - 1].t, p.t)) g.at(-1).push(p); else g.push([p]); return g; }, []);
const junta = ws => { const r = []; ws.forEach(w => { const u = r.at(-1); if (u && u.c === w.c && u.c !== 'resalte') u.t += w.t; else r.push({ ...w }); }); if (r.length) { r[0].t = r[0].t.trimStart(); r.at(-1).t = r.at(-1).t.trimEnd(); } return r; };
/** Parte una línea en trozos que quepan, equilibrando los largos (sin viudas). */
function parte(T, rol, runs, px, w) {
  let ws = palabras(runs); if (EN.lee) ws = ws.flatMap(p => (p.c !== 'resalte' && mideLinea(T, rol, [p], px).w > w ? deshace(p.t).map(t => ({ t, c: p.c })) : [p])); if (mideLinea(T, rol, junta(ws), px).w <= w || ws.length < 2) return [junta(ws)];
  const G = grupos(ws), arma = tope => { const l = [[]]; G.forEach(p => { const u = l.at(-1); if (u.length && mideLinea(T, rol, junta([...u, ...p]), px).w > tope) l.push([...p]); else u.push(...p); }); return l; };
  const n = arma(w).length; let a = w * .4, b = w; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (arma(m).length > n) a = m; else b = m; } return arma(b).map(junta);
}
/** Compone un bloque dentro de w×h. Devuelve líneas con posición, tamaño y lo que mide; `cabe` es falso si no llegó al mínimo. */
export function compone(T, lineas, { w, h, max = 220, min = 72, rol = 'titulo', modo = T.texto.modo, alinea = T.texto.alinea, inter, una = false } = {}) {
  const L0 = [].concat(lineas).filter(s => s != null && s !== '').map(l => (typeof l === 'string' ? { runs: analiza(l), k: 1 } : { runs: analiza(l.t), k: l.tam === 'chico' ? .62 : l.tam === 'grande' ? 1.5 : 1 })), cap = capAlta(T, rol), IL = inter || T.letra[rol]?.inter || 1.06;
  const pasoL = (px, l, sig) => px * (Math.max(cap + .27, IL * (cap / .72)) + (EN.aire || 0)) + (l.some(r => r.c === 'resalte') || sig?.some(r => r.c === 'resalte') ? px * .2 : 0);
  const prueba = px => {
    const ls = L0.flatMap(({ runs, k }) => (una ? [runs] : parte(T, rol, runs, px * k, w)).map(r => ({ r, px: px * k }))); let base = ls.map(({ r, px }) => ({ px, ...mideLinea(T, rol, r, px), r }));
    if (modo === 'bloque' && base.length > 1) base = base.map(l => { const q = Math.min(l.px * Math.min(w / l.w, 1.75), max); return { ...mideLinea(T, rol, l.r, q), px: q, r: l.r }; });
    let y = 0; base.forEach((l, i) => { const a = base[i - 1]; y += i ? (a.px === l.px ? pasoL(l.px, a.r, l.r) : l.px * cap + a.px * .27 + (l.r.some(r => r.c === 'resalte') || a.r.some(r => r.c === 'resalte') ? Math.min(a.px, l.px) * .2 : 0) + ((EN.original ? /[ÁÉÍÓÚÑ]/.test(l.runs.map(r => r.s).join('')) : EN.aire || /\p{Lu}\p{M}/u.test(l.runs.map(r => r.s).join('').normalize('NFD'))) ? l.px * (.1 + (EN.aire || 0)) : 0)) : l.px * cap; l.y = y; });
    const u = base.at(-1), cola = EN.original ? (/[gjpqyç,;¿¡]/.test(u.runs.map(r => r.s).join('')) ? .2 : .02) : .2 + (EN.aire || 0) / 2; return { lineas: base, w: Math.max(...base.map(l => l.w)), h: y + u.px * cola, px: Math.min(...base.map(l => l.px)) };
  };
  if (!L0.length) return { lineas: [], w: 0, h: 0, px: max, cabe: true, T, rol };
  const sola = q => q.lineas.length > L0.length && q.lineas.some(l => l.runs.map(u => u.s).join('').length < (EN.lee || EN.corrida ? 2 : 4)), busca = vale => { let a = 12, b = max, r = prueba(max); if (vale(r)) return r; for (let i = 0; i < 14; i++) { const m = (a + b) / 2, q = prueba(m); if (vale(q)) { a = m; r = q; } else b = m; } return vale(r) ? r : prueba(a); }, cabe = q => q.h <= h + 1 && q.w <= w + 1;
  let r = busca(cabe); if (sola(r)) { const q = busca(p => cabe(p) && !sola(p)); if (q.px >= Math.max(min, r.px * .68)) r = q; } // mejor un poco más chica que con «Te» o «y» sola en un renglón
  const al = lado(alinea); r.lineas.forEach(l => { l.x = al === 'centro' ? (r.w - l.w) / 2 : al === 'der' ? r.w - l.w : 0; l.resalta = l.r.some(q => q.c === 'resalte'); });
  if (MIRA.on && w < 5e3) { const q = r.lineas.map(l => ({ n: l.runs.reduce((a, u) => a + u.s.length, 0), w: l.w / l.px })), n = q.reduce((a, l) => a + l.n, 0); MIRA.medidas.push({ s: L0.map(l => l.runs.map(u => u.t).join('')).join(' '), w, h, px: r.px, min, max, ancho: q.reduce((a, l) => a + l.w, 0) / (n || 1), paso: pasoL(1, [], []), hay: r.lineas.length }); }
  return { ...r, cabe: r.px >= min - .5, min, T, rol, cap };
}
const redondo = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2)); };
/** Colores de cada clase según el fondo sobre el que va el bloque. */
export function tintas(T, fondo, tinta) {
  const c = T.color; if (!fondo || fondo === c.fondo) return { normal: c.tinta, acento: c.letraAcento, suave: mez(c.tinta, c.fondo, .22) };
  const t = tinta || c.tinta, p = c.principal, a = !T.fondo.brasa && p !== fondo && contraste(p, fondo) > 3.6 ? legibleEn(p, [fondo], T.luz.gobo ? 5.5 : 4.9) /* el mismo color, apenas más hondo: la luz de la escena siempre le quita algo */ : (T.fondo.brasa ? [c.letraAcento, c.acento] : [c.principal, c.letraAcento, c.acento, c.tercero]).find(q => q !== fondo && contraste(q, fondo) >= 4.6); return { normal: t, acento: a || t, suave: mez(t, fondo, .2) };
}
/** Cuánto ha entrado una línea: { k: opacidad, dy, esc, corte (0..1 visible desde abajo), letras (0..1) }. */
function entrada(T, modo, t, i, n) {
  const p = T.ritmo.paso * i, q = t - p; if (modo === 'nada') return { k: 1, dy: 0, esc: 1, ver: 1 };
  if (modo === 'escribe') return { k: 1, dy: 0, esc: 1, ver: 1 };
  if (modo === 'golpe') { const k = limita(q / .1), r = resorte(q, .34, T.ritmo.rebote * .6); return { k, dy: 0, esc: 1.22 - .22 * r, ver: 1 }; }
  if (modo === 'foco') { const k = suave(limita(q / .34)); return { k, dy: (1 - sale(limita(q / .5))) * .1, esc: 1, ver: 1, luz: k }; }
  const k = sale(limita(q / .42)); return { k: limita(q / .05), dy: (1 - k) * 1.15, esc: 1, ver: 1, mascara: true };
}
/** Cuándo termina de entrar un bloque (segundos desde su inicio). */
export const finEntrada = (B, modo = B.T.texto.entra) => (modo === 'nada' ? 0 : modo === 'escribe' ? B.lineas.reduce((a, l) => a + l.runs.reduce((q, r) => q + r.s.length, 0), 0) / (B.vel || 26) : B.T.ritmo.paso * (B.lineas.length - 1) + ({ golpe: .2, foco: .34 }[modo] || .32));
/**
 * Pinta el bloque con su esquina en (x, y). Opciones: t (segundos desde que entra), entra, fondo, tinta, luz [x,y] en píxeles, soloMascara.
 */
export function pinta(ctx, B, x, y, { t = 9, entra = B.T.texto.entra, fondo, tinta, luz, mascara = false, sombra = true, cursor = false, trazo = false } = {}) {
  const { T } = B, C = tintas(T, fondo, tinta), c = T.color, hacia = luz ? Math.atan2(y + B.h / 2 - luz[1], x + B.w / 2 - luz[0]) : Math.PI / 3, dx = Math.cos(hacia), dy = Math.sin(hacia); let escritas = entra === 'escribe' ? Math.max(0, t) * (B.vel || 26) : 1e9;
  B.lineas.forEach((l, i) => {
    const e = entrada(T, entra, t, i); if (e.k <= 0 || t < 0) return; const lx = x + l.x, ly = y + l.y, px = l.px, alto = px * B.cap; ctx.save();
    if (e.mascara && t < 1) { ctx.beginPath(); ctx.rect(lx - px * .4, ly - alto - px * (.34 + (EN.aire || 0)), l.w + px * .8, alto + px * (.68 + 2 * (EN.aire || 0))); ctx.clip(); }
    ctx.globalAlpha = e.k; ctx.translate(0, e.dy * px); if (e.esc !== 1) { const ox = T.texto.alinea === 'centro' ? lx + l.w / 2 : rtl() ? lx + l.w : lx; ctx.translate(ox, ly - alto / 2); ctx.scale(e.esc, e.esc); ctx.translate(-ox, -(ly - alto / 2)); }
    l.runs.forEach(r => {
      const rx = lx + r.x, esCaja = r.c === 'resalte'; let color = C[r.c] || C.normal, s = r.s;
      if (esCaja) {
        const marca = T.texto.resalte === 'marcador', fc = marca ? c.acento : c.principal === fondo ? c.papel : c.principal, k = sale(limita((t - T.ritmo.paso * i - (marca ? .12 : 0)) / .3)); color = marca ? c.sobre_acento : c['sobre_' + (fc === c.papel ? 'papel' : 'principal')];
        const p = PAD * px, bw = (r.w + 2 * p) * (entra === 'nada' ? 1 : k), bx = rtl() ? rx + r.w + p - bw : rx - p, by = ly - alto - px * (marca ? .02 : .2), bh = alto + px * (marca ? .13 : .4);
        if (!mascara) { ctx.save(); if (!marca && T.id !== 'papel') { ctx.shadowColor = alfa(mez(c.fondo2, '#000000', .55), .38); ctx.shadowBlur = px * .16; ctx.shadowOffsetX = dx * px * .07; ctx.shadowOffsetY = dy * px * .09; } const g = ctx.createLinearGradient(bx, by, bx + dx * bw * .6, by + bh); g.addColorStop(0, mez(fc, '#ffffff', marca ? .04 : .1)); g.addColorStop(1, mez(fc, '#000000', marca ? .02 : .06)); ctx.fillStyle = g; if (marca) { ctx.beginPath(); ctx.moveTo(bx, by + bh * .1); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw * .995, by + bh); ctx.lineTo(bx + bw * .006, by + bh * .97); ctx.closePath(); } else redondo(ctx, bx, by, bw, bh, px * (T.id === 'papel' ? 0 : .16)); ctx.fill(); ctx.restore(); ctx.beginPath(); ctx.rect(bx, by - px, bw, bh + 2 * px); ctx.clip(); }
      }
      if (entra === 'escribe') { const n = Math.floor(limita(escritas, 0, s.length)); escritas -= s.length; s = EN.original ? s.slice(0, n) : letras(s).reduce((a, q) => (a.length + q.length <= n ? a + q : a), ''); }
      letra(ctx, T, B.rol, r.ac ? 'acento' : r.c, px); ctx.textBaseline = 'alphabetic'; let ax = rtl() && s !== r.s ? rx + r.w - ctx.measureText(s).width : rx; // lo que se escribe de derecha a izquierda crece hacia la izquierda
      if (rtl() && !DER.test(s)) { ctx.direction = 'ltr'; const z = s.trimEnd(); ax += ctx.measureText(s).width - ctx.measureText(z).width; s = z; } // una cuenta o un número dentro de una frase en árabe se escribe a su modo
      if (mascara) ctx.fillStyle = '#fff'; else {
        const par = T.texto.gradiente && !esCaja && !tinta ? (r.c === 'acento' ? [mez(c.acento, '#ffffff', .35), c.acento] : T.texto.gradiente) : [mez(color, '#ffffff', .1), color], g = ctx.createLinearGradient(rx + (dx > 0 ? 0 : r.w), ly - alto, rx + (dx > 0 ? r.w : 0) * Math.min(1, Math.abs(dx) + .3), ly + px * .1); g.addColorStop(0, par[0]); g.addColorStop(1, par[1]); ctx.fillStyle = g;
        if (sombra && !esCaja && (!fondo || fondo === c.fondo)) {
          if (T.texto.sombra === 'dura') { ctx.save(); ctx.fillStyle = alfa(mez(T.luz.colorSombra, c.fondo2, .25), T.tono === 'base' ? .85 : .0); ctx.shadowColor = 'transparent'; if (T.tono !== 'base') ctx.fillStyle = alfa(mez(c.fondo2, '#000000', .35), .8); ctx.filter = `blur(${px * .012}px)`; ctx.fillText(s, ax + px * .055, ly + px * .075); ctx.restore(); }
          else if (contraste(c.tinta, '#000000') > 8) { ctx.shadowColor = alfa(mez(c.fondo2, '#000000', .6), .55); ctx.shadowBlur = px * .2; ctx.shadowOffsetX = dx * px * .05; ctx.shadowOffsetY = dy * px * .07; }
          // letra oscura sobre pared clara: no lleva sombra propia; la pared se aclara debajo de la frase (ver `pared` en tres.js)
        }
      }
      ctx.fillText(s, ax, ly); ctx.shadowColor = 'transparent';
      if (cursor && entra === 'escribe' && s.length < r.s.length && s.length && !mascara) { ctx.fillStyle = c.acento; const w = ctx.measureText(s).width; ctx.fillRect(rtl() ? ax - px * .15 : rx + w + px * .06, ly - alto, px * .09, alto * 1.12); }
    }); ctx.restore();
  });
  if (trazo && !mascara && t > .3) { const u = B.lineas.at(-1), k = sale(tramo(t, .3, .75)), q = u.px, x0 = x + u.x, y0 = y + u.y + q * (!EN.original || /[gjpqy]/.test(u.runs.map(r => r.s).join('')) ? .32 : .2), W = u.w; ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = c.principal; ctx.beginPath(); ctx.rect(rtl() ? x0 + W + 20 - (W + 40) * k : x0 - 20, y0 - 60, (W + 40) * k, 160); ctx.clip(); ctx.lineWidth = q * .055; ctx.beginPath(); ctx.moveTo(x0, y0 + q * .05); ctx.quadraticCurveTo(x0 + W * .5, y0 - q * .07, x0 + W, y0); ctx.stroke(); ctx.lineWidth = q * .035; ctx.beginPath(); ctx.moveTo(x0 + W * .97, y0 + q * .02); ctx.quadraticCurveTo(x0 + W * .6, y0 + q * .05, x0 + W * .42, y0 + q * .15); ctx.stroke(); ctx.restore(); }
}
