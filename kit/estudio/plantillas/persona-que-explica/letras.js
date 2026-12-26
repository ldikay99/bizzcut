// Letras 3D desde los contornos de Archivo. Cada letra sale a su ancho natural: no hay forma de aplastarla ni de estirarla.
import * as T from 'three';
import { avisa } from './datos.js';
let G; export const cargaLetras = async () => { G = await (await fetch(new URL('letras/archivo-contornos.json', import.meta.url))).json(); };
const lerp = (a, b, t) => a + (b - a) * t, COMO = { '–': '-', '—': '-', '’': "'", '‘': "'", '´': "'", '`': "'", '\u00a0': ' ' };
/** Un signo que la letra no trae (un emoji, por ejemplo) se quita y se avisa, en vez de romper el video. */
const signo = (fam, c) => G[fam].g[c] || G[fam].g[COMO[c]] || (avisa('error', 'letra', `La letra no tiene «${c}». Quítalo o cámbialo.`), { a: 0, d: [] });
function contornos(d) { // lista de polilíneas densas
  const R = []; let c = null, p; const lin = b => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - p[0], b[1] - p[1]) / .05)); for (let i = 1; i <= n; i++) c.push([lerp(p[0], b[0], i / n), lerp(p[1], b[1], i / n)]); p = b; };
  const cur = (q, b) => { const n = 9; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; c.push([u * u * p[0] + 2 * u * t * q[0] + t * t * b[0], u * u * p[1] + 2 * u * t * q[1] + t * t * b[1]]); } p = b; };
  for (const [k, v] of d) { if (k === 'moveTo') { c = [v[0]]; R.push(c); p = v[0]; } else if (k === 'lineTo') lin(v[0]); else if (k === 'qCurveTo') { for (let i = 0; i < v.length - 1; i++) { const q = v[i], b = i === v.length - 2 ? v[v.length - 1] : [(v[i][0] + v[i + 1][0]) / 2, (v[i][1] + v[i + 1][1]) / 2]; cur(q, b); } } else if (k === 'closePath' && c) { const a = c[0]; if (Math.hypot(a[0] - p[0], a[1] - p[1]) > 1e-4) lin(a); c.pop(); } }
  return R;
}
const area = c => c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const dentro = (p, c) => { let r = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i][1] > p[1]) !== (c[j][1] > p[1]) && p[0] < (c[j][0] - c[i][0]) * (p[1] - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) r = !r; return r; };
export function glifo(fam, ch, { prof = .12, bisel = .018 } = {}) { // en unidades de altura de mayúscula = 1
  const cap = G[fam].cap, g = signo(fam, ch); const cs = contornos(g.d).map(c => c.map(([x, y]) => [x / cap, y / cap])).filter(c => c.length > 2);
  // el contorno exterior es el que no está dentro de otro
  const fuera = cs.filter(c => !cs.some(o => o !== c && dentro(c[0], o))), sh = fuera.map(c => { const s = new T.Shape((area(c) > 0 ? c : [...c].reverse()).map(p => new T.Vector2(...p))); s.holes = cs.filter(o => o !== c && dentro(o[0], c)).map(o => new T.Path((area(o) < 0 ? o : [...o].reverse()).map(p => new T.Vector2(...p)))); return s; });
  const geo = sh.length ? new T.ExtrudeGeometry(sh, { depth: prof, bevelEnabled: bisel > 0, bevelThickness: bisel, bevelSize: bisel * .8, bevelOffset: -bisel * .55, bevelSegments: 3, curveSegments: 1 }) : null;
  if (geo) geo.translate(0, 0, -prof); return { geo, a: g.a / cap };
}
/** Ancho natural de un texto, en alturas de mayúscula. */
export const ancho = (fam, txt, aire = 0) => { let x = 0; for (const c of txt) x += signo(fam, c).a / G[fam].cap + aire; return x - aire; };
