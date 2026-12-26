// Mide este computador y guarda qué camino le rinde más. `exportar` lee ese perfil; sin él usa el camino normal («web»).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { borra, buscaChrome, buscaPrograma, memoriaLibre, nucleos, otrosExportadores, temporal } from './sistema.mjs';
import { abrePieza, suelta, toma } from './navegador.mjs';
import { CODIFICADORES, ajusta, calidad, pruebaCodificadores } from './codifica.mjs';
import { haceTramo, reparto } from './index.mjs';

const corre = promisify(execFile), PAGINA = 'kit/estudio/exporta/medida.html';
const ARCHIVO = path.join(os.homedir(), '.cache', 'bizzcut', 'exporta.json');
const firma = () => { const c = buscaChrome(); return `${c}|${Math.round(fs.statSync(c).mtimeMs)}`; };   // si Chrome se actualiza, se mide otra vez

/** Lo que dejó la última medición en este computador; vacío si no hay o cambió Chrome. */
export function perfil() {
  try { const p = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); return p.firma === firma() ? p : {}; } catch { return {}; }
}

const CUADROS = 30;
const tiempos = () => os.cpus().reduce(([u, t], c) => { const s = Object.values(c.times).reduce((a, b) => a + b, 0); return [u + s - c.times.idle, t + s]; }, [0, 0]);
/** Parecido con la referencia sin pérdida, de 0 a 1 (SSIM). */
async function parecido(archivo, ref) {
  const { stderr } = await corre(buscaPrograma('ffmpeg'), ['-hide_banner', '-nostdin', ...(archivo.endsWith('.h264') ? ['-framerate', '30'] : []), '-i', archivo, '-i', ref, '-lavfi', '[0:v]settb=1/30,setpts=N[a];[1:v]settb=1/30,setpts=N[b];[a][b]ssim', '-f', 'null', '-'], { windowsHide: true, maxBuffer: 1 << 26 });
  return +(/All:([\d.]+)/.exec(stderr) || [])[1] || 0;
}

/**
 * Compara los caminos, seguidos y con la misma escena, contra una referencia sin pérdida. Tarda cerca de un minuto; mejor sin otros programas pesados.
 * Se elige el más rápido entre los que conservan la calidad; la tarjeta tiene que ganar por más de un 15 %.
 */
