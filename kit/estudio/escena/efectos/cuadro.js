// El cuadro de un efecto: fondo (lienzo 2D o degradado), 3D con su propia cámara y, encima, lo que hace la lente (colores corridos, destello, grano).
// Sale en la misma luz que usa el motor, así que un efecto se monta, se cruza y se revisa como cualquier otra escena.
import { THREE, VS, pasa, motor, lienzo } from '../tres.js';
import { halton } from '../tiempo.js';
import { contraste, legibleEn, tintaSobre, mez } from '../color.js';
import { GLSL_LIN } from './base.js';
import { imagen as abre } from '../recursos.js';
const fijas = new Map();
/** La foto en un lienzo a su tamaño. El navegador abre un JPG a distinta escala según lo que tenga en memoria, y el mismo segundo saldría distinto. */
export const imagen = src => { if (!fijas.has(src)) fijas.set(src, abre(src).then(i => { if (/\.svg($|\?)|^data:/i.test(src)) return i; const w = i.naturalWidth, h = i.naturalHeight; return lienzo(w, h, x => x.drawImage(i, 0, 0, w, h)); })); return fijas.get(src); };
const rts = {};
/** Destino del tamaño del cuadro, guardado por nombre. `tipo`: 'luz' (media precisión) o 'color' (8 bits). */
export function destino(n, { tipo = 'luz', z = false, muestras = 0, tono = false } = {}) { const { R } = motor(), w = R.domElement.width, h = R.domElement.height, k = n + w + 'x' + h; if (rts[k]) return rts[k]; const r = rts[k] = new THREE.WebGLRenderTarget(w, h, { type: tipo === 'color' ? THREE.UnsignedByteType : THREE.HalfFloatType, depthBuffer: z, samples: muestras }); if (tono) { r.isXRRenderTarget = true; r.texture.colorSpace = THREE.LinearSRGBColorSpace; } /* cada material aplica su propio revelado: así un icono conserva su color exacto */ return r; }
export const V3 = c => { const n = parseInt(c.slice(1), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
/** Lienzo 2D del tamaño del cuadro, en píxeles de diseño, que se sube a la tarjeta. */
export function hoja() {
  const { W, H, R } = motor(), w = R.domElement.width, h = R.domElement.height, c = lienzo(w, h), x = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return { c, x, t, limpia() { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.clearRect(0, 0, w, h); x.scale(w / W, h / H); return x; }, lista() { t.needsUpdate = true; return t; } };
}
const nada = new THREE.DataTexture(new Uint8Array(4), 1, 1); nada.needsUpdate = true;

// ---------- 3D ----------
const suma = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, k: { value: 1 } }, vertexShader: VS, fragmentShader: 'uniform sampler2D a;uniform float k;varying vec2 v;void main(){gl_FragColor=min(texture2D(a,v),vec4(12.))*k;}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true });
/**
 * Fotografía una escena 3D suelta: `o.s` la escena, `o.c` la cámara, `pon(t)` la coloca. Promedia `n` tomas a lo largo del obturador, con la cámara corrida menos de un píxel.
 * `apertura` y `foco` dan desenfoque de lente; `luz` y `radio`, sombra blanda. `tono`: revelado de cine por material. `o.marco` = [ancho, alto, x, y, ancho visible, alto visible] recorta la vista. Devuelve la textura, con fondo transparente.
 */
export function foto3d(o, t, { n = 4, obturador = 0, pon, nombre = '3d', apertura = 0, foco, luz, radio = .8, tono = false } = {}) {
  const { R } = motor(), a = destino(tono ? 'tomaTono' : 'toma3d', { z: true, muestras: tono ? 0 : 4, tono }), s = destino(nombre), c = o.c, w = a.width, h = a.height, p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), l0 = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), F = new THREE.Vector3(), up = c.up.clone(), sombra = R.shadowMap.enabled;
  if (tono) { R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; } R.setRenderTarget(s); R.setClearColor(0, 0); R.clear();
  for (let i = 0; i < n; i++) {
    pon?.(n > 1 && obturador ? t + ((i + .5) / n - .5) * obturador : t); const [mw, mh, mx, my, vw, vh] = o.marco || [w, h, 0, 0, w, h]; c.aspect = mw / mh; c.setViewOffset(mw, mh, mx + (n > 1 ? halton(i + 1, 2) - .5 : 0) * vw / w, my + (n > 1 ? halton(i + 1, 3) - .5 : 0) * vh / h, vw, vh); c.updateMatrixWorld(true);
    if (apertura) { p0.copy(c.position); q0.copy(c.quaternion); const d = F.set(0, 0, -1).applyQuaternion(q0), prof = foco.clone().sub(p0).dot(d), centro = p0.clone().addScaledVector(d, prof), rr = Math.sqrt(halton(i + 1, 5)) * apertura, an = halton(i + 1, 7) * 6.2832; X.set(1, 0, 0).applyQuaternion(q0); Y.set(0, 1, 0).applyQuaternion(q0); c.up.copy(Y); c.position.addScaledVector(X, rr * Math.cos(an)).addScaledVector(Y, rr * Math.sin(an)); c.lookAt(centro); c.updateMatrixWorld(true); }
    if (luz) { l0.copy(luz.position); const q = Math.sqrt(halton(i + 1, 3)) * radio, b = halton(i + 1, 2) * 6.2832; luz.position.set(l0.x + q * Math.cos(b), l0.y + q * .3 * Math.sin(b * 2), l0.z + q * Math.sin(b)); }
    R.autoClear = true; R.setRenderTarget(a); R.setClearColor(0, 0); R.clear(); R.render(o.s, c); suma.uniforms.a.value = a.texture; suma.uniforms.k.value = 1 / n; R.autoClear = false; pasa(suma, s); R.autoClear = true;
    if (apertura) { c.position.copy(p0); c.quaternion.copy(q0); c.up.copy(up); } if (luz) luz.position.copy(l0);
  }
  c.clearViewOffset(); R.toneMapping = THREE.NoToneMapping; R.shadowMap.enabled = sombra; return s.texture;
}
/** Cámara en la que 100 píxeles son una unidad en el plano z = 0, con el ángulo que se pida. */
export function camara(fov) { const { W, H } = motor(), c = new THREE.PerspectiveCamera(fov, W / H, .05, 400); c.userData.d = H / 200 / Math.tan(fov * Math.PI / 360); c.position.z = c.userData.d; return c; }
/** Entorno de estudio para lo que refleja: `luces` = [ancho, alto, x, y, z, fuerza, color], `fondo` = [arriba, abajo] en luz lineal. */
export function entorno(luces, fondo) {
  const { R } = motor(), s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(...fondo[0]) }, b: { value: new THREE.Color(...fondo[1]) } }, vertexShader: 'varying float y;void main(){y=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 a,b;varying float y;void main(){gl_FragColor=vec4(mix(b,a,smoothstep(-.8,.8,y)),1.);}' })));
  for (const [w, h, x, y, z, i, c] of luces) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }
  const g = new THREE.PMREMGenerator(R), t = g.fromScene(s, .012, .1, 100).texture; g.dispose(); return t;
}

