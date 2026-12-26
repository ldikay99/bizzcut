// Composición horizontal, 1920×1080. f es el cuadro del reloj (1 a 459); el cierre va aparte. Los textos y las pantallas salen de pieza.json.
import { F, W, H, CX, CY, I, C, K, A, CI, GIRO, CLAVE, PALABRA, GU, azar, cl, mez, suave, tabla, pasa, papel, hoja, marca, texto, rect, pan, cualPantalla, muneco, chisme, icono, portada, portadaOscura, cielo, cada, anota, cajasAnio, pixel, rejilla, cajasClave, uno, mano, manoCol, letrasDe, malla, llama, logo } from './comun.js';
import { mide, bloque, corta, rtl } from './base.js';
// esquinas de cada ventana, de atrás hacia delante
const VENTANAS=[
 [[-150,-95],[224,-48],[203,112],[-150,132]],
 [[32,136],[497,82],[488,362],[-14,386]],
 [[566,79],[1103,64],[1112,380],[556,392]],
 [[172,289],[690,268],[690,590],[140,600]],
 [[1130,362],[1764,374],[1782,744],[1130,742]],
 [[985,146],[1499,157],[1552,470],[985,472]],
 [[1750,316],[2068,330],[2084,644],[1773,612]],
 [[1335,632],[2010,600],[2026,972],[1330,1016]],
 [[36,925],[640,1004],[650,1370],[10,1310]],
 [[834,843],[1565,828],[1470,1262],[772,1262]],
 [[420,934],[1006,920],[1004,1275],[420,1282]],
 [[-112,524],[724,540],[736,1060],[-134,952]],
 [[313,152],[1056,130],[1075,633],[295,616]],
 [[765,290],[1655,297],[1672,816],[768,806]]];
const VIAS=[[1243,219,760,100,640,330,533,632],[533,632,800,955,1180,1255,1740,734],[1740,734,1775,420,1560,240,1243,219]];

/* 1–19 · los años ruedan */
export function anios(f){papel();const k=1+(f-1)*.0026,z=[0,0,W,H],[c,g]=hoja(z,2),X0=352,b=646;g.translate(1100,540);g.scale(k,k);g.translate(-1100,-540);let px=297;g.font=`600 ${px}px Pieza`;g.letterSpacing='-8px';g.fillStyle=K.tinta;
 const pre=A.numero.slice(0,-1),fin=A.numero.slice(-1),ini=A.antes?A.antes+' ':'',an=Math.min(1,1480/g.measureText(ini+A.numero).width);if(an<1){px*=an;g.font=`600 ${px}px Pieza`}g.fillText(f<2?'':f<4?ini.slice(0,1):ini+pre.slice(0,f<8?0:f<9?1:f<11?2:99),X0,b);const x=X0+g.measureText(ini+pre).width;if(f>=13&&!/\d/.test(fin))g.fillText(fin,x,b);else 
 if(f>=13){const p=tabla(f,[[13,4],[14,5],[15,5.56],[16,5.82],[17,6.05],[18,6.28],[19,6.45]]);for(let d=3;d<8;d++){const y=b+(d-p)*372;if(y<0||y>1300)continue;const q=g.createLinearGradient(0,130,0,960);q.addColorStop(0,K.tintaA(0));q.addColorStop(.34,K.tintaA(1));q.addColorStop(.64,K.tintaA(1));q.addColorStop(1,K.tintaA(0));g.fillStyle=q;g.fillText((+fin+d+3)%10,x,y)}
  if(f>=17){g.fillStyle=K.tinta;g.save();g.translate(x+190,b+6-(f-17)*6);g.rotate(-.05);g.fillRect(0,-9,150,11);g.restore()}}
 F.plano(c,z,I,[0,0,-.02,0]);F.pantalla({foco:.8,borde:1.3,lineas:.035,vineta:.17,desde:.72,comba:.35,grano:.012})}

/* 20–37 · el año medido, con las letras que a ratos se vuelven bloques */
export function anio(f){const z=[250,250,1500,475],[c,g]=hoja(z,2.7),b=703,P=[];F.empieza(0,0,0);const pix=[32,34,35,37].includes(f),off=f<30?164*Math.pow(.74,f-20):0;
 const L0=cajasAnio(),u=L0.length-1;L0.forEach(([s,x,y,w],i)=>{const o=i==u?off:0;g.fillStyle='#fff';y+=o;if(pix){const m=pixel(s),cw=(w-12)/5,ch=(b-y-14)/m.length;m.forEach((r,j)=>[...r].forEach((v,k)=>{if(v=='1')g.fillRect(x+6+k*cw,y+8+j*ch,cw+.6,ch+.6)}));
   const h=y+(b-y)*(i%2?.36:.52);g.strokeStyle=K.medida;g.lineWidth=1.7;g.strokeRect(x,y,w,h-y-4);g.strokeRect(x,h+3,w*(i%3?1:.7),b-h-3);for(const[X1,Y1]of[[x+w*.55,(y+h)/2],[x+w*.4,(h+b)/2]])P.push([X1,Y1]);g.fillStyle='#fff';marca(g,`x: ${x+18}  y: ${Math.round(y)+10}`,x+3,y-9,19);marca(g,`x: ${x-3}  y: ${Math.round(h)}`,x+w*.15,h+6,17)}
  else{g.save();g.beginPath();g.rect(0,0,2000,b);g.clip();F.letra(g,s,x+7,y+11,w-14,b-11+o,'600 300px Pieza');g.restore();P.push([x+w/2,Math.min(b-20,(y+b+o)/2+(i==0?-10:0))]);g.strokeStyle=K.medida;g.lineWidth=1.7;g.strokeRect(x,y,w,b-y);g.fillStyle='#fff';marca(g,`x: ${x}  y: ${Math.round(y)}`,x+3,y-9,22)}});
 g.strokeStyle='#ddd';g.lineWidth=1.2;const st=pix?2:1;for(let i=0;i+st<P.length;i+=st){const[a,q]=P[i],[d,e]=P[i+st];F.via(g,[a,q,a+(d-a)*.3,q+92,a+(d-a)*.7,e+92,d,e],.55,[8,6],9)}const L=P.at(-1);F.via(g,[L[0],L[1],1230,235,760,235,P[0][0],P[0][1]],.52,[8,6],9);if(pix)for(let i=0;i<P.length-3;i+=3)F.via(g,[P[i][0],P[i][1],P[i][0]+80,330,P[i+3][0]-60,330,P[i+3][0],P[i+3][1]],.5,[8,6],9);for(const p of P)F.punto(g,p[0],p[1],6,K.punto);g.fillStyle='#fff';marca(g,'x: 1612',1592,520,19);
 F.plano(c,z,[1.6242,-.0087,-.0018,.0087,1.4628,.1975,.0419,-1.1839,1],[.029,-1.5,-.0407,0]);
 if(f<30||pix){const[d,h]=hoja(undefined,2);h.strokeStyle='#cfcfcf';h.lineWidth=2;const y=f<30?1040+Math.max(0,24-f)*45:960;F.via(h,[430,600,640,y+200,1260,y+200,1560,590+off],.52,[13,9],15);if(pix)F.via(h,[1000,650,1200,1000,1600,1010,1900,740],.5,[13,9],15);F.plano(d)}
 F.pantalla({foco:.5,borde:.4,lineas:.006,vineta:0,grano:.006})}

