// Render por acumulación: varias pasadas con el sol y el cielo movidos dan sombras suaves y oclusión reales. Cuántas, según lo que se mueve (escena/pasadas.js).
import * as THREE from 'three';
import { abre, conRebajas, corre, disco, turno } from '/kit/estudio/escena/pasadas.js';
export let R;
export function inicia(w, h) {
  R = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  R.setPixelRatio(1); R.setSize(w, h, false); R.shadowMap.enabled = true; R.localClippingEnabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.info.autoReset = true; conRebajas(R);
  return R.domElement;
}
// ventana proyectada: textura de luz con marcos y borde blando
const ventanas = new Map();
export function cookie(o = {}) { const k = JSON.stringify(o); if (!ventanas.has(k)) ventanas.set(k, ventana(o)); return ventanas.get(k); }
function ventana({ cols = 2, filas = 3, x = .5, y = .5, w = .46, h = .62, marco = .035, blur = 7, giro = 0, fuera = 0 } = {}) {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  const f = Math.round(fuera * 255); g.fillStyle = `rgb(${f},${f},${f})`; g.fillRect(0, 0, N, N); g.filter = `blur(${blur}px)`; g.translate(x * N, y * N); g.rotate(giro); g.fillStyle = '#fff';
  const cw = w * N / cols, ch = h * N / filas, m = marco * N;
  for (let i = 0; i < cols; i++) for (let j = 0; j < filas; j++) g.fillRect(-w * N / 2 + i * cw + m / 2, -h * N / 2 + j * ch + m / 2, cw - m, ch - m);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
const cielos = new Map();
export function entorno(escena, o = {}) { const k = JSON.stringify(o); if (!cielos.has(k)) cielos.set(k, reflejo(o)); escena.environment = cielos.get(k); }
function reflejo({ suelo = 0x888888, cielo = 0xffffff, panel = 6, izq = -1 } = {}) {
  const e = new THREE.Scene(); e.background = new THREE.Color(cielo).multiplyScalar(.35);
  const p = (w, h, x, y, z, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m); };
  p(3.2, 6, izq * 6, 3, 4, panel); p(5, 1.6, 2, 7, 3, panel * .5); p(1, 5, -izq * 7, 1, 2, panel * .35);
  const s = new THREE.Mesh(new THREE.CircleGeometry(12, 32), new THREE.MeshBasicMaterial({ color: suelo })); s.rotation.x = -Math.PI / 2; s.position.y = -3; e.add(s);
  const g = new THREE.PMREMGenerator(R); return g.fromScene(e, .03).texture;
}
const vs = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const cuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), camQ = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), esQ = new THREE.Scene(); cuad.frustumCulled = false; esQ.add(cuad);
const suma = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: 'varying vec2 v;uniform sampler2D b;uniform float k;void main(){gl_FragColor=min(texture2D(b,v),vec4(24.))*k;}', uniforms: { b: { value: null }, k: { value: 1 } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
// Resplandor: lo que pasa del umbral, repartido en una campana de 67 px. Se calcula a un cuarto del tamaño y en dos barridas: es tan ancho que no se nota, y cuesta cien veces menos.
const brilla = new THREE.ShaderMaterial({ vertexShader: vs, depthTest: false, uniforms: { a: { value: null }, ex: { value: 1 }, umbral: { value: 1 }, px: { value: new THREE.Vector2() } }, fragmentShader: 'varying vec2 v;uniform sampler2D a;uniform float ex,umbral;uniform vec2 px;vec3 q(float x,float y){return max(texture2D(a,v+vec2(x,y)*px).rgb*ex-umbral,0.);}void main(){gl_FragColor=vec4((q(-1.,-1.)+q(1.,-1.)+q(-1.,1.)+q(1.,1.))*.25,1.);}' });
const campana = new THREE.ShaderMaterial({ vertexShader: vs, depthTest: false, uniforms: { a: { value: null }, d: { value: new THREE.Vector2() } }, fragmentShader: 'varying vec2 v;uniform sampler2D a;uniform vec2 d;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-20;i<=20;i++){float x=float(i)*8.,k=exp(-x*x/9000.);s+=texture2D(a,v+d*x).rgb*k;w+=k;}gl_FragColor=vec4(s/w,1.);}' });
const fin = new THREE.ShaderMaterial({
  vertexShader: vs, depthTest: false, uniforms: { a: { value: null }, b: { value: null }, ex: { value: 1 }, vin: { value: .12 }, halo: { value: .0 }, semilla: { value: 1 } },
  fragmentShader: `varying vec2 v;uniform sampler2D a,b;uniform float ex,vin,halo,semilla;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+semilla)*43758.5453);}
  vec3 hom(vec3 x){vec3 y=x;vec3 t=vec3(.72);return mix(y,t+(1.-t)*(1.-exp(-(y-t)/(1.-t))),step(t,y));}
  void main(){vec3 c=texture2D(a,v).rgb*ex;
   if(halo>0.)c+=halo*texture2D(b,v).rgb;
   vec2 d=v-.5;c*=1.-vin*smoothstep(.25,.8,length(d*vec2(.9,1.)));
   c=hom(max(c,0.));c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
   c+=(h(gl_FragCoord.xy)-.5)*.010;gl_FragColor=vec4(c,1.);}` });
const rt = (w, h, z) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: z, samples: z ? 4 : 0, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
// luces vivas: sol (ventana), cielo que recorre la media esfera, rebote y lámpara. pon() cambia la hora; mueve(i, n) da la pasada i de n
export function luces(escena, { ventana, lampara } = {}) {
  const sol = new THREE.SpotLight('#fff', 3, 0, .235, 0, 0); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.camera.near = 4; sol.shadow.camera.far = 40; sol.shadow.bias = -.0004; sol.shadow.normalBias = .012; sol.map = cookie({ fuera: .05, ...ventana }); escena.add(sol, sol.target);
  const cie = new THREE.DirectionalLight('#fff', 1); cie.castShadow = true; cie.shadow.mapSize.set(1024, 1024); const c = cie.shadow.camera, q = 3.6; c.left = -q; c.right = q; c.top = q; c.bottom = -q; c.near = 1; c.far = 30; cie.shadow.bias = -.001; cie.shadow.normalBias = .02; escena.add(cie, cie.target);
  const hem = new THREE.HemisphereLight(0xffffff, 0xffffff, .3); escena.add(hem); let lam = null;
  if (lampara) { lam = new THREE.SpotLight('#ffb36b', 0, 0, .24, 1, 0); lam.castShadow = true; lam.shadow.mapSize.set(1024, 1024); lam.shadow.camera.near = .3; lam.shadow.camera.far = 20; lam.shadow.bias = -.0005; lam.shadow.normalBias = .012; escena.add(lam, lam.target); }
  const S = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), d = new THREE.Vector3(); let yc = 2;
  return {
    pon(t, { hacia, camY = 2.1 } = {}) { const T = hacia ?? t.hacia; sol.color.copy(t.sol); sol.intensity = t.f; sol.target.position.set(...T); S.set(t.lado + T[0], T[1] + t.alto, 13); d.copy(S).sub(sol.target.position).normalize(); u.set(0, 1, 0).cross(d).normalize(); w.copy(d).cross(u); cie.color.copy(t.cielo); cie.intensity = t.c; hem.groundColor.copy(t.rebote ?? t.pared); hem.intensity = .55 * t.c / 1.75; escena.environmentIntensity = Math.min(1, t.c / 1.2); yc = camY - .1; cie.target.position.set(0, yc, .5); if (lam) { lam.intensity = t.lam ?? 0; lam.position.set(1.7, 1.3, 4.2); lam.target.position.set(...(lampara.hacia)); lam.visible = lam.intensity > .01; } },
    // cada pasada pone la luz en un punto y abre la sombra lo que le toca; la suma es la luz entera
    mueve(i, n) {
      const q = disco(i, n), r = .34; sol.position.copy(S).addScaledVector(u, q.x * r).addScaledVector(w, q.y * r); const p = i * 2.399963 + 1.1, z = Math.sqrt(1 - (i + .5) / n), s = Math.sqrt(1 - z * z); d.set(Math.cos(p) * s, Math.sin(p) * s * .8 + .28, z + .12).normalize(); cie.position.set(d.x * 12, yc + d.y * 12, .5 + d.z * 12); if (lam) lam.position.set(1.7 + q.x * r * .9, 1.3 + q.y * r * .9, 4.2);
      abre(sol, r * q.abre / S.distanceTo(sol.target.position)); abre(cie, Math.tan(Math.min(1, 1.2 / Math.sqrt(n))), true); if (lam) abre(lam, r * .9 * q.abre / lam.position.distanceTo(lam.target.position)); turno(lam ? [sol, cie, lam] : [sol, cie], i, n);
    },
  };
}
export function camara({ y = 2.1, x = 0, z = 11, alto = 4.2, foco = .4, rol = 0, mira } = {}) {
  const c = new THREE.PerspectiveCamera(2 * Math.atan(alto / 2 / (z - foco)) * 180 / Math.PI, 1080 / 1920, .5, 60); c.position.set(x, y, z); c.lookAt(...(mira ?? [x, y, 0])); c.rotateZ(rol); c.updateMatrixWorld(); return c;
}
const juegos = new Map(); // un juego de lienzos por tamaño: el cuadro y las tomas pequeñas
const juego = (w, h) => { const k = w + 'x' + h; if (!juegos.has(k)) { if (juegos.size > 4) { const [q, j] = juegos.entries().next().value; [j.a, j.b, ...j.c].forEach(t => t.dispose()); juegos.delete(q); } juegos.set(k, { a: rt(w, h, true), b: rt(w, h), c: [0, 1].map(() => rt(Math.max(1, w >> 2), Math.max(1, h >> 2))) }); } return juegos.get(k); };
/** Una imagen = n pasadas sumadas. `vista` es la ventana del cuadro 1080×1920 que se ve: { x, y, w, h }; así cada formato encuadra sin deformar. */
export function pinta(escena, cam, mueve, { n = 12, w, h, vista = { x: 0, y: 0, w: 1080, h: 1080 * h / w, todo: 1080 * h / w }, ex = 1, vin = .12, halo = 0, umbral = 1, destino = null } = {}) {
  const { a, b, c: [c1, c2] } = juego(w, h), k = w / vista.w, pasa = (m, d) => { cuad.material = m; R.setRenderTarget(d); R.render(esQ, camQ); }; R.setRenderTarget(b); R.setClearColor(0, 0); R.clear();
  for (let i = 0; i < n; i++) {
    const c = mueve(i, n) ?? cam, [jx, jy] = corre(i); c.setViewOffset(1080 * k, (vista.todo ?? 1920) * k, vista.x * k + jx, vista.y * k + jy, w, h); c.updateMatrixWorld(); R.setRenderTarget(a); R.render(escena, c); c.clearViewOffset();
    suma.uniforms.b.value = a.texture; suma.uniforms.k.value = 1 / n; R.autoClear = false; pasa(suma, b); R.autoClear = true;
  }
  if (halo > 0) { const q = brilla.uniforms, z = campana.uniforms; q.a.value = b.texture; q.ex.value = ex; q.umbral.value = umbral; q.px.value.set(1 / w, 1 / h); pasa(brilla, c1); z.a.value = c1.texture; z.d.value.set(k / w, 0); pasa(campana, c2); z.a.value = c2.texture; z.d.value.set(0, k / h); pasa(campana, c1); }
  const f = fin.uniforms; f.a.value = b.texture; f.b.value = c1.texture; f.ex.value = ex; f.vin.value = vin; f.halo.value = halo; pasa(fin, destino); R.setRenderTarget(null);
}
/** La misma imagen, guardada como textura para ponerla dentro de otra escena. */
export function retrata(escena, cam, mueve, { w, h, ...o }) {
  const d = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }), p = new Uint8Array(w * h * 4); pinta(escena, cam, mueve, { ...o, w, h, destino: d }); R.readRenderTargetPixels(d, 0, 0, w, h, p); d.dispose();
  const t = new THREE.DataTexture(p, w, h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t;
}