// ---------- montaje ----------
const u = { F: { value: nada }, D: { value: nada }, G: { value: nada }, ca: { value: new THREE.Vector3() }, cb: { value: new THREE.Vector3() }, cl: { value: new THREE.Vector3() }, luz: { value: new THREE.Vector4(.5, .5, 1, 0) }, cD: { value: new THREE.Vector3(1, 1, 1) }, px: { value: new THREE.Vector2() }, croma: { value: 0 }, destello: { value: 0 }, vin: { value: 0 }, grano: { value: 1 }, t: { value: 0 }, hombro: { value: .82 } };
const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, depthTest: false, depthWrite: false, fragmentShader: `precision highp float; varying vec2 v; uniform sampler2D F,D,G; uniform vec3 ca,cb,cl,cD; uniform vec4 luz; uniform vec2 px; uniform float croma,destello,vin,grano,t,hombro;
${GLSL_LIN}
float az(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 aS(vec3 c){vec3 y=max(c-hombro,0.);c=min(c,hombro)+(1.-hombro)*(1.-exp(-y/(1.-hombro)));return mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));}
vec3 todo(vec2 u){ float a=smoothstep(1.,.35,u.y); vec3 c=mix(ca,cb,1.-smoothstep(0.,.65,u.y)); vec2 q=(u-luz.xy)*vec2(px.x/px.y,1.); c=mix(c,cl,luz.w*exp(-dot(q,q)/(luz.z*luz.z)));
 vec4 f=texture2D(F,u); c=c*(1.-f.a)+f.rgb; vec4 d=texture2D(D,u); float k=clamp(d.a,0.,1.); if(k>.001) c=c*(1.-k)+aS(d.rgb/k)*k; vec4 g=texture2D(G,u); return c*(1.-g.a)+g.rgb; }
void main(){ vec2 c=v-.5; float r2=dot(c,c),k=croma*(1.+3.*r2)/px.x; vec3 o=k>1e-5?vec3(todo(v+vec2(k,0.)).r,todo(v).g,todo(v-vec2(k,0.)).b):todo(v);
 o=mix(o,cD,destello); o*=1.-vin*smoothstep(.18,.62,length(c)); o+=grano*(az(floor(v*px)+fract(t*3.1)*37.)-.5)*.008; gl_FragColor=vec4(aLin(o),1.); }` });
