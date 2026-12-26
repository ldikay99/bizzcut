// Página del formato «caidas». Cada fotograma es la media de N instantes con la lente, la luz y el píxel movidos: de ahí salen a la vez
// el desenfoque de movimiento (obturador de 180°), el de profundidad, la penumbra y el suavizado de bordes.
import * as T from 'three';
import { guion, FPS } from './guion.js';
import { crearCaidas } from './caidas.js';
import { crearTextos } from './textos.js';
const raiz = document.getElementById('v'), W = +raiz.dataset.width, H = +raiz.dataset.height, TOPE = +(raiz.dataset.instantes || 256); window.__avisos = [];
const base = new URL(raiz.dataset.pieza, location.href), c = await (await fetch(base)).json(), extra = await (await fetch('pieza_lista.json')).json(); c.tomas = extra.tomas;
await Promise.all(['600 20px Jakarta', '800 20px Jakarta'].map(f => document.fonts.load(f))); window.__escala = W / 1080;
const g = guion(c), e = document.getElementById('e'); e.style.transform = `scale(${W / 1080})`;
const ren = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); ren.domElement.className = 'imagen';
ren.setPixelRatio(1); ren.setSize(W, H, false); ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap; ren.toneMapping = T.ACESFilmicToneMapping; ren.toneMappingExposure = 1.05; raiz.prepend(ren.domElement);
// el destino intermedio se marca así para que cada material aplique su tono (los logos conservan su color exacto) y se promedie en lineal
const op = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, colorSpace: T.LinearSRGBColorSpace }, una = new T.WebGLRenderTarget(W, H, op); una.isXRRenderTarget = true; const suma = new T.WebGLRenderTarget(W, H, { ...op, type: T.FloatType, depthBuffer: false });
const plana = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), V = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', hoja = m => { const s = new T.Scene(), q = new T.Mesh(new T.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q); return s; };
const mSuma = new T.ShaderMaterial({ uniforms: { a: { value: una.texture }, k: { value: 1 } }, vertexShader: V, fragmentShader: 'varying vec2 v;uniform sampler2D a;uniform float k;void main(){gl_FragColor=vec4(min(texture2D(a,v).rgb,vec3(4.))*k,1.);}', blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, depthTest: false, depthWrite: false, toneMapped: false });
const mFin = new T.ShaderMaterial({ uniforms: { a: { value: suma.texture }, s: { value: new T.Vector2() }, f: { value: 0 } }, vertexShader: V, depthTest: false, depthWrite: false, toneMapped: false, fragmentShader: `varying vec2 v;uniform sampler2D a;uniform vec2 s;uniform float f;
float az(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){vec3 c=clamp(texture2D(a,v).rgb,0.,1.);vec2 p=(v-.5)*vec2(.86,1.);c*=1.-.42*smoothstep(.30,.72,length(p));c*=1.-s.x*smoothstep(.55,.74,v.y);c*=1.-s.y*(1.-smoothstep(.28,.46,v.y));
c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));float l=dot(c,vec3(.3,.6,.1));vec2 g=gl_FragCoord.xy+vec2(f*17.,f*31.);c+=(az(g)+az(g+91.7)-1.)*(.022*(1.-l*.6)*smoothstep(0.,.06,l)+.0045);gl_FragColor=vec4(c,1.);}` });
const eSuma = hoja(mSuma), eFin = hoja(mFin), esc = await crearCaidas(ren, c, g, base), textos = crearTextos(document.getElementById('textos'), g, c.marca);
const rad = (i, b) => { let r = 0, f = 1 / b; while (i) { r += (i % b) * f; i = Math.floor(i / b); f /= b; } return r; }, HECHAS = {};
const instantes = N => HECHAS[N] ||= Array.from({ length: N }, (_, i) => { const r = Math.sqrt((i + .5) / N), a = i * 2.39996323, r2 = Math.sqrt(rad(i + 1, 5)), a2 = rad(i + 1, 7) * 6.2832; return { lx: r * Math.cos(a), ly: r * Math.sin(a), sx: r2 * Math.cos(a2), sy: r2 * Math.sin(a2), px: rad(i + 1, 2) - .5, py: rad(i + 1, 3) - .5, t: rad(i + 1, 2) }; });
// Tantos instantes que dos seguidos no se separen más de ~1,3 px: con menos, el barrido se ve en escalones (copias del objeto).
// Mínimo 32 para que el fondo desenfocado salga liso; dentro de la pantalla no hay desenfoque de lente y bastan 8.
const cuantos = t => { const px = esc.recorrido(t - .125 / FPS, t + .375 / FPS) * W / 1080; return Math.min(TOPE, Math.max(Math.min(esc.enPantalla(t) > .99 ? 8 : 32, TOPE), 2 ** Math.ceil(Math.log2(px / 1.3 + 1)))); }; window.__instantes = cuantos;
function seek(t0) {
  const n = Math.floor(t0 * FPS + .01), t = n / FPS, N = cuantos(t), J = instantes(N); esc.porFotograma(t); mSuma.uniforms.k.value = 1 / N; ren.setRenderTarget(suma); ren.setClearColor(0, 1); ren.clear();
  for (let i = 0; i < N; i++) { esc.actualizar(Math.max(0, t + (J[i].t - .25) * .5 / FPS), J[i]); ren.autoClear = true; ren.setRenderTarget(una); ren.render(esc.sc, esc.cam); ren.autoClear = false; ren.setRenderTarget(suma); ren.render(eSuma, plana); }
  const [a, b] = textos(t); mFin.uniforms.s.value.set(a, b); mFin.uniforms.f.value = n % 97; ren.setRenderTarget(null); ren.render(eFin, plana);
}
seek(0); (window.__timelines ||= {}).v = { seek, duration: () => g.dur };
