// Fotografía una sola vez un objeto 3D y lo deja en un lienzo con fondo transparente: para lo que después se compone como imagen (el fósforo, un icono de metal).
import { THREE, VS, pasa, motor, lienzo } from '../tres.js';
import { halton } from '../tiempo.js';
const suma = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: VS, fragmentShader: 'uniform sampler2D t;uniform float k;varying vec2 v;void main(){gl_FragColor=min(texture2D(t,v),vec4(12.))*k;}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true });
const fin = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, e: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false, blending: THREE.NoBlending, fragmentShader: `uniform sampler2D t;uniform float e;varying vec2 v;vec3 h(vec3 x){vec3 y=max(x-.62,0.);return min(x,.62)+.38*(1.-exp(-y/.38));}
void main(){vec4 c=texture2D(t,v);float a=clamp(c.a,0.,1.);vec3 r=a>0.?c.rgb/max(a,1e-4)*e:vec3(0.);r=h(r);r=mix(r*12.92,1.055*pow(max(r,1e-5),vec3(1./2.4))-.055,step(.0031308,r));gl_FragColor=vec4(r,a);}` });
/** `N`: tomas que promedia; `apertura` y `foco`: desenfoque de lente; `luz` y `radio`: sombra blanda. */
export function fotoFija(w, h, escena, cam, { N = 24, apertura = 0, foco, luz, radio = .8, exposicion = 1 } = {}) {
  const { R } = motor(), O = { depthBuffer: false }, a = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }), s = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, ...O }), f = new THREE.WebGLRenderTarget(w, h, O), p0 = cam.position.clone(), q0 = cam.quaternion.clone(), l0 = luz?.position.clone();
  cam.aspect = w / h; cam.updateMatrixWorld(); const F = foco || new THREE.Vector3(0, 0, -1).applyQuaternion(q0).multiplyScalar(8).add(p0), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q0), prof = F.clone().sub(p0).dot(dir), centro = p0.clone().addScaledVector(dir, prof), X = new THREE.Vector3(1, 0, 0).applyQuaternion(q0), Y = new THREE.Vector3(0, 1, 0).applyQuaternion(q0), up = cam.up.clone(); cam.up.copy(Y); R.setRenderTarget(s); R.setClearColor(0, 0); R.clear();
  for (let i = 0; i < N; i++) {
    cam.setViewOffset(w, h, halton(i + 1, 2) - .5, halton(i + 1, 3) - .5, w, h); const rr = Math.sqrt(halton(i + 1, 5)) * apertura, an = halton(i + 1, 7) * 6.2832; cam.position.copy(p0).addScaledVector(X, rr * Math.cos(an)).addScaledVector(Y, rr * Math.sin(an)); if (apertura) cam.lookAt(centro);
    if (luz) { const q = Math.sqrt(halton(i + 1, 3)) * radio, b = halton(i + 1, 2) * 6.2832; luz.position.set(l0.x + q * Math.cos(b), l0.y + q * .3 * Math.sin(b * 2), l0.z + q * Math.sin(b)); }
    R.setRenderTarget(a); R.setClearColor(0, 0); R.clear(); R.render(escena, cam); suma.uniforms.t.value = a.texture; suma.uniforms.k.value = 1 / N; R.autoClear = false; pasa(suma, s); R.autoClear = true;
  }
  cam.position.copy(p0); cam.quaternion.copy(q0); cam.up.copy(up); cam.clearViewOffset(); if (luz) luz.position.copy(l0); fin.uniforms.t.value = s.texture; fin.uniforms.e.value = exposicion; pasa(fin, f); const d = new Uint8Array(w * h * 4); R.readRenderTargetPixels(f, 0, 0, w, h, d); [a, s, f].forEach(r => r.dispose());
  return lienzo(w, h, x => { const I = x.createImageData(w, h); for (let y = 0; y < h; y++) I.data.set(d.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); x.putImageData(I, 0, 0); });
}
