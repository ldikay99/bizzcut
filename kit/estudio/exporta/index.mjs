// Exportador del estudio: del lienzo al MP4, sin capturar la pantalla. Uso y firmas: LEEME.md.
import fs from 'node:fs';
import path from 'node:path';
import { perfil } from './medir.mjs';
import { ErrorExporta, RAIZ, anuncia, borra, memoriaLibre, nucleos, otrosExportadores, temporal, vigila } from './sistema.mjs';
import { abrePieza, cerrar, suelta, toma } from './navegador.mjs';
import { abreTramo, ajusta as ajustaCalidad, calidad, coloca, junta, tieneX264, une, verifica } from './codifica.mjs';

export { ErrorExporta, cerrar };
const nota = process.env.EXPORTA_DETALLE ? (...a) => console.log(`   [${(performance.now() / 1000).toFixed(1)}]`, ...a) : () => {};   // para buscar demoras
const LARGO = 4;               // segundos por tramo: múltiplo de 2, que es cada cuánto va un cuadro clave
const INTENTOS = 3, GB = 1024 ** 3, POR_CUADRO = 1000 * (+process.env.ESPERA || 60);   // tope de un cuadro: pasado eso, la página está colgada

/** Abre la página, hace algo con ella y la cierra pase lo que pase. */
async function conPieza(pagina, consulta, opciones, hacer) {
  const s = await toma(opciones);
  try { const pz = await abrePieza(s.chrome, s.servidor, pagina, consulta); try { return await hacer(pz, s); } finally { await pz.cierra(); } }
  finally { suelta(); }
}

/** Evalúa una expresión en la página ya lista: «pieza.escenas», «pieza.revisa()»… Devuelve datos de JSON. */
export function evaluar(pagina, consulta, expresion, opciones = {}) {
  return conPieza(pagina, consulta, opciones, pz => pz.llama(x => (0, eval)(`(${x})`), expresion));
}

/** Imágenes de esos segundos: [{ t, ancho, alto, tipo, datos: Buffer }]. `segundos` también puede ser una expresión que la página resuelve, con números u objetos { t, … } cuyos datos vuelven con la foto; o una función que da cualquiera de las dos cuando estén: la página se abre mientras tanto. */
export function cuadros(pagina, consulta, segundos, { ancho, tipo = 'image/png', ...opciones } = {}) {
  return conPieza(pagina, consulta, opciones, async (pz, s) => {
    const fotos = []; if (typeof segundos === 'function') segundos = await segundos();
    for (const s_ of typeof segundos === 'string' ? await pz.llama(x => (0, eval)(`(${x})`), segundos) : segundos) {
      const { t, ...mas } = typeof s_ === 'object' ? s_ : { t: s_ };
      let datos; const b = s.servidor.buzon(async req => { datos = await junta(req); });
      try { fotos.push({ ...mas, t, tipo, ...await pz.llama(o => window.__exporta.foto(o), { url: b.ruta, t, ancho, tipo }), datos }); } finally { b.cierra(); }
    }
    return fotos;
  });
}

// ---------- exportar ----------
const leeTramo = t => { const [a, b] = Array.isArray(t) ? t : String(t).split('-'); return [+a, +b]; };

function prepara(j, i) {
  if (!j?.pagina || !j.salida) throw new ErrorExporta(`Al trabajo ${i + 1} le falta «pagina» o «salida».`, 'mira los ejemplos de kit/estudio/exporta/LEEME.md.');
  if (j.audio && !fs.existsSync(j.audio)) throw new ErrorExporta(`No existe el audio «${j.audio}».`, 'revisa la ruta.');
  if (j.tramo) { const [a, b] = leeTramo(j.tramo); if (!(a >= 0 && b > a)) throw new ErrorExporta(`tramo «${j.tramo}» no es válido.`, 'escribe segundos, por ejemplo [3, 8] o "3-8".'); }
  return { ...j, i, cal: calidad(j.calidad), carpeta: fs.mkdtempSync(path.join(temporal(), 'video-')), tramos: null, cola: [], puestos: 0, hechos: 0, total: 0, error: null };
}

