// Efectos, sin textos ni datos. WebGL2 a mano: mallas con perspectiva + lente, y la pantalla vieja encima de todo.
// Todo se mide en el formato (1080 o 1920 de ancho); E es la escala de salida.
import { W, H, E } from './base.js';
export { W, H, E };
export const SS=2,CX=W/2,CY=H/2,KX=(960/CX).toFixed(6),KY=(960/CY).toFixed(6);
export const azar=(a,b=0,c=0)=>{const s=Math.sin(a*127.1+b*311.7+c*74.7)*43758.5453;return s-Math.floor(s)};
export const lienzo=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const par=v=>Math.round(v*E/2)*2;
export const sal=lienzo(par(W),par(H));
const gl=sal.getContext('webgl2',{antialias:false,preserveDrawingBuffer:true,alpha:false});if(!gl)throw new Error('Este navegador no abre WebGL2.');const AF=gl.getExtension('EXT_texture_filter_anisotropic');
const prog=(v,f)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const o=gl.createShader(t);gl.shaderSource(o,'#version 300 es\nprecision highp float;\n'+s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));gl.attachShader(p,o)}gl.bindAttribLocation(p,0,'q');gl.linkProgram(p);return p};
// unidades: x=(px-CX)/960, y=(py-CY)/960. Lente: p = c+(p-c)*(1+k*(r²-r0))
const malla=prog(`in vec2 q;uniform mat3 M;uniform vec4 L;uniform float marg;out vec2 uv;void main(){uv=mix(vec2(-marg),vec2(1.+marg),q);vec3 h=M*vec3(uv,1.);vec2 p=h.xy/h.z;vec2 d=p-L.xy;p=L.xy+d*(1.+L.z*(dot(d,d)-L.w));gl_Position=vec4(p.x*h.z*${KX},-p.y*h.z*${KY},0.,h.z);}`,
`in vec2 uv;uniform sampler2D T;uniform float modo,sombra;uniform vec2 tam;out vec4 o;float caja(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
void main(){if(modo<.5){if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)discard;o=texture(T,uv);return;}vec2 p=(uv-.5)*tam;float d=caja(p,tam*.5,13.),a=clamp(.5-d/max(fwidth(d),1e-4),0.,1.);float s=sombra*.42*(1.-smoothstep(-20.,46.,caja(p-vec2(0.,12.),tam*.5,13.)));vec3 c=texture(T,clamp(uv,0.,1.)).rgb;o=vec4(c*a,a+s*(1.-a));}`);
const crt=prog(`in vec2 q;out vec2 uv;void main(){uv=q;gl_Position=vec4(q*2.-1.,0.,1.);}`,
`in vec2 uv;uniform sampler2D T;uniform vec4 P;uniform vec4 Q;uniform vec4 R;out vec4 o;float az(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){vec2 c=${W>H?'vec2(uv.x-.5,(uv.y-.5)*.5625)':'vec2((uv.x-.5)*.5625,uv.y-.5)'}*2.;float r=length(c*${W>H?'vec2(1.,1.25)':'vec2(1.25,1.)'});float fd=R.w>0.?smoothstep(R.z,R.z+.4,length((uv-R.xy)*${W>H?'vec2(1.,.8)':'vec2(.8,1.)'})):0.;float b=P.x+P.y*smoothstep(Q.x,1.25,r)+R.w*fd;vec3 s=vec3(0.);float n=0.;
for(int i=0;i<24;i++){float a=float(i)*2.39996,m=sqrt((float(i)+.5)/24.)*b;vec2 d=vec2(cos(a)*(1.+1.2*fd),sin(a))*m/vec2(${W}.,${H}.);s+=textureLod(T,uv+d,max(${Math.max(0,Math.log2(SS*E)).toFixed(3)},log2(max(b,.5))+${(Math.log2(SS*E)-.8).toFixed(3)})).rgb;n++;}
s/=n;vec2 px=vec2(uv.x,1.-uv.y)*vec2(${W}.,${H}.);float y=px.y+Q.y*c.x*c.x*14.;float ln=sin(y*6.28318/P.w);s*=1.+P.z*ln-P.z*.35;s*=1.-Q.z*smoothstep(.55,1.25,r);s+=(az(px)-.5)*Q.w;o=vec4(s,1.);}`);
const N=64,v=[],ix=[];for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)v.push(i/N,j/N);for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=j*(N+1)+i;ix.push(a,a+1,a+N+1,a+1,a+N+2,a+N+1)}
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ix),gl.STATIC_DRAW);
const tx=gl.createTexture(),fb=gl.createFramebuffer(),ms=gl.createFramebuffer(),rb=gl.createRenderbuffer(),A=sal.width*SS,B=sal.height*SS;
gl.bindTexture(gl.TEXTURE_2D,tx);gl.texStorage2D(gl.TEXTURE_2D,8,gl.RGBA8,A,B);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);for(const e of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,e,gl.CLAMP_TO_EDGE);
gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tx,0);gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,4,gl.RGBA8,A,B);gl.bindFramebuffer(gl.FRAMEBUFFER,ms);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rb);
export const textura=(im,fija)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);for(const e of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,e,gl.CLAMP_TO_EDGE);if(AF)gl.texParameterf(gl.TEXTURE_2D,AF.TEXTURE_MAX_ANISOTROPY_EXT,8);t.suelta=!fija;return t};
export const empieza=(r,g,b)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,ms);gl.viewport(0,0,A,B);gl.clearColor(r,g,b,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)};
const malla_=(t,M,L,o={})=>{gl.useProgram(malla);const u=n=>gl.getUniformLocation(malla,n);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniformMatrix3fv(u('M'),true,M);gl.uniform4fv(u('L'),L);gl.uniform1f(u('modo'),o.ventana?1:0);gl.uniform1f(u('marg'),o.ventana?.08:0);gl.uniform1f(u('sombra'),o.sombra??1);gl.uniform2f(u('tam'),1000,842);gl.drawElements(gl.TRIANGLES,ix.length,gl.UNSIGNED_SHORT,0);if(t.suelta)gl.deleteTexture(t)};
const por=(a,b)=>[0,1,2].flatMap(i=>[0,1,2].map(j=>a[i*3]*b[j]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j]));
// un lienzo que cubre la zona [x,y,w,h] del contenido, visto con la perspectiva P y la lente L
export const plano=(c,zona=[0,0,W,H],P=[1,0,0,0,1,0,0,0,1],L=[0,0,0,0])=>malla_(textura(c),por(P,[zona[2]/960,0,(zona[0]-CX)/960,0,zona[3]/960,(zona[1]-CY)/960,0,0,1]),L);
// una ventana por sus cuatro esquinas EN PANTALLA: se deshace la lente para que la curva la ponga la lente y no la ventana
export const ventana=(t,es,L)=>{const q=es.map(([x,y])=>{x=(x-CX)/960;y=(y-CY)/960;let u=x,w=y;for(let i=0;i<12;i++){const a=u-L[0],b=w-L[1],s=1+L[2]*(a*a+b*b-L[3]);u=L[0]+(x-L[0])/s;w=L[1]+(y-L[1])/s}return[u,w]}),[a,b,c,d]=q,s=[a[0]-b[0]+c[0]-d[0],a[1]-b[1]+c[1]-d[1]],e=[b[0]-c[0],b[1]-c[1]],f=[d[0]-c[0],d[1]-c[1]],D=e[0]*f[1]-f[0]*e[1],g=(s[0]*f[1]-f[0]*s[1])/D,h=(e[0]*s[1]-s[0]*e[1])/D;malla_(t,[b[0]-a[0]+g*b[0],d[0]-a[0]+h*d[0],a[0],b[1]-a[1]+g*b[1],d[1]-a[1]+h*d[1],a[1],g,h,1],L,{ventana:1})};
// pantalla vieja: desenfoque centro/bordes, líneas de barrido (profundidad, periodo 7,11 px = 152 líneas), viñeta y grano
export const pantalla=o=>{gl.disable(gl.BLEND);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,ms);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb);gl.blitFramebuffer(0,0,A,B,0,0,A,B,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,sal.width,sal.height);gl.bindTexture(gl.TEXTURE_2D,tx);gl.generateMipmap(gl.TEXTURE_2D);gl.useProgram(crt);gl.uniform4f(gl.getUniformLocation(crt,'P'),o.foco??.6,o.borde??1.5,o.lineas??.036,o.periodo??7.11);gl.uniform4f(gl.getUniformLocation(crt,'R'),o.fx??.5,1-(o.fy??.5),o.fini??.3,o.lejos??0);gl.uniform4f(gl.getUniformLocation(crt,'Q'),o.desde??.6,o.comba??0,o.vineta??.06,o.grano??.012);gl.drawElements(gl.TRIANGLES,ix.length,gl.UNSIGNED_SHORT,0)};
export const copia=(w=W,h=H)=>{const c=lienzo(w,h);c.getContext('2d').drawImage(sal,0,0,w,h);return c};

