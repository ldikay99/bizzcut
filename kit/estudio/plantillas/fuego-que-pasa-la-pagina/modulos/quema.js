// PAPEL QUE SE QUEMA Y DEJA VER LO QUE HAY DETRÁS. Simulación propia: del borde que arde sale gas, se mezcla con el aire, da hollín luminoso, sube y se agota.
// Unidades: píxeles de 1080 y segundos, con «y» hacia arriba.
//   const q = new Quema({ focos: [[x, y, segundo], …], dur, sem })   dónde y cuándo prende, y cuánto tarda en quemarse toda la hoja
//   q.avanza(fuentes, tq)                                            un cuadro de 1/30 s; se llama en orden
//   q.compone({ A, B, M, … })                                        A = el papel, B = lo de atrás, M = lo que va encima de los dos
//   q.libera()                                                       suelta la memoria de la tarjeta gráfica
import { gl, cv, W, H, tex, lienzo, doble, pasa, programa as P } from './gl.js'; import { LLAMA } from './llama.js';
// ---------- frente: hora a la que el fuego llega a cada punto; más rápido hacia arriba, con papel desigual y varios focos ----------
const TW = 270, TH = 480; const hh = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (hh(i, j, s) * (1 - u) + hh(i + 1, j, s) * u) * (1 - v) + (hh(i, j + 1, s) * (1 - u) + hh(i + 1, j + 1, s) * u) * v; };
function frente(focos, dur, sem) { const N = TW * TH, T = new Float32Array(N).fill(1e9), vel = new Float32Array(N), q = 4; for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const f = .5 * vn(x / 46, y / 46, sem) + .27 * vn(x / 19, y / 19, sem + 1) + .15 * vn(x / 8, y / 8, sem + 2) + .08 * vn(x / 3.4, y / 3.4, sem + 3); vel[y * TW + x] = .13 + 3.1 * Math.pow(Math.max(0, f - .16), 2.0); }
  const hp = [], pon = (t, i) => { let k = hp.length; hp.push([t, i]); while (k) { const p = (k - 1) >> 1; if (hp[p][0] <= hp[k][0]) break; [hp[p], hp[k]] = [hp[k], hp[p]]; k = p; } }, saca = () => { const r = hp[0], f = hp.pop(); if (hp.length) { hp[0] = f; let k = 0; for (;;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < hp.length && hp[c][0] < hp[m][0]) m = c; if (m === k) break; [hp[m], hp[k]] = [hp[k], hp[m]]; k = m; } } return r; };
  for (const [x, y, t] of focos) { const i = Math.round(y / q) * TW + Math.round(x / q); T[i] = t * 100; pon(t * 100, i); }
  const VE = []; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if ((i || j) && (Math.abs(i) < 2 || Math.abs(j) < 2 || (Math.abs(i) + Math.abs(j)) % 2)) { const m = Math.hypot(i, j), s = j / m; VE.push([i, j, m / (s > 0 ? 1 + 1.0 * s : 1 + .42 * s)]); }
  while (hp.length) { const [t, i] = saca(); if (t > T[i]) continue; const x = i % TW, y = (i / TW) | 0; for (const [a, b, c] of VE) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= TW || Y >= TH) continue; const k = Y * TW + X, z = t + c / (.5 * (vel[i] + vel[k])); if (z < T[k]) { T[k] = z; pon(z, k); } } }
  const or = Float32Array.from(T).sort(), M = or[Math.floor(N * .997)]; for (let i = 0; i < N; i++) T[i] = dur * Math.pow(T[i] / M, .82); return T; }
// ---------- sombreadores ----------
const RUIDOVEL = `uniform sampler2D v,s;uniform float dt,t,emp;uniform vec2 px;
void main(){vec2 P=u*R;vec4 a=texture(v,u);float l=texture(v,u-vec2(px.x,0)).y,r=texture(v,u+vec2(px.x,0)).y,b=texture(v,u-vec2(0,px.y)).x,c=texture(v,u+vec2(0,px.y)).x;
 a.z=(r-l-c+b)*.5;o=a;}`;
