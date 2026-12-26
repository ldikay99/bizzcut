// REVISIÓN: arma cada escena y mira lo que se ve de verdad: tamaño, borde seguro, contraste, encimados y archivos.
import { V } from './plano.js';
import { contrasteL, lum, lumRGB } from '/kit/estudio/escena/color.js';
const MINIMO = { frase: 68, apoyo: 56, dato: 56, cta: 66, cuenta: 60 }, NOMBRE = { frase: 'La frase', apoyo: 'El apoyo', dato: 'El dato', cta: 'La llamada', cuenta: 'La cuenta' };
const recorre = (n, f, v = true) => { v &&= n.ver && n.op > .1; f(n, v); n.hijos?.forEach(h => recorre(h, f, v)); };
export async function revisa({ peli, D, previos, seguro = 44 }) {
  const r = [...previos()], ids = peli.ids;
  for (const [orden, id] of ids.entries()) {
    const [a, b] = D.tiempo(id).t, corte = (peli.cortes[ids[orden + 1]]?.antes || 0) + .04, momentos = D.tiempo(id).cambio ? [a + D.tiempo(id).cambio - .1, b - corte] : [b - corte], vistos = new Set();
    for (const t of momentos) {
      const [e] = await peli.dibuja(t, { sin: n => n.tipo === 'texto' }), T = []; recorre(e, (n, v) => { if (n.tipo === 'texto' && v && n.k > .9 && n.txt && !vistos.has(n)) { vistos.add(n); T.push(n); } }); const x = peli.contexto;
      for (const n of T) {
        if (n.rol === 'adorno') continue; const q = `«${n.txt}»`, min = MINIMO[n.rol] || 68; if (n.px < min - .5) r.push({ nivel: n.px < min * .75 ? 'error' : 'aviso', escena: id, que: `${NOMBRE[n.rol] || 'El texto'} ${q} queda en ${Math.round(n.px)} px y en el celular pide ${min}. Acórtala.` });
        const dx = n.tf ? n.tf.x : 0, dy = n.tf ? n.tf.y : 0, m = n.letraPx * .1, x0 = n.x + dx + m, x1 = n.x + n.w + dx - m, y0 = n.base + dy - .8 * n.px, y1 = n.base + dy + .22 * n.px; if (x0 < V.x + seguro || x1 > V.x + V.w - seguro || y0 < V.y + 20 || y1 > V.y + V.h - 20) r.push({ nivel: 'error', escena: id, que: `${q} se sale del borde seguro.` });
        // contraste contra lo que de verdad quedó detrás (el texto no se pintó)
        const { E } = V, w = Math.max(1, Math.round((x1 - x0) * E)), alto = .7 * n.px, ty = n.base + dy - alto * (n.px > 200 ? .78 : 1), h = Math.max(1, Math.round((n.base + dy - ty) * E)), X = Math.max(0, Math.round((x0 - V.x) * E)), Y = Math.max(0, Math.round((ty - V.y) * E)); const d = x.getImageData(X, Y, w, h).data, l = []; for (let i = 0; i < d.length; i += 4 * 23) l.push(lumRGB(d[i], d[i + 1], d[i + 2])); l.sort((p, q) => p - q); const c = lum(n.col), peor = Math.min(contrasteL(c, l[Math.floor(l.length * .14)]), contrasteL(c, l[Math.floor(l.length * .86)])), pide = n.rol === 'apoyo' ? 5 : n.px > 200 ? 3 : n.px > 60 ? 3.8 : 4.5; if (peor < pide) r.push({ nivel: peor < 3 ? 'error' : 'aviso', escena: id, que: `${q} se lee poco: contraste ${peor.toFixed(1)} a 1 con lo que tiene detrás.` });
      }
      for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const p = T[i], q = T[j]; if (p.rol === 'adorno' || q.rol === 'adorno') continue; const alto = n => [n.base - .72 * n.px, n.base], [a0, a1] = alto(p), [b0, b1] = alto(q), ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) - .1 * (p.letraPx + q.letraPx), oy = Math.min(a1, b1) - Math.max(a0, b0); if (ox > 14 && oy > 12) r.push({ nivel: 'aviso', escena: id, que: `«${p.txt}» se encima con «${q.txt}».` }); }
    }
  }
  for (const a of previos()) if (!r.includes(a)) r.push(a); const ya = new Set(); return r.filter(a => { const k = a.escena + a.que; return ya.has(k) ? false : ya.add(k); });
}
