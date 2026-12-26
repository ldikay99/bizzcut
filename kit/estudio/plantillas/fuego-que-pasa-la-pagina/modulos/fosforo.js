// FÓSFORO EN 3D: palo de madera y cabeza rugosa con 19.000 granos. Sirve sin usar, encendido o quemado.
import { THREE } from './lente.js'; import { azar, fbm } from './base.js';
// ---------- texturas ----------
const lienzo = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 16; return t; };
const srgb = t => { t.colorSpace = THREE.SRGBColorSpace; return t; };
function texMadera(sem) { const r = azar(sem); return srgb(lienzo(1024, 96, (c, w, h) => { c.fillStyle = '#E2C08C'; c.fillRect(0, 0, w, h); for (let i = 0; i < 150; i++) { const y = r() * h, a = r(); c.strokeStyle = a < .55 ? `rgba(150,98,48,${.05 + r() * .16})` : `rgba(255,236,200,${.05 + r() * .2})`; c.lineWidth = .4 + r() * 1.8; c.beginPath(); const x = r() * w * .7; c.moveTo(x, y); c.bezierCurveTo(x + 120, y + r() * 5 - 2.5, x + 300, y + r() * 6 - 3, x + 200 + r() * 800, y + r() * 6 - 3); c.stroke(); } })); }
function texPapel() { const r = azar(3); return lienzo(512, 512, (c, w, h) => { const d = c.createImageData(w, h); for (let i = 0; i < d.data.length; i += 4) { const v = 120 + r() * 30; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } c.putImageData(d, 0, 0); }); }
const LARGO = 4.5, GRUESO = .21;
function geoCabeza(det, amp, sem) { const g = new THREE.SphereGeometry(1, det * 2, det); g.rotateZ(Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 - .16 * x - .1 * x * x, n = 1 + amp * (fbm(x * 3 + sem, y * 3, z * 3) + .55 * fbm(x * 11 + sem, y * 11, z * 11, 3)); p.setXYZ(i, x * n, y * k * n, z * k * n); } g.computeVertexNormals(); return g; }
let _m; export function materiales() { return _m ||= {
  madera: [1, 2, 3, 4].map(s => new THREE.MeshPhysicalMaterial({ map: texMadera(s), roughness: .72, bumpMap: texMadera(s), bumpScale: .6 })),
  cabeza: new THREE.MeshPhysicalMaterial({ color: '#C40810', roughness: .7, specularIntensity: .45, bumpMap: texPapel(), bumpScale: .7 }),
  quemada: new THREE.MeshPhysicalMaterial({ color: '#120C0A', roughness: .9, emissive: '#FF4A0A', emissiveIntensity: .25 }),
  fina: ['#B20A12', '#A2070F', '#BE0E16'].map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: .7, specularIntensity: .45, bumpMap: texPapel(), bumpScale: 2 })) }; }
let _gc; export function fosforo(k = 0, { quemado = false, detalle = 28, heroe = false } = {}) {
  const M = materiales(), g = new THREE.Group(); const palo = new THREE.Mesh(new THREE.BoxGeometry(LARGO, GRUESO, GRUESO, 1, 1, 1), M.madera[k % 4]); palo.position.x = -LARGO / 2;
  _gc ||= {}; const cab = new THREE.Mesh(_gc[detalle + '_' + k % 3] ||= geoCabeza(detalle, .1, k % 3 * 5), quemado ? M.quemada : M.cabeza); cab.scale.set(.36, .185, .185); cab.position.x = -.12; cab.rotation.x = k;
  if (heroe) { const M2 = fosforo['h' + quemado] ||= (() => { const m = cabezaMacro(); m.remove(m.children[2]); if (quemado) m.children.forEach((o, i) => { o.material = o.material.clone(); o.material.color.set('#fff'); o.material.roughness = 1; o.material.specularIntensity = .05; o.material.envMapIntensity = .45; o.material.clearcoat = 0; if (i) { const C = new THREE.Color(), q = azar(5); for (let j = 0; j < o.count; j++) o.setColorAt(j, C.set(q() < .62 ? '#1B120D' : q() < .7 ? '#3B2417' : '#6A4B37').multiplyScalar(.6 + .7 * q())); o.instanceColor.needsUpdate = true; } else o.material.color.set('#22140C'); }); return m; })(); const M3 = M2.parent ? M2.clone() : M2; M3.scale.set(.182, .182, .182); M3.position.x = -.1; g.add(palo, M3); } else g.add(palo, cab); g.traverse(o => { o.castShadow = o.receiveShadow = true; }); return g;
}
function rugosa(g) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + .035 * fbm(x * 26, y * 16, z * 16, 3) + .03 * Math.max(0, fbm(x * 12 + 9, y * 8, z * 8, 2)); p.setXYZ(i, x * n, y * n, z * n); } g.computeVertexNormals(); return g; }
export const cabezaFina = k => rugosa(geoCabeza(64, .05, k * 5));
export function cabezaMacro() {
  const g = new THREE.Group(), r = azar(21), base = rugosa(geoCabeza(210, .1, 3)); const mat = new THREE.MeshPhysicalMaterial({ color: '#9A040C', roughness: .62, specularIntensity: .6, clearcoat: .12, clearcoatRoughness: .3 });
  const b = new THREE.Mesh(base, mat); b.scale.set(2.1, 1.12, 1.12); g.add(b);
  const pos = base.attributes.position, nor = base.attributes.normal, n = 19000, gg = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: .45, specularIntensity: .8, clearcoat: .45, clearcoatRoughness: .2 }), n), O = new THREE.Object3D(), C = new THREE.Color();
  for (let i = 0; i < n; i++) { const k = Math.floor(r() * pos.count), x = pos.getX(k) * 2.1, y = pos.getY(k) * 1.12, z = pos.getZ(k) * 1.12, polo = Math.abs(pos.getX(k)); if ((polo > .9 && r() < .7) || fbm(x * 1.6, y * 1.6, z * 1.6, 3) < r() * .5 - .32) { i--; continue; }
    const s = .006 + .024 * Math.pow(r(), 6) + .009 * r(); O.position.set(x, y, z).addScaledVector(new THREE.Vector3(nor.getX(k), nor.getY(k), nor.getZ(k)), s * (.35 * r() - .1)); O.scale.set(s * (.7 + .7 * r()), s * (.6 + .5 * r()), s * (.7 + .7 * r())); O.rotation.set(r() * 6, r() * 6, r() * 6); O.updateMatrix(); gg.setMatrixAt(i, O.matrix); gg.setColorAt(i, C.set(r() < .012 ? '#F6D9CC' : r() < .6 ? '#C00812' : '#86040C').multiplyScalar(.7 + .6 * r())); }
  g.add(gg); const palo = new THREE.Mesh(new THREE.BoxGeometry(9, 1.12, 1.12), materiales().madera[1]); palo.position.x = -5.2; g.add(palo); g.traverse(o => { o.castShadow = o.receiveShadow = true; }); return g;
}
