// Composición vertical, 1080×1920. f es el cuadro del reloj (1 a 459); el cierre va aparte. Los textos y las pantallas salen de pieza.json.
import { F, W, H, CX, CY, I, C, K, A, CI, GIRO, CLAVE, PALABRA, GU, azar, cl, mez, suave, tabla, pasa, papel, hoja, marca, texto, rect, pan, cualPantalla, muneco, chisme, icono, portada, portadaOscura, cielo, cada, anota, cajasAnio, pixel, rejilla, cajasClave, uno, mano, manoCol, letrasDe, malla, llama, logo } from './comun.js';
import { mide, bloque, corta, rtl } from './base.js';
// esquinas de cada ventana, de atrás hacia delante
const q=(x,y,w,a=0,b=0)=>{const h=w*.842;return[[x,y+a],[x+w,y-a],[x+w+b,y+h+a*.4],[x-b*.5,y+h-a*.4]]};
const VENTANAS=[q(-330,-330,620,8),q(-150,-110,780,-9,8),q(420,-60,800,8,6),q(-290,500,830,10,-6),q(400,650,820,-7,8),q(300,236,820,-6,-6),q(780,900,740,8,6),q(330,1120,880,12,8),q(-330,1580,800,-12,10),q(-360,1080,860,8,-8),q(420,1640,800,8),q(-130,1300,900,-12,8),q(-36,440,880,9,10),q(118,860,900,-5,8)];

/* 1–19 · los años ruedan */
export function anios(f){papel();const k=1+(f-1)*.0026,[c,g]=hoja(undefined,2),X0=64,b=1090,pa=440;g.translate(440,900);g.scale(k,k);g.translate(-440,-900);let px=352;g.font=`600 ${px}px Pieza`;g.letterSpacing='-9px';g.fillStyle=K.tinta;
 const pre=A.numero.slice(0,-1),fin=A.numero.slice(-1),an=Math.min(1,840/g.measureText(A.numero).width);g.fillText(A.antes.slice(0,f<2?0:f<4?1:99),X0,690,840);if(an<1){px*=an;g.font=`600 ${px}px Pieza`}g.fillText(pre.slice(0,f<8?0:f<9?1:f<11?2:99),X0,b);const x=X0+g.measureText(pre).width;if(f>=13&&!/\d/.test(fin))g.fillText(fin,x,b);else 
 if(f>=13){const p=tabla(f,[[13,4],[14,5],[15,5.56],[16,5.82],[17,6.05],[18,6.28],[19,6.45]]);const choca=X0+Math.min(840,g.measureText(A.antes).width)>x-20;g.save();if(choca){g.beginPath();g.rect(0,740,W+200,H);g.clip()/* la palabra de arriba es larga: los números no la pisan */}for(let d=3;d<8;d++){const y=b+(d-p)*pa;if(y<200||y>1900)continue;const q=g.createLinearGradient(0,470,0,1480);q.addColorStop(0,K.tintaA(0));q.addColorStop(.34,K.tintaA(1));q.addColorStop(.66,K.tintaA(1));q.addColorStop(1,K.tintaA(0));g.fillStyle=q;g.fillText((+fin+d+3)%10,x,y)}g.restore();
  if(f>=17){g.fillStyle=K.tinta;g.save();g.translate(x+30,b+170-(f-17)*7);g.rotate(-.05);g.fillRect(-190,-9,170,12);g.restore()}}
 F.plano(c,undefined,I,[0,0,-.02,0]);F.pantalla({foco:.8,borde:1.3,lineas:.035,vineta:.17,desde:.72,comba:.35,grano:.012})}

/* 20–37 · el año en dos renglones curvados, con las letras que a ratos se vuelven bloques */
export function anio(f){const[c,g]=hoja(undefined,2.4),P=[];F.empieza(0,0,0);const pix=[32,34,35,37].includes(f),off=f<30?300*Math.pow(.74,f-20):0;
 const L0=cajasAnio(),u=L0.length-1;L0.forEach(([s,x,y,w,b],i)=>{const o=i==u?off:0;g.fillStyle='#fff';y+=o;if(y>b-20)y=b-20;if(pix){const m=pixel(s),cw=(w-12)/5,ch=(b-y-14)/m.length;m.forEach((r,j)=>[...r].forEach((v,k)=>{if(v=='1')g.fillRect(x+6+k*cw,y+8+j*ch,cw+.6,ch+.6)}));
   const h=y+(b-y)*(i%2?.36:.52);g.strokeStyle=K.medida;g.lineWidth=2.2;g.strokeRect(x,y,w,h-y-4);g.strokeRect(x,h+3,w*(i%3?1:.7),b-h-3);for(const[X1,Y1]of[[x+w*.55,(y+h)/2],[x+w*.4,(h+b)/2]])P.push([X1,Y1]);g.fillStyle='#fff';marca(g,`x: ${x+18}  y: ${Math.round(y)+10}`,x+3,y-10,20)}
  else{g.save();g.beginPath();g.rect(0,0,2000,b);g.clip();F.letra(g,s,x+7,y+11,w-14,b-11+o,'600 300px Pieza');g.restore();P.push([x+w/2,Math.min(b-20,(y+b+o)/2+(i==0?-14:0))]);g.strokeStyle=K.medida;g.lineWidth=2.2;g.strokeRect(x,y,w,b-y);g.fillStyle='#fff';marca(g,`x: ${x}  y: ${Math.round(y)}`,x+3,y-10,22)}});
 g.strokeStyle='#ddd';g.lineWidth=1.8;const st=pix?2:1;for(let i=0;i+st<P.length;i+=st){const[a,q]=P[i],[d,e]=P[i+st];F.via(g,[a,q,a+(d-a)*.3,q+130,a+(d-a)*.7,e+130,d,e],.55,[9,7],11)}const L=P.at(-1);F.via(g,[L[0],L[1],1010,520,620,330,P[0][0],P[0][1]],.52,[9,7],12);if(pix)for(let i=0;i<P.length-3;i+=3)F.via(g,[P[i][0],P[i][1],P[i][0]+80,360,P[i+3][0]-60,360,P[i+3][0],P[i+3][1]],.5,[9,7],11);for(const p of P)F.punto(g,p[0],p[1],7.5,K.punto);
 F.plano(c,undefined,[1.02,.03,-.012,-.02,1.02,.0,.02,-.07,1],[-.06,-1.1,-.075,1.25]);
 if(f<30||pix){const[d,h]=hoja(undefined,2);h.strokeStyle='#cfcfcf';h.lineWidth=2.4;const y=f<30?1500+Math.max(0,24-f)*60:1400;F.via(h,[180,1030,200,y+260,760,y+260,810,1010+off*.4],.52,[13,9],17);if(pix)F.via(h,[520,1000,600,1560,1000,1640,1120,1180],.5,[13,9],17);F.via(h,[-40,1700,300,1480,700,1900,1120,1600],.5,[13,9],17);F.plano(d)}
 F.pantalla({foco:.5,borde:.4,lineas:.006,vineta:0,grano:.006})}

