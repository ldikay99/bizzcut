// EL MUNDO DEL LOOK C: materiales a contraluz y objetos enormes. 1 unidad = 100 px a la altura del objeto.
import { grupo, cajaR, losa, rr } from '/kit/estudio/escena/tres.js';
import { THREE, camara, sombra, pon, malla, mat, entorno, sombrea, tex } from './foto.js';
import { escribe, LETRAS } from './plano.js';
let C; export let ROJO; export const prepara = p => { C = p; ROJO = C.K('#D92000'); };
LETRAS.N = { fam: 'Titulo', peso: 700, ls: -.03 }; // la misma letra, sin ensanchar
const lista = g => sombrea(g);
export const fov = (alto, d) => 2 * Math.atan(alto / 2 / d) * 57.2958, Y = y => (960 - y) / 100;
const contra = () => entorno('contra', { clave: 2.2, tira: 15, base: .5, luzTira: C.Q('#7FFFF2') });
export const CONTRA = o => ({ clave: [3.2, 7.5, -4.5], fuerza: 3.4, colorClave: C.Q('#C9FFF8'), cupula: 2.1, radio: 1.2, ext: 9, envF: .5, env: contra(), ...o });
export const LATERAL = o => CONTRA({ clave: [1.2, 4.6, -6], fuerza: 3, radio: .7, ext: 13, ...o });
export const rojo = (c = ROJO, o = {}) => mat(c, .34, 0, { emissive: c, emissiveIntensity: .42, clearcoat: .3, clearcoatRoughness: .3, envMapIntensity: .3, envMap: contra(), specularIntensity: .5, ...o });
export const claro = (o = {}) => mat('#FFFFFF', .5, 0, { emissive: '#FFFFFF', emissiveIntensity: .52, envMap: contra(), envMapIntensity: .3, ...o });
export const oscuro = (o = {}) => mat(C.K('#1C1413'), .32, .1, { envMap: contra(), envMapIntensity: .8, clearcoat: .6, clearcoatRoughness: .2, ...o });
export const metal = (c = '#E9DDD8', r = .22) => mat(C.K(c), r, 1, { envMap: entorno(), envMapIntensity: 1.6 });
/** Letra ancha centrada en (cx, cy), sin pasar de px ni del ancho w. */
export const esc = (x, txt, cx, cy, px, { w, cl = 'A', al = 'center', k = C.tinta, ...o } = {}) => escribe(x, txt, cx, cy - px * .017, px, cl, k, { al, ancho: w, ...o });
/** Cara impresa: lámina fina delante de un objeto. dibuja(x, ancho, alto) en píxeles de pantalla (100 por unidad). */
export const cara = (w, h, z, dibuja, { e = .4, k = 1.6, rug = .5 } = {}) => { const t = tex(w * 100 * k, h * 100 * k, x => { x.scale(k, k); dibuja(x, w * 100, h * 100); }), p = malla(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: rug, emissive: '#fff', emissiveMap: t, emissiveIntensity: e })); p.position.z = z; p.userData.fina = 1; return p; };
export const frontal = (d = 26) => camara(fov(19.2, d), [0, 0, d], [0, 0, 0]);
/** Piso con horizonte: la cámara mira recto a H unidades del suelo; `hz` = píxel del horizonte. */
export const piso = (H, hz, d = 26) => ({ cam: camara(fov(19.2, d), [0, H, d], [0, H, 0]), marco: [hz - 960, 1920] });
export const suelo = (op = .34) => sombra('suelo', op, C.Q('#0C2F2D'), 0);
const cil = (r, h, n = 64) => new THREE.CylinderGeometry(r, r, h, n);

export const bolas = () => [0, 1, 2].map(() => sombrea(grupo(malla(new THREE.SphereGeometry(1.6, 96, 64), rojo(ROJO, { roughness: .5, clearcoat: 0, envMapIntensity: .55, specularIntensity: .8 })))));
/** Tambor de ocho caras con las cuatro preguntas. */
export function tambor(Q) { const n = 8, r = 3.3, an = 2 * Math.PI / n, g = grupo();
  for (let i = 0; i < n; i++) { const al = 2 * r * Math.tan(an / 2) - .1, v = i % 2 === 0, p = cara(7.9, al, .156, (x, W, H) => esc(x, Q[(i + 4) % 4], W / 2, H * .53, H * .74, { w: W * .88, k: v ? C.sv : C.tinta }), { k: 2.2, e: v ? .4 : 0 }), q = grupo(malla(losa(7.9, al, .3, .2, .05), rojo(v ? ROJO : '#FFFFFF', { emissiveIntensity: v ? .42 : .5 })), p); q.position.z = r; g.add(pon(grupo(q), null, [i * an, 0, 0])); }
  for (const x of [-4.15, 4.15]) g.add(pon(malla(cil(3.1, .16, 90), metal()), [x, 0, 0], [0, 0, Math.PI / 2])); return lista(g); }
