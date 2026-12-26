// Cámara de fotos. Un cuadro quieto sale en dos pasadas: el borde limpio lo da el suavizado de la tarjeta y la sombra suave, el propio
// sombreado (la segunda pasada gira sus muestras y borra el grano). Si algo se mueve, suma más pasadas a lo largo del obturador: una por cada 3,5 píxeles de recorrido. Todo depende solo de t.
// 1 unidad = 100 píxeles en el plano z = 0.
import * as THREE from 'three';
import { halton, limita } from './tiempo.js';
export { THREE };
// Sombra que nace nítida donde el objeto toca y se abre al alejarse: busca quién tapa, mide a qué distancia está y abre el filtro según eso.
// Leer el mapa a saltos largos era cuatro quintas partes del trabajo de la tarjeta: cuanto más se abre el filtro, más pequeña es la copia del mapa que se lee
// (`conRebajas`). Con el filtro cerrado se lee el mapa entero, como siempre.
{ const S = THREE.ShaderChunk, a = S.shadowmap_pars_fragment, i = a.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), j = a.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'); if (i > 0 && j > i) S.shadowmap_pars_fragment = a.slice(0, i) + `#define REBAJAS 0. // conRebajas() lo sube: quien pinta con su propio renderizador y no la llama, lee el mapa entero
#if defined( SHADOWMAP_TYPE_PCF )
  bool fina = shadowIntensity > .9991; /* la intensidad trae, en sus milésimas, qué pasada es */ int nb = fina ? 12 : 7, ns_ = fina ? 26 : 10; float sr = abs(shadowRadius), sesgo = shadowRadius > 1. || shadowRadius < 0. ? .15 : 0.; /* el cielo, muy abierto, no se tapa a sí mismo en lo curvo; el signo también lo pide (pasadas.js) */ // varias pasadas se reparten las muestras
  float pa = fract((1. - shadowIntensity) * 1000. + .25), /* cada pasada, con anillos propios además del giro */ gi = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + pa) * 6.2832, zs = 0., ns = 0.; vec2 dn = vec2(cos(gi), sin(gi)); mat2 gm = mat2(-.7374, .6755, -.6755, -.7374); float am = min(sr * .16, .2), lb = floor(clamp(log2(am * shadowMapSize.x / 16.), 0., REBAJAS)); vec2 cb = shadowCoord.xy + (exp2(lb) - 1.) * .5 / shadowMapSize;
  for (int i = 0; i < 12; i++) { if (i >= nb) break; dn = gm * dn; float ra = sqrt((float(i) + pa) / float(nb)) * am, zb = unpackRGBAToDepth(textureLod(shadowMap, cb + dn * ra, lb)); if (zb < shadowCoord.z - ra * sesgo) { zs += zb; ns += 1.; } }
  if (ns > .5) { float pe = clamp((shadowCoord.z - zs / ns) * 79. * sr / 40., .7 / shadowMapSize.x, .12); float lp = floor(clamp(log2(pe * shadowMapSize.x / 16.), 0., REBAJAS)); vec2 cp = shadowCoord.xy + (exp2(lp) - 1.) * .5 / shadowMapSize; shadow = 0.;
    for (int i = 0; i < 26; i++) { if (i >= ns_) break; dn = gm * dn; float ra = sqrt((float(i) + pa) / float(ns_)) * pe; shadow += step(shadowCoord.z - ra * sesgo, unpackRGBAToDepth(textureLod(shadowMap, cp + dn * ra, lp))); } shadow /= float(ns_); }
