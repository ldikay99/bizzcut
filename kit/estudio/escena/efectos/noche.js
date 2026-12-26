// LUZ DE NOCHE: una pared que solo alumbra la llama de un fósforo. Las medidas del fósforo están en su propio dibujo (base 720×1280, multiplicada por 1,5);
// una vista P = { x, b, e } dice dónde queda la base de la llama, en píxeles, y cuánto crece todo.
import { THREE, motor, lienzo, textura } from '../tres.js';
import { fosforo } from './fosforo.js'; import { LLAMA } from './llama.js'; import { fotoFija } from './lente.js'; import { entorno, destino, hoja } from './cuadro.js';
import { enGL, programa, pasa, lienzoGL, deTres, salida } from './gl.js'; import { humo, brasa } from './humo.js';
import { h2, pinza, mezcla, ruido, una, GLSL_LIN } from './base.js';
const S = 1.5, LL = { x: 1012, base: 554, tip: 163 }, MF = { x: 890, y: 430, w: 350, h: 420, d: 1.7 }, PUNTA = [1013, 492];
function pared(P) {
  const { W, H } = motor(), d2 = 2, w = Math.round(W / d2), h = Math.round(H / d2), q = lienzo(w, h), z = q.getContext('2d'), I = z.createImageData(w, h), d = I.data, T = [[0, 196, 126, 52], [130, 158, 100, 41], [240, 112, 69, 27], [320, 86, 52, 20], [425, 66, 39, 14], [710, 31, 17, 5], [1030, 13, 7, 2], [1400, 8, 4, 1]];
  for (let j0 = 0; j0 < h; j0++) for (let i0 = 0; i0 < w; i0++) { const x = i0 * d2, y = j0 * d2, X = (x - P.x) / S + 2 * P.e, Y = (y - P.b) / S + 224 * P.e, r = Math.hypot(X, Y * (Y > 0 ? 1.12 : .96)) / P.e; let i = 0; while (i < T.length - 2 && r > T[i + 1][0]) i++; const a = T[i], b = T[i + 1], u = pinza((r - a[0]) / (b[0] - a[0])), n = 1 + .05 * (Math.sin(x * .9 + Math.sin(y * .31) * 3) * Math.sin(y * .83 + Math.sin(x * .17) * 2)) + (h2(x, y) - .5) * .10, o = (j0 * w + i0) * 4; for (let j = 0; j < 3; j++) d[o + j] = (a[j + 1] + (b[j + 1] - a[j + 1]) * u) * n; d[o + 3] = 255; }
  z.putImageData(I, 0, 0); const t = textura(q, false); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** El fósforo quemado, alumbrado por su llama. */
const fotoFosforo = () => una('fosE', () => {
  const s = new THREE.Scene(), w = Math.round(MF.w * MF.d * S), h = Math.round(MF.h * MF.d * S), u = 1 / (172 * S * MF.d), f = fosforo(1, { quemado: true, heroe: true }); s.environment = entorno([[12, 7, -3, 12, 3, 1.1, '#ffffff'], [3, 12, -13, 4, 2, .4, '#ffffff'], [2, 9, 12, 5, -5, .32, '#ffffff'], [9, 2, 2, 3, 14, .14, '#ffffff']], [[.25, .21, .16], [.25, .21, .16]]); s.environmentIntensity = .9; f.rotation.z = Math.PI - 1.065; f.position.set(((PUNTA[0] - MF.x) * MF.d * S - w / 2) * u, (h / 2 - (PUNTA[1] - MF.y) * MF.d * S) * u, 0); s.add(f);
  const a = new THREE.PointLight('#FFE6C4', 26, 0, 1.6), b = new THREE.PointLight('#FFDDB4', 15, 0, 1.6); a.position.set(f.position.x - .1, f.position.y + 1.1, 1.3); b.position.set(f.position.x + .9, f.position.y + .1, 1.4); s.add(a, b); const cam = new THREE.PerspectiveCamera(16, 1, .1, 100); cam.position.z = h * u / 2 / Math.tan(Math.PI / 22.5); return fotoFija(w, h, s, cam, { N: 32, apertura: .02, foco: V(0, 0, 0), exposicion: 1.15 }); });
function tuesta(k, f) { // el palo recibe menos luz cuanto más lejos queda de la llama, y se tuesta junto a la cabeza
  const todo = g => { k.fillStyle = g; k.fillRect(-9000, -9000, 18000, 18000); }; k.save(); k.globalCompositeOperation = 'source-atop'; let g = k.createRadialGradient(1013 * S, 440 * S, 90 * S, 1013 * S, 440 * S, 400 * S); g.addColorStop(0, `rgba(120,58,16,${.10 * f})`); g.addColorStop(.35, `rgba(96,46,14,${.42 * f})`); g.addColorStop(1, `rgba(26,11,3,${.84 * f})`); todo(g);
  g = k.createRadialGradient(1036 * S, 552 * S, 3 * S, 1036 * S, 552 * S, 62 * S); g.addColorStop(0, `rgba(12,6,3,${.92 * f})`); g.addColorStop(.34, `rgba(34,15,6,${.74 * f})`); g.addColorStop(.62, `rgba(92,44,14,${.42 * f})`); g.addColorStop(1, 'rgba(130,70,24,0)'); k.beginPath(); k.moveTo(1010 * S, 566 * S); k.lineTo(1066 * S, 536 * S); k.lineTo(1290 * S, 900 * S); k.lineTo(1190 * S, 900 * S); k.closePath(); k.clip(); todo(g); k.restore();
}
/** Fósforo ya tostado y su sombra, puestos en su sitio del cuadro. */
const puesto = P => una(`puesto${P.x}_${P.b}_${P.e}_${motor().W}`, () => {
  const { W, H } = motor(), m = fotoFosforo(), tos = lienzo(m.width, m.height, k => { k.scale(MF.d, MF.d); k.translate(-MF.x * S, -MF.y * S); k.drawImage(m, MF.x * S, MF.y * S, MF.w * S, MF.h * S); tuesta(k, 1); }), neg = lienzo(m.width, m.height, k => { k.drawImage(tos, 0, 0); k.globalCompositeOperation = 'source-in'; k.fillStyle = '#1a0c02'; k.fillRect(0, 0, m.width, m.height); });
  const en = (im, dx, dy, bl) => { const c = lienzo(W, H, k => { k.translate(P.x, P.b); k.scale(P.e, P.e); k.translate(-LL.x * S, -LL.base * S); if (bl) k.filter = `blur(${bl}px)`; const X = MF.x * S + dx, Y = MF.y * S + dy, w = MF.w * S, h = MF.h * S; k.drawImage(im, X, Y, w, h); }); const t = textura(c, false); t.premultiplyAlpha = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
  return { M: en(tos, 0, 0, 0), N: en(neg, -34, 22, 18) }; });
const BORRA = `uniform sampler2D s;uniform vec2 d;void main(){vec4 a=vec4(0);float k=0.;for(int i=-16;i<=16;i++){float x=float(i)*.1875,g=exp(-.5*x*x);a+=g*texture(s,u+d*x);k+=g;}o=a/k;}`;
const UNE = `uniform sampler2D A,M,N,L,ga,gb,gc,gd,K;uniform vec4 pen;uniform vec3 gl1;uniform float az,bm,hayL;${GLSL_LIN}
vec3 scr(vec3 a,vec3 b){return 1.-(1.-a)*(1.-clamp(b,0.,1.));}
void main(){vec2 P=vec2(u.x,1.-u.y)*R;vec3 c=texture(A,u).rgb;float r=clamp((length(P-pen.xy)/pen.z-45.)/max(pen.w-45.,1.),0.,1.);vec3 q=mix(vec3(gl1.x),vec3(gl1.y,gl1.y,min(1.,gl1.y+az)),r);c*=clamp(q,0.,1.);
 vec4 n=texture(N,u);c*=mix(vec3(1.),n.rgb/max(n.a,1e-3),n.a*.28);vec3 t=vec3(1.,.702,.278);if(hayL>.5){c=scr(c,t*texture(ga,u).a*.40*gl1.z);c=scr(c,t*texture(gb,u).a*.34*gl1.z);c=scr(c,t*texture(gc,u).a*.26*gl1.z);}
 vec4 m=texture(M,u);c=c*(1.-m.a)+m.rgb*bm;if(hayL>.5){vec4 l=texture(L,u);c=c*(1.-l.a)+l.rgb;c=scr(c,texture(gd,u).rgb*.22);}
 vec4 k=texture(K,u);c=scr(c,k.rgb);c+=(h1(u*R*1.3)-.5)*.008;o=vec4(aLin(c),1.);}`;
let G, nada, sucio = false;
function lienzos() { const { W, H } = motor(); if (G?.W === W) return G; return G = { W, L: lienzoGL(W, H), a: lienzoGL(W / 4 | 0, H / 4 | 0), b: lienzoGL(W / 4 | 0, H / 4 | 0), g: [0, 1, 2, 3].map(() => lienzoGL(W / 4 | 0, H / 4 | 0)) }; }
const brillo = f => f <= 0 ? .07 : mezcla(.20, 1, Math.pow(pinza(f), .7));
/** Pared, fósforo y llama en la textura que recibe el motor. `fuerza`: 0 apagada, 1 entera; `h`: segundos desde que se apagó (si es más de 0, sale humo). */
export function noche(t, fuerza, P, { sem = 1, h = -1, k = 0 } = {}) {
  const { W, H } = motor(), A = una(`pared${P.x}_${P.b}_${P.e}_${W}`, () => pared(P)), F = puesto(P), b = brillo(fuerza), hay = fuerza > .01, alto = Math.max(1, (LL.base - LL.tip) * S * fuerza) * P.e, yb = P.b - 50 * (1 - Math.min(1, fuerza)) * S * P.e, d = destino('escena' + k), foco = [P.x, P.b - (LL.base - 440) * S * P.e]; nada ||= hoja();
  if (h > 0) { const x = nada.limpia(), px = P.x + (PUNTA[0] - LL.x) * S * P.e, py = P.b + (PUNTA[1] - LL.base) * S * P.e, en = pinza(h / .5); humo(x, px, py, 600 * P.e * mezcla(.45, 1, pinza(h / .7)), t, { a: 1.5 * en, e: P.e }); brasa(x, px, py + 20, 90 * P.e, Math.exp(-h / .47)); nada.lista(); sucio = true; } else if (sucio || !nada.puesta) { nada.limpia(); nada.lista(); nada.puesta = true; sucio = false; }
  const [tA, tM, tN, tK] = [A, F.M, F.N, nada.t].map(deTres), sal = salida(d);
  enGL(() => { const g = lienzos(); if (hay) { pasa(programa('llama', LLAMA), g.L, { t: t + 40, sem, gan: 1, modo: 2, caja: [P.x, H - yb, 0, alto] }); const bo = programa('borraN', BORRA), B = (de, n, r) => { pasa(bo, g.a, { s: de, d: [r / W, 0] }); pasa(bo, n, { s: g.a.t, d: [0, r / H] }); }; const f = mezcla(.3, 1, pinza((fuerza - .3) / .7)) * P.e; B(g.L.t, g.g[3], 9 * P.e); B(g.L.t, g.g[2], 16 * f); B(g.g[2].t, g.g[1], 43 * f); B(g.g[1].t, g.g[0], 111 * f); }
    pasa(programa('uneN', UNE), sal, { A: tA, M: tM, N: tN, K: tK, L: g.L.t, ga: g.g[0].t, gb: g.g[1].t, gc: g.g[2].t, gd: g.g[3].t, pen: [foco[0], foco[1], P.e, mezcla(300, 1250, pinza(fuerza)) * S], gl1: [b * 1.25, b * b * .95, fuerza * (1 + .10 * ruido(t * 3.1, 4, 1))], az: 6 / 255, bm: Math.min(1.05, b * 1.05), hayL: hay ? 1 : 0 }); });
  return d.texture;
}