// reloj de arena: `pone(a, b, c)` deja la arena entre las alturas a y b, y un montón hasta c en el otro lado
export function relojArena() { const P = [[.86, 1.3], [.88, .95], [.74, .55], [.3, .16], [.1, 0], [.3, -.16], [.74, -.55], [.88, -.95], [.86, -1.3]].map(([x, y]) => new THREE.Vector2(x, y)), cr = new THREE.SplineCurve(P).getPoints(120);
  const radio = y => { for (let i = 1; i < cr.length; i++) if (cr[i].y <= y) { const a = cr[i - 1], b = cr[i], k = (y - a.y) / (b.y - a.y || 1); return a.x + (b.x - a.x) * k; } return .86; };
  const vid = malla(new THREE.LatheGeometry(cr, 96), new THREE.MeshPhysicalMaterial({ color: C.Q('#0B3B37'), transparent: true, opacity: .1, roughness: .3, envMap: contra(), envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false })); vid.userData.fina = 1; vid.renderOrder = 3;
  const n = 40, m = 72, ar = mat(C.K('#3A130A'), .85, 0, { emissive: C.K('#2A0C05'), emissiveIntensity: .6, side: THREE.DoubleSide, envMap: contra(), envMapIntensity: .12 }), monton = () => { const ge = new THREE.LatheGeometry(Array.from({ length: n }, (_, i) => new THREE.Vector2(.5, i / n)), m), q = malla(ge, ar); q.frustumCulled = false; return q; }, A = monton(), B = monton();
  const llena = (q, a, b, punta) => { q.visible = Math.abs(b - a) > .02; if (!q.visible) return; const p = q.geometry.attributes.position; for (let i = 0; i <= m; i++) for (let j = 0; j < n; j++) { const y = j === n - 1 ? b + punta : a + (b - a) * j / (n - 2), r = j === n - 1 ? 0 : radio(j === 0 ? a : y) * .93, f = i / m * 6.28318; p.setXYZ(i * n + j, r * Math.sin(f), y, r * Math.cos(f)); } p.needsUpdate = true; q.geometry.computeVertexNormals(); };
  const hilo = malla(new THREE.CylinderGeometry(.03, .03, 1, 10), ar), g = grupo(vid, A, B, hilo); for (const y of [1.42, -1.42]) { g.add(pon(malla(new THREE.CylinderGeometry(1.14, 1.14, .24, 96), rojo()), [0, y, 0])); g.add(pon(malla(new THREE.CylinderGeometry(.98, .98, .06, 96), rojo(C.K('#B91A00'))), [0, y - Math.sign(y) * .15, 0])); }
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.add(pon(malla(new THREE.CylinderGeometry(.06, .06, 2.7, 24), rojo()), [Math.cos(a) * 1.0, 0, Math.sin(a) * 1.0])); } lista(g);
  g.userData.pone = (a, b, c, corre) => { llena(A, a, b, b < -.05 ? .16 * Math.min(1, (b + 1.28)) : 0); llena(B, 1.28, c, c < 1.2 ? -.18 : 0); hilo.visible = corre > 0; hilo.scale.y = Math.max(.01, c - .18); hilo.position.y = Math.max(.01, c - .18) / 2; }; return g; }

/** Ficha redonda colgada, con un dato corto. */
export function etiqueta(txt) { const e = grupo(lista(grupo(pon(malla(new THREE.CylinderGeometry(1.12, 1.12, .2, 90), rojo()), [0, -1.5, 0], [Math.PI / 2, 0, 0]), pon(cara(2.2, 2.2, .106, (x, w, h) => esc(x, txt, w / 2, h / 2, 158, { w: w * .8, k: C.sv })), [0, -1.5, .106])))); e.add(malla(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-.1, .98, -1.4], [-.04, .5, -.9], [0, 0, -.1], [0, -.42, .06]].map(p => new THREE.Vector3(...p))), 30, .028, 8), claro())); return e; }   // la talla, colgada del gancho
export const cajaTexto = (w, h, d, dibuja, m, z = {}) => lista(grupo(malla(cajaR(w, h, d, .07), m), cara(w, h, d / 2 + .006, dibuja, z)));