` + a.slice(j); }
export const U = 100, LEJOS = 30; // píxeles por unidad y distancia de la cámara al plano z = 0
export const color = c => new THREE.Color(c);
let R, W, H, E, rts = {};
export const motor = () => ({ R, W, H, E });
export function inicia(w, h, escala) {
  W = w; H = h; E = escala; if (!R) { R = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace; conRebajas(R); }
  R.setPixelRatio(1); R.setSize(Math.round(w * escala), Math.round(h * escala), false); Object.values(rts).forEach(r => r.dispose()); rts = {}; return R.domElement;
}
/** Cada mapa de sombra lleva copias a la mitad, al cuarto… que se rehacen con él. Se copian puntos sueltos: promediar profundidades daría una que no existe. De cada cuatro se toma siempre el de la esquina (por eso el «- 1»), y al leer se compensa ese corrimiento. Se llama una vez, antes de dibujar. */
export function conRebajas(R) {
  THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('#define REBAJAS 0.', '#define REBAJAS 5.'); const S = R.shadowMap, pinta = S.render, gl = R.getContext(), HASTA = 5;
  S.render = (luces, escena, camara) => {
    for (const { shadow: s } of luces) if (s && !s.map && !s.isPointLightShadow) { const w = s.mapSize.x, h = s.mapSize.y; s.map = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestMipmapNearestFilter, magFilter: THREE.NearestFilter }); s.map.texture.mipmaps = Array.from({ length: Math.floor(Math.log2(Math.max(w, h))) + 1 }, () => ({})); s.camera.updateProjectionMatrix(); }
    const nuevas = S.autoUpdate || S.needsUpdate ? luces.filter(l => l.shadow && (l.shadow.autoUpdate || l.shadow.needsUpdate)) : []; pinta.call(S, luces, escena, camara); if (!nuevas.length) return;
    const antes = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    for (const { shadow: { map: m } } of nuevas) { const F = R.properties.get(m).__webglFramebuffer; if (!Array.isArray(F)) continue; for (let k = 1; k <= HASTA && k < F.length; k++) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F[k - 1]); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F[k]); gl.blitFramebuffer(0, 0, (m.width >> k - 1) - 1, (m.height >> k - 1) - 1, 0, 0, m.width >> k, m.height >> k, gl.COLOR_BUFFER_BIT, gl.NEAREST); } }
    gl.bindFramebuffer(gl.FRAMEBUFFER, antes);
  };
}
export const pantallaX = x => x / U + 0, X = px => (px - W / 2) / U, Y = py => (H / 2 - py) / U, D = px => px / U;
const rt = (n, z) => rts[n] ||= new THREE.WebGLRenderTarget(R.domElement.width, R.domElement.height, { type: THREE.HalfFloatType, depthBuffer: z, samples: z ? 4 : 0 });
export const lienzo = (w, h, f) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); f?.(c.getContext('2d'), c.width, c.height); return c; };
export const textura = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };

// ---------- reflejos de estudio: caja de luz grande del lado de la luz, tira de contraluz y suelo del color del fondo ----------
const envs = {};
export function reflejos(T) {
  const k = T.id + T.tono; if (envs[k]) return envs[k]; const s = new THREE.Scene(), l = T.luz, os = T.fondo.brasa || T.fondo.tipo === 'relieve', sx = Math.sign(l.dir[0]);
  const p = (w, h, x, y, z, i, c = '#fff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), new THREE.MeshBasicMaterial({ color: color(T.color.fondo2).lerp(color('#ffffff'), os ? .02 : .4).multiplyScalar(os ? .6 : .6), side: THREE.BackSide })));
  p(9, 8, sx * 10, 11, 7, os ? 2.2 : 5.5, l.colorClave); p(2, 14, -sx * 13, 3, -3, os ? 1.4 : 3.6, l.contra[0]?.color || '#ffffff'); p(10, 1.2, 1, 2, 16, os ? .5 : 1.3); p(26, 3, 0, -9, 10, .12, T.color.fondo2); p(3, 16, -sx * 9, 0, 12, .06);
  const g = new THREE.PMREMGenerator(R), t = g.fromScene(s, .03).texture; g.dispose(); return envs[k] = t;
}

// ---------- materiales ----------
/** Canto encendido: lo que mira a la luz se aclara con su color; lo que le da la espalda, no. */
function filo(m, T, k) {
  const l = T.luz, P = T._foco, c = { value: color(l.punto || l.contra[0]?.color || l.colorClave) }, u = { value: k }, cerca = { value: l.punto ? 1 : 0 };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { kFoco: P, kColor: c, kFuerza: u, kCerca: cerca }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 kP; varying vec3 kN;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 kq = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nkq = instanceMatrix * kq;\n#endif\nkP = (modelMatrix * kq).xyz; kN = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 kP; varying vec3 kN; uniform vec3 kFoco, kColor; uniform float kFuerza, kCerca;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    { vec3 n = normalize(kN), v = normalize(cameraPosition - kP), L = normalize(kFoco - kP); float d = distance(kFoco, kP), a = mix(1., 1. / (1. + pow(d / 3.4, 2.)), kCerca), b = pow(1. - abs(dot(n, v)), 1.6); totalEmissiveRadiance += kColor * kFuerza * a * b * pow(max(dot(n, L), 0.), 1.2); }`);
  }; m.customProgramCacheKey = () => 'filo'; return m;
}
export function material(T, c, o = {}) {
  if ((T.fondo.tipo === 'relieve' || T.fondo.brasa) && !o.emissive && !o.metalness) o = { ...o, emissive: o.map ? '#ffffff' : c, emissiveMap: o.map || null, emissiveIntensity: T.fondo.brasa ? .22 : .5 };
  const M = T.material, m = new THREE.MeshPhysicalMaterial({ color: c, roughness: M.rug, metalness: M.metal, clearcoat: M.barniz, clearcoatRoughness: .28, envMap: reflejos(T), envMapIntensity: .32, dithering: true, ...o }); return filo(m, T, (o.filo ?? 1) * M.filo * 2.2);
}
/** Material de paredes y suelos: la sombra toma el color de sombra del estilo, no gris. */
export function pared(T, map) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, dithering: true }); if (T.fondo.brasa || T.fondo.tipo === 'relieve') return m; const a = color(T.color.fondo), b = color(T.sombra), q = (x, y) => Math.min(1, x / Math.max(.02, y)), S = { value: new THREE.Vector3(q(b.r, a.r), q(b.g, a.g), q(b.b, a.b)) }, A = { value: 1 - T.luz.clave }, L = T._libres ||= { value: [0, 1, 2].map(() => new THREE.Vector4(-9e3, -9e3, 1, 1)) }, P = { value: new THREE.Vector2(E, H) }; // `libres`: cajas de texto donde la sombra se afloja, como quien rebota luz sobre la frase
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { kS: S, kA: A, kL: L, kP: P }); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 kS; uniform float kA; uniform vec4 kL[3]; uniform vec2 kP;').replace('#include <opaque_fragment>', 'float kr = dot(outgoingLight, vec3(.3333)) / max(dot(diffuseColor.rgb, vec3(.3333)), 1e-3), kk = (kr - kA) / (1. - kA), kb = 0.; vec2 kq = vec2(gl_FragCoord.x / kP.x, kP.y - gl_FragCoord.y / kP.x); for (int i = 0; i < 3; i++) kb = max(kb, 1. - smoothstep(0., 360., length(max(abs(kq - kL[i].xy) - kL[i].zw, vec2(0.))))); kk = mix(kk, max(kk, 1.), .8 * kb); outgoingLight = diffuseColor.rgb * mix(kS, vec3(1.), clamp(kk, 0., 1.)) * (1. - .55 * clamp(-kk, 0., 1.));\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'pared'; return m;
}
export const metal = (T, c = '#d2d2d8', rug = .24) => new THREE.MeshStandardMaterial({ color: c, roughness: rug, metalness: 1, envMap: reflejos(T), envMapIntensity: 1.5 });
export const emisor = (c, k = 1) => new THREE.MeshBasicMaterial({ color: color(c).multiplyScalar(k) });

