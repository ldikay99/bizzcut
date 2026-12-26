// Fotografía de la obra: sol con sombra que se abre, luz del cielo que entra por las ventanas y rebota en los muros, lámparas y reflejos.
// Todo sale del segundo t: las piezas se mueven en el sombreador y la luz indirecta se calcula en una rejilla cada 1/6 de segundo.
import { THREE, inicia, lienzo, pasa, VS, motor, cajaR } from '/kit/estudio/escena/tres.js';
import { azar, halton, limita } from '/kit/estudio/escena/tiempo.js';
export { inicia, lienzo, THREE };

export const MAT = { pintura: 1, concreto: 2, bloque: 3, ladrillo: 4, entablado: 5, listones: 6, madera: 7, porcelanato: 8, metal: 9, tela: 10, luz: 11, hoja: 12, prado: 13, tierra: 14, teja: 15, piedra: 16, tapete: 19, cuadro: 20, vecina: 22, asfalto: 23, mosaico: 24, barro: 25, plastico: 26, muro: 27 };
const MODO = { fijo: 0, cae: 1, sube: 2, corre_x: 3, corre_z: 4, brota: 5, entra_x: 6, entra_z: 7, rueda: 8, hiladas: 9, corre_x_inv: 10, abre: 11, corre_z_inv: 12 };
const MAXC = 128, REJ = { o: [-7.75, .05, -8.33], c: .6, n: [26, 13, 39] };

// ---------- texturas de ruido: pendiente en rojo y verde, altura en azul, grano en alfa ----------
function ruido(n, semilla, celdas) {
  const r = azar(semilla), h = new Float32Array(n * n), env = (x, m) => ((x % m) + m) % m;
  if (celdas) { const m = 24, P = Array.from({ length: m * m }, () => [r(), r()]); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * m, v = y / n * m, i = Math.floor(u), j = Math.floor(v); let a = 9, b = 9; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const s = P[env(j + q, m) * m + env(i + p, m)], d = Math.hypot(i + p + s[0] - u, j + q + s[1] - v); if (d < a) { b = a; a = d; } else if (d < b) b = d; } h[y * n + x] = Math.min(1, (b - a) * 1.4); } }
  else { let am = .5; for (let o = 0; o < 7; o++) { const m = 4 << o, G = Float32Array.from({ length: m * m }, () => r()); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * m, v = y / n * m, i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const q = (p, s) => G[env(j + s, m) * m + env(i + p, m)]; h[y * n + x] += am * ((q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b); } am *= .55; } }
  let lo = 9, hi = -9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const d = new Uint8Array(n * n * 4), b = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = (h[y * n + x] - lo) / (hi - lo), vx = (h[y * n + (x + 1) % n] - lo) / (hi - lo), vy = (h[((y + 1) % n) * n + x] - lo) / (hi - lo), k = (y * n + x) * 4; d[k] = b(.5 + (vx - v) * 5); d[k + 1] = b(.5 + (vy - v) * 5); d[k + 2] = b(v); d[k + 3] = b(r()); }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
/** Ramita con hojas, dibujada: recorte en alfa y tono de cada hoja en rojo. */
function ramita() {
  const r = azar(11), c = lienzo(256, 256, (x, n) => { x.translate(n / 2, n / 2); for (let i = 0; i < 92; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * n * .43, l = n * (.046 + r() * .034), v = Math.round(80 + r() * 175); x.save(); x.rotate(a); x.translate(d, 0); x.rotate((r() - .5) * 2.4); x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.moveTo(-l, 0); x.quadraticCurveTo(0, -l * .75, l, 0); x.quadraticCurveTo(0, l * .75, -l, 0); x.fill(); x.restore(); } });
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; return t;
}

// ---------- trozos de sombreador ----------
const COMUN = `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uCajas, uVol; uniform int uN; uniform vec3 uSol, uSolC, uCenit, uHoriz, uNube, uSueloC, uBrillo; uniform float uNubes, uT, uNoche, uGi;
uniform float uDia; uniform vec4 uLamP[16], uLamC[16], uLamD[16]; uniform int uNL; uniform sampler2D uRuido, uCeldas; uniform float uPase;
const vec3 RO = vec3(${REJ.o.map(v => v.toFixed(2)).join(',')}); const float RC = ${REJ.c.toFixed(2)}; const ivec3 RN = ivec3(${REJ.n.join(',')});
float hoja(sampler2D r, vec2 u){ vec2 a = dFdx(u) * 256., b = dFdy(u) * 256.; return texture(r, u).a * (1. + max(.5 * log2(max(dot(a, a), dot(b, b))), 0.) * .16); }
float corte(vec2 p, float k){ return .3 + .34 * fract(fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) + k * .618); }
float azar(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float azar3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 cielo(vec3 d, bool fino){
  float h = max(d.y, 0.); vec3 c = mix(uHoriz, uCenit, pow(h, .5)); float s = max(dot(d, uSol), 0.); c += uBrillo * (pow(s, 6.) * .35 + pow(s, 60.) * .5);
  if (d.y < 0.) c = mix(uHoriz * .75, uSueloC, smoothstep(0., -.12, d.y));
  if (fino && d.y > .01) { vec2 p = d.xz / (d.y + .22) * .16 + vec2(.13, .37); float n = texture(uRuido, p * .6).b * .65 + texture(uRuido, p * 1.7 + .3).b * .35; float k = smoothstep(.46, .74, n) * uNubes * smoothstep(.02, .22, h); c = mix(c, uNube, k); }
  if (fino) { float l = dot(c, vec3(.3, .55, .15)); c = mix(c, mix(vec3(l), c, .98 + .75 * smoothstep(.1, .75, h)) * (2.2 + .75 * (1. - smoothstep(0., .5, h))), uDia); }
  return c;
}
struct Golpe { float t; vec3 n; vec3 alb; float emi; bool dentro; };
Golpe traza(vec3 ro, vec3 rd, float tm, bool sondea){
  Golpe g; g.t = tm; g.n = vec3(0., 1., 0.); g.alb = vec3(0.); g.emi = 0.; g.dentro = false; vec3 m = 1. / (rd + vec3(1e-6) * (1. - abs(sign(rd)))); int id = -1; vec3 nn;
  for (int i = 0; i < uN; i++) {
    vec3 o = (ro - texelFetch(uCajas, ivec2(0, i), 0).xyz) * m, k = abs(m) * texelFetch(uCajas, ivec2(1, i), 0).xyz, a = -o - k, b = -o + k; float A = max(max(a.x, a.y), a.z), B = min(min(b.x, b.y), b.z);
    if (A < B && B > 0. && A < g.t) { if (A < 0.) { if (sondea) { g.t = 0.; g.dentro = true; return g; } continue; } g.t = A; id = i; nn = -sign(rd) * step(a.yzx, a.xyz) * step(a.zxy, a.xyz); }
  }
  if (rd.y < 0.) { float s = -ro.y / rd.y; if (s > 0. && s < g.t) { g.t = s; g.n = vec3(0., 1., 0.); g.alb = uSueloC; return g; } }
  if (id >= 0) { vec4 c = texelFetch(uCajas, ivec2(2, id), 0); g.n = nn; g.alb = c.rgb; g.emi = c.a; } return g;
}
bool tapa(vec3 ro, vec3 rd, float tm){
  vec3 m = 1. / (rd + vec3(1e-6) * (1. - abs(sign(rd))));
  for (int i = 0; i < uN; i++) { vec3 o = (ro - texelFetch(uCajas, ivec2(0, i), 0).xyz) * m, k = abs(m) * texelFetch(uCajas, ivec2(1, i), 0).xyz, a = -o - k, b = -o + k; float A = max(max(a.x, a.y), a.z), B = min(min(b.x, b.y), b.z); if (A < B && A > 0. && A < tm) return true; } return false;
}
vec3 fuera(vec3 n){ return mix(uSueloC * (uCenit * .5 + uSolC * max(uSol.y, 0.)), mix(uHoriz, uCenit, .55) , .5 + .5 * n.y); }
/** Luz que llega de todas partes, leída de la rejilla sin cruzar muros. */
vec3 ambiente(vec3 p, vec3 n){
  vec3 q = (p - RO) / RC - .5, L = vec3(RN) - 1.; vec3 e = min(q + 1., L + 1. - q); float den = clamp(min(e.x, min(e.y + 1., e.z)), 0., 1.); vec3 f0 = fuera(n); if (den <= 0.) return f0;
  q = clamp(q, vec3(0.), L - .001); ivec3 c = ivec3(round(q)), b = ivec3(floor(q)); vec3 f = q - vec3(b); ivec2 at = ivec2(RN.x * RN.y, RN.z);
  vec3 an = abs(n); int e0 = an.x > an.y && an.x > an.z ? 0 : an.y > an.z ? 1 : 2; // primero el eje al que mira la cara: así la fila que se consulta queda del lado bueno del muro
  for (int j = 0; j < 3; j++) { int a = (e0 + j) % 3; ivec3 s = c; s[a] = b[a]; float d = texelFetch(uVol, ivec2(s.y * RN.x + s.x, 6 * RN.z + s.z), 0)[a];
    if (d <= 0.) for (int h = 1; h < 3; h++) { int m = (a + h) % 3; ivec3 v = s; v[m] = 2 * b[m] + 1 - s[m]; float w = texelFetch(uVol, ivec2(v.y * RN.x + v.x, 6 * RN.z + v.z), 0)[a]; if (w > f[a]) { d = w; break; } } // ese nodo está dentro de una losa: se pregunta en la fila de al lado
    if (d < 1.) f[a] = f[a] < d ? 0. : 1.; if (j == 0) c[a] = b[a] + int(f[a] + .5); }
  vec3 w = n * n, r = vec3(0.); vec2 t = vec2(float(at.x), float(at.y) * 7.);
  for (int a = 0; a < 3; a++) { int k = a * 2 + (n[a] < 0. ? 1 : 0); float x = float(b.x) + f.x + .5, z = float(b.z) + f.z + .5 + float(k * RN.z);
    vec3 u = texture(uVol, vec2(float(b.y * RN.x) + x, z) / t).rgb, v = texture(uVol, vec2(float((b.y + 1) * RN.x) + x, z) / t).rgb; r += w[a] * mix(u, v, f.y); }
  return mix(f0, r, den);
}
vec3 lampara(int i, vec3 p, vec3 n, float h, bool sombra, out vec3 L){
  vec4 P = uLamP[i], C = uLamC[i], D = uLamD[i]; L = vec3(0., 1., 0.); vec3 v = P.xyz - p; float d2 = dot(v, v); if (C.a <= 0. || d2 > D.w * D.w) return vec3(0.); float d = sqrt(d2); v /= d; L = v; float c = max(dot(n, v), 0.);
  float cono = P.w > 0. ? smoothstep(P.w, P.w + (1. - P.w) * .6, dot(-v, D.xyz)) : 1.; float k = c * cono * C.a / (d2 + .06) * pow(1. - pow(d / D.w, 2.), 2.); if (k < .0015) return vec3(0.);
  if (sombra) { vec3 o = p + n * .02, s = P.xyz + (vec3(fract(h * 7.13), fract(h * 3.71), fract(h * 11.3)) - .5) * .1 - o; float l = length(s); if (tapa(o, s / l, l - .14)) return vec3(0.); } return C.rgb * k;
}`;

