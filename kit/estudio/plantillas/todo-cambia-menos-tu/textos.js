// Las frases: se parten en renglones, buscan el cuerpo más grande que cabe y entran por grupos, de una vez.
import { palabras, EN, rtl, cabe } from '/kit/estudio/escena/datos.js';
import { lim, tr, mez, sale3, entra3 } from './cuentas.js';
export const fuente = (px, peso = 640) => `${peso} expanded ${px}px "TC Titulo"`, junta = (px, k = .024) => `${-px * k * (EN.original ? 1 : EN.junta)}px`;
const m = document.createElement('canvas').getContext('2d'), memo = new Map(), ancho = (s, px) => { m.font = fuente(px); m.letterSpacing = junta(px); return m.measureText(s).width; };
/** Trozos [{ s, on }] de un texto con *acento*. */
const parte = s => { let on = false; return String(s).split('*').flatMap((q, i) => { on = i % 2 === 1; return palabras(q).map(p => ({ s: p, on })); }).filter(p => p.s); };
const texto = l => l.map(p => p.s).join('').trimEnd();
/** Todas las formas de repartir en n renglones seguidos: se queda con la más pareja. */
function reparte(T, n) { const W = T.map(p => ancho(p.s, 100)); let mejor = null; const va = (i, k, L) => { if (k === n - 1) { const f = [...L, T.slice(i)], a = Math.max(...f.map(l => ancho(texto(l), 100))); if (!mejor || a < mejor.a) mejor = { f, a }; return; } let s = 0; for (let j = i + 1; j <= T.length - (n - k - 1); j++) { s += W[j - 1]; if (mejor && s > mejor.a * 1.2 && j > i + 1) break; va(j, k + 1, [...L, T.slice(i, j)]); } }; va(0, 0, []); return mejor; }
/** Reparte los grupos en el sitio: { cx, cy, tope, alto, px, inter }. Devuelve renglones con su cuerpo y su lugar. */
export function compone(g, S) {
  const k = g.map(q => q.s).join('|') + JSON.stringify(S); if (memo.has(k)) return memo.get(k); const inter = (S.inter || 1.04) + (EN.original ? 0 : EN.aire || 0); let L = [], px = S.px;
  for (let v = 0; v < 26; v++) { L = []; g.forEach((q, i) => { const T = parte(q.s), pide = px * (S.fuerte && g.length > 1 && i === g.length - 1 ? S.fuerte : 1); let mejor = null; for (let n = 1; n <= Math.min(3, T.length); n++) { const r = reparte(T, n), p = Math.min(pide, 100 * S.tope / r.a), nota = p * (1 - (n - 1) * .14); if (!mejor || nota > mejor.nota) mejor = { ...r, p, nota }; } (mejor?.f || []).forEach(l => L.push({ l, px: Math.floor(mejor.p), i })); }); if (L.reduce((a, l) => a + l.px * inter, 0) <= S.alto) break; px *= .94; }
  const alto = L.reduce((a, l) => a + l.px * inter, 0); let y = S.cy - alto / 2; for (const l of L) { y += l.px * inter; l.y = y - l.px * inter * .5; l.w = ancho(texto(l.l), l.px); } const r = { L, alto, min: Math.min(...L.map(l => l.px)), caja: [S.cx - Math.max(...L.map(l => l.w)) / 2, S.cy - alto / 2, Math.max(...L.map(l => l.w)), alto] }; cabe(g.map(q => q.s), { ancho: S.tope, renglones: Math.min(2, Math.max(1, Math.floor(S.alto / (72 * inter)))), px: 72 }); memo.set(k, r); return r;
}
export function titulo(x, t, g, S, { color = '#fff', acento = color, sombra = .6, fuera = 99, E = 1, cae = false } = {}) {
  const C = compone(g, S), s = tr(t, fuera - .1, fuera); if (s >= 1) return C; x.save(); x.scale(E, E);
  for (const l of C.L) { const a = g[l.i].a, k = cae ? tr(t, a - .1, a + .04) : tr(t, a - .04, a + .12), e = cae ? k * k : sale3(k); if (k <= 0) continue; x.save(); x.font = fuente(l.px); x.letterSpacing = junta(l.px); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.globalAlpha = lim(k * 2.4) * (1 - s); const z = mez(1.22, 1, e) - (cae ? .04 * Math.sin(Math.PI * tr(t, a + .04, a + .18)) : 0); x.translate(S.cx, l.y + (cae ? -44 : 40) * (1 - e) - entra3(s) * 90); x.scale(z, z);
    if (sombra) { x.shadowColor = `rgba(0,0,0,${sombra})`; x.shadowBlur = l.px * .3 * E; x.shadowOffsetY = l.px * .03 * E; }
    const R = []; for (const p of l.l) { const u = R.at(-1); if (u && u.on === p.on) u.s += p.s; else R.push({ ...p }); } R.at(-1).s = R.at(-1).s.trimEnd(); const A = R.map(r => x.measureText(r.s).width), tot = A.reduce((p, q) => p + q, 0); let cx = rtl() ? tot / 2 : -tot / 2; for (let v = 0; v < (sombra > .5 ? 2 : 1); v++) { cx = rtl() ? tot / 2 : -tot / 2; R.forEach((r, i) => { x.fillStyle = r.on ? acento : color; if (rtl()) cx -= A[i]; x.fillText(r.s, cx, l.px * .35); if (!rtl()) cx += A[i]; }); } x.restore(); }
  x.restore(); return C;
}
