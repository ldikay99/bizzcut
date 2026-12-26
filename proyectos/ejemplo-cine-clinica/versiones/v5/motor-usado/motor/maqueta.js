// El final: el resultado se levanta desde la hoja como una maqueta y enciende sus luces. Tres orígenes en pieza.json → "maqueta":
//   "local" | "casa"  una de kit/estilos/cine-producto/maquetas/      { "piezas": […] }  la tuya, con cajas, cilindros…      { "modelo": "marca/x.glb" }
import * as T from 'three';
import { azar } from './fisica.js';
import { lim, mez, suave } from './curvas.js';
import { MAQUETA } from './guion.js';
import * as M from './materiales.js';
const AQUI = new URL('..', import.meta.url).href, CALIDA = new T.Color(1, .60, .29);
const crece = q => q <= 0 ? 0 : 1 - Math.exp(-8.5 * q) * (1 + 8.5 * q);      // sube rápido y se posa sin rebote

/** Caja con cantos vivos pero no perfectos: el filo atrapa la luz y deja de parecer dibujo. Apoyada en y = 0. */
function caja([w, d, h]) {
  const b = Math.min(.012, w * .2, d * .2, h * .2), g = new T.ExtrudeGeometry(M.redondo(w - b * 2, d - b * 2, Math.min(.02, w * .2, d * .2)), { depth: Math.max(1e-3, h - b * 2), bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 4 });
  return g.translate(0, 0, b).rotateX(-Math.PI / 2);
}
function techo([w, d, h]) { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); }
/** Lo que se ve por una ventana encendida: lámparas, muebles a contraluz y el marco. */
function interior(w, h, n) {
  const q = azar(n * 97 + 5), W = 384, H = Math.max(96, Math.round(W * h / w));
  return M.lienzo(W, H, x => {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#ffe0ae'); g.addColorStop(.55, '#e79a52'); g.addColorStop(1, '#8a4a20'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    const cols = Math.max(1, Math.round(w / h * 1.4)); for (let i = 0; i < cols; i++) { const cx = W * (i + .3 + q() * .4) / cols, cy = H * (.12 + q() * .12), r = H * .42, l = x.createRadialGradient(cx, cy, 2, cx, cy, r); l.addColorStop(0, 'rgba(255,250,230,1)'); l.addColorStop(.12, 'rgba(255,238,196,.75)'); l.addColorStop(1, 'rgba(255,220,160,0)'); x.fillStyle = l; x.fillRect(0, 0, W, H); }
    for (let i = 0; i < 3 + cols * 2; i++) { const mw = W * (.05 + q() * .13), mh = H * (.12 + q() * .34); x.fillStyle = `rgba(${40 + q() * 40 | 0},${20 + q() * 18 | 0},12,${.45 + q() * .4})`; x.fillRect(q() * W, H - mh, mw, mh); }
    for (let i = 0; i < 2; i++) { x.fillStyle = 'rgba(70,34,14,.55)'; const y = H * (.38 + i * .16); x.fillRect(W * .62, y, W * .3, H * .02); for (let k = 0; k < 6; k++) x.fillRect(W * (.63 + k * .047), y - H * (.05 + q() * .06), W * .024, H * .1); }
    x.fillStyle = '#16130f'; const m = W * .012 / Math.min(1, w); for (let i = 0; i <= cols; i++) x.fillRect(i * (W - m) / cols, 0, m, H); x.fillRect(0, 0, W, m); x.fillRect(0, H - m, W, m);
  });
}