/* 38–96 · la caja que escribe mientras cambia la pantalla: el original se acerca, aquí además se apila */
export function escribe(f){const p=cualPantalla(f),n=p.n,d=p.d,s=1+(f-85)*.0033,Z=[-160,-300,1400,2520],[c,g]=hoja(Z,1.4);F.empieza(0,0,0);
 if(n=='cielo'){g.filter='blur(4px) saturate(1.05)';const i=C.cielo??=cielo(d,1500,2000),h=2560,w=h*i.width/i.height;g.drawImage(i,540-w*.52,-320,w,h);g.filter='none';g.fillStyle='rgba(90,140,190,.2)';g.fillRect(-300,-400,3000,3000)}
 else{const q=p.diag?g.createLinearGradient(1080,-100,0,1900):g.createLinearGradient(0,-100,0,2000);p.f.forEach((k,i)=>q.addColorStop(i/3,k));g.fillStyle=q;g.fillRect(-300,-400,3000,3000)}
 g.translate(230,960);g.scale(s,s);g.translate(-230,-960);const a=744,b=1206,x=50;
 if(p.muneco)muneco(g,x+60,a-280,40,d.color);
 else{const s=d.apoyo?1:0,B=bloque(d.titulo||d.nombre,{max:900,tam:p.serif?170:148,peso:600,esp:-.03,renglones:2,inter:1.04,alto:330}),lh=B.inter,y=a-64-s*66-(B.L.length-1)*lh;if(p.icono)icono(g,p.k,x+22,y-B.tam*.72-150,124);
  if(n=='cielo'){g.shadowColor='rgba(10,30,60,.55)';g.shadowBlur=30}B.L.forEach((l,i)=>p.serif?texto(g,l,x+20,y+i*lh,B.tam,p.tc,500,{ls:-.02,fam:'PiezaSerif',max:900}):texto(g,l,x+20,y+i*lh,B.tam,p.tc,600,{ls:-.03}));if(s)texto(g,d.apoyo,x+24,a-58,57,p.tc,600,{max:880});g.shadowBlur=0}
 if(p.bajo){rect(g,x+14,a+40,2400,b-a+130,40,'#20201d');rect(g,x+36,b+34,440,100,20,'#2b2b27');texto(g,d.botones[0]||d.nombre,x+66,b+103,56,'#d6d4cd',600,{max:380})}
 rect(g,x,a,2400,b-a,n=='cielo'?20:44,p.caja);if(p.borde){g.strokeStyle=p.borde;g.shadowColor=p.borde;g.shadowBlur=30;g.lineWidth=7;g.stroke();g.shadowBlur=0}else if(!p.claro){g.strokeStyle='rgba(255,255,255,.07)';g.lineWidth=2;g.stroke()}
 let ix=x+56;for(const t of p.i||[]){const y=b-42;if(['lapiz','mic','o+'].includes(t))ix+=chisme(g,t,ix,y,1);else{const P=t=='+'?72:n=='gris'?46:54,w=mide(t,P,600,-.022).w;if(n=='gris'||n=='negro')rect(g,ix-20,y-58,w+44,82,20,'#3a3a3c');texto(g,t,ix,y,P,p.tinta+'e0',600);ix+=w+66}}
 let px=x+6,py=b+38;const bs=p.p?d.botones.slice(0,4):[];bs.forEach((t,i)=>{const ex=p.cuadro?78:0,w=mide(t,56,600,-.018).w+68+ex;if(px+w>930){px=x+6;py+=126}rect(g,px,py,w,104,p.redondo?52:22,n=='negro'?'#2a2a2b':n=='borde'?'#232327':'#ffffff12');if(ex)rect(g,px+30,py+30,44,44,10,['#f0744a','#e8b53c','#5a5cf0','#39a5d8'][i]);texto(g,t,px+34+ex,py+72,56,p.tinta+'f0',600,{ls:-.018});px+=w+22});
 if(n=='claro')d.botones.slice(0,2).forEach((l,i)=>texto(g,l,x+24,b+110+i*72,57,'#46464b',600,{ls:-.018,max:880}));
 // la página sigue hacia abajo: la pantalla de ese producto
 {const i=d.im,y0=Math.max(1530,(bs.length?py+104:0)+56),w=940,h=560,e=w/i.width;g.save();rect(g,x,y0,w,h,34);g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=50;g.fillStyle='#111';g.fill();g.shadowBlur=0;g.clip();g.drawImage(i,x,y0-34*.94,w,i.height*e);g.restore()}
 F.plano(c,Z,I,[-.1,0,-.035,0]);F.pantalla({foco:.8,borde:1.2,lineas:p.claro||n=='color'?.045:.09,vineta:.3,desde:.66,comba:.3,grano:.016,fx:.42,fy:.45,fini:.34,lejos:16})}
// 38–44 y 97 · la pantalla convertida en trama
export function escribeTrama(f){if(f>=42&&f<=44){escribe(48);const c=F.copia(540,960),k=F.lienzo(W,H),q=k.getContext('2d');q.filter='contrast(1.9) brightness(1.5) grayscale(.6)';q.drawImage(c,0,0,W,H);F.empieza(0,0,0);F.plano(F.trama(k,24,{ruido:.05,luz:(l,i,j)=>azar(j,3,f>>1)>.5&&azar(i>>2,j,f)>.3?cl(l*2.6+(azar(i,j,f)-.5)*.5):l*.5}));return F.pantalla({foco:.6,borde:.4,lineas:.015})}
 escribe(f==97?96:39);const c=F.copia();F.empieza(0,0,0);const o=F.lienzo(W,H),q=o.getContext('2d');if(f<97)q.filter='brightness(.85) contrast(1.5) saturate(.55)';else q.filter='contrast(1.3)';q.drawImage(c,0,0);if(f==97){q.filter='none';const r=q.createRadialGradient(540,960,420,540,960,1150);r.addColorStop(0,'rgba(70,70,80,0)');r.addColorStop(1,'rgba(70,70,80,.75)');q.fillStyle=r;q.fillRect(0,0,W,H)}F.plano(F.trama(o,f==97?33.1:22.5,{ruido:.2}));F.pantalla({foco:.6,borde:.3,lineas:.012,grano:.02})}

/* 98–127 · la frase centrada, con cortes a trama */
export function frase(f){if(f==98||f==100||f==101||(f>=103&&f<=107)){const c=F.lienzo(W,H),g=c.getContext('2d'),r=g.createLinearGradient(0,0,W,H);r.addColorStop(0,'#dadada');r.addColorStop(.5,'#ececee');r.addColorStop(1,'#e2dfe6');g.fillStyle=r;g.fillRect(0,0,W,H);for(let i=0;i<40;i++){g.fillStyle=`rgba(${i%2?'255,255,255':'140,140,150'},.13)`;g.fillRect(azar(i,f)*W-200,azar(i,2)*H,200+azar(i,3)*400,20+azar(i,4)*150)}
  F.empieza(0,0,0);F.plano(F.trama(c,33.1,{ruido:.1,punto:.885,luz:(l,i,j)=>l+(j%2?-.04:.035)+(azar(i>>2,j,f)-.5)*.05-.02}));return F.pantalla({foco:.7,borde:.3,lineas:.012,vineta:.03,grano:.03})}
 papel(1.02);const[c,g]=hoja(undefined,2);cada(f,g);F.plano(c);F.pantalla({foco:.7,borde:.9,lineas:.04,vineta:.06,grano:.01})}