const FUERZA = `uniform sampler2D v,s;uniform float dt,t,emp,conf;uniform vec2 px;
void main(){vec2 P=u*R;vec4 a=texture(v,u),q=texture(s,u);float l=abs(texture(v,u-vec2(px.x,0)).z),r=abs(texture(v,u+vec2(px.x,0)).z),b=abs(texture(v,u-vec2(0,px.y)).z),c=abs(texture(v,u+vec2(0,px.y)).z);
 vec2 g=vec2(r-l,c-b);g/=length(g)+1e-3;vec2 f=conf*vec2(g.y,-g.x)*a.z;
 f.y+=emp*q.g;float w=sat(q.g*1.5);f.x+=w*900.*n3(vec3(P/90.,t*2.3));f.x+=w*500.*n3(vec3(P/34.+9.,t*4.));
 a.xy+=dt*f;a.xy*=exp(-dt*.55);o=vec4(clamp(a.xy,-2600.,2600.),0,1);}`;
const LLEVAV = `uniform sampler2D v;uniform float dt;void main(){vec2 q=texture(v,u).xy;q=texture(v,u-.5*dt*q/R).xy;o=vec4(texture(v,u-dt*q/R).xy,0,1);}`;
const DIVER = `uniform sampler2D v,s;uniform vec2 px;uniform float esc,ex;void main(){float l=texture(v,u-vec2(px.x,0)).x,r=texture(v,u+vec2(px.x,0)).x,b=texture(v,u-vec2(0,px.y)).y,c=texture(v,u+vec2(0,px.y)).y;vec4 q=texture(s,u);float e=ex*smoothstep(.35,.9,q.r);o=vec4((r-l+c-b)*.5/esc-e,0,0,1);}`;
const JACOBI = `uniform sampler2D p,d;uniform vec2 px;uniform float esc;void main(){float l=texture(p,u-vec2(px.x,0)).x,r=texture(p,u+vec2(px.x,0)).x,b=u.y<px.y?texture(p,u).x:texture(p,u-vec2(0,px.y)).x,c=u.y>1.-px.y?0.:texture(p,u+vec2(0,px.y)).x;o=vec4((l+r+b+c-esc*esc*texture(d,u).x)*.25,0,0,1);}`;
const GRADI = `uniform sampler2D p,v;uniform vec2 px;uniform float esc;void main(){float l=texture(p,u-vec2(px.x,0)).x,r=texture(p,u+vec2(px.x,0)).x,b=texture(p,u-vec2(0,px.y)).x,c=texture(p,u+vec2(0,px.y)).x;o=vec4(texture(v,u).xy-.5*vec2(r-l,c-b)/esc,0,1);}`;
// distancia con signo al frente (px): positiva = ya se quemó. dir = hacia el agujero
const FRENTE = `uniform sampler2D tT;uniform float tq,sem;
float hora(vec2 P){return texture(tT,P/R).x;}
vec2 tuerce(vec2 P){return P+11.*vec2(n2(P/47.+sem),n2(P/47.+31.+sem))+5.*vec2(n2(P/17.+3.),n2(P/17.+77.))+2.2*vec2(n2(P/6.),n2(P/6.+15.));}
float dist(vec2 P,out vec2 dir){vec2 Q=tuerce(P);float e=10.,c=hora(Q),l=c-hora(Q-vec2(e,0)),r=hora(Q+vec2(e,0))-c,b=c-hora(Q-vec2(0,e)),a=hora(Q+vec2(0,e))-c;vec2 g=vec2(l+r,b+a)/(2.*e);float m=length(vec2(max(abs(l),abs(r)),max(abs(b),abs(a))))/e;dir=-g/(length(g)+2e-5);return (tq-c)/clamp(m,1./2600.,1./240.);}
float carbon(vec2 P){float a=.5+.5*n2(P/38.+sem*2.),b=.5+.5*n2(P/13.+5.),c=.5+.5*n2(P/5.+9.);return 3.+30.*a*a*b+9.*b*c;}
`;
// escalares: r = combustible sin quemar, g = calor, b = hollín (luz), a = humo
const LLEVAS = FRENTE + `uniform sampler2D v,s;uniform float dt,t,quema,gasta;uniform vec2 ps;uniform vec3 libre;uniform vec4 fo[12];uniform vec4 fk[12];
vec4 cub(sampler2D T,vec2 U){vec2 z=1./ps,p=U*z-.5,f=fract(p);p-=f;vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2,t0=(p-.5)*ps,t3=(p+2.5)*ps,t12=(p+.5+w2/w12)*ps;
 vec4 c=texture(T,t12)*w12.x*w12.y+texture(T,vec2(t0.x,t12.y))*w0.x*w12.y+texture(T,vec2(t3.x,t12.y))*w3.x*w12.y+texture(T,vec2(t12.x,t0.y))*w12.x*w0.y+texture(T,vec2(t12.x,t3.y))*w12.x*w3.y;
 float k=w12.x*w12.y+(w0.x+w3.x)*w12.y+w12.x*(w0.y+w3.y);return c/k;}
void main(){vec2 P=u*R,q=texture(v,u).xy;q=texture(v,u-.5*dt*q/R).xy;vec2 U=u-dt*q/R;vec4 c=max(cub(s,U),0.),e=texture(s,U);
 vec4 m0=min(min(texture(s,U+ps*vec2(1,0)),texture(s,U-ps*vec2(1,0))),min(texture(s,U+ps*vec2(0,1)),texture(s,U-ps*vec2(0,1)))),m1=max(max(texture(s,U+ps*vec2(1,0)),texture(s,U-ps*vec2(1,0))),max(texture(s,U+ps*vec2(0,1)),texture(s,U-ps*vec2(0,1))));c=clamp(c,min(m0,e),max(m1,e));
 if(U.y<0.||U.x<0.||U.x>1.)c=vec4(0);
 float arde=smoothstep(.10,.34,c.r)*(1.-.6*smoothstep(.8,1.,c.r));
 c.g=max(c.g,arde)*exp(-dt*2.6)-dt*.25;c.b=c.b+dt*22.*arde*(1.-c.b)-dt*.6*c.b;c.a=c.a*exp(-dt*.9)+dt*1.5*smoothstep(.16,.05,c.r)*smoothstep(.25,.7,c.g);
 c.r-=dt*gasta*(.55+.9*(.5+.5*n3(vec3(P/60.,t*3.))));
 if(quema>.5&&tq>0.){vec2 d;float x=dist(P,d),w=carbon(P);float b=smoothstep(-26.,-6.,x)*smoothstep(w+8.,w-6.,x);float pa=.5+.5*n3(vec3(P/66.+sem,tq*1.3))+.26*n3(vec3(P/210.+sem,tq*.9));pa=smoothstep(.36,.66,pa+.16*d.y*-1.);float en=b*pa*smoothstep(0.,.08,tq)*smoothstep(libre.z*.46,libre.z,length(P-libre.xy));c.r=mix(c.r,1.,sat(en*dt*46.));c.b=mix(c.b,.0,sat(en*dt*20.));c.g=max(c.g,en*.8);c.a+=b*dt*1.2*(1.-pa);}
 for(int i=0;i<12;i++){vec4 f=fo[i];if(f.z<=0.)continue;vec4 k=fk[i];vec2 D=(P-f.xy)/vec2(f.z,f.z*k.y);float g=smoothstep(1.,.5,length(D)+.55*n3(vec3(P/26.,t*9.)))*k.x;c.r=mix(c.r,k.z,sat(g*dt*60.));c.b=mix(c.b,k.w,sat(g*dt*60.));c.g=max(c.g,g*.7);}
 o=clamp(c,0.,1.6);}`;