export async function crearMaqueta(c, base, sc, veta, K, bloque) {
  const o = typeof c.maqueta === 'string' ? await (await fetch(`${AQUI}maquetas/${c.maqueta}.json`)).json() : c.maqueta, G = new T.Group(); G.position.set(MAQUETA.x, 0, MAQUETA.z); G.visible = false; sc.add(G);
  const color = v => new T.Color(v === 'marca' ? c.marca.color : v === 'marca-oscura' ? M.mezcla(c.marca.color, '#000000', .45) : v || '#e9e4da'), suben = [], ven = [], cache = {};
  const mat = (p, x = {}) => { const k = JSON.stringify([p.material, p.color, x]); if (cache[k]) return cache[k]; const B = { mate: { roughness: .82 }, piedra: { roughness: .93 }, metal: { roughness: .32, metalness: .9 }, plastico: { roughness: .4 }, vidrio: { roughness: .05, transparent: true, opacity: .3, envMapIntensity: 4 }, madera: { roughness: .6 }, planta: { roughness: .75 }, agua: { roughness: .06, envMapIntensity: 3 } }[p.material || 'mate']; if (!B) throw new Error(`maqueta: el material «${p.material}» no existe`); const m = new T.MeshStandardMaterial({ color: color(p.color), ...B, ...x }); if (p.material === 'madera') { m.map = veta.clone(); m.map.repeat.set(.7, .7); m.map.needsUpdate = true; m.color = color(p.color || '#d9b48c').multiplyScalar(1.7); } return cache[k] = m; };
  const dist = (x, z) => Math.hypot(x + MAQUETA.x - bloque[0], z + MAQUETA.z - bloque[1]);
  const pon = (g, m, [x = 0, z = 0, y = 0] = [], op = {}) => { const e = new T.Mesh(g, m); e.position.set(x, y, z); e.rotation.y = (op.giro || 0) * Math.PI / 180; e.castShadow = op.sombra !== false; e.receiveShadow = true; G.add(e); const d = dist(x, z), r = Math.abs(Math.sin(x * 12.9 + z * 78.2 + y * 37.7)) % 1; suben.push({ e, y, planta: op.planta, espera: d * .085 + r * .06 + y * .05 }); return e; };
  let nv = 0; const enciende = (e, m, fuerza, [x, z, y], area) => ven.push({ m, fuerza, d: dist(x, z), x, y, z, area });

  if (o.modelo) {
    const { GLTFLoader } = await import('../vendor/three/loaders/GLTFLoader.js'), s = (await new GLTFLoader().loadAsync(new URL(o.modelo, base).href)).scene; if (o.giro) s.rotation.y = o.giro * Math.PI / 180;
    const b = new T.Box3().setFromObject(s), t = b.getSize(new T.Vector3()), k = Math.min(MAQUETA.ancho / t.x, MAQUETA.fondo / t.z, MAQUETA.alto / t.y), q = new T.Group(); s.position.sub(new T.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2)); q.scale.setScalar(k); q.add(s); const f = new T.Group(); f.add(q); G.add(f); suben.push({ e: f, y: 0, espera: dist(0, .8) * .085 });
    s.traverse(e => { if (!e.isMesh) return; e.castShadow = e.receiveShadow = true; for (const m of [].concat(e.material)) if (m.emissive && m.emissive.getHex()) enciende(e, m, Math.min(1.3, m.emissiveIntensity), [0, .9, .5], 1); });
  } else for (const p of o.piezas) {
    const f = p.forma || 'caja', pos = p.pos || [];
    if (p.luz || p.dibujo) {      // ventana, puerta o letrero: marco y, delante, lo que se enciende
      const [w, , h] = p.tam, lado = p.lado === 'izquierda' ? -Math.PI / 2 : 0, y0 = pos[2] || 0; let t;
      if (p.dibujo) { const { im, icono } = await M.dibujo(p.dibujo === 'logo' ? c.marca.logo : p.dibujo, base, '#ffffff'); t = M.lienzo(512, Math.round(512 * h / w), (x, W, H) => { x.fillStyle = icono ? c.marca.color : c.marca.fondo_logo || '#ffffff'; x.fillRect(0, 0, W, H); const L = Math.min(W, H) * .72, iw = im.naturalWidth || 1024, ih = im.naturalHeight || 1024, k = L / Math.max(iw, ih); x.drawImage(im, W / 2 - iw * k / 2, H / 2 - ih * k / 2, iw * k, ih * k); }); } else t = interior(w, h, ++nv);
      const marco = lado ? caja([.03, w, h]) : caja([w, .03, h]); pon(marco, mat({ color: '#1d1b19' }), pos);
      const m = new T.MeshStandardMaterial({ map: t, color: 0x1a1c20, emissive: p.dibujo ? 0xffffff : 0xffe2bd, emissiveMap: t, emissiveIntensity: 0, roughness: .08, envMapIntensity: 1.6 }), g = new T.PlaneGeometry(w * .97, h * .97).translate(0, h / 2, 0).rotateY(lado); g.translate(lado ? -.019 : 0, 0, lado ? 0 : .019);
      enciende(pon(g, m, pos, { sombra: false }), m, p.dibujo ? 1.0 : 1.9, [pos[0] || 0, pos[1] || 0, y0 + h / 2], p.dibujo ? 0 : w * h); continue;
    }
    if (f === 'arbol') {
      const h = p.alto || .8, q = azar(Math.round((pos[0] || 0) * 91 + (pos[1] || 0) * 37) + 11), hojas = [];
      pon(new T.CylinderGeometry(h * .022, h * .034, h * .6, 7).translate(0, h * .3, 0), mat({ color: '#5a4331', material: 'planta' }), pos, { planta: true });
      for (let i = 0; i < 7; i++) { const r = h * (.15 + q() * .10), g = new T.SphereGeometry(r, 22, 16), a = g.attributes.position; for (let k = 0; k < a.count; k++) { const x = a.getX(k), y = a.getY(k), z = a.getZ(k), u = 1 + .16 * Math.sin(x / r * 9 + i) * Math.sin(y / r * 8 + i * 2) * Math.sin(z / r * 10); a.setXYZ(k, x * u, y * u * .86, z * u); } const an = q() * 6.28, d = h * .17 * q(); hojas.push(g.translate(Math.cos(an) * d, h * (.58 + q() * .28), Math.sin(an) * d)); }
      for (const [i, g] of hojas.entries()) { g.computeVertexNormals(); pon(g, mat({ color: ['#4f7a37', '#5f8c40', '#456d31'][i % 3], material: 'planta' }), pos, { planta: true }); } continue;
    }
    const g = f === 'caja' ? caja(p.tam) : f === 'techo' ? techo(p.tam) : f === 'cilindro' ? new T.CylinderGeometry(p.radio_arriba ?? p.radio, p.radio, p.alto, 28).translate(0, p.alto / 2, 0) : f === 'esfera' ? new T.SphereGeometry(p.radio, 24, 16).translate(0, p.radio, 0) : null; if (!g) throw new Error(`maqueta: la forma «${f}» no existe. Usa caja, cilindro, esfera, techo o arbol`);
    if (p.brilla) { const m = new T.MeshStandardMaterial({ color: 0x2a2623, emissive: CALIDA, emissiveIntensity: 0 }); if (p.material === 'agua') { m.color.set('#0e4a58'); m.emissive.set('#1fb8d6'); m.roughness = .06; } enciende(pon(g, m, pos, { sombra: false }), m, p.material === 'agua' ? .55 : 7, [pos[0] || 0, pos[1] || 0, pos[2] || 0], 0); } else pon(g, mat(p), pos, { giro: p.giro, planta: p.material === 'planta' });
  }
  // la luz que sale por las ventanas toca el suelo, los árboles y el borde de la hoja
  const focos = ven.filter(v => v.area).sort((a, b) => b.area - a.area).slice(0, 3).map((v, i) => { const l = new T.PointLight(0xffa35a, 0, 5, 1.8); l.position.set(v.x + MAQUETA.x, Math.max(.2, v.y), v.z + MAQUETA.z + .4); sc.add(l); return { l, k: [.55, .42, .32][i] }; });
  return t => {
    G.visible = t > K.sube; if (!G.visible) { focos.forEach(f => { f.l.intensity = 0; }); return; } const luz = lim((t - K.luces + .2) / .5), onda = (t - K.luces) * 8.5;
    for (const s of suben) { const g = Math.max(1e-4, crece(t - K.sube - s.espera)); s.e.scale.y = g; s.e.position.y = s.y * g; if (s.planta) s.e.scale.x = s.e.scale.z = lim(g * 1.1, 1e-4, 1.05); s.e.visible = g > .002; }
    for (const v of ven) v.m.emissiveIntensity = v.fuerza * luz * suave((onda - v.d) / .6);
    const on = suave((t - K.luces) / .8); focos.forEach(f => { f.l.intensity = f.k * on; });
  };
}