/* 128–167 · ventanas que se apilan mientras la cámara se aleja */
const NACE=[163,129,133,131,137,135,139,142,151,145,148,154,157,160];
export function ventanas(f,limpia,sinTexto){const s=tabla(f,[[128,1.42],[131,1.36],[133,1.32],[135,1.282],[136,1.254],[137,1.226],[139,1.197],[142,1.159],[145,1.126],[151,1.082],[157,1.036],[163,1],[167,.985]]),px=tabla(f,[[128,-128],[135,-101],[137,-75],[139,-53],[142,-29],[145,-15],[151,-6],[157,-2],[163,0]]),A=([x,y])=>[540+(x-540)*s+px*.5,960+(y-960)*s],kk=-.1+.05*cl((s-1)/.28);
 papel(1.02);if(f<164&&!sinTexto){const[c,g]=hoja(undefined,2);cada(f,g);F.plano(c)}
 VENTANAS.forEach((e,i)=>{const d=f-NACE[i];if(d<0)return;const k=d<1?.965:d<2?.99:1,q=e.map(A),mx=(q[0][0]+q[2][0])/2,my=(q[0][1]+q[2][1])/2;F.ventana(pan(13-i).tex,q.map(([x,y])=>[mx+(x-mx)*k,my+(y-my)*k]),[0,0,-Math.min(-kk,.128/Math.max(...q.map(([x,y])=>((x-540)**2+(y-960)**2)/921600))),0])});
 if(!limpia&&f>=135){const[c,g]=hoja(undefined,2);g.strokeStyle=K.guia;g.lineWidth=2.6;const caj=(x,y,w,h)=>{const a=w*.35,b=h*.34;g.beginPath();for(const[X,Y,s,t]of[[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]){g.moveTo(X+s*a,Y);g.lineTo(X,Y);g.lineTo(X,Y+t*b)}g.stroke()};
  const hn=f>=157?150:300,b0=A([330,290]),b1=A([900,290+hn]);caj(b0[0],b0[1],b1[0]-b0[0],b1[1]-b0[1]);const p1=A([640,360]),p2=A([150,900]),p3=A([900,1700]);
  if(f>=157)caj(...A([80,880]),190*s,40*s);if(f>=145)caj(...A([850,1680]),100*s,40*s);g.strokeStyle='#fff';g.lineWidth=2.6;const v=[[640,360,250,180,60,520,150,900],[150,900,60,1500,420,1860,900,1700],[900,1700,1120,1250,980,520,640,360]].map(q=>{const r=[];for(let i=0;i<8;i+=2)r.push(...A([q[i],q[i+1]]));return r});
  if(f>=157){F.via(g,v[0],.56,[13,8],15);F.via(g,v[1],.55,[13,8],15);F.via(g,v[2],.6,[13,8],15)}else if(f>=145)F.via(g,[...p1,p1[0]+330,p1[1]+300,p1[0]+380,p3[1]-300,...p3],.6,[13,8],15);
  F.punto(g,...p1,7.5,'#fff');if(f>=157)F.punto(g,...p2,7.5,'#fff');if(f>=145)F.punto(g,...p3,7.5,'#fff');g.fillStyle='#fff';const R=Math.round;marca(g,`x: ${R(b0[0])}  y: ${R(b0[1])}`,b0[0],b0[1]-12,26);if(f>=157){const q=A([80,880]);marca(g,`x: ${R(q[0])}  y: ${R(q[1])}`,q[0],q[1]-14,26)}if(f>=145){const q=A([850,1680]);marca(g,`x: ${R(q[0])}  y: ${R(q[1])}`,Math.min(q[0],790),q[1]-12,26)}F.plano(c)}
 F.pantalla({foco:.8,borde:1.5,lineas:.04,vineta:.05,grano:.012})}
export function ventanasTrama(f){ventanas(f,true,true);const c=F.copia(),k=F.lienzo(W,H),q=k.getContext('2d');q.filter='contrast(1.35) brightness(.86)';q.drawImage(c,0,0);F.empieza(.6,.6,.6);F.plano(F.trama(k,15,{ruido:.14,punto:.8}),undefined,[1.1,0,0,0,1.1,0,0,0,1],[0,0,-.07,0]);F.pantalla({foco:.6,borde:.8,lineas:.02,vineta:.12,grano:.02})}

/* 168–190 · «PERO»: bloques gigantes, símbolos y luego celdas */
const PE=18,PN=60,PM=107;
const celdasPero=()=>C.pero??=rejilla(GIRO,{cols:60,filas:107,x0:4,y0:33,ancho:48,alto:34,sep:1,tope:17});
export function pero(f){const{on}=celdasPero(),e=PE,d=F.lienzo(PN,PM),x=d.getContext('2d'),p=x.createImageData(PN,PM),q=p.data;let k=0;for(let j=0;j<PM;j++)for(let i=0;i<PN;i++,k+=4){const v=on(i,j)?(f<183&&azar(i,j,f)>.95?150:236):[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>on(i+a,j+b))?12+16*(azar(i,j,f>>1)>.9):azar(i,j,f>>1)>.9?22:0;q[k]=q[k+1]=q[k+2]=v;q[k+3]=255}x.putImageData(p,0,0);const G=F.lienzo(W,H),y=G.getContext('2d');y.imageSmoothingEnabled=false;y.drawImage(d,0,0,PN*e,PM*e);F.empieza(0,0,0);F.plano(F.trama(G,e,{ruido:0,nitida:1}));F.pantalla({foco:.6,borde:.4,lineas:.012,vineta:.03,grano:.012})}
export function peroMacro(f){const G0=celdasPero(),on=G0.on,t2=G0.x+(G0.letra[0]||0)+(G0.letra[1]||0)+1,e=PE,[c,g]=hoja(undefined,2.6),simb=(g,m,x,y,s)=>{g.lineWidth=s*.17;g.beginPath();const a=s*.14,b=s*.86;if(m==0)g.arc(x+s/2,y+s/2,s*.35,0,7);else if(m==1){g.moveTo(x+a,y+a);g.lineTo(x+b,y+b);g.moveTo(x+b,y+a);g.lineTo(x+a,y+b)}else if(m==2){g.moveTo(x+a,y+s/2);g.lineTo(x+b,y+s/2)}else if(m==3){g.moveTo(x+s/2,y+a);g.lineTo(x+s/2,y+b)}else{g.moveTo(x+a,y+b);g.lineTo(x+b,y+a)}g.stroke()};
 g.fillStyle='#fafafa';g.strokeStyle='#fafafa';g.lineCap='round';const G=f<172?2:1,tope=f<171?Math.min(27,t2+3):PN;
 for(let j=33;j<68;j+=G)for(let i=4;i<tope;i+=G){const u=on(i,j)||(G>1&&(on(i+1,j+1)||on(i+1,j)));if(!u)continue;const s=e*G,X=i*e,Y=j*e,z=azar(i>>2,j>>2,f);
  if(f==168){if(z>.22)simb(g,z>.8?0:z>.5?1:(i+j)/G%2?2:3,X,Y,s)}else if(f==169){if(z>.3){g.fillRect(X+1,Y+1,s-2,s-2);g.save();g.strokeStyle='#000';g.lineCap='butt';simb(g,1,X,Y,s*.99);g.restore()}else simb(g,z>.15?0:4,X,Y,s)}else if(f==170){if(z>.3)g.fillRect(X,Y,s+.7,s+.7);else simb(g,1,X,Y,s)}else if(f==171)simb(g,i<16?4:[0,1,1,4][z*4|0],X,Y,s);else if(f==173)simb(g,4,X-4,Y-4,s+8);else g.fillRect(X,Y,s+.7,s+.7)}
 for(let i=0;i<90;i++){const a=azar(i,f>>1)*PN|0,b=24+azar(i,2,f>>1)*56|0;if(!on(a,b)&&(f<172||i<40))simb(g,i%3?1:0,a*e,b*e,e*(f<172?1.35:.5))}
 for(let i=0;i<14;i++)if(f<176)simb(g,i%3?1:0,(18+i)*e,68.6*e,e*(f<172?1.1:.6));
 const k=2.05*(1+Math.max(0,176-f)*.012);F.empieza(0,0,0);F.plano(c,undefined,[k,f<171?-.2:.02,f<171?.36:.03,f<171?.1:0,2.7,-.12,0,.5,1],[f<171?.1:0,-1.2,-.1,1.6]);
 const[d,h]=hoja(undefined,2);h.strokeStyle='#fafafa';h.lineCap='round';for(let j=0;j<5;j++)for(let i=0;i<20;i++)simb(h,(i*3+j+f)%4?0:1,430+i*37+j*8,1722+j*40,37);
 h.lineWidth=2.4;h.lineCap='butt';h.strokeStyle=K.guia;for(const q of f<171?[[90,470,400,330,520,760,130,900],[120,1050,430,930,540,1250,90,1400]]:[[-20,520,170,400,250,800,-10,960],[420,480,660,460,680,820,430,850]]){h.beginPath();for(let i=0;i<8;i+=2)i?h.lineTo(q[i],q[i+1]):h.moveTo(q[i],q[i+1]);h.closePath();h.stroke()}
 h.strokeStyle='#8a8a8a';F.via(h,[60,420,240,160,560,180,700,560],null,[15,10]);F.via(h,[520,1180,600,1560,900,1500,1010,1000],.5,[15,10],16);F.punto(h,540,900+(f-168)*2,8,K.llama);F.punto(h,f<171?300:60,f<171?600:700,8,K.llama);h.fillStyle='#d8d8d8';h.save();h.translate(110,1330);h.rotate(-.3);marca(h,'x: 278  y: 571',0,0,36);h.restore();F.plano(d);F.pantalla({foco:.9,borde:.8,lineas:.02,vineta:.02,grano:.008})}

/* el ojo, dibujado: piel, párpados, pestañas, iris con fibras, pupila, reflejo de las ventanas y brillo */
export const refleja=()=>{ventanas(166,true);const c=F.lienzo(1200,675),s=F.copia();c.getContext('2d').drawImage(s,0,560,1080,607.5,0,0,1200,675);return c};
function ojo(ab=1,cx=540,cy=1250,R=400){const id=[ab.toFixed(2),cx,cy,R].join();if(C.ojo?.id==id)return C.ojo.c;const mx=x=>(x-940)*.8+540,my=y=>y+705;
 const c=F.lienzo(W,H),g=c.getContext('2d'),q=(x0,y0,x1,y1,...p)=>{const l=g.createLinearGradient(x0,y0,x1,y1);p.forEach(([o,k])=>l.addColorStop(o,k));return l},r=(x,y,R,...p)=>{const l=g.createRadialGradient(x,y,0,x,y,R);p.forEach(([o,k])=>l.addColorStop(o,k));return l};
 g.fillStyle=q(0,500,W,1250,[0,'#1fa5dd'],[.22,'#1d6fc0'],[.45,'#3a4a8c'],[.66,'#a4522e'],[1,'#efbd9c']);g.fillRect(0,0,W,H);
 g.filter='blur(38px)';g.fillStyle='#0e3f8e';g.beginPath();g.ellipse(420,560,620,110,-.05,0,7);g.fill();g.fillStyle='#0b2f74';g.beginPath();g.ellipse(300,-20,700,150,0,0,7);g.fill();g.fillStyle='#f3c9ae';g.beginPath();g.ellipse(900,1890,560,130,-.14,0,7);g.fill();g.fillStyle='#46d6ee';g.beginPath();g.ellipse(-20,1120,110,380,0,0,7);g.fill();g.fillStyle='rgba(20,16,60,.5)';g.beginPath();g.ellipse(420,1830,480,60,.05,0,7);g.fill();
 // ceja
 g.filter='blur(2.5px)';g.lineCap='round';for(let i=0;i<260;i++){const u=azar(i,21),v=azar(i,22),x=30+u*1010,y=236-Math.sin(u*2.5)*128+(v-.5)*96*(1-u*.55),l=70+azar(i,23)*60,a=-1.15+u*1.25+(v-.5)*.4;g.strokeStyle=`rgba(12,8,18,${.45+azar(i,24)*.45})`;g.lineWidth=5+azar(i,25)*4;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+Math.cos(a)*l*.5,y+Math.sin(a)*l*.6,x+Math.cos(a+.35)*l,y+Math.sin(a+.35)*l*.8);g.stroke()}
 const top=my(mez(860,40,ab)),lo=my(mez(900,1060,ab)),A=[mx(70),my(690)],B=[mx(1850),my(610)],c1=mx(430),c2=mx(1290),c3=mx(1500),c4=mx(560),arr=()=>{g.moveTo(...A);g.bezierCurveTo(c1,top,c2,top-40,...B)},aba=()=>g.bezierCurveTo(c3,lo+60,c4,lo+90,...A);
 // pliegue del párpado
 g.filter='blur(12px)';g.lineWidth=46;g.strokeStyle='rgba(24,14,30,.6)';g.save();g.translate(0,-105);g.beginPath();arr();g.stroke();g.restore();g.lineWidth=70;g.strokeStyle='rgba(255,190,160,.25)';g.save();g.translate(0,92);g.beginPath();g.moveTo(...B);aba();g.stroke();g.restore();g.filter='none';
 g.save();g.beginPath();arr();aba();g.clip();g.fillStyle=q(0,0,W,0,[0,'#1f4f74'],[.24,'#6b8ea2'],[.74,'#a89a95'],[.9,'#8a5c4c'],[1,'#5e3427']);g.fillRect(0,0,W,H);g.lineWidth=2;for(let i=0;i<26;i++){g.strokeStyle='rgba(176,60,50,.28)';const s=i%2?1:-1,y=my(460+azar(i)*330),x=s>0?1060:20;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x-s*150,y+azar(i,2)*60-30,x-s*(210+azar(i,3)*120),y+azar(i,4)*90-45);g.stroke()}
 g.fillStyle=r(cx,cy,R,[0,'#3a2c12'],[.42,'#6a5426'],[.62,'#6f7043'],[.82,'#3f6a62'],[.93,'#16302f'],[1,'#060b0c']);g.beginPath();g.arc(cx,cy,R,0,7);g.fill();
 for(let i=0;i<300;i++){const a=i/300*6.2832+azar(i)*.03,k=.4+azar(i,1)*.12,m=.68+azar(i,2)*.27;g.strokeStyle=i%3==0?'rgba(20,26,16,.5)':i%3==1?'rgba(214,190,120,.34)':'rgba(130,180,165,.28)';g.lineWidth=1.5+azar(i,5)*3.2;g.beginPath();g.moveTo(cx+Math.cos(a)*R*k,cy+Math.sin(a)*R*k);g.lineTo(cx+Math.cos(a+.03)*R*m,cy+Math.sin(a+.03)*R*m);g.stroke()}
 g.fillStyle=r(cx,cy,R*.45,[0,'#020202'],[.86,'#040404'],[1,'#04040400']);g.beginPath();g.arc(cx,cy,R*.45,0,7);g.fill();g.filter='blur(22px)';g.strokeStyle='rgba(4,8,12,.55)';g.lineWidth=46;g.beginPath();g.arc(cx,cy,R,0,7);g.stroke();g.filter='none';
 g.save();g.beginPath();g.arc(cx,cy,R*.93,0,7);g.clip();const rf=F.lienzo(1000,1000),h=rf.getContext('2d'),N=200;for(let i=0;i<N;i++){const u=(i+.5)/N*2-1,k=Math.asin(u*.96)/1.29,e=Math.sqrt(1-u*u*.55),al=560*e;h.drawImage(C.refl,(k*.5+.5)*1194,0,6,675,i*5,430-al/2+u*u*36,5.6,al)}h.globalCompositeOperation='destination-in';const m=h.createRadialGradient(500,430,120,500,430,470);m.addColorStop(0,'#000');m.addColorStop(.62,'rgba(0,0,0,.92)');m.addColorStop(1,'rgba(0,0,0,0)');h.fillStyle=m;h.fillRect(0,0,1000,1000);g.globalAlpha=.86;g.filter='blur(2px) contrast(1.1) brightness(.82)';g.drawImage(rf,cx-R*.86,cy-R*.96,R*1.72,R*1.72);g.filter='none';g.restore();
 g.filter='blur(5px)';g.fillStyle='#fbffff';g.beginPath();g.ellipse(cx+R*.56,cy-R*.4,R*.075,R*.2,.5,0,7);g.fill();g.beginPath();g.ellipse(cx-R*.46,cy+R*.5,R*.07,R*.05,0,0,7);g.fill();
 g.filter='blur(30px)';g.lineWidth=260;g.strokeStyle='rgba(4,5,14,.8)';g.beginPath();arr();g.stroke();g.filter='none';g.restore();
 g.lineCap='round';g.strokeStyle='#9c5f55';g.lineWidth=12;g.filter='blur(4px)';g.beginPath();g.moveTo(...B);aba();g.stroke();g.filter='none';g.strokeStyle='#0a0809';g.lineWidth=34;g.beginPath();arr();g.stroke();
 const bz=(t,a,b,c,d)=>(1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d;for(let i=0;i<120;i++){const t=.04+i/119*.94+azar(i,9)*.006,x=bz(t,A[0],c1,c2,B[0]),y=bz(t,A[1],top,top-40,B[1]),mata=Math.sin(i*.9)*46,l=(130+azar(i)*150)*(.5+Math.sin(t*3.14)*.65),dx=(t-.47)*300+mata+azar(i,3)*24,dy=-l*mez(-.55,1,ab);g.fillStyle='#070508';g.beginPath();const w=5+azar(i,2)*4;g.moveTo(x-w,y+6);g.quadraticCurveTo(x+dx*.12-w,y+dy*.62,x+dx,y+dy);g.quadraticCurveTo(x+dx*.12+w,y+dy*.52,x+w,y+6);g.fill()}
 for(let i=0;i<96;i++){const t=.07+i/95*.86+azar(i,9)*.012,x=bz(t,B[0],c3,c4,A[0]),y=bz(t,B[1],lo+60,lo+90,A[1]),l=26+azar(i,4)*58,dx=(x-540)*.07+Math.sin(i*1.1)*16;g.fillStyle='rgba(16,7,8,.78)';g.beginPath();g.moveTo(x-3,y);g.quadraticCurveTo(x+dx*.1-2,y+l*.7,x+dx,y+l);g.quadraticCurveTo(x+dx*.1+2,y+l*.6,x+3,y);g.fill()}
 // piel: poros y pliegues finos, solo fuera del ojo
 g.save();g.beginPath();g.rect(0,0,W,H);arr();aba();g.clip('evenodd');for(let i=0;i<6500;i++){const x=azar(i)*W,y=azar(i,1)*H,k=azar(i,2);g.fillStyle=k>.5?'rgba(255,225,205,.07)':'rgba(10,5,25,.1)';g.beginPath();g.ellipse(x,y,2+k*7,1+k*2.4,(y<cy?-.25:.25)*(x-540)/540,0,7);g.fill()}g.restore();
 C.ojo={id,c};return c}