export function escribe(f){const p=cualPantalla(f),n=p.n,d=p.d,s=1+(f-85)*.0033,[c,g]=hoja([-200,-130,2320,1340],1.65);F.empieza(0,0,0);
 if(n=='cielo'){g.filter='blur(5px) saturate(1.05)';const i=C.cielo??=cielo(d,2000,1240);g.drawImage(i,-250,-190,2420,1500);g.filter='none';g.fillStyle='rgba(120,170,215,.16)';g.fillRect(-300,-300,3000,2000)}
 else{const q=p.diag?g.createLinearGradient(1500,-100,300,1200):g.createLinearGradient(0,-100,0,1180);p.f.forEach((k,i)=>q.addColorStop(i/3,k));g.fillStyle=q;g.fillRect(-300,-300,3000,2000)}
 g.translate(900,540);g.scale(s,s);g.translate(-900,-540);
 const a=430,b=n=='cielo'||n=='negro'||p.muneco?780:825,x=396;
 if(p.muneco)muneco(g,x+44,a-134,19,d.color);
 else{const s=d.apoyo?1:0,ar=p.arriba,tx=p.icono?1010:ar?430:n=='cielo'?620:820,ty=ar?70:n=='cielo'?90:s?190:270,px=ar?118:n=='cielo'?150:104,m=1860-tx;if(p.icono)icono(g,p.k,880,ty-80,100);
  if(p.serif)texto(g,d.titulo||d.nombre,tx,ty,px,p.tc,500,{ls:-.02,fam:'PiezaSerif',max:m});else texto(g,d.titulo||d.nombre,tx,ty,px,p.tc,600,{max:m});if(s)texto(g,d.apoyo,ar?320:n=='cielo'?620:900,ar?186:n=='cielo'?190:272,46,p.tc,500,{ls:0,max:m})}
 if(p.bajo){rect(g,x+14,a+40,2400,b-a+80,30,'#20201d');rect(g,x+36,b+26,250,66,14,'#2b2b27');texto(g,d.botones[0]||d.nombre,x+60,b+72,38,'#c9c7c0',500,{max:205})}
 rect(g,x,a,2400,b-a,n=='cielo'?14:36,p.caja);if(p.borde){g.strokeStyle=p.borde;g.shadowColor=p.borde;g.shadowBlur=26;g.lineWidth=5;g.stroke();g.shadowBlur=0}else if(!p.claro){g.strokeStyle='rgba(255,255,255,.06)';g.lineWidth=2;g.stroke()}
 let ix=x+46;for(const t of p.i||[]){const y=b-52;if(['lapiz','mic','o+'].includes(t))ix+=chisme(g,t,ix,y,.8);else{const P=t=='+'?52:36,w=mide(t,P,500,-.022).w;if(n=='gris'||n=='negro')rect(g,ix-20,y-48,w+44,70,18,'#343436');texto(g,t,ix,y,P,p.tinta+'cc',500);ix+=w+66}}
 const ab=n=='negro';let px=ab?1010:n=='borde'?430:520;(p.p?d.botones.slice(0,4):[]).forEach((t,i)=>{const q=p.cuadro,w=mide(t,38,500,-.022).w+(q?90:64),y=ab&&i>1?b+190:b+68;if(ab&&i==2)px=1170;rect(g,px,y,w,80,p.redondo?40:16,ab?'#2a2a2b':n=='borde'?'#202023':q?'#ffffff05':'#ffffff0c');if(q)rect(g,px+16,y+24,32,32,7,['#f0744a','#e8b53c','#5a5cf0','#39a5d8'][i]);texto(g,t,px+(q?64:32),y+54,38,p.tinta+'d0',500);px+=w+34});
 if(n=='claro')texto(g,d.botones.slice(0,3).join('   ·   '),900,b+150,38,'#46464b',500,{max:900});
 F.plano(c,[-200,-130,2320,1340],I,[-.25,0,-.05,0]);F.pantalla({foco:.8,borde:1.2,lineas:p.claro||n=='color'?.045:.09,vineta:.32,desde:.62,comba:.3,grano:.016,fx:.42,fy:.5,fini:.27,lejos:20})}
// 38–44 y 97 · la pantalla convertida en trama
export function escribeTrama(f){if(f>=42&&f<=44){escribe(48);const c=F.copia(960,540),k=F.lienzo(W,H),q=k.getContext('2d');q.filter='contrast(1.9) brightness(1.5) grayscale(.6)';q.drawImage(c,0,0,W,H);F.empieza(0,0,0);F.plano(F.trama(k,24,{ruido:.05,luz:(l,i,j)=>azar(j,3,f>>1)>.5&&azar(i>>2,j,f)>.3?cl(l*2.6+(azar(i,j,f)-.5)*.5):l*.5}));return F.pantalla({foco:.6,borde:.4,lineas:.015})}
 escribe(f==97?96:39);const c=F.copia();F.empieza(0,0,0);const o=F.lienzo(W,H),q=o.getContext('2d');if(f<97)q.filter='brightness(.85) contrast(1.5) saturate(.55)';else q.filter='contrast(1.3)';q.drawImage(c,0,0);if(f==97){q.filter='none';const r=q.createRadialGradient(960,540,420,960,540,1150);r.addColorStop(0,'rgba(70,70,80,0)');r.addColorStop(1,'rgba(70,70,80,.75)');q.fillStyle=r;q.fillRect(0,0,W,H)}F.plano(F.trama(o,f==97?33.1:22.5,{ruido:.2}));F.pantalla({foco:.6,borde:.3,lineas:.012,grano:.02})}

/* 98–127 · la frase centrada, con cortes a trama */
export function frase(f){if(f==98||f==100||f==101||(f>=103&&f<=107)){const c=F.lienzo(W,H),g=c.getContext('2d'),r=g.createLinearGradient(0,0,W,H);r.addColorStop(0,'#dadada');r.addColorStop(.5,'#ececee');r.addColorStop(1,'#e2dfe6');g.fillStyle=r;g.fillRect(0,0,W,H);for(let i=0;i<40;i++){g.fillStyle=`rgba(${i%2?'255,255,255':'140,140,150'},.13)`;g.fillRect(azar(i,f)*W-200,azar(i,2)*H,200+azar(i,3)*400,20+azar(i,4)*110)}
  F.empieza(0,0,0);F.plano(F.trama(c,33.1,{ruido:.1,punto:.885,luz:(l,i,j)=>l+(j%2?-.04:.035)+(azar(i>>2,j,f)-.5)*.05-.02}));return F.pantalla({foco:.7,borde:.3,lineas:.012,vineta:.03,grano:.03})}
 papel(1.02);const[c,g]=hoja(undefined,2);cada(f,g);F.plano(c);F.pantalla({foco:.7,borde:.9,lineas:.04,vineta:.06,grano:.01})}

