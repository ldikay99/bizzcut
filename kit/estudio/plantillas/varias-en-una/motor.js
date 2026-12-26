// Cámara de cine: cada cuadro es la media de varias fotos con la lente, la luz y el instante apenas movidos. De ahí salen a la vez el
// desenfoque de movimiento (obturador de 180°), el de profundidad, la penumbra y el borde limpio. Todo depende solo del segundo.
import * as THREE from 'three';
export { THREE };
export const tinta = c => new THREE.Color(c), lienzo = (w, h, f) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); f?.(c.getContext('2d'), c.width, c.height); return c; };
export const textura = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 16; return t; };
let R, W, H, E, una, suma; export const motor = () => ({ R, W, H, E });
export function inicia(w, h, escala) {
  W = w; H = h; E = escala; R = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); const a = Math.round(w * escala), b = Math.round(h * escala);
  R.setPixelRatio(1); R.setSize(a, b, false); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.transmissionResolutionScale = .6;
  const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.LinearSRGBColorSpace }; una = new THREE.WebGLRenderTarget(a, b, o); una.isXRRenderTarget = true; // así cada material aplica su tono (los iconos guardan su color exacto) y la media se hace en lineal
  suma = new THREE.WebGLRenderTarget(a, b, { ...o, type: THREE.FloatType, depthBuffer: false }); return R.domElement;
}
const plana = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', hoja = m => { const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q); return s; };
const mSuma = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, k: { value: 1 } }, vertexShader: VS, fragmentShader: 'varying vec2 v;uniform sampler2D a;uniform float k;void main(){gl_FragColor=vec4(min(texture2D(a,v).rgb,vec3(4.))*k,1.);}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, toneMapped: false });
// revelado: esquinas más oscuras, sombra suave detrás de cada frase, la frase encima y un tramado mínimo para que el negro no salga a franjas
const mFin = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, c: { value: null }, z0: { value: new THREE.Vector4() }, z1: { value: new THREE.Vector4() }, kz: { value: new THREE.Vector4() }, q: { value: new THREE.Vector2() }, vi: { value: 1 }, con: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false, fragmentShader: `varying vec2 v;uniform sampler2D a,c;uniform vec4 z0,z1,kz;uniform vec2 q;uniform float vi,con;
float az(vec2 p){vec3 r=fract(vec3(p.xyx)*.1031);r+=dot(r,r.yzx+33.33);return fract((r.x+r.y)*r.z);}
float velo(vec4 z,float s){vec2 p=vec2(v.x,1.-v.y)*q,d=max(max(z.xy-p,p-z.zw),0.);return 1.-smoothstep(0.,s,length(d));}
void main(){vec3 l=clamp(texture2D(a,v).rgb,0.,1.);vec2 p=(v-.5)*vec2(.86,1.);l*=1.-.42*vi*smoothstep(.30,.72,length(p));l*=(1.-kz.x*velo(z0,kz.z))*(1.-kz.y*velo(z1,kz.w));
l=mix(l*12.92,1.055*pow(max(l,1e-5),vec3(1./2.4))-.055,step(.0031308,l));vec4 t=texture2D(c,v)*con;l=l*(1.-t.a)+t.rgb;l+=(az(gl_FragCoord.xy)+az(gl_FragCoord.xy+91.7)-1.)*.0045;gl_FragColor=vec4(l,1.);}` });
const eSuma = hoja(mSuma), eFin = hoja(mFin), base = (i, b) => { let r = 0, f = 1 / b; while (i) { r += (i % b) * f; i = Math.floor(i / b); f /= b; } return r; }, HECHAS = {};
/** N maneras de mover lente, luz, píxel e instante, repartidas por igual. */
const instantes = N => HECHAS[N] ||= Array.from({ length: N }, (_, i) => { const r = Math.sqrt((i + .5) / N), a = i * 2.39996323, r2 = Math.sqrt(base(i + 1, 5)), a2 = base(i + 1, 7) * 6.2832; return { lx: r * Math.cos(a), ly: r * Math.sin(a), sx: r2 * Math.cos(a2), sy: r2 * Math.sin(a2), px: base(i + 1, 2) - .5, py: base(i + 1, 3) - .5, t: (((i * 7919) % N) + .5) / N }; });
export const QUIETO = { lx: 0, ly: 0, sx: 0, sy: 0, px: 0, py: 0, t: .5 };
/** Suma N fotos de lo que devuelva `pinta(ts, j)` → [escena, cámara]. `ini` y `fin`: segundos de la toma, para no mezclar dos. */
export function expone(t, N, pinta, ini, fin, obturador = 1 / 60) {
  const J = instantes(N); mSuma.uniforms.a.value = una.texture; mSuma.uniforms.k.value = 1 / N; R.setRenderTarget(suma); R.setClearColor(0, 1); R.clear();
  for (const j of J) { const ts = Math.min(Math.max(t + (j.t - .5) * obturador, ini), fin - 1e-4), [e, c] = pinta(ts, j); R.autoClear = true; R.setRenderTarget(una); R.render(e, c); R.autoClear = false; R.setRenderTarget(suma); R.render(eSuma, plana); } R.autoClear = true;
}
/** Pasa la suma al lienzo con las frases encima. velos: hasta dos { r: [x0, y0, x1, y1], k, s }. */
export function revela(capa, velos, vineta = 1, conTexto = true) {
  const u = mFin.uniforms, [p = { r: [0, 0, 0, 0], k: 0, s: 1 }, q = { r: [0, 0, 0, 0], k: 0, s: 1 }] = velos; u.a.value = suma.texture; u.c.value = capa; u.z0.value.set(...p.r); u.z1.value.set(...q.r); u.kz.value.set(p.k, q.k, p.s, q.s); u.q.value.set(W, H); u.vi.value = vineta; u.con.value = conTexto ? 1 : 0; R.setRenderTarget(null); R.render(eFin, plana);
}
/** Cámara acomodada en el formato: [escala, x, y] lleva el cuadro pensado en 1080×1920 al del formato. */
export function acomoda(cam, [s, x, y], j) { const p = 1 / (s * E); cam.aspect = 1080 / 1920; cam.setViewOffset(1080, 1920, -x / s + j.px * p, -y / s + j.py * p, W / s, H / s); cam.updateMatrixWorld(true); }
/** Punto del mundo → píxeles del formato, con la cámara como esté. */
export const aPixel = (v, cam) => { v.project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H, v.z]; };
export const compila = pares => Promise.all(pares.map(([e, c]) => R.compileAsync(e, c)));
