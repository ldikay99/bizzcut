// CÁMARA DE FOTOS 3D con luz de estudio: una clave (sombra suave), una cúpula (oscurece donde las cosas casi se tocan) y reflejos.
// El video aprobado sumaba de 40 a 80 pasadas por cuadro moviendo las luces. Aquí el borde lo limpia la tarjeta gráfica, y cada pasada trae ya
// su sombra abierta (el sombreado de kit/estudio/escena/tres.js): con pocas se llega a la misma imagen. Cuántas, según lo que se mueve: ver `pasadas`.
import { THREE, inicia, motor, lienzo as lienzoK, textura } from '/kit/estudio/escena/tres.js';
import { halton } from '/kit/estudio/escena/tiempo.js';
import { V, pone, lienzo } from './plano.js';
export { THREE };
let R; const envs = {}, RT = {};
export function prepara() { inicia(16, 16, 1); R = motor().R; return R; }
/** Reflejos de estudio: caja de luz grande arriba a la izquierda, tira de contraluz a la derecha y piso claro. */
export function entorno(id = 'estudio', { clave = 7, tira = 5, base = .55, luzTira = '#ffffff' } = {}) {
  if (envs[id]) return envs[id];
  const s = new THREE.Scene(), p = (w, h, x, y, z, i, c = '#fff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(base), side: THREE.BackSide })));
  p(9, 9, -10, 11, 7, clave); p(2.2, 14, 13, 3, -3, tira, luzTira); p(1.2, 10, -14, 2, -4, tira * .6); p(8, 1.4, 2, 1, 15, 1.6); p(3, 16, 9, 0, 11, .04); p(20, 3, 0, -9, 10, .04);
  const g = new THREE.PMREMGenerator(R), t = g.fromScene(s, .025).texture; g.dispose(); return envs[id] = t;
}
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qE = new THREE.Scene(), qC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qE.add(quad); quad.frustumCulled = false;
const vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const mSuma = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: vs, fragmentShader: 'uniform sampler2D t;uniform float k;varying vec2 u;void main(){gl_FragColor=min(texture2D(t,u),vec4(8.))*k;}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true });
const mFin = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, e: { value: 1 } }, vertexShader: vs, blending: THREE.NoBlending, depthTest: false, depthWrite: false, fragmentShader: `uniform sampler2D t;uniform float e;varying vec2 u;vec3 h(vec3 x){vec3 y=max(x-.7,0.);return min(x,.7)+.3*(1.-exp(-y/.3));}
 float r(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
 void main(){vec4 c=texture2D(t,u);float a=clamp(c.a,0.,1.);vec3 q=a>0.?c.rgb/max(a,1e-4)*e:vec3(0.);q=h(q);q=mix(q*12.92,1.055*pow(max(q,1e-5),vec3(1./2.4))-.055,step(.0031308,q));float d=(r(gl_FragCoord.xy)-.5)/255.;gl_FragColor=vec4(q*a,clamp(a+d*step(.002,a)*step(a,.995),0.,1.));}` });
const rt = (w, h, k, m = 0) => { const id = k + w + 'x' + h; if (!RT[id]) { const de = Object.keys(RT).filter(q => q[0] === k); if (de.length > 5) { RT[de[0]].dispose(); delete RT[de[0]]; } RT[id] = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: k !== 's', samples: m }); } return RT[id]; };
const direccional = (i, c, ext, mapa) => { const l = new THREE.DirectionalLight(c, i); l.castShadow = true; l.shadow.mapSize.set(mapa, mapa); Object.assign(l.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: .1, far: 80 }); l.shadow.bias = -.0006; l.shadow.normalBias = .012; return l; };

// ---------- cuántas pasadas ----------
export const CAL = { patron: false, tope: 0, gasto: [] };
/** `mov` = píxeles que recorre por cuadro lo que más se mueve; `barrido` = píxeles de desenfoque que le pone el corte a la escena entera. */
export const pasadas = (mov, barrido) => { const n = barrido > 12 ? 4 : barrido > 3 ? 6 : mov > 24 ? 6 : mov > 5 ? 8 : 12; return CAL.tope ? Math.min(n, CAL.tope) : n; };