// interruptor de pared: dos caras en ángulo sobre un eje. rotación +A = apagado, -A = encendido
export function interruptor(arriba, abajo) { const A = .165, W = 7.3, h = 3.42, g = grupo(), eje = grupo(), s = rr(new THREE.Shape(), 8.7, 8.1, .7), ho = rr(new THREE.Path(), W + .16, 2 * h + .16, .34); s.holes.push(ho);
  const marco = new THREE.ExtrudeGeometry(s, { depth: .7, bevelEnabled: true, bevelSize: .12, bevelThickness: .14, bevelSegments: 8, curveSegments: 32 }); g.add(pon(malla(marco, claro({ emissiveIntensity: .5 })), [0, 0, -.62])); g.add(pon(malla(new THREE.PlaneGeometry(W + .3, 2 * h + .3), mat(C.Q('#0E1717'), .9)), [0, 0, -.6]));
  const mitad = (sg, m, dib) => { const q = grupo(malla(losa(W, h, .7, .24, .07), m), cara(W, h, .356, dib)); q.position.set(0, sg * h / 2, -.35); const r = grupo(q); r.rotation.x = -sg * A; return r; }; eje.add(mitad(1, claro({ emissiveIntensity: .36 }), arriba), mitad(-1, rojo(), abajo)); eje.position.z = .5; g.add(eje); lista(g); g.userData = { eje, A }; return g; }

export function pin() { const s = new THREE.Shape(), r = 2.75, cy = 1.35, ty = -4.1, a = Math.asin(r / (cy - ty)); s.moveTo(-.12, ty + .1); s.quadraticCurveTo(0, ty - .06, .12, ty + .1); const px = r * Math.cos(a), py = cy - r * Math.sin(a); s.bezierCurveTo(.9, ty + 1.9, px - .8, py - 1.38, px, py); s.absarc(0, cy, r, -a, Math.PI + a, false); s.bezierCurveTo(-px + .8, py - 1.38, -.9, ty + 1.9, -.12, ty + .1); const h = new THREE.Path(); h.absarc(0, cy, 1.4, 0, Math.PI * 2, false); s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: .9, bevelEnabled: true, bevelSize: .3, bevelThickness: .42, bevelSegments: 14, curveSegments: 72 }); g.translate(0, 0, -.45); return sombrea(grupo(malla(g, rojo(ROJO, { roughness: .5, clearcoat: 0, envMapIntensity: .5 })))); }

// camión de frente
/** Placa blanca de pie, con un dato. */
export const letrero = (w, h, dibuja) => lista(grupo(malla(losa(w, h, .12, .16, .03), claro({ emissiveIntensity: .5 })), cara(w, h, .066, dibuja)));
export function camionFrente(placa) { const g = grupo(), b = claro({ emissiveIntensity: .4 }), r = rojo(), o = oscuro(), m = metal('#DDE3E3', .25), pl = (geo, mm, p, ro) => { const q = pon(malla(geo, mm), p, ro); g.add(q); return q; };
  pl(cajaR(8.3, 6.5, 9, .16), b, [0, 4.55, -5.6]); for (const x of [-3.9, 3.9]) pl(cajaR(.3, 6.5, .3, .1), m, [x, 4.55, -1.15]); pl(cajaR(8.3, .3, .3, .1), m, [0, 7.7, -1.15]);
  pl(cajaR(7.0, 4.9, 2.6, .5, 8), r, [0, 3.5, 0]); pl(cajaR(6.6, .5, 1.6, .2), r, [0, 5.95, -.1]); pl(losa(6.2, 1.95, .3, .42, .08), o, [0, 4.55, 1.22], [-.06, 0, 0]); g.add(pon(malla(losa(5.7, .06, .05, .02, .01), o), [0, 3.5, 1.42]));
  const refl = cara(6.2, 1.95, 0, (x, W, H) => { x.beginPath(); x.roundRect(8, 8, W - 16, H - 16, 36); x.clip(); const q = x.createLinearGradient(0, 0, W, H); q.addColorStop(0, C.Q('#A0FFF6') + '80'); q.addColorStop(.34, C.a + '29'); q.addColorStop(.35, C.a + '00'); q.addColorStop(.62, C.a + '00'); q.addColorStop(.63, C.Q('#A0FFF6') + '33'); q.addColorStop(.8, C.Q('#A0FFF6') + '0D'); x.fillStyle = q; x.fillRect(0, 0, W, H); x.lineCap = 'round'; x.strokeStyle = '#0A0505'; x.lineWidth = 9; for (const [a, c] of [[150, 300], [390, 540]]) { x.beginPath(); x.moveTo(a, H - 12); x.lineTo(c - 60, H - 92); x.stroke(); } }, { e: .5 }); g.add(pon(refl, [0, 4.55, 1.385], [-.06, 0, 0]));
  for (let i = 0; i < 4; i++) pl(cajaR(3.5, .14, .14, .05), i ? o : m, [0, 3.05 - i * .27, 1.34]); for (const s of [-1, 1]) { pl(losa(1.25, .82, .3, .3, .08), m, [s * 2.68, 2.55, 1.24]); const f = malla(losa(1.02, .6, .2, .22, .06), new THREE.MeshPhysicalMaterial({ color: '#fff', emissive: C.Q('#EFFFFC'), emissiveIntensity: 1.1, roughness: .2 })); g.add(pon(f, [s * 2.68, 2.55, 1.38])); pl(cajaR(.5, 1.5, .5, .16), o, [s * 4.15, 4.55, .7]); pl(cajaR(.9, .12, .12, .05), o, [s * 3.75, 5.1, .6]); pl(cajaR(.9, .12, .12, .05), o, [s * 3.75, 4.0, .6]); pl(new THREE.CylinderGeometry(.98, .98, .9, 64), o, [s * 3.0, .98, -.1], [0, 0, Math.PI / 2]); pl(new THREE.CylinderGeometry(.98, .98, 1.3, 64), o, [s * 3.3, .98, -7], [0, 0, Math.PI / 2]); }
  pl(cajaR(8.1, 1.5, .8, .2), o, [0, 1.3, 1.2]); g.add(pon(letrero(7.3, 1.2, placa), [0, 1.3, 1.68])); return lista(g); }

