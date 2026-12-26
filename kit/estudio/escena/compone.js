// Montaje final en la GPU: imagen + textos, transiciones y desenfoque de cámara (varias lecturas a lo largo del movimiento).
import { THREE, VS, pasa, motor, color } from './tres.js';
import { pasa as curva, sale, entra, tramo, limita, mezcla } from './tiempo.js';
const M = 14, u = {};
for (const k of ['a', 'b', 'ta', 'tb']) u[k] = { value: null };
Object.assign(u, { modo: { value: 0 }, n: { value: 1 }, p0: { value: 0 }, p1: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, foco: { value: new THREE.Vector2(.5, .5) }, asp: { value: 1 }, ea: { value: 1 }, eb: { value: 1 }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, c3: { value: new THREE.Color() }, sin: { value: 0 }, sac: { value: new THREE.Vector4(0, 0, 1, 0) } });
const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, depthTest: false, depthWrite: false, defines: { M }, fragmentShader: `
uniform sampler2D a, b, ta, tb; uniform float modo, p0, p1, asp, ea, eb, sin_; uniform int n; uniform vec2 dir, foco; uniform vec3 c1, c2, c3; uniform vec4 sac; varying vec2 v;
vec3 hom(vec3 x){ vec3 y = max(x - .9, 0.); return min(x, .9) + .1 * (1. - exp(-y / .1)); }
vec3 srgb(vec3 c){ c = max(c, 0.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 capa(sampler2D s, sampler2D t, vec2 q, float e){ q = clamp(q, .0005, .9995); vec3 c = srgb(hom(texture2D(s, q).rgb * e)); vec4 k = texture2D(t, q); return sin_ > .5 ? c : c * (1. - k.a) + k.rgb * min(1., e); }
#define A(q) capa(a, ta, q, ea)
#define B(q) capa(b, tb, q, eb)
float az(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 uno(float p, vec2 q){
  if (modo < .5) return A(q);
  if (modo < 1.5) { vec2 d = q + dir * p, e = d - dir; vec2 f = step(vec2(0.), d) * step(d, vec2(1.)); return f.x * f.y > .5 ? A(d) : B(e); }
  if (modo < 2.5) { float r = distance((q - foco) * vec2(asp, 1.), vec2(0.)), R = p * 1.5, S = max(0., (p - .16) * 1.9); float k = smoothstep(R + .004, R - .004, r), m = smoothstep(S + .05 * p, S - .05 * p, r); vec3 x = mix(A(q), srgb(hom(mix(c2, c1, smoothstep(0., R + .02, r)))), k); x += srgb(c1) * exp(-max(r - R, 0.) * 22.) * (1. - k) * .55 * step(.001, p); return mix(x, B(q), m * step(.16, p)); }
  if (modo < 3.5) { float d = dot((q - .5) * vec2(asp, 1.), normalize(dir)) + .06 * (asp > 1. ? 0. : 1.), L = .5 * (abs(dir.x) * asp + abs(dir.y)) / length(dir) + .1, w = .36, f = mix(-L, L + 3. * w, p); if (d > f) return A(q); float i = (f - d) / w; return i < 1. ? srgb(c1) : i < 2. ? srgb(c2) : i < 3. ? srgb(c3) : B(q); }
  if (modo < 4.5) { float s = p < .5 ? mix(1., 3.4, pow(p * 2., 3.)) : mix(.72, 1., 1. - pow(2. - p * 2., 3.)); vec2 o = p < .5 ? foco : vec2(.5); vec2 w = o + (q - o) / s; return p < .5 ? A(w) : B(w); }
  if (modo < 5.5) return mix(A(q), B(q), smoothstep(.34, .66, p));
  float y = 1. - p, g = (1. - p) * .16; vec2 c = vec2(.5, .5 - y * 1.25), w = (q - c) * vec2(asp, 1.); w = mat2(cos(g), -sin(g), sin(g), cos(g)) * w; vec2 h = w / vec2(asp, 1.) + .5; vec2 f = max(-h, h - 1.) * vec2(asp, 1.); float e = max(f.x, f.y); return e < 0. ? B(h) : A(q) * (1. - .42 * exp(-max(e, 0.) * 26.) * step(.001, p));
}
void main(){ vec3 c = vec3(0.); float j = n > 1 ? az(gl_FragCoord.xy) : 0.; for (int i = 0; i < M; i++) { if (i >= n) break; float k = n > 1 ? (float(i) + j) / float(n) : 0.; vec2 q = v; q = (q - .5 - sac.xy * (n > 1 ? .7 + .3 * k : 1.)); float r = sac.w; q = mat2(cos(r), sin(r) / asp, -sin(r) * asp, cos(r)) * q / sac.z + .5; c += uno(mix(p0, p1, k), q); } c /= float(n); c += (az(gl_FragCoord.xy + 7.) - .5) / 255.; gl_FragColor = vec4(c, 1.); }`.replaceAll('sin_', 'sinTexto') });
mat.uniforms.sinTexto = { value: 0 };
export const TRANSICIONES = { corte: 0, latigo: 1, sube: 1, luz: 2, cinta: 3, zoom: 4, apaga: 5, hoja: 6 };
const nada = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); nada.needsUpdate = true;
/** Pinta el cuadro final. `A` y `B` = { imagen, texto }; `tr` = { tipo, k, dk, T, foco, sentido } o nada. `sacude` = [dx, dy, zoom, giro]. */
export function monta(A, B, tr, { sacude, sinTexto = 0, destino = null } = {}) {
  const { W, H } = motor(); u.a.value = A.imagen; u.ta.value = A.texto || nada; u.b.value = B?.imagen || A.imagen; u.tb.value = B?.texto || nada; u.asp.value = W / H; u.modo.value = 0; u.n.value = 1; u.ea.value = u.eb.value = 1; mat.uniforms.sinTexto.value = sinTexto; u.sac.value.set(...(sacude || [0, 0, 1, 0])); if (sacude && Math.hypot(sacude[0], sacude[1]) > .002) u.n.value = 6;
  if (tr && B) {
    const { tipo, k, dk, T } = tr, c = T.color, f = q => (tipo === 'luz' ? limita(entra(limita(q)) * .35 + limita(q) * .65) : tipo === 'hoja' ? sale(limita(q)) : curva(limita(q))); u.modo.value = TRANSICIONES[tipo] ?? 0; u.p0.value = f(k - dk / 2); u.p1.value = f(k + dk / 2); u.n.value = Math.abs(u.p1.value - u.p0.value) > .003 ? M : 1;
    if (tipo === 'latigo') u.dir.value.set(tr.sentido || 1, 0); if (tipo === 'sube') u.dir.value.set(0, -(tr.sentido || 1)); if (tipo === 'cinta') u.dir.value.set(.35 * (tr.sentido || 1), 1); u.foco.value.set((tr.foco?.[0] ?? W / 2) / W, 1 - (tr.foco?.[1] ?? H / 2) / H);
    u.c1.value.copy(color(tipo === 'cinta' ? c.tercero : T.luz.punto || (T.fondo.disco ? c.acento : T.id === 'violeta' ? c.principal : c.acento))); u.c2.value.copy(color(tipo === 'cinta' ? c.acento : '#ffffff')).lerp(u.c1.value, tipo === 'cinta' ? 0 : .45); u.c3.value.copy(color(c.principal));
    if (tipo === 'apaga') { /* la luz baja y vuelve, pero nunca queda todo negro */ u.ea.value = (1 - .6 * sale(tramo(k, 0, .45))) * (k > .12 && k < .2 ? .6 : 1); u.eb.value = (.4 + .6 * sale(tramo(k, .5, 1))) * (k > .7 && k < .77 ? .65 : 1); }
  }
  pasa(mat, destino);
}