const FVOL = `#version 300 es
${COMUN}
uniform sampler2D uPrevio; uniform int uVuelta; out vec4 o; const int RAYOS = 96;
vec3 previo(vec3 p, vec3 n){ return ambiente(p, n); }
void main(){
  ivec2 g = ivec2(gl_FragCoord.xy); int k = g.y / RN.z; ivec3 c = ivec3(g.x % RN.x, g.x / RN.x, g.y % RN.z); vec3 p = RO + (vec3(c) + .5) * RC;
  if (k == 6) { vec3 r = vec3(9.); for (int a = 0; a < 3; a++) { vec3 d = vec3(0.); d[a] = 1.; Golpe q = traza(p, d, RC, true); if (q.t < RC) r[a] = q.t / RC; } o = vec4(r, 1.); return; }
  vec3 e = vec3(0.); e[k / 2] = k % 2 == 0 ? 1. : -1.; vec3 u = e.yzx, v = e.zxy, s = vec3(0.);
  for (int i = 0; i < RAYOS; i++) {
    float x = (float(i) + .5) / float(RAYOS), a = float(i) * 2.399963, r = sqrt(x); vec3 d = normalize(e * sqrt(1. - x) + (u * cos(a) + v * sin(a)) * r); Golpe q = traza(p, d, 40., true); if (q.dentro) { o = vec4(0.); return; }
    if (q.t >= 40.) { s += cielo(d, false); continue; }
    vec3 h = p + d * q.t + q.n * .02, l = vec3(0.); if (dot(uSolC, vec3(1.)) > .01 && dot(uSol, q.n) > 0. && !tapa(h, uSol, 40.)) l += uSolC * dot(uSol, q.n);
    if (uNL > 0) { int j = (i + uVuelta * 5) % uNL; vec3 L; l += min(lampara(j, h, q.n, .5, true, L) * float(uNL), vec3(6.)); }
    if (uVuelta > 0) l += ambiente(h + q.n * .1, q.n); s += q.alb * l + q.alb * q.emi;
  }
  o = vec4(s / float(RAYOS), 1.);
}`;

const VERT = `#version 300 es
precision highp float; precision highp int;
in vec3 position, normal; in vec2 uv; in vec3 iP, iS; in vec4 iQ, iC, iT, iX; uniform mat4 uVP; uniform float uT;
out vec3 vP, vN, vR, vL; out vec2 vU; flat out vec4 vQ, vC, vX; flat out vec3 vS; invariant gl_Position;
vec3 gira(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){
  if (uT < iT.x || (iT.w < 0. ? uT >= -iT.w : uT > iT.w + .3)) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 S = iS, d = vec3(0.), off = vec3(0.); int m = int(iT.z + .5); float du = max(iT.y, 1e-3), k = clamp((uT - iT.x) / du, 0., 1.), e = 1. - pow(1. - k, 3.), sc = 1., ex = iX.w;
  bool no = false;
  if (m == 2 || m == 9) { float a = m == 9 ? floor(k * iS.y / .2 + .001) * .2 / iS.y : e; a = min(a, 1.); if (a <= .001) no = true; S.y *= a; d.y = -iS.y * (1. - a) * .5; }
  else if (m == 3 || m == 10) { S.x *= e; d.x = iS.x * (1. - e) * (m == 3 ? -.5 : .5); if (e < .001) no = true; }
  else if (m == 4 || m == 12) { S.z *= e; d.z = iS.z * (1. - e) * (m == 4 ? -.5 : .5); if (e < .001) no = true; }
  else if (m == 1) { off.y = ex * (1. - k * k); sc = smoothstep(0., .22, k); float q = uT - iT.x - du; if (q > 0.) off.y += abs(sin(q * 16.)) * exp(-q * 13.) * .035 * ex; }
  else if (m == 5) { float q = k - 1.; sc = 1. + 2.4 * q * q * q + 1.4 * q * q; }
  else if (m == 6 || m == 11) off.x = m == 11 ? ex * k * k * (3. - 2. * k) : ex * (1. - e);
  else if (m == 7) off.z = ex * (1. - e);
  else if (m == 8) { float q = k * k * (3. - 2. * k), r = sqrt(max(1. - q, .0004)); off.z = ex * q; S.x *= r; S.z *= r; off.y = -iS.x * .5 * (1. - r); if (k >= 1.) no = true; }
  if (iT.w >= 0. && uT > iT.w) sc *= 1. - clamp((uT - iT.w) / .3, 0., 1.);
  if (no || sc <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
#ifdef CAJA
  float r = min(iX.y, min(S.x, min(S.y, S.z)) * .499); vec3 L = position * (S * .5 - r) + normal * r, N = normal;
#else
  vec3 L = position * S, N = normalize(normal / S);
#endif
  L += d; vL = L; vR = L + iP; if (sc < 1.) L = (L + vec3(0., iS.y * .5, 0.)) * sc - vec3(0., iS.y * .5, 0.);
  vP = iP + gira(iQ, L) + off; vN = gira(iQ, N); vU = uv; vQ = iQ; vC = iC; vX = iX; vS = S;
#ifdef VIENTO
  vP.xz += sin(uT * vec2(1.7, 1.3) + iP.xz * 1.9) * .018 * (.5 + position.y);
#endif
  gl_Position = uVP * vec4(vP, 1.);
}`;