export function bolsaTexto(w, h, d, dibuja) { const g = grupo(malla(cajaR(w, h, d, .1), rojo()), cara(w, h, d / 2 + .006, dibuja)), t = claro({ emissiveIntensity: .5 });
  for (const z of [d / 2 + .02, -d / 2 - .02]) { g.add(pon(malla(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-1.7, h / 2 - .7, .12], [-1.68, h / 2 + .5, .06], [-1.1, h / 2 + 1.45, 0], [0, h / 2 + 1.75, 0], [1.1, h / 2 + 1.45, 0], [1.68, h / 2 + .5, .06], [1.7, h / 2 - .7, .12]].map(p => new THREE.Vector3(...p))), 90, .11, 16), t), [0, 0, z], [0, z < 0 ? Math.PI : 0, 0])); for (const x of [-1.7, 1.7]) g.add(pon(malla(new THREE.CylinderGeometry(.22, .22, .1, 32), metal()), [x, h / 2 - .7, z], [Math.PI / 2, 0, 0])); } return lista(g); }

// rollo de papel que se desenrolla hacia abajo; `baja(y)` = píxel hasta donde va el papel
export function rolloPapel(w, y0, y1, dibuja) { const H = (y1 - y0) / 100, hoja = cara(w, H, 0, dibuja, { e: .6, rug: .8 }); hoja.material.side = THREE.DoubleSide; hoja.geometry = new THREE.PlaneGeometry(w, 1); hoja.frustumCulled = false; delete hoja.userData.fina; hoja.material.transparent = false;
  const papel = claro({ emissiveIntensity: .4, roughness: .8 }), tl = tex(1024, 64, (x, a, b) => { x.fillStyle = '#fff'; x.fillRect(0, 0, a, b); x.fillStyle = 'rgba(20,60,58,.10)'; for (let i = 0; i < 6; i++) x.fillRect(i * a / 6, 0, 5, b); }); const pr = claro({ map: tl, emissiveMap: tl, emissiveIntensity: .4, roughness: .8 });
  const esp = tex(700, 700, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 700, 700); x.strokeStyle = 'rgba(40,70,68,.35)'; x.lineWidth = 2.5; x.beginPath(); for (let a = 0; a < 6.283 * 26; a += .05) { const r = 90 + a * 1.58; x.lineTo(350 + Math.cos(a) * r, 350 + Math.sin(a) * r); } x.stroke(); }); const lado = claro({ map: esp, emissiveMap: esp, emissiveIntensity: .3 });
  const cil = malla(new THREE.CylinderGeometry(1, 1, w, 120), [pr, lado, lado]), nuc = malla(new THREE.CylinderGeometry(.5, .5, w + 1.1, 60), rojo()), ro = grupo(pon(cil, null, [0, 0, Math.PI / 2]), pon(nuc, null, [0, 0, Math.PI / 2])), g = sombrea(grupo(hoja, ro));
  g.userData.baja = y => { const k = (y - y0) / (y1 - y0), p = hoja.geometry.attributes.position, u = hoja.geometry.attributes.uv; for (let i = 0; i < 4; i++) { p.setY(i, i < 2 ? Y(y0) : Y(y)); p.setZ(i, 0); u.setY(i, i < 2 ? 1 : 1 - k); } p.needsUpdate = u.needsUpdate = true; hoja.geometry.computeVertexNormals(); const R = 1.75 - .5 * k; cil.scale.set(R, 1, R); ro.position.set(0, Y(y), R - .01); ro.rotation.x = (y / 100) / R; }; return g; }
