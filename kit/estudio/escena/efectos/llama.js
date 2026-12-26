// LLAMA REALISTA, dibujada por fórmula: el mismo segundo y la misma semilla dan siempre la misma llama.
// LLAMA DE FÓSFORO: base azul translúcida, zona oscura junto a la cabeza, cuerpo con degradado y punta que se deshilacha. x en alturas de llama, v de 0 (base) a 1 (punta)
export const LLAMA = `uniform float t,sem,gan;uniform vec4 caja;uniform float modo;
float nn(float a,float b){return n3(vec3(a,b,sem*7.31+.5));}
vec4 llama(vec2 q,float T){float v=q.y/(1.+.05*nn(T*2.3,1.)+.035*nn(T*5.1,4.));if(v<-.02||v>1.3)return vec4(0);v=max(v,0.);float v2=v*v;
 float cx=-.055*v+.13*nn(T*.9,7.)*v2+.085*nn(v*2.1-T*2.5,9.)*smoothstep(.12,.9,v)+.035*nn(v*5.3-T*5.2,12.)*v2;
 float w=.114*(v<.21?pow(sin(1.5708*sat(v/.21)),.46):pow(cos(1.5708*sat(pow((v-.21)/.79,.92))),1.18))*(1.+.30*nn(v*3.2-T*3.6,3.)*v*1.5);
 float s=(q.x-cx)/max(w,.004);s+=.75*n3(vec3(q.x*11.,v*7.-T*6.,sem+3.))*v2*v;float e=abs(s),ch=sqrt(max(0.,1.-e*e));
 float fl=n3(vec3(q.x*17.+2.,v*8.-T*8.2,sem*3.+T));ch*=smoothstep(-.25,.30,fl*.8+(1.-v)*1.9-.12);
 float osc=smoothstep(1.,.25,length(vec2(s*.95,(v-.155)/.185)));float hol=smoothstep(.07,.33,v+.05*e);
 float fil=n3(vec3(s*1.7+.8*nn(v*4.-T*4.,2.),v*4.6-T*4.4,sem+T*.7));
 float I=2.75*pow(ch,1.25)*hol*(1.-.80*osc)*(1.-.42*v2)*(1.+.42*fil*(.4+v));
 vec3 c=I*mix(mix(vec3(1.,.17,.015),vec3(1.,.38,.065),smoothstep(.05,.8,I)),vec3(1.,.66,.225),smoothstep(.7,2.4,I));
 float az=smoothstep(.27,.03,v)*smoothstep(1.02,.86,e)*(.22+.78*smoothstep(.35,.92,e));c+=vec3(.06,.13,.60)*.24*az;
 return vec4(c,sat(I*.45)+.10*az);}
void main(){vec2 q=(u*R-caja.xy)/caja.w;q.x-=0.;if(modo<.5)q=vec2((u.x-.5)*.40625,u.y);vec4 a=vec4(0);for(int i=0;i<5;i++)a+=llama(q,t-float(i)*.0045)/5.;
 if(modo>.5&&modo<1.5){o=a*gan;return;}vec3 c=a.rgb*1.15;c=mix(c,1.-.28*exp(-(c-.72)/.28),step(.72,c));c=pow(max(c,0.),vec3(1./2.2));float al=max(c.r,max(c.g,c.b));o=vec4(c,sat(al));}`;
