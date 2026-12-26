// La persona es una capa: el avatar, una foto recortada o un video. Las tres se mueven con las mismas poses y dicen dónde tienen la cabeza y los hombros, para que textos y objetos las sigan.
import * as THREE from 'three';
import { Muneco } from './muneco.js';
import { CAM, redondo } from './piezas.js';
import { limita, suave } from '/kit/estudio/escena/tiempo.js';
const aPx = (x, y, z) => { const k = CAM.alto / 1920 * (CAM.z - z) / (CAM.z - CAM.foco); return [540 + x / k, 960 - (y - CAM.y) / k]; }, enU = (n, z) => n * CAM.alto / 1920 * (CAM.z - z) / (CAM.z - CAM.foco), MESA = .48;
const CARA = 1.64, ANCLAS = { cabeza: [.5, .32, .16], hombros: [[.24, .6], [.76, .6]] }, PATRON = { cima: 2.33, hombro: [.5, .76] }; // PATRON: el avatar de fábrica; lo aprobado se compuso con él

/** Qué cara pide una pose: sirve para elegir la foto del gesto. */
const gesto = p => (p.ojo.tipo === 'cerrado' && (p.boca.curva ?? 0) < 0 ? 'dormida' : p.ojo.tipo === 'apretado' || p.boca.ab > 1 ? 'grita' : p.ojo.tipo === 'feliz' ? 'feliz' : p.cejas[0] < -.15 && p.boca.ab < .3 ? 'molesta' : p.boca.ab > .35 ? 'habla' : 'normal');

