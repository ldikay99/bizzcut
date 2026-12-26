// Fondos: la pared (o el suelo) que recibe la luz y las sombras, y la fuente de luz cuando se ve.
import { THREE, X, Y, U, motor, malla, lienzo, textura, cajaR, grupo, extruye, material, emisor, halo, color, pared } from './tres.js';
import { mez, alfa } from './color.js';
import { azar, vaiven, suave, limita } from './tiempo.js';
import { OBJ } from './objetos.js';
import { figura } from './piezas.js';
// dibujos que la luz proyecta: ventana con marcos, hojas de palma
const gobos = {};
export function gobo(tipo) {
  return gobos[tipo] ||= textura(lienzo(1024, 1024, (g, N) => {
    const u = N / 38; g.fillStyle = tipo === 'ventana' ? '#5c5c5c' : '#fff'; g.fillRect(0, 0, N, N); g.translate(N / 2, N / 2);
    if (tipo === 'ventana') { g.filter = 'blur(5px)'; g.transform(1, -.13, .1, 1, 0, 0); g.fillStyle = '#fff'; for (let i = -1; i < 2; i++) for (let j = -2; j < 3; j++) g.fillRect((i - .56) * 7.4 * u, (j - .42) * 6.6 * u, 6.2 * u, 5.5 * u); }
    else { g.filter = 'blur(4px)'; g.fillStyle = 'rgba(0,0,0,.62)'; for (const [x, y, a, L] of [[-9, -11, .75, 12], [8, -12, 2.2, 11], [9, 5, 3.5, 10], [-9, 9, -.5, 10], [2, 14, -1.3, 9]]) { g.save(); g.translate(x * u, y * u); g.rotate(a); g.fillRect(0, -.08 * u, L * u, .16 * u); for (let i = 1; i < 17; i++) for (const s of [-1, 1]) { const t = i / 17, l = 4.6 * u * Math.sin(Math.PI * (.16 + .8 * t)); g.save(); g.translate(t * L * u, 0); g.rotate(s * (1.05 - .5 * t)); g.beginPath(); g.moveTo(0, -.1 * u); g.quadraticCurveTo(l * .5, -.42 * u, l, 0); g.quadraticCurveTo(l * .5, .3 * u, 0, .1 * u); g.fill(); g.restore(); } g.restore(); } }
  }), false);
}
/** Perfil de estudio: suelo, curva y pared en una sola superficie. `suelo` = y del mundo, o nada si solo hay pared. */
function ciclorama(T, suelo, foco) {
  const sep = T.fondo.sep, { W, H } = motor(), c = T.color, tx = textura(lienzo(540, Math.round(540 * H / W), (g, w, h) => {
    const l = foco || (T.fondo.brasa ? [W * .8, H * .2] : [W * (T.luz.dir[0] < 0 ? .3 : .7), H * .28]), r = Math.hypot(w, h) * (T.fondo.brasa ? .62 : .95), q = g.createRadialGradient(l[0] / W * w, l[1] / H * h, 0, l[0] / W * w, l[1] / H * h, r);
    if (T.fondo.brasa) for (let i = 0; i <= 12; i++) { const k = i / 12; q.addColorStop(k, mez(c.fondo2, c.fondo, Math.exp(-k * k * 5.5) * (1 - k))); } else { q.addColorStop(0, mez(c.fondo, '#ffffff', c.fondo === '#ffffff' ? 0 : .05)); q.addColorStop(.32, c.fondo); q.addColorStop(1, c.fondo2); } g.fillStyle = q; g.fillRect(0, 0, w, h);
  })), P = [], n = 14, R = suelo == null ? 0 : 3;
  if (suelo == null) P.push([-26, -sep, 0], [26, -sep, 0]); else { P.push([suelo, 26, 1], [suelo, -sep + R, 1]); for (let i = 1; i <= n; i++) { const a = i / n * Math.PI / 2; P.push([suelo + R - R * Math.cos(a), -sep + R - R * Math.sin(a), 1 - i / n]); } P.push([26, -sep, 0]); }
  const v = [], uv = [], nn = [], id = [], M = 24; P.forEach(([y, z], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dy = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dy, dz), k = 30 / (30 - z); for (let j = 0; j <= 1; j++) { const x = j ? M : -M; v.push(x, y, z); nn.push(0, -dz / L, dy / L); uv.push(.5 + x * k / (W / U) , .5 + Math.min(y * k, suelo != null && z > -sep + R ? y * 1 : 1e9) / (H / U)); } if (i) { const q = i * 2; id.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id);
  const m = malla(g, pared(T, tx)); m.castShadow = false; return m;
}
/** Disco de luz detrás del objeto: lleno arriba, se aclara abajo, con halo corto en el borde. */
function disco(T, px, py, r) {
  const c = T.color.acento, R = 1.5, tx = textura(lienzo(1024, 1024, (g, w) => { const o = w / 2, a = o / R, h = g.createRadialGradient(o, o, a * .98, o, o, o); for (let i = 0; i <= 10; i++) { const k = i / 10; h.addColorStop(k, alfa(c, .5 * Math.exp(-k * 4.2) * (1 - k))); } g.fillStyle = h; g.fillRect(0, 0, w, w); const d = g.createLinearGradient(0, o - a, 0, o + a); d.addColorStop(0, c); d.addColorStop(.45, mez(c, '#ffffff', .16)); d.addColorStop(1, mez(c, '#ffffff', .72)); g.filter = 'blur(2.5px)'; g.fillStyle = d; g.beginPath(); g.arc(o, o, a, 0, 7); g.fill(); })), k = (30 + T.fondo.sep - .05) / 30, q = r / U * k * R;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(q * 2, q * 2), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })); m.position.set(X(px) * k, Y(py) * k, -T.fondo.sep + .05); return m;
}
/** Pared con una conversación en relieve: globos y renglones del mismo material, que solo se ven cuando la luz les pasa cerca. Sube despacio, como un chat. */
function relieve(T, s0) {
  const { W, H } = motor(), k = (30 + T.fondo.sep) / 30, an = W / U * k, L = 11.4, cols = Math.max(1, Math.round(an / L)), r = azar(23 + s0), g = grupo(), MED = [[4.6, 1.6, 1], [6.4, 2.45, 2], [7.8, 3.3, 3], [5.6, 2.45, 2]], z = -T.fondo.sep, mt = material(T, mez(T.color.fondo, '#000000', .2), { roughness: .46, clearcoat: .15, envMapIntensity: .08, filo: .5, emissive: T.color.fondo, emissiveIntensity: .1 }), mr = material(T, mez(T.color.fondo, T.luz.punto, .16), { roughness: .5, envMapIntensity: .06, filo: .3, emissive: T.color.fondo, emissiveIntensity: .25 }), M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
  const pared_ = malla(new THREE.PlaneGeometry(an * 1.6, H / U * k * 1.5), material(T, mez(T.color.fondo, '#000000', .42), { roughness: .7, envMapIntensity: .04, filo: 0, emissive: T.color.fondo, emissiveIntensity: .05 }), [0, 0, z - .3]); pared_.castShadow = false; g.add(pared_);
  const alto = H / U * k + 7, B = []; for (let c = 0; c < cols; c++) { const x0 = (c - (cols - 1) / 2) * L; let y = -r() * 2, u = -1, lado = r() < .5; while (y > -alto) { let v = Math.floor(r() * 4); if (v === u) v = (v + 1) % 4; u = v; const [w, h, n] = MED[v]; B.push({ v, lado, n, w, h, x: x0 + (lado ? 1 : -1) * (L - .7 - w) / 2, y: y - h / 2, s: r() ** 2 * .35 }); y -= h + .5; if (r() < .8) lado = !lado; } B.filter(b => b.largo == null).forEach(b => { b.largo = -y; }); }
  const mallas = MED.flatMap(([w, h], v) => [0, 1].map(d => { const l = B.filter(b => b.v === v && +b.lado === d), q = 62; if (!l.length) return null; const m = new THREE.InstancedMesh(extruye(figura(w * 100, h * 100, d ? [q, q, 10, q] : [q, q, q, 10]), .62, .16, w, h, 5), [mt, mt], l.length); m.l = l; return m; })).filter(Boolean), nb = B.reduce((a, b) => a + b.n, 0), barras = new THREE.InstancedMesh(cajaR(1, .34, .2, .09, 3), mr, nb);
  for (const m of [...mallas, barras]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); }
  const yde = (b, t) => { const p = (b.y + t * .16) % b.largo; return (p > 0 ? p - b.largo : p) + H / U * k / 2 + 3; };
  return { m: g, pon(t) { for (const m of mallas) { m.l.forEach((b, i) => m.setMatrixAt(i, M.makeTranslation(b.x, yde(b, t), z + b.s))); m.instanceMatrix.needsUpdate = true; } let i = 0; for (const b of B) for (let q = 0; q < b.n; q++) { const w = (b.w - 1.3) * (q === b.n - 1 && b.n > 1 ? .58 : 1); barras.setMatrixAt(i++, M.compose(V.set(b.x - (b.w - 1.3 - w) / 2, yde(b, t) + ((b.n - 1) / 2 - q) * .8, z + b.s + .33), Q, S.set(w, 1, 1))); } barras.instanceMatrix.needsUpdate = true; } };
}
/**
 * Pone el fondo en el plató. suelo: y en píxeles donde apoya el objeto. foco: [x, y] en píxeles de la fuente visible. radio: del disco.
 * Devuelve { luz: [x, y] en píxeles, mueve(t) }.
 */
