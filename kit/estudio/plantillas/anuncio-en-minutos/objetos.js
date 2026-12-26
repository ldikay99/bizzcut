// La pieza de metal con estrías y los papelitos que vuelan (three.js). Las formas son propias, generadas con fórmula.
import * as THREE from 'three';
import { nuevo } from './base.js';
const lienzo = nuevo(8, 8), R = new THREE.WebGLRenderer({ canvas: lienzo, alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
R.setPixelRatio(1); R.outputColorSpace = THREE.LinearSRGBColorSpace; R.setClearColor(0, 0);
let tam = ''; const pon = (w, h) => { const k = w + 'x' + h; if (k !== tam) { R.setSize(w, h, false); tam = k; } };
// ---------- metal ----------
// L: puntas · N: estrías · K: cuánto se enroscan · p: [radio, grosor, ondas de la sección…]
export const FORMAS = {
  flor: { L: 5, N: 70, K: 5, p: [100, 42, .06, .12, .13, 0, 0, .10, 0, 0, 0, -.04] },
  trebol: { L: 4, N: 64, K: 4, p: [98, 44, .04, .12, .14, 0, 0, .14, 0, 0, 0, -.05] },
  nudo: { L: 2, N: 56, K: -4, p: [94, 48, .05, .10, .12, 0, 0, .34, 0, 0, .03, -.06] },
  aro: { L: 1, N: 72, K: 6, p: [104, 46, 0, 0, 0, 0, 0, .10, 0, 0, 0, 0] },
};
const U = { p: { value: new Float32Array(12) }, M: { value: new THREE.Matrix3() }, s: { value: 1 / 200 }, N: { value: 60 }, K: { value: 3 }, L: { value: 5 }, D: { value: .040 }, luz: { value: 0 }, ...Object.fromEntries(['claro', 'uno', 'dos', 'hondo', 'negro'].map(k => [k, { value: new THREE.Vector3(1, 1, 1) }])) };
export function pintaMetal(M, forma) { for (const k in M) U[k].value.set(...[1, 3, 5].map(i => parseInt(M[k].slice(i, i + 2), 16) / 255)); const f = FORMAS[forma] || FORMAS.flor; U.p.value.set(f.p); U.N.value = f.N; U.K.value = f.K; U.L.value = f.L; }
const estria = 'pow(1.-abs(sin(.5*(N*t+K*f))),1.35)';
const metal = new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, vertexShader: `
uniform float p[12],s,N,K,L,D; uniform mat3 M; varying vec3 n,n0; varying vec2 v;
vec3 sup(float t,float f,float rib){float a=L*t,e=1.+p[11]*cos(2.*f);
 e+=p[2]*cos(f+a)+p[3]*cos(f-a)+p[5]*cos(2.*f+a)+p[6]*cos(2.*f-a)+p[8]*cos(3.*f+a)+p[9]*cos(3.*f-a);
 float w=${estria}; float r=p[1]*(e-D+rib*2.9*D*w); float q=p[0]+100.*p[4]*cos(a)+r*cos(f); return vec3(q*cos(t),q*sin(t),100.*p[7]*sin(a)+100.*p[10]*sin(2.*a)+r*sin(f));}
vec3 nor(float t,float f,float k){float h=.0012; return normalize(cross(sup(t,f+.01,k)-sup(t,f-.01,k),sup(t+h,f,k)-sup(t-h,f,k)));}
void main(){float t=position.x,f=position.y; vec3 P=M*sup(t,f,1.); n=M*nor(t,f,1.); n0=M*nor(t,f,0.); v=vec2(t,f); gl_Position=vec4(P.xy*s,-P.z*.002,1.);}`,
fragmentShader: `precision highp float; varying vec3 n,n0; varying vec2 v; uniform float luz,N,K,L; uniform vec3 claro,uno,dos,hondo,negro;
#define S smoothstep
// plata de estudio: blancos y negros nítidos; los colores de la marca salen en franjas cortas, rodeados de plata
vec3 estudio(vec3 b){ float th=v.x;
 float o=.40*sin(2.*th+luz+.6)+.20*sin(3.*th-luz*1.3+2.2), h=dot(b.xy,vec2(-.50,.86))+o;
 float z1=S(-.35,.45,sin(2.*th+luz+1.9+1.5*b.x)), z2=S(-.30,.50,sin(3.*th+luz+4.0+1.2*b.y));
 vec3 plata=vec3(.78,.82,.87);
 vec3 c=mix(negro,hondo,S(-1.10,-.80,h)); c=mix(c,plata,S(-.80,-.55,h)); c=mix(c,claro,S(-.36,-.14,h));
 c=mix(c,plata*.50,S(.02,.20,h)*(1.-S(.30,.44,h))); c=mix(c,negro,.85*S(.24,.34,h)*(1.-S(.36,.48,h))); c=mix(c,plata,S(.44,.56,h)); c=mix(c,vec3(1.),S(.62,.76,h)); c=mix(c,negro,S(.98,1.20,h));
 c=mix(c,uno,.95*z1*S(-.62,-.34,h)*(1.-S(-.06,.12,h)));
 c=mix(c,dos,.95*z2*S(.46,.60,h)*(1.-S(.78,.96,h)));
 c=mix(c,negro,.80*S(.66,.98,dot(b.xy,vec2(.78,-.42))));
 return c;}
void main(){vec3 N1=normalize(n),B=normalize(n0); if(N1.z<0.)N1=-N1; if(B.z<0.)B=-B; float t=v.x,f=v.y;
 float cr=${estria}, borde=1.-S(.15,.80,B.z);
 vec3 c=estudio(normalize(mix(B,N1,.38)));
 float lado=dot(N1-B,normalize(vec3(-.45,.75,.40))); c+=vec3(1.)*lado*(.35+.75*borde);
 c=clamp(c,0.,1.); float surco=1.-S(.0,mix(.24,.48,borde),cr); float g=dot(c,vec3(.3,.55,.15)); c=mix(c,vec3(g)*mix(vec3(.45),negro*2.,.5)+c*.12,surco*mix(.68,.94,borde));
 float filo=S(.66,.92,cr); c=mix(c,vec3(1.),filo*mix(.55,.95,borde));
 g=dot(c,vec3(.3,.55,.15)); float mx=max(c.r,max(c.g,c.b)); c=mix(vec3(g),c,S(.35,.78,mx));
 c=(c-.5)*1.24+.47; gl_FragColor=vec4(clamp(c,0.,1.),1.);}` });