const LUZ = `
uniform highp sampler2D uSombra; uniform mat4 uSolM; uniform vec3 uCam; uniform float uLamK[8]; uniform sampler2D uRama; uniform vec2 uJardin; uniform vec4 uLote;
float sol(vec3 p, vec3 n){
  if (dot(uSolC, vec3(1.)) < .005) return 0.; float c = dot(n, uSol); if (c <= 0.) return 0.; vec4 q = uSolM * vec4(p + n * (.025 + .05 * (1. - c)), 1.); vec3 s = q.xyz * .5 + .5; if (any(lessThan(s, vec3(0.))) || any(greaterThan(s, vec3(1.)))) return c;
  float a = (azar(gl_FragCoord.xy) + uPase * .618) * 6.2832, b = 0., nb = 0., z = s.z - .00012; vec2 d = vec2(cos(a), sin(a)); mat2 G = mat2(-.7374, .6755, -.6755, -.7374);
  for (int i = 0; i < 7; i++) { d = G * d; float h = texture(uSombra, s.xy + d * sqrt((float(i) + .5) / 7.) * .0032).r; if (h < z) { b += h; nb += 1.; } } if (nb < .5) return c; float w = clamp((z - b / nb) * .11, .00022, .0045), r = 0.;
  for (int i = 0; i < 10; i++) { d = G * d; r += step(z, texture(uSombra, s.xy + d * sqrt((float(i) + .5) / 10.) * w).r); } return c * r / 10.;
}
struct Sup { vec3 a; float r, m, esp, tra; vec3 n, e; };
vec4 N1(vec2 p){ return texture(uRuido, p); } vec4 N2(vec2 p){ return texture(uCeldas, p); }
/** Aparejo de piezas: devuelve distancia a la junta y un número propio de cada pieza. */
vec3 aparejo(vec2 p, vec2 t, float tr){ float f = floor(p.y / t.y); p.x += f * t.x * tr; vec2 c = floor(p / t), q = (fract(p / t) - .5) * t; vec2 b = t * .5 - abs(q); return vec3(min(b.x, b.y), azar3(vec3(c, 3.7)), b.x < b.y ? sign(q.x) : 2. * sign(q.y)); }
Sup acabado(int id, vec3 p, vec3 nl, vec3 col, float sem, vec2 uvm){
  Sup s; s.a = col; s.r = .85; s.m = 0.; s.esp = .5; s.tra = 0.; s.e = vec3(0.); vec3 b = abs(nl); vec3 T, B; vec2 u; if (b.y >= b.x && b.y >= b.z) { u = p.xz; T = vec3(1., 0., 0.); B = vec3(0., 0., 1.); } else if (b.x > b.z) { u = p.zy; T = vec3(0., 0., 1.); B = vec3(0., 1., 0.); } else { u = p.xy; T = vec3(1., 0., 0.); B = vec3(0., 1., 0.); }
  vec2 g = vec2(0.); bool alto = b.y < .7; float h = N1(u * .11).b, h2 = N1(u * .53 + .2).b;
  if (id == 1) { vec4 q = N1(u * .9); s.a *= .965 + .05 * h; g = (q.rg - .5) * .05; }
  else if (id == 2) { vec4 q = N1(u * .8), w = N1(u * 3.1 + .4); s.a *= .72 + .36 * h + .22 * (h2 - .5) + .1 * (w.b - .5); g = (q.rg - .5) * .16 + (w.rg - .5) * .18; s.a *= 1. - .35 * smoothstep(.965, .99, texture(uRuido, u * 1.3).a) ; s.r = .72 + .2 * h2; if (alto) { float j = abs(fract(u.y / .6 + .02) - .5) * .6; s.a *= 1. - .13 * smoothstep(.006, .0, .3 - j); } }
  else if (id == 3 || id == 4 || id == 16) { vec2 t = id == 3 ? vec2(.4, .2) : id == 4 ? vec2(.24, .075) : vec2(.46, .115); vec3 q = aparejo(u, t, id == 16 ? .37 : .5); float jt = id == 3 ? .007 : .006, k = smoothstep(jt * .4, jt * 1.5, q.x); if (!alto && id != 16) { k = 1.; } vec4 w = N1(u * 2.7 + q.y * 3.), f = N1(u * 9.);
    vec3 pz = s.a * (.8 + .28 * q.y + .22 * (w.b - .5) + .12 * (f.b - .5)); if (id == 16) pz = s.a * (.55 + .7 * q.y) * (.8 + .4 * w.b); s.a = mix(id == 3 ? s.a * .66 : vec3(.52, .5, .47) * (id == 16 ? .45 : 1.), pz, k); g = (w.rg - .5) * (id == 16 ? .9 : .3) + (f.rg - .5) * .28; float e = smoothstep(jt * 2.6, jt * .5, q.x) * .55; if (abs(q.z) > 1.5) g.y += e * sign(q.z); else g.x += e * q.z; s.r = .92; }
  else if (id == 5 || id == 6 || id == 7) { vec2 v = u; if (id == 5) { v = b.y > .7 ? p.xz : b.x > b.z ? p.zy : p.xy; } if (id == 6) v = v.yx; if (id == 7) { vec3 S3 = vS; if (b.y > .7 ? S3.z > S3.x : b.x > b.z ? S3.y > S3.z : S3.y > S3.x) v = v.yx; } float an = id == 5 ? .14 : id == 6 ? .11 : 50., f = floor(v.y / an), q = azar3(vec3(f, sem * 7., 1.3)), y = fract(v.y / an) * an; vec2 w = vec2(v.x * .13 + q * 9., v.y * 1.6 + q * 5.); vec4 n = N1(w), m = N1(vec2(v.x * .35 + q * 3., v.y * 7.));
    s.a *= (.72 + .34 * q * float(id != 7) + .17 * float(id == 7)) * (.72 + .5 * n.b) * (.88 + .26 * m.b); s.a = mix(s.a, s.a * vec3(1.08, .97, .86), n.b); s.r = id == 7 ? .42 : .62; float j = min(y, an - y); if (id != 7) { float k = smoothstep(.001, .006, j); s.a *= mix(.12, 1., k); g.y += (1. - smoothstep(.003, .012, j)) * (y < an * .5 ? -.5 : .5); } g += vec2(0., m.g - .5) * .22; if (v.x != u.x) g = g.yx; }
  else if (id == 8) { vec2 t = vec2(1.2, .6); vec3 q = aparejo(u, t, .33); float k = smoothstep(.0012, .003, q.x); vec4 w = N1(u * .37 + q.y * 7.); s.a *= .95 + .07 * q.y + .07 * (w.b - .5); s.a = mix(s.a * .42, s.a, k); s.r = mix(.7, .13 + .05 * h2, k); g = (vec2(q.y, fract(q.y * 17.)) - .5) * .004; s.esp = 1.; }
  else if (id == 9) { s.m = 1.; s.r = .36; s.a *= .92 + .16 * h2; }
  else if (id == 26) { s.r = .32; s.esp = 1.; }
  else if (id == 10) { vec2 q = u * 150.; vec4 w = N1(u * 1.4 + sem); float t = sin(q.x) * sin(q.y); s.a *= .9 + .07 * t + .12 * (w.b - .5); g = vec2(cos(q.x) * sin(q.y), sin(q.x) * cos(q.y)) * .12 + (w.rg - .5) * .22; s.r = 1.; s.esp = .25; }
  else if (id == 11) { s.e = col * uLamK[int(sem + .5)]; s.a = vec3(.8); }
  else if (id == 12) { vec4 q = texture(uRama, uvm); s.a *= .3 + .95 * q.r; s.r = .98; s.tra = .6; s.esp = .1; }
  else if (id == 13) { // pasto: manchas grandes, motas y brizna, sin dirección que se repita
    vec4 a = N1(u * .055), c = N1(u.yx * .43 + .3); vec2 v = u + (c.rg - .5) * .5; vec4 d = N1(v * 2.3), e = N1(u.yx * 6.1), f = N1(u * 13.); float seco = smoothstep(.52, .8, a.b * .65 + c.b * .4);
    s.a *= .5 + .5 * a.b + .42 * (c.b - .45) + .55 * (d.b - .45) + .7 * (e.b - .5) + .5 * (f.b - .5); s.a = max(s.a, col * .12); s.a = mix(s.a, s.a * vec3(1.45, 1.12, .8), seco * .55); s.a = mix(s.a, s.a * vec3(.7, .86, .8), smoothstep(.55, .3, c.b) * .6);
    g = (d.rg - .5) * .7 + (e.rg - .5) * 1.1 + (f.rg - .5) * .9; s.r = .95; s.esp = .15; }
  else if (id == 14) { // tierra: terrón grueso, grano fino, grietas y manchas de humedad
    vec4 a = N1(u * .13 + .1), c = N1(u * .8); vec2 v = u + (c.gr - .5) * .2; vec4 d = N1(v * 2.7), k = N1(u.yx * 8.7), k2 = N1(u * 23.), f = N2(v * .5), f2 = N2(v.yx * 1.35 + .4); float zona = smoothstep(.62, .4, a.b), te = mix(.35, 1., zona);
    float hum = smoothstep(.5, .72, a.b * .55 + c.b * .5 + sem); s.a *= .66 + .36 * a.b + .42 * (c.b - .45) + .4 * (d.b - .5) + .5 * (k.b - .5) + .45 * (k2.b - .5); s.a *= mix(1., .62 + .5 * smoothstep(.02, .3, f.b), te * .75) * mix(1., .7 + .4 * smoothstep(.02, .32, f2.b), te * .8);
    s.a = mix(s.a, s.a * vec3(1.13, 1.08, 1.03) * 1.12, smoothstep(.55, .8, c.b) * (1. - hum)); s.a *= mix(vec3(1.), vec3(.5, .45, .42), hum * .85); s.a = max(s.a, col * .1);
    g = (c.rg - .5) * .75 + (d.rg - .5) * 1.05 + (k.rg - .5) * 1.25 + (k2.rg - .5) * .8 + (f.rg - .5) * .75 * te + (f2.rg - .5) * .8 * te; s.r = mix(1., .72, hum); s.esp = mix(.12, .3, hum); }
  else if (id == 15) { if (b.x > .9) { s.a = vec3(.6, .575, .53) * (.85 + .25 * h); s.r = .95; } else { vec2 v = vec2(u.x / .24, u.y / .34); float x = fract(v.x) - .5, y = fract(v.y), q = azar3(vec3(floor(v), 5.)), l = length(fwidth(v)), k = 1. - smoothstep(.25, .9, l); s.a *= mix(.9, .8 + .26 * q, k) * (.8 + .36 * h) * (.86 + .28 * h2); s.a *= mix(.88, (.62 + .38 * smoothstep(.0, .3, y)) * (1. - .45 * smoothstep(.34, .5, abs(x))), k); s.a = mix(s.a, vec3(dot(s.a, vec3(.33))) * .8, .35 * smoothstep(.55, .8, N1(u * .35).b)); g = vec2(-x * 1.7 * k, (y < .12 ? .5 : 0.) * k); s.r = .92; s.esp = .2; } }
  else if (id == 19) { float x = p.x - sem, f = fract(p.z / .52); float w = sin(p.x * 210.) * sin(p.z * 130.); s.a *= f < .32 ? .52 : 1.; s.a *= .88 + .12 * w; g = vec2(cos(p.x * 210.), cos(p.z * 130.)) * .2; s.r = 1.; s.esp = .1; }
  else if (id == 20) { vec2 q = uvm; float a = N1(q * .3 + sem).b; s.a = q.y + .2 * a < .52 ? mix(col, vec3(.05), .25) : mix(vec3(.86, .82, .74), col, .12); if (length((q - vec2(.62, .66)) * vec2(1., 1.2)) < .17) s.a = col * 1.2; s.r = .8; }
  else if (id == 22) { s.r = .12; s.esp = 1.; float on = step(.45, azar3(floor(vec3(p.xz * .7, sem)))); s.e = vec3(1., .66, .34) * .55 * on * uNoche; }
  else if (id == 23) { s.a *= .8 + .3 * h + .3 * (N1(u * 6.).b - .5); }
  else if (id == 24) { vec3 q = aparejo(u, vec2(.055), 0.); s.a *= .86 + .24 * q.y; s.a = mix(s.a * 1.25, s.a, smoothstep(.001, .004, q.x)); s.r = .25; }
  else if (id == 25) { s.a *= .8 + .35 * h2; g = (N1(u * 3.).rg - .5) * .2; s.r = .8; }
  else if (id == 27) { vec4 a = N1(u * .13), c = N1(vec2(u.x * .9, u.y * .16)), d = N1(u * 2.6); s.a *= .86 + .2 * a.b + .12 * (d.b - .5) - .1 * smoothstep(.5, .85, c.b); if (alto) s.a = mix(s.a * vec3(.6, .55, .5), s.a, smoothstep(.0, .75, p.y - .25 * c.b)); g = (d.rg - .5) * .22; s.r = .95; s.esp = .2; }
  if (id == 2 || id == 3) s.a *= mix(vec3(1.), vec3(.9, .98, 1.09), uDia); // al aire libre el concreto recoge el azul del cielo
  s.n = normalize(nl - T * g.x - B * g.y); return s;
}
vec3 ilumina(Sup s, vec3 p, vec3 n, vec3 ng, out float amb){
  vec3 V = normalize(uCam - p), F0 = mix(vec3(.04) * s.esp * 2., s.a, s.m), dif = s.a * (1. - s.m); float nv = max(dot(n, V), .02), a2 = pow(max(s.r, .06), 4.), h = fract(azar(gl_FragCoord.xy) + uPase * .618);
  vec3 A = ambiente(p + ng * .16, n), c = dif * A; if (s.tra > 0.) c += dif * ambiente(p, -n) * .35; vec3 am = c; float sh = sol(p, s.tra > 0. ? normalize(mix(ng, uSol, .55)) : ng); if (sh > 0. && s.tra <= 0.) sh *= clamp(dot(n, uSol) / max(dot(ng, uSol), .05), 0., 1.6); c += (dif * sh) * uSolC;
  vec3 H = normalize(uSol + V); float nh = max(dot(n, H), 0.), D = a2 / (3.14159 * pow(nh * nh * (a2 - 1.) + 1., 2.)); c += uSolC * sh * min(D, 12.) * .25 * (F0 + (1. - F0) * pow(1. - max(dot(H, V), 0.), 5.));
  for (int i = int(uPase) % 2; i < uNL; i += 2) { vec3 L, l = lampara(i, p, n, h, true, L) * 2.; /* una pasada mira las lámparas pares y la otra las impares: la suma es exacta */ if (l.x + l.y + l.z > 0.) { vec3 hh = normalize(L + V); float q = max(dot(n, hh), 0.), DD = a2 / (3.14159 * pow(q * q * (a2 - 1.) + 1., 2.)); c += l * (dif + min(DD, 9.) * .25 * F0); } }
  vec3 Fr = F0 + (max(vec3(1. - s.r), F0) - F0) * pow(1. - nv, 5.); vec3 R = reflect(-V, n);
  if (s.r < .6) { vec2 q = vec2(fract(h + .31), fract(h * 13.7 + uPase * .755)); float ang = q.x * 6.2832, ra = s.r * s.r * sqrt(q.y / max(1. - q.y, .08)); vec3 X = normalize(cross(R, abs(R.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), Y = cross(R, X); R = normalize(R + (X * cos(ang) + Y * sin(ang)) * ra); if (dot(R, ng) < 0.) R = reflect(R, ng);
    Golpe g = traza(p + ng * .03, R, 40., false); vec3 k; if (g.t >= 40.) k = cielo(R, false); else { vec3 x = p + R * g.t; k = g.alb * (ambiente(x + g.n * .12, g.n) + g.emi); if (dot(uSol, g.n) > 0. && dot(uSolC, vec3(1.)) > .01 && !tapa(x + g.n * .03, uSol, 40.)) k += g.alb * uSolC * dot(uSol, g.n); } c += k * Fr; }
  else c += A * Fr * .6;
  amb = clamp(dot(am, vec3(1.)) / max(dot(c, vec3(1.)), 1e-4), 0., 1.); return c + s.e;
}`;
const FRAG = `#version 300 es
${COMUN}
in vec3 vP, vN, vR, vL; in vec2 vU; flat in vec4 vQ, vC, vX; flat in vec3 vS; out vec4 o;
vec3 gira(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
${LUZ}
void main(){
  int id = int(vC.a + .5); vec3 ng = normalize(vN), nl; vec2 um = vU;
#ifdef HOJAS
  if (hoja(uRama, vU) < corte(gl_FragCoord.xy, uPase)) discard; id = 12; ng = normalize(vX.yzw + (fract(vC.rgb * 91.) - .5) * .35); nl = ng; Sup s = acabado(id, vR, nl, vC.rgb, vX.x, vU); vec3 n = ng;
#else
#ifdef VIENTO
  id = 0; ng = normalize(vec3(ng.x * .3, 1., ng.z * .3)); Sup s; s.a = vC.rgb * (.35 + .9 * vU.y); s.r = .8; s.m = 0.; s.esp = .3; s.tra = .5; s.e = vec3(0.); vec3 n = ng;
#else
  if (!gl_FrontFacing) ng = -ng; nl = gira(vec4(-vQ.xyz, vQ.w), ng); vec3 q = vR; if (id == 7 || id == 10 || id == 5) q = vL + vX.x * 3.; if (id == 20) um = vL.xy / vS.xy + .5; if (id == 20 && vS.x < vS.z) um = vL.zy / vS.zy + .5; Sup s = acabado(id, q, nl, vC.rgb, vX.x, um); vec3 n = normalize(gira(vQ, s.n));
#endif
#endif
  float am; vec3 c = ilumina(s, vP, n, ng, am); if (uDia > 0.) c = mix(c, vec3(.86, .98, 1.1), uDia * (1. - exp(-max(length(uCam - vP) - 24., 0.) * .0017))); o = vec4(min(c, vec3(30.)), am);
}`;
const FSOMBRA = `#version 300 es
precision highp float; in vec2 vU; in vec3 vP; uniform sampler2D uRama; uniform float uPase; out vec4 o;
float hoja(sampler2D r, vec2 u){ vec2 a = dFdx(u) * 256., b = dFdy(u) * 256.; return texture(r, u).a * (1. + max(.5 * log2(max(dot(a, a), dot(b, b))), 0.) * .16); }
float corte(vec2 p, float k){ return .3 + .34 * fract(fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) + k * .618); }
void main(){
#ifdef PREVIA
  if (hoja(uRama, vU) < corte(gl_FragCoord.xy, uPase)) discard;
#elif defined(HOJAS)
  if (texture(uRama, vU).a < .42) discard;
#endif
  o = vec4(1.); }`;