/* 128–167 · ventanas que se apilan mientras la cámara se aleja */
const NACE=[163,129,133,131,137,135,139,142,151,145,148,154,157,160];
export function ventanas(f,limpia,sinTexto){const s=tabla(f,[[128,1.42],[131,1.36],[133,1.32],[135,1.282],[136,1.254],[137,1.226],[139,1.197],[142,1.159],[145,1.126],[151,1.082],[157,1.036],[163,1],[167,.985]]),px=tabla(f,[[128,-128],[135,-101],[137,-75],[139,-53],[142,-29],[145,-15],[151,-6],[157,-2],[163,0]]),A=([x,y])=>[960+(x-960)*s+px,540+(y-540)*s],kk=-.1+.05*cl((s-1)/.28);
 papel(1.02);if(f<164&&!sinTexto){const[c,g]=hoja(undefined,2);cada(f,g);F.plano(c)}
 VENTANAS.forEach((e,i)=>{const d=f-NACE[i];if(d<0)return;const k=d<1?.965:d<2?.99:1,q=e.map(A),mx=(q[0][0]+q[2][0])/2,my=(q[0][1]+q[2][1])/2;F.ventana(pan(13-i).tex,q.map(([x,y])=>[cl(mx+(x-mx)*k,-240,2160),my+(y-my)*k]),[0,0,-Math.min(-kk,.128/Math.max(...q.map(([x,y])=>((x-960)**2+(y-540)**2)/921600))),0])});
 if(!limpia&&f>=135){const[c,g]=hoja(undefined,2);g.strokeStyle=K.guia;g.lineWidth=2.6;const caj=(x,y,w,h)=>{const a=w*.35,b=h*.34;g.beginPath();for(const[X,Y,s,t]of[[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]){g.moveTo(X+s*a,Y);g.lineTo(X,Y);g.lineTo(X,Y+t*b)}g.stroke()};
  const hn=f>=160?137:320,b0=A([967,151]),b1=A([1519,151+hn]);caj(b0[0],b0[1],b1[0]-b0[0],b1[1]-b0[1]);const p1=A([1243,219]),p2=A([533,632]),p3=A([1740,734]);
  if(f>=157)caj(...A([456,621]),155*s,22*s);if(f>=145)caj(...A([1707,725]),68*s,18*s);g.strokeStyle='#fff';g.lineWidth=2.6;const v=VIAS.map(q=>{const r=[];for(let i=0;i<8;i+=2)r.push(...A([q[i],q[i+1]]));return r});
  if(f>=157){F.via(g,v[0],.56,[13,8],15);F.via(g,v[1],.55,[13,8],15);F.via(g,v[2],.6,[13,8],15)}else if(f>=145)F.via(g,[...p1,p1[0]+20,p1[1]+260,p1[0]+180,p3[1]-40,...p3],.6,[13,8],15);
  F.punto(g,...p1,7.5,'#fff');if(f>=157)F.punto(g,...p2,7.5,'#fff');if(f>=145)F.punto(g,...p3,7.5,'#fff');g.fillStyle='#fff';const R=Math.round;marca(g,`x: ${R(b0[0])}  y: ${R(b0[1])}`,b0[0],b0[1]-12,26);if(f>=157){const q=A([456,621]);marca(g,`x: ${R(q[0])}  y: ${R(q[1])}`,q[0],q[1]-14,26)}if(f>=145){const q=A([1707,725]);marca(g,`x: ${R(q[0])}  y: ${R(q[1])}`,Math.min(q[0],1700),q[1]-12,26)}F.plano(c)}
 F.pantalla({foco:.8,borde:1.5,lineas:.04,vineta:.05,grano:.012})}
export function ventanasTrama(f){ventanas(f,true,true);const c=F.copia(),k=F.lienzo(W,H),q=k.getContext('2d');q.filter='contrast(1.35) brightness(.86)';q.drawImage(c,0,0);F.empieza(.6,.6,.6);F.plano(F.trama(k,15,{ruido:.14,punto:.8}),undefined,[1.13,0,0,0,1.13,0,0,0,1],[0,0,-.09,0]);F.pantalla({foco:.6,borde:.8,lineas:.02,vineta:.12,grano:.02})}

/* 168–190 · «PERO»: bloques gigantes, símbolos y luego celdas */
const celdasPero=()=>C.pero??=rejilla(GIRO,{cols:86,filas:48,x0:5,y0:9,ancho:75,alto:29,sep:2,tope:24});
export function pero(f){const{on}=celdasPero(),e=22.5,d=F.lienzo(86,48),x=d.getContext('2d'),p=x.createImageData(86,48),q=p.data;let k=0;for(let j=0;j<48;j++)for(let i=0;i<86;i++,k+=4){const v=on(i,j)?(f<183&&azar(i,j,f)>.95?150:236):[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>on(i+a,j+b))?12+16*(azar(i,j,f>>1)>.9):azar(i,j,f>>1)>.93?13:0;q[k]=q[k+1]=q[k+2]=v;q[k+3]=255}x.putImageData(p,0,0);const G=F.lienzo(W,H),y=G.getContext('2d');y.imageSmoothingEnabled=false;y.drawImage(d,0,0,86*e,48*e);F.empieza(0,0,0);F.plano(F.trama(G,e,{ruido:0,nitida:1}));F.pantalla({foco:.6,borde:.4,lineas:.012,vineta:.03,grano:.012})}
export function peroMacro(f){const G0=celdasPero(),on=G0.on,t2=G0.x+(G0.letra[0]||0)+(G0.letra[1]||0)+1,e=22.5,[c,g]=hoja([0,0,W,H],2.6),simb=(g,m,x,y,s)=>{g.lineWidth=s*.17;g.beginPath();const a=s*.14,b=s*.86;if(m==0)g.arc(x+s/2,y+s/2,s*.35,0,7);else if(m==1){g.moveTo(x+a,y+a);g.lineTo(x+b,y+b);g.moveTo(x+b,y+a);g.lineTo(x+a,y+b)}else if(m==2){g.moveTo(x+a,y+s/2);g.lineTo(x+b,y+s/2)}else if(m==3){g.moveTo(x+s/2,y+a);g.lineTo(x+s/2,y+b)}else{g.moveTo(x+a,y+b);g.lineTo(x+b,y+a)}g.stroke()};
 g.fillStyle='#fafafa';g.strokeStyle='#fafafa';g.lineCap='round';const G=f<172?2:1,tope=f<171?23:86;
 for(let j=9;j<39;j+=G)for(let i=G>1?3:4;i<tope;i+=G){const u=on(i,j)||(G>1&&(on(i+1,j+1)||on(i+1,j)));if(!u)continue;const s=e*G,X=i*e,Y=j*e,z=azar(i>>2,j>>2,f);
  if(f==168){if(z>.22)simb(g,z>.8?0:z>.5?1:(i+j)/G%2?2:3,X,Y,s)}else if(f==169){if(z>.3){g.fillRect(X+1,Y+1,s-2,s-2);g.save();g.strokeStyle='#000';g.lineCap='butt';simb(g,1,X,Y,s*.99);g.restore()}else simb(g,z>.15?0:4,X,Y,s)}else if(f==170){if(z>.3)g.fillRect(X,Y,s+.7,s+.7);else simb(g,1,X,Y,s)}else if(f==171)simb(g,i<23?4:[0,1,1,4][z*4|0],X,Y,s);else if(f==173)simb(g,4,X-4,Y-4,s+8);else g.fillRect(X,Y,s+.7,s+.7)}
 for(let i=0;i<60;i++){const a=4+azar(i,f>>1)*78|0,b=6+azar(i,2,f>>1)*38|0;if(!on(a,b)&&(f<172||i<30))simb(g,i%3?1:0,a*e,b*e,e*(f<172?1.35:.42))}
 for(let i=0;i<14;i++)if(f<176)simb(g,i%3?1:0,(24+i)*e,39.4*e,e*(f<172?1.1:.6));
 const k=1.72*(1+Math.max(0,176-f)*.012);F.empieza(0,0,0);F.plano(c,undefined,[k,f<171?-.25:.02,f<171?.62:0,f<171?.12:0,1.5,-.15,0,.55,1],[f<171?.1:0,-.75,-.12,.9]);
 const[d,h]=hoja(undefined,2);h.strokeStyle='#fafafa';h.lineCap='round';for(let j=0;j<3;j++)for(let i=0;i<14;i++)simb(h,(i*3+j+f)%4?0:1,1500+i*37+j*8,985+j*36,36);
 h.lineWidth=2;h.lineCap='butt';h.strokeStyle=K.guia;for(const q of f<171?[[150,250,390,170,470,410,170,500],[180,600,440,520,500,690,150,790]]:[[-20,330,180,240,270,430,-10,560],[640,250,850,240,860,420,650,440]]){h.beginPath();for(let i=0;i<8;i+=2)i?h.lineTo(q[i],q[i+1]):h.moveTo(q[i],q[i+1]);h.closePath();h.stroke()}
 h.strokeStyle='#8a8a8a';F.via(h,[150,280,420,120,640,150,850,350],null,[15,10]);F.via(h,[1180,560,1320,760,1560,700,1730,470],.5,[15,10],15);F.punto(h,960,500+(f-168)*1.5,7,K.llama);F.punto(h,f<171?300:60,f<171?340:420,7,K.llama);h.fillStyle='#d8d8d8';h.save();h.translate(f<171?190:20,f<171?590:700);h.rotate(-.3);marca(h,'x: 278  y: 571',0,0,32);h.restore();F.plano(d);F.pantalla({foco:.9,borde:.8,lineas:.02,vineta:.02,grano:.008})}

/* el ojo, dibujado: piel, párpados, pestañas, iris con fibras, pupila, reflejo de las ventanas y brillo */
export const refleja=()=>{ventanas(166,true);return F.copia(1200,675)};
function ojo(ab=1,cx=940,cy=545,R=425){const id=[ab.toFixed(2),cx,cy,R].join();if(C.ojo?.id==id)return C.ojo.c;
 const c=F.lienzo(W,H),g=c.getContext('2d'),q=(x0,y0,x1,y1,...p)=>{const l=g.createLinearGradient(x0,y0,x1,y1);p.forEach(([o,k])=>l.addColorStop(o,k));return l},r=(x,y,R,...p)=>{const l=g.createRadialGradient(x,y,0,x,y,R);p.forEach(([o,k])=>l.addColorStop(o,k));return l};
 g.fillStyle=q(0,200,W,700,[0,'#1fa5dd'],[.22,'#1d6fc0'],[.45,'#3a4a8c'],[.66,'#a4522e'],[1,'#efbd9c']);g.fillRect(0,0,W,H);
 g.filter='blur(38px)';g.fillStyle='#0e3f8e';g.beginPath();g.ellipse(760,-10,800,120,-.04,0,7);g.fill();g.fillStyle='#f3c9ae';g.beginPath();g.ellipse(1500,1090,760,130,-.12,0,7);g.fill();g.fillStyle='#46d6ee';g.beginPath();g.ellipse(-20,470,150,330,0,0,7);g.fill();
 const top=mez(860,20,ab),lo=mez(900,1075,ab),A=[70,690],B=[1850,610],arr=()=>{g.moveTo(...A);g.bezierCurveTo(430,top,1290,top-40,...B)},aba=()=>g.bezierCurveTo(1500,lo+60,560,lo+90,...A);
 // pliegue del párpado
 g.filter='blur(12px)';g.lineWidth=46;g.strokeStyle='rgba(24,14,30,.6)';g.save();g.translate(0,-105);g.beginPath();arr();g.stroke();g.restore();g.lineWidth=70;g.strokeStyle='rgba(255,190,160,.25)';g.save();g.translate(0,92);g.beginPath();g.moveTo(...B);aba();g.stroke();g.restore();g.filter='none';
 g.save();g.beginPath();arr();aba();g.clip();g.fillStyle=q(0,0,W,0,[0,'#1f4f74'],[.24,'#6b8ea2'],[.74,'#a89a95'],[.9,'#8a5c4c'],[1,'#5e3427']);g.fillRect(0,0,W,H);g.lineWidth=2;for(let i=0;i<26;i++){g.strokeStyle='rgba(176,60,50,.28)';const s=i%2?1:-1,y=460+azar(i)*330,x=s>0?1800:130;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x-s*150,y+azar(i,2)*60-30,x-s*(210+azar(i,3)*120),y+azar(i,4)*90-45);g.stroke()}
 g.fillStyle=r(cx,cy,R,[0,'#3a2c12'],[.42,'#6a5426'],[.62,'#6f7043'],[.82,'#3f6a62'],[.93,'#16302f'],[1,'#060b0c']);g.beginPath();g.arc(cx,cy,R,0,7);g.fill();
 for(let i=0;i<300;i++){const a=i/300*6.2832+azar(i)*.03,k=.4+azar(i,1)*.12,m=.68+azar(i,2)*.27;g.strokeStyle=i%3==0?'rgba(20,26,16,.5)':i%3==1?'rgba(214,190,120,.34)':'rgba(130,180,165,.28)';g.lineWidth=1.5+azar(i,5)*3.2;g.beginPath();g.moveTo(cx+Math.cos(a)*R*k,cy+Math.sin(a)*R*k);g.lineTo(cx+Math.cos(a+.03)*R*m,cy+Math.sin(a+.03)*R*m);g.stroke()}
 g.fillStyle=r(cx,cy,R*.45,[0,'#020202'],[.86,'#040404'],[1,'#04040400']);g.beginPath();g.arc(cx,cy,R*.45,0,7);g.fill();g.filter='blur(22px)';g.strokeStyle='rgba(4,8,12,.55)';g.lineWidth=46;g.beginPath();g.arc(cx,cy,R,0,7);g.stroke();g.filter='none';
 g.save();g.beginPath();g.arc(cx,cy,R*.93,0,7);g.clip();const rf=F.lienzo(1000,1000),h=rf.getContext('2d'),N=200;for(let i=0;i<N;i++){const u=(i+.5)/N*2-1,k=Math.asin(u*.96)/1.29,e=Math.sqrt(1-u*u*.55),al=560*e;h.drawImage(C.refl,(k*.5+.5)*1194,0,6,675,i*5,430-al/2+u*u*36,5.6,al)}h.globalCompositeOperation='destination-in';const m=h.createRadialGradient(500,430,120,500,430,470);m.addColorStop(0,'#000');m.addColorStop(.62,'rgba(0,0,0,.92)');m.addColorStop(1,'rgba(0,0,0,0)');h.fillStyle=m;h.fillRect(0,0,1000,1000);g.globalAlpha=.86;g.filter='blur(2px) contrast(1.1) brightness(.82)';g.drawImage(rf,cx-R*.86,cy-R*.96,R*1.72,R*1.72);g.filter='none';g.restore();
 g.filter='blur(5px)';g.fillStyle='#fbffff';g.beginPath();g.ellipse(cx+R*.56,cy-R*.4,R*.075,R*.2,.5,0,7);g.fill();g.beginPath();g.ellipse(cx-R*.46,cy+R*.5,R*.07,R*.05,0,0,7);g.fill();
 g.filter='blur(30px)';g.lineWidth=260;g.strokeStyle='rgba(4,5,14,.8)';g.beginPath();arr();g.stroke();g.filter='none';g.restore();
 g.lineCap='round';g.strokeStyle='#9c5f55';g.lineWidth=12;g.filter='blur(4px)';g.beginPath();g.moveTo(...B);aba();g.stroke();g.filter='none';g.strokeStyle='#0a0809';g.lineWidth=34;g.beginPath();arr();g.stroke();
 const bz=(t,a,b,c,d)=>(1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d;for(let i=0;i<120;i++){const t=.04+i/119*.94+azar(i,9)*.006,x=bz(t,A[0],430,1290,B[0]),y=bz(t,A[1],top,top-40,B[1]),mata=Math.sin(i*.9)*46,l=(130+azar(i)*150)*(.5+Math.sin(t*3.14)*.65),dx=(t-.47)*300+mata+azar(i,3)*24,dy=-l*mez(-.55,1,ab);g.fillStyle='#070508';g.beginPath();const w=5+azar(i,2)*4;g.moveTo(x-w,y+6);g.quadraticCurveTo(x+dx*.12-w,y+dy*.62,x+dx,y+dy);g.quadraticCurveTo(x+dx*.12+w,y+dy*.52,x+w,y+6);g.fill()}
 for(let i=0;i<96;i++){const t=.07+i/95*.86+azar(i,9)*.012,x=bz(t,B[0],1500,560,A[0]),y=bz(t,B[1],lo+60,lo+90,A[1]),l=26+azar(i,4)*58,dx=(x-960)*.055+Math.sin(i*1.1)*16;g.fillStyle='rgba(16,7,8,.78)';g.beginPath();g.moveTo(x-3,y);g.quadraticCurveTo(x+dx*.1-2,y+l*.7,x+dx,y+l);g.quadraticCurveTo(x+dx*.1+2,y+l*.6,x+3,y);g.fill()}
 // piel: poros y pliegues finos, solo fuera del ojo
 g.save();g.beginPath();g.rect(0,0,W,H);arr();aba();g.clip('evenodd');for(let i=0;i<5200;i++){const x=azar(i)*W,y=azar(i,1)*H,k=azar(i,2);g.fillStyle=k>.5?'rgba(255,225,205,.07)':'rgba(10,5,25,.1)';g.beginPath();g.ellipse(x,y,2+k*7,1+k*2.4,(y<cy?-.25:.25)*(x-960)/960,0,7);g.fill()}g.restore();
 C.ojo={id,c};return c}
/* 191–217 · la pila se vuelve trama, el ojo se abre y la frase se escribe */
export function mira(f){const ab=tabla(f,[[199,.0],[202,.12],[204,.42],[206,.7],[208,.9],[212,1]]);let base;
 if([191,192,194,196,198].includes(f)){ventanas(167,true);const c=F.copia(),k=F.lienzo(W,H),q=k.getContext('2d');q.filter=`contrast(1.5) brightness(${f==191?.5:.72}) saturate(.9)`;q.drawImage(c,0,0);q.filter='none';const r=q.createRadialGradient(840,500,500,960,540,1150);r.addColorStop(0,'rgba(0,0,0,0)');r.addColorStop(1,`rgba(${f>196?'2,2,20':'20,8,2'},${.5+(f-191)*.05})`);q.fillStyle=r;q.fillRect(0,0,W,H);base=F.trama(k,22.5,{ruido:.05})}
 else if(f<199||[199,201,203,211,213,215,217].includes(f)){const c=ojo(f<199?1:ab),k=F.lienzo(W,H),q=k.getContext('2d');q.filter=`contrast(1.45) brightness(${f==217?.42:.62}) saturate(.75)`;q.drawImage(c,0,0);base=F.trama(k,22.5,{ruido:.05})}
 F.empieza(0,0,0);if(base)F.plano(base);else{const d=mez(26,4.6,suave((f-200)/12)),k=F.lienzo(960,540),q=k.getContext('2d');q.filter=`blur(${d/2}px) saturate(1.12)`;const z=1.02+(pasa(f)-200)*.0011;q.drawImage(ojo(ab),480-480*z,270-270*z,960*z,540*z);F.plano(k)}
 F.pantalla({foco:base?.7:.9,borde:base?.4:1.6,lineas:base?.012:.035,vineta:.08,grano:.014})}

const Zn=[0,0,W,H],Pn=[1.06,0,0,0,1.02,-.01,0,-.12,1],Ln=[.12,-.35,-.13,.12];
const ojoTrama=br=>{const k=F.lienzo(W,H),q=k.getContext('2d');q.filter=`contrast(1.5) brightness(${br}) saturate(.6)`;q.drawImage(ojo(1),0,0);return F.trama(k,22.5,{ruido:.05})};
/* 218–236 · la palabra en cuadritos */
export function nadie(f){const n=Math.ceil(({218:0,219:1,220:1,221:2,222:2,223:3,224:3,225:3}[f]??5)/5*CLAVE.length);
 if(f>=229){const claro=[231,232,235,236].includes(f),[c,g]=hoja(Zn,2),pz=1;if(claro){F.empieza(.96,.96,.96);for(let i=0;i<26;i++){g.fillStyle=`rgba(160,160,165,${.12+.16*azar(i,f)})`;g.fillRect(0,i*42+azar(i,f)*12,W,14)}g.font='700 31px PiezaMono';g.textAlign='center';for(let i=0;i<60;i++){g.fillStyle='rgba(40,40,40,.4)';g.fillText('0',200+azar(i,f)*1500,240+azar(i,2,f)*640)}}
  else{F.empieza(0,0,0);const C=cajasClave(99);g.lineWidth=2;C.forEach(([x,y,w,h],i)=>{g.strokeStyle='#777';g.strokeRect(x-14,y-14,w*(i%2?1:.6)+26,h*(i%2?1:.45)+26);g.fillStyle='#ddd';marca(g,`x: ${x|0}  y: ${y|0}`,x-12,y-22,19)});g.strokeStyle='#9a9a9a';for(let i=0;i<C.length-1;i++){const a=C[i],b=C[(i+2+(f>>1))%C.length];F.via(g,[a[0]+90,a[1]+40,a[0]+300,(i%2?1000:130),b[0]-60,(i%2?1040:110),b[0]+80,b[1]+90],.5,[8,8],11)}}
  F.plano(c,Zn,[pz,0,0,0,pz,0,0,0,1],[0,0,-.12,.3]);return F.pantalla({foco:.6,borde:.6,lineas:claro?.05:.01,vineta:.03,grano:.01})}
 const ojoV=[219,221,224,226].includes(f);F.empieza(0,0,0);if(ojoV&&f!=224)F.plano(ojoTrama(f==226?.5:.36));if(f==224){const k=F.lienzo(120,54),q=k.getContext('2d',{willReadFrequently:true});q.filter='brightness(.8) contrast(1.4)';q.drawImage(ojo(1),0,0,120,54);const d=q.getImageData(0,0,120,54).data,[c,g]=hoja(Zn,1);g.font='700 15px PiezaMono';for(let j=0;j<54;j++)for(let i=0;i<120;i++){const l=d[(j*120+i)*4+1]/255;if(l>.3&&azar(i,j>>2,5)>.35){g.fillStyle=`rgba(200,200,205,${l*.42})`;g.fillText('IHXSE0'[(i*7+j)%6],i*16,j*20+14)}}F.plano(c)}
 if(f==218)return F.pantalla({lineas:0});const[c,g]=hoja(Zn,2);
 if(!ojoV){const C=cajasClave(n);if(f!=220&&f!=228){g.lineWidth=2;g.strokeStyle='#6d6d6d';C.forEach(([x,y,w,h])=>{g.strokeRect(x-14,y-14,w+26,h+26);g.fillStyle='#bbb';marca(g,`x: ${x|0}  y: ${y|0}`,x-12,y-22,18)});for(let i=0;i<C.length-1;i++)F.via(g,[C[i][0]+140,C[i][1]+90,C[i][0]+250,930,C[i+1][0]+20,930,C[i+1][0]+120,C[i+1][1]+110],.5,[8,8],10)}}
 F.plano(c,Zn,I,[0,0,-.12,.3]);F.pantalla({foco:.7,borde:.8,lineas:.02,vineta:.12,grano:.014})}

/* 237–262 · iconos de producto en macro */
export function iconos(f){const j=Math.min(12,(f-237)>>1),d=pan(j),k=1.05-(f-237)*.0042,Z=[-60,-60,2100,1200],[c,g]=hoja(Z,1.7);F.empieza(0,0,0);g.translate(1080,520);g.scale(k,k);g.translate(-1080,-520);
 g.save();rect(g,130,-400,2600,2400,150);g.clip();g.save();g.beginPath();g.rect(0,-400,2600,916);g.clip();portada(g,j);g.restore();g.fillStyle='#020202';g.fillRect(0,516,2600,1500);g.restore();g.strokeStyle='#26262a';g.lineWidth=14;rect(g,130,-400,2600,2400,150);g.stroke();
 const S=545,x=228,y=235;rect(g,x-13,y-13,S+26,S+26,40,'#000');icono(g,j,x,y,S);
 if(portadaOscura(j))for(let i=0;i<3;i++){g.strokeStyle='#5b5b60';g.lineWidth=5;g.beginPath();g.arc(1580+i*150,660,48,0,7);g.stroke();rect(g,1558+i*150,654,44,12,5,'#c8c8cc')}
 texto(g,d.nombre,x-6,925,72,'#e9e9ea',700,{max:1500});texto(g,d.apoyo,x+4,1000,46,'#a8a8b0',500,{max:1500});
 F.plano(c,Z,I,[.15,.02,-.035,.1]);F.pantalla({foco:.8,borde:1.2,lineas:0,vineta:.12,grano:0,fx:.34,fy:.44,fini:.2,lejos:17});const b=F.copiaFina();F.empieza(0,0,0);F.plano(b);F.pantalla({foco:.7,borde:.9,lineas:.055,vineta:.1,grano:.012})}

/* 263–277 · las manos */
export function manos(f){const s=F.lienzo(960,540),g=s.getContext('2d',{willReadFrequently:true});g.fillStyle='#000';g.fillRect(0,0,960,540);const a=[178,178,205],b=manoCol([126,130,235]),r=manoCol([232,86,74]),m=(pasa(f)-263)*3;
 if(f<266){mano(g,1650-m*2,-20,1.72,Math.PI+.2,1,b);mano(g,300+m*2,1100,1.72,.2,-1,b)}
 else if(f<270){const k=(f-266)*8;mano(g,330+k,-40,1.55,Math.PI-.22,-1,a);mano(g,1620-k,-40,1.55,Math.PI+.22,1,b);mano(g,1600-k,1130,1.55,-.2,1,manoCol([225,120,140]));mano(g,320+k,1130,1.55,.2,-1,a)}
 else if(f<272){mano(g,360,-30,1.8,Math.PI-.25,-1,a);mano(g,1580,1110,1.8,-.25,1,manoCol([205,150,190]))}
 else if(f<276){const q=g.createLinearGradient(0,0,0,540);q.addColorStop(0,'#b9bcd6');q.addColorStop(.6,'#a8a9a0');q.addColorStop(1,'#d9a75e');g.fillStyle=q;g.fillRect(0,0,960,540);const t=F.lienzo(960,540),h=t.getContext('2d');C.mt=null;const q0=[1,1,1];mano(h,960,960-m*.6,2.55,0,1,q0,1.15);g.filter='blur(9px)';g.save();g.globalCompositeOperation='source-atop';g.globalAlpha=.85;h.globalCompositeOperation='source-in';h.fillStyle='#b01818';h.fillRect(0,0,960,540);g.drawImage(t,0,0);g.restore();g.filter='none';h.fillStyle='#000';h.fillRect(0,0,960,540);g.drawImage(t,0,0)}
 else{mano(g,1620,-20,1.75,Math.PI+.24,1,r);mano(g,310,1100,1.75,.24,-1,manoCol([104,96,250]));mano(g,1560,1200,1.35,-.15,1,r)}
 F.empieza(0,0,0);F.plano(letrasDe(s,{sem:f>>1,br:f>=272&&f<276?.85:1.25}));
 const z=[280,330,1360,360],[e,h]=hoja(z,2.4),o=GU.empieza,w=Math.max(...o.l.map(l=>mide(l,o.px,o.w,o.ls).w)),x0=988-w/2,frase=()=>o.l.forEach((l,i)=>texto(h,l,988,o.y+i*o.lh,o.px,'#f2f2f2',o.w,{ls:o.ls,al:'center'}));h.shadowColor='#000';h.shadowBlur=60;for(let i=0;i<4;i++)frase();h.shadowBlur=26;frase();h.shadowBlur=0;o.l.forEach((l,i)=>anota(l,'frase',o.px*1.25,x0,CY+(o.y+i*o.lh-510)*1.37-o.px,w,o.px,'#f2f2f2'));
 let P=[[x0+w*.06,552,630],[x0+w*.19,552,758],[x0+w*.475,560,950],[x0+w*.72,560,1110],[x0+w*.89,560,1270]];P=f<266?[P[2],P[4]]:f<270?[P[0],P[1],P[2],P[4]]:f<276?P.slice(1):P.slice(0,4);h.fillStyle='#fff';for(const[x,y,n]of P){h.strokeStyle='#5a5a78';h.lineWidth=1.8;h.strokeRect(x-32,y-27,66,54);h.fillStyle='#f4f4f4';marca(h,`x: ${n}  y: 507`,x-38,y-64,27)}
 h.strokeStyle='#fff';h.lineWidth=2.4;for(let i=0;i<P.length-1;i++){const[a,b]=P[i],[m,n]=P[i+1];F.via(h,[a,b,a+(m-a)*.3,b+76,a+(m-a)*.7,n+76,m,n],.52,[12,8],14)}const L=P.at(-1);if(f>265)F.via(h,[L[0],L[1],L[0]-160,350,P[0][0]+200,350,P[0][0],P[0][1]],.52,[12,8],14);for(const[x,y]of P)F.punto(h,x,y,7.5,K.medida);
 F.plano(e,z,[1,0,0,0,1.37,-.0077,0,0,1],[.03,-1.6,-.05,2.67]);F.pantalla({foco:.7,borde:1.1,lineas:.022,vineta:.1,grano:.01})}

/* 278–289 · la palabra corta en celdas que crece y se inclina */
export function un(f){
 if([286,288,289].includes(f)){const s=F.lienzo(W,H),g=s.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,W,H);return malla(s,f*.7)}
 const k=tabla(f,[[278,.3],[280,.31],[281,.42],[282,.6],[283,.84],[284,1.06]]);F.empieza(.098,.098,.098);const[c,g]=hoja(undefined,2);if(f<284)uno(g,k,.84);F.plano(c,undefined,I,[0,0,-.02,0]);F.pantalla({foco:.6,borde:.5,lineas:.012,grano:.008})}

