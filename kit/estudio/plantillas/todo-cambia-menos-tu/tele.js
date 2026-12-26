// Último paso: une fondo, 3D y texto, y los pasa por el televisor viejo (líneas, franja que baja, grano, viñeta, colores corridos, destello y apagado).
import * as THREE from 'three';
const FRAG = `
precision highp float; varying vec2 v; uniform sampler2D F, D, X; uniform vec2 px; uniform float t, tele, croma, cromaX, destello, vin, banda, apaga, punto, son3; uniform vec3 cDest;
float az(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 aS(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 capa(vec2 u) {
  vec3 c = texture2D(F, u).rgb;
  if (son3 > .5) { vec4 d = texture2D(D, u); float a = clamp(d.a, 0., 1.); vec3 e = a > .001 ? aS(d.rgb / a) : vec3(0.); c = c * (1. - a) + e * a; }
  return c; }
vec3 todo(vec2 u, float k) { vec4 x = texture2D(X, u); vec3 c = capa(u); return c * (1. - x.a) + x.rgb; }
void main() {
  vec2 u = v, c = u - .5; float r2 = dot(c * vec2(px.x / px.y < 1. ? 1. : 1., 1.), c), fuera = 0.;
  if (tele > .5) u = .5 + c * (1. + .012 * r2);
  float linea = 0.;
  if (apaga > 0.) { // se aplasta hasta quedar en una raya, y la raya en un punto
    float sy = max(pow(1. - min(apaga / .55, 1.), 2.2), .0016), q = clamp((apaga - .55) / .45, 0., 1.), sx = mix(.92, .004, q * q * (3. - 2. * q));
    vec2 w = c / vec2(apaga > .5 ? sx : 1., sy); fuera = step(.5, abs(w.y)); u = .5 + w * vec2(1., 1.);
    float an = apaga > .5 ? sx * .5 : .5, gr = max(sy * .5, 1.6 / px.y); linea = apaga > .42 ? smoothstep(.42, .55, apaga) * exp(-pow(max(abs(c.y) - gr * .4, 0.) / gr, 2.)) * (1. - smoothstep(an * .86, an, abs(c.x))) : 0.;
    if (apaga > .52) fuera = 1.; }
  float k = croma * (1. + 3. * r2) / px.x; vec3 o;
  if (k > 1e-5) o = vec3(todo(u + vec2(k, 0.), 0.).r, todo(u, 0.).g, todo(u - vec2(k, 0.), 0.).b); else o = todo(u, 0.);
  if (apaga > 0.) o *= 1. + 1.6 * smoothstep(0., .5, apaga);
  o *= 1. - fuera; o = mix(o, vec3(.93, .9, .82), linea);
  o = mix(o, cDest, destello);
  if (tele > 0.) {
    float y = v.y * px.y; o = o * (1. - tele * .030) + tele * vec3(.024, .017, .026) * (1. - destello);
    float fi = .5 + .5 * sin(v.y * 540. * 6.2832 * (px.y > px.x ? 1.15 : .72)); o *= 1. - tele * .10 * fi;
    float by = abs((1. - v.y) - banda) * px.y / (px.y > px.x ? 1920. : 1080.) * 1080.; o += tele * vec3(.205, .2, .215) * exp(-pow(by / 15., 2.)) * (.75 + .25 * (1. - destello)) + tele * .035 * exp(-pow(by / 60., 2.));
    float g = az(floor(v * px / max(1., px.x / 900.)) + fract(t * 7.13) * 91.7) - .5; o += tele * g * .05;
    float vi = 1. - vin * smoothstep(.18, .62, length(c * vec2(px.x > px.y ? 1.02 : .92, px.x > px.y ? .92 : .86))); o *= vi;
  } else { float g = az(floor(v * px) + fract(t * 3.1) * 37.) - .5; o += g * .008; }
  gl_FragColor = vec4(o, 1.); }`;
export function haceTele(R) {
  const u = { F: { value: null }, D: { value: null }, X: { value: null }, px: { value: new THREE.Vector2() }, t: { value: 0 }, tele: { value: 1 }, croma: { value: 0 }, cromaX: { value: 0 }, destello: { value: 0 }, vin: { value: .5 }, banda: { value: 0 }, apaga: { value: 0 }, punto: { value: 0 }, son3: { value: 0 }, cDest: { value: new THREE.Vector3(.93, .9, .8) } };
  const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FRAG, depthTest: false, depthWrite: false }), s = new THREE.Scene(), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
  return o => { for (const k in o) if (k === 'px') u.px.value.set(...o.px); else if (k === 'cDest') u.cDest.value.set(...o.cDest); else u[k].value = o[k]; R.setRenderTarget(null); R.setClearColor(0, 1); R.render(s, c); };
}