const VTIERRA = `#version 300 es
precision highp float; in vec3 position; uniform mat4 uVP; uniform sampler2D uPerfil; uniform vec4 uZona; uniform float uT, uExcava, uRelleno, uPrado; out vec3 vP; out vec2 vH; invariant gl_Position;
float alto(vec2 p, out vec2 q){ vec4 t = texture(uPerfil, (p - uZona.xy) / uZona.zw); float k = smoothstep(0., 1., (uExcava - t.g) / .16), z = t.r * k * (1. - uRelleno) + (t.a < 0. ? t.a * (1. - uPrado) : t.a) * k; q = vec2(z, k); return t.b - z; }
void main(){ vec2 q; float y = alto(position.xz, q); vP = vec3(position.x, y, position.z); vH = q; gl_Position = uVP * vec4(vP, 1.); }`;
const FTIERRA = `#version 300 es
${COMUN}
in vec3 vP; in vec2 vH; out vec4 o; const vec4 vQ = vec4(0., 0., 0., 1.); const vec3 vS = vec3(1.); uniform vec3 uTierra, uPasto; uniform vec4 uLoteR, uZona; uniform float uPrado, uExcava, uRelleno; uniform sampler2D uPerfil;
${LUZ}
float alto(vec2 p){ vec4 t = texture(uPerfil, (p - uZona.xy) / uZona.zw); float k = smoothstep(0., 1., (uExcava - t.g) / .16); return t.b - t.r * k * (1. - uRelleno) - (t.a < 0. ? t.a * (1. - uPrado) : t.a) * k; }
void main(){
  vec2 pe = vec2(.055, 0.); vec3 ng = normalize(vec3(alto(vP.xz - pe.xy) - alto(vP.xz + pe.xy), pe.x * 2., alto(vP.xz - pe.yx) - alto(vP.xz + pe.yx))); vec3 V = normalize(uCam - vP);
  float r = N1(vP.xz * .17).b * 1.1 + N1(vP.xz * .9).b * .35; vec2 d = max(uLoteR.xy - vP.xz, vP.xz - uLoteR.zw); float f = max(d.x, d.y) + (r - .7) * 1.; float pasto = smoothstep(-.05, .05, f); float av = uPrado * 1.5 - .25 - (15. - vP.z) / 32. - (N1(vP.xz * .3).b - .5) * .3; pasto = max(pasto, smoothstep(0., .05, av));
  if (vP.z < uLoteR.y - .6) pasto = 1.;
  Sup t, g; if (pasto < 1.) t = acabado(14, vP, ng, uTierra, .3 * smoothstep(-.12, -.7, vP.y), vec2(0.)); if (pasto > 0.) g = acabado(13, vP, ng, uPasto, 0., vec2(0.)); if (pasto <= 0.) g = t; if (pasto >= 1.) t = g; Sup s; s.a = mix(t.a, g.a, pasto); s.n = normalize(mix(t.n, g.n, pasto)); s.r = 1.; s.m = 0.; s.esp = .15; s.tra = 0.; s.e = vec3(0.);
  float am; vec3 c = ilumina(s, vP, s.n, ng, am); float hondo = clamp(-vP.y / 1.1, 0., 1.); c *= mix(1., .55, hondo * hondo * am); o = vec4(c, am);
}`;
const FAGUA = `#version 300 es
${COMUN}
in vec3 vP; out vec4 o; const vec4 vQ = vec4(0., 0., 0., 1.); const vec3 vS = vec3(1.); uniform vec4 uPis; uniform vec4 uPisP; uniform vec3 uAgua; uniform vec4 uFoco[3]; uniform float uFocoK;
${LUZ}
vec2 onda(vec2 p){ vec2 g = vec2(0.); g += (N1(p * .09 + uT * vec2(.011, .007)).rg - .5) * 1.3; g += (N1(p * .23 - uT * vec2(.017, .021)).rg - .5) * .8; g += (N1(p * .61 + uT * vec2(.03, -.024)).rg - .5) * .4; return g; }
void main(){
  vec3 V = normalize(uCam - vP), n = normalize(vec3(-onda(vP.xz) * .22, 1.).xzy); float nv = max(dot(n, V), .02), F = .02 + .98 * pow(1. - nv, 5.); vec3 R = reflect(-V, n); if (R.y < .01) R = normalize(vec3(R.x, .01, R.z));
  Golpe g = traza(vP + vec3(0., .01, 0.), R, 60., false); vec3 k; if (g.t >= 60.) k = cielo(R, true); else { vec3 x = vP + R * g.t; k = g.alb * (ambiente(x + g.n * .15, g.n) + g.emi); if (dot(uSolC, vec3(1.)) > .01 && dot(uSol, g.n) > 0. && !tapa(x + g.n * .03, uSol, 40.)) k += g.alb * uSolC * dot(uSol, g.n); vec3 L; for (int i = 0; i < uNL; i++) k += g.alb * lampara(i, x + g.n * .02, g.n, .5, false, L) * .5; }
  vec3 D = refract(-V, n, .75), i = 1. / D, a = (vec3(uPis.x, -uPisP.x, uPis.y) - vP) * i, b = (vec3(uPis.z, 9., uPis.w) - vP) * i, m = max(a, b); float t = min(m.x, min(m.y, m.z)); vec3 q = vP + D * t, nn = t == m.y ? vec3(0., 1., 0.) : t == m.x ? vec3(-sign(D.x), 0., 0.) : vec3(0., 0., -sign(D.z));
  Sup s = acabado(24, q, nn, uAgua, 0., vec2(0.)); vec2 cq = q.xz * .33 + q.y * .2; float ca = pow(1. - N2(cq * .32 + onda(q.xz) * .03 + uT * .006).b, 6.) * .7 + pow(1. - N2(cq * .41 - uT * .007 + .4).b, 6.) * .55;
  vec3 l = ambiente(vP + vec3(0., .2, 0.), vec3(0., 1., 0.)) * .8 + uSolC * max(uSol.y, 0.) * sol(vP, vec3(0., 1., 0.)) * (.5 + ca); for (int j = 0; j < 3; j++) { vec3 v = uFoco[j].xyz - q; float d2 = dot(v, v); l += vec3(.72, .95, 1.) * uFocoK * (.35 + max(dot(nn, normalize(v)), 0.)) / (d2 + .35) * (.75 + .5 * ca) * exp(-sqrt(d2) * .14); }
  vec3 ab = exp(-(t * .7 - q.y * .6) * vec3(.42, .06, .035)); vec3 c = s.a * l * ab + uAgua * vec3(.25, .9, 1.) * uFocoK * .03;
  for (int j = 0; j < 3; j++) { vec3 v = normalize(uFoco[j].xyz - vP); float w = max(dot(v, D), 0.); c += vec3(.9, 1., 1.) * uFocoK * (pow(w, 900.) * 5. + pow(w, 60.) * .1); }
  o = vec4(mix(c, k, F), .2);
}`;
const FVIDRIO = `#version 300 es
${COMUN}
in vec3 vP, vN, vR, vL; in vec2 vU; flat in vec4 vQ, vC, vX; flat in vec3 vS; out vec4 o;
void main(){ vec3 V = normalize(uCamV - vP), n = normalize(vN); if (dot(n, V) < 0.) n = -n; float F = .045 + .955 * pow(1. - max(dot(n, V), 0.), 5.); vec3 R = reflect(-V, n); Golpe g = traza(vP + n * .06, R, 40., false); vec3 k; if (g.t >= 40.) k = cielo(R, true); else { vec3 x = vP + R * g.t; k = g.alb * (ambiente(x + g.n * .12, g.n) + g.emi); if (dot(uSolC, vec3(1.)) > .01 && dot(uSol, g.n) > 0. && !tapa(x + g.n * .03, uSol, 40.)) k += g.alb * uSolC * dot(uSol, g.n); } k = min(k, vec3(4.)); float a = min(1., F * 1.5 + .05); o = vec4(k * F * 1.5 + vC.rgb * .004, a); }`.replace('in vec3 vP, vN', 'uniform vec3 uCamV; in vec3 vP, vN');
const VCIELO = `#version 300 es
precision highp float; in vec3 position; out vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, .99999, 1.); }`;
const FCIELO = `#version 300 es
${COMUN}
in vec2 v; out vec4 o; uniform mat4 uVPi; uniform vec3 uCam; void main(){ vec4 a = uVPi * vec4(v, 1., 1.); o = vec4(cielo(normalize(a.xyz / a.w - uCam), true), 0.); }`;

