// La página: cumple kit/estudio/CONTRATO.md. Con ?ver se reproduce en el navegador; ?t=3.2 la deja quieta en ese segundo.
import { D, F, ESCENAS, DUR, LETRA, avisa, avisos, ruta, reloj, q } from './datos.js';
import { letrasListas, letraPedida, claseDe, soloProbada } from '/kit/estudio/escena/datos.js';
import { inicia, pinta } from './motor.js';
import { recorrido, pasadas as cuantas } from '/kit/estudio/escena/pasadas.js';
import { marcas } from './piezas.js';
import { abrePersona } from './persona.js';
import { F as HACE, PAUSA, reparte, traeObjeto } from './pelicula.js';
import { revisaPieza } from './revisa.js';
const FPS = 30, escala = +q.get('escala') || 1, par = v => Math.max(2, Math.round(v * escala / 2) * 2), ancho = par(F.W), alto = par(F.H), PASADAS = +q.get('pasadas') || 0, cv = inicia(ancho, alto); document.body.append(cv);
let gente; const letra = new FontFace('Letra', `url("${LETRA.archivo}")`, { weight: '100 900' }), hechas = new Map(), suelta = e => e.traverse(o => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => m.dispose()); } if (o.isLight && o.shadow?.map) { o.shadow.map.dispose(); o.shadow.map = null; } });
const listo = (() => { let p; return () => p ||= (async () => {
  const pedida = await letraPedida('titulo', 'Letra', [{ peso: LETRA.peso }]); if (!pedida) await letra.load().then(f => document.fonts.add(f)).catch(() => avisa('error', 'letra', `No pude abrir la letra «${D.letra?.archivo}». Sale otra.`)); marcas.letra.peso = LETRA.peso; soloProbada(); await letrasListas({ Letra: { clase: pedida ? claseDe('titulo') : 'sans', pesos: [{ peso: LETRA.peso }] } }); if (D.marca.logo) await fetch(D.marca.logo).then(r => { if (!r.ok) throw 0; }).catch(() => { avisa('error', 'marca', `No encontré el logo «${D.marca.logo.split('/').pop()}». Sale el nombre.`); D.marca.logo = null; });
  if (D.maquina?.figura) await fetch(ruta(D.maquina.figura)).then(r => { if (!r.ok) throw 0; }).catch(() => { avisa('error', 'maquina', `No encontré «${D.maquina.figura}». Sale el robot.`); D.maquina.figura = null; });
  gente = await abrePersona(D.persona, { ruta, avisa }); await traeObjeto().catch(() => { avisa('error', 'objeto', `No pude abrir «${D.objeto.archivo ?? ''}». Sale el cactus.`); D.objeto = { tipo: 'cactus' }; return traeObjeto(); }); reparte(gente, escala);
})(); })();
/** Arma una escena. Se guardan dos: el video va en orden y así no se acumula memoria. */
async function escena(e) { if (hechas.has(e.id)) return hechas.get(e.id); while (hechas.size > 1) { const [k, v] = hechas.entries().next().value; suelta(v.e); hechas.delete(k); } marcas.lista = []; PAUSA.x = 0; const s = await HACE[e.id](); s.textos = marcas.lista; hechas.set(e.id, s); return s; }
const cual = t => ESCENAS.findLast(e => t >= e.a - 1e-6) ?? ESCENAS[0];
async function dibuja(t, { pasadas = PASADAS, obturador = .5 / FPS } = {}) {
  await listo(); t = Math.min(Math.max(0, t), DUR - 1e-3); const e = cual(t), s = await escena(e), pone = z => { const r = z - e.a, w = reloj(e, r); PAUSA.x = r - w; s.paso(w); }; await gente.pon(t);
  pasadas ||= cuantas(obturador ? recorrido({ raiz: s.e, cam: s.cam, mueve: pone, a: t, b: t + obturador, ancho, alto }) : 0);
  pinta(s.e, s.cam, (i, n) => { if (obturador || !i) pone(t + obturador * i / n); s.luz.mueve(i, n); return s.cam; }, { n: pasadas, w: ancho, h: alto, vista: F.vista, ...s.op }); return s; // el tiempo avanza dentro del cuadro: desenfoque de movimiento real
}
const NOTAS = { gancho: 'El propio video sale mal: torcido y con el letrero descolgado', tropiezo: 'Corte seco: se lastima con el objeto. El sol ya bajó', olvido: 'Se le va la frase', cansancio: 'Ya es de noche y sigue grabando', cuenta: 'Las doce tomas juntas son la tarde entera', pedido: 'Se lo pide a la IA por chat y vuelve el día', revisa: 'Las tomas entran en la máquina', elige: 'Las repetidas se caen y queda la buena', silencios: 'Salen los silencios y la persona queda entera', subtitulos: 'El subtítulo entra palabra por palabra', escena: 'La frase se vuelve una escena propia', revision: 'Guías de zona segura', resultado: 'El plano del gancho se arregla solo', cierre: 'Marca, frase y llamada, quietas' };
const textos = e => [e.etiqueta, e.titulo, e.carpeta, e.mensaje, e.grito, e.frase, e.cinta, e.dice, e.subtitulo, e.placa, e.llamada, e.id === 'cierre' ? [D.palabra, D.marca.cuenta] : null].flat().filter(Boolean);
window.pieza = { ancho, alto, fps: FPS, dur: DUR, lienzo: cv, listo, dibuja, escenas: ESCENAS.map((e, i) => ({ id: String(i + 1).padStart(2, '0'), nombre: e.id, a: e.a, b: e.b, nota: NOTAS[e.id], textos: textos(e) })), revisa: async () => { await listo(); return [...avisos, ...await revisaPieza({ ESCENAS, F, DUR, dibuja, ancho, alto, D })]; } };
if (q.has('ver')) { await listo(); const t0 = performance.now(), fijo = q.get('t'); for (;;) { await dibuja(fijo != null ? +fijo : (performance.now() - t0) / 1000 % DUR, { pasadas: fijo != null ? PASADAS : 6 }); if (fijo != null) break; await new Promise(requestAnimationFrame); } }
