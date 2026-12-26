// PELÍCULA: arma cada escena cuando hace falta, hace los cortes y pinta cualquier instante en el lienzo.
//   escena(grupo) la arma UNA vez y devuelve pinta(t, d): t = segundos desde que empieza (negativo mientras entra), d = lo que dura.
import { V, usa, pinta, auxiliar } from './plano.js';
import { CAL } from './foto.js';
import { pin, paso, mez, suave, sale, entra, vaiven } from './curvas.js';

// ---------- cortes: dejan escrito en a y b cómo se ve cada escena ({ tr, mv, sc, org, op, ver, clip, z }) ----------
const tope = v => Math.sign(v) * Math.min(46, Math.abs(v)), mueveDe = (vx, vy) => (Math.hypot(vx, vy) < 2 ? null : [tope(vx), tope(vy)]);
export const cortes = {
  /** Barrido de cámara con desenfoque: las dos escenas van pegadas. (dx, dy) = de dónde ENTRA la nueva. */
  barrido: (dx, dy = 0, antes = .2, luego = .27) => ({ antes, luego, f(k, a, b, G, dt) { const q = vaiven(k), v = (vaiven(pin(k + .02)) - vaiven(pin(k - .02))) / .04 * dt; for (const [d, s] of [[a, -q], [b, 1 - q]]) { d.tr = [s * dx * V.w, s * dy * V.h]; d.mv = mueveDe(dx * v * V.w * .22, dy * v * V.h * .22); } } }),
  /** Golpe en negativo: dos cuadros invertidos, uno limpio, uno invertido. */
  negativo: () => ({ antes: 2 / 30, luego: 2 / 30, f(k, a, b, G) { const i = Math.floor(k * 4 + 1e-4); a.ver = i < 2; b.ver = i >= 2; G.inv = i !== 2; } }),
  /** La vieja se encoge hacia (x, y) y la nueva nace de ahí. */
  encoge: (x = 540, y = 850, antes = .2) => ({ antes, luego: 0, f(k, a, b) { a.org = [x, y]; a.sc = 1 - .5 * entra(k); a.op = 1 - paso(k, .7, 1); b.ver = false; } }),
  /** La cámara entra en la vieja y se pasa a la nueva, que llega creciendo. */
  acerca: (x = 540, y = 850, antes = .17, luego = .2, z = .9) => ({ antes, luego, f(k, a, b) { const m = antes / (antes + luego); a.org = b.org = [x, y]; if (k < m) { a.sc = 1 + z * entra(k / m); if (z > 2 && k / m > .5) a.mv = mueveDe(60 * (k / m - .5), 60 * (k / m - .5)); b.ver = false; } else { a.ver = false; b.sc = mez(.55, 1, sale((k - m) / (1 - m))); } } }),
  seco: () => ({ antes: 0, luego: 0, seco: true, f() {} }),
  /** Una bola enorme rueda por delante; detrás de ella ya es la escena siguiente. */
  rueda: (R = 1120, antes = .24, luego = .26) => ({ antes, luego, f(k, a, b, G) { const x = mez(V.x - R - 60, V.x + V.w + R + 60, k * .45 + suave(k) * .55); G.bola = [x, 900, R]; const c = pin(x, V.x, V.x + V.w); a.clip = [c, V.x + V.w]; b.clip = [V.x, c]; } }),
  /** La luz crece por delante y se traga la escena vieja. */
  traga: (antes = .2, luego = .1) => ({ antes, luego, solZ: 2, solK: k => sale(pin(k * 1.25)), f(k, a, b) { const s = k * (antes + luego) - antes; b.ver = s >= -.075; a.ver = s < -.05; } }),
  /** Cada escena gira su propio objeto; aquí solo viaja la luz y se cambia a la mitad. */
  giro: (antes = .17, luego = .2) => ({ antes, luego, f(k, a, b) { a.ver = k * (antes + luego) < antes - 1e-6; b.ver = !a.ver; } }),
  /** La escena vieja se nos viene encima y nos pasa por arriba. */
  embiste: (x = 540, y = 1100, antes = .24, luego = .16) => ({ antes, luego, solK: k => suave(pin(k)), f(k, a, b) { const m = antes / (antes + luego), q = pin(k / m), v = entra(q); a.org = [x, y]; a.sc = 1 + 5.5 * v; if (q > .35) a.mv = mueveDe(34 * v, 34 * v); a.ver = k < m; a.z = 3; b.ver = !a.ver; } }),
};

document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute"><filter id="mov" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="0 0"/></filter></svg>');
const borra = document.querySelector('#mov feGaussianBlur');