/** Con los datos de la página ya se sabe cuántos cuadros son, por qué camino van y cómo se parten. */
async function parte(tr, pz, caminos) {
  const { ancho, alto, dur } = pz.datos, fps = +tr.fps || pz.datos.fps;
  if (!(dur > 0)) throw new ErrorExporta(`«${tr.pagina}» no dice cuánto dura.`, 'pon pieza.dur en segundos.');
  if (ancho % 2 || alto % 2 || !ancho || !alto) throw new ErrorExporta(`El lienzo de «${tr.pagina}» mide ${ancho}×${alto}; H.264 pide medidas pares.`, 'cambia la escala o redondea el lienzo a un número par.');
  const total = Math.round(dur * fps), [a, b] = tr.tramo ? leeTramo(tr.tramo).map(s => Math.min(total, Math.round(s * fps))) : [0, total];
  if (b <= a) throw new ErrorExporta(`El tramo pedido queda fuera de «${tr.pagina}», que dura ${dur} s.`, 'pide segundos dentro de esa duración.');
  if (tr.cal.recomprime && !await tieneX264()) { console.warn('  Este ffmpeg no trae libx264: el video sale en calidad «maxima» y pesa más. Instala un ffmpeg completo para que salga liviano.'); tr.cal = calidad('maxima'); }
  // A la página se le pide casi sin pérdida si después se recomprime.
  const cal = ajustaCalidad(tr.cal, ancho, alto, fps), calPagina = cal.recomprime ? ajustaCalidad(calidad('maxima'), ancho, alto, fps) : cal, p = await pz.llama(o => window.__exporta.prepara(o), { caminos, ancho, alto, fps, cal: calPagina });
  Object.assign(tr, { fpsReal: fps, ancho, alto, cal, calPagina, desde: a, total: b - a, camino: p.camino, formato: p.formato, vuelta: (tr.vuelta || 0) + 1, listos: 0, tramos: [] });
  const largo = Math.round(LARGO * fps);
  for (let f = a; f < b; f += largo) { const k = tr.tramos.length; tr.tramos.push({ k, desde: f, n: Math.min(largo, b - f), hechos: 0, intentos: 0, archivo: path.join(tr.carpeta, `v${tr.vuelta}_${String(k).padStart(4, '0')}.h264`) }); }
  tr.cola = [...tr.tramos];
}

/** Un tramo de principio a fin en su pestaña. Devuelve cuánto se fue en cada etapa. */
export async function haceTramo(tr, tm, pz, s, { hilos = 0, codificador, sinPerdida, plazo = POR_CUADRO } = {}) {
  const ff = abreTramo({ archivo: tm.archivo, camino: tr.camino, formato: tr.formato, ancho: tr.ancho, alto: tr.alto, fps: tr.fpsReal, cal: tr.cal, hilos, codificador, sinPerdida });
  let ultimo = Date.now(), reloj;
  tm.guardados = 0; tm.hechos = 0;
  const buzon = s.servidor.buzon(async req => {
    const q = new URL(req.url, 'http://x').searchParams, d = +q.get('d');
    if (d > tm.hechos) { tm.hechos = d; ultimo = Date.now(); }          // un latido sin cuadro nuevo no cuenta como avance
    if (q.has('g')) tr.ritmo = { grafica: +q.get('g'), procesador: +q.get('p') };
    if (q.has('n')) { await ff.recibe(req); tm.guardados = +q.get('n'); ultimo = Date.now(); } else req.resume();
  });
  const colgado = new Promise((_, mal) => { reloj = setInterval(() => { if (Date.now() - ultimo > plazo) mal(new ErrorExporta(`«${tr.pagina}» se quedó cerca del segundo ${((tm.desde + tm.hechos) / tr.fpsReal).toFixed(2)}: ${plazo / 1000} s sin terminar un cuadro.`, 'aligera esa escena o revisa que no tenga un bucle sin fin. El plazo se sube con la variable ESPERA (segundos).', { fatal: false })); }, 500); });
  colgado.catch(() => {});
  try {
    const tiempos = await Promise.race([pz.llama(o => window.__exporta.tramo(o), { url: buzon.ruta, desde: tm.desde, n: tm.n, fps: tr.fpsReal, camino: tr.camino, cal: tr.calPagina || tr.cal }, 0), colgado, ff.fin.then(() => new Promise(() => {}))]);
    await ff.termina();
    return tiempos;
  } catch (e) {
    // Lo que ya está en el archivo sirve: el tramo se retoma desde el cuadro siguiente. En `puente` y `crudo` se repite.
    buzon.cierra();
    if (ff.directo) await ff.termina().catch(() => { tm.guardados = 0; }); else { ff.corta(); tm.guardados = 0; }
    throw e;
  } finally { clearInterval(reloj); buzon.cierra(); }
}

