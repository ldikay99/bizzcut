// Formato «varios problemas, una solución»: una sola escena y una sola cámara. Todo lo que cambia de un negocio a otro llega en `c` (pieza.json).
import * as T from 'three';
import { RoomEnvironment } from '../vendor/three/environments/RoomEnvironment.js';
import { pose, azar } from './fisica.js';
import { SITIO, FICHA, MAQUETA, DELANTE, bloques, filaEntra } from './guion.js';
import { crearMaqueta } from './maqueta.js';
import { camino } from './camara.js';
import { lim, mez, suave, sale, pchip } from './curvas.js';
import * as M from './materiales.js';
const W = 1080, H = 1920;

/** Fotogramas de un video ya sacados por cine.mjs: se cargan todos y se muestra el que toca. */
class Secuencia {
  constructor(m, base) { this.m = m; this.base = base; this.i = -1; }
  async cargar() { this.im = await Promise.all(Array.from({ length: this.m.n }, (_, i) => M.img(new URL(`${this.m.carpeta}/f_${String(i + 1).padStart(4, '0')}.jpg`, this.base).href))); this.tex = new T.Texture(this.im[0]); this.tex.colorSpace = T.SRGBColorSpace; return this; }
  pon(t) { const i = lim(Math.floor((t - this.m.a) * 30 + 1e-6), 0, this.im.length - 1); if (i !== this.i) { this.i = i; this.tex.image = this.im[i]; this.tex.needsUpdate = true; } return this.tex; }
}

