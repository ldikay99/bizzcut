// El objeto que acompaña a la persona: lo que muestra en su video. Todo se apoya en y = 0. userData: alto, toque (dónde lo toca el dedo), corona (lo que crece al final) y espina.
import * as THREE from 'three';
const M = (c, r = .55, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, envMapIntensity: .55, ...o });
const mesh = (g, m, p = [0, 0, 0], s, rot) => { const o = new THREE.Mesh(g, m); o.position.set(...p); if (s) o.scale.set(...s); if (rot) o.rotation.set(...rot); o.castShadow = o.receiveShadow = true; return o; };
const esf = new THREE.SphereGeometry(1, 48, 36), torno = (p, n = 64) => new THREE.LatheGeometry(p.map(a => new THREE.Vector2(...a)), n);
function cactus(o) {
  const C = { maceta: '#ff3d8b', cactus: '#0f9d58', flor: '#ff3d8b', ...o };
  const g = new THREE.Group(), mv = M(C.cactus, .5), mb = M(C.maceta, .32, { clearcoat: .6, clearcoatRoughness: .25 }), esp = M('#fffbe6', .5);
  g.add(mesh(new THREE.LatheGeometry([[0, 0], [.17, 0], [.185, .02], [.235, .27], [.262, .275], [.268, .29], [.268, .35], [.26, .362], [.235, .362], [.225, .33], [0, .32]].map(a => new THREE.Vector2(...a)), 64), mb)); g.add(mesh(new THREE.CylinderGeometry(.225, .225, .02, 40), M('#5a3422', .95), [0, .325, 0]));
  const pinchos = []; const cuerpo = (r, L, m) => { const ge = new THREE.CapsuleGeometry(r, L, 24, 120), a = ge.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), z = a.getZ(i), an = Math.atan2(z, x), k = 1 + .085 * Math.cos(an * 11); a.setX(i, x * k); a.setZ(i, z * k); } ge.computeVertexNormals(); const o = mesh(ge, mv); o.applyMatrix4(m); g.add(o);
    for (let q = 0; q < 11; q++) { const an = q / 11 * 6.2832; for (let y = -L / 2 - r * .5; y <= L / 2 + r * .75; y += .085) { const f = Math.abs(y) > L / 2 ? Math.sqrt(Math.max(0, 1 - ((Math.abs(y) - L / 2) / r) ** 2)) : 1; for (const d of [-.5, .5]) { const n = new THREE.Vector3(Math.cos(an + d * .5), d * .5, Math.sin(an + d * .5)).normalize(); const p = new THREE.Vector3(Math.cos(an) * r * 1.085 * f, y, Math.sin(an) * r * 1.085 * f).addScaledVector(n, .028); pinchos.push(m.clone().multiply(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), new THREE.Vector3(1, 1, 1)))); } } } };
  const mm = (x, y, z, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(1, 1, 1));
  cuerpo(.155, .5, mm(0, .68, 0)); { cuerpo(.075, .10, mm(.21, .70, 0, 1.2)); cuerpo(.078, .16, mm(.285, .86, 0)); cuerpo(.066, .06, mm(-.19, .60, 0, -1.2)); cuerpo(.068, .10, mm(-.25, .71, 0)); }
  const co = new THREE.ConeGeometry(.0045, .062, 5).toNonIndexed(), P = [], N = [], w = new THREE.Vector3(); for (const m of pinchos) { const nm = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < co.attributes.position.count; i++) { w.fromBufferAttribute(co.attributes.position, i).applyMatrix4(m); P.push(w.x, w.y, w.z); w.fromBufferAttribute(co.attributes.normal, i).applyMatrix3(nm).normalize(); N.push(w.x, w.y, w.z); } }
  const gi = new THREE.BufferGeometry(); gi.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gi.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); const im = new THREE.Mesh(gi, esp); im.castShadow = true; g.add(im);
  { const mf = M(C.flor, .55), g0 = g; { const g = new THREE.Group(); g.position.y = 1.085; g0.add(g); g0.userData.corona = g; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832; g.add(mesh(esf, mf, [Math.cos(a) * .065, 1.10 - 1.085, Math.sin(a) * .065], [.05, .02, .03], [0, -a, .55])); } g.add(mesh(esf, M('#ffd21a', .6), [0, .025, 0], [.032, .028, .032])); } }
  Object.assign(g.userData, { alto: 1.12, toque: [.1786, .5153, .0612], espina: true, lados: [.33, .36] }); return g;
}
/** Taza llena: quema en vez de pinchar, y su corona es crema con una cereza. */
function taza(o) {
  const C = { taza: '#ff3d8b', cafe: '#4a2413', crema: '#fff6e6', cereza: '#e0182d', ...o }, g = new THREE.Group(), l = M(C.taza, .3, { clearcoat: .7, clearcoatRoughness: .2 });
  g.add(mesh(torno([[0, 0], [.20, 0], [.24, .015], [.385, .055], [.40, .075], [.39, .085], [.25, .05], [0, .045]]), l)); g.add(mesh(torno([[0, .06], [.17, .06], [.20, .075], [.285, .20], [.33, .40], [.345, .66], [.352, .675], [.345, .69], [.325, .69], [.315, .66], [.30, .60], [0, .60]]), l));
  g.add(mesh(new THREE.TorusGeometry(.145, .042, 18, 48, Math.PI * 1.25), l, [.325, .41, 0], [1, 1.12, 1], [0, 0, -Math.PI * .62])); g.add(mesh(new THREE.CylinderGeometry(.313, .313, .02, 48), M(C.cafe, .25), [0, .635, 0]));
  const k = new THREE.Group(), cr = M(C.crema, .55, { sheen: .4, sheenColor: new THREE.Color('#ffd9a8') }); k.position.y = .65; g.add(k); const P = []; for (let i = 0; i <= 120; i++) { const q = i / 120, a = q * Math.PI * 7, r = .205 * (1 - q) ** .85; P.push(new THREE.Vector3(Math.cos(a) * r, .03 + .27 * q, Math.sin(a) * r)); } k.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 260, .068, 14), cr)); k.add(mesh(esf, cr, [0, .09, 0], [.19, .13, .19])); k.add(mesh(esf, cr, [0, .31, 0], [.066, .06, .066]));
  k.add(mesh(esf, M(C.cereza, .2, { clearcoat: 1 }), [0, .40, 0], [.078, .074, .078])); k.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, .46, 0], [.015, .49, 0], [.045, .525, 0]].map(a => new THREE.Vector3(...a))), 12, .009, 8), M('#3f7d2a', .6)));
  Object.assign(g.userData, { alto: 1.12, toque: [.35, .42, .06], corona: k, lados: [.40, .50] }); return g;
}
/** Tu producto: una foto sin fondo (PNG o WebP) de pie sobre el mostrador. */
async function foto(o, carga) {
  const t = await carga(o.archivo), g = new THREE.Group(), h = 1.12, w = h * t.image.width / t.image.height, k = Math.min(1, .8 / w), m = new THREE.Mesh(new THREE.PlaneGeometry(w * k, h * k), new THREE.MeshStandardMaterial({ map: t, alphaTest: .5, side: 2, roughness: 1, envMapIntensity: .3 })); m.position.y = h * k / 2; m.castShadow = m.receiveShadow = true; g.add(m); Object.assign(g.userData, { alto: h * k, toque: [w * k * .46, h * k * .5, .05], plano: true, lados: [w * k / 2, w * k / 2] }); return g;
}
export const OBJETOS = { cactus, taza, foto };