/* 191–217 · la pila se vuelve trama, el ojo se abre y la frase se escribe */
export function mira(f){const ab=tabla(f,[[199,.0],[202,.12],[204,.42],[206,.7],[208,.9],[212,1]]);let base;
 if([191,192,194,196,198].includes(f)){ventanas(167,true);const c=F.copia(),k=F.lienzo(W,H),q=k.getContext('2d');q.filter=`contrast(1.5) brightness(${f==191?.5:.72}) saturate(.9)`;q.drawImage(c,0,0);q.filter='none';const r=q.createRadialGradient(480,900,500,540,960,1150);r.addColorStop(0,'rgba(0,0,0,0)');r.addColorStop(1,`rgba(${f>196?'2,2,20':'20,8,2'},${.5+(f-191)*.05})`);q.fillStyle=r;q.fillRect(0,0,W,H);base=F.trama(k,22.5,{ruido:.05})}
 else if(f<199||[199,201,203,211,213,215,217].includes(f)){const c=ojo(f<199?1:ab),k=F.lienzo(W,H),q=k.getContext('2d');q.filter=`contrast(1.45) brightness(${f==217?.42:.62}) saturate(.75)`;q.drawImage(c,0,0);base=F.trama(k,22.5,{ruido:.05})}
 F.empieza(0,0,0);if(base)F.plano(base);else{const d=mez(26,4.6,suave((f-200)/12)),k=F.lienzo(540,960),q=k.getContext('2d');q.filter=`blur(${d/2}px) saturate(1.12)`;const z=1.02+(pasa(f)-200)*.0011;q.drawImage(ojo(ab),270-270*z,625-625*z,540*z,960*z);F.plano(k)}
 F.pantalla({foco:base?.7:.9,borde:base?.4:1.6,lineas:base?.012:.035,vineta:.08,grano:.014})}