/* 290–319 · la llama */
export function buen(f){
 if(f==291||f==292){const s=llama(f,0,0),g=s.getContext('2d');g.globalCompositeOperation='lighten';g.drawImage(s,70,30);g.drawImage(s,-60,-20);g.drawImage(s,130,90);g.globalCompositeOperation='source-over';return malla(s,f*.6)}
 if(f==316||f==317){F.empieza(1,1,1);const[c,g]=hoja(undefined,2);const s=llama(f,0,0).getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data;g.filter='blur(2px)';g.fillStyle='#111';for(let y=200;y<830;y+=25)for(let x=1240;x<1480;x+=27)if(s[(y*W+x)*4+1]>90){const u=(x-1340)+(y-230)*.42;g.beginPath();g.ellipse(1370+u,250+(y-230)*.82+(x-1340)*.16,10,6,.25,0,7);g.fill()}g.filter='none';F.plano(c);return F.pantalla({foco:.8,borde:1,lineas:.006,vineta:0,grano:.004})}
 const inc=f==290||f==293;F.empieza(.047,.047,.055);const t=F.trama(llama(f),22.5,{ruido:.03}),P=inc?[1.3,-.42,-.04,.06,1.1,-.02,0,.1,1]:I;F.plano(t,undefined,P);F.pantalla({foco:inc?1.4:.7,borde:.7,lineas:.018,vineta:.12,grano:.014})}