// trama de símbolos: cada celda mira la luz de la imagen de abajo y elige símbolo
export const trama=(img,cel,o={})=>{const n=Math.ceil(W/cel),m=Math.ceil(H/cel),p=lienzo(n,m),x=p.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.imageSmoothingEnabled=!o.nitida;x.drawImage(img,0,0,img.width,img.height,0,0,o.nitida?W/cel:n,o.nitida?H/cel:m);const d=x.getImageData(0,0,n,m).data,s=2,c=lienzo(W*s,H*s),g=c.getContext('2d');g.scale(s,s);g.fillStyle='#000';g.fillRect(0,0,W,H);const e=cel/22.5;
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){let k=(j*n+i)*4,R=d[k],G=d[k+1],B=d[k+2],l=(R*.3+G*.59+B*.11)/255+(azar(i,j,3)-.5)*(o.ruido??.05);if(o.luz)l=o.luz(l,i,j);const X=i*cel,Y=j*cel,f=(a,q=1)=>`rgba(${Math.min(255,R*a)|0},${Math.min(255,G*a)|0},${Math.min(255,B*a)|0},${q})`,a=1.5*e,z=cel-a;
  if(l<.045)continue;g.lineWidth=1.7*e;const diag=()=>{g.beginPath();g.moveTo(X+a,Y+z);g.lineTo(X+z,Y+a);g.stroke()},cruz=()=>{diag();g.beginPath();g.moveTo(X+a,Y+a);g.lineTo(X+z,Y+z);g.stroke()};
  if(l<.30){g.fillStyle=f(.55);g.fillRect(X,Y,cel,cel);g.strokeStyle=f(l<.1?1.5:2.1);if(l<.085){if(azar(i,j)>.6){g.beginPath();g.moveTo(X-cel*.6,Y+cel*1.6);g.lineTo(X+cel*1.6,Y-cel*.6);g.stroke()}}
   else if(l<.12){if(azar(i,j)>.5)cruz()}else if(l<.17){g.beginPath();g.arc(X+cel/2,Y+cel/2,cel*.4,0,7);g.stroke()}else{g.strokeRect(X+a,Y+a,z-a,z-a);if(l>.19)diag();if(l>.245)cruz()}continue}
  g.fillStyle=f(1);g.fillRect(X+.9*e,Y+.9*e,cel-1.8*e,cel-1.8*e);g.strokeStyle='#050505';g.fillStyle='#050505';g.lineWidth=1.9*e;if(l<.52)cruz();else if(l<(o.punto??.8))diag();else{g.beginPath();g.arc(X+cel*.5,Y+cel*.8,cel*.095,0,7);g.fill()}}
 return c};
