// LUZ DE NOCHE. Una pared que solo alumbra la llama de un fósforo, y letras de oro que reciben esa luz.
// Las medidas del fósforo están en su propio dibujo; una vista P = { x, b, e } dice dónde queda la base de la llama (base 720×1280) y cuánto crece.
import { THREE, V, toma, entorno, entornoProducto, luzClave, sombraEn } from './lente.js'; import { fosforo } from './fosforo.js'; import { llama, resplandor } from './llama.js';
import { W, H, S, h2, pinza, paso, suave, mezcla, ruido, una, lienzo } from './base.js'; import { letra, ancho, cabe } from './letra.js';
const LL = { x: 1012, base: 554, tip: 163 }, MF = { x: 890, y: 430, w: 350, h: 420, d: 1.7 }, INF = 9000; // la llama y el recorte del fósforo en su dibujo
export const PUNTA = [1013, 492]; // la cabeza del fósforo, en su dibujo
const todo = (k, col) => { k.fillStyle = col; k.fillRect(-INF, -INF, 2 * INF, 2 * INF); };
/** Dibuja `f` en las medidas del fósforo, visto desde P. */
export const desde = (k, P, f) => { k.save(); k.translate(P.x * S, P.b * S); k.scale(P.e, P.e); k.translate(-LL.x * S, -LL.base * S); f(); k.restore(); };
/** De un punto del dibujo del fósforo a píxeles del video. */
export const enPantalla = (P, x, y) => [(P.x + (x - LL.x) * P.e) * S, (P.b + (y - LL.base) * P.e) * S];
// ---------- pared ----------
export function pared(k, P) {
  k.drawImage(una(`pared${P.x}_${P.b}`, () => {
    const q = lienzo(), z = q.getContext('2d'), I = z.createImageData(W, H), d = I.data, T = [[0, 196, 126, 52], [130, 158, 100, 41], [240, 112, 69, 27], [320, 86, 52, 20], [425, 66, 39, 14], [710, 31, 17, 5], [1030, 13, 7, 2], [1400, 8, 4, 1]];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = x / S - P.x + 2 * P.e, Y = y / S - P.b + 224 * P.e, r = Math.hypot(X, Y * (Y > 0 ? 1.12 : .96)) / P.e; let i = 0; while (i < T.length - 2 && r > T[i + 1][0]) i++; const a = T[i], b = T[i + 1], u = pinza((r - a[0]) / (b[0] - a[0])), n = 1 + .05 * (Math.sin(x * .9 + Math.sin(y * .31) * 3) * Math.sin(y * .83 + Math.sin(x * .17) * 2)) + (h2(x, y) - .5) * .10, o = (y * W + x) * 4; for (let j = 0; j < 3; j++) d[o + j] = (a[j + 1] + (b[j + 1] - a[j + 1]) * u) * n; d[o + 3] = 255; }
    z.putImageData(I, 0, 0); return q; }), 0, 0);
}
/** Oscurece lo dibujado según la distancia a la llama. */
function penumbra(k, P, radio, cerca, lejos, azul = 0) { k.globalCompositeOperation = 'multiply'; desde(k, P, () => { const g = k.createRadialGradient(1012 * S, 440 * S, 30 * S, 1012 * S, 440 * S, radio * S), a = Math.round(255 * pinza(cerca)), b = Math.round(255 * pinza(lejos)); g.addColorStop(0, `rgb(${a},${a},${a})`); g.addColorStop(1, `rgb(${b},${b},${Math.min(255, b + azul)})`); k.fillStyle = g; k.fillRect(-INF, -INF, 2 * INF, 2 * INF); }); k.globalCompositeOperation = 'source-over'; }
export const brillo = f => f <= 0 ? .07 : mezcla(.20, 1, Math.pow(pinza(f), .7));
/** La pared sola, con la llama a toda fuerza. */
export function paredClara(k, P) { pared(k, P); k.save(); penumbra(k, P, 1250, 1.1, .8); k.restore(); }
// ---------- el fósforo ----------
const pinta = (k, m) => k.drawImage(m, MF.x * S, MF.y * S, MF.w * S, MF.h * S);
/** El fósforo quemado, alumbrado por su llama. */
const fotoFosforo = () => una('fosE', () => {
  const s = new THREE.Scene(), w = Math.round(MF.w * MF.d * S), h = Math.round(MF.h * MF.d * S), u = 1 / (172 * S * MF.d), f = fosforo(1, { quemado: true, heroe: true }); s.environment = una('envA', () => entorno({ base: .25, arriba: 1.1, lado: .4, tinte: '#FFEBD0' })); s.environmentIntensity = .9; f.rotation.z = Math.PI - 1.065; f.position.set(((PUNTA[0] - MF.x) * MF.d * S - w / 2) * u, (h / 2 - (PUNTA[1] - MF.y) * MF.d * S) * u, 0); s.add(f);
  const a = new THREE.PointLight('#FFE6C4', 26, 0, 1.6), b = new THREE.PointLight('#FFDDB4', 15, 0, 1.6); a.position.set(f.position.x - .1, f.position.y + 1.1, 1.3); b.position.set(f.position.x + .9, f.position.y + .1, 1.4); s.add(a, b); const cam = new THREE.PerspectiveCamera(16, 1, .1, 100); cam.position.z = h * u / 2 / Math.tan(Math.PI / 22.5); return toma(w, h, s, cam, { N: 64, apertura: .02, foco: V(0, 0, 0), exposicion: 1.15 }); });