/* 320–353 · el despegue */
export function lanza(f){if(f==353){F.empieza(0,0,0);return F.pantalla({lineas:0})}
 if([320,321,324,325].includes(f)){F.empieza(1,1,1);const[c,g]=hoja(undefined,2);g.lineCap='round';const N=f<324?30:24;for(let i=0;i<N;i++){const u=i/N,s=f*.3;g.strokeStyle=`rgba(${40+azar(i)*70|0},${44+azar(i)*70|0},${50+azar(i)*70|0},${.25+azar(i,f)*.4})`;g.lineWidth=3+azar(i,2)*9;g.filter=i%3?'blur(1.6px)':'blur(4px)';g.setLineDash([16+azar(i,3)*22,10+azar(i,7)*8]);g.beginPath();g.moveTo(-30+u*620,820+u*330+Math.sin(i+s)*14);g.bezierCurveTo(420+u*330,760+u*120,640+u*110,400+u*170,1020,390+u*120);g.quadraticCurveTo(1300+u*60,360+u*110,1680,452);g.stroke()}for(let i=0;i<(f<324?26:6);i++){g.filter='blur(2px)';g.setLineDash([]);g.strokeStyle='rgba(60,60,66,.35)';g.lineWidth=2;g.beginPath();g.moveTo(-20,900+i*9);g.quadraticCurveTo(200,790+i*4,470+azar(i)*60,765+i*3);g.stroke()}if(f>=324)for(const d of[0,70]){g.filter='blur(2px)';g.setLineDash([16,12]);g.lineWidth=6;g.strokeStyle='rgba(70,70,70,.5)';g.beginPath();g.moveTo(1650+d*.3,500);g.quadraticCurveTo(1400+d,760,1330+d,1090);g.stroke()}g.setLineDash([]);
   F.plano(c,undefined,[1,0,0,0,1,0,-.03,0,1]);return F.pantalla({foco:.7,borde:1.2,lineas:.006,vineta:0,grano:.004,fx:.55,fy:.5,fini:.3,lejos:7})}
 F.empieza(0,0,0);const s=llama(f,1);if(f==351){const d=s.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,[c,g]=hoja(undefined,2);g.fillStyle='#f3f3f3';for(let y=560;y<1080;y+=25)for(let x=330;x<920;x+=23)if(d[(y*W+x)*4+1]>150)g.fillRect(x+4,y+5,15,12);g.strokeStyle=K.medida;g.lineWidth=2;g.strokeRect(520,880,110,100);g.strokeRect(680,680,90,60);g.strokeStyle='#ccc';F.via(g,[575,930,860,900,900,720,880,590],.5,[9,8],12);F.punto(g,575,930,6,K.punto);F.punto(g,725,710,6,K.punto);g.fillStyle='#ddd';marca(g,'x: 822  y: 571',880,560,20);marca(g,'x: 502  y: 881',520,866,20);F.plano(c,undefined,[.98,-.2,.0,.06,.82,.05,0,.1,1]);return F.pantalla({foco:.6,borde:.7,lineas:.01})}
 F.plano(F.trama(s,22.5,{ruido:.05}));F.pantalla({foco:.7,borde:.5,lineas:.014,vineta:.05,grano:.01})}