// ---------- formas ----------
export const rr = (P, w, h, r, x = 0, y = 0) => { const a = x - w / 2, b = y - h / 2, q = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3); P.moveTo(a + q, b); P.lineTo(a + w - q, b); P.absarc(a + w - q, b + q, q, -Math.PI / 2, 0); P.lineTo(a + w, b + h - q); P.absarc(a + w - q, b + h - q, q, 0, Math.PI / 2); P.lineTo(a + q, b + h); P.absarc(a + q, b + h - q, q, Math.PI / 2, Math.PI); P.lineTo(a, b + q); P.absarc(a + q, b + q, q, Math.PI, Math.PI * 1.5); return P; };
/** Figura con grosor y canto redondeado; el frente queda en z = +d/2 y su UV cubre w×h. */
export function extruye(formas, d, bisel, w, h, seg = 5) {
  const g = new THREE.ExtrudeGeometry(formas, { depth: Math.max(.001, d - 2 * bisel), bevelEnabled: bisel > 0, bevelSize: bisel, bevelThickness: bisel, bevelOffset: -bisel, bevelSegments: seg, curveSegments: 20 }); g.translate(0, 0, -(d - 2 * bisel) / 2);
  if (w) { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); } return g;
}
export const losa = (w, h, d, r, bisel = Math.min(.05, d * .3)) => extruye(rr(new THREE.Shape(), w, h, r), d, bisel, w, h);
/** Caja con las seis caras y los cantos redondeados. UV por cara. */
export function cajaR(w, h, d, r = .05, n = 4) {
  const K = n * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, K, K, K), p = g.attributes.position, q = g.attributes.normal, u = g.attributes.uv, S = [w, h, d], M = S.map(s => s / 2 - r), v = [0, 0, 0], c = [0, 0, 0];
  const eje = (t, m) => { const i = Math.round((t + .5) * K); return i <= n ? -m - r * Math.cos(i / n * Math.PI / 2) : i >= K - n ? m + r * Math.cos((K - i) / n * Math.PI / 2) : 0; };
  for (let i = 0; i < p.count; i++) {
    const N = [q.getX(i), q.getY(i), q.getZ(i)]; v[0] = eje(p.getX(i), M[0]); v[1] = eje(p.getY(i), M[1]); v[2] = eje(p.getZ(i), M[2]); for (let k = 0; k < 3; k++) c[k] = limita(v[k], -M[k], M[k]);
    const e = v.map((a, k) => a - c[k]), l = Math.hypot(...e), nn = l < 1e-5 ? N : e.map(a => a / l); p.setXYZ(i, c[0] + nn[0] * r, c[1] + nn[1] * r, c[2] + nn[2] * r); q.setXYZ(i, ...nn);
    if (Math.abs(N[0]) > .5) u.setXY(i, .5 - Math.sign(N[0]) * v[2] / d, .5 + v[1] / h); else if (Math.abs(N[1]) > .5) u.setXY(i, .5 + v[0] / w, .5 - Math.sign(N[1]) * v[2] / d); else u.setXY(i, .5 + Math.sign(N[2]) * v[0] / w, .5 + v[1] / h);
  } return g;
}
export const malla = (g, m, p, r) => { const o = new THREE.Mesh(g, m); if (p) o.position.set(...p); if (r) o.rotation.set(...r); o.castShadow = o.receiveShadow = true; return o; };
export const grupo = (...h) => { const g = new THREE.Group(); h.flat().forEach(x => x && g.add(x)); return g; };
export const sinSombra = o => { o.traverse(m => { m.castShadow = false; }); return o; };
export const tubo = (pts, r, m, n = 48) => malla(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, 12), m);
/** Halo corto alrededor de algo que emite luz: cae rápido, sin rayos ni neblina. */
const halos = {};
export function halo(c, radio, k = 1) {
  const t = halos.t ||= textura(lienzo(256, 256, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); for (let i = 0; i <= 20; i++) { const r = i / 20; g.addColorStop(r, `rgba(255,255,255,${(Math.exp(-r * r * 9) * .75 + Math.exp(-r * 5) * .25) * (1 - r) ** 1.5})`); } x.fillStyle = g; x.fillRect(0, 0, w, w); }), false);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radio * 2, radio * 2), new THREE.MeshBasicMaterial({ map: t, color: color(c).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.renderOrder = 5; return m;
}

export const CIELO = { r: 1.8, pos: [0, 14, 30], k: .7 }; // sombra del cielo: muy abierta, oscurece donde las cosas casi se tocan
// ---------- plató: escena con una luz principal, cielo y contraluces ----------
export function plato(T, { mapa } = {}) {
  const e = new THREE.Scene(), l = T.luz, dir = new THREE.Vector3(...l.dir), cos = dir.clone().normalize().z, amb = 1 - l.clave;
  const clave = new THREE.SpotLight(l.colorClave, l.clave * Math.PI / cos, 0, .42, 0, 0); clave.castShadow = true; clave.shadow.mapSize.set(2048, 2048); clave.shadow.camera.near = 20; clave.shadow.camera.far = 90; clave.shadow.bias = -.0004; clave.shadow.normalBias = .03; clave.shadow.radius = l.blando * .085; if (mapa) clave.map = mapa;
  const cielo = new THREE.DirectionalLight('#ffffff', amb * .5 * Math.PI / .66 * CIELO.k); cielo.castShadow = true; cielo.shadow.mapSize.set(1024, 1024); Object.assign(cielo.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 80 }); cielo.shadow.bias = -.0006; cielo.shadow.normalBias = .05; cielo.shadow.radius = CIELO.r; cielo.position.set(...CIELO.pos);
  const plano = new THREE.AmbientLight('#ffffff', amb * .5 * Math.PI); const S = color(l.colorSombra), n = Math.max(S.r, S.g, S.b); const tinte = new THREE.Color(S.r / n, S.g / n, S.b / n).lerp(color('#ffffff'), T.fondo.brasa || T.fondo.tipo === 'relieve' ? 0 : .35); cielo.color.copy(tinte); plano.color.copy(tinte);
  e.add(clave, clave.target, cielo, cielo.target, plano); const contra = l.contra.map(c => { const d = new THREE.DirectionalLight(c.color, c.fuerza); d.position.set(...c.pos); e.add(d); return d; });
  return { e, clave, cielo, plano, contra, dir: dir.normalize().multiplyScalar(45), blando: l.blando, centro: new THREE.Vector3(0, 0, 0), brillo: 1, base: { clave: clave.intensity, cielo: cielo.intensity, plano: plano.intensity, contra: contra.map(c => c.intensity) } };
}
export function brillo(P, k, kc = k) { P.clave.intensity = P.base.clave * k; P.cielo.intensity = P.base.cielo * k; P.plano.intensity = P.base.plano * k; P.contra.forEach((c, i) => { c.intensity = P.base.contra[i] * kc; }); }