const Zn=[0,0,W,H],Pn=[1.06,0,0,0,1.02,-.01,0,-.12,1],Ln=[.12,-.35,-.13,.12];
const ojoTrama=br=>{const k=F.lienzo(W,H),q=k.getContext('2d');q.filter=`contrast(1.5) brightness(${br}) saturate(.6)`;q.drawImage(ojo(1),0,0);return F.trama(k,22.5,{ruido:.05})};
/* 218–236 · la palabra en cuadritos */
export function nadie(f){const n=Math.ceil(({218:0,219:1,220:1,221:2,222:2,223:3,224:3,225:3}[f]??5)/5*CLAVE.length);
 if(f>=229){const claro=[231,232,235,236].includes(f),[c,g]=hoja(Zn,2),pz=1;if(claro){F.empieza(.96,.96,.96);for(let i=0;i<26;i++){g.fillStyle=`rgba(160,160,165,${.12+.16*azar(i,f)})`;g.fillRect(0,i*75+azar(i,f)*20,W,18)}g.font='700 31px PiezaMono';g.textAlign='center';for(let i=0;i<60;i++){g.fillStyle='rgba(40,40,40,.4)';g.fillText('0',60+azar(i,f)*960,200+azar(i,2,f)*1560)}}
  else{F.empieza(0,0,0);const C=cajasClave(99);g.lineWidth=2;C.forEach(([x,y,w,h],i)=>{g.strokeStyle='#777';g.strokeRect(x-14,y-14,w*(i%2?1:.6)+26,h*(i%2?1:.45)+26);g.fillStyle='#ddd';marca(g,`x: ${x|0}  y: ${y|0}`,x-12,y-22,19)});g.strokeStyle='#9a9a9a';for(let i=0;i<C.length-1;i++){const a=C[i],b=C[(i+2+(f>>1))%C.length];F.via(g,[a[0]+70,a[1]+60,a[0]+200,(i%2?1760:300),b[0]-60,(i%2?1800:240),b[0]+60,b[1]+120],.5,[9,8],13)}}
  F.plano(c,Zn,[pz,0,0,0,pz,0,0,0,1],[0,.34,-.05,.1]);return F.pantalla({foco:.6,borde:.6,lineas:claro?.05:.01,vineta:.03,grano:.01})}
 const ojoV=[219,221,224,226].includes(f);F.empieza(0,0,0);if(ojoV&&f!=224)F.plano(ojoTrama(f==226?.5:.36));if(f==224){const k=F.lienzo(68,96),q=k.getContext('2d',{willReadFrequently:true});q.filter='brightness(.8) contrast(1.4)';q.drawImage(ojo(1),0,0,68,96);const d=q.getImageData(0,0,68,96).data,[c,g]=hoja(Zn,1);g.font='700 15px PiezaMono';for(let j=0;j<96;j++)for(let i=0;i<68;i++){const l=d[(j*68+i)*4+1]/255;if(l>.3&&azar(i,j>>2,5)>.35){g.fillStyle=`rgba(200,200,205,${l*.42})`;g.fillText('IHXSE0'[(i*7+j)%6],i*16,j*20+14)}}F.plano(c)}
 if(f==218)return F.pantalla({lineas:0});const[c,g]=hoja(Zn,2);
 if(!ojoV){const C=cajasClave(n);if(f!=220&&f!=228){g.lineWidth=2;g.strokeStyle='#6d6d6d';C.forEach(([x,y,w,h])=>{g.strokeRect(x-14,y-14,w+26,h+26);g.fillStyle='#bbb';marca(g,`x: ${x|0}  y: ${y|0}`,x-12,y-22,18)});for(let i=0;i<C.length-1;i++)F.via(g,[C[i][0]+80,C[i][1]+160,C[i][0]+150,1560,C[i+1][0]+10,1560,C[i+1][0]+70,C[i+1][1]+180],.5,[8,8],10)}}
 F.plano(c,Zn,I,[0,.34,-.05,.1]);F.pantalla({foco:.7,borde:.8,lineas:.02,vineta:.12,grano:.014})}