/** Lo que hay en pantalla, a tamaño completo. */
export const copiaFina=()=>copia(sal.width,sal.height);
// trazos de medición
export const flecha=(g,x,y,a,t=13)=>{g.save();g.translate(x,y);g.rotate(a);g.setLineDash([]);g.beginPath();g.moveTo(-t,-t*.62);g.lineTo(0,0);g.lineTo(-t,t*.62);g.stroke();g.restore()};
export const via=(g,[a,b,c,d,e,f,h,i],donde=.5,guion=[13,9],t=13)=>{g.setLineDash(guion);g.beginPath();g.moveTo(a,b);g.bezierCurveTo(c,d,e,f,h,i);g.stroke();if(donde==null)return;const B=(p,q,r,s,u)=>(1-u)**3*p+3*(1-u)**2*u*q+3*(1-u)*u*u*r+u**3*s,k=donde;flecha(g,B(a,c,e,h,k),B(b,d,f,i,k),Math.atan2(B(b,d,f,i,k+.01)-B(b,d,f,i,k-.01),B(a,c,e,h,k+.01)-B(a,c,e,h,k-.01)),t)};
export const punto=(g,x,y,r,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,7);g.fill()};
// una letra estirada a su caja exacta (x, arriba, ancho, abajo)
export const letra=(g,s,x,y,w,b,fuente)=>{g.save();g.font=fuente;g.textBaseline='alphabetic';const m=g.measureText(s),aw=m.actualBoundingBoxRight+m.actualBoundingBoxLeft,ah=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;g.translate(x,y);g.scale(w/aw,(b-y)/ah);g.fillText(s,m.actualBoundingBoxLeft,m.actualBoundingBoxAscent);g.restore()};
