// La persona es una capa: el avatar que viene con la plantilla o un video tuyo. Las dos entregan lo mismo: una imagen recortada por cuadro y dónde están la cabeza, los hombros y las manos.
// Todo en metros de la sala: la cabeza va siempre en CABEZA, y la cámara de escenas.js se cuelga de ahí.
import * as T from 'three';
import { limita } from '/kit/estudio/escena/tiempo.js';
import { aReal } from './datos.js';
const CABEZA = [0, .6844], CARA = .108, ALTO_CABEZA = .152, ESC = 850; // CARA: mitad del ancho de la cara; ESC: píxeles por metro para "posicion"
const ANCLAS = { cabeza: [.5, .32, .12], hombros: [[.24, .52], [.76, .52]] };

/** Video VP9 en IVF, cuadro exacto y en cualquier orden. Arriba viene el color y abajo la transparencia. Es el formato del avatar y el que deja recorta.py. */
class Ivf {
  constructor(buf) {
    const v = new DataView(buf); if (v.getUint32(0) !== 0x444b4946) throw new Error('El archivo .ivf está dañado.'); this.w = v.getUint16(12, true); this.h = v.getUint16(14, true); this.fps = v.getUint32(16, true) / v.getUint32(20, true); this.F = []; let p = v.getUint16(6, true);
    while (p + 12 <= buf.byteLength) { const n = v.getUint32(p, true); if (p + 12 + n > buf.byteLength) break; const d = new Uint8Array(buf, p + 12, n); this.F.push({ d, clave: (d[0] & 0x0c) === 0 }); p += 12 + n; } this.n = this.F.length; this.va = -1; this.espera = new Map(); this.hechos = new Map();
  }
  abre() { if (!('VideoDecoder' in window)) throw new Error('Este navegador no sabe leer el video de la persona. Usa Chrome o Edge al día.'); this.dec?.close(); this.dec = new VideoDecoder({ output: f => { const k = Math.round(f.timestamp / 1000), e = this.espera.get(k); if (e) { this.espera.delete(k); e.ok(f); } else f.close(); }, error: e => { this.mal = e; for (const x of this.espera.values()) x.mal(e); this.espera.clear(); } }); this.dec.configure({ codec: 'vp09.00.51.08', codedWidth: this.w, codedHeight: this.h, hardwareAcceleration: 'prefer-software', optimizeForLatency: true }); }
  async trae(i) { // un VideoFrame; quien lo pide lo cierra
    let k = i; while (k > 0 && !this.F[k].clave) k--; if (!this.dec || this.dec.state === 'closed' || i <= this.va || k > this.va + 1) { this.abre(); this.va = k - 1; }
    const p = new Promise((ok, mal) => this.espera.set(i, { ok, mal })); for (let j = this.va + 1; j <= i; j++) this.dec.decode(new EncodedVideoChunk({ type: this.F[j].clave ? 'key' : 'delta', timestamp: j * 1000, data: this.F[j].d })); this.va = i;
    const r = setTimeout(() => { this.dec.flush().catch(() => {}); this.va = 1e9; }, 6000); try { return await p; } finally { clearTimeout(r); } // si el decodificador se guarda el cuadro, se le pide todo
  }
}
/** Un video cualquiera. Con las órdenes de estudio.mjs los cuadros ya vienen listos (escena/toma.js); sin ellas, o si es WebM con transparencia, lo abre el navegador. */
async function deCuadros(archivo) {
  if (/\.webm$/i.test(archivo) || !new URLSearchParams(location.search).get('pieza')) return null; const S = T.ShaderChunk, a = S.shadowmap_pars_fragment; // toma.js cambia el sombreado de three.js al cargarse: aquí se deja como estaba
  try { const { abreToma } = await import('/kit/estudio/escena/toma.js'), M = await abreToma(archivo, 30); return { w: M.w, h: M.h, async trae(s) { await M.trae(s, s); return M.cuadro(s); } }; } catch { return null; } finally { S.shadowmap_pars_fragment = a; }
}
async function deEtiqueta(archivo, ruta) {
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = ruta(archivo); await new Promise((ok, mal) => { v.onloadeddata = ok; v.onerror = () => mal(new Error(`No pude abrir el video «${archivo}». Mira que el nombre esté bien escrito; si está, pásalo a MP4 (H.264) o a WebM.`)); });
  const n = Math.max(1, Math.floor(v.duration * 30)), cual = s => { const q = Math.max(1, 2 * n - 2), i = ((Math.floor(s * 30 + 1e-3) % q) + q) % q; return i >= n ? q - i : i; }; // pasado el final, va y vuelve
  return { w: v.videoWidth, h: v.videoHeight, async trae(s) { const t = Math.min(v.duration - .01, (cual(s) + .5) / 30); if (Math.abs(v.currentTime - t) > 1e-4) { const listo = new Promise(ok => { v.onseeked = ok; }); v.currentTime = t; await listo; } return v; } };
}
/** ¿Viene recortada? Mira las esquinas de arriba, dónde empieza la persona y si el borde de abajo la corta. */
function analiza(im, w, h, clave) {
  const n = 120, m = Math.max(2, Math.round(n * h / w)), c = document.createElement('canvas'); c.width = n; c.height = m; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, n, m); const D = x.getImageData(0, 0, n, m).data;
  if (clave) { const cb = (r, g, b) => -.169 * r - .331 * g + .5 * b, cr = (r, g, b) => .5 * r - .419 * g - .081 * b, a = cb(...clave), b = cr(...clave); for (let i = 0; i < D.length; i += 4) if (Math.hypot(cb(D[i], D[i + 1], D[i + 2]) - a, cr(D[i], D[i + 1], D[i + 2]) - b) < 46) D[i + 3] = 0; }
  let arriba = m, abajo = 0; for (let y = 0; y < m; y++) { let k = 0; for (let i = 0; i < n; i++) k += D[(y * n + i) * 4 + 3] > 127; if (k > 2) { arriba = Math.min(arriba, y); abajo = y + 1; } } const vacia = i => D[i * 4 + 3] < 30; return { marco: !(vacia(1) && vacia(n - 2)), arriba: arriba / m, abajo: abajo / m };
}
const FS = `varying vec2 u; uniform sampler2D t; uniform int modo; uniform vec3 clave,ropa; uniform float tinte,radio,borde,lados; uniform vec4 caja; uniform vec2 tam;
vec3 li(vec3 c){ return pow(max(c,0.),vec3(2.2)); } vec3 no(vec3 c){ return pow(max(c,0.),vec3(1./2.2)); }
void main(){ vec4 c;
  if(modo==0){ float e=.75/tam.y; vec2 p=vec2(u.x,.5+clamp(u.y,e,1.-e)*.5), q=vec2(u.x,clamp(u.y,e,1.-e)*.5); vec3 z=texture2D(t,q).rgb; float a=clamp((z.r-.03)*1.06,0.,1.); c=vec4(min(texture2D(t,p).rgb,vec3(a)),a);
    if(tinte>.5&&a>.01){ float k=smoothstep(.25,.75,(z.r-z.b)/(z.r*.93)); vec3 l=li(c.rgb/a); k*=smoothstep(.5,.78,l.g/max(l.r,1e-4)); l*=ropa; l/=1.+.30*max(l.r,max(l.g,l.b)); c.rgb=mix(c.rgb,no(l)*a,k); } } // en el video del avatar, el azul de la parte de abajo dice qué es ropa
  else { vec2 q=u; float a=1.; if(modo==3){ vec2 p=(u-.5)*tam, h=tam*.5; float d=length(max(abs(p)-h+radio,0.))-radio; a=1.-smoothstep(-1.4,0.,d); float de=1.-smoothstep(-borde-1.,-borde+.6,length(max(abs(p)-h+radio,0.))-radio); vec2 z=(p/(h-borde)+1.)*.5; q=mix(caja.xy,caja.zw,clamp(z,0.,1.)); c=mix(vec4(1.,.99,.965,1.),vec4(texture2D(t,q).rgb,1.),de)*a; }
    else { c=texture2D(t,q); if(modo==2){ vec3 r=c.rgb*255., k=clave; vec2 f=vec2(dot(r,vec3(-.169,-.331,.5)),dot(r,vec3(.5,-.419,-.081)))-vec2(dot(k,vec3(-.169,-.331,.5)),dot(k,vec3(.5,-.419,-.081))); float d=length(f); a=smoothstep(34.,62.,d); if(d<118.){ if(k.g>=k.r&&k.g>=k.b) c.g=min(c.g,max(c.r,c.b)); else c.b=min(c.b,max(c.r,c.g)); } c=vec4(c.rgb*a,a); } } }
  if(lados>.5&&modo<3) c*=smoothstep(0.,.045,u.x)*smoothstep(0.,.045,1.-u.x); gl_FragColor=c; }`;

