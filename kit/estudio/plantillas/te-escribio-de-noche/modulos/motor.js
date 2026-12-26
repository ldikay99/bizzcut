// EFECTOS reutilizables: losas con canto, láminas, sombra que se aleja del punto, encendido, foto que recupera la luz, cámara, desenfoque. No saben de ninguna marca.
import * as THREE from 'three';
export { THREE };
export const W = 1080, H = 1920, FPS = 30;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k;
export const suave = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const eio = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2; }, sale = x => 1 - (1 - clamp(x)) ** 3, entra = x => clamp(x) ** 3;
export const va = (t, a, d, f = sale) => f((t - a) / d);
/** 0 → 1 con un solo rebote corto. */
export const resorte = (t, a, d = .45) => { const x = (t - a) / d; return x <= 0 ? 0 : x >= 2.2 ? 1 : 1 - Math.exp(-5.2 * x) * Math.cos(6.2 * x); };
export const css = c => '#' + c.toString(16).padStart(6, '0');
export const col = c => new THREE.Vector3((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255);

export const Q = new URLSearchParams(globalThis.location?.search || ''), ESC = Math.min(2, Math.max(.1, +(Q.get('escala') || 1))), par = v => 2 * Math.round(v * ESC / 2);
const gl = document.createElement('canvas'), rd = new THREE.WebGLRenderer({ canvas: gl, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
rd.setPixelRatio(1); rd.setSize(par(W), par(H), false); rd.outputColorSpace = THREE.LinearSRGBColorSpace; rd.toneMapping = THREE.NoToneMapping;
export const lienzo = document.createElement('canvas'); lienzo.width = par(W); lienzo.height = par(H);
const c2 = lienzo.getContext('2d', { alpha: false });
export const mundo = new THREE.Scene(); mundo.background = new THREE.Color(0xffffff);
const FOV = 38, DIST = H / 2 / Math.tan(FOV / 2 * Math.PI / 180);
export const cam = new THREE.PerspectiveCamera(FOV, W / H, 250, 30000);

// ---------- luz ----------
export const G = { uP: { value: new THREE.Vector3() }, uPc: { value: col(0xff9a3c) }, uPi: { value: 1 } };
const LUZ = `uniform vec3 uP,uPc;uniform float uPi,uK0;uniform vec4 uO;varying vec3 vW;
float enc(){float d=distance(vW.xy,uO.xy);return mix(uK0,1.,(1.-smoothstep(uO.z-uO.w,uO.z+1.,d)));}
float ruido(){return (fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;}`;
const V_LOSA = `attribute vec2 s,n;attribute vec2 q;uniform vec4 uT;uniform vec4 uTx;varying vec3 vN,vW;varying vec2 vU,vL;
void main(){float r=min(uT.z,min(uT.x,uT.y)*.5),b=min(uTx.w,r*.9),sn=sin(q.x),cs=cos(q.x);vec2 p=s*(uT.xy*.5-r)+n*(r-b*(1.-sn));float z=q.y>.5?-uT.w:-b*(1.-cs);
vL=p;vN=mat3(modelMatrix)*vec3(n*sn,cs);vU=vec2((p.x+uT.x*.5)/uTx.x,1.-(uT.y*.5-p.y)/uTx.y);vec4 w=modelMatrix*vec4(p,z,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const F_LOSA = `uniform sampler2D uM;uniform vec3 uC,uCa;uniform float uHay,uOp,uBr;uniform vec2 uPe;uniform vec4 uF;varying vec3 vN;varying vec2 vU,vL;varying float vFr;${LUZ}
void main(){vec3 N=normalize(vN);float fr=max(vFr,smoothstep(.94,.999,N.z));
vec3 b=uC;if(uHay>.5){vec4 x=texture2D(uM,vU);b=mix(uC,x.rgb,x.a);}
if(uF.x>.5){float e=smoothstep(-90.,90.,uF.y-vL.x-vL.y*.18);float g=dot(b,vec3(.3,.59,.11));vec3 o=mix(vec3(g),b,.62)*vec3(.24,.27,.36);b=mix(o,b,e);}
b=mix(uCa,b,fr);float k=enc();vec3 L=uP-vW;float d=length(L);float nl=max(dot(N,L/d),0.),f=uPi/(1.+d*d/90000.);
vec3 c=b*mix(vec3(.15,.19,.30),vec3(1.),k);c*=1.+(1.-fr)*(.30*N.y-.06)+fr*(.05*(vU.y-.5));
c+=b*uPc*nl*f*mix(2.0,.20,k)+(1.-fr)*uPc*nl*f*mix(.75,.55,k);
float dp=length(L.xy)/uPe.y;c*=mix(uPe.x,1.,1./(1.+dp*dp*dp));if(uPe.x<1.){float po=1./(1.+dp*dp*14.),lu=dot(b,vec3(.3,.59,.11));c+=(uPc*.30+b*.12)*po*(1.-lu*lu);c=min(c,vec3(1.))*mix(vec3(1.),vec3(1.,.90,.74),po*lu*lu);}gl_FragColor=vec4(c*uBr+ruido(),uOp);}`;
const V_L2 = V_LOSA.replace('varying vec2 vU,vL;', 'varying vec2 vU,vL;varying float vFr;').replace('vL=p;', 'vL=p;vFr=q.x<.001?1.:0.;');
function geoLosa() {   // una sola geometría: el tamaño, el radio y el grueso se dan por uniformes y se pueden animar
  const S = [], N = [], K = [], I = [], C = 9, anillos = [[0, 0], [0.001, 0], [.4, 0], [.8, 0], [1.2, 0], [Math.PI / 2, 0], [Math.PI / 2, 1]], borde = [];
  for (let e = 0; e < 4; e++) { const sx = e === 0 || e === 3 ? 1 : -1, sy = e < 2 ? 1 : -1; for (let i = 0; i <= C; i++) { const a = (e + i / C) * Math.PI / 2; borde.push([sx, sy, Math.cos(a), Math.sin(a)]); } }
  const n = borde.length; S.push(0, 0); N.push(0, 0); K.push(0, 0);
  for (const [th, atras] of anillos) for (const [a, b, c, d] of borde) { S.push(a, b); N.push(c, d); K.push(th, atras); }
  for (let i = 0; i < n; i++) I.push(0, 1 + i, 1 + (i + 1) % n);
  for (let k = 0; k < anillos.length - 1; k++) for (let i = 0; i < n; i++) { const a = 1 + k * n + i, b = 1 + k * n + (i + 1) % n; I.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(S.length / 2 * 3), 3)); g.setAttribute('s', new THREE.Float32BufferAttribute(S, 2)); g.setAttribute('n', new THREE.Float32BufferAttribute(N, 2)); g.setAttribute('q', new THREE.Float32BufferAttribute(K, 2)); g.setIndex(I); return g;
}
const GEO = geoLosa(), PLANO = new THREE.PlaneGeometry(1, 1), vacia = new THREE.Texture();
const objetos = [];   // todo lo que se mueve: de aquí sale cuánto desenfoque necesita cada cuadro
export const luzModulo = (k0 = .1) => ({ uO: { value: new THREE.Vector4(0, 0, -1, 500) }, uK0: { value: k0 } });

// ---------- telas: lo que va impreso ----------
export function tela(w, h, ss = 1.5) {
  const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w * ss)); c.height = Math.max(2, Math.round(h * ss)); const x = c.getContext('2d'), tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.NoColorSpace; tx.anisotropy = 8; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.premultiplyAlpha = false; let clave;
  return { tx, w, h, pinta(k, f) { if (k === clave) return; clave = k; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.scale(ss, ss); f(x, w, h); tx.needsUpdate = true; } };
}
function sombraDe(w, h, r) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: new THREE.Vector4(w, h, r, 40) }, uA: { value: .3 } },
    vertexShader: `uniform vec4 uT;varying vec2 p;void main(){p=position.xy*(uT.xy+uT.w*4.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.,1.);}`,
    fragmentShader: `uniform vec4 uT;uniform float uA;varying vec2 p;void main(){vec2 q=abs(p)-uT.xy*.5+uT.z;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-uT.z;float a=1.-smoothstep(-uT.w,uT.w*1.6,d);gl_FragColor=vec4(.01,.03,.12,a*a*uA);}` });
  const o = new THREE.Mesh(PLANO, m); o.frustumCulled = false; return o;
}
/** Losa con volumen. `alza` = cuánto flota: separa y ablanda su sombra. */
export function losa(padre, L, { w, h, r = 40, g = 30, b = 7, color = 0xffffff, canto, dibuja, ss = 1.5, x = 0, y = 0, z = 60, alza = 60, sombra = .34, orden = 10, clave = 0, penumbra = 1 }) {
  const T = dibuja && tela(w, h, ss), u = { uT: { value: new THREE.Vector4(w, h, r, g) }, uTx: { value: new THREE.Vector4(w, h, 0, b) }, uM: { value: T ? T.tx : vacia }, uHay: { value: T ? 1 : 0 }, uC: { value: col(color) }, uCa: { value: col(canto ?? color) }, uOp: { value: 1 }, uBr: { value: 1 }, uPe: { value: new THREE.Vector2(penumbra, 760) }, uF: { value: new THREE.Vector4() }, ...L, ...G };
  const m = new THREE.ShaderMaterial({ vertexShader: V_L2, fragmentShader: F_LOSA, uniforms: u }), malla = new THREE.Mesh(GEO, m), grupo = new THREE.Group(); malla.frustumCulled = false; malla.renderOrder = orden;
  const s = sombra ? sombraDe(w, h, r) : null; if (s) { s.renderOrder = orden - .5; grupo.add(s); } grupo.add(malla); grupo.position.set(x, y, z); padre.add(grupo);
  const o = { g: grupo, malla, u, T, w, h, base: { x, y, z }, alza,
    tam(nw, nh) { u.uT.value.x = Math.max(1, nw); u.uT.value.y = Math.max(1, nh); if (s) { s.material.uniforms.uT.value.x = nw; s.material.uniforms.uT.value.y = nh; } return o; },
    pon(nx, ny, nz = o.base.z, rz = 0) { grupo.position.set(nx, ny, nz); grupo.rotation.z = rz; return o; },
    mueve(dx = 0, dy = 0, dz = 0, rz = 0) { return o.pon(o.base.x + dx, o.base.y + dy, o.base.z + dz, rz); },
    crece(k) { grupo.visible = k > .002; grupo.scale.setScalar(Math.max(.001, k)); return o; }, ve(v) { grupo.visible = !!v; return o; },
    pinta(k, f = dibuja) { T?.pinta(k, f); return o; }, color(c) { u.uC.value.copy(col(c)); return o; },
    sombrea() { if (!s) return; const p = grupo.getWorldPosition(v3), P = G.uP.value, dx = p.x - P.x, dy = p.y - P.y, d = Math.hypot(dx, dy) + 1, e = o.alza * .55 * clamp(d / 260); s.position.set(dx / d * e, dy / d * e - o.alza * .22, -g - o.alza * .5); s.material.uniforms.uT.value.w = 16 + o.alza * .42; s.material.uniforms.uA.value = sombra * u.uOp.value; } };
  if (T) T.pinta(clave, dibuja); objetos.push(o); return o;
}
const F_LAM = `uniform sampler2D uM;uniform vec2 uPe;uniform float uOp,uRe,uLu;varying vec2 vU;${LUZ}
void main(){vec4 x=texture2D(uM,vU);float a=x.a*uOp*(1.-smoothstep(uRe-.03,uRe,vU.x));if(a<.003)discard;float k=mix(1.,enc(),uLu);vec3 L=uP-vW;float f=uPi/(1.+dot(L,L)/90000.);
vec3 c=x.rgb/max(x.a,.001)*0.+x.rgb;c=c*mix(vec3(.15,.19,.30),vec3(1.),k)+c*uPc*f*uLu*mix(1.5,.12,k);float dp=length(L.xy)/uPe.y;c*=mix(uPe.x,1.,1./(1.+dp*dp*dp));gl_FragColor=vec4(c,a);}`;
/** Lámina plana: texto, foto o relieve. `re` la descubre de izquierda a derecha detrás del punto. */
export function lamina(padre, L, { w, h, dibuja, ss = 1.5, x = 0, y = 0, z = 70, op = 1, luz = 0, orden = 20, clave = 0, encima = false, penumbra = 1 }) {
  const T = tela(w, h, ss), u = { uM: { value: T.tx }, uOp: { value: op }, uRe: { value: 1.1 }, uLu: { value: luz }, uPe: { value: new THREE.Vector2(penumbra, 760) }, ...L, ...G };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: !encima, uniforms: u, vertexShader: `varying vec2 vU;varying vec3 vW;void main(){vU=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`, fragmentShader: F_LAM }), malla = new THREE.Mesh(PLANO, m); malla.scale.set(w, h, 1); malla.renderOrder = orden;
  const g = new THREE.Group(); g.add(malla); g.position.set(x, y, z); padre.add(g); T.pinta(clave, dibuja);
  const o = { g, malla, u, T, w, h, base: { x, y, z }, pon(nx, ny, nz = o.base.z, rz = 0) { g.position.set(nx, ny, nz); g.rotation.z = rz; return o; }, mueve(dx = 0, dy = 0, dz = 0, rz = 0) { return o.pon(o.base.x + dx, o.base.y + dy, o.base.z + dz, rz); }, op(v) { u.uOp.value = v * op; g.visible = v > .003; return o; }, re(v) { u.uRe.value = v * 1.04; g.visible = v > .001; return o; }, crece(k) { g.visible = k > .002; g.scale.setScalar(Math.max(.001, k)); return o; }, ve(v) { g.visible = !!v; return o; }, pinta(k, f = dibuja) { T.pinta(k, f); return o; } };
  objetos.push(o); return o;
}

// ---------- el punto ----------
export const mp = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { uR: { value: 1 }, uC: { value: col(0xff8a24) } },
  vertexShader: `varying vec2 p;void main(){p=position.xy*2.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform vec3 uC;varying vec2 p;void main(){float d=length(p)*2.7;float n=1.-smoothstep(.95,1.03,d);float h=max(0.,1.-d/2.7);h=h*h*.8;vec3 e=mix(vec3(1.,.97,.86),uC,smoothstep(.25,1.,length(p*2.7-vec2(-.25,.3))));gl_FragColor=vec4(mix(uC,e,n),max(n,h));}` });
export const PUNTO = new THREE.Mesh(PLANO, mp); PUNTO.renderOrder = 90; PUNTO.frustumCulled = false; mundo.add(PUNTO); const v3 = new THREE.Vector3();
/** Punto de `r` px de radio en (x, y, z); `luz` es su fuerza. */
export function ponPunto(x, y, z, r, luz) { PUNTO.position.set(x, y, z); PUNTO.quaternion.copy(cam.quaternion); PUNTO.scale.setScalar(r * 5.4); PUNTO.visible = r > .5; G.uP.value.set(x, y, z + 70); G.uPi.value = luz; }
/** Curva suave por puntos [s, x, y, z] sin pasarse de largo (PCHIP). */
export function curva(K) {
  const n = K.length, D = [1, 2, 3].map(c => { const h = [], m = [], d = Array(n).fill(0); for (let i = 0; i < n - 1; i++) { h[i] = K[i + 1][0] - K[i][0]; m[i] = (K[i + 1][c] - K[i][c]) / h[i]; } for (let i = 1; i < n - 1; i++) d[i] = m[i - 1] * m[i] <= 0 ? 0 : (h[i - 1] + h[i]) * 3 / ((2 * h[i] + h[i - 1]) / m[i - 1] + (h[i] + 2 * h[i - 1]) / m[i]); return d; });
  return t => { if (t <= K[0][0]) return K[0].slice(1); if (t >= K[n - 1][0]) return K[n - 1].slice(1); let i = 0; while (t > K[i + 1][0]) i++; const h = K[i + 1][0] - K[i][0], u = (t - K[i][0]) / h, u2 = u * u, u3 = u2 * u; return [1, 2, 3].map((c, j) => (2 * u3 - 3 * u2 + 1) * K[i][c] + (u3 - 2 * u2 + u) * h * D[j][i] + (3 * u2 - 2 * u3) * K[i + 1][c] + (u3 - u2) * h * D[j][i + 1]); };
}
// ---------- cámara: mira a (x, y), con zoom s y giros en grados ----------
export function camara({ x, y, s = 1, yaw = 0, pitch = 0, roll = 0 }) {
  const R = Math.PI / 180, d = DIST / s, a = yaw * R, b = pitch * R; cam.position.set(x + Math.sin(a) * Math.cos(b) * d, y + Math.sin(b) * d, Math.cos(a) * Math.cos(b) * d); cam.up.set(Math.sin(roll * R), Math.cos(roll * R), 0); cam.lookAt(x, y, 0); cam.updateMatrixWorld();
}
const esquinas = [[-.5, .5], [.5, -.5]];
function huella() { mundo.updateMatrixWorld(true); const r = []; for (const o of objetos) { let v = o.g.visible, p = o.g; while (v && (p = p.parent)) v = p.visible; if (!v || (o.u.uOp.value < .05)) { r.push(null); continue; } r.push(esquinas.map(([a, b]) => { v3.set(a * (o.u.uT ? o.u.uT.value.x : o.w), b * (o.u.uT ? o.u.uT.value.y : o.h), 0).applyMatrix4(o.g.matrixWorld).project(cam); return [clamp(v3.x, -1.6, 1.6) * W / 2, clamp(v3.y, -1.6, 1.6) * H / 2, Math.abs(v3.x) < 1.6 && Math.abs(v3.y) < 1.6]; })); } v3.copy(PUNTO.position).project(cam); r.push([[v3.x * W / 2, v3.y * H / 2, true]]); return r; }
export function sombras() { mundo.updateMatrixWorld(true); for (const o of objetos) if (o.sombrea) o.sombrea(); }
/** Dibuja el instante t. El número de pasadas sale de cuánto se mueve lo que más se mueve (obturador de 180°). */
export function fotografia(t, instante, { tope = +(Q.get('pasadas') || 28), obturador = .5 / FPS } = {}) {
  instante(t - obturador / 2); const a = huella(); instante(t + obturador / 2); const b = huella(); let m = 0;
  a.forEach((p, i) => { const q = b[i]; if (p && q) p.forEach((c, j) => { if (c[2] || q[j][2]) m = Math.max(m, Math.hypot(c[0] - q[j][0], c[1] - q[j][1])); }); });
  const n = m < 1.2 ? 1 : clamp(Math.ceil(m / 5) + 1, 2, tope);
  for (let i = 0; i < n; i++) { instante(n === 1 ? t : t + ((i + .5) / n - .5) * obturador); sombras(); rd.render(mundo, cam); c2.globalAlpha = 1 / (i + 1); c2.drawImage(gl, 0, 0); }
  c2.globalAlpha = 1; return n;
}
/** Px de pantalla de un punto del mundo (para revisar zonas y contraste). */
export const enPantalla = o => { mundo.updateMatrixWorld(true); const P = [[-.5, -.5], [.5, .5], [-.5, .5], [.5, -.5]].map(([a, b]) => { v3.set(a * (o.u.uT ? o.u.uT.value.x : o.w), b * (o.u.uT ? o.u.uT.value.y : o.h), 0).applyMatrix4(o.g.matrixWorld).project(cam); return [(v3.x + 1) * W / 2, (1 - v3.y) * H / 2]; }); return [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))].map(Math.round); };