const cam = new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = true;
/** Encuadre como una ventana en z = 0: lo que está en ese plano no se mueve en pantalla aunque la cámara camine; lo demás hace paralaje. */
function encuadra({ x = 0, y = 0, zoom = 1, fx = 0, fy = 0, sy = 0, lejos = LEJOS }, jx, jy) {
  const n = 1, f = 120, w = W / U / zoom, h = H / U / zoom, cx = fx * (1 - 1 / zoom) + jx * w / R.domElement.width, cy = sy + fy * (1 - 1 / zoom) + jy * h / R.domElement.height, q = n / lejos;
  cam.position.set(x, y, lejos); cam.rotation.set(0, 0, 0); cam.projectionMatrix.makePerspective((cx - w / 2 - x) * q, (cx + w / 2 - x) * q, (cy + h / 2 - y) * q, (cy - h / 2 - y) * q, n, f); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true);
}
const cuadro = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), esC = new THREE.Scene(), caC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); cuadro.frustumCulled = false; esC.add(cuadro);
export const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const suma = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, k: { value: 1 } }, vertexShader: VS, fragmentShader: 'uniform sampler2D a;uniform float k;varying vec2 v;void main(){gl_FragColor=min(texture2D(a,v),vec4(6.))*k;}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true });
export const pasa = (m, destino = null) => { cuadro.material = m; R.setRenderTarget(destino); R.render(esC, caC); };
const PASO = 3.5, TOPE = 32, MINIMO = 2, esq = new THREE.Vector3(); let antes = [];
/** Mayor recorrido en píxeles de lo que se ve entre dos instantes: una malla de puntos por pieza y la cámara misma. */
function recorrido(P, mueve, encuadre, a, b) {
  const lista = (t, guarda) => {
    mueve(t); encuadra(encuadre(t), 0, 0); P.e.updateMatrixWorld(true); let n = 0, d = 0; const w = R.domElement.width / 2, h = R.domElement.height / 2;
    const punto = () => { esq.project(cam); const x = esq.x, y = esq.y; if (guarda) { antes[n] = x; antes[n + 1] = y; } else { const x0 = antes[n], y0 = antes[n + 1]; if ((Math.abs(x) < 1.1 && Math.abs(y) < 1.1) || (Math.abs(x0) < 1.1 && Math.abs(y0) < 1.1)) d = Math.max(d, Math.hypot((x - x0) * w, (y - y0) * h)); } n += 2; };
    for (const z of [0, -4]) for (let i = 0; i < 9; i++) { esq.set((i % 3 - 1) * W / U * .5, (Math.floor(i / 3) - 1) * H / U * .5, z); punto(); }
    P.piezas.forEach(m => { let v = true; for (let q = m; q; q = q.parent) if (!q.visible) { v = false; break; } const c = m.geometry.boundingBox; for (let i = 0; i < 27; i++) { if (!v) { if (guarda) antes[n] = antes[n + 1] = 9; n += 2; continue; } esq.set(c.min.x + (c.max.x - c.min.x) * (i % 3) / 2, c.min.y + (c.max.y - c.min.y) * (Math.floor(i / 3) % 3) / 2, c.min.z + (c.max.z - c.min.z) * Math.floor(i / 9) / 2).applyMatrix4(m.matrixWorld); if (!guarda && antes[n] === 9) { n += 2; continue; } punto(); } });
    return d;
  };
  if (!P.piezas) { P.piezas = []; P.e.traverse(m => { if (m.isMesh && !m.isInstancedMesh && !m.material.isMeshLambertMaterial) { m.geometry.boundingBox || m.geometry.computeBoundingBox(); P.piezas.push(m); } }); }
  lista(a, true); return lista(b, false);
}
/**
 * Fotografía `plato` en el instante t y devuelve la textura. mueve(t) coloca todo; encuadre(t) da la cámara. `obturador` en segundos; `N` = tope de pasadas.
 */
