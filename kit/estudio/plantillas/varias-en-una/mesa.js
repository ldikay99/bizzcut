// Primera parte: los bloques caen sobre la mesa, la cámara se detiene en cada uno, se va la luz y del último sale la línea que lleva a la solución.
import { THREE as T, textura, tinta, motor, acomoda, aPixel, QUIETO } from './motor.js';
import { simular, colocar, pose } from './fisica.js';
import { SITIOS, CAIDAS, FOV, recorrido, acomodo } from './camara.js';
import { bloque, cara, lapiz, papel, plato, sacude, PAPEL } from './materiales.js';
import { lim, mez, suave, sale, pasa } from './curvas.js';

export async function crearMesa({ D, F, K, mad, amb, hoja, acento }, trazo) {
  const P = plato(mad, amb), { sc, foco, contra } = P, n = K.n, S = SITIOS[n]; foco.target.position.set(.1, 0, .3);
  const caras = await Promise.all(D.cosas.map(cara)), bl = D.cosas.map((c, k) => { const b = bloque(textura(caras[k]), c.vidrio); b.sim = colocar(simular(CAIDAS[n][k][0], 1.9, CAIDAS[n][k][1]), ...S[k]); sc.add(b.g); return b; });
  // los golpes salen de la propia caída: [segundo, x, z, fuerza, bloque, ¿es el primero?]
  const golpes = bl.flatMap((b, k) => b.sim.golpes.filter(g => g[1] > 1.4).map(g => { const p = pose(b.sim, g[0]).p; return [K.golpes[k] + g[0] - b.sim.toque, p[0], p[2], (k === n - 1 ? 1.25 : .82) * lim(g[1] / 22, .06, 1), k, Math.abs(g[0] - b.sim.toque) < .01]; })).sort((a, b) => a[0] - b[0]);
  const mPapel = o => new T.MeshStandardMaterial({ map: hoja, roughness: .92, side: T.DoubleSide, color: 0xf3ead9, ...o }), grande = papel(7.5, 7.5 * PAPEL.h / PAPEL.w, mPapel(), [.05, .32, .1], golpes); sc.add(grande.gr);
  // la hojita que pasa de un bloque a otro: el mismo trabajo, repetido en cada sitio
  const HW = 1.02, HH = HW * PAPEL.h / PAPEL.w, hg = new T.PlaneGeometry(HW, HH, 26, 20), hbase = hg.attributes.position.array.slice(), hojita = new T.Mesh(hg, mPapel({ roughness: .85, color: 0xfff6e6, emissive: 0xffffff, emissiveMap: hoja, emissiveIntensity: .2 })); hojita.castShadow = hojita.receiveShadow = true; hojita.rotation.order = 'YXZ'; sc.add(hojita);
  const lap = lapiz(D.mesa?.lapiz); sc.add(lap.h); const enc = recorrido(K), pr = K.paradas;
  const cam = new T.PerspectiveCamera(FOV, 1080 / 1920, .1, 80), v3 = new T.Vector3(), der = new T.Vector3(), arr = new T.Vector3();
  function camara(t, j) {
    const c = enc(t), [sx, sy, sr] = sacude(golpes, t); cam.position.set(c[0] + sx, c[1] + sy, c[2]); v3.set(c[3] + sx * .6, c[4] + sy * .6, c[5]); cam.up.set(0, 1, 0); cam.lookAt(v3); cam.updateMatrixWorld(); der.setFromMatrixColumn(cam.matrixWorld, 0); arr.setFromMatrixColumn(cam.matrixWorld, 1);
    const ap = mez(.045, .062, suave((t - K.baja + .25) / .5)) * (1 - suave((t - K.linea + .05) / .4)); cam.position.addScaledVector(der, j.lx * ap).addScaledVector(arr, j.ly * ap); cam.lookAt(v3); cam.rotateZ(c[6] + sr); acomoda(cam, acomodo(F, K, t), j);
  }
  // ---------- la línea: nace bajo el último bloque y acaba justo donde se empieza a dibujar la solución ----------
  camara(K.dibuja, QUIETO); const { W, H } = motor(), suelo = ([x, y]) => { const o = new T.Vector3(x / W * 2 - 1, 1 - y / H * 2, .5).unproject(cam).sub(cam.position); return cam.position.clone().addScaledVector(o, (.03 - cam.position.y) / o.y); };
  const A = suelo(trazo[0]), B = suelo(trazo[1]), AB = A.clone().sub(B), ul = S[n - 1], S0 = new T.Vector3(ul[0], .03, ul[1]), curva = new T.CatmullRomCurve3([S0, S0.clone().add(new T.Vector3(.02, 0, -1)), S0.clone().lerp(B, .55).add(new T.Vector3(.55, 0, .1)), B.clone().addScaledVector(AB, -.42), B, B.clone().addScaledVector(AB, .33), B.clone().addScaledVector(AB, .66), A], false, 'centripetal');
  const NT = 420, tubo = new T.TubeGeometry(curva, NT, .0115, 6); let sB = 0; for (let i = 0, m = 1e9; i <= 1000; i++) { const d = curva.getPointAt(i / 1000).distanceTo(B); if (d < m) { m = d; sB = i / 1000; } }
  const lin = new T.Mesh(tubo, new T.MeshBasicMaterial({ color: tinta(acento.nucleo), toneMapped: false })); lin.frustumCulled = false; sc.add(lin); const pos = [], uvs = [], idx = [], ANCHO = .55; for (let i = 0; i <= NT; i++) { const p = curva.getPointAt(i / NT), q = curva.getTangentAt(i / NT); for (const s of [-1, 1]) { pos.push(p.x - q.z * ANCHO * s, .024, p.z + q.x * ANCHO * s); uvs.push(i / NT, (s + 1) / 2); } if (i < NT) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); cg.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); cg.setIndex(idx);
  const halo = new T.Mesh(cg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false, uniforms: { h: { value: 0 }, c: { value: 0 }, k: { value: tinta(acento.halo) } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform float h,c;uniform vec3 k;void main(){float d=abs(v.y-.5)*2.,g=exp(-d*d*22.)*.42+exp(-d*7.)*.35;g*=smoothstep(c-.035,c+.030,v.x)*smoothstep(h+.035,h-.030,v.x)*smoothstep(1.,.8,d);gl_FragColor=vec4(k*g,1.);}' })); halo.frustumCulled = false; sc.add(halo);
  const claro = D.mesa?.material === 'roble' ? .5 : 1, bombillas = [0, 1, 2, 3, 4].map(() => { const l = new T.PointLight(tinta(acento.luz), 0, 6, 1.6); sc.add(l); return l; });
  // ---------- hojita ----------
  const junto = k => { const [x, z] = S[k], s = Math.sign(x) || 1; return [x - s * .06, z + 1.13, -s * .1]; }, hk = [[K.baja, S[0][0], .02, S[0][1], .05]]; pr.forEach((t, k) => { const [x, z, g] = junto(k); hk.push([t - .02, x, .03, z, g], [k < n - 1 ? K.salidas[k] - .05 : K.dibuja + 9, x, .03, z, g]); });

  function actualiza(t, j) {
    const enc = t < K.lampara ? 1 : Math.exp(-(t - K.lampara) / .035), am = t < K.lampara ? 1 : Math.exp(-(t - K.lampara) / .1), cerca = suave((t - K.baja) / .5);
    foco.intensity = mez(560, 470, cerca) * enc; foco.position.set(-3.4 + j.sx * .42, 8.6, -2 + j.sy * .42); contra.intensity = .3 * am; sc.environmentIntensity = mez(.2, .17, cerca) * am;
    bl.forEach((b, k) => { const s = t - K.golpes[k] + b.sim.toque; b.g.visible = s > 0; const p = pose(b.sim, s); b.g.position.set(p.p[0], p.p[1] + .002, p.p[2]); b.g.quaternion.set(...p.q); const des = lim((t - pr[k] + .06) / .1), pico = des * Math.exp(-Math.max(0, t - pr[k]) * 5), ap = K.lampara - .06 + k * .05, m = b.cara.material; m.emissiveIntensity = (mez(.5, .8, cerca) + des * .1 + pico * .06) * (t < ap ? 1 : Math.exp(-(t - ap) / .022)); m.color.setScalar(mez(.3, .05, cerca)); m.specularIntensity = mez(.08, .12, cerca); m.envMapIntensity = mez(.6, .2, cerca); });
    grande.mueve(t);
    { let ly = .056, lx = .78, lz = 4.1, lg = -1.27, lr = 0, li = 0; for (const [g, , , f, k, pri] of golpes) { if (!pri || t < g) continue; const q = t - g, d = .24 + .1 * f, h = .16 * f, s = q / d, e = k % 2 ? 1 : -1; if (s < 1) { ly += h * 4 * s * (1 - s); li += .1 * f * Math.sin(Math.PI * s) * e; } else { const s2 = (q - d) / (d * .5); if (s2 < 1) ly += h * .22 * 4 * s2 * (1 - s2); } const av = sale(q / .55, 3), u = k === n - 1; lg -= e * (u ? .12 : .06) * av; lr += (u ? 1.5 : .6) * av; lx += (u ? .07 : .02) * av; lz += (u ? .05 : .01) * av; } lap.h.position.set(lx, ly, lz); lap.h.rotation.set(li, lg, 0, 'YXZ'); lap.g.rotation.y = lr; }
    hojita.visible = t > K.baja + .02; if (hojita.visible) {
      const h = pasa(hk, t), h2 = pasa(hk, t + .01), k = pr.findIndex((p, i) => i < n - 1 && t > K.salidas[i] - .05 && t < pr[i + 1] - .02), s = k < 0 ? 0 : (t - K.salidas[k] + .05) / (pr[k + 1] - K.salidas[k] + .03), v = Math.sin(Math.PI * s), vx = (h2[0] - h[0]) / .01; hojita.position.set(h[0], h[1] + v * 1.15 * (1 - .25 * s), h[2]); hojita.rotation.set(-Math.PI / 2 + v * .38 * (s < .55 ? 1 : -.4), h[3] - vx * .035 * v, -vx * .062 * v);
      const cu = v * .34, a = hg.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const x = hbase[i], y = hbase[i + 1]; a[i + 2] = cu * x * x * (1 + .5 * Math.sin(s * 9)) - cu * .5 * y * y + v * .035 * Math.sin(x * 6 + s * 16) + .05 * x * y * v; } hg.attributes.position.needsUpdate = true; hg.computeVertexNormals();
    }
    { const hd = lim((t - K.linea) / (K.dibuja - .05 - K.linea)), cab = hd < .5 ? 2 * hd * hd * .92 + .08 * hd : 1 - (1 - hd) ** 2 * 1.84 - .08 * (1 - hd), cola = sB * suave((t - K.linea - .2) / (K.dibuja - K.linea - .22)), i0 = Math.floor(cola * NT), i1 = Math.ceil(cab * NT); lin.visible = halo.visible = t > K.linea; tubo.setDrawRange(i0 * 36, Math.max(0, i1 - i0) * 36); halo.material.uniforms.h.value = cab; halo.material.uniforms.c.value = cola - .012;
      bombillas.forEach((l, i) => { l.position.copy(curva.getPointAt(lim(mez(cola, cab, 1 - i * .24)))); l.position.y = 1; l.intensity = t > K.linea ? 1.15 * claro * (1 - suave((t - K.dibuja + .16) / .15)) * sale((t - K.linea) / .08, 2) : 0; }); }
    camara(t, j); return [sc, cam];
  }
  // cuánto se mueve la imagen mientras el obturador está abierto: decide cuántas fotos hay que sumar
  const esq = [-.6, .6].flatMap(x => [-.6, .6].map(y => [x, y])), q0 = new T.Quaternion(), puntos = t => { t = Math.max(0, t); camara(t, QUIETO); const r = [], pon = v => { const p = aPixel(v, cam); r.push([p[0], p[1], p[0] > -W * .15 && p[0] < W * 1.15 && p[1] > -H * .1 && p[1] < H * 1.1]); }; bl.forEach((b, k) => { const s = t - K.golpes[k] + b.sim.toque, p = pose(b.sim, s); q0.set(...p.q); for (const [x, y] of esq) pon(new T.Vector3(x, y, .2).applyQuaternion(q0).add(v3.set(...p.p))); }); const h = pasa(hk, t); pon(new T.Vector3(h[0], h[1], h[2])); for (const z of [-3, 1, 4]) pon(new T.Vector3(0, 0, z)); if (t > K.linea - .05) for (let i = 0; i <= 24; i++) pon(curva.getPointAt(i / 24)); return r; };
  return { actualiza, golpes, caras, sc, cam, recorrido: (a, b) => { const p = puntos(a), q = puntos(b), n = Math.min(p.length, q.length); return Math.max(0, ...p.slice(0, n).map((u, i) => (u[2] || q[i][2] ? Math.hypot(u[0] - q[i][0], u[1] - q[i][1]) : 0))); }, camara: t => { camara(t, QUIETO); return cam; } };
}