/* 237–262 · iconos de producto en macro */
export function iconos(f){const d=pan(Math.min(12,(f-237)>>1)),j=Math.min(12,(f-237)>>1),k=1.05-(f-237)*.0042,Z=[-80,-120,1240,2160],[c,g]=hoja(Z,1.7);F.empieza(0,0,0);g.translate(300,700);g.scale(k,k);g.translate(-300,-700);
 g.save();rect(g,22,-500,1500,3200,130);g.clip();g.save();g.beginPath();g.rect(0,-400,1500,964);g.clip();g.translate(-420,130);g.scale(.84,.84);portada(g,j);g.restore();g.fillStyle='#020202';g.fillRect(0,564,1500,2000);
 // la cuadrícula del perfil, más abajo
 for(let i=0;i<6;i++){const im=pan(i*2+j*3+1).im,x=64+(i%2)*486,y=1490+(i>>1)*420,e=464/im.width*1.06;g.save();rect(g,x,y,464,396,26);g.clip();g.globalAlpha=.75;g.drawImage(im,x-10,y-24,im.width*e,im.height*e);g.restore()}g.restore();
 g.strokeStyle='#26262a';g.lineWidth=14;rect(g,22,-500,1500,3200,130);g.stroke();
 const S=440,x=66,y=322;rect(g,x-13,y-13,S+26,S+26,40,'#000');icono(g,j,x,y,S);
 for(let i=0;i<3;i++){g.strokeStyle='#5b5b60';g.lineWidth=5;g.beginPath();g.arc(640+i*126,664,46,0,7);g.stroke();rect(g,619+i*126,658,42,12,5,'#c8c8cc')}
 texto(g,d.nombre,x-2,872,84,'#e9e9ea',700,{max:850});texto(g,d.apoyo,x,944,56,'#8a8a92',600,{max:850});
 F.plano(c,Z,I,[-.1,-.1,-.03,.1]);F.pantalla({foco:.8,borde:1.2,lineas:0,vineta:.12,grano:0,fx:.36,fy:.42,fini:.4,lejos:15});const b=F.copiaFina();F.empieza(0,0,0);F.plano(b);F.pantalla({foco:.7,borde:.9,lineas:.055,vineta:.1,grano:.012})}

/* 263–277 · las manos */
export function manos(f){const s=F.lienzo(540,960),g=s.getContext('2d',{willReadFrequently:true});g.fillStyle='#000';g.fillRect(0,0,540,960);const a=[178,178,205],b=manoCol([126,130,235]),r=manoCol([232,86,74]),m=(pasa(f)-263)*3;
 if(f<266){mano(g,770-m,-60,2.05,Math.PI+.12,1,b);mano(g,300+m,1960,2.05,.12,-1,b)}
 else if(f<270){const k=(f-266)*8;mano(g,215+k*.5,-90,1.62,Math.PI-.1,-1,a);mano(g,880-k*.5,20,1.62,Math.PI+.14,1,b);mano(g,850-k*.5,1990,1.62,-.12,1,manoCol([225,120,140]));mano(g,230+k*.5,1900,1.62,.12,-1,a)}
 else if(f<272){mano(g,330,-50,2.2,Math.PI-.14,-1,a);mano(g,740,1980,2.2,-.14,1,manoCol([205,150,190]))}
 else if(f<276){const q=g.createLinearGradient(0,0,0,960);q.addColorStop(0,'#b9bcd6');q.addColorStop(.6,'#a8a9a0');q.addColorStop(1,'#d9a75e');g.fillStyle=q;g.fillRect(0,0,540,960);const t=F.lienzo(540,960),h=t.getContext('2d');C.mt=null;mano(h,560,1330-m*.6,2.75,0,1,[1,1,1],1.15);h.fillStyle='#010101';h.fillRect(166,700,226,260);g.filter='blur(9px)';g.save();g.globalCompositeOperation='source-atop';g.globalAlpha=.85;h.globalCompositeOperation='source-in';h.fillStyle='#b01818';h.fillRect(0,0,540,960);g.drawImage(t,0,0);g.restore();g.filter='none';h.fillStyle='#000';h.fillRect(0,0,540,960);g.drawImage(t,0,0)}
 else{mano(g,760,-50,2.05,Math.PI+.14,1,r);mano(g,270,1950,1.85,.16,-1,manoCol([104,96,250]));mano(g,900,2040,1.5,-.12,1,r)}
 F.empieza(0,0,0);F.plano(letrasDe(s,{sem:f>>1,br:f>=272&&f<276?.85:1.25}));
 // medición alrededor de la frase, sin taparla
 const[e,h]=hoja(undefined,2),y0=690,y1=1160;let P=[[150,y0,630],[420,y0,758],[760,y0,950],[250,y1,1110],[700,y1,1270]];P=f<266?[P[2],P[4]]:f<270?[P[0],P[1],P[2],P[4]]:f<276?P.slice(1):P.slice(0,4);for(const[x,y,n]of P){h.strokeStyle='#8a8aa8';h.lineWidth=2.2;h.strokeRect(x-34,y-26,68,52);h.fillStyle='#f4f4f4';h.shadowColor='#000';h.shadowBlur=14;marca(h,`x: ${n}  y: ${y-183}`,x-40,y<900?y-42:y+62,27);h.shadowBlur=0}
 h.strokeStyle='#fff';h.lineWidth=2.6;for(let i=0;i<P.length-1;i++){const[a,b]=P[i],[m,n]=P[i+1];if(b==n)F.via(h,[a,b,a+(m-a)*.3,b+(b<900?-96:96),a+(m-a)*.7,n+(b<900?-96:96),m,n],.52,[12,8],15);else F.via(h,[a,b,1040,b+40,1040,n-40,m,n],.5,[12,8],15)}for(const[x,y]of P)F.punto(h,x,y,8.5,K.medida);
 F.plano(e);F.pantalla({foco:.7,borde:1.1,lineas:.022,vineta:.1,grano:.01})}