export function fotografia(P, t, { mueve, encuadre, N = TOPE, obturador = 1 / 60, destino = 0 }) {
  const a = rt('pasada', true), s = rt('suma' + destino, false), d = obturador > 0 && N > 1 ? recorrido(P, mueve, encuadre, t - obturador / 2, t + obturador / 2) : 0, n = Math.min(N, Math.max(MINIMO, Math.ceil(d / PASO))); fotografia.n = n; fotografia.d = d;
  P.clave.position.copy(P.dir).add(P.centro); P.clave.target.position.copy(P.centro);
  R.setRenderTarget(s); R.setClearColor(0, 0); R.clear();
  for (let i = 0; i < n; i++) {
    const q = n > 1 ? t + ((i + .5) / n - .5) * obturador : t; mueve(q); encuadra(encuadre(q), n > 1 ? halton(i + 1, 2) - .5 : 0, n > 1 ? halton(i + 1, 3) - .5 : 0); P.clave.shadow.intensity = P.cielo.shadow.intensity = 1 - (i / n + (n > 3 ? 1 : 0)) * .001;
    R.setRenderTarget(a); R.setClearColor(0, 1); R.clear(); R.render(P.e, cam); suma.uniforms.a.value = a.texture; suma.uniforms.k.value = 1 / n; R.autoClear = false; pasa(suma, s); R.autoClear = true;
  }
  if (n > 1) { mueve(t); encuadra(encuadre(t), 0, 0); } P.e.updateMatrixWorld(true); return s.texture;
}
/** Compila a la vez los materiales de varios platós: la espera se hace una sola vez. */
export const compila = ps => Promise.all(ps.map(p => R.compileAsync(p.e, cam)));
/** Punto del mundo → píxeles del cuadro, con el último encuadre. */
const rayo = new THREE.Raycaster();
/** ¿La lámina es transparente justo ahí? Un icono dibujado sobre un plano solo tapa donde tiene tinta. */
const calado = (mapa, uv, canal) => { const c = mapa?.image; if (!uv || !c?.getContext) return false; const u = mapa.transformUv(uv.clone()), x = Math.min(c.width - 1, Math.max(0, Math.floor(u.x * c.width))), y = Math.min(c.height - 1, Math.max(0, Math.floor(u.y * c.height))); return c.getContext('2d').getImageData(x, y, 1, 1).data[canal] < 90; };
/** Qué hay entre la cámara y un punto del mundo: la pieza de `raiz` que lo tapa, o nada. `propia` es la que lleva el punto. */
export function delante(v, raiz, propia) {
  const o = cam.getWorldPosition(new THREE.Vector3()), d = v.clone().sub(o), l = d.length(); rayo.set(o, d.normalize()); rayo.far = l - .04;
  for (const h of rayo.intersectObject(raiz, true)) { const m = [].concat(h.object.material)[0]; if (!m || m.transparent && m.opacity < .7 || m.transmission > .3 || m.blending !== THREE.NormalBlending || m.colorWrite === false || m.transparent && (calado(m.map, h.uv, 3) || calado(m.alphaMap, h.uv, 1))) continue; let g = h.object, ve = true; while (g && g.parent !== raiz) { ve &&= g.visible; g = g.parent; } if (g && ve && g.visible && g !== propia) return g; } return null;
}
export function aPantalla(v) { const p = v.clone().project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; }