/** Oclusión fina en los rincones, sobre la parte de luz ambiente, y suma de pasadas. */
const FSUMA = `precision highp float; uniform sampler2D a, z; uniform float k, uPase; uniform mat4 uPi; uniform vec2 uPx; varying vec2 v;
vec3 pos(vec2 u){ vec4 q = uPi * vec4(vec3(u, texture2D(z, u).r) * 2. - 1., 1.); return q.xyz / q.w; }
void main(){ vec4 c = texture2D(a, v); vec3 p = pos(v); if (-p.z < 90. && c.a > .01) { vec3 dx = dFdx(p), dy = dFdy(p), n = normalize(cross(dx, dy)); float s = 0., g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uPase * .618) * 6.2832, R = .55, r = min(R / -p.z * uPi[1][1] * 0. + R / (-p.z) * uPx.x, .2);
  for (int i = 0; i < 9; i++) { float q = (float(i) + fract(uPase * .377 + .5)) / 9., b = g + float(i) * 2.4; vec2 o = vec2(cos(b), sin(b)) * q * r; o.y *= uPx.y; vec3 w = pos(v + o) - p; float d2 = dot(w, w); s += max(dot(w, n) - .012 * -p.z * .15 - .008, 0.) / (d2 + .012) * smoothstep(R * R, 0., d2) * .32; } float ao = clamp(1. - s / 9. * 3.2, .12, 1.); c.rgb *= mix(1., ao, c.a); }
  gl_FragColor = vec4(min(c.rgb, vec3(14.)) * k, k); }`;