/* 391–407 · el ojo oscuro */
export function ojoOscuro(f){const ab=tabla(f,[[391,.05],[392,.3],[393,.6],[394,.85],[396,1]]),k=F.lienzo(W,H),q=k.getContext('2d');q.filter='contrast(1.35) brightness(.36) saturate(.55)';const z=1+(pasa(f)-391)*.0012;q.drawImage(ojo(ab,700,560,430),700-700*z,560-560*z,W*z,H*z);q.filter='none';const r=q.createLinearGradient(0,0,W,0);r.addColorStop(0,'rgba(0,0,0,.1)');r.addColorStop(.5,'rgba(0,0,0,.1)');r.addColorStop(.62,'rgba(0,0,0,.62)');r.addColorStop(1,'rgba(0,0,0,.78)');q.fillStyle=r;q.fillRect(0,0,W,H);if(ab>.7){q.filter='blur(6px)';q.fillStyle='#bfe9f2';q.beginPath();q.ellipse(690,500,44,120,.42,0,7);q.fill()}F.empieza(0,0,0);F.plano(F.trama(k,22.5,{ruido:.03}));
 F.pantalla({foco:.7,borde:.6,lineas:.012,vineta:.15,grano:.012})}
/* 408–459 · las publicaciones */
function fondoTenue(){if(C.tenue)return C.tenue;const c=F.lienzo(W,H),g=c.getContext('2d');g.fillStyle='#060606';g.fillRect(0,0,W,H);g.strokeStyle='#151515';g.lineWidth=2;for(let y=0;y<H;y+=15)for(let x=0;x<W;x+=15)if(azar(x,y)>.18){g.globalAlpha=.35+azar(x>>6,y>>6)*.65;g.beginPath();g.moveTo(x+1,y+14);g.lineTo(x+14,y+1);g.stroke()}return C.tenue=c}
export function publica(f){if(f==456||f==458){F.empieza(0,0,0);return F.pantalla({lineas:0})}const j=f<420?(f-408)>>2:f<456?3+((f-420)>>2):11,P=pan(j),[c,g]=hoja(undefined,2.5);F.empieza(0,0,0);F.plano(fondoTenue());
 const x=1104,mx=x+42,al=[330,318,345,352,322,340,330,352,340,326,330,322][j];let y=al;icono(g,j,x-6,y-26,38);texto(g,P.nombre,mx,y-4,26,'#f1f1f1',700,{ls:-.01,max:500});for(let i=0;i<3;i++)F.punto(g,x+576+i*9,y-11,2.4,'#77777c');y+=22;for(const l of [P.titulo,P.apoyo].filter(Boolean)){y+=6;texto(g,l,mx,y,26,'#e4e4e6',500,{ls:-.005,max:558});y+=27}
 y+=2;const w=558,h=318,i=P.im;g.save();rect(g,mx,y,w,h,16);g.clip();const z=1.02+((f-408)%4)*.012,e=Math.max(w/i.width,h/(i.height-49))*z;const oy=49;g.drawImage(i,0,oy,i.width,i.height-oy,mx+w/2-i.width*e/2,y,i.width*e,(i.height-oy)*e);g.restore();g.strokeStyle='#2c2c30';g.lineWidth=1.5;rect(g,mx,y,w,h,16);g.stroke();rect(g,mx+14,y+h-38,44,26,6,'rgba(0,0,0,.75)');g.fillStyle='#fff';g.beginPath();g.moveTo(mx+30,y+h-32);g.lineTo(mx+43,y+h-25);g.lineTo(mx+30,y+h-18);g.fill();
 y+=h+26;g.strokeStyle='#85858c';g.lineWidth=2;for(let k=0;k<5;k++){const X=mx+10+k*132;g.beginPath();if(k==0)g.arc(X,y,8,0,7);else if(k==1){g.moveTo(X-9,y+4);g.lineTo(X-9,y-6);g.lineTo(X+6,y-6);g.moveTo(X+9,y-4);g.lineTo(X+9,y+6);g.lineTo(X-6,y+6)}else if(k==2){g.moveTo(X,y+8);g.bezierCurveTo(X-18,y-4,X-7,y-13,X,y-4);g.bezierCurveTo(X+7,y-13,X+18,y-4,X,y+8)}else if(k==3){g.moveTo(X-8,y+7);g.lineTo(X-8,y);g.moveTo(X,y+7);g.lineTo(X,y-8);g.moveTo(X+8,y+7);g.lineTo(X+8,y-3)}else{g.moveTo(X,y+3);g.lineTo(X,y-9);g.moveTo(X-5,y-4);g.lineTo(X,y-9);g.lineTo(X+5,y-4);g.moveTo(X-8,y+2);g.lineTo(X-8,y+8);g.lineTo(X+8,y+8);g.lineTo(X+8,y+2)}g.stroke()}
 F.plano(c);F.pantalla({foco:.5,borde:.7,lineas:.014,vineta:.12,grano:.01})}

