// De qué están hechas las cosas: madera, papel, vidrio, lápiz y las caras de los bloques. Todo se dibuja aquí; no hay texturas de terceros.
import { THREE as T, lienzo, textura, tinta, motor } from './motor.js';
import { RoomEnvironment } from '/kit/estilos/cine-producto/vendor/three/environments/RoomEnvironment.js';
import { icono } from '/kit/estudio/escena/recursos.js';
import { mez as mezc, rgb } from '/kit/estudio/escena/color.js';
import { azar } from './curvas.js';
export const FAM = 'VUTexto, Arial, sans-serif';

// ---------- madera ----------
const MADERAS = { nogal: ['#4a2e1c', '#0f0703', '#b07446', .46], roble: ['#9a6e42', '#3d2210', '#dcb07a', .5], negra: ['#1d1b1b', '#050404', '#5b5450', .4] };
export function madera(tipo = 'nogal') {
  const [fondo, osc, cla, rug] = MADERAS[tipo] || MADERAS.nogal, q3 = c => rgb(c).join(','), pinta = (fondo, osc, cla, ko, kc) => textura(lienzo(2048, 2048, (x, w, h) => {
    x.fillStyle = fondo; x.fillRect(0, 0, w, h); const q = azar(9);
    for (let i = 0; i < 5200; i++) { const y = q() * h, a = .02 + q() * .09; x.strokeStyle = q() < .58 ? `rgba(${osc},${a * ko})` : `rgba(${cla},${a * .7 * kc})`; x.lineWidth = .5 + q() * q() * 4; x.beginPath(); const f = .001 + q() * .001, k = 6 + q() * 16, p = y * .005, a0 = q() * w * .6, a1 = a0 + w * (.25 + q() * .75); for (let u = a0; u <= a1; u += 24) x.lineTo(u, y + Math.sin(u * f * 2 + p) * k + Math.sin(u * f * 7 + p * 2) * k * .18); x.stroke(); }
    for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${osc},${.1 + q() * .22})`; x.fillRect(q() * w, q() * h, 5 + q() * 26, .8 + q()); } // poros
  })), c = pinta(fondo, q3(osc), q3(cla), 1, 1), b = pinta('#999999', '0,0,0', '255,255,255', 1.6, 1.4); b.colorSpace = T.NoColorSpace; for (const t of [c, b]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 3); } return { mapa: c, relieve: b, rug };
}
// ---------- papel ----------
export const PAPEL = { w: 2800, h: 2000 }, CREMA = '#f4ecdc';
export function pulpa(x, w, h, s = 4) { x.fillStyle = CREMA; x.fillRect(0, 0, w, h); const r = azar(s); for (let i = 0; i < 22000; i++) { x.fillStyle = `rgba(${r() < .5 ? '120,95,60' : '255,252,244'},${r() * .06})`; x.fillRect(r() * w, r() * h, 2 + r() * 14, 1 + r() * 2); } }
/** Un renglón escrito a mano, sin decir nada: solo se ve que hay trabajo ahí. */
function garabato(x, r, a, y, largo, alto) {
  const fin = a + largo, m = alto * .42; let u = a; x.beginPath();
  while (u < fin - m) { let n = 2 + Math.floor(r() * 6); x.moveTo(u, y - m * .4); while (n-- && u < fin) { const c = r(), p = m * (.75 + r() * .5), s = p * .28; if (c < .42) x.bezierCurveTo(u + s, y - m * 1.1, u + p * .5 + s, y - m * 1.05, u + p * .5, y - m * .1); else if (c < .62) { x.bezierCurveTo(u + p * .9, y - m * .9, u + p * .9, y - alto * 1.35, u + p * .55, y - alto * 1.2); x.bezierCurveTo(u + p * .25, y - alto, u + p * .35, y - m * .3, u + p * .6, y); } else if (c < .84) { x.bezierCurveTo(u - p * .1, y - m * 1.2, u + p * .9, y - m * 1.2, u + p * .7, y - m * .45); x.bezierCurveTo(u + p * .55, y + m * .15, u + p * .05, y + m * .1, u + p * .2, y - m * .6); } else { x.bezierCurveTo(u + p * .5, y - m, u + p * .8, y - m * .6, u + p * .55, y + alto * .4); x.bezierCurveTo(u + p * .4, y + alto * .6, u + p * .1, y + alto * .3, u + p * .8, y - m * .1); } u += p; x.quadraticCurveTo(u - p * .2, y + m * .06, u, y - m * .4); } u += m * 1.1; } x.stroke();
}
function cuentas(x, w, h, D, ics) { // la hoja donde hoy se lleva todo: una columna por cosa, y flechas porque hay que copiarlo de una a otra
  const r = azar(31), n = D.cosas.length, m = 110, T0 = 300, cw = (w - 2 * m) / n, yF = h - 330, INK = '#22242b', PEN = '#1f5fa8', ROJO = '#c2402f', VERDE = '#2b8f7b'; x.lineJoin = x.lineCap = 'round';
  x.strokeStyle = 'rgba(70,120,160,.28)'; x.lineWidth = 2; for (let y = 150; y < h - 90; y += 74) { x.beginPath(); x.moveTo(70, y); x.lineTo(w - 70, y); x.stroke(); }
  x.strokeStyle = INK; x.lineWidth = 10; x.strokeRect(m, m, w - 2 * m, h - 2 * m); x.lineWidth = 7; x.beginPath(); x.moveTo(m, T0 + 60); x.lineTo(w - m, T0 + 60); x.moveTo(m, yF); x.lineTo(w - m, yF); x.stroke();
  D.cosas.forEach((c, i) => {
    const a = m + cw * i, px = Math.min(104, (cw - 250) / Math.max(4, c.palabra.length) * 1.75); if (i) { x.strokeStyle = INK; x.lineWidth = 6; x.beginPath(); x.moveTo(a, m); x.lineTo(a, h - m); x.stroke(); }
    x.drawImage(ics[i], a + 36, m + 58, 130, 130); x.fillStyle = INK; x.font = `800 ${px}px ${FAM}`; x.textBaseline = 'middle'; x.fillText(c.palabra.replace(/\.$/, ''), a + 192, m + 128);
    for (let k = 0; k < 8; k++) { const y = T0 + 176 + k * 148; if (y > yF - 40) break; x.strokeStyle = INK; x.lineWidth = 6; x.strokeRect(a + 42, y - 46, 50, 50); if (r() < .62) { x.strokeStyle = VERDE; x.lineWidth = 9; x.beginPath(); x.moveTo(a + 46, y - 26); x.lineTo(a + 64, y - 4); x.lineTo(a + 104, y - 66); x.stroke(); }
      x.strokeStyle = r() < .7 ? PEN : INK; x.lineWidth = 5.5; const lar = cw * (.34 + r() * .2); garabato(x, r, a + 126, y, lar, 44); if (r() < .75) garabato(x, r, a + cw - 150, y, 96, 40); if (r() < .17) { x.strokeStyle = ROJO; x.lineWidth = 7; x.beginPath(); x.moveTo(a + 112, y - 14); x.lineTo(a + 140 + lar, y - 24); x.stroke(); } if (r() < .15) { x.strokeStyle = ROJO; x.lineWidth = 7; x.beginPath(); x.ellipse(a + cw - 100, y - 18, 88, 50, -.08, 0, 6.6); x.stroke(); } }
    x.strokeStyle = PEN; x.lineWidth = 8; garabato(x, r, a + 60, yF + 124, cw * .4, 66);
  });
  x.strokeStyle = ROJO; x.lineWidth = 9; for (let i = 0; i < n - 1; i++) { const a = m + cw * (i + 1), y = T0 + 210 + ((i * 411) % 700); x.beginPath(); x.moveTo(a - 120, y); x.bezierCurveTo(a - 40, y - 120, a + 40, y - 110, a + 104, y - 8); x.moveTo(a + 58, y - 34); x.lineTo(a + 106, y - 6); x.lineTo(a + 112, y - 62); x.stroke(); }
  for (const [cx, cy, R, k] of [[w * .47, h * .62, 215, .26], [w * .475, h * .627, 196, .12]]) { x.strokeStyle = `rgba(110,64,26,${k})`; x.lineWidth = 17; x.beginPath(); x.arc(cx, cy, R, .5, 6.1); x.stroke(); } // la marca de la taza
}
function plano(x, w, h) { // un plano cualquiera, inventado
  const INK = '#1b1d22', AZ = '#2b8f9b', OCR = '#b06a35', L = (c, g, ...p) => { x.strokeStyle = c; x.lineWidth = g; x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); }, C = (c, g, a, b, e, f) => { x.strokeStyle = c; x.lineWidth = g; x.strokeRect(a, b, e, f); }, O = (c, g, a, b, R, i = 0, f = 6.3) => { x.strokeStyle = c; x.lineWidth = g; x.beginPath(); x.arc(a, b, R, i, f); x.stroke(); };
  C('#4c443b', 4, 60, 60, w - 120, h - 120); C('#4c443b', 9, 90, 90, w - 180, h - 180); const M = 26; C(INK, M, 330, 300, 2140, 1330); L(INK, M, [1130, 300], [1130, 760]); L(INK, M, [1130, 980], [1130, 1630]); L(INK, M, [330, 960], [860, 960]); L(INK, M, [1760, 300], [1760, 640]); L(INK, M, [1760, 860], [1760, 1060], [2470, 1060]);
  O(OCR, 5, 1130, 760, 220, 1.57, 3.14); L(OCR, 7, [1130, 760], [910, 760]); O(OCR, 5, 1760, 640, 220, 0, 1.57); L(OCR, 7, [1760, 640], [1980, 640]); O(OCR, 5, 1130, 960, 270, 3.14, 4.71);
  C(INK, 7, 420, 380, 380, 420); C(INK, 5, 440, 400, 160, 100); C(INK, 5, 620, 400, 160, 100); L(INK, 5, [420, 540], [800, 540]); C(INK, 7, 420, 1130, 380, 420); C(INK, 5, 440, 1420, 160, 100); C(INK, 5, 620, 1420, 160, 100); L(INK, 5, [420, 1380], [800, 1380]);
  C(INK, 7, 1240, 1160, 180, 370); C(INK, 7, 1420, 1360, 420, 170); for (let i = 0; i < 3; i++) C(INK, 4, 1254, 1176 + i * 112, 120, 100); C(OCR, 6, 1540, 1130, 220, 160); C(OCR, 6, 1260, 400, 320, 170); for (let i = 0; i < 3; i++) { O(OCR, 5, 1310 + i * 110, 350, 34); O(OCR, 5, 1310 + i * 110, 622, 34); }
  C(AZ, 7, 1850, 350, 540, 130); O(AZ, 6, 1960, 414, 42); O(AZ, 6, 2070, 414, 42); C(AZ, 6, 2240, 376, 110, 80); C(AZ, 7, 1850, 1150, 170, 400); C(AZ, 6, 2140, 1180, 130, 150); O(AZ, 6, 2380, 1470, 54); L(AZ, 5, [1850, 1150], [2020, 1550]); for (let i = 0; i < 14; i++) L('#8a7c6c', 4, [1780 + i * 48, 900], [1780 + i * 48, 1040]);
  for (const y of [210, 1720]) { L('#4c443b', 4, [330, y], [2470, y]); for (let i = 0; i <= 6; i++) { const a = 330 + 2140 * i / 6; L('#4c443b', 6, [a - 16, y + 16], [a + 16, y - 16]); } } for (const a of [230, 2570]) { L('#4c443b', 4, [a, 300], [a, 1630]); for (let i = 0; i <= 4; i++) { const y = 300 + 1330 * i / 4; L('#4c443b', 6, [a - 16, y + 16], [a + 16, y - 16]); } }
}
/** La hoja de la mesa: «cuentas», «plano» o una imagen propia. */
export async function hojaDeMesa(D, imagen) {
  const tipo = D.mesa?.hoja || 'cuentas', ics = imagen ? [] : await Promise.all(D.cosas.map(c => (c.logo ? c._logo.img : icono(c.icono, '#22242b', 2.1, 256)))), c = lienzo(PAPEL.w, PAPEL.h, (x, w, h) => { pulpa(x, w, h); if (imagen) { const k = Math.max(w / imagen.width, h / imagen.height); x.globalCompositeOperation = 'multiply'; x.drawImage(imagen, (w - imagen.width * k) / 2, (h - imagen.height * k) / 2, imagen.width * k, imagen.height * k); } else if (tipo === 'plano') plano(x, w, h); else cuentas(x, w, h, D, ics); });
  return textura(c);
}
// ---------- bloque de vidrio ----------
export const redondo = (w, h, r) => { const s = new T.Shape(), a = -w / 2, b = -h / 2; s.moveTo(a + r, b); s.lineTo(a + w - r, b); s.quadraticCurveTo(a + w, b, a + w, b + r); s.lineTo(a + w, b + h - r); s.quadraticCurveTo(a + w, b + h, a + w - r, b + h); s.lineTo(a + r, b + h); s.quadraticCurveTo(a, b + h, a, b + h - r); s.lineTo(a, b + r); s.quadraticCurveTo(a, b, a + r, b); return s; };
export const uv = (g, w, h) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); return g; };
/** Cara de un bloque: el logo entero y sin deformar sobre su color, o un icono. El color cae un poco hacia abajo, como con luz de arriba. */
export async function cara({ color, tinta: t, icono: n, _logo: L, tamano = 1 }) {
  const i = L ? null : await icono(n, t, 2.1, 720); return lienzo(1024, 1024, x => {
    const g = x.createLinearGradient(120, 0, 760, 1024); g.addColorStop(0, mezc(color, '#ffffff', .10)); g.addColorStop(.45, color); g.addColorStop(1, mezc(color, '#000000', .16)); x.fillStyle = g; x.fillRect(0, 0, 1024, 1024); x.imageSmoothingQuality = 'high';
    if (L) { const [a, b, w, h] = L.rec, k = Math.min(660 / w, 600 / h) * tamano; x.drawImage(L.img, a, b, w, h, 512 - w * k / 2, 512 - h * k / 2, w * k, h * k); } else { const s = 600 * tamano; x.drawImage(i, 512 - s / 2, 512 - s / 2, s, s); }
  });
}
export const LADO = 1.5, ESC = .86;
export function bloque(tex, vidrio, { esc = ESC, fondo = .34 } = {}) {
  const g = new T.Group(), c = new T.Mesh(uv(new T.ShapeGeometry(redondo(LADO, LADO, .33), 32), LADO, LADO), new T.MeshPhysicalMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: .5, roughness: .46, color: 0x595959, toneMapped: false, envMapIntensity: .6, specularIntensity: .1 })); c.position.z = fondo / 2 + .0615; g.add(c);
  const v = new T.Mesh(new T.ExtrudeGeometry(redondo(LADO, LADO, .34), { depth: fondo, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelSegments: 6, curveSegments: 20 }).translate(0, 0, -fondo / 2), new T.MeshPhysicalMaterial({ transmission: .9, thickness: .35, ior: 1.45, roughness: .07, attenuationColor: tinta(vidrio), attenuationDistance: 1.1, envMapIntensity: 1.8 }));
  v.castShadow = true; g.add(v); g.scale.setScalar(esc); return { g, cara: c, vidrio: v };
}
export function lapiz(color = '#1d3a5f') {
  const g = new T.Group(), m = (c, r = .5, me = 0) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: me }), c = (a, b, l, y, mat, n = 6) => { const o = new T.Mesh(new T.CylinderGeometry(a, b, l, n), mat); o.position.y = y; o.castShadow = true; g.add(o); };
  c(.07, .07, 3.2, 0, m(color, .35)); c(.072, .072, .25, 1.72, m('#b8b8b8', .3, 1), 24); c(.066, .066, .2, 1.94, m('#b05a50', .9), 24); c(.07, .018, .32, -1.76, m('#d2a679', .8), 24); c(.018, .003, .09, -1.96, m('#151515', .5), 12); const h = new T.Group(); g.rotation.x = Math.PI / 2; h.add(g); h.scale.setScalar(.78); return { h, g };
}
/** La mesa con su lámpara: una luz cálida desde atrás a la izquierda y un contraluz frío. La comparten el inicio y el cierre. */
export function plato(mad, entorno, parche = m => m) {
  const sc = new T.Scene(); sc.background = new T.Color(0); sc.fog = new T.Fog(0x020203, 13, 27); sc.environment = entorno;
  const mesa = new T.Mesh(new T.PlaneGeometry(40, 40), parche(new T.MeshStandardMaterial({ map: mad.mapa, bumpMap: mad.relieve, bumpScale: 1.1, roughness: mad.rug, envMapIntensity: .8 }))); mesa.rotation.x = -Math.PI / 2; mesa.position.y = -.004; mesa.receiveShadow = true; sc.add(mesa);
  const foco = new T.SpotLight(0xffc68a, 1, 34, .66, .9, 2); foco.castShadow = true; foco.shadow.mapSize.set(2048, 2048); foco.shadow.radius = 3; foco.shadow.bias = -.0005; foco.shadow.normalBias = .01; foco.shadow.camera.near = 3; const contra = new T.DirectionalLight(0x6f97dc, 1); contra.position.set(6, 5, -7); sc.add(foco, foco.target, contra); return { sc, mesa, foco, contra };
}
export const entorno = () => { const p = new T.PMREMGenerator(motor().R), t = p.fromScene(new RoomEnvironment(), .04).texture; p.dispose(); return t; };
/** Temblor de la cámara tras cada golpe [t, x, z, fuerza]. */
export const sacude = (golpes, t) => { let x = 0, y = 0, r = 0; for (const [g, gx, , f] of golpes) { const a = t - g; if (a <= 0 || a > 1.1) continue; const e = f * Math.exp(-a * 10.5), s = Math.sign(gx) || 1; y -= .09 * e * Math.sin(a * 45); r += .01 * e * Math.sin(a * 38 + 1) * s; x += .03 * e * Math.sin(a * 53) * s; } return [x, y, r]; };
/** Una hoja de papel que ondula con los golpes y tiene las esquinas algo levantadas. */
export function papel(w, h, mat, [cx, cz, giro = 0], golpes, { onda = .15, esquina = .7 } = {}) {
  const g = new T.PlaneGeometry(w, h, 84, 60), base = g.attributes.position.array.slice(), m = new T.Mesh(g, mat), co = Math.cos(giro), si = Math.sin(giro), n = g.attributes.normal; m.castShadow = m.receiveShadow = true; m.rotation.x = -Math.PI / 2; const gr = new T.Group(); gr.add(m); gr.rotation.y = giro; gr.position.set(cx, 0, cz);
  const alto = (x, y, act, tem) => { const u = x / w * 2, v = y / h * 2, e = Math.max(0, Math.abs(u) - esquina) / (1 - esquina) * Math.max(0, Math.abs(v) - .42) / .58; let z = .012 + e * e * .4 * (1 + tem * .55) + Math.sin(u * 5 + v * 2) * .004; const wx = x * co - y * si + cx, wz = -x * si - y * co + cz; for (const [g, gx, gz, f] of act) { const q = t0 - g, d = Math.hypot(wx - gx, wz - gz), c = d - .62 - q * 7.5; z += f * onda * Math.exp(-q * 4.2) * Math.exp(-c * c * 5) * Math.min(1, Math.max(0, (d - .78) / .5)) * (.35 + .65 * Math.abs(u)); } return z; }; let t0 = 0, puesto = NaN;
  return { m, gr, mueve(t) { const act = golpes.filter(g => t > g[0] && t - g[0] < 1.15), clave = act.length ? t : -1; if (clave === puesto) return; puesto = clave; t0 = t; let tem = 0; for (const [g, , , f] of act) tem += f * Math.exp(-(t - g) * 5.5) * Math.sin((t - g) * 27); const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) a[i + 2] = alto(base[i], base[i + 1], act, tem);
    const NX = 85, NY = 61, dx = w / 84, dy = h / 60, N = n.array; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, z = q => a[q * 3 + 2], sx = (z(i < NX - 1 ? k + 1 : k) - z(i ? k - 1 : k)) / (dx * (i && i < NX - 1 ? 2 : 1)), sy = (z(j ? k - NX : k) - z(j < NY - 1 ? k + NX : k)) / (dy * (j && j < NY - 1 ? 2 : 1)), l = Math.hypot(sx, sy, 1); N[k * 3] = -sx / l; N[k * 3 + 1] = -sy / l; N[k * 3 + 2] = 1 / l; } g.attributes.position.needsUpdate = n.needsUpdate = true; } };
}