/**
 * Cuántos tramos a la vez aguanta el computador ahora mismo: uno por cada tres núcleos, a medias con otros exportadores,
 * y sin tocar la reserva de memoria. Se vuelve a calcular cada segundo: si la memoria baja, no se abre otro y sobran puestos.
 */
export function reparto({ activos = 0, pixeles = 1080 * 1920, libre = memoriaLibre(), hilos = nucleos(), otros = otrosExportadores() } = {}) {
  const porPuesto = .35 * GB + pixeles * 200, reserva = 1.5 * GB;
  const porNucleos = Math.max(1, Math.floor(hilos / 3 / (1 + otros)));
  return Math.max(1, Math.min(porNucleos, activos + Math.floor((libre - reserva) / porPuesto)));
}

/**
 * Exporta varios videos a la vez. Devuelve un resultado por trabajo, en el mismo orden:
 * { pagina, salida, ancho, alto, fps, cuadros, segundos, bytes, … }.
 * Si alguno falla, los demás terminan igual y se lanza un error con `resultados`.
 */
export async function exportar(trabajos, opciones = {}) {
  vigila();
  const lista = [trabajos].flat().map(prepara), T0 = Date.now();
  const { simultaneos, cpu = !!process.env.EXPORTA_CPU, alAvanzar = consola() } = opciones;
  const { alReintentar = alAvanzar && (x => console.warn(`\n  Se retoma ${x.pagina} desde el segundo ${x.segundo.toFixed(2)} (intento ${x.intento + 1}): ${x.motivo.split('\n')[0]}`)) } = opciones;
  const p = perfil(), porVideo = p.porVideo || 2, codificador = opciones.codificador || p.codificador || 'libx264';
  const caminos = t => (opciones.camino ? [opciones.camino] : [...(p.camino === 'hardware' && !t.sinTarjeta ? ['hardware'] : []), 'web', 'puente', 'crudo']);
  const intentos = opciones.intentos || INTENTOS;
  let activos = 0, objetivo = 1;
  const vivos = new Set();
  const pixeles = () => Math.max(1080 * 1920, ...lista.map(t => (t.ancho || 0) * (t.alto || 0)));

  // Puestos que admite un video. Empieza con uno y se mide: si lo que tarda es la gráfica, otra página no la acelera y gasta
  // memoria; si es el procesador, se reparte.
  const tope = t => (simultaneos ? simultaneos : !t.ritmo || (t.ritmo.grafica > 60 && t.ritmo.grafica > 2 * t.ritmo.procesador) ? 1 : porVideo);
  // Un puesto libre va al video con menos puestos; si empatan, al que más le falta. Así avanzan todos.
  const elige = actual => {
    if (actual?.cola.length && !actual.error && actual.puestos <= tope(actual)) return actual;
    return lista.filter(t => !t.error && (t.tramos ? t.cola.length && t.puestos < tope(t) : !t.puestos)).sort((a, b) => a.puestos - b.puestos || b.total - b.hechos - (a.total - a.hechos))[0];
  };
  const hechos = t => (t.tramos || []).reduce((s, x) => s + x.hechos, 0);

  /** Une y verifica un video en cuanto está completo, mientras los demás siguen. */
  async function termina(tr) {
    const junto = path.join(tr.carpeta, 'junto.mp4');
    await une({ tramos: tr.tramos, fps: tr.fpsReal, salida: junto, audio: tr.audio, desde: tr.desde / tr.fpsReal, cuadros: tr.total });
    const v = await verifica(junto, { ancho: tr.ancho, alto: tr.alto, fps: tr.fpsReal, cuadros: tr.total, audio: !!tr.audio, nivelMax: tr.cal.nivel });
    nota('terminado', tr.i);
    return { pagina: tr.pagina, consulta: tr.consulta, salida: coloca(junto, path.resolve(RAIZ, tr.salida)), ...v, segundos: tr.total / tr.fpsReal, camino: tr.camino, reintentos: tr.reintentos || 0, porCuadro: porCuadro(tr) };
  }

  async function puesto() {
    let tr = null, pz = null, s = null;
    const deja = async () => { if (tr) tr.puestos--; const p = pz; pz = null; tr = null; if (p) await p.cierra(); if (s) { s = null; suelta(); } };
    try {
      while (activos <= objetivo) {
        const otro = elige(tr);
        if (!otro) break;
        if (otro !== tr) { otro.puestos++; await deja(); tr = otro; }   // se cuenta antes de esperar: así dos puestos no eligen el mismo
        let tm = null, vuelta = tr.vuelta;
        try {
          if (tr.tramos) tm = tr.cola.shift();                    // se aparta antes de abrir la página: nadie más lo toma
          if (!pz) { s ||= await toma({ cpu }); pz = await abrePieza(s.chrome, s.servidor, tr.pagina, tr.consulta); nota('página lista', tr.i); }
          if (!tr.tramos) { await parte(tr, pz, caminos(tr)); vuelta = tr.vuelta; ajusta(); tm = tr.cola.shift(); }
          else await pz.llama(o => window.__exporta.prepara(o), { caminos: [tr.camino], ancho: tr.ancho, alto: tr.alto, fps: tr.fpsReal, cal: tr.calPagina });
          if (!tm) continue;
          const t = await haceTramo(tr, tm, pz, s, { plazo: opciones.segundosPorCuadro ? opciones.segundosPorCuadro * 1000 : POR_CUADRO, codificador, hilos: Math.max(2, Math.ceil(nucleos() / Math.max(1, activos))) });
          tm.hechos = tm.n; tm.tiempos = t; nota('tramo', tr.i, tm.k, Object.entries(t).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' '));
          if (vuelta === tr.vuelta && ++tr.listos === tr.tramos.length) { tr.fin = termina(tr); tr.fin.catch(() => {}); }   // el fallo se recoge al final
        } catch (e) {
          const cual = tr, falla = tm || tr;
          falla.intentos = (falla.intentos || 0) + 1;
          const van = vuelta === cual.vuelta && tm?.guardados || 0;
          if (tm) tm.hechos = van;
          if (vuelta !== cual.vuelta) { /* otro puesto ya mandó repetir este video entero */ }
          else if (e.fatal !== false || falla.intentos >= intentos) { cual.error = e; cual.cola = []; }
          else {
            cual.reintentos = (cual.reintentos || 0) + 1;
            alReintentar?.({ pagina: cual.pagina, segundo: tm ? (tm.desde + van) / cual.fpsReal : 0, intento: falla.intentos, motivo: e.message });
            // No se mezclan dos codificadores en un video: si falla el de tarjeta, el video empieza otra vez por procesador.
            if (cual.camino === 'hardware' && /CODIFICADOR/.test(e.message)) { cual.sinTarjeta = true; cual.tramos = null; cual.cola = []; cual.vuelta++; }
            else if (tm) {
              if (van) {                                            // lo hecho queda como un tramo más corto y el resto es otro tramo
                const resto = { ...tm, desde: tm.desde + van, n: tm.n - van, hechos: 0, guardados: 0, intentos: 0, archivo: tm.archivo.replace(/(_r\d+)?\.h264$/, `_r${cual.reintentos}.h264`) };
                tm.n = van; cual.listos++;
                if (resto.n) { cual.tramos.splice(cual.tramos.indexOf(tm) + 1, 0, resto); cual.cola.unshift(resto); }
                else if (cual.listos === cual.tramos.length) { cual.fin = termina(cual); cual.fin.catch(() => {}); }
              } else cual.cola.unshift(tm);
            }
          }
          await deja();
        }
      }
    } finally { await deja(); }
  }
  function ajusta() {
    objetivo = simultaneos || reparto({ activos, pixeles: pixeles() });
    anuncia(activos);
    const quedan = lista.reduce((n, t) => n + (t.error ? 0 : t.tramos ? Math.max(0, Math.min(t.cola.length, tope(t) - t.puestos)) : t.puestos ? 0 : 1), 0);
    for (let i = Math.min(objetivo - activos, quedan); i > 0; i--) { activos++; const p = puesto().finally(() => { activos--; vivos.delete(p); }); vivos.add(p); }
  }

  const pasado = [];
  const informa = fin => alAvanzar?.({ fin, segundos: (Date.now() - T0) / 1000, activos, ...ritmo(pasado, lista.reduce((n, t) => n + hechos(t), 0), lista.reduce((n, t) => n + t.total, 0)), videos: lista.map(t => ({ salida: t.salida, hechos: hechos(t), total: t.total })) });
  ajusta();
  const reloj = setInterval(() => { ajusta(); informa(false); }, 1000);
  try { while (vivos.size) { await Promise.race(vivos); ajusta(); } } finally { clearInterval(reloj); anuncia(0); }

  const resultados = await Promise.all(lista.map(async tr => {
    try { if (tr.error) throw tr.error; return await tr.fin; }
    catch (e) { return { pagina: tr.pagina, consulta: tr.consulta, salida: null, error: e }; }
    finally { borra(tr.carpeta); }
  }));
  informa(true);
  const malos = resultados.filter(r => r.error);
  if (malos.length) { const e = new ErrorExporta(malos.map(r => r.error.message).join('\n')); e.resultados = resultados; throw e; }
  return resultados;
}