/** El palo recibe menos luz cuanto más lejos queda de la llama, y se tuesta junto a la cabeza. */
export function tuesta(k, f) {
  if (f <= 0) return; k.save(); k.globalCompositeOperation = 'source-atop'; let g = k.createRadialGradient(1013 * S, 440 * S, 90 * S, 1013 * S, 440 * S, 400 * S); g.addColorStop(0, `rgba(120,58,16,${.10 * f})`); g.addColorStop(.35, `rgba(96,46,14,${.42 * f})`); g.addColorStop(1, `rgba(26,11,3,${.84 * f})`); todo(k, g);
  g = k.createRadialGradient(1036 * S, 552 * S, 3 * S, 1036 * S, 552 * S, 62 * S); g.addColorStop(0, `rgba(12,6,3,${.92 * f})`); g.addColorStop(.34, `rgba(34,15,6,${.74 * f})`); g.addColorStop(.62, `rgba(92,44,14,${.42 * f})`); g.addColorStop(1, 'rgba(130,70,24,0)'); k.beginPath(); k.moveTo(1010 * S, 566 * S); k.lineTo(1066 * S, 536 * S); k.lineTo(1290 * S, 900 * S); k.lineTo(1190 * S, 900 * S); k.closePath(); k.clip(); todo(k, g); k.restore();
}
const fosforoTostado = () => una('fosT', () => { const m = fotoFosforo(), q = lienzo(m.width, m.height), k = q.getContext('2d'); k.scale(MF.d, MF.d); k.translate(-MF.x * S, -MF.y * S); pinta(k, m); tuesta(k, 1); return q; });
const sombraFosforo = () => una('fosN', () => { const m = fosforoTostado(), z = lienzo(m.width, m.height), k = z.getContext('2d'); k.drawImage(m, 0, 0); k.globalCompositeOperation = 'source-in'; k.fillStyle = '#1a0c02'; k.fillRect(0, 0, z.width, z.height); return z; });
/** Pone el fósforo quemado en el lienzo. `tostado` = con la caída de luz ya puesta. */
export const ponFosforo = (k, P, tostado = true) => desde(k, P, () => pinta(k, tostado ? fosforoTostado() : fotoFosforo()));
/** Pared, fósforo y llama. `fuerza` = tamaño de la llama: 0 apagada, 1 entera. */
export function noche(k, t, fuerza, P, sem = 1) {
  pared(k, P); const b = brillo(fuerza); k.save(); penumbra(k, P, mezcla(300, 1250, pinza(fuerza)), b * 1.25, b * b * .95, 6); k.restore();
  const L = fuerza > .01 ? llama(t, sem) : null, alto = Math.max(1, (LL.base - LL.tip) * S * fuerza), w = alto * 390 / 960, x = LL.x * S - w / 2, y = (LL.base - 50 * (1 - Math.min(1, fuerza))) * S - alto;
  desde(k, P, () => {
    k.save(); k.globalAlpha = .28; k.filter = 'blur(18px)'; k.globalCompositeOperation = 'multiply'; k.drawImage(sombraFosforo(), MF.x * S - 34, MF.y * S + 22, MF.w * S, MF.h * S); k.restore();
    if (L) resplandor(k, L, x, y, w, alto, [[120, .40], [46, .34], [16, .26]].map(([d, a]) => [d * P.e * mezcla(.3, 1, pinza((fuerza - .3) / .7)), a * (1 + .10 * ruido(t * 3.1, 4, d)) * fuerza]));
    k.save(); k.filter = `brightness(${Math.min(1.05, b * 1.05)})`; pinta(k, fosforoTostado()); k.restore();
    if (L) { k.drawImage(L, x, y, w, alto); k.save(); k.globalCompositeOperation = 'screen'; k.filter = `blur(${9 * P.e}px)`; k.globalAlpha = .22; k.drawImage(L, x, y, w, alto); k.restore(); }
  });
}
/** El fósforo nuevo, con luz de estudio, para rasparlo sobre papel claro: { luz, sombra }. La cabeza queda en CABEZA (base 720×1280). */
export const CABEZA = [60, 150];
export const fosforoNuevo = e => una('fosC', () => { const hacer = solo => {
  const s = new THREE.Scene(), u = 1 / (172 * e * S), f = fosforo(2, { heroe: true }); s.environment = una('envP', () => entornoProducto()); s.environmentIntensity = .55; s.environmentRotation.y = .8; f.rotation.z = Math.PI - 1.065; f.position.set((CABEZA[0] * S - W / 2) * u, (H / 2 - CABEZA[1] * S) * u, 0); s.add(f); const l = luzClave(-6, 7, 8, 3.6, '#FFF4E8', 5), orig = []; s.add(l);
  if (solo) { const m = una('nada', () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); f.traverse(q => { if (q.isMesh) { orig.push([q, q.material]); q.material = m; } }); const p = sombraEn('pared', .34); p.position.z = -.45; s.add(p); }
  const cam = new THREE.PerspectiveCamera(16, 1, .1, 100); cam.position.z = H * u / 2 / Math.tan(Math.PI / 22.5); const r = toma(W, H, s, cam, { N: 72, luz: l, radio: 1.2, apertura: .02, foco: V(0, 0, 0) }); orig.forEach(([q, m]) => { q.material = m; }); return r; }; return { luz: hacer(false), sombra: hacer(true) }; });
