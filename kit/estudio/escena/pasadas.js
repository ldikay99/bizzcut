// PARA PÁGINAS CON DIBUJO PROPIO EN 3D: cuántas pasadas pide cada cuadro según lo que se mueve, y sombras que salen suaves con pocas.
// Sumar 40 o 60 fotos con la luz un poco corrida da sombras preciosas y tarda diez veces más. Con el sombreado del kit (tres.js), cada pasada ya trae abierta
// la parte de sombra que le toca: con 12 se llega a lo mismo. Uso: LEEME.md, «Una página propia que no tarde». Todo depende solo de lo que recibe: mismo segundo, mismo dibujo.
import { THREE, conRebajas } from './tres.js';
import { limita, halton } from './tiempo.js';
export { conRebajas };

const p3 = new THREE.Vector3(), caja = m => m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
/** Dónde caen en pantalla, en píxeles, las esquinas de cada pieza visible. */
function esquinas(raiz, cam, ancho, alto) {
  raiz.updateMatrixWorld(true); cam.updateMatrixWorld(true); const r = [];
  raiz.traverse(m => { if (!m.isMesh || m.isInstancedMesh || !m.geometry.attributes.position) return; let v = true; for (let q = m; q; q = q.parent) v &&= q.visible; const b = caja(m); for (let i = 0; i < 8; i++) { p3.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld).project(cam); r.push(v && Math.abs(p3.z) <= 1 ? (p3.x + 1) / 2 * ancho : NaN, (1 - p3.y) / 2 * alto); } }); return r;
}
/**
 * Píxeles que recorre lo que más se mueve entre los instantes `a` y `b`. `mueve(t)` coloca la escena y puede devolver la cámara (si no, `cam`).
 * Solo cuenta lo que se ve. Deja la escena en `b`.
 */
export function recorrido({ raiz, cam, mueve, a, b, ancho, alto }) {
  const en = t => { const c = mueve(t); return esquinas(raiz, c?.isCamera ? c : cam, ancho, alto); }, p = en(a), q = en(b), n = Math.min(p.length, q.length); let d = 0;
  const fuera = (u, v, m) => Math.max(u, v) < -m * .05 || Math.min(u, v) > m * 1.05;
  for (let i = 0; i < n; i += 2) if (!Number.isNaN(p[i] + q[i]) && !fuera(p[i], q[i], ancho) && !fuera(p[i + 1], q[i + 1], alto)) d = Math.max(d, Math.hypot(q[i] - p[i], q[i + 1] - p[i + 1])); return d;
}
/** Pasadas para ese recorrido: una por cada `cada` píxeles, para que el desenfoque salga liso; nunca menos de `minimo` (lo que piden el borde y la sombra) ni más de `tope`. */
export const pasadas = (px, { cada = 3.5, minimo = 12, tope = 24 } = {}) => Math.ceil(limita(px / cada, minimo, tope));

/** Abertura de la sombra de una luz para `tangente` = radio de la luz ÷ distancia. Vale para luces direccionales y focos. `ancha`: luz de cielo, que no debe taparse a sí misma en lo curvo. */
export function abre(luz, tangente, ancha = false) {
  const c = luz.shadow.camera; let k;
  if (luz.isSpotLight) { const d = luz.position.distanceTo(luz.target.position); k = tangente * (c.far - c.near) * d / (2 * Math.tan(luz.angle) * c.far * c.near); } else k = tangente * (c.far - c.near) / (c.right - c.left);
  luz.shadow.radius = Math.max(1e-3, 40 / 79 * k) * (ancha ? -1 : 1);
}
/** Punto `i` de `n` sobre un disco de radio 1, ya encogido para que las `n` aberturas sumadas den el disco justo: { x, y, abre }. */
export function disco(i, n) { const r = Math.sqrt((i + .5) / n * Math.max(0, 1 - 1.8 / n)), a = i * 2.399963; return { x: r * Math.cos(a), y: r * Math.sin(a), abre: Math.min(1, 1.35 / Math.sqrt(n)) }; }
/** Le dice al sombreado qué pasada es, para que cada una lea puntos distintos de la sombra. `fina`: más lecturas por pasada, para sombras muy abiertas de cosas delgadas. */
export const turno = (luces, i, n, fina = false) => luces.forEach(l => { l.shadow.intensity = 1 - (fina ? i / n * .0003 : (i / n + 1) * .001); });
/** Corrimiento de la pasada `i`, de -0,5 a 0,5 píxeles: limpia los bordes. */
export const corre = i => [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5];
