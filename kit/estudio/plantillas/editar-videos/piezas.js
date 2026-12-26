// Piezas del decorado: rótulos en relieve, tarjetas, mostrador, logo. Coordenadas en píxeles del cuadro 1080×1920.
import * as THREE from 'three';
import { texto, imagenFormas } from './traza.js';
export const CAM = { y: 2.1, z: 11, alto: 4.2, foco: .4 };
export const px = (x, y, z = 0) => { const k = CAM.alto / 1920 * (CAM.z - z) / (CAM.z - CAM.foco); return [(x - 540) * k, CAM.y + (960 - y) * k, z]; };
export const u = (n, z = 0) => n * CAM.alto / 1920 * (CAM.z - z) / (CAM.z - CAM.foco);
export const mat = (c, r = .55, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, envMapIntensity: .5, ...o });
export const sombra = o => { o.traverse(q => { if (q.isMesh) q.castShadow = q.receiveShadow = true; }); return o; };
export const marcas = { lista: [], letra: { fam: 'Letra', peso: 800 } }; // textos de la escena que se está armando: los mide revisa()
// rótulo: letras en relieve separadas de la pared. y = línea base
export function rotulo(t, { x = 540, y = 960, tam = 200, z = .05, prof = .05, color = '#15110d', canto, brilla = 0, ancla = 'centro', ancho, giro = 0, r = .38, min = 72, rol = 'frase', mide = true } = {}) {
  const T = texto(t, marcas.letra); if (ancho && tam * T.ancho > ancho) { const n = ancho / T.ancho; if (n < tam * .93 && ancla === 'centro') y -= (tam - n) * .34; tam = n; } /* si no cabe, se achica en su sitio; revisa() avisa si queda pequeño */ const e = u(tam, z), bv = Math.min(.012, e * .02);
  const g = letras(T.formas, prof / e, bv / e);  const m = new THREE.Mesh(g, [mat(color, r, { clearcoat: .12, clearcoatRoughness: .45, envMapIntensity: .05, specularIntensity: .25, emissive: color, emissiveIntensity: brilla }), mat(canto ?? color, .5)]); m.castShadow = m.receiveShadow = true; m.scale.setScalar(e);
  const G = new THREE.Group(); G.position.set(...px(x, y, z)); G.rotation.z = giro; m.position.x = -(ancla === 'centro' ? T.ancho / 2 : ancla === 'der' ? T.ancho : 0) * e; G.add(m); G.userData = { ancho: T.ancho * tam, tam, sube: T.sube * tam }; if (mide) marcas.lista.push({ t, m, tam, min, rol }); return G;
}
// foto pegada: deshace la curva de tono para que se vea igual que cuando se tomó
export function foto(map, brillo = '#fff') { const m = new THREE.MeshBasicMaterial({ map, color: brillo }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, .72 - .28 * log(max(vec3(.02), 1. - (diffuseColor.rgb - .72) / .28)), step(.72, diffuseColor.rgb));'); }; return m; }
// extruye letra por letra. El bisel de three.js puede tapar huecos finos (E, v, o): se mide la cara y, si no cuadra, se afina el bisel
function letras(fs, prof, bv) {
  const A = THREE.ShapeUtils.area, per = p => p.reduce((x, q, i) => x + q.distanceTo(p[(i + 1) % p.length]), 0), trozos = [];
  for (const f of fs) { const p = f.getPoints(), hs = f.holes.map(h => h.getPoints()), area = Math.abs(A(p)) - hs.reduce((x, h) => x + Math.abs(A(h)), 0), largo = per(p) + hs.reduce((x, h) => x + per(h), 0); let g;
    for (const k of [1, .6, .35, .15, 0]) { const b = bv * k; g = new THREE.ExtrudeGeometry(f, { depth: prof, bevelEnabled: k > 0, bevelThickness: bv, bevelSize: b * .7, bevelOffset: -b * .35, bevelSegments: 2, curveSegments: 1 }); const P = g.attributes.position; g.computeBoundingBox(); const z = g.boundingBox.max.z; let a = 0; for (let q = 0; q < P.count; q += 3) if ([0, 1, 2].every(m => Math.abs(P.getZ(q + m) - z) < 1e-5)) a += Math.abs((P.getX(q + 1) - P.getX(q)) * (P.getY(q + 2) - P.getY(q)) - (P.getX(q + 2) - P.getX(q)) * (P.getY(q + 1) - P.getY(q))) / 2; if (Math.abs(a - (area - largo * b * .35)) < .0012 + area * .006) break; }
    trozos.push(g); }
  const G = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv']) { const L = [[], []]; for (const g of trozos) for (const q of g.groups) { const a = g.attributes[n]; L[q.materialIndex].push(a.array.subarray(q.start * a.itemSize, (q.start + q.count) * a.itemSize)); } const todo = L.flat(), out = new Float32Array(todo.reduce((x, t) => x + t.length, 0)); let o = 0; for (const t of todo) { out.set(t, o); o += t.length; } const it = trozos[0].attributes[n].itemSize; G.setAttribute(n, new THREE.BufferAttribute(out, it)); if (n === 'position') { const c = L[0].reduce((x, t) => x + t.length, 0) / 3; G.clearGroups(); G.addGroup(0, c, 0); G.addGroup(c, out.length / 3 - c, 1); } }
  return G;
}
export function redondo(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; }
// tarjeta: caja con esquinas redondas; (x,y) = centro en px
export function placa({ x = 540, y = 960, w = 400, h = 200, r = 36, z = .04, prof = .06, color = '#fff', rug = .45, giro = 0, tex, m } = {}) {
  const W = u(w, z + prof), H = u(h, z + prof), g = new THREE.ExtrudeGeometry(redondo(W, H, u(r, z)), { depth: prof, bevelEnabled: true, bevelThickness: .01, bevelSize: .01, bevelOffset: -.01, bevelSegments: 4, curveSegments: 14 });
  if (tex) { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, tex.u0 + (p.getX(i) / W + .5) * (tex.u1 - tex.u0), tex.v0 + (p.getY(i) / H + .5) * (tex.v1 - tex.v0)); }
  const cara = m ?? (tex ? foto(tex.map, tex.brillo) : mat(color, rug, { clearcoat: .15, clearcoatRoughness: .3, envMapIntensity: .12, specularIntensity: .4 })); const o = new THREE.Mesh(g, [cara, tex ? mat(tex.canto ?? '#fff8e8', .5) : mat(color, rug)]); o.castShadow = o.receiveShadow = true; o.position.set(...px(x, y, z)); o.rotation.z = giro; return o;
}
// une varias piezas en un grupo con su eje en (x,y) px, para moverlas juntas
export function junta(objs, x, y, z = .06) { const G = new THREE.Group(); G.position.set(...px(x, y, z)); G.userData.base = G.position.clone(); objs.forEach(o => { o.position.sub(G.position); G.add(o); }); return G; }
export function decorado({ pared = '#ffc400', mostrador = pared, conMostrador = true } = {}) {
  const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), mat(pared, .9, { envMapIntensity: .15 })); p.position.y = 2; g.add(p);
  if (conMostrador) { const s = redondo(9, 1.2, .06), m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 5 }), mat(mostrador, .55, { envMapIntensity: .3 })); m.position.set(0, -.12, .95); g.add(m); }
  return sombra(g);
}
/** El logo de la marca en relieve, con sus propios colores; h = alto en px; (x,y) = centro. Sin archivo, el nombre en letras. */
export async function logo(marca, { x = 540, y = 400, h = 120, ancho = 500, z = .1, prof = .02, color = '#113250' } = {}) {
  if (!marca.logo) { const r = rotulo(marca.nombre || 'Tu marca', { x, y: y + h * .3, tam: h * .85, ancho, z, prof, color, min: 56, rol: 'apoyo' }); return r; }
  const L = await imagenFormas(marca.logo); if (L.ancho < 1.6 && marca.nombre && ancho) { const w = h * L.ancho, r = rotulo(marca.nombre, { x, y: y + 30, tam: 88, ancho: ancho - w - 28, ancla: 'izq', z, prof, color, min: 50, rol: 'apoyo' }), t = w + 28 + r.userData.ancho; r.position.x = px(x - t / 2 + w + 28, 0, z)[0]; return junta([await logo(marca, { x: x - t / 2 + w / 2, y, h, ancho: 0, z, prof, color }), r], x, y, z); } /* un símbolo solo va con el nombre al lado */ if (ancho) h = Math.min(h, ancho / L.ancho); const e = u(h, z), t = new THREE.CanvasTexture(L.lienzo); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(1 / L.ancho, 1);
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(L.formas, { depth: prof / e, bevelEnabled: false }), [foto(t), mat(color, .6, { envMapIntensity: 0 })]); m.castShadow = m.receiveShadow = true; m.scale.setScalar(e); m.position.set(-L.ancho * e / 2, -e / 2, 0); const G = new THREE.Group(); G.add(m); G.position.set(...px(x, y, z)); return G;
}
/** La máquina que edita: un robot propio, o la figura del archivo que digas, en relieve. Devuelve además por dónde entran las tomas y sus luces. */
export async function maquina(figura, color) {
  const G = [], z = .05, izq = [[300, 796], [196, 926], [146, 1056], [196, 1186], [300, 1316]], cable = []; let borde = 452, luces = [];
  if (figura) { const L = await imagenFormas(figura), h = Math.min(640, 520 / L.ancho), e = u(h, z), m = new THREE.Mesh(new THREE.ExtrudeGeometry(L.formas, { depth: .16 / e, bevelEnabled: true, bevelThickness: .012 / e, bevelSize: .008 / e, bevelSegments: 3 }), mat(color, .5, { clearcoat: .2, clearcoatRoughness: .4, envMapIntensity: .08, specularIntensity: .3 })); m.scale.setScalar(e); const w = L.ancho * h, c = px(980 - w / 2, 1056 + h / 2, z); m.position.set(c[0] - L.ancho * e / 2, c[1], z); m.castShadow = m.receiveShadow = true; G.push(m); borde = 980 - w * .72; }
  else { const c = '#ffffff', caja = (x, y, w, h, r, prof, zz = z, col = color) => { const o = placa({ x, y, w, h, r, prof, z: zz, color: col, rug: .5 }); G.push(o); return o; }; caja(706, 726, 34, 100, 16, .1); caja(706, 678, 86, 86, 42, .16); caja(706, 1060, 508, 580, 150, .16); caja(972, 1060, 70, 210, 34, .12);
    luces = [[612, 984, 124, 156, 60], [800, 984, 124, 156, 60], [612, 1204, 96, 46, 22], [706, 1204, 96, 46, 22], [800, 1204, 96, 46, 22]].map(([x, y, w, h, r]) => { caja(x, y, w + 26, h + 26, Math.min(r + 13, (h + 26) / 2 - 1), .02, z + .155, '#' + new THREE.Color(color).multiplyScalar(.45).getHexString()); const m = placa({ x, y, w, h, r, z: z + .17, prof: .03, m: new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0 }) }); m.castShadow = false; G.push(m); if (h > 100) G.push(placa({ x: x - 20, y: y + 6, w: 58, h: 78, r: 28, z: z + .205, prof: .015, color: '#0b1020' })); return { material: m.material[0] }; }); }
  const entra = [936, 996, 1056, 1116, 1176].map(y => [borde + 40, y]); // cada casilla, con su cable hasta la máquina
  izq.forEach(([x, y], i) => { const [bx, by] = entra[i], P = [[x, y], [x + (bx - x) * .34, y], [x + (bx - x) * .62, by], [bx, by]].map(([a, b]) => new THREE.Vector3(...px(a, b, z + .06))), t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P, false, 'centripetal'), 40, u(13), 12), mat(color, .5)); t.castShadow = t.receiveShadow = true; cable.push(new THREE.CatmullRomCurve3(P, false, 'centripetal')); G.push(t, placa({ x, y, w: 116, h: 116, r: 26, z, prof: .12, color, rug: .5 })); });
  return { g: junta(G, 640, 1056, z), casillas: izq, entra, luces };
}