export async function medir() {
  const carpeta = fs.mkdtempSync(path.join(temporal(), 'mide-')), antes = tiempos(), libre = memoriaLibre();
  const s = await toma(), filas = [], tramos = [], cal = ajusta(calidad('maxima'), 1080, 1920, 30), base = { ancho: 1080, alto: 1920, fps: 30, cal };
  try {
    const pz = await abrePieza(s.chrome, s.servidor, PAGINA, {});
    const prueba = async (nombre, camino, extra = {}) => {
      const p = await pz.llama(o => window.__exporta.prepara(o), { ...base, caminos: [camino] });
      if (p.camino !== camino) return filas.push({ camino: nombre, sirve: false }), null;
      const archivo = path.join(carpeta, nombre + (extra.sinPerdida ? '.mkv' : '.h264')), t0 = performance.now();
      try {
        const etapas = await haceTramo({ pagina: PAGINA, camino, formato: p.formato, ancho: 1080, alto: 1920, fpsReal: 30, cal }, { archivo, desde: 0, n: CUADROS }, pz, s, extra);
        filas.push({ camino: nombre, sirve: true, msPorCuadro: +((performance.now() - t0) / CUADROS).toFixed(1), archivo, mbps: +(fs.statSync(archivo).size * 8 / CUADROS * 30 / 1e6).toFixed(1), etapas: Object.fromEntries(Object.entries(etapas).map(([k, v]) => [k, +(v / CUADROS).toFixed(1)])) });
        return archivo;
      } catch (e) { filas.push({ camino: nombre, sirve: false, motivo: e.message.split('\n')[0] }); return null; }
    };
    const ref = await prueba('referencia', 'crudo', { sinPerdida: true });
    await prueba('web', 'web'); await prueba('hardware', 'hardware'); await prueba('puente', 'puente'); await prueba('crudo', 'crudo');
    await prueba('web', 'web'); await prueba('hardware', 'hardware');            // segunda vuelta: la carga cambia mientras se mide
    // ¿Un solo video sale antes repartido entre varias pestañas? Depende de si aquí manda el procesador o la tarjeta.
    if (filas.some(f => f.camino === 'web' && f.sirve)) {
      const abiertas = [pz];
      for (const n of [1, 2, 4]) {
        while (abiertas.length < n) abiertas.push(await abrePieza(s.chrome, s.servidor, PAGINA, {}));
        const p = await Promise.all(abiertas.map(x => x.llama(o => window.__exporta.prepara(o), { ...base, caminos: ['web'] }))), t0 = performance.now();
        await Promise.all(abiertas.map((x, i) => haceTramo({ pagina: PAGINA, camino: 'web', formato: p[i].formato, ancho: 1080, alto: 1920, fpsReal: 30, cal }, { archivo: path.join(carpeta, `r${n}_${i}.h264`), desde: 0, n: 60 }, x, s)));
        tramos.push({ pestanas: n, cuadrosPorSegundo: +(60 * n / (performance.now() - t0) * 1000).toFixed(1) });
      }
      await Promise.all(abiertas.slice(1).map(x => x.cierra()));
    }
    await pz.cierra();
    // Codificadores de ffmpeg, para cuando el navegador no trae H.264.
    const buenos = ref ? ['libx264', ...await pruebaCodificadores()] : [];
    for (const c of buenos) {
      const archivo = path.join(carpeta, c + '.h264'), t0 = performance.now();
      try {
        const vaapi = c === 'h264_vaapi';
        await corre(buscaPrograma('ffmpeg'), ['-v', 'error', '-nostdin', '-y', ...(vaapi ? ['-vaapi_device', '/dev/dri/renderD128'] : []), '-i', ref, '-vf', vaapi ? 'format=nv12,hwupload' : c === 'h264_qsv' ? 'format=nv12' : 'null', ...CODIFICADORES[c](cal), '-bf', '0', archivo], { windowsHide: true });
        filas.push({ camino: 'ffmpeg ' + c, codificador: c, sirve: true, msPorCuadro: +((performance.now() - t0) / CUADROS).toFixed(1), archivo, mbps: +(fs.statSync(archivo).size * 8 / CUADROS * 30 / 1e6).toFixed(1) });
      } catch (e) { filas.push({ camino: 'ffmpeg ' + c, sirve: false, motivo: e.message.split('\n')[0] }); }
    }
    for (const f of filas) if (f.sirve && f.camino !== 'referencia' && ref) f.ssim = await parecido(f.archivo, ref);
  } finally { suelta(); borra(carpeta); }

  const de = c => { const v = filas.filter(f => f.camino === c && f.sirve); return v.length && v.every(f => f.ssim > .99) ? v.reduce((n, f) => n + f.msPorCuadro, 0) / v.length : Infinity; };
  const x264 = filas.find(f => f.codificador === 'libx264');
  const otro = x264 && filas.filter(f => f.codificador && f.sirve && f !== x264 && f.ssim > x264.ssim - .003 && f.msPorCuadro < x264.msPorCuadro * .85).sort((a, b) => a.msPorCuadro - b.msPorCuadro)[0];
  const camino = de('hardware') < de('web') * .85 ? 'hardware' : Number.isFinite(de('web')) ? 'web' : 'puente';
  const mejor = Math.max(0, ...tramos.map(t => t.cuadrosPorSegundo)), porVideo = tramos.find(t => t.cuadrosPorSegundo >= mejor * .9)?.pestanas || 2;   // el menor que casi iguala al mejor
  const ahora = tiempos(), datos = {
    firma: firma(), fecha: new Date().toISOString(), camino, codificador: otro?.codificador || 'libx264', aLaVez: reparto(), porVideo, tramos,
    condiciones: { nucleos: nucleos(), memoriaLibreGB: +(libre / 2 ** 30).toFixed(1), usoCPU: Math.round(100 * (ahora[0] - antes[0]) / (ahora[1] - antes[1])), otrosExportadores: otrosExportadores() },
    caminos: filas.filter(f => f.camino !== 'referencia').map(({ archivo, codificador, ...f }) => f),
  };
  fs.mkdirSync(path.dirname(ARCHIVO), { recursive: true }); fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1));
  return datos;
}