const ORO = Math.PI * (3 - Math.sqrt(5));
/** Fotografía `objetos` en la región `g` { x, y, w, h } del cuadro y la deja en el lienzo `en`. */
function toma(g, objetos, cam, o, n, patron) {
  const { clave = [-5, 8, 7], fuerza = 2.1, radio = 1.6, cupula = 1.15, ext = 7, centro = [0, 0, 0], env = entorno(), envF = .55, expo = 1, colorClave = '#fff' } = o;
  if (!o._e) { const e = new THREE.Scene(); e.environment = env; e.environmentIntensity = envF; objetos.forEach(x => e.add(x)); const L = direccional(fuerza, colorClave, ext, 2048), Q = direccional(cupula, '#fff', ext, 1024), T = new THREE.Object3D(); e.add(L, Q, T); L.target = Q.target = T; Q.shadow.normalBias = .03; o._e = { e, L, Q, T }; }
  const { e, L, Q, T } = o._e, { E } = V, w = o.en.canvas.width, h = o.en.canvas.height, [y0, hR] = o.marco, wR = o.ancho; T.position.set(...centro); cam.aspect = wR / hR; cam.updateMatrixWorld();
  const a = rt(w, h, patron ? 'p' : 'a', patron ? 0 : 4), s = rt(w, h, 's'), base = new THREE.Vector3(...clave), lx = new THREE.Vector3().crossVectors(base, new THREE.Vector3(0, 1, .01)).normalize(), ly = new THREE.Vector3().crossVectors(lx, base).normalize();
  // cada pasada abre su sombra lo que le toca del disco de luz y del cielo; el resto lo pone la siguiente (las dos aberturas sumadas dan el disco justo)
  const abre = t => 20 * t / ext; L.shadow.radius = patron ? 1e-3 : abre(radio / base.length() / Math.sqrt(n) * 1.35); Q.shadow.radius = patron ? 1e-3 : abre(Math.tan(Math.min(1, Math.sqrt(1.4 / n))) * 1.1);
  R.setClearColor(0, 0); R.setRenderTarget(s); R.clear();
  for (let i = 1; i <= n; i++) {
    const j = (i - .5) / n; cam.setViewOffset(wR, hR, g.x - o.x0 + (halton(i, 2) - .5) / E, g.y - y0 + (halton(i, 3) - .5) / E, g.w, g.h);
    const r = (patron ? Math.sqrt(halton(i, 3)) : Math.sqrt(j * (1 - 1.8 / n))) * radio, b = patron ? halton(i, 2) * 6.2832 : i * ORO; L.position.copy(base).addScaledVector(lx, r * Math.cos(b)).addScaledVector(ly, r * Math.sin(b)).multiplyScalar(20 / base.length()).add(T.position);
    const cz = .3 + .7 * (patron ? halton(i, 5) : j), sz = Math.sqrt(1 - cz * cz), f = patron ? halton(i, 7) * 6.2832 : i * ORO + 1.1; Q.position.set(...(o.pared ? [sz * Math.cos(f), sz * Math.sin(f) * .9 + .25, cz] : [sz * Math.cos(f), cz, sz * Math.sin(f)])).multiplyScalar(20).add(T.position);
    L.shadow.intensity = Q.shadow.intensity = 1 - ((i - 1) / n + 1) * .001;
    R.setRenderTarget(a); R.clear(); R.render(e, cam); quad.material = mSuma; mSuma.uniforms.t.value = a.texture; mSuma.uniforms.k.value = 1 / n; R.autoClear = false; R.setRenderTarget(s); R.render(qE, qC); R.autoClear = true;
  }
  cam.clearViewOffset(); R.setRenderTarget(null); if (R.domElement.width !== w || R.domElement.height !== h) R.setSize(w, h, false); quad.material = mFin; mFin.uniforms.t.value = s.texture; mFin.uniforms.e.value = expo; R.clear(); R.render(qE, qC);
  o.en.globalCompositeOperation = 'copy'; o.en.drawImage(R.domElement, 0, 0); o.en.globalCompositeOperation = 'source-over';
}

// ---------- cuánto se mueve ----------
const p3 = new THREE.Vector3();
function puntos(o, objetos, cam) { // esquinas de cada pieza, ya en píxeles
  cam.aspect = o.ancho / o.marco[1]; cam.clearViewOffset(); cam.updateMatrixWorld(); const r = []; objetos.forEach(g => { g.updateMatrixWorld(true); g.traverse(m => { if (!m.isMesh || m.material.isShadowMaterial || m.isInstancedMesh) return; m.geometry.boundingBox || m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; let v = true; for (let q = m; q; q = q.parent) v &&= q.visible; for (let i = 0; i < 8; i++) { p3.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld).project(cam); r.push(v ? (p3.x + 1) / 2 * o.ancho : NaN, (1 - p3.y) / 2 * o.marco[1] + o.marco[0]); } }); }); return r;
}
const recorrido = (a, b, g) => { let d = 0; for (let i = 0; i < a.length; i += 2) { if (Number.isNaN(a[i] + b[i]) || Math.max(a[i], b[i]) < g.x - 60 || Math.min(a[i], b[i]) > g.x + g.w + 60 || Math.max(a[i + 1], b[i + 1]) < g.y - 60 || Math.min(a[i + 1], b[i + 1]) > g.y + g.h + 60) continue; d = Math.max(d, Math.hypot(b[i] - a[i], b[i + 1] - a[i + 1])); } return d; };

