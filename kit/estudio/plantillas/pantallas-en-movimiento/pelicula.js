// «Pantallas en movimiento»: arma la película con la composición del formato y la expone como window.pieza.
import { EN } from '/kit/estudio/escena/idioma.js';
import { palabras, revisa as mira, vista, FORMATO, W, H, REG, VERT } from './base.js';
import { F, C, carga, guion, luz, RELOJ, ESCENAS, LECTURA, segundoDe, GU, CI, anota } from './comun.js';
const S = await import(VERT ? './vertical.js' : './horizontal.js');
await carga();
function escena(f) {
  if (f < 20) return S.anios(f); if (f < 38) return S.anio(f); if (f === 38 || (f > 39 && f < 45) || f === 97) return S.escribeTrama(f); if (f < 97) return S.escribe(f); if (f < 128) return S.frase(f); if ([128, 130, 132, 134].includes(f)) return S.ventanasTrama(f); if (f < 168) return S.ventanas(f);
  if (f < 181) return S.peroMacro(f); if (f < 191) return S.pero(f); if (f < 218) return S.mira(f); if (f < 237) return S.nadie(f); if (f < 263) return S.iconos(f); if (f < 278) return S.manos(f); if (f < 290) return S.un(f); if (f < 320) return S.buen(f); if (f < 354) return S.lanza(f); if (f < 391) return luz(f); if (f < 408) return S.ojoOscuro(f); S.publica(f);
}
function dibuja(t) { const f = RELOJ[Math.max(0, Math.min(RELOJ.length - 1, Math.floor(t * 30 + 1e-6)))]; if (f >= 1000) return S.cierre(f - 1000); C.refl ??= S.refleja(); escena(f); guion(f); }
const fin = ESCENAS.at(-1), de = id => ESCENAS.find(e => e.id === id);
const pieza = window.pieza = {
  ancho: F.sal.width, alto: F.sal.height, fps: 30, dur: +(RELOJ.length / 30).toFixed(2), lienzo: F.sal, escenas: ESCENAS, reloj: RELOJ, async listo() { await document.fonts.ready; }, dibuja,
  momentos: [16, 30, 56, 80, 118, 150, 172, 186, 213, 230, 246, 270, 283, 305, 340, 365, 385, 402, 436].map(segundoDe).concat(fin.a + 1.4),
  revisa() {
    const D = [[90, 'caja'], [120, 'cada'], [213, 'muchos'], [230, 'clave'], [250, 'producto'], [270, 'empieza'], [285, 'un'], [305, 'buen'], [340, 'lanzamiento'], [366, 'y_todo'], [385, 'y_todo'], [402, 'empieza_2'], [436, 'video']];
    return mira({ lienzo: F.sal, pinta: dibuja, momentos: [...D.map(([f, escena]) => ({ t: segundoDe(f), escena })), { t: fin.b - .4, escena: 'cierre' }], lecturas: Object.entries(LECTURA).map(([id, s]) => { const e = de(id), n = EN.original ? e.textos[0].split(/\s+/).length : palabras(e.textos[0]); return { escena: id, s: e.textos[0], desde: 0, hasta: s, pide: .3 * n }; }) });
  },
};
vista(pieza);