const EMPUJE = `uniform sampler2D v;uniform float dt;uniform vec4 fo[12];uniform vec4 fk[12];void main(){vec2 P=u*R;vec4 a=texture(v,u);for(int i=0;i<12;i++){vec4 f=fo[i];if(f.z<=0.)continue;float g=smoothstep(1.4,.3,length((P-f.xy)/f.z))*fk[i].x;a.y+=(f.w-a.y)*g*sat(dt*30.);}o=a;}`;
// luz propia de la llama: hollín caliente (naranja en el canto, casi blanco dentro), base azul translúcida
const EMITE = `uniform sampler2D s;uniform float w,azul;void main(){vec4 q=texture(s,u);float z=q.r,f=smoothstep(.10,.30,z),den=smoothstep(.10,.62,z);float osc=1.-.6*smoothstep(.74,.98,z);float S=q.b*q.b;
 float I=f*(.35+5.2*den*den)*S*osc;vec3 c=I*mix(mix(vec3(1.,.17,.015),vec3(1.,.36,.06),smoothstep(.05,.7,I)),vec3(1.,.63,.24),smoothstep(.6,3.,I));
 float can=smoothstep(.06,.16,z)*smoothstep(.46,.2,z);c+=vec3(.13,.17,.52)*azul*can*(1.-S)*(1.-S);
 o=vec4(c,sat(I*.5))*w;}`;
