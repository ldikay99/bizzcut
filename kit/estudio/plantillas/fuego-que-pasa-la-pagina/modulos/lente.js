// CÁMARA CON LENTE para objetos 3D: promedia varias tomas con la cámara y la luz un poco corridas. De ahí salen el desenfoque, la sombra suave y el borde limpio.
// El sombreado del kit (kit/estudio/escena/pasadas.js) ya abre la sombra en cada toma y cada una lee puntos distintos: por eso bastan 16 donde antes iban más de 50.
import * as THREE from 'three'; import { lienzo } from './base.js'; import { conRebajas, corre, disco, turno } from '/kit/estudio/escena/pasadas.js'; export { THREE };
export const R = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.setClearColor(0, 0); R.toneMapping = THREE.NoToneMapping; conRebajas(R);
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
// ---------- entorno: cajas de luz de estudio ----------
export function entorno({ base = .16, arriba = 5, lado = 3, tinte = '#ffffff' } = {}) {
  const s = new THREE.Scene(), p = (w, h, x, y, z, i, c = '#fff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(tinte).multiplyScalar(base), side: THREE.BackSide })));
  p(12, 7, -3, 12, 3, arriba); p(3, 12, -13, 4, 2, lado); p(2, 9, 12, 5, -5, lado * .8); p(9, 2, 2, 3, 14, lado * .35);
  const g = new THREE.PMREMGenerator(R), t = g.fromScene(s, .02).texture; g.dispose(); return t;
}
// estudio de producto: ventana grande arriba, tira lateral y fondo oscuro para que los costados caigan a negro
export function entornoProducto() { const s = new THREE.Scene(), p = (w, h, x, y, z, i, c = '#fff') => { const q = lienzo(128, 128), k = q.getContext('2d'), g = k.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#fff'); g.addColorStop(1, '#3a3a3a'); k.fillStyle = g; k.fillRect(0, 0, 128, 128); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(q), color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }; s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#E6E2DA').multiplyScalar(.32), side: THREE.BackSide }))); p(9, 7, -4, 10, 6, 3.2, '#FFF9F0'); p(2.4, 14, -13, 2, 5, 2.6); p(6, 5, 12, 4, 4, .7, '#DCE8FF'); const g = new THREE.PMREMGenerator(R), t = g.fromScene(s, .02).texture; g.dispose(); return t; }
export function luzClave(x, y, z, i = 3, c = '#fff', ext = 6) { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: .1, far: 60 }); l.shadow.bias = -.0004; l.shadow.normalBias = .02; return l; }
export function sombraEn(plano, op = .35, col = '#2A2118') { const m = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: op, color: col })); m.receiveShadow = true; if (plano === 'suelo') m.rotation.x = -Math.PI / 2; return m; }
// ---------- cámara con lente ----------
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qE = new THREE.Scene(), qC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qE.add(quad); quad.frustumCulled = false;
const vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const mSuma = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: vs, fragmentShader: 'uniform sampler2D t;uniform float k;varying vec2 u;void main(){gl_FragColor=min(texture2D(t,u),vec4(12.))*k;}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true });
const mFin = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, e: { value: 1 } }, vertexShader: vs, fragmentShader: `uniform sampler2D t;uniform float e;varying vec2 u;vec3 h(vec3 x){vec3 y=max(x-.62,0.);return min(x,.62)+.38*(1.-exp(-y/.38));}
 void main(){vec4 c=texture2D(t,u);float a=clamp(c.a,0.,1.);vec3 r=a>0.?c.rgb/max(a,1e-4)*e:vec3(0.);r=h(r);r=mix(r*12.92,1.055*pow(max(r,1e-5),vec3(1./2.4))-.055,step(.0031308,r));gl_FragColor=vec4(r*a,a);}`, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
const RT = {}; const rt = (w, h, k) => { const id = k + w + 'x' + h; return RT[id] ||= new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: k === 'a', samples: k === 'a' ? 4 : 0 }); };
/** Fotografía la escena. `N` = tomas que promedia; `apertura` = desenfoque; `foco` = punto nítido; `mueve(f)` corre las cosas durante la foto. */
export function toma(w, h, escena, cam, { N = 16, apertura = 0, foco = null, luz = null, radio = .8, exposicion = 1, mueve = null } = {}) {
  const a = rt(w, h, 'a'), s = rt(w, h, 's'), p0 = cam.position.clone(), q0 = cam.quaternion.clone(), l0 = luz && luz.position.clone();
  cam.aspect = w / h; cam.updateMatrixWorld(); const F = foco || new THREE.Vector3(0, 0, -1).applyQuaternion(q0).multiplyScalar(8).add(p0), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q0), prof = F.clone().sub(p0).dot(dir), centro = p0.clone().addScaledVector(dir, prof);
  const X = new THREE.Vector3(1, 0, 0).applyQuaternion(q0), Y = new THREE.Vector3(0, 1, 0).applyQuaternion(q0), up = cam.up.clone(); cam.up.copy(Y);
  R.setRenderTarget(s); R.clear();
  for (let i = 0; i < N; i++) {
    if (mueve) mueve((i + .5) / N);
    cam.setViewOffset(w, h, ...corre(i), w, h);
    const rr = Math.sqrt(hal(i + 1, 5)) * apertura, an = hal(i + 1, 7) * 6.2832; cam.position.copy(p0).addScaledVector(X, rr * Math.cos(an)).addScaledVector(Y, rr * Math.sin(an)); if (apertura) cam.lookAt(centro);
    if (luz) { const q = disco(i, N); luz.position.set(l0.x + q.x * radio, l0.y + .6 * radio * q.x * q.y, l0.z + q.y * radio); turno([luz], i, N, true); }
    R.setRenderTarget(a); R.clear(); R.render(escena, cam);
    quad.material = mSuma; mSuma.uniforms.t.value = a.texture; mSuma.uniforms.k.value = 1 / N; R.autoClear = false; R.setRenderTarget(s); R.render(qE, qC); R.autoClear = true;
  }
  cam.position.copy(p0); cam.quaternion.copy(q0); cam.up.copy(up); cam.clearViewOffset(); if (luz) luz.position.copy(l0);
  R.setRenderTarget(null); R.setSize(w, h, false); quad.material = mFin; mFin.uniforms.t.value = s.texture; mFin.uniforms.e.value = exposicion; R.clear(); R.render(qE, qC);
  return copia(w, h);
}
const copia = (w, h) => { const c = lienzo(w, h); c.getContext('2d').drawImage(R.domElement, 0, 0); return c; };