/* 278–289 · la palabra corta en celdas que crece y se inclina */
export function un(f){
 if([286,288,289].includes(f)){const s=F.lienzo(W,H),g=s.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,W,H);return malla(s,f*.7)}
 const k=tabla(f,[[278,.3],[280,.31],[281,.42],[282,.6],[283,.84],[284,1.06]]);F.empieza(.098,.098,.098);const[c,g]=hoja(undefined,2);if(f<284)uno(g,k,.84);F.plano(c,undefined,I,[0,0,-.02,0]);F.pantalla({foco:.6,borde:.5,lineas:.012,grano:.008})}

/* 290–319 · la llama */
export function buen(f){
 if(f==291||f==292){const s=llama(f,0,0),g=s.getContext('2d');g.globalCompositeOperation='lighten';g.drawImage(s,90,40);g.drawImage(s,-80,-20);g.drawImage(s,170,110);g.globalCompositeOperation='source-over';return malla(s,f*.6)}
 if(f==316||f==317){F.empieza(1,1,1);const[c,g]=hoja(undefined,2);const s=llama(f,0,0).getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data;g.filter='blur(2px)';g.fillStyle='#111';for(let y=780;y<1820;y+=31)for(let x=300;x<900;x+=34)if(s[(y*W+x)*4+1]>90){g.beginPath();g.ellipse(x-40+(y-1200)*.3,y+(x-590)*.16,13,8,.25,0,7);g.fill()}
g.filter='none';F.plano(c);return F.pantalla({foco:.8,borde:1,lineas:.006,vineta:0,grano:.004})}
 const inc=f==290||f==293;F.empieza(.047,.047,.055);const t=F.trama(llama(f),22.5,{ruido:.03}),P=inc?[1.5,-.3,.1,.05,1.25,-.06,0,.1,1]:I;F.plano(t,undefined,P);F.pantalla({foco:inc?1.4:.7,borde:.7,lineas:.018,vineta:.12,grano:.014})}
/* 320–353 · el despegue */
export function lanza(f){if(f==353){F.empieza(0,0,0);return F.pantalla({lineas:0})}
 if([320,321,324,325].includes(f)){F.empieza(1,1,1);const[c,g]=hoja(undefined,2);g.lineCap='round';g.save();g.translate(-14,-40);g.scale(.57,1.86);const N=f<324?30:24;for(let i=0;i<N;i++){const u=i/N,s=f*.3;g.strokeStyle=`rgba(${40+azar(i)*70|0},${44+azar(i)*70|0},${50+azar(i)*70|0},${.25+azar(i,f)*.4})`;g.lineWidth=4+azar(i,2)*10;g.filter=i%3?'blur(1.6px)':'blur(4px)';g.setLineDash([16+azar(i,3)*22,10+azar(i,7)*8]);g.beginPath();g.moveTo(-30+u*620,820+u*330+Math.sin(i+s)*14);g.bezierCurveTo(420+u*330,760+u*120,640+u*110,400+u*170,1020,390+u*120);g.quadraticCurveTo(1300+u*60,360+u*110,1680,452);g.stroke()}for(let i=0;i<(f<324?26:6);i++){g.filter='blur(2px)';g.setLineDash([]);g.strokeStyle='rgba(60,60,66,.35)';g.lineWidth=2;g.beginPath();g.moveTo(-20,900+i*9);g.quadraticCurveTo(200,790+i*4,470+azar(i)*60,765+i*3);g.stroke()}if(f>=324)for(const d of[0,70]){g.filter='blur(2px)';g.setLineDash([16,12]);g.lineWidth=6;g.strokeStyle='rgba(70,70,70,.5)';g.beginPath();g.moveTo(1650+d*.3,500);g.quadraticCurveTo(1400+d,760,1330+d,1090);g.stroke()}g.setLineDash([]);g.restore();
   F.plano(c,undefined,[1,0,0,0,1,0,-.03,0,1]);return F.pantalla({foco:.7,borde:1.2,lineas:.006,vineta:0,grano:.004,fx:.55,fy:.5,fini:.3,lejos:7})}
 F.empieza(0,0,0);const s=llama(f,1);if(f==351){const d=s.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,[c,g]=hoja(undefined,2);g.fillStyle='#f3f3f3';for(let y=770;y<H;y+=31)for(let x=40;x<900;x+=29)if(d[(y*W+x)*4+1]>150)g.fillRect(x+4,y+5,19,15);g.strokeStyle=K.medida;g.lineWidth=2.6;g.strokeRect(300,1480,170,150);g.strokeRect(560,1060,130,100);g.strokeStyle='#ccc';F.via(g,[385,1555,820,1500,930,1080,800,800],.5,[10,8],14);F.punto(g,385,1555,8,K.punto);F.punto(g,625,1110,8,K.punto);g.fillStyle='#ddd';marca(g,'x: 822  y: 571',640,780,26);marca(g,'x: 502  y: 881',300,1462,26);
F.plano(c,undefined,[1,-.12,.02,.04,.94,.04,0,.06,1]);return F.pantalla({foco:.6,borde:.7,lineas:.01})}
 F.plano(F.trama(s,22.5,{ruido:.05}));F.pantalla({foco:.7,borde:.5,lineas:.014,vineta:.05,grano:.01})}

/* 391–407 · el ojo oscuro */
export function ojoOscuro(f){const ab=tabla(f,[[391,.05],[392,.3],[393,.6],[394,.85],[396,1]]),k=F.lienzo(W,H),q=k.getContext('2d');q.filter='contrast(1.35) brightness(.36) saturate(.55)';const z=1+(pasa(f)-391)*.0012;q.drawImage(ojo(ab,470,1250,410),470-470*z,1250-1250*z,W*z,H*z);q.filter='none';const r=q.createLinearGradient(0,0,0,H);r.addColorStop(0,'rgba(0,0,0,.7)');r.addColorStop(.38,'rgba(0,0,0,.55)');r.addColorStop(.5,'rgba(0,0,0,.05)');r.addColorStop(1,'rgba(0,0,0,.2)');q.fillStyle=r;q.fillRect(0,0,W,H);if(ab>.7){q.filter='blur(6px)';q.fillStyle='#bfe9f2';q.beginPath();q.ellipse(450,1175,46,124,.42,0,7);q.fill()}F.empieza(0,0,0);F.plano(F.trama(k,22.5,{ruido:.03}));
 F.pantalla({foco:.7,borde:.6,lineas:.012,vineta:.15,grano:.012})}