// ---------- 3D dentro de una escena ----------
/**
 * const f = foto3d({ objetos, cam, marco: [y0, alto], zona: [y0, y1], mascara(ctx), ...luz }); f(clave) la toma otra vez SOLO si la clave cambió: lo quieto no cuesta.
 * `marco` = franja del cuadro que cubre la cámara; `zona` = lo que de verdad se alcanza a ver (lo demás no se dibuja). Con w, h, x, y es una foto pequeña en su sitio.
 */
export function foto3d({ objetos, cam, marco, zona, mascara, w, h, x, y, z = 0, antes, ...o }) {
  const chica = w !== undefined, a = chica ? y : Math.max(V.y, zona?.[0] ?? -1e9), b = chica ? y + h : Math.min(V.y + V.h, zona?.[1] ?? 1e9), sn = (v, q) => Math.round((v - q) * V.E) / V.E + q; let g = chica ? { x: sn(x, V.x), y: sn(y, V.y), w, h } : { x: V.x, y: sn(a, V.y), w: V.w, h: b - a }; const W = Math.max(2, Math.round(g.w * V.E)), H = Math.max(2, Math.round(g.h * V.E)); g = { ...g, w: W / V.E, h: H / V.E };
  const cv = lienzo(W, H), n = pone({ ...g, lienzo: cv, z, lista: false }), ops = { marco: chica ? [y, h] : marco || [0, 1920], ancho: chica ? w : 1080, x0: chica ? x : 0, ...o, en: cv.getContext('2d', { willReadFrequently: false }) }; let ultima = null, P0 = null;
  const f = (clave = 0, extra) => {
    if (f.modo === 1) { P0 = null; f.mov = 0; } if (n.ver === false) return; // aún no aparece: no hay con qué comparar
    if (f.modo) { const p = puntos(ops, objetos, cam); if (f.modo === 1) P0 = p; else if (P0) f.mov = recorrido(P0, p, g); return; }
    const N = CAL.patron ? CAL.patron : pasadas(f.mov || 0, f.barrido || 0), k = JSON.stringify([clave, N]); if (k === ultima) return; ultima = k; antes?.(); toma(g, objetos, cam, ops, N, CAL.patron); CAL.gasto.push([W, H, N]); n.lista = true;
    if (mascara) { const c = ops.en; c.save(); c.setTransform(V.E, 0, 0, V.E, -g.x * V.E, -g.y * V.E); c.globalCompositeOperation = 'destination-in'; mascara(c, g, extra); c.restore(); } };
  f.nodo = n; f.olvida = () => { ultima = null; }; (n.padre.fotos ||= []).push(f); return f;
}
/** Se desvanece arriba hasta a % y desde b % hacia abajo, contando el cuadro de 1920. */
export const desvanece = (a, b, alto = 1920) => (c, g) => { const q = c.createLinearGradient(0, 0, 0, alto); q.addColorStop(0, a ? 'rgba(0,0,0,0)' : '#000'); q.addColorStop(a / 100, '#000'); if (b < 100) { q.addColorStop(b / 100, '#000'); q.addColorStop(1, 'rgba(0,0,0,0)'); } c.fillStyle = q; c.fillRect(g.x, g.y, g.w, g.h); };
/** Máscara de paradas sueltas [px, opacidad], de arriba abajo o de lado. */
export const franja = (ps, lado) => (c, g) => { const v = ps.map(p => p[0]), a = v[0], b = v[v.length - 1], q = lado ? c.createLinearGradient(a, 0, b, 0) : c.createLinearGradient(0, a, 0, b); ps.forEach(([p, o]) => q.addColorStop((p - a) / (b - a), `rgba(0,0,0,${o})`)); c.fillStyle = q; c.fillRect(g.x, g.y, g.w, g.h); };
export const camara = (fov, pos, mira = [0, 0, 0]) => { const c = new THREE.PerspectiveCamera(fov, 1, .1, 200); c.position.set(...pos); c.lookAt(...mira); return c; };
export const sombra = (donde = 'suelo', op = .3, col = '#1A1030', y = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ opacity: op, color: col })); m.receiveShadow = true; if (donde === 'suelo') { m.rotation.x = -Math.PI / 2; m.position.y = y; } else m.position.z = y; return m; };
export const pon = (m, p, r, s) => { p && m.position.set(...p); r && m.rotation.set(...r); s && (Array.isArray(s) ? m.scale.set(...s) : m.scale.setScalar(s)); return m; };
export const sombrea = g => { g.traverse(o => { if (o.isMesh && !(o.material instanceof THREE.ShadowMaterial)) { o.castShadow = !o.userData.fina; o.receiveShadow = true; } }); return g; };
export const malla = (g, m) => new THREE.Mesh(g, m);
export const mat = (color, rug = .5, metal = 0, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: rug, metalness: metal, ...o });
export const tex = (w, h, f) => { const t = textura(lienzoK(w, h, f)); t.anisotropy = 16; return t; };