export class Persona {
  /** d: lo que diga "persona" en pieza.json. Si el video falla, avisa y sale el avatar. */
  constructor(motor, d, { ruta, avisa }) { Object.assign(this, { m: motor, d, ruta, avisa, tam: d.tamano ?? 1, rm: ALTO_CABEZA, corre: (d.posicion ?? [0, 0]).map(v => v / ESC) }); }
  async abre() {
    if ((this.d.tipo ?? 'avatar') !== 'avatar') try { await this.video(); return this; } catch (e) { this.avisa('error', 'persona', `${e.message} Mientras tanto sale el avatar.`); }
    await this.avatar(); return this;
  }
  pase(w, h, un) { const r = Math.min(1, 1760 / Math.max(w, h * .62)); this.rt = new T.WebGLRenderTarget(Math.round(w * r), Math.round(h * r), { type: T.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: 4 }); this.mat = new T.ShaderMaterial({ vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: FS, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries({ t: null, modo: 0, clave: new T.Vector3(), ropa: new T.Vector3(1, 1, 1), tinte: 0, lados: 0, radio: 0, borde: 0, caja: new T.Vector4(0, 0, 1, 1), tam: new T.Vector2(this.rt.width, this.rt.height), ...un }).map(([k, value]) => [k, { value }])) }); }
  async pon(im) { const b = await createImageBitmap(im, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' }), t = this.m.textura(b, false); this.mat.uniforms.t.value = t; this.m.pase(this.mat, this.rt); t.dispose(); b.close(); }
  get tex() { return this.rt.texture; }

  async avatar() {
    const de = f => fetch(new URL(`persona/${f}`, import.meta.url)).then(r => { if (!r.ok) throw new Error(`Falta persona/${f}, que viene en la plantilla: copia la carpeta completa.`); return r; }), [j, buf] = await Promise.all([de('avatar.json').then(r => r.json()), de('avatar.ivf').then(r => r.arrayBuffer())]), v = new Ivf(buf), k = this.tam, m = j.marco, ropa = this.d.avatar?.ropa; this.j = j; this.esAvatar = true;
    const lin = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2), a = lin('#5f6636'); let tinte = null; if (ropa) { if (/^#[0-9a-f]{6}$/i.test(ropa)) tinte = lin(ropa).map((x, i) => Math.min(6, x / a[i])); else this.avisa('error', 'persona', `"avatar.ropa" es «${ropa}» y tiene que ser un color como #93402a.`); }
    this.pase(v.w, v.h / 2, { modo: 0, ...(tinte && ropa.toLowerCase() !== '#5f6636' ? { tinte: 1, ropa: new T.Vector3(...tinte) } : {}) });
    this.marco = [CABEZA[0] + (m[0] - CABEZA[0]) * k + this.corre[0], CABEZA[1] + (m[1] - CABEZA[1]) * k - this.corre[1], m[2] * k, m[3] * k]; this.caja = [this.marco[0], this.marco[1] + this.marco[3], this.marco[2], this.marco[3]]; this.cima = .172 * k; this.pie = null; let va = -1;
    this.pide = async (t, b) => { const i = limita(Math.round(b * v.fps), 0, v.n - 1); if (i === va) return; const f = await v.trae(i); await this.pon(f); f.close(); va = i; };
    const en = (k2, i) => { const L = j[k2]; return [L[i * 2] / 2000, L[i * 2 + 1] / 2000]; }; this.punto = (k2, b) => { if (k2 === 'ojos' || k2 === 'boca') { const c = en('cabeza', limita(Math.round(b * v.fps), 0, v.n - 1)); return [c[0], c[1] + (k2 === 'ojos' ? -.0029 : .0453)]; } const f = limita(b * v.fps, 0, v.n - 1), i = Math.floor(f), p = en(k2, i), q = en(k2, Math.min(v.n - 1, i + 1)); return p.map((x, z) => x + (q[z] - x) * (f - i)); };
  }
  async video() {
    const d = this.d; if (!d.archivo) throw new Error('Falta "persona.archivo", el nombre de tu video.'); const ivf = /\.ivf$/i.test(d.archivo), desde = d.desde ?? 0; let M; if (ivf) { const r = await fetch(this.ruta(d.archivo)); if (!r.ok) throw new Error(`No encontré «${d.archivo}».`); M = new Ivf(await r.arrayBuffer()); } else M = await deCuadros(d.archivo) ?? await deEtiqueta(d.archivo, this.ruta);
    const w = M.w, h = ivf ? M.h / 2 : M.h, clave = d.quitaColor ? [1, 3, 5].map(i => parseInt(d.quitaColor.slice(i, i + 2), 16)) : null, A = Array.isArray(d.anclas) ? d.anclas.map(a => ({ t: 0, ...ANCLAS, ...a })).sort((a, b) => a.t - b.t) : [{ t: 0, ...ANCLAS, ...d.anclas }]; if (!d.anclas) this.avisa('aviso', 'persona', 'Faltan las anclas de cabeza y hombros: usé unas al centro. Mídelas en el primer cuadro y ponlas en "persona.anclas".');
    const f0 = await M.trae(ivf ? Math.min(M.n - 1, Math.round(desde * M.fps)) : desde), q = ivf ? { marco: false, arriba: d.arriba ?? null, abajo: 1 } : analiza(f0, w, h, clave); f0.close?.();
    const [cx, cy, r] = A[0].cabeza; if (![cx, cy, r].every(v => v > 0 && v < 1)) throw new Error('"persona.anclas.cabeza" va de 0 a 1: [centro x, centro y, mitad del ancho de la cara].');
    let an = CARA / r; const al = () => an * h / w; if (!q.marco && q.arriba != null && (cy - q.arriba) * al() > .20) an *= .20 / ((cy - q.arriba) * al()); an *= this.tam; const H = al(), X0 = CABEZA[0] + this.corre[0] - cx * an, Y1 = CABEZA[1] - this.corre[1] + cy * H; this.caja = [X0, Y1, an, H]; // el cuadro completo del video, en metros
    if (q.marco) { // con su fondo: enmarcada como una tarjeta
      const u0 = limita(cx - 3.1 * r), u1 = limita(cx + 3.1 * r), rh = r * w / h, v0 = limita(cy - 2.05 * rh), v1 = limita(cy + 6.4 * rh), b = .012, cw = (u1 - u0) * an, ch = (v1 - v0) * H; this.marco = [X0 + u0 * an - b, Y1 - v1 * H - b, cw + 2 * b, ch + 2 * b]; const pw = Math.min(1500, Math.round((u1 - u0) * w * 1.25)), ph = Math.round(pw * this.marco[3] / this.marco[2]), px = pw / this.marco[2]; this.pase(pw, ph, { modo: 3, caja: new T.Vector4(u0, 1 - v1, u1, 1 - v0) }); const k = this.rt.width / pw; this.mat.uniforms.borde.value = b * px * k; this.mat.uniforms.radio.value = .045 * px * k; this.cima = Y1 - v0 * H + b - CABEZA[1]; this.pie = null; this.tarjeta = true;
    } else { this.pase(w, h, { lados: 1, modo: ivf ? 0 : clave ? 2 : 1, clave: new T.Vector3(...(clave ?? [0, 0, 0])) }); this.marco = [X0, Y1 - H, an, H]; this.cima = q.arriba == null ? .175 * this.tam : Y1 - q.arriba * H - CABEZA[1]; this.pie = Y1 - q.abajo * H; }
    let va = null; const n = M.n; this.pide = async t => { const s = desde + t, i = ivf ? (z => (z >= n ? 2 * n - 2 - z : z))(Math.floor(s * M.fps + 1e-3) % Math.max(1, 2 * n - 2)) : s; if (i === va) return; const f = await M.trae(i); await this.pon(f); f.close?.(); va = i; };
    this.punto = (k, b) => { const s = desde + aReal(b); let i = 0; while (i < A.length - 1 && s >= A[i + 1].t) i++; const a = A[i], z = A[Math.min(A.length - 1, i + 1)], f = z.t > a.t ? limita((s - a.t) / (z.t - a.t)) : 0, de = o => (k === 'cabeza' ? o.cabeza : k === 'hombroI' ? o.hombros[0] : k === 'hombroD' ? o.hombros[1] : k === 'ojos' ? o.ojos ?? [o.cabeza[0], o.cabeza[1] - .06 * o.cabeza[2] * w / h] : k === 'boca' ? o.boca ?? [o.cabeza[0], o.cabeza[1] + .72 * o.cabeza[2] * w / h] : o[k] ?? [o.hombros[k === 'manoI' ? 0 : 1][0] + (k === 'manoI' ? -1.4 : 1.4) * o.cabeza[2], o.hombros[0][1] + .5 * o.cabeza[2] * w / h]), p = de(a), u = de(z); return [p[0] + (u[0] - p[0]) * f, p[1] + (u[1] - p[1]) * f]; };
  }
  /** Dónde está un punto del cuerpo, en metros de la sala. b: segundo de la coreografía. */
  ancla(k, b) { const p = this.punto(k, b), c = this.caja; return [c[0] + p[0] * c[2], c[1] - p[1] * c[3]]; }
}