/* 408–459 · las publicaciones */
function fondoTenue(){if(C.tenue)return C.tenue;const c=F.lienzo(W,H),g=c.getContext('2d');g.fillStyle='#060606';g.fillRect(0,0,W,H);g.strokeStyle='#151515';g.lineWidth=2;for(let y=0;y<H;y+=15)for(let x=0;x<W;x+=15)if(azar(x,y)>.18){g.globalAlpha=.35+azar(x>>6,y>>6)*.65;g.beginPath();g.moveTo(x+1,y+14);g.lineTo(x+14,y+1);g.stroke()}return C.tenue=c}
export function publica(f){if(f==456||f==458){F.empieza(0,0,0);return F.pantalla({lineas:0})}const j=f<420?(f-408)>>2:f<456?3+((f-420)>>2):11,P=pan(j),[c,g]=hoja(undefined,2);F.empieza(0,0,0);F.plano(fondoTenue());
 const x=64,w=872,dy=[0,-14,10,16,-8,8,0,14,6,-10,0,-6][j];let y=806+dy;icono(g,j,x,y-46,72);texto(g,P.nombre,x+92,y+6,52,'#f1f1f1',700,{ls:-.015,max:640});for(let i=0;i<3;i++)F.punto(g,x+w-40+i*15,y-10,4,'#77777c');y+=88;
 const L=[P.titulo,P.apoyo].filter(Boolean);for(const l of L){texto(g,l,x,y,50,'#e9e9eb',600,{ls:-.02,max:w});y+=60}
 y-=22;const foto=(i,y,h,al,z)=>{g.save();g.globalAlpha=al;rect(g,x,y,w,h,24);g.clip();const oy=35*i.width/1000,e=Math.max(w/i.width,h/(i.height-oy))*z;g.drawImage(i,0,oy,i.width,i.height-oy,x+w/2-i.width*e/2,y,i.width*e,(i.height-oy)*e);g.restore();g.strokeStyle='#2c2c30';g.lineWidth=2;rect(g,x,y,w,h,24);g.stroke()},h=640-60*L.length;foto(P.im,y,h,1,1.02+((f-408)%4)*.012);rect(g,x+w-96,y+h-66,74,44,10,'rgba(0,0,0,.75)');g.fillStyle='#fff';g.beginPath();g.moveTo(x+w-68,y+h-57);g.lineTo(x+w-46,y+h-44);g.lineTo(x+w-68,y+h-31);g.fill();
 y+=h+52;g.strokeStyle='#8e8e95';g.lineWidth=2;for(let k=0;k<5;k++){g.save();g.translate(x+26+k*204,y);g.scale(1.9,1.9);g.beginPath();if(k==0)g.arc(0,0,8,0,7);else if(k==1){g.moveTo(-9,4);g.lineTo(-9,-6);g.lineTo(6,-6);g.moveTo(9,-4);g.lineTo(9,6);g.lineTo(-6,6)}else if(k==2){g.moveTo(0,8);g.bezierCurveTo(-18,-4,-7,-13,0,-4);g.bezierCurveTo(7,-13,18,-4,0,8)}else if(k==3){g.moveTo(-8,7);g.lineTo(-8,0);g.moveTo(0,7);g.lineTo(0,-8);g.moveTo(8,7);g.lineTo(8,-3)}else{g.moveTo(0,3);g.lineTo(0,-9);g.moveTo(-5,-4);g.lineTo(0,-9);g.lineTo(5,-4);g.moveTo(-8,2);g.lineTo(-8,8);g.lineTo(8,8);g.lineTo(8,2)}g.stroke();g.restore()}
 // la siguiente publicación asoma
 foto(pan(j+1).im,y+76,560,.4,1.02);
 F.plano(c);F.pantalla({foco:.5,borde:.7,lineas:.014,vineta:.12,grano:.01})}

/* cierre: vuelve la pantalla clara del principio. n: cuadros desde que empieza */
const KE=12,KN=73,KM=30;
export function cierre(n){const Q=C.clave??=rejilla(PALABRA,{cols:73,filas:30,x0:0,y0:0,ancho:73,alto:30,sep:1,tope:16}),on=Q.on,e=KE,[c,g]=hoja(undefined,2),k=1+n*.00016;papel();
 if(n<3){const s=F.lienzo(W,H),q=s.getContext('2d');q.fillStyle='#e6e6e8';q.fillRect(0,0,W,H);F.empieza(0,0,0);F.plano(F.trama(s,33.1,{ruido:.12,punto:.885}));return F.pantalla({foco:.7,borde:.3,lineas:.012,vineta:.03,grano:.03})}
 // la trama azul sube desde abajo: la misma de la palabra, deshecha
 g.save();g.translate(540,960);g.scale(k,k);g.translate(-540,-960);const E=27;for(let j=0;j<19;j++)for(let i=-1;i<42;i++){const y=1950-j*E,x=i*E-14,v=azar(i,j,5)-j*.047-Math.pow(Math.abs(i-26)/30,2)*.12+.33,t=n-3-j*.7-azar(i,j)*4;if(v<.28||t<0)continue;g.strokeStyle=K.palabra;g.globalAlpha=cl(.95-j*.035);g.lineWidth=2.6;if(v>.62&&t>2){g.fillStyle=K.palabra;g.fillRect(x+1,y+1,E-2,E-2);g.fillStyle='rgba(255,255,255,.75)';g.beginPath();g.arc(x+E/2,y+E*.76,2.4,0,7);g.fill()}else if(v>.45){g.beginPath();g.arc(x+E/2,y+E/2,E*.34,0,7);g.stroke()}else{g.beginPath();g.moveTo(x+5,y+E-5);g.lineTo(x+E-5,y+5);if(v>.36){g.moveTo(x+5,y+5);g.lineTo(x+E-5,y+E-5)}g.stroke()}}g.restore();g.globalAlpha=1;
 const X0=64,Y0=656,p1=204*Math.min(1,868/mide(CI.llamada,204,600,-.022).w);texto(g,corta(CI.llamada,(n-2)*1.4|0),X0-6,598,p1,K.tinta,600);
 for(let j=0;j<KM;j++)for(let i=0;i<KN;i++){if(!on(i,j))continue;const t=n-6-azar(i>>2,j>>2)*7;if(t<0)continue;const x=X0+i*e,y=Y0+j*e;g.strokeStyle=K.tinta;g.lineWidth=1.9;if(t<1.5){g.beginPath();g.arc(x+e/2,y+e/2,e*.34,0,7);g.stroke()}else if(t<3){g.beginPath();g.moveTo(x+2,y+2);g.lineTo(x+e-2,y+e-2);g.moveTo(x+e-2,y+2);g.lineTo(x+2,y+e-2);g.stroke()}else{g.fillStyle=K.palabra;g.fillRect(x+.6,y+.6,e-1.2,e-1.2);g.fillStyle='rgba(255,255,255,.7)';g.beginPath();g.arc(x+e/2,y+e*.76,1.2,0,7);g.fill()}}
 if(n>14){g.globalAlpha=cl((n-14)/6);g.strokeStyle=K.medida;g.lineWidth=2.6;g.strokeRect(X0-22,Y0-22,Math.max(200,Q.ancho*e)+44,KM*e+44);g.strokeStyle='#6b6f76';F.via(g,[960,1038,1050,1140,1050,1280,890,1320],.5,[13,9],15);F.punto(g,960,1038,8,K.punto);F.punto(g,890,1320,8,K.punto);g.globalAlpha=1}
 const B=C.fin??=bloque(CI.frase,{max:860,tam:116,peso:600,esp:-.026,renglones:4,inter:1.052,alto:366});let q=Math.max(0,(n-12)*3.4|0);B.L.forEach((t,i)=>{if(q>0)texto(g,corta(t,q),X0-2+(rtl()?Math.max(...B.w)-mide(corta(t,q),B.tam,B.peso,B.esp).w:0),1156+i*B.inter,B.tam,K.tinta,600,{ls:-.026});if(q>=t.length)anota(t,'apoyo',B.tam,X0,1156+i*B.inter-B.tam*.73,B.w[i],B.tam*.73,K.tinta);q-=t.length+1});if(n>24){anota(CI.llamada,'cta',p1,X0,598-p1*.73,mide(CI.llamada,p1,600,-.022).w,p1*.73,K.tinta);anota(PALABRA,'cta',KM*e/.73,X0,Y0,Q.ancho*e,KM*e,K.palabra)}
 if(n>16){g.globalAlpha=cl((n-16)/6);logo(g,X0,272,122);g.globalAlpha=1}
 F.plano(c,undefined,I,[0,0,-.012,0]);F.pantalla({foco:.6,borde:.8,lineas:.03,vineta:.15,desde:.75,comba:.35,grano:.01})}

