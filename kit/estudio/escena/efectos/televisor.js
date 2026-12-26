// Televisor viejo: líneas, franja que baja, grano, viñeta y colores corridos. Sirve de filtro para cualquier escena ("filtro": "televisor"),
// de apagado (la imagen se aplasta en una raya y la raya en un punto) y de rebobinado.
import { THREE, VS, pasa, motor } from '../tres.js';
import { monta } from '../compone.js';
import { suave, tramo, sale, entra } from '../tiempo.js';
import { GLSL_LIN } from './base.js'; import { destino, golpe } from './cuadro.js';
const u = { X: { value: null }, px: { value: new THREE.Vector2() }, cD: { value: new THREE.Vector3(.93, .9, .8) } }; for (const k of ['t', 'tele', 'croma', 'destello', 'vin', 'banda', 'apaga', 'lin', 'tira']) u[k] = { value: 0 };
const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, depthTest: false, depthWrite: false, fragmentShader: `precision highp float; varying vec2 v; uniform sampler2D X; uniform vec2 px; uniform float t,tele,croma,destello,vin,banda,apaga,lin,tira; uniform vec3 cD;
${GLSL_LIN}
float az(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 todo(vec2 u){ if(tira<=0.) return texture2D(X,u).rgb; vec3 c=vec3(0.); for(int i=0;i<17;i++) c+=texture2D(X,vec2(u.x+(float(i)/16.-.5)*tira,u.y)).rgb; return c/17.; }
void main(){ vec2 u=v,c=u-.5; float r2=dot(c,c),fuera=0.,linea=0.; if(tele>.5)u=.5+c*(1.+.012*r2);
 if(apaga>0.){ float sy=max(pow(1.-min(apaga/.55,1.),2.2),.0016),q=clamp((apaga-.55)/.45,0.,1.),sx=mix(.92,.004,q*q*(3.-2.*q)); vec2 w=c/vec2(apaga>.5?sx:1.,sy); fuera=step(.5,abs(w.y)); u=.5+w;
  float an=apaga>.5?sx*.5:.5,gr=max(sy*.5,1.6/px.y); linea=apaga>.42?smoothstep(.42,.55,apaga)*exp(-pow(max(abs(c.y)-gr*.4,0.)/gr,2.))*(1.-smoothstep(an*.86,an,abs(c.x))):0.; if(apaga>.52)fuera=1.; }
 float k=croma*(1.+3.*r2)/px.x; vec3 o=k>1e-5?vec3(todo(u+vec2(k,0.)).r,todo(u).g,todo(u-vec2(k,0.)).b):todo(u);
 if(apaga>0.)o*=1.+1.6*smoothstep(0.,.5,apaga); o*=1.-fuera; o=mix(o,vec3(.93,.9,.82),linea); o=mix(o,cD,destello);
 if(tele>0.){ bool ve=px.y>px.x; float y=v.y*px.y; o=o*(1.-tele*.030)+tele*vec3(.024,.017,.026)*(1.-destello); float fi=.5+.5*sin(v.y*540.*6.2832*(ve?1.15:.72)); o*=1.-tele*.10*fi*smoothstep(900.,1400.,px.y);
  float by=abs((1.-v.y)-banda)*(ve?1080.:1080.); o+=tele*vec3(.205,.2,.215)*exp(-pow(by/15.,2.))*(.75+.25*(1.-destello))+tele*.035*exp(-pow(by/60.,2.));
  float g=az(floor(v*px/max(1.,px.x/900.))+fract(t*7.13)*91.7)-.5; o+=tele*g*.05; o*=1.-vin*smoothstep(.18,.62,length(c*vec2(ve?.92:1.02,ve?.86:.92))); }
 gl_FragColor=vec4(lin>.5?aLin(o):o,1.); }` });
/** Pasa la textura `X` (colores de pantalla) por el televisor. `lin`: 1 si después la monta el motor. */
export function tele(X, o, sal) { const { R, E } = motor(); u.X.value = X; u.px.value.set(R.domElement.width, R.domElement.height); for (const k of ['t', 'tele', 'croma', 'destello', 'vin', 'banda', 'apaga', 'lin', 'tira']) u[k].value = o[k] ?? 0; u.croma.value *= E; u.cD.value.set(...(o.cD || [.93, .9, .8])); pasa(mat, sal); }
const banda = t => ((t * .2 + .02) % 1.12) - .06;
/** Filtro de una escena: junta imagen y textos y los pasa por el televisor. `extra(t)` suma destello y colores corridos de cada golpe. */
export const filtroTele = (e, extra = () => ({})) => (r, t, k) => { const a = destino('junta', { tipo: 'color' }), b = destino('tele' + k); monta(r, null, null, { destino: a }); const x = extra(t); tele(a.texture, { t, tele: 1, vin: .62, banda: banda(t), lin: 1, destello: x.destello || 0, croma: 1.1 + (x.croma || 0) }, b); return { imagen: b.texture, texto: null }; };
/** Apagado: A se aplasta hasta un punto y B se enciende. k: 0 a 1. */
export function pasoTele(A, B, k, t, sal) {
  if (k < .74) { monta(A, null, null, { destino: destino('junta', { tipo: 'color' }) }); tele(destino('junta', { tipo: 'color' }).texture, { t, tele: .55, vin: .35, banda: banda(t), croma: 1 + 10 * k, apaga: Math.max(1e-4, k / .74) }, sal); return; }
  monta(B, null, null, { destino: destino('junta', { tipo: 'color' }) }); const g = golpe(k, .74, .26); tele(destino('junta', { tipo: 'color' }).texture, { t, tele: .5 * g, vin: .3 * g, banda: banda(t), croma: 12 * g, destello: .85 * g, cD: [1, .99, .96] }, sal);
}
/** Rebobinado: la imagen se corre, se le separan los colores y la franja sube, y aparece la escena que sigue. */
export function pasoRebobina(A, B, k, t, sal) {
  const m = .56, usa = k < m ? A : B, f = k < m ? entra(tramo(k, 0, m)) : 1 - sale(tramo(k, m, 1)), j = destino('junta', { tipo: 'color' }); monta(usa, null, null, { destino: j }); const g = Math.max(.7 * golpe(k, m, .22), .55 * suave(tramo(k, m - .12, m)) * (k < m ? 1 : 0));
  tele(j.texture, { t, tele: Math.min(1, f * 2.2), vin: .5 * f, banda: 1 - (k * 3.1) % 1, croma: 34 * f, tira: .085 * f, destello: g }, sal);
}