const FFINAL = `precision highp float; uniform sampler2D a, b1, b2, capa; uniform float uExp, uCapa, uTres, uVin, uDia; uniform vec3 uFondo; varying vec2 v;
vec3 curva(vec3 c){ // revelado suave: las luces fuertes se aclaran sin quemar el color
  c = mat3(.842479, .0423282, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879143) * c; c = clamp((log2(max(c, vec3(1e-8))) + 12.47393) / 16.5, 0., 1.); vec3 a = c * c, b = a * a; c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + .4298 * a + .1191 * c - .00232;
  c = pow(max(c, vec3(0.)), vec3(1.5)); float l = dot(c, vec3(.2126, .7152, .0722)); c = l + (c - l) * mix(1.12, .97, uDia); return clamp(mat3(1.196879, -.0528969, -.0529716, -.0980209, 1.151903, -.0980435, -.0990297, -.0989612, 1.151074) * c, 0., 1.); }
void main(){ vec3 c = uFondo; if (uTres > 0.) { c = texture2D(a, v).rgb + texture2D(b1, v).rgb * .05 + texture2D(b2, v).rgb * .045; c *= uExp * (1. - uVin * dot(v - .5, v - .5)); c = curva(c * 1.55); }
  vec4 t = texture2D(capa, v) * uCapa; c = c * (1. - t.a) + t.rgb; c += (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00583)))) - .5) / 255.; gl_FragColor = vec4(c, 1.); }`;
const FBORRA = `precision highp float; uniform sampler2D a; uniform vec2 d; uniform float corte; varying vec2 v; void main(){ vec3 s = vec3(0.); float w = 0.; for (int i = -6; i <= 6; i++) { float g = exp(-float(i * i) / 14.); vec3 c = texture2D(a, v + d * float(i)).rgb; if (corte > 0.) c = max(c - corte, 0.) * min(1., 5. / (max(c.r, max(c.g, c.b)) + 1e-3)); s += c * g; w += g; } gl_FragColor = vec4(s / w, 1.); }`;

// ---------- geometrías unitarias ----------
const unida = gs => { const p = [], n = [], u = [], ix = []; gs.forEach(g => { const b = p.length / 3; p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); u.push(...g.attributes.uv.array); ix.push(...[...g.index.array].map(i => i + b)); }); const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); r.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); r.setIndex(ix); return r; };
const caja = n => { const g = cajaR(2, 2, 2, .5, n), p = g.attributes.position, q = g.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...['X', 'Y', 'Z'].map(e => Math.sign(p['get' + e](i) - q['get' + e](i) * .5))); return g; };
const techo = () => { const g = new THREE.BufferGeometry(), a = [-.5, -.5, .5], b = [.5, -.5, .5], c = [-.5, -.5, -.5], d = [.5, -.5, -.5], e = [-.5, .5, 0], f = [.5, .5, 0], T = [[a, b, f], [a, f, e], [d, c, e], [d, e, f], [c, a, e], [b, d, f]]; g.setAttribute('position', new THREE.Float32BufferAttribute(T.flat(2), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(36), 2)); g.computeVertexNormals(); g.setIndex([...Array(18).keys()]); return g; };
const mata = () => { const r = azar(5), gs = []; for (let i = 0; i < 9; i++) { const a = r() * 6.28, x = (r() - .5) * .7, z = (r() - .5) * .7, h = .5 + r() * .5, w = .035, dx = Math.cos(a), dz = Math.sin(a), l = (r() - .5) * .7, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x - dx * w, 0, z - dz * w, x + dx * w, 0, z + dz * w, x + dz * l * .4 + dx * w * .7, h * .6, z - dx * l * .4 + dz * w * .7, x + dz * l, h, z - dx * l], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([dz, .5, -dx, dz, .5, -dx, dz, .5, -dx, dz, .5, -dx], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, .6, .5, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); gs.push(g); } return unida(gs); };
const GEO = { caja: () => caja(1), blanda: () => caja(5), cilindro: () => new THREE.CylinderGeometry(.5, .5, 1, 20, 1), palo: () => new THREE.CylinderGeometry(.5, .5, 1, 7, 1), pantalla: () => new THREE.CylinderGeometry(.34, .5, 1, 28, 1, true), campana: () => new THREE.CylinderGeometry(.12, .5, 1, 28, 1, true), esfera: () => new THREE.SphereGeometry(.5, 24, 16), techo, hoja: () => { const a = new THREE.PlaneGeometry(1, 1), b = new THREE.PlaneGeometry(1, 1); b.rotateY(Math.PI / 2); return unida([a, b]); }, mata };
const guijarro = fino => () => { const g = new THREE.IcosahedronGeometry(.5, fino), p = g.attributes.position, h = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5; return s - Math.floor(s); }; for (let i = 0; i < p.count; i++) { const v = ['X', 'Y', 'Z'].map(e => p['get' + e](i)), k = .72 + .5 * h(...v.map(n => Math.round(n * 50))); p.setXYZ(i, ...v.map(n => n * k)); } g.computeVertexNormals(); g.setIndex([...Array(p.count).keys()]); return g; }; GEO.guijarro = guijarro(1); GEO.grano = guijarro(0); GEO.tabla = () => new THREE.BoxGeometry(1, 1, 1); // sin canto redondo: para lo que se ve de lejos
const FAM = { hoja: 'HOJAS', mata: 'VIENTO', caja: 'CAJA', blanda: 'CAJA' };

const giroQ = r => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(typeof r === 'number' ? [0, r, 0] : r || [0, 0, 0]))); return [q.x, q.y, q.z, q.w]; };
const lin = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
/** Dónde está y cuánto mide una pieza en el segundo t (la misma cuenta que hace el sombreador). */
export function estado(p, t) {
  if (t < p.t0 || (p.t1 < 0 ? t >= -p.t1 : t > p.t1 + .15)) return null; const k = limita((t - p.t0) / Math.max(.001, p.dur)), e = 1 - (1 - k) ** 3, c = [...p.c], s = [...p.s]; const m = p.entra;
  if (m === 'sube' || m === 'hiladas') { const a = Math.min(1, m === 'sube' ? e : Math.floor(k * s[1] / .2 + .001) * .2 / s[1]); if (a < .001) return null; c[1] -= s[1] * (1 - a) / 2; s[1] *= a; } else if (m === 'corre_x' || m === 'corre_x_inv') { c[0] += s[0] * (1 - e) / 2 * (m === 'corre_x' ? -1 : 1); s[0] *= e; } else if (m === 'corre_z' || m === 'corre_z_inv') { c[2] += s[2] * (1 - e) / 2 * (m === 'corre_z' ? -1 : 1); s[2] *= e; } else if (m === 'cae') c[1] += (p.extra || 0) * (1 - k * k); return { c, s };
}