/** Foto o video en una malla que se dobla en el cuello. Si trae fondo, sale enmarcada como una tarjeta. */
class Lamina {
  constructor(F) {
    this.F = F; this.g = new THREE.Group(); const f = F.fuente('normal'), [cx, cy, r] = f.anclas.cabeza; this.marco = f.marco;
    const mat = new THREE.MeshStandardMaterial({ map: f.tex, roughness: 1, envMapIntensity: .3, side: 2, alphaTest: f.marco ? 0 : .5 }); this.mat = mat;
    if (f.marco) { // recorte alrededor de la persona, con borde blanco
      const k = .34 / (r * f.w), u0 = limita(cx - 2.3 * r), u1 = limita(cx + 2.3 * r), rh = r * f.w / f.h, v0 = limita(cy - 1.75 * rh), v1 = 1, w = (u1 - u0) * f.w * k, h = Math.min((v1 - v0) * f.h * k, 2.7), vb = v0 + h / (f.h * k), G = new THREE.ExtrudeGeometry(redondo(w, h, .09), { depth: .05, bevelEnabled: false, curveSegments: 12 }), p = G.attributes.position, uv = G.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, u0 + (p.getX(i) / w + .5) * (u1 - u0), 1 - (vb - (p.getY(i) / h + .5) * (vb - v0)));
      const borde = new THREE.MeshStandardMaterial({ color: '#fffdf6', roughness: .6 }), a = new THREE.Mesh(G, [mat, borde]), b = new THREE.Mesh(new THREE.ExtrudeGeometry(redondo(w + .09, h + .09, .13), { depth: .05, bevelEnabled: false, curveSegments: 12 }), borde); b.position.z = -.02; const c = new THREE.Group(); c.add(a, b); [a, b].forEach(o => { o.castShadow = o.receiveShadow = true; }); const cabY = h / 2 - (cy - v0) * f.h * k; c.position.set(((u0 + u1) / 2 - cx) * f.w * k, CARA - cabY, 0); this.g.add(c); this.placa = c; this.medidas = { cima: CARA - cabY + h / 2 + .045, base: CARA - cabY - h / 2, hombro: [Math.max(.5, w / 2), .76] };
    } else { const m = this.malla = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 20, 30), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.g.add(m); this.uv0 = m.geometry.attributes.uv.array.slice(); this.medidas = this.mide(f); }
  }
  mide(f) { const [cx, cy, r] = f.anclas.cabeza, k = .36 / (r * f.w), H = f.anclas.hombros; return { k, cima: CARA + (cy - f.arriba) * f.h * k, base: CARA - (f.abajo - cy) * f.h * k, hombro: [Math.min(.85, Math.abs(H[1][0] - H[0][0]) / 2 * f.w * k), CARA - ((H[0][1] + H[1][1]) / 2 - cy) * f.h * k] }; }
  anclas() { return this.medidas; }
  set(p) {
    const g = this.g, f = this.F.fuente(gesto(p)), apl = p.apl ?? 0, M = this.marco ? this.medidas : (this.medidas = this.mide(f)); this.mat.map = f.tex; g.scale.set(p.k * (1 + apl * .5), p.k * (1 - apl), p.k); g.rotation.set(0, (p.gy ?? 0) * .4, p.torso[2] * .8);
    g.position.set(p.pos[0], Math.min(p.pos[1], MESA - .1 - M.base * p.k), p.pos[2] + .1); // si la foto se corta en el pecho, baja hasta que el mostrador tape el corte
    if (this.marco) { g.rotation.z += p.cab[2] * .35; return; }
    const [cx, cy, r] = f.anclas.cabeza, P = this.malla.geometry.attributes.position, U = this.uv0, cue = CARA - .36 * 1.1, hom = Math.min(M.hombro[1] + .05, cue - .12), a = p.cab[2] * .8, cs = Math.cos(a), sn = Math.sin(a), re = (p.resp ?? 0) * .006;
    for (let i = 0; i < P.count; i++) { let x = (U[i * 2] - cx) * f.w * M.k, y = CARA + (U[i * 2 + 1] - (1 - cy)) * f.h * M.k; const w = suave(limita((y - hom) / (cue + .1 - hom))), dx = x * cs - (y - hom) * sn, dy = x * sn + (y - hom) * cs; x += (dx - x) * w + p.cab[1] * .16 * w; y += (hom + dy - y) * w - p.cab[0] * .14 * w; const an = limita(x / (w > .5 ? .5 : .95), -1, 1); P.setXYZ(i, x, y * (1 + re), .13 * Math.sqrt(1 - an * an * .9)); }
    P.needsUpdate = true; this.malla.geometry.computeVertexNormals();
  }
}
/** Lee lo que diga `persona` en pieza.json y devuelve { crea(), pon(segundo), anclas… }. */
export async function abrePersona(d = {}, { ruta, avisa }) {
  const tam = d.tamano ?? 1, [ox, oy] = d.posicion ?? [0, 0], tipo = d.tipo ?? 'avatar'; let crea = () => new Muneco(d.avatar), pon = async () => {}, real = false;
  if (tipo !== 'avatar') try { const F = tipo === 'video' ? await deVideo(d, ruta) : await deFoto(d, ruta); crea = () => new Lamina(F); pon = F.pon; real = true; if (!d.anclas) avisa('aviso', 'persona', 'Faltan las anclas de cabeza y hombros: usé unas al centro. Mide su foto y ponlas en "persona.anclas".'); } catch (e) { avisa('error', 'persona', `${e.message} Mientras tanto sale el avatar.`); }
  const ajusta = p => ({ ...p, k: p.k * tam, pos: [p.pos[0] + enU(ox, p.pos[2]), MESA + (p.pos[1] - MESA) * tam - enU(oy, p.pos[2]), p.pos[2]] });
  const lugar = (A, p, tope) => { const y = Math.min(p.pos[1], tope ? MESA - .1 - A.base * p.k : 9); return { cima: aPx(0, y + A.cima * p.k, p.pos[2])[1], hombroX: s => aPx(p.pos[0] + s * A.hombro[0] * p.k, 0, p.pos[2])[0], hombroY: aPx(0, y + A.hombro[1] * p.k, p.pos[2])[1] }; };
  return {
    pon, avatar: !real,
    crea() { const m = crea(), pone = m.set.bind(m); m.set = (p, a = p) => pone(ajusta(p), ajusta(a)); m.avatar = !real;
      /** Cuánto se apartan de lo aprobado, en px: la coronilla (hacia arriba), el hombro de ese lado y la altura de los hombros. */
      m.corre = (p, lado = -1) => { const A = m.anclas(), q = lugar(A, ajusta(p), A.base != null), n = lugar(PATRON, p); return { sube: Math.min(0, q.cima - n.cima), x: q.hombroX(lado) - n.hombroX(lado), y: q.hombroY - n.hombroY }; }; return m; },
  };
}
// ---------- de dónde sale la imagen ----------
/** Quita un color parejo de fondo (pantalla verde) y mira si la imagen quedó recortada. */
function limpia(c, color) {
  const x = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height; if (color) { const q = new THREE.Color(color).getHexString(), K = [0, 2, 4].map(i => parseInt(q.slice(i, i + 2), 16)), im = x.getImageData(0, 0, W, H), D = im.data, cb = (r, g, b) => -.169 * r - .331 * g + .5 * b, cr = (r, g, b) => .5 * r - .419 * g - .081 * b, kb = cb(...K), kr = cr(...K), max = K.indexOf(Math.max(...K)); for (let i = 0; i < D.length; i += 4) { const d = Math.hypot(cb(D[i], D[i + 1], D[i + 2]) - kb, cr(D[i], D[i + 1], D[i + 2]) - kr); D[i + 3] = Math.min(D[i + 3], limita((d - 34) / 26) * 255); if (d < 110) { const o = [0, 1, 2].filter(j => j !== max), t = Math.max(D[i + o[0]], D[i + o[1]]); D[i + max] = Math.min(D[i + max], t); } } x.putImageData(im, 0, 0); }
  return c;
}
function analiza(c) { // caja de lo que se ve, y si las esquinas de arriba están vacías
  const n = 120, m = Math.max(2, Math.round(n * c.height / c.width)), q = document.createElement('canvas'); q.width = n; q.height = m; const x = q.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, n, m); const D = x.getImageData(0, 0, n, m).data; let a = m, b = 0; for (let y = 0; y < m; y++) for (let i = 0; i < n; i++) if (D[(y * n + i) * 4 + 3] > 127) { a = Math.min(a, y); b = Math.max(b, y + 1); } const vacia = i => D[i * 4 + 3] < 30; return { marco: !(vacia(1) || vacia(n - 2)), arriba: a / m, abajo: b / m };
}
const lienzo = (im, w, h) => { const k = Math.min(1, 1600 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, c.width, c.height); return c; };
const textura = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
async function deFoto(d, ruta) {
  if (!d.archivo) throw new Error('Falta "persona.archivo", la foto.');
  const una = async v => { const o = typeof v === 'string' ? { archivo: v } : v, im = new Image(); im.src = ruta(o.archivo); await im.decode().catch(() => { throw new Error(`No pude abrir la foto «${o.archivo}».`); }); const c = limpia(lienzo(im, im.naturalWidth, im.naturalHeight), d.quitaColor), q = analiza(c); return { tex: textura(c), w: c.width, h: c.height, ...q, anclas: { ...ANCLAS, ...d.anclas, ...o.anclas } }; };
  const base = await una(d.archivo), G = {}; for (const [k, v] of Object.entries(d.gestos ?? {})) if (v) G[k] = await una(v); return { fuente: g => G[g] ?? base, pon: async () => {} };
}
async function deVideo(d, ruta) {
  if (!d.archivo) throw new Error('Falta "persona.archivo", el video.'); const desde = d.desde ?? 0, M = await deCuadros(d.archivo) ?? await deEtiqueta(d.archivo, ruta), primero = await M.trae(desde), c = lienzo(primero, M.w, M.h), t = textura(limpia(c, d.quitaColor)), f = { tex: t, w: c.width, h: c.height, ...analiza(c), anclas: { ...ANCLAS, ...d.anclas } }; let puesto = desde;
  return { fuente: () => f, async pon(s) { if (s === puesto) return; const q = await M.trae(desde + s), x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.drawImage(q, 0, 0, c.width, c.height); limpia(c, d.quitaColor); t.needsUpdate = true; puesto = s; } };
}
/** Con las órdenes de estudio.mjs, los cuadros ya vienen listos y exactos (escena/toma.js). Ese archivo cambia el sombreado de three.js al cargarse: aquí se deja como estaba. */
async function deCuadros(archivo) {
  if (/\.webm$/i.test(archivo) || !new URLSearchParams(location.search).get('pieza')) return null; const S = THREE.ShaderChunk, a = S.shadowmap_pars_fragment;
  try { const { abreToma } = await import('/kit/estudio/escena/toma.js'), T = await abreToma(archivo, 30); return { w: T.w, h: T.h, async trae(s) { await T.trae(s, s); return T.cuadro(s); } }; } catch { return null; } finally { S.shadowmap_pars_fragment = a; }
}
/** Sin preparar: lo abre el navegador y busca cada cuadro. Un WebM con transparencia conserva el recorte. */
async function deEtiqueta(archivo, ruta) {
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = ruta(archivo); await new Promise((ok, mal) => { v.onloadeddata = ok; v.onerror = () => mal(new Error(`El navegador no pudo abrir el video «${archivo}». Pásalo a MP4 (H.264) o a WebM.`)); });
  const n = Math.max(1, Math.floor(v.duration * 30)), cual = s => { const q = Math.max(1, 2 * n - 2), i = ((Math.floor(s * 30 + 1e-3) % q) + q) % q; return i >= n ? q - i : i; }; // pasado el final, va y vuelve
  return { w: v.videoWidth, h: v.videoHeight, async trae(s) { const t = Math.min(v.duration - .01, (cual(s) + .5) / 30); if (Math.abs(v.currentTime - t) > 1e-4) { const listo = new Promise(ok => { v.onseeked = ok; }); v.currentTime = t; await listo; } return v; } };
}