const g = new THREE.PlaneGeometry(1, 1, 78 * 32, 96); { const a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setXY(i, (a.getX(i) + .5) * Math.PI * 2, (a.getY(i) + .5) * Math.PI * 2); }
const pieza = new THREE.Mesh(g, metal), escM = new THREE.Scene(), camM = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1); pieza.frustumCulled = false; escM.add(pieza);
let ultimo = '';
/** Lienzo cuadrado con la pieza girada `q` (cuatro valores de giro, x, y, tamaño). Se dibuja al doble y se reduce: filos sin dientes. */
export function dibujaMetal(q, px, luz = 0) {
  px = Math.min(3072, Math.ceil(px * 2 / 384) * 384); const k = [...q, luz].join(); if (k === ultimo && lienzo.width === lienzo.height && lienzo.width >= px) return lienzo; ultimo = k; pon(px, px);
  U.luz.value = luz; U.s.value = (q[6] || 1) / 200; U.M.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(q[1], q[2], q[3], q[0]).normalize())); R.clear(); R.render(escM, camM); return lienzo;
}
// ---------- papelitos ----------
const texs = {}; export function texPapel(k, cv) { const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; texs[k] = t; }
const escP = new THREE.Scene(), camP = new THREE.PerspectiveCamera(30, 1, 10, 9000), gp = new THREE.PlaneGeometry(1, 1, 80, 24), hechos = [];
const mat = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, uniforms: { t: { value: null }, L: { value: 300 }, A: { value: 150 }, c: { value: 0 }, e: { value: 0 }, w: { value: 0 } },
vertexShader: `uniform float L,A,c,e,w; varying vec2 u; varying vec3 n;
vec3 b(vec2 q){float x=q.x*L,y=q.y*A; float d=x*cos(e)+y*sin(e); float z=L*(2.*.5*c*(d*d)/(L*L)*2.*.5+w*.12*sin(6.2832*d/L));
 float a=2.*c*d/L; float k=abs(c)<.01?1.:sin(a)/max(abs(a),1e-3)*sign(a); vec2 dir=vec2(cos(e),sin(e)); vec2 pe=vec2(x,y)-dir*d; return vec3(pe+dir*d*k,z);}
void main(){u=uv; vec2 q=position.xy; vec3 p=b(q); vec3 dx=b(q+vec2(.01,0.))-b(q-vec2(.01,0.)),dy=b(q+vec2(0.,.01))-b(q-vec2(0.,.01));
 n=normalMatrix*normalize(cross(dx,dy)); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
fragmentShader: `uniform sampler2D t; varying vec2 u; varying vec3 n; void main(){vec4 c=texture2D(t,u); if(c.a<.02)discard; vec3 N=normalize(n); float at=1.; if(!gl_FrontFacing){N=-N;at=.90;}
 float l=.84+.20*max(0.,dot(N,normalize(vec3(-.35,.55,.75)))); float br=pow(max(0.,dot(reflect(vec3(0.,0.,-1.),N),normalize(vec3(-.3,.5,.8)))),14.)*.10;
 vec3 col=c.rgb/max(c.a,.001); gl_FragColor=vec4((col*l*at+br)*c.a,c.a);}`, premultipliedAlpha: true });
/** L: [{ k, x, y, rx, ry, rz, c, e, w, L }] en medidas del formato W×H. */
export function dibujaPapeles(L, W, H, E) {
  pon(Math.round(W * E), Math.round(H * E)); ultimo = ''; camP.aspect = W / H; camP.position.z = H / 2 / Math.tan(15 * Math.PI / 180); camP.updateProjectionMatrix(); escP.clear();
  L.forEach((b, i) => { const m = hechos[i] ||= new THREE.Mesh(gp, mat()), u = m.material.uniforms; m.frustumCulled = false; u.t.value = texs[b.k]; u.L.value = b.L; u.A.value = b.L * .46; u.c.value = b.c; u.e.value = b.e; u.w.value = b.w; m.position.set(b.x - W / 2, H / 2 - b.y, 0); m.rotation.set(b.rx, b.ry, -b.rz, 'ZYX'); m.renderOrder = i; escP.add(m); });
  R.clear(); R.render(escP, camP); return lienzo;
}