export async function crearCaidas(ren, c, g, base) {
  const { K, tomas } = g, n = c.objetos.length, col = new T.Color(c.marca.color), lz = c.luz || {};
  const sc = new T.Scene(); sc.background = new T.Color(0); sc.fog = new T.Fog(0x020203, 13, 27);
  const pm = new T.PMREMGenerator(ren); sc.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  const [mc, mb] = M.mesa(c.mesa), tex = await M.hoja(c.hoja, base);
  const mesa = new T.Mesh(new T.PlaneGeometry(40, 48), new T.MeshStandardMaterial({ map: mc, bumpMap: mb, bumpScale: 1.1, roughness: .46, envMapIntensity: .8 })); mesa.rotation.x = -Math.PI / 2; mesa.position.z = -4; mesa.receiveShadow = true; sc.add(mesa);
  const foco = new T.SpotLight(lz.lampara || 0xffc68a, 1, 34, .66, .9, 2); foco.castShadow = true; foco.shadow.mapSize.set(2048, 2048); foco.shadow.radius = 3; foco.shadow.bias = -.0005; foco.shadow.camera.near = 3; sc.add(foco, foco.target); foco.target.position.set(.1, 0, .3);
  const contra = new T.DirectionalLight(lz.contra || 0x6f97dc, 1); contra.position.set(6, 5, -7); sc.add(contra);

  // hoja grande: cada golpe levanta una onda y hace temblar las esquinas. Encima, sus mismas líneas: se encienden con el bloque del final
  const PW = 7.5, PH = PW * M.HOJA[1] / M.HOJA[0], pg = new T.PlaneGeometry(PW, PH, 84, 60), hb0 = pg.attributes.position.array.slice();
  const papel = new T.Mesh(pg, new T.MeshStandardMaterial({ map: tex.papel, roughness: .92, side: T.DoubleSide, color: 0xf3ead9 })); papel.castShadow = papel.receiveShadow = true; papel.rotation.x = -Math.PI / 2; const pp = new T.Group(); pp.add(papel); pp.rotation.y = .10; pp.position.set(.05, 0, .32); sc.add(pp);
  const brillo = new T.Mesh(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, uniforms: { m: { value: tex.lineas }, c: { value: col }, r: { value: 0 }, f: { value: 0 }, o: { value: c.maqueta ? new T.Vector2(-1.35, -2.4) : new T.Vector2(0, -.4) } }, vertexShader: 'varying vec2 v;varying vec2 w;void main(){v=uv;w=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v,w;uniform sampler2D m;uniform vec3 c;uniform float r,f;uniform vec2 o;void main(){float d=length(w-o),k=smoothstep(r,r-1.1,d),u=exp(-pow((d-r+.3)*3.,2.));float l=texture2D(m,v).r;gl_FragColor=vec4((c*2.1+.06)*l*(k*.95+u*1.6)*f+c*.05*k*f,min(.94,l*k*1.3));}' })); brillo.rotation.x = -Math.PI / 2; pp.add(brillo);

  // hoja pequeña que viaja de un objeto a otro
  const HW = 1.02, HH = HW * M.HOJA[1] / M.HOJA[0], hg = new T.PlaneGeometry(HW, HH, 26, 20), hb = hg.attributes.position.array.slice();
  const hoja = new T.Mesh(hg, new T.MeshStandardMaterial({ map: tex.papel, roughness: .85, side: T.DoubleSide, color: 0xfff6e6, emissive: 0xffffff, emissiveMap: tex.papel, emissiveIntensity: .20 })); hoja.castShadow = hoja.receiveShadow = true; hoja.rotation.order = 'YXZ'; sc.add(hoja);
  const lap = M.lapiz(c.mesa?.color_lapiz), hayLapiz = c.mesa?.lapiz !== false; if (hayLapiz) sc.add(lap.h);

  const { b: sim, golpes } = bloques(c, K), def = [...c.objetos, { dibujo: c.marca.logo, color: c.marca.color, fondo: c.marca.fondo_logo, material: c.marca.material, lleno: c.marca.logo_lleno }];
  const bl = await Promise.all(sim.map(async (s, k) => { const o = await M.bloque(def[k], base); sc.add(o.g); return { ...s, ...o }; }));

  const maqueta = c.maqueta ? await crearMaqueta(c, base, sc, mc, K, [DELANTE.x, DELANTE.z]) : null, frente = new T.DirectionalLight(0x5f86c8, 0); frente.position.set(3, 4, 9); if (maqueta) sc.add(frente);

  // ---------- cámara ----------
  const cam = new T.PerspectiveCamera(34, W / H, .1, 80), donde = camino(K, !!maqueta), v3 = new T.Vector3(), der = new T.Vector3(), arr = new T.Vector3();
  const sacudida = t => { let y = 0, r = 0, x = 0; for (const o of golpes) { const a = t - o.t; if (a <= 0 || a > 1) continue; const e = o.f * Math.exp(-a * 11), s = Math.sign(o.x) || 1; y -= .085 * e * Math.sin(a * 46); r += .010 * e * Math.sin(a * 39 + 1) * s; x += .03 * e * Math.sin(a * 53) * s; } return [x, y, r]; };
  const enPantalla = t => suave((t - K.dentro + .30) / .30) * (1 - suave((t - K.fuera) / .12));
  function camara(t, j) {
    const p = donde(t), [sx, sy, sr] = sacudida(t); cam.position.set(p[0] + sx, p[1] + sy, p[2]); v3.set(p[3] + sx * .6, p[4] + sy * .6, p[5]);
    der.subVectors(v3, cam.position).normalize(); const pi = suave((-der.y - .94) / .05); cam.up.set(0, 1 - pi, -pi);   // mirando casi en picado, «arriba» pasa a ser el fondo de la mesa: si no, la cámara gira sola
    cam.lookAt(v3); cam.updateMatrixWorld(); der.setFromMatrixColumn(cam.matrixWorld, 0); arr.setFromMatrixColumn(cam.matrixWorld, 1);
    const ap = (t < K.baja - .25 ? .045 : mez(.045, .062, suave((t - K.baja + .25) / .5))) * (1 - .97 * enPantalla(t)); cam.position.addScaledVector(der, j.lx * ap).addScaledVector(arr, j.ly * ap); cam.lookAt(v3); cam.rotateZ(p[6] + sr);
    cam.setViewOffset(W, H, j.px, j.py, W, H); cam.updateMatrixWorld(true);
  }

  // ---------- línea de luz: nace bajo el último objeto y dibuja el borde de la pantalla ----------
  const { w: fw, h: fh, z: fz } = FICHA, S = new T.Vector3(SITIO[n - 1][0], .03, SITIO[n - 1][1]), R = .12, borde = [], esq = [[-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, -Math.PI / 2], [1, 1, 0]];   // desde abajo a la izquierda, en el sentido del reloj
  const B0 = new T.Vector3(-fw / 2, .03, fz + fh / 2 - R - .02); borde.push(B0);
  for (const [i, [sx, sz]] of [[-1, -1], [1, -1], [1, 1], [-1, 1]].entries()) { const cx = sx * (fw / 2 - R), cz = fz + sz * (fh / 2 - R), a0 = [Math.PI, -Math.PI / 2, 0, Math.PI / 2][i]; for (let q = 0; q <= 4; q++) { const a = a0 + q / 4 * Math.PI / 2; borde.push(new T.Vector3(cx + Math.cos(a) * R, .03, cz + Math.sin(a) * R)); } }
  borde.push(B0.clone().add(new T.Vector3(0, 0, .02)));
  const curva = new T.CatmullRomCurve3([S, S.clone().add(new T.Vector3(.02, 0, -1.0)), S.clone().lerp(B0, .5).add(new T.Vector3(.4, 0, .3)), B0.clone().add(new T.Vector3(0, 0, .9)), ...borde], false, 'centripetal'); curva.arcLengthDivisions = 1200;
  const NT = 640, tubo = new T.TubeGeometry(curva, NT, .0125, 6); let sB = 0; for (let i = 0; i <= 1000; i++) if (curva.getPointAt(i / 1000).distanceTo(B0) < .03) { sB = i / 1000; break; }
  const claro = col.clone().lerp(new T.Color(1, 1, 1), .55), lin = new T.Mesh(tubo, new T.MeshBasicMaterial({ color: claro, toneMapped: false })); sc.add(lin);
  const ancho = .5, pos = [], uvs = [], idx = []; for (let i = 0; i <= NT; i++) { const p = curva.getPointAt(i / NT), q = curva.getTangentAt(i / NT), l = Math.hypot(q.x, q.z) || 1, nx = -q.z / l, nz = q.x / l; for (const s of [-1, 1]) { pos.push(p.x + nx * ancho * s, .024, p.z + nz * ancho * s); uvs.push(i / NT, (s + 1) / 2); } if (i < NT) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); cg.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); cg.setIndex(idx);
  const halo = new T.Mesh(cg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false, uniforms: { h: { value: 0 }, c: { value: 0 }, o: { value: 1 }, k: { value: col.clone() } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform float h,c,o;uniform vec3 k;void main(){float d=abs(v.y-.5)*2.,g=exp(-d*d*22.)*.42+exp(-d*7.)*.35;g*=smoothstep(c-.02,c+.02,v.x)*smoothstep(h+.02,h-.02,v.x)*smoothstep(1.,.8,d);gl_FragColor=vec4(k*g*o,1.);}' })); sc.add(halo);
  // el borde brilla por distancia, no por una cinta: en las esquinas una cinta se abre en abanico
  const M2 = .55, marco = new T.Mesh(new T.PlaneGeometry(fw + M2 * 2, fh + M2 * 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, uniforms: { h: { value: 0 }, o: { value: 1 }, k: { value: col.clone() } }, vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 p;uniform float h,o;uniform vec3 k;const vec2 m=vec2(${(fw / 2).toFixed(4)},${(fh / 2).toFixed(4)});
void main(){vec2 q=abs(p)-m+${R.toFixed(3)};float d=abs(length(max(q,0.))+min(max(q.x,q.y),0.)-${R.toFixed(3)})/.5,g=exp(-d*d*22.)*.42+exp(-d*7.)*.35,L=4.*(m.x+m.y);vec2 e=m-abs(p);
float s=e.x<e.y?(p.x<0.?p.y+m.y:2.*m.y+2.*m.x+m.y-p.y):(p.y>0.?2.*m.y+p.x+m.x:4.*m.y+2.*m.x+m.x-p.x);g*=smoothstep(h+.01,h-.03,s/L)*smoothstep(1.,.8,d);gl_FragColor=vec4(k*g*o,1.);}` })); marco.rotation.x = -Math.PI / 2; marco.position.set(0, .026, fz); sc.add(marco);
  const focos = [0, 1, 2, 3, 4].map(() => { const l = new T.PointLight(col.clone().lerp(new T.Color(1, 1, 1), .25), 0, 6, 1.6); sc.add(l); return l; });

  // ---------- la pantalla: muestra las tomas; una empuja a la siguiente hacia arriba ----------
  for (const m of tomas) {
    if (m.lista) m.lista._t = m.lista.filas.map((_, j) => filaEntra(m, m.i, j));
    if (m.carpeta) m.sec = await new Secuencia(m, base).cargar(); else if (m.imagen) { const im = await M.img(new URL(m.imagen, base).href); m.tex = new T.Texture(im); m.tex.colorSpace = T.SRGBColorSpace; m.tex.anisotropy = 16; m.tex.needsUpdate = true; m.ra = im.naturalWidth / im.naturalHeight; } else if (m.lista) { M.lista(m.lista, c.marca, -9); m.tex = M.tex(m.lista._c); m.ra = 9 / 16; }
    if (m.sec) m.ra = m.sec.im[0].naturalWidth / m.sec.im[0].naturalHeight;
  }
  const mp = new T.ShaderMaterial({ transparent: true, toneMapped: false, uniforms: { a: { value: null }, b: { value: null }, za: { value: new T.Vector4(1, 1, 0, 0) }, zb: { value: new T.Vector4(1, 1, 0, 0) }, s: { value: 0 }, l: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 v;uniform sampler2D a,b;uniform vec4 za,zb;uniform float s,l;
void main(){vec2 p=v;float y=p.y-s;vec3 c=y>=0.?texture2D(a,(vec2(p.x,y)-.5)*za.xy+.5+za.zw).rgb:texture2D(b,(vec2(p.x,y+1.)-.5)*zb.xy+.5+zb.zw).rgb;c*=1.-.35*s*step(0.,y)*(1.-smoothstep(0.,.25,y));
vec2 q=abs(p-.5)*vec2(1.,1.77778)-vec2(.5-.06,.88889-.06);float m=1.-smoothstep(.056,.062,length(max(q,0.))+min(max(q.x,q.y),0.));gl_FragColor=vec4(c*l,m);}` });
  const pant = new T.Mesh(new T.PlaneGeometry(fw, fh), mp); pant.rotation.x = -Math.PI / 2; pant.position.set(0, .035, fz); sc.add(pant); let pintada = '';
  const encuadre = (m, t, out) => { const s = lim((t - m.a) / (m.b - m.a)), f = m.foco || (m.lista ? [[.5, .5, 1], [.5, .5, 1.035]] : [[.5, .5, 1], [.5, .5, 1.06]]), q = suave(s) * .5 + s * .5, z = mez(f[0][2], f[1][2], q), ra = 9 / 16, ex = (m.ra > ra ? ra / m.ra : 1) / z, ey = (m.ra > ra ? 1 : m.ra / ra) / z, lx = (1 - ex) / 2, ly = (1 - ey) / 2; out.set(ex, ey, lim(mez(f[0][0], f[1][0], q) - .5, -lx, lx), lim(.5 - mez(f[0][1], f[1][1], q), -ly, ly)); };
  const textura = (m, t) => m.sec ? m.sec.pon(t) : m.tex;
  function pantalla(t) {
    const v = suave((t - K.enciende + .06) / .16) * (1 - suave((t - K.fuera - .30) / .22)); pant.visible = v > .001 && tomas.length > 0; if (!pant.visible) return;
    let i = tomas.findIndex(m => t < m.b); if (i < 0) i = tomas.length - 1; const m = tomas[i], k = i ? 1 - Math.pow(1 - lim((t - m.a) / .36), 4) : 1, A = k < 1 ? tomas[i - 1] : m, B = m;
    mp.uniforms.a.value = textura(A, t); encuadre(A, t, mp.uniforms.za.value); mp.uniforms.b.value = textura(B, t); encuadre(B, t, mp.uniforms.zb.value); mp.uniforms.s.value = k < 1 ? k : 0; mp.uniforms.l.value = v * (1 + .5 * Math.exp(-Math.max(0, t - K.enciende) * 14));
  }
  /** Una vez por fotograma: redibuja las listas que estén entrando (no hace falta en cada instante). */
  function porFotograma(t) { for (const m of tomas) if (m.lista && t > m.a - .1 && t < m.b + .4) { const s = m.i + ':' + Math.min(t, Math.max(...m.lista._t) + 2.5).toFixed(3); if (s !== pintada) { pintada = s; M.lista(m.lista, c.marca, t); m.tex.needsUpdate = true; } } }

  // ---------- hoja que viaja ----------
  const P = K.paradas, junto = k => { const [x, z] = SITIO[k], s = Math.sign(x); return [x - s * .06, z + 1.13, -s * .10]; }, hk = [[K.baja, SITIO[0][0], .02, SITIO[0][1], .05]];
  P.forEach((t, k) => { const [x, z, r] = junto(k); hk.push([t - .02, x, .03, z, r], [k < n - 1 ? K.salidas[k] - .05 : 1e3, x, .03, z, r]); });

  function actualizar(t, j) {
    const vuelta = t >= K.vuelve - .02, on = t < K.lampara ? 1 : vuelta ? 1 - Math.exp(-Math.max(0, t - K.vuelve) / .05) : Math.exp(-(t - K.lampara) / .035), amb = t < K.lampara ? 1 : vuelta ? mez(.42, 1, on) : mez(.42, 1, Math.exp(-(t - K.lampara) / .10)), cerca = vuelta ? .35 : suave((t - K.baja) / .5);
    foco.intensity = mez(560, 470, cerca) * on * (lz.fuerza || 1); foco.position.set(-3.4 + j.sx * .42, 8.6, -2.0 + j.sy * .42); contra.intensity = .30 * amb; sc.environmentIntensity = mez(.20, .17, cerca) * amb;
    if (maqueta) {      // la lámpara baja para que mande la luz del resultado
      maqueta(t); const q = t - K.unico, on2 = suave((t - K.luces) / .8), baja = q > 0 ? 1 - .58 * suave((q - .02) / .40) - .30 * suave((q - .83) / .9) : 1; foco.intensity *= baja; frente.intensity = .16 * on2; contra.intensity *= mez(1, 1.5, on2); sc.environmentIntensity *= mez(1, .6, on2);
    }
    bl.forEach((b, k) => {
      const s = t - b.t0 + b.sim.toque; b.g.visible = s > 0 && (b.solo || t < K.fuera - .2); if (!b.g.visible) return; const p = pose(b.sim, s); b.g.position.set(...p.p); b.g.quaternion.set(...p.q); b.g.position.y += .002; const m = b.cara.material; m.clearcoat = 0;
      if (b.solo) { const l = suave((t - b.t0) / .35); m.emissiveIntensity = (.50 + .42 * l + .06 * Math.sin((t - b.t0) * 2.2) * l) * Math.max(on, .3); m.color.setScalar(.22); m.specularIntensity = .1; m.envMapIntensity = .4; return; }
      const des = lim((t - P[k] + .06) / .10), pico = des * Math.exp(-Math.max(0, t - P[k]) * 5), ap = t < K.apaga[k] ? 1 : Math.exp(-(t - K.apaga[k]) / .022);
      m.emissiveIntensity = (mez(.50, .80, cerca) + des * .10 + pico * .06) * ap; m.color.setScalar(mez(.30, .05, cerca)); m.specularIntensity = mez(.08, .12, cerca); m.envMapIntensity = mez(.6, .2, cerca);
    });
    // papel
    const a = pg.attributes.position.array, act = golpes.filter(q => t > q.t && t - q.t < 1.1), co = Math.cos(.10), si = Math.sin(.10); let tem = 0; for (const q of act) { const e = t - q.t; tem += q.f * Math.exp(-e * 5.5) * Math.sin(e * 27); }
    for (let i = 0; i < a.length; i += 3) {
      const x = hb0[i], y = hb0[i + 1], u = x / PW * 2, v = y / PH * 2, e = Math.max(0, Math.abs(u) - .70) / .30 * Math.max(0, Math.abs(v) - .4) / .6; let z = .012 + e * e * .40 * (1 + tem * .55) + Math.sin(u * 5 + v * 2) * .004; const wx = x * co - y * si + .05, wz = -x * si - y * co + .32;
      for (const o of act) { const q = t - o.t, d = Math.hypot(wx - o.x, wz - o.z), r = d - .62 - q * 7.5; z += o.f * .15 * Math.exp(-q * 4.2) * Math.exp(-r * r * 5) * lim((d - .78) / .5) * (.35 + .65 * Math.abs(u)); } a[i + 2] = z;
    }
    pg.attributes.position.needsUpdate = true; pg.computeVertexNormals();
    const br = t - K.unico; brillo.visible = br > 0; if (br > 0) { brillo.material.uniforms.r.value = sale(br / 1.1, 2) * 8; brillo.material.uniforms.f.value = (1 - .10 * Math.sin(br * 2.2)) * (maqueta ? mez(1, .34, suave((br - .98) / 1.3)) : 1); }
    // lápiz: cada golpe lo levanta y lo hace rodar un poco
    if (hayLapiz) {
      let ly = .056, lx = .78, lz2 = 4.10, lg = -1.27, lr = 0, li = 0;
      for (const o of golpes) { if (!o.pri || t < o.t) continue; const k = o.k % 4, q = t - o.t, d = .24 + .10 * o.f, h = .16 * o.f * (k === 3 ? 1.35 : 1), s = q / d; if (s < 1) { ly += h * 4 * s * (1 - s); li += .10 * o.f * Math.sin(Math.PI * s) * (k % 2 ? 1 : -1); } else { const s2 = (q - d) / (d * .5); if (s2 < 1) ly += h * .22 * 4 * s2 * (1 - s2); } const av = sale(q / .55, 3); lg += [.05, -.07, .06, -.12][k] * av; lr += [.5, .7, .6, 1.5][k] * av; lx += [.02, .03, .02, .07][k] * av; lz2 += [.01, .02, .01, .05][k] * av; }
      lap.h.position.set(lx, ly, lz2); lap.h.rotation.set(li, lg, 0, 'YXZ'); lap.g.rotation.z = 0; lap.g.rotation.y = lr;
    }
    hoja.visible = t > K.baja + .02 && t < K.fuera - .2; if (hoja.visible) {
      const h = pchip(hk, t), h2 = pchip(hk, t + .01), k = P.findIndex((p, i) => i < n - 1 && t > K.salidas[i] - .05 && t < P[i + 1] - .02), s = k < 0 ? 0 : (t - K.salidas[k] + .05) / (P[k + 1] - K.salidas[k] + .03), v = Math.sin(Math.PI * s), vx = (h2[0] - h[0]) / .01;
      hoja.position.set(h[0], h[1] + v * 1.15 * (1 - .25 * s), h[2]); hoja.rotation.set(-Math.PI / 2 + v * .38 * (s < .55 ? 1 : -.4), h[3] - vx * .035 * v, -vx * .062 * v);
      const cu = v * .34, a2 = hg.attributes.position.array; for (let i = 0; i < a2.length; i += 3) { const x = hb[i], y = hb[i + 1]; a2[i + 2] = cu * x * x * (1 + .5 * Math.sin(s * 9)) - cu * .5 * y * y + v * .035 * Math.sin(x * 6 + s * 16) + .05 * x * y * v; } hg.attributes.position.needsUpdate = true; hg.computeVertexNormals();
    }
    // línea
    const hd = lim((t - K.linea) / (K.enciende - .02 - K.linea)), cab = mez(.55 * hd + .45 * hd * hd, suave(hd), .5), cola = sB * suave((t - K.linea - .25) / (K.enciende - K.linea - .25)), op = 1 - suave((t - K.fuera - .30) / .22);
    lin.visible = halo.visible = t > K.linea && op > 0; const i0 = Math.floor(cola * NT), i1 = Math.ceil(cab * NT); tubo.setDrawRange(i0 * 36, Math.max(0, i1 - i0) * 36); const lados = (cab - sB) / (1 - sB); marco.visible = lin.visible && lados > 0; marco.material.uniforms.h.value = lados * 1.05; marco.material.uniforms.o.value = op * (1 - .8 * enPantalla(t)); halo.material.uniforms.h.value = Math.min(cab, sB) + (lados > 0 ? .012 : .02); halo.material.uniforms.c.value = cola - .02; halo.material.uniforms.o.value = op * (1 - .8 * enPantalla(t)); lin.material.color.copy(claro).multiplyScalar(op);
    focos.forEach((l, i) => { const q = mez(cola, cab, 1 - i * .24); l.position.copy(curva.getPointAt(lim(q))); l.position.y = 1.0; l.intensity = lin.visible ? (1.15 + 1.2 * suave((t - K.enciende) / .2)) * op * sale((t - K.linea) / .08, 2) : 0; });
    pantalla(t); camara(t, j);
  }
  // cuánto se mueve la imagen (px) mientras el obturador está abierto: decide cuántos instantes hay que promediar
  const J0 = { lx: 0, ly: 0, sx: 0, sy: 0, px: 0, py: 0 }, cuatro = [-.6, .6].flatMap(x => [-.6, .6].map(y => [x, y])), fijos = [[0, 0, .3], [-1.6, 0, 2], [1.6, 0, -2], [-1, 0, fz - 1.7], [1, 0, fz + 1.7], [0, 0, fz]];
  const puntos = t => { camara(Math.max(0, t), J0); const r = [], pon = v => { v.project(cam); r.push([v.x * W / 2, v.y * H / 2, v.z < 1 && Math.abs(v.x) < 1.25 && Math.abs(v.y) < 1.2]); }; bl.forEach(b => { const s = t - b.t0 + b.sim.toque, p = pose(b.sim, s), q = new T.Quaternion(...p.q), o = new T.Vector3(...p.p); for (const [x, y] of cuatro) pon(new T.Vector3(x, y, .2).applyQuaternion(q).add(o)); }); const h = pchip(hk, t); pon(new T.Vector3(h[0], h[1], h[2])); fijos.forEach(f => pon(new T.Vector3(...f))); if (maqueta && t > K.sube) pon(new T.Vector3(MAQUETA.x, MAQUETA.alto * lim((t - K.sube) / .6), MAQUETA.z + 1)); return r; };
  const recorrido = (t0, t1) => { const a = puntos(t0), b = puntos(t1); let m = Math.max(0, ...a.map((p, i) => p[2] || b[i][2] ? Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) : 0)); for (const x of tomas) if (x.i && t1 > x.a && t0 < x.a + .36) { const f = t => 1 - Math.pow(1 - lim((t - x.a) / .36), 4); m = Math.max(m, (f(t1) - f(t0)) * H); } return m; };
  return { sc, cam, actualizar, porFotograma, recorrido, enPantalla };
}