/** Marca que deja el fósforo al rasparlo: cientos de fibras finas que se queman. De x0 a x1, a la altura `y`. */
export function raspon(k, x0, x1, y) { k.save(); for (let i = 0; i < 1500; i++) { const a = x0 + (x1 - x0) * Math.pow(h2(i, 1), .92), l = 8 + 130 * Math.pow(h2(i, 2), 2.4), e = (h2(i, 3) + h2(i, 4) + h2(i, 7) - 1.5) / 1.5, xb = Math.min(x1, a + l); if (xb <= a) continue; const an = 11 * (.55 + .45 * Math.sin(a * .013 + 1) * Math.sin(a * .037)) * pinza((a - x0) / 60 + .25), p = h2(i, 5), z = pinza(1 - (x1 - xb) / 200); k.globalAlpha = .28 + .5 * h2(i, 8) * (1 - Math.abs(e)); k.fillStyle = z > .5 && p < .22 ? '#E2571A' : p < .5 ? '#3A1A10' : p < .85 ? '#6B2D1A' : '#9B4A2A'; k.fillRect(a * S, (y + e * an) * S, (xb - a) * S, (.35 + .8 * h2(i, 6)) * S); } k.restore(); }
// ---------- letras de oro ----------
/** Renglones de oro del mismo tamaño, con textura y una sombra que las despega de la pared. Medidas en la base de 720×1280. */
export const oro = (id, ls, x, y, max, { px = 112, salto = 98, nota = null } = {}) => una('oro' + id, () => {
  const t = lienzo(), k = t.getContext('2d'), q = lienzo(), z = q.getContext('2d'), n = lienzo(), m = n.getContext('2d'); let p = px * S; ls.forEach((l, i) => { p = Math.min(p, cabe(k, l, px * S, max * S, {}, nota && { ...nota, id: nota.id + i })); });
  letra(k, p); const g = k.createLinearGradient(-60 * S, 0, 640 * S, 0); g.addColorStop(0, '#B98647'); g.addColorStop(.25, '#D3A265'); g.addColorStop(.62, '#F0CE90'); g.addColorStop(1, '#FFEBC0'); k.fillStyle = g; ls.forEach((l, i) => k.fillText(l, x * S, (y + i * salto) * S));
  k.globalCompositeOperation = 'source-atop'; k.globalAlpha = .16; for (let i = 0; i < 2600; i++) { k.fillStyle = h2(i, 3) < .5 ? '#5a3410' : '#fff3d0'; k.fillRect(h2(i, 1) * W, h2(i, 2) * H, 1 + 3 * h2(i, 4), 1 + 2 * h2(i, 5)); }
  m.drawImage(t, 0, 0); m.globalCompositeOperation = 'source-in'; m.fillStyle = '#140802'; m.fillRect(0, 0, W, H); for (const [b, al] of [[54, .9], [26, .75], [12, .5]]) { z.filter = `blur(${b}px)`; z.globalAlpha = al; z.drawImage(n, 0, 0); } z.filter = 'none'; z.globalAlpha = 1; z.drawImage(t, 0, 0); return q; });