export class Foto {
  constructor(obra) {
    this.o = obra; const { R } = motor(); this.R = R; const w = R.domElement.width, h = R.domElement.height; this.w = w; this.h = h;
    const F = THREE.HalfFloatType, rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(a, b, { type: F, depthBuffer: false, ...o });
    this.pas = rt(w, h, { depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) }); this.sum = rt(w, h); this.b1 = [rt(w >> 2, h >> 2), rt(w >> 2, h >> 2)]; this.b2 = [rt(w >> 4, h >> 4), rt(w >> 4, h >> 4)];
    const S = 3072; this.som = new THREE.WebGLRenderTarget(S, S, { depthTexture: new THREE.DepthTexture(S, S, THREE.FloatType) }); this.vols = {}; const vt = () => rt(REJ.n[0] * REJ.n[1], REJ.n[2] * 7); this.volA = vt(); this.volB = vt(); this.volM = vt(); this.fijos = [vt(), vt(), vt()]; this.clave = [null, null, null]; this.uso = 0; for (const v of [this.volA, this.volB, this.volM, ...this.fijos]) v.texture.minFilter = v.texture.magFilter = THREE.LinearFilter;
    this.dat = new Float32Array(MAXC * 12); this.cajas = new THREE.DataTexture(this.dat, 3, MAXC, THREE.RGBAFormat, THREE.FloatType); this.cajas.needsUpdate = true;
    const v3 = () => ({ value: new THREE.Vector3() }), m4 = () => ({ value: new THREE.Matrix4() }), v4 = n => ({ value: Array.from({ length: n }, () => new THREE.Vector4()) });
    this.u = { uCajas: { value: this.cajas }, uVol: { value: null }, uN: { value: 0 }, uSol: v3(), uSolC: v3(), uCenit: v3(), uHoriz: v3(), uNube: v3(), uSueloC: v3(), uBrillo: v3(), uNubes: { value: 0 }, uT: { value: 0 }, uNoche: { value: 0 }, uDia: { value: 0 }, uGi: { value: 1 }, uLamP: v4(16), uLamC: v4(16), uLamD: v4(16), uNL: { value: 0 }, uRuido: { value: ruido(512, 3) }, uCeldas: { value: ruido(512, 9, true) }, uPase: { value: 0 }, uSombra: { value: this.som.depthTexture }, uSolM: m4(), uCam: v3(), uCamV: null, uVP: m4(), uVPi: m4(), uLamK: { value: new Array(8).fill(0) }, uRama: { value: ramita() }, uVuelta: { value: 0 }, uPrevio: { value: null }, uJardin: { value: new THREE.Vector2() }, uLote: { value: new THREE.Vector4() } }; this.u.uCamV = this.u.uCam;
    const mat = (vs, fs, d = {}, o = {}) => new THREE.RawShaderMaterial({ vertexShader: vs, fragmentShader: fs, defines: d, uniforms: { ...this.u, ...(o.uniforms || {}) }, glslVersion: null, ...{ ...o, uniforms: { ...this.u, ...(o.uniforms || {}) } } });
    const con = (s, d) => s.replace('#version 300 es', '#version 300 es\n' + Object.keys(d).map(k => `#define ${k}`).join('\n'));
    const cruda = (vs, fs, d, o = {}) => { const m = mat(con(vs, d).replace('#version 300 es\n', ''), con(fs, d).replace('#version 300 es\n', ''), {}, o); m.glslVersion = THREE.GLSL3; return m; };
    this.esc = new THREE.Scene(); this.escS = new THREE.Scene(); this.escP = new THREE.Scene(); /* primero solo la profundidad: así cada píxel se ilumina una vez */ this.escV = new THREE.Scene(); this.cam = new THREE.Camera();
    const grupos = {}; obra.piezas.forEach(p => { const f = (p.vidrio ? 'V' : '') + (p.forma || 'caja'); (grupos[f] ||= []).push(p); });
    for (const [f, L] of Object.entries(grupos)) {
      const vid = f[0] === 'V', forma = vid ? f.slice(1) : f, b = GEO[forma](), g = new THREE.InstancedBufferGeometry(); g.index = b.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, b.attributes[k]); const n = L.length, A = { iP: 3, iS: 3, iQ: 4, iC: 4, iT: 4, iX: 4 }, D = Object.fromEntries(Object.entries(A).map(([k, m]) => [k, new Float32Array(n * m)]));
      if (['hoja', 'mata', 'grano'].includes(forma)) { L.sort((a, b) => a.t0 - b.t0); (this.nacen ||= []).push([g, L.map(p => p.t0)]); }
      L.forEach((p, i) => { D.iP.set(p.c, i * 3); D.iS.set(p.s, i * 3); D.iQ.set(p.q || giroQ(p.giro), i * 4); D.iC.set([...(p.lin || lin(p.color || "#cccccc")).map(v => v * (p.tono || 1)), MAT[p.mat] || 1], i * 4); D.iT.set([p.t0, p.dur, MODO[p.entra] || 0, p.t1], i * 4); D.iX.set(p.nor ? [p.sem || 0, ...p.nor] : [p.sem || 0, p.r ?? .006, 0, p.extra || 0], i * 4); });
      for (const [k, m] of Object.entries(A)) g.setAttribute(k, new THREE.InstancedBufferAttribute(D[k], m)); g.instanceCount = n; const d = FAM[forma] ? { [FAM[forma]]: 1 } : {}, dos = ['pantalla', 'campana', 'hoja', 'mata'].includes(forma) ? THREE.DoubleSide : THREE.FrontSide;
      const m = new THREE.Mesh(g, vid ? cruda(VERT, FVIDRIO, d, { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }) : cruda(VERT, FRAG, d, { side: dos })); m.frustumCulled = false; (vid ? this.escV : this.esc).add(m);
      if (!vid) { const s = new THREE.Mesh(g, cruda(VERT, FSOMBRA, forma === 'hoja' ? { ...d, PREVIA: 1 } : d, { side: dos, colorWrite: false })); s.frustumCulled = false; this.escP.add(s); }
      if (!vid && forma !== 'mata') { const s = new THREE.Mesh(g, cruda(VERT, FSOMBRA, d, { side: THREE.DoubleSide })); s.frustumCulled = false; this.escS.add(s); }
    }
    this.tierra(cruda); const c = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cruda(VCIELO, FCIELO, {}, { depthWrite: false, depthFunc: THREE.LessEqualDepth })); c.frustumCulled = false; c.renderOrder = 9; this.esc.add(c);
    this.mVol = new THREE.RawShaderMaterial({ vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FVOL.replace('#version 300 es\n', ''), uniforms: this.u, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false });
    const sm = (f, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, ...o });
    this.mSum = sm(FSUMA, { a: { value: this.pas.texture }, z: { value: this.pas.depthTexture }, k: { value: 1 }, uPase: this.u.uPase, uPi: m4(), uPx: { value: new THREE.Vector2() } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    this.mBor = sm(FBORRA, { a: { value: null }, d: { value: new THREE.Vector2() }, corte: { value: 0 } }); this.mMez = sm('uniform sampler2D a, b; uniform float k; varying vec2 v; void main(){ vec4 p = texture2D(a, v), q = texture2D(b, v); gl_FragColor = v.y > 6. / 7. ? (k < .5 ? p : q) : mix(p, q, k); }', { a: { value: null }, b: { value: null }, k: { value: 0 } });
    this.mFin = sm(FFINAL, { a: { value: this.sum.texture }, b1: { value: this.b1[0].texture }, b2: { value: this.b2[0].texture }, capa: { value: null }, uExp: { value: 1 }, uCapa: { value: 0 }, uTres: { value: 1 }, uVin: { value: .35 }, uDia: { value: 0 }, uFondo: { value: new THREE.Vector3() } });
  }
  tierra(cruda) {
    const o = this.o, z = o.terreno, nx = Math.round(z.w * 12), nz = Math.round(z.d * 12), g = new THREE.PlaneGeometry(z.w, z.d, nx, nz); g.rotateX(-Math.PI / 2); g.translate(z.x + z.w / 2, 0, z.z + z.d / 2);
    const px = nx * 2, pz = nz * 2, d = new Float32Array(px * pz * 4); for (let j = 0; j < pz; j++) for (let i = 0; i < px; i++) d.set(o.perfil(z.x + (i + .5) / px * z.w, z.z + (j + .5) / pz * z.d), (j * px + i) * 4); const t = new THREE.DataTexture(d, px, pz, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    const l = c => new THREE.Vector3(...lin(c)), u = this.uT = { uPerfil: { value: t }, uZona: { value: new THREE.Vector4(z.x, z.z, z.w, z.d) }, uExcava: { value: 0 }, uRelleno: { value: 0 }, uTierra: { value: l(o.color.tierra) }, uPasto: { value: l(o.color.pasto) }, uLoteR: { value: new THREE.Vector4(...o.lote) }, uPrado: { value: 0 } };
    const m = new THREE.Mesh(g, cruda(VTIERRA, FTIERRA, {}, { uniforms: u, side: THREE.DoubleSide })), s = new THREE.Mesh(g, cruda(VTIERRA, FSOMBRA.replace('in vec2 vU; ', ''), {}, { uniforms: u, side: THREE.DoubleSide })); m.frustumCulled = s.frustumCulled = false; this.esc.add(m); this.escS.add(s); const sp = new THREE.Mesh(g, cruda(VTIERRA, FSOMBRA.replace('in vec2 vU; ', ''), {}, { uniforms: u, side: THREE.DoubleSide, colorWrite: false })); sp.frustumCulled = false; this.escP.add(sp);
    if (o.piscina) { const p = o.piscina, a = new THREE.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0); a.rotateX(-Math.PI / 2); a.translate((p.x0 + p.x1) / 2, p.agua, (p.z0 + p.z1) / 2); const mx = (p.x0 + p.x1) / 2, w = (p.x1 - p.x0) * .32; this.uA = { uPis: { value: new THREE.Vector4(p.x0, p.z0, p.x1, p.z1) }, uPisP: { value: new THREE.Vector4(p.prof, 0, 0, 0) }, uAgua: { value: l(o.color.agua) }, uFoco: { value: [-1, 0, 1].map(k => new THREE.Vector4(mx + k * w, -.65, p.z0 + .12, 0)) }, uFocoK: { value: 0 } };
      this.agua = new THREE.Mesh(a, cruda('#version 300 es\nprecision highp float; in vec3 position; uniform mat4 uVP; out vec3 vP; void main(){ vP = position; gl_Position = uVP * vec4(position, 1.); }', FAGUA, {}, { uniforms: this.uA })); this.agua.frustumCulled = false; this.esc.add(this.agua); }
  }
  async listo() { await Promise.all([this.esc, this.escS, this.escP, this.escV].map(e => this.R.compileAsync(e, this.cam))); }
  /** Datos del segundo t: luz del día, lámparas y cajas que tapan o rebotan luz. */
  pon(t) {
    const u = this.u, o = this.o, a = o.ambiente(t); for (const [k, v] of [['uSol', a.sol], ['uSolC', a.solC], ['uCenit', a.cenit], ['uHoriz', a.horizonte], ['uNube', a.nube], ['uSueloC', a.suelo], ['uBrillo', a.brillo]]) u[k].value.set(...v); u.uSol.value.normalize(); u.uNubes.value = a.nubes; u.uNoche.value = a.noche; u.uDia.value = this.mFin.uniforms.uDia.value = o.dia(t); u.uT.value = t; for (const [g, T] of this.nacen || []) { let a = 0, b = T.length; while (a < b) { const m = a + b >> 1; if (T[m] <= t + .03) a = m + 1; else b = m; } g.instanceCount = a; } const K = o.encendido(t); u.uLamK.value = K; let n = 0;
    o.lamparas.forEach(l => { const k = K[l.g]; if (k <= 0 || n >= 16) return; u.uLamP.value[n].set(...l.p, l.cono || 0); u.uLamC.value[n].set(...(l.lin ||= lin(l.color)), l.k * k); u.uLamD.value[n].set(...(l.dir || [0, -1, 0]), l.alcance || 7); n++; }); u.uNL.value = n;
    let i = 0; const d = this.dat; for (const p of o.solidos) { if (i >= MAXC) break; const s = estado(p, t); if (!s) continue; const c = p.lin ||= lin(p.color), c2 = p.color2 && (p.lin2 ||= lin(p.color2)), q = c2 ? limita((t - p.tc) / .6) : 0; d.set(s.c, i * 12); d.set(s.s.map(v => v / 2), i * 12 + 4); d.set(c2 ? c.map((v, j) => v + (c2[j] - v) * q) : c, i * 12 + 8); d[i * 12 + 11] = p.emite !== undefined ? K[p.emite] * p.brillo : 0; i++; } u.uN.value = i; this.cajas.needsUpdate = true; this.nCajas = i;
    const T = this.uT, e = o.tierra(t); T.uExcava.value = e.excava; T.uRelleno.value = e.relleno; T.uPrado.value = e.prado; if (this.agua) { this.agua.visible = t > o.piscina.t; this.uA.uFocoK.value = K[o.piscina.g] * .95; }
  }
  /** Rejilla de luz indirecta en el instante k/6; se guarda mientras haga falta. */
  rejilla(k, cuida = -1) {
    const i = this.clave.indexOf(k); if (i >= 0) return this.fijos[i]; const u = this.u; let j = (this.uso + 1) % 3; if (j === cuida) j = (j + 1) % 3; this.uso = j; this.pon(k / 6); let A = this.volA, B = this.volB; for (let v = 0; v < 3; v++) { u.uVuelta.value = v; u.uVol.value = A.texture; const d = v === 2 ? this.fijos[j] : B; pasa(this.mVol, d); [A, B] = [B, A]; } this.clave[j] = k; return this.fijos[j];
  }
  mira(c, jx = 0, jy = 0) {
    const a = this.w / this.h, th = Math.tan(c.fov * Math.PI / 360), tx = a < 1 ? th * Math.max(1, a / .5625) : th * 1.05 * a, ty = tx / a, n = .08, f = 220, P = new THREE.Matrix4(), x = 2 * jx / this.w * tx, y = 2 * jy / this.h * ty; P.makePerspective((-tx + x) * n, (tx + x) * n, (ty + y) * n, (-ty + y) * n, n, f);
    const p = new THREE.Vector3(...c.p), z = p.clone().sub(new THREE.Vector3(...c.m)).normalize(), X = new THREE.Vector3(...(c.arriba || [0, 1, 0])).cross(z).normalize(), Y = z.clone().cross(X), M = new THREE.Matrix4().makeBasis(X, Y, z).setPosition(p), V = M.clone().invert(); return { P, VP: P.clone().multiply(V), p, tx };
  }
  proyecta(c, q) { const { VP } = this.mira(c), v = new THREE.Vector4(...q, 1).applyMatrix4(VP); return [(v.x / v.w + 1) / 2, (1 - v.y / v.w) / 2, v.w]; }
  sombra(t) {
    const s = this.u.uSol.value, c = new THREE.Vector3(0, 2, 1), L = 23, cam = new THREE.OrthographicCamera(-L, L, L, -L, 1, 90); cam.position.copy(c).addScaledVector(s, 45); cam.up.set(0, 1, 0); cam.lookAt(c); cam.updateMatrixWorld(true); cam.updateProjectionMatrix(); const M = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse); this.u.uSolM.value.copy(M); this.u.uVP.value.copy(M); this.R.setRenderTarget(this.som); this.R.clear(); this.R.render(this.escS, this.cam);
  }
  /** Fotografía el segundo t. `capa`: textura de letras; `opaca`: solo se ve la capa. */
  dispara(t, { camara, exposicion, N = 0, obturador = 1 / 60, capa, kCapa = 1, opaca = false }) {
    const R = this.R, u = this.u, f = this.mFin.uniforms; f.capa.value = capa; f.uCapa.value = kCapa; f.uTres.value = opaca ? 0 : 1; if (opaca) { pasa(this.mFin, null); return; }
    const k = Math.floor(t * 6), A = this.rejilla(k), B = this.rejilla(k + 1, this.clave.indexOf(k)), m = this.mMez.uniforms; m.a.value = A.texture; m.b.value = B.texture; m.k.value = t * 6 - k; pasa(this.mMez, this.volM); this.pon(t); if (Math.max(...u.uSolC.value.toArray()) > .005) this.sombra(t); u.uVol.value = this.volM.texture; R.autoClear = false;
    const a = this.mira(camara(t - obturador / 2)), b = this.mira(camara(t + obturador / 2)); let d = 0; for (const q of [[0, 0, 0], [-4, 2, -2], [4, 2, 2], [-3, 1, 3], [2, 5, 0], [0, 1, 7]]) { const p = new THREE.Vector4(...q, 1), x = p.clone().applyMatrix4(a.VP), y = p.clone().applyMatrix4(b.VP); if (x.w > .5 && y.w > .5) d = Math.max(d, Math.min(200, Math.hypot(x.x / x.w - y.x / y.w, (x.y / x.w - y.y / y.w) * this.h / this.w) * this.w / 2)); } const n = 2 * Math.ceil((N || limita(d / 2.2, 10, 24)) / 2); this.n = n; this.d = d;
    R.setRenderTarget(this.sum); R.setClearColor(0, 0); R.clear();
    for (let i = 0; i < n; i++) {
      const q = t + ((i + .5) / n - .5) * obturador, c = this.mira(camara(q), halton(i + 1, 2) - .5, halton(i + 1, 3) - .5); u.uPase.value = i; u.uT.value = q; u.uVP.value.copy(c.VP); u.uVPi.value.copy(c.VP).invert(); u.uCam.value.copy(c.p); R.setRenderTarget(this.pas); R.clear(); R.render(this.escP, this.cam); R.render(this.esc, this.cam); R.render(this.escV, this.cam);
      this.mSum.uniforms.uPi.value.copy(c.P).invert(); this.mSum.uniforms.uPx.value.set(.5 / c.tx, this.w / this.h); this.mSum.uniforms.k.value = 1 / n; pasa(this.mSum, this.sum);
    }
    const bo = (o, d, x, y, corte = 0) => { const q = this.mBor.uniforms; q.a.value = o; q.d.value.set(x, y); q.corte.value = corte; pasa(this.mBor, d); }; const [p1, q1] = this.b1, [p2, q2] = this.b2; bo(this.sum.texture, q1, 4 / this.w, 0, 1.4); bo(q1.texture, p1, 0, 4 / this.h); bo(p1.texture, q2, 16 / this.w, 0); bo(q2.texture, p2, 0, 16 / this.h); f.uExp.value = exposicion(t); pasa(this.mFin, null); R.autoClear = true;
  }
}