const BORROSO = `uniform sampler2D s;uniform vec2 d;void main(){vec4 a=vec4(0);float k=0.;for(int i=-12;i<=12;i++){float g=exp(-float(i*i)/50.);a+=g*texture(s,u+d*float(i));k+=g;}o=a/k;}`;
const LUZ = FRENTE + `uniform sampler2D s;uniform float quema;void main(){vec3 c=min(texture(s,u).rgb,vec3(1.7,1.15,.42));if(quema>.5&&tq>0.){vec2 d;float x=dist(u*R,d);c+=vec3(1.,.30,.05)*.9*exp(-pow((x-9.)/11.,2.));}o=vec4(c,1);}`;
const COMPONE = FRENTE + `uniform sampler2D A,B,M,F,L1,L2,L3,s;uniform float t,quema,amb,negro,kA,kB,semg;
vec3 li(vec3 c){return pow(c,vec3(2.2));}
float arruga(vec2 P){vec2 q=P+16.*vec2(n2(P/70.),n2(P/70.+9.));return n2(q/74.+2.)*.75+n2(q/31.+11.)*.30+n2(q/12.)*.09;}
float onda(vec2 P){return n2(P/420.+3.)*.7+n2(P/170.+8.)*.3;}
void main(){vec2 P=u*R;vec4 q=texture(s,u);q.a=0.;for(int i=0;i<16;i++){float r=.00284*sqrt(float(i)+.5)*3.2,a=float(i)*2.4;q.a+=texture(s,u+r*vec2(cos(a),.5625*sin(a))).a/16.;}vec2 hz=vec2(0);for(int i=1;i<5;i++){float r=float(i)*.008;hz+=vec2(texture(s,u+vec2(r,0)).g-texture(s,u-vec2(r,0)).g,texture(s,u+vec2(0,r*.5625)).g-texture(s,u-vec2(0,r*.5625)).g);}vec2 ca=hz*.55/R;
 vec3 l1=texture(L1,u).rgb,l2=texture(L2,u).rgb,luz=l1*.55+l2*1.5+texture(L3,u).rgb*3.2;
 vec3 col=li(texture(B,u+ca).rgb);col*=1.+kB*luz;
 if(quema>.5){vec2 dir;float x=dist(P,dir),w=carbon(P);float hu=smoothstep(w,w+70.,x);col*=mix(.30,1.,hu);
  if(x<w+3.){float lej=max(-x,0.),env=exp(-lej/58.)*smoothstep(0.,.12,tq);float enc=30.*env*env;vec2 Q=P+dir*enc;
   float e=3.,h0=arruga(P);vec2 gr=vec2(arruga(P+vec2(e,0))-h0,arruga(P+vec2(0,e))-h0)/e;vec3 N=normalize(vec3(-gr*62.*env-dir*(1.15*env),1.));
   vec3 a=li(texture(A,Q/R).rgb);float fib=n2(P/2.6)*.5+n2(vec2(P.x/17.,P.y/2.))*.5;a=mix(a*(1.+.05*fib),a+vec3(.0052,.0048,.0046)*(1.+.7*fib),negro);
   float tz=lej*(1.+.55*n2(P/64.+sem))+13.*n2(P/30.+4.)+8.*n2(P/10.)+4.*n2(P/4.);float ya=smoothstep(-.05,.12,tq),k1=smoothstep(150.,48.,tz)*smoothstep(0.,.35,tq),k2=smoothstep(84.,34.,tz)*ya,k3=smoothstep(47.,17.,tz)*ya;
   a=mix(a,a*vec3(.93,.76,.46),k1*(1.-negro));a=mix(a,a*vec3(.55,.29,.11),k2*(1.-negro));
   float cen=.5+.5*n2(P/4.);vec3 cb=mix(vec3(.0065,.0058,.0056),vec3(.030,.028,.028),cen*cen);a=mix(a,cb+vec3(.05,.045,.042)*negro*smoothstep(.25,.75,.5+.5*n2(P/11.+2.))*smoothstep(-6.,w,x),k3);
   vec3 dl=normalize(vec3(dir*.9+vec2(0,.25),.62));float nl=max(dot(N,dl),0.),pl=max(dot(N,normalize(vec3(-.35,.5,.8))),0.);vec3 hv=normalize(dl+vec3(0,0,1));float es=pow(max(dot(N,hv),0.),22.);
   float on1=onda(P+vec2(6,0))-onda(P-vec2(6,0))+onda(P+vec2(0,6))-onda(P-vec2(0,6));vec3 pc=a*(amb*mix(vec3(1.,.90,.74),vec3(1.,.965,.90),smoothstep(.45,1.,amb))*(1.+1.1*on1)*mix(1.,1.18*pl,env)+kA*luz*(.35+1.1*nl))+luz*es*mix(.012,.035,k3)*env;
   float br=.5+.5*n3(vec3(P/46.,t*1.7)),br2=.5+.5*n3(vec3(P/12.+3.,t*3.1));float on=smoothstep(.30,.72,br*.62+br2*.42);
   float ln=exp(-pow((x-w+1.5)/1.5,2.)),an=exp(-pow((x-w+4.)/6.,2.));
   vec3 as=(vec3(1.,.42,.10)*5.5*ln+vec3(1.,.13,.012)*1.0*an)*(.10+on*1.2);
   float gri=1.-abs(n2(P/9.+vec2(0,t*.3)))*2.;gri=smoothstep(.86,.99,gri)*smoothstep(-15.,-1.,x-w)*smoothstep(.45,.8,br);as+=vec3(1.,.2,.02)*1.5*gri;
   float al=1.-smoothstep(w-1.2,w+1.,x);col=mix(col,pc,al)+as*smoothstep(w+3.,w,x)*smoothstep(0.,.1,tq);}
  col=mix(col,vec3(.36,.36,.38)*(amb*.5+luz*.55),sat(q.a*.16)*.34);
 } else col=mix(col,vec3(.30,.31,.34)*(.03+luz*.5),sat(q.a*.16)*.34);
 vec4 m=texture(M,u);col=mix(col,li(m.rgb/max(m.a,.001))*(1.+.12*luz),m.a);
 vec4 f=texture(F,u);col=col*(1.-.55*sat(f.a))+f.rgb*1.15+l1*.045;
 col=mix(col,1.-(1.-.72)*exp(-(col-.72)/.28),step(.72,col));
 float g=h1(P+semg*vec2(13.1,7.7))-.5+h1(P*1.0+semg*3.3+91.)-.5;col=pow(max(col,0.),vec3(1./2.2));col+=g*.022*(1.-.6*dot(col,vec3(.33)));o=vec4(col,1);}`;