/** Une fondo, 3D y lo de encima en la textura que recibe el motor. `ca`, `cb`: colores de arriba y abajo; `luz`: [x, y, radio, fuerza] en partes del cuadro y su color `cl`. */
export function une({ F, D, G, ca = '#050407', cb = ca, cl = '#ffffff', luz, croma = 0, destello = 0, cD = '#ffffff', vin = 0, grano = 1, t = 0, hombro = .82 }, k = 0) {
  const { R, E } = motor(); u.F.value = F || nada; u.D.value = D || nada; u.G.value = G || nada; u.ca.value.copy(V3(ca)); u.cb.value.copy(V3(cb)); u.cl.value.copy(V3(cl)); luz ? u.luz.value.set(luz[0], 1 - luz[1], luz[2], luz[3]) : u.luz.value.set(.5, .5, 1, 0); u.cD.value.copy(V3(cD)); u.px.value.set(R.domElement.width, R.domElement.height); u.croma.value = croma * E; u.destello.value = destello; u.vin.value = vin; u.grano.value = grano; u.t.value = t; u.hombro.value = hombro; const d = destino('escena' + k); pasa(mat, d); return d.texture;
}
/** Le dice al motor de textos sobre qué color va a quedar la letra. Cada escena tiene su propio tema, así que no afecta a las demás. */
export function viste(e, { fondo, fondo2 = fondo, tinta, acento }) {
  const c = e.T.color, T = e.T; Object.assign(c, { fondo, fondo2 }); c.tinta = legibleEn(tinta || tintaSobre(fondo, ['#ffffff', '#0d0b12']), [fondo, fondo2], 7); c.letraAcento = legibleEn(acento || c.principal, [fondo, fondo2], 4.8); for (const k of ['principal', 'acento']) { if (contraste(c[k], fondo) < 1.5) c[k] = c.tinta; c['sobre_' + k] = tintaSobre(c[k], ['#ffffff', '#0d0b12']); }
  T.texto = { ...T.texto, sombra: 'suave', gradiente: undefined, hoja: false, placas: false, alinea: 'centro' }; T.fondo = { ...T.fondo, brasa: false }; return c;
}
/** Destello de cada cambio: nace arriba y cae rápido. */
export const golpe = (t, t0, d = .13) => (t < t0 ? 0 : (1 - Math.min(1, (t - t0) / d)) ** 1.6);
/** Pasa por todas las claves [[t, v1, v2…]…] con velocidad continua y sin pasarse de ninguna. */
export function claves(cl, t) {
  const n = cl.length; if (t <= cl[0][0]) return cl[0].slice(1); if (t >= cl[n - 1][0]) return cl[n - 1].slice(1); let i = 0; while (t > cl[i + 1][0]) i++; const h = cl[i + 1][0] - cl[i][0], s = (t - cl[i][0]) / h;
  return cl[i].slice(1).map((a, j) => { const v = k => cl[k][j + 1], d = k => (v(k + 1) - v(k)) / (cl[k + 1][0] - cl[k][0]), m = k => { if (k === 0 || k === n - 1) return 0; const p = d(k - 1), q = d(k); if (p * q <= 0) return 0; const h0 = cl[k][0] - cl[k - 1][0], h1 = cl[k + 1][0] - cl[k][0]; return 3 * (h0 + h1) / ((2 * h1 + h0) / p + (h1 + 2 * h0) / q); }, s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * h * m(i) + (3 * s2 - 2 * s3) * v(i + 1) + (s3 - s2) * h * m(i + 1); });
}
/** La luz que sale del color de la marca: núcleo casi blanco, halo puro, luz que baña y fondo hondo. */
export function acentoDe(col) { const c = new THREE.Color(col), m = Math.min(c.r, c.g, c.b) * .85, h = new THREE.Color(c.r - m, c.g - m, c.b - m); h.multiplyScalar(.95 / Math.max(h.r, h.g, h.b, .02)); const l = .2126 * h.r + .7152 * h.g + .0722 * h.b; h.multiplyScalar(Math.min(1.25, Math.max(.55, .34 / Math.max(.05, l)))); return { nucleo: new THREE.Color(mez(col, '#ffffff', .68)), halo: h, luz: h.clone().multiplyScalar(1.1).lerp(new THREE.Color(1, 1, 1), .22) }; }
export { mez };