export async function ponFondo(P, T, { suelo, foco, radio = 380, i = 0, camino, sep } = {}) {
  if (sep != null) T = { ...T, fondo: { ...T.fondo, sep } };
  const { W, H } = motor(), F = T.fondo, ys = suelo == null ? null : Y(suelo), luz = foco || (F.disco ? [W / 2, H / 2] : T.luz.punto ? [W * .78, H * .24] : F.brasa ? [W * (W > H ? .47 : .84), H > 1700 ? 112 : H * .06] : [W * (T.luz.dir[0] < 0 ? -.15 : 1.15), -H * .1]), mov = [];
  if (F.tipo === 'relieve') {
    const b = relieve(T, i); P.e.add(b.m); const p = new THREE.PointLight(T.luz.punto, 105, 0, 1.8), bola = malla(new THREE.SphereGeometry(.17, 32, 16), emisor('#fff0d2', 1.6)), h = halo(T.luz.punto, 1.5, .9), v = new THREE.Vector3(); bola.castShadow = false; P.e.add(p, bola, h); P.punto = p; const k0 = p.intensity;
    mov.push((t, br = 1) => { const c = camino ? camino(t) : [luz[0] + vaiven(t, i, .9) * 16, luz[1] + vaiven(t, i + 3, .9) * 16]; v.set(X(c[0]), Y(c[1]), 1.1); p.position.copy(v); bola.position.copy(v); h.position.copy(v).z += .2; p.intensity = k0 * br; h.material.opacity = br; T._foco.value.copy(v); b.pon(t); });
  } else {
    P.e.add(ciclorama(T, ys, F.brasa ? luz : null)); if (F.disco && T.tono !== 'vivo') { const d = disco(T, ...luz, radio); P.e.add(d); mov.push(t => { const k = 1 + Math.sin(t * 1.4) * .006; d.scale.set(k, k, 1); }); }
    if (F.brasa) { const b = await OBJ.bombillo(T), k = H > 1700 ? .66 : .5; b.g.scale.setScalar(k); b.g.position.set(X(luz[0]), Y(luz[1]), Math.max(-1.6, 1 - T.fondo.sep)); P.e.add(b.g); const p = new THREE.PointLight(T.luz.contra[0].color, 46, 0, 1.7); p.position.set(X(luz[0]), Y(luz[1]), Math.max(-.4, 2.2 - T.fondo.sep)); P.e.add(p); P.punto = p; mov.push((t, br = 1) => { const q = br * (1 + vaiven(t, 5, 6) * .025); p.intensity = 46 * q; b.luz.forEach(h => { h.material.opacity = Math.min(1, q); }); b.g.rotation.z = vaiven(t, 2, .7) * .012; }); }
  }
  return { luz, mueve: (t, br) => mov.forEach(f => f(t, br)) };
}
export { suave, limita, color };