/** Lo hecho, lo que falta y a qué ritmo, según los últimos 20 segundos. */
function ritmo(pasado, hechos, total) {
  const ahora = Date.now(); pasado.push([ahora, hechos]); while (pasado.length > 2 && ahora - pasado[0][0] > 20000) pasado.shift();
  const [t, h] = pasado[0], v = ahora > t ? Math.max(0, hechos - h) / (ahora - t) * 1000 : 0;
  return { hechos, total, porSegundo: v, faltan: v && total ? Math.ceil((total - hechos) / v) : null };
}
const reloj = s => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`);
/** Avance en la terminal; en un registro, una línea cada 5 s. */
function consola() {
  let ultimo = -5;
  return ({ fin, segundos, hechos, total, porSegundo, faltan, activos, videos }) => {
    const tty = process.stdout.isTTY;
    if (!fin && !tty && segundos - ultimo < 5) return;
    ultimo = segundos;
    const n = `${videos.length} ${videos.length > 1 ? 'videos' : 'video'}`;
    const t = !total ? `  Abriendo ${n} · van ${reloj(segundos)}` : `  ${hechos}/${total} cuadros · ${Math.floor(100 * hechos / total)} % · ${n} · ${fin ? `listo en ${reloj(segundos)}` : `${porSegundo.toFixed(1)} por segundo · ${activos} a la vez · van ${reloj(segundos)} · faltan ${faltan === null ? '…' : '~' + reloj(faltan)}`}`;
    process.stdout.write(tty ? `\r${t}      ${fin ? '\n' : ''}` : t + '\n');
  };
}

/** Milisegundos por cuadro en cada etapa, dentro de una pestaña. `grafica`: esperar a que la tarjeta termine de dibujar. */
function porCuadro(tr) { const r = {}, con = tr.tramos.filter(t => t.tiempos), n = con.reduce((x, t) => x + t.n, 0) || 1; for (const k of ['dibuja', 'grafica', 'copia', 'codifica', 'envia']) r[k] = +(con.reduce((x, t) => x + t.tiempos[k], 0) / n).toFixed(1); return r; }

export { medir } from './medir.mjs';