export function pelicula({ lienzo, escenas, tiempos, cortes: K, fondo, luz, bola, alArmar, fps = 30 }) {
  const X = lienzo.getContext('2d', { alpha: false }), ids = Object.keys(tiempos).sort(), dura = tiempos[ids[ids.length - 1]].t[1], hechas = {}, mundo = c => c.setTransform(V.E, 0, 0, V.E, -V.x * V.E, -V.y * V.E);
  // Las escenas se arman en fila: mientras una espera un archivo, ninguna otra crea piezas.
  let fila = Promise.resolve(); const dame = id => hechas[id] ||= (fila = fila.then(async () => { const g = { hijos: [], ver: true, op: 1, fotos: [], id }; alArmar(id, g); let r; usa(g, () => { r = escenas[id](g); }); g.anima = await r; return g; }));
  function capa(e, s, sin) { // una escena con su corte
    if (!s.ver) return; const transforma = c => { if (s.tr) c.translate(...s.tr); if (s.sc) { c.translate(...s.org); c.scale(s.sc, s.sc); c.translate(-s.org[0], -s.org[1]); } };
    X.save(); if (s.clip) { mundo(X); X.beginPath(); X.rect(s.clip[0], V.y, s.clip[1] - s.clip[0], V.h); X.clip(); }
    if (!s.mv && s.op === 1) { mundo(X); transforma(X); pinta(X, e, sin); X.restore(); return; }
    // la capa se pinta ya movida y con margen: lo que asoma por fuera del cuadro también cuenta para el desenfoque
    const q = (s.sc || 1) * V.E, [sx, sy] = (s.mv || [0, 0]).map(v => Math.abs(v) * q), m = Math.min(420, Math.ceil(3 * Math.max(sx, sy))), w = lienzo.width + 2 * m, h = lienzo.height + 2 * m, c = auxiliar(1, w, h); c.setTransform(V.E, 0, 0, V.E, m - V.x * V.E, m - V.y * V.E); transforma(c); pinta(c, e, sin);
    X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = s.op; if (s.mv) { borra.setAttribute('stdDeviation', `${sx} ${sy}`); X.filter = 'none'; X.filter = 'url(#mov)'; } X.drawImage(c.canvas, 0, 0, w, h, -m, -m, w, h); X.filter = 'none'; X.restore();
  }
  /** Pinta el segundo t. `sin(n)` deja fuera piezas y `seco` se salta el 3D (lo usa la revisión). */
  async function dibuja(t, { sin, seco, solo } = {}) {
    t = pin(t, 0, dura - 1e-6); let i = ids.findIndex(k => t < tiempos[k].t[1] - 1e-6); if (i < 0) i = ids.length - 1; let vivas = [ids[i]], corte = null; if (solo) vivas = [solo];
    else for (const j of [i, i + 1]) { const id = ids[j], q = j > 0 && id && K[id]; if (!q) continue; const tb = tiempos[id].t[0]; if (t >= tb - q.antes - 1e-6 && t < tb + q.luego - 1e-6) { corte = { q, k: (t - tb + q.antes) / (q.antes + q.luego), a: ids[j - 1], b: id }; vivas = [corte.a, corte.b]; } }
    const E = []; for (const id of vivas) E.push(await dame(id)); const est = E.map(() => ({ ver: true, op: 1, z: 1 })), G = {}; if (corte) corte.q.f(corte.k, est[0], est[1], G, 1 / fps / (corte.q.antes + corte.q.luego || 1));
    E.forEach((e, j) => { const [a, b] = tiempos[e.id].t, u = t - a, d = b - a, h = .5 / fps; e.fotos.forEach(f => { f.barrido = est[j].mv ? Math.hypot(...est[j].mv) : 0; f.modo = seco ? 1 : 0; }); if (!est[j].ver) return;
      if (e.fotos.length && !seco && !CAL.patron) { for (const [m, q] of [[1, u - h], [2, u + h]]) { e.fotos.forEach(f => { f.modo = m; }); e.anima(q, d); } e.fotos.forEach(f => { f.modo = 0; }); } e.anima(u, d); });
    if (seco === 'sin pintar') return E;
    let S = null; if (luz) { const de = id => { const [a, b] = tiempos[id].t; return luz.donde(id, t - a, b - a, a); }; S = de(vivas[0]); S.z = 0; if (corte) { const b = de(corte.b), m = corte.q.antes / (corte.q.antes + corte.q.luego || 1), k = corte.q.solK ? corte.q.solK(corte.k) : corte.q.seco ? +(corte.k >= m - 1e-6) : vaiven(corte.k), r = {}; for (const c in b) r[c] = mez(S[c], b[c], k); r.z = corte.q.solZ || 0; if (r.z) est[1].z = 3; S = r; } }
    X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = 1; X.globalCompositeOperation = 'source-over'; X.filter = 'none'; mundo(X); fondo(X, S); if (S) { luz.piso(X, S); if (!S.z) luz.disco(X, S); }
    E.map((e, j) => [e, est[j], j]).sort((p, q) => p[1].z - q[1].z || p[2] - q[2]).forEach(([e, s], j, l) => { if (S?.z && s.z >= S.z && !(l[j - 1]?.[1].z >= S.z)) { mundo(X); luz.disco(X, S); } capa(e, s, sin); });
    if (G.bola) { mundo(X); bola(X, ...G.bola); } X.setTransform(1, 0, 0, 1, 0, 0); if (G.inv) { X.globalCompositeOperation = 'difference'; X.fillStyle = '#fff'; X.fillRect(0, 0, lienzo.width, lienzo.height); X.globalCompositeOperation = 'source-over'; } return E;
  }
  return { dibuja, dame, dura, ids, cortes: K };
}
