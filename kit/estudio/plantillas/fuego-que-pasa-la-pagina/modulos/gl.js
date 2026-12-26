// WEBGL2 COMPARTIDO por la llama y por el papel que se quema: un solo lienzo de 1080×1920, ruido común y utilidades de dibujo.
export const W = 1080, H = 1920;
export const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
export const gl = cv.getContext('webgl2', { alpha: true, antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true });
if (!gl) throw new Error('Este navegador no tiene WebGL2: la llama y el papel que se quema lo necesitan.');
gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear'); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
const VS = `#version 300 es
in vec2 p;out vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0,1);}`;
export const COMUN = `#version 300 es
precision highp float;precision highp sampler2D;in vec2 u;out vec4 o;
const vec2 R=vec2(1080.,1920.);
float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 g3(vec3 p){uvec3 q=uvec3(ivec3(floor(p+.5))+40000);q=q*1664525u+1013904223u;q.x+=q.y*q.z;q.y+=q.z*q.x;q.z+=q.x*q.y;q^=q>>16u;q.x+=q.y*q.z;q.y+=q.z*q.x;q.z+=q.x*q.y;return normalize(vec3(q>>8u)/16777216.-.5+1e-5);}
float n3(vec3 x){vec3 i=floor(x),f=fract(x),w=f*f*f*(f*(f*6.-15.)+10.);float r=0.;
 for(int a=0;a<8;a++){vec3 c=vec3(a&1,(a>>1)&1,(a>>2)&1);vec3 k=mix(1.-w,w,c);r+=k.x*k.y*k.z*dot(g3(i+c),f-c);}return r*1.6;}
float n2(vec2 x){return n3(vec3(x,.5));}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.1;a*=.5;}return s;}
float sat(float x){return clamp(x,0.,1.);}
`;
function prog(fs) { const P = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, COMUN + fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) + '\n' + fs.slice(0, 200)); gl.attachShader(P, h); } gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P)); return { P, l: {} }; }
const bf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
export function tex(w, h, fi = gl.RGBA16F, filtro = gl.LINEAR) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fi, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filtro); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; }
export function lienzo(w, h, fi) { const t = tex(w, h, fi), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h, borra() { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } }; }
export const doble = (w, h, fi) => { const d = { a: lienzo(w, h, fi), b: lienzo(w, h, fi), gira() { [d.a, d.b] = [d.b, d.a]; } }; return d; };
export function pasa(p, sal, us) { gl.useProgram(p.P); let n = 0; for (const k in us) { const l = p.l[k] ??= gl.getUniformLocation(p.P, k), v = us[k]; if (l === null) continue; if (v instanceof WebGLTexture) { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(l, n++); } else if (typeof v === 'number') gl.uniform1f(l, v); else if (v.length > 4) gl.uniform4fv(l, v); else gl['uniform' + v.length + 'f'](l, ...v); } gl.bindFramebuffer(gl.FRAMEBUFFER, sal ? sal.f : null); gl.viewport(0, 0, sal ? sal.w : W, sal ? sal.h : H); gl.drawArrays(gl.TRIANGLES, 0, 3); }
const PR = {};
/** Compila el programa la primera vez que se pide. */
export const programa = (n, f) => PR[n] ??= prog(f);