/* cierre: vuelve la pantalla clara del principio. n: cuadros desde que empieza */
export function cierre(n){const Q=C.clave??=rejilla(PALABRA,{cols:128,filas:72,x0:0,y0:26,ancho:116,alto:23,sep:2,tope:26,centro:1}),on=Q.on,e=15,[c,g]=hoja(undefined,2),k=1+n*.00022;papel();g.translate(960,540);g.scale(k,k);g.translate(-960,-540);
 if(n<3){const s=F.lienzo(W,H),q=s.getContext('2d');q.fillStyle='#e6e6e8';q.fillRect(0,0,W,H);F.empieza(0,0,0);F.plano(F.trama(s,33.1,{ruido:.12,punto:.885}));return F.pantalla({foco:.7,borde:.3,lineas:.012,vineta:.03,grano:.03})}
 const p1=132*Math.min(1,1000/mide(CI.llamada,132,600,-.022).w),X1=Math.max(74,(Q.x*e+74)/2>300?Q.x*e:98);texto(g,corta(CI.llamada,(n-2)*1.4|0),X1,316,p1,K.tinta,600);
 for(let j=25;j<50;j++)for(let i=0;i<128;i++){if(!on(i,j))continue;const t=n-6-azar(i>>2,j>>2)*7;if(t<0)continue;const x=i*e,y=j*e;g.strokeStyle=K.tinta;g.lineWidth=2.2;if(t<1.5){g.beginPath();g.arc(x+e/2,y+e/2,e*.34,0,7);g.stroke()}else if(t<3){g.beginPath();g.moveTo(x+2,y+2);g.lineTo(x+e-2,y+e-2);g.moveTo(x+e-2,y+2);g.lineTo(x+2,y+e-2);g.stroke()}else{g.fillStyle=K.palabra;g.fillRect(x+.7,y+.7,e-1.4,e-1.4);g.fillStyle='rgba(255,255,255,.75)';g.beginPath();g.arc(x+e/2,y+e*.76,1.5,0,7);g.fill()}}
 if(n>14){const a=cl((n-14)/6);g.globalAlpha=a;g.strokeStyle=K.medida;g.lineWidth=2.4;g.strokeRect(Math.min(74,Q.x*e-26),350,1772,424);g.fillStyle='#33363c';g.strokeStyle='#6b6f76';F.via(g,[640,262,760,170,860,190,950,340],.5,[13,9],15);F.punto(g,640,262,7.5,K.punto);F.punto(g,950,350,7.5,K.punto);g.globalAlpha=1}
 const B=C.fin??=bloque(CI.frase,{max:1720,tam:74,peso:500,esp:-.022,renglones:2,inter:1.1,alto:150});let q=Math.max(0,(n-12)*3.4|0);B.L.forEach((t,i)=>{if(q>0)texto(g,corta(t,q),104+(rtl()?Math.max(...B.w)-mide(corta(t,q),B.tam,B.peso,B.esp).w:0),876+i*B.inter,B.tam,K.tinta,500);if(q>=t.length)anota(t,'apoyo',B.tam,104,876+i*B.inter-B.tam*.73,B.w[i],B.tam*.73,K.tinta);q-=t.length+1});if(n>24){anota(CI.llamada,'cta',p1,X1,316-p1*.73,mide(CI.llamada,p1,600,-.022).w,p1*.73,K.tinta);anota(PALABRA,'cta',345/.73,Q.x*e,390,Q.ancho*e,345,K.palabra)}
 if(n>16){g.globalAlpha=cl((n-16)/6);logo(g,1832,196,124,1);g.globalAlpha=1}
 F.plano(c,undefined,I,[0,0,-.02,0]);F.pantalla({foco:.6,borde:.8,lineas:.03,vineta:.15,desde:.75,comba:.35,grano:.01})}