const VW = 270, VH = 480, SW = 540, SH = 960, VPX = [1 / VW, 1 / VH], HV = 4;
export class Quema {
  constructor({ focos = null, dur = 1.6, sem = 3, negro = 0, gasta = 5, emp = 9500, conf = 9, libre = [0, 0, 0] } = {}) { Object.assign(this, { libre, sem, negro, gasta, emp, conf, dur }); this.v = doble(VW, VH); this.p = doble(VW, VH); this.d = lienzo(VW, VH); this.s = doble(SW, SH); this.F = lienzo(SW, SH); this.l = [lienzo(VW, VH), lienzo(VW, VH), lienzo(VW, VH), lienzo(VW, VH)]; this.T = tex(TW, TH, gl.R32F); this.quema = focos ? 1 : 0; if (focos) { this.horas = frente(focos, dur, sem); gl.bindTexture(gl.TEXTURE_2D, this.T); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TW, TH, gl.RED, gl.FLOAT, this.horas); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); } this.im = {}; this.t = 0; for (const k of [this.v, this.p, this.s]) { k.a.borra(); k.b.borra(); } this.F.borra(); }
  // avanza un cuadro; fuentes = [{x,y,r,vy,k,alto,z,h}] cabezas que arden; tq = segundos de quema al final del cuadro
  avanza(fuentes, tq, { dt = 1 / 30, sub = 6, obt = .6, llamas = [] } = {}) { gl.disable(gl.BLEND); const fo = new Float32Array(48), fk = new Float32Array(48); fuentes.forEach((f, i) => { fo.set([f.x, f.y, f.r, f.vy ?? 260], i * 4); fk.set([f.k ?? 1, f.alto ?? 1, f.z ?? 1, f.h ?? 0], i * 4); }); this.F.borra(); const h = dt / sub, ini = sub - Math.max(1, Math.round(sub * obt));
    for (let j = 0; j < sub; j++) { this.t += h; const c = { dt: h, t: this.t, px: VPX, emp: this.emp, conf: this.conf, esc: HV, ps: [1 / SW, 1 / SH], fo, fk, tT: this.T, tq: tq - dt + h * (j + 1), sem: this.sem, quema: this.quema, gasta: this.gasta, ex: 5, libre: [this.libre[0], this.libre[1], Math.max(.01, this.libre[2])] }, { v, p, s, d } = this;
      pasa(P('rv', RUIDOVEL), v.b, { ...c, v: v.a.t }); v.gira(); pasa(P('fz', FUERZA), v.b, { ...c, v: v.a.t, s: s.a.t }); v.gira(); pasa(P('ej', EMPUJE), v.b, { ...c, v: v.a.t }); v.gira(); pasa(P('lv', LLEVAV), v.b, { ...c, v: v.a.t }); v.gira();
      pasa(P('dv', DIVER), d, { ...c, v: v.a.t, s: s.a.t }); for (let i = 0; i < 44; i++) { pasa(P('jc', JACOBI), p.b, { ...c, p: p.a.t, d: d.t }); p.gira(); } pasa(P('gd', GRADI), v.b, { ...c, p: p.a.t, v: v.a.t }); v.gira(); pasa(P('ls', LLEVAS), s.b, { ...c, v: v.a.t, s: s.a.t }); s.gira();
      if (j >= ini) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); pasa(P('em', EMITE), this.F, { s: s.a.t, w: 1 / (sub - ini), azul: this.azul ?? .014 }); gl.disable(gl.BLEND); } }
    for (const L of llamas) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); pasa(P('llama', LLAMA), this.F, { t: this.t + 40, sem: L.sem, gan: L.k, modo: 1, caja: [L.x, L.y, 0, L.alto] }); gl.disable(gl.BLEND); }
    this.tq = tq; const [a, b, e, f] = this.l; pasa(P('lz', LUZ), a, { s: this.F.t, tT: this.T, tq, sem: this.sem, quema: this.quema }); const bo = P('bo', BORROSO); pasa(bo, b, { s: a.t, d: [.7 / VW, 0] }); pasa(bo, a, { s: b.t, d: [0, .7 / VH] }); pasa(bo, b, { s: a.t, d: [3.4 / VW, 0] }); pasa(bo, e, { s: b.t, d: [0, 3.4 / VH] }); pasa(bo, f, { s: e.t, d: [5 / VW, 0] }); pasa(bo, b, { s: f.t, d: [0, 5 / VH] }); pasa(bo, e, { s: b.t, d: [11 / VW, 0] }); pasa(bo, f, { s: e.t, d: [0, 11 / VH] }); this.L1 = a.t; this.L2 = b.t; this.L3 = f.t; }
  sube(k, im) { let t = this.im[k]; if (!t) t = this.im[k] = tex(W, H, gl.RGBA8); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, im); return t; }
  compone({ A, B, M, negro = this.negro, amb = 1, kA = 1, kB = .5, n = 0 }) { const u = { A: this.sube('A', A), B: this.sube('B', B), M: this.sube('M', M), F: this.F.t, L1: this.L1, L2: this.L2, L3: this.L3, s: this.s.a.t, tT: this.T, tq: this.tq, sem: this.sem, t: this.t, quema: this.quema, amb, negro, kA, kB, semg: n % 97 }; pasa(P('co', COMPONE), null, u); return cv; }
  libera() { const f = o => { if (!o) return; if (o instanceof WebGLTexture) return gl.deleteTexture(o); if (o.a) { f(o.a); f(o.b); return; } gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); }; [this.v, this.p, this.d, this.s, this.F, this.T, ...this.l, ...Object.values(this.im)].forEach(f); }
}
