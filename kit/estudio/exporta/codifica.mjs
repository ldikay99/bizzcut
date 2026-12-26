// ffmpeg: codificar un tramo, unir los tramos y verificar el resultado.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { ErrorExporta, buscaPrograma, lanza, mata } from './sistema.mjs';

const corre = promisify(execFile);
const ETIQUETAS = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';

/** Nivel H.264: el más bajo en el que caben tamaño, cuadros por segundo y bits por segundo (perfil High). */
export function nivel(ancho, alto, fps, bits = 0) {
  const mb = Math.ceil(ancho / 16) * Math.ceil(alto / 16);
  return ([[40, 245760, 8192, 25e6], [41, 245760, 8192, 62.5e6], [42, 522240, 8704, 62.5e6], [51, 983040, 36864, 300e6]].find(([, porSeg, max, b]) => mb * fps <= porSeg && mb <= max && bits <= b) || [52])[0];
}

/**
 * «final» (por defecto), «maxima», «borrador» o un número como el CRF de x264 (menor es mejor). Da el ajuste equivalente en
 * cada camino. `mbps` es un techo a 1080×1920 y 30 cuadros. Con `recomprime`, Chrome entrega casi sin pérdida y ffmpeg lo deja
 * liviano con x264 mientras se dibuja: al mismo peso, el H.264 de Chrome deja bloques en los degradados y x264 no.
 */
export function calidad(c = 'final') {
  if (c === 'final' || c === null) return { crf: 20, q: 24, mbps: 8, preset: 'medium', recomprime: true };
  if (c === 'maxima' || c === 'máxima') return { crf: 16, q: 20, mbps: 40, preset: 'medium' };
  if (c === 'borrador') return { crf: 23, q: 28, mbps: 8, preset: 'veryfast' };
  if (Number.isFinite(+c) && +c >= 0 && +c <= 51) return { crf: +c, q: Math.min(51, +c + 4), mbps: Math.min(150, 40 * 2 ** ((16 - c) / 6)), preset: 'medium', recomprime: +c > 16 };
  throw new ErrorExporta(`calidad «${c}» no existe.`, 'usa "final", "maxima", "borrador" o un número de 0 a 51.');
}
export function ajusta(cal, ancho, alto, fps) {
  const bits = Math.round(Math.max(1e6, cal.mbps * 1e6 * ancho * alto * fps / (1080 * 1920 * 30)));
  return { ...cal, bits, nivel: nivel(ancho, alto, fps, bits) };
}

let x264;
/** ¿Este ffmpeg trae libx264? Se pregunta una vez, antes de dibujar nada. */
export const tieneX264 = () => (x264 ||= corre(buscaPrograma('ffmpeg'), ['-hide_banner', '-encoders'], { windowsHide: true, timeout: 20000, maxBuffer: 1 << 24 }).then(r => /\blibx264\b/.test(r.stdout), () => false));

// Codificadores de ffmpeg para «puente» y «crudo». Los de tarjeta solo se usan si `medir` los probó aquí.
export const CODIFICADORES = {
  libx264: c => ['-c:v', 'libx264', '-preset', c.preset, '-crf', String(c.crf), '-refs', '3', '-sc_threshold', '0'],
  h264_nvenc: c => ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(c.q), '-b:v', '0'],
  h264_qsv: c => ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', String(c.q)],
  h264_videotoolbox: c => ['-c:v', 'h264_videotoolbox', '-b:v', String(c.bits)],
  h264_amf: c => ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(c.q), '-qp_p', String(c.q)],
  h264_vaapi: c => ['-c:v', 'h264_vaapi', '-qp', String(c.q)],
};
const NV12 = { h264_qsv: ',format=nv12', h264_vaapi: ',format=nv12,hwupload' };

/** Codificadores de tarjeta que de verdad funcionan: se prueba cada uno con unos cuadros. */
export async function pruebaCodificadores() {
  const buenos = [], cal = ajusta(calidad(), 1080, 1920, 30);
  for (const n of Object.keys(CODIFICADORES).slice(1)) {
    if (n === 'h264_vaapi' && process.platform !== 'linux') continue;
    try {
      await corre(buscaPrograma('ffmpeg'), ['-hide_banner', '-v', 'error', '-nostdin', ...antes(n), '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30', '-frames:v', '10', '-vf', `format=yuv420p${NV12[n] || ''}`, ...CODIFICADORES[n](cal), '-profile:v', 'high', '-f', 'null', '-'], { windowsHide: true, timeout: 20000 });
      buenos.push(n);
    } catch { /* no está o no arranca */ }
  }
  return buenos;
}
const antes = n => (n === 'h264_vaapi' ? ['-vaapi_device', '/dev/dri/renderD128'] : []);

/** Junta un envío entero. Leerlo de una vez evita pausar la conexión, que en Windows a veces la dejaba parada segundos. */
export async function junta(req) { const p = []; for await (const c of req) p.push(c); return Buffer.concat(p); }

/**
 * Destino de un tramo: el archivo directo si ya viene en H.264, o un ffmpeg que lo codifica. Escribe H.264 suelto (.h264).
 * `directo`: lo que ya llegó sirve aunque el tramo se corte.
 */
export function abreTramo({ archivo, camino, formato, ancho, alto, fps, cal, hilos = 0, codificador = 'libx264', sinPerdida = false }) {
  const h264 = camino === 'web' || camino === 'hardware';
  if (h264) codificador = 'libx264';
  if (h264 && !cal.recomprime) {
    const f = fs.createWriteStream(archivo);
    let bytes = 0; const fin = new Promise((ok, mal) => { f.once('close', () => ok(bytes)); f.once('error', e => mal(new ErrorExporta(`No se pudo escribir el tramo: ${e.message}`, 'libera espacio en el disco.'))); });
    fin.catch(() => {});
    return { fin, directo: true, async recibe(req) { const d = await junta(req); bytes += d.length; if (!f.write(d)) await Promise.race([once(f, 'drain'), fin]); }, termina() { f.end(); return fin; }, corta() { f.destroy(); } };
  }
  const g = String(Math.round(2 * fps));
  const entrada = h264 ? ['-f', 'h264', '-framerate', String(fps), '-i', 'pipe:0'] : camino === 'puente' ? ['-f', 'ivf', '-i', 'pipe:0'] : ['-f', 'rawvideo', '-pix_fmt', formato, '-s', `${ancho}x${alto}`, '-framerate', String(fps), '-i', 'pipe:0'];
  const filtro = (formato === 'rgba' ? 'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p,' : '') + ETIQUETAS + (sinPerdida ? '' : NV12[codificador] || '');
  const salida = sinPerdida ? ['-c:v', 'ffv1'] : [...CODIFICADORES[codificador](cal), '-threads', String(hilos), '-profile:v', 'high', '-level:v', (cal.nivel / 10).toFixed(1), '-bf', '0', '-g', g, '-keyint_min', g, '-chroma_sample_location', 'left'];
  const p = lanza(buscaPrograma('ffmpeg'), ['-hide_banner', '-v', 'error', '-nostdin', '-y', ...antes(codificador), ...entrada, '-vf', filtro, ...salida, '-fps_mode', 'passthrough', '-an', archivo], { stdio: ['pipe', 'ignore', 'pipe'] });
  let queja = '', bytes = 0, cerrado = false;
  p.stderr.on('data', d => { if (queja.length < 4000) queja += d; });
  p.stdin.on('error', () => {});                                   // la causa real llega en «fin»
  const fin = new Promise((ok, mal) => {
    p.once('error', e => { cerrado = true; mal(new ErrorExporta(`ffmpeg no arrancó: ${e.message}`, 'revisa la instalación de ffmpeg.')); });
    p.once('close', c => {
      cerrado = true; p.stdin.destroy();
      if (c === 0) return ok(bytes);
      const lleno = /No space left/i.test(queja);
      mal(new ErrorExporta(`ffmpeg se detuvo (código ${c}). ${queja.trim().split('\n').slice(0, 3).join(' · ')}`, lleno ? 'libera espacio en el disco.' : 'suele ser falta de memoria; cierra programas o usa menos videos a la vez.', { fatal: lleno }));
    });
  });
  fin.catch(() => {});
  return {
    fin, directo: h264,
    async recibe(req) { const d = await junta(req); if (cerrado) await fin; bytes += d.length; if (!p.stdin.write(d)) await Promise.race([once(p.stdin, 'drain'), fin]); },
    termina() { p.stdin.end(); return fin; },
    corta() { mata(p); },
  };
}

/** Une los tramos sin volver a codificar, corrige las etiquetas de color y, si lo hay, pone el audio. */
export async function une({ tramos, fps, salida, audio, desde = 0, cuadros }) {
  // El H.264 suelto no trae tiempos y ffmpeg los adivina mal: se ponen por número de cuadro (aquí no hay cuadros B).
  const paso = `1/(${fps}*TB)`, tiempo = `setts=pts=N*${paso}:dts=N*${paso}:duration=${paso}`;
  const args = ['-hide_banner', '-v', 'error', '-y', '-f', 'h264', '-framerate', String(fps), '-i', 'pipe:0'];
  if (audio) args.push('-ss', String(desde), '-i', audio, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-af', `apad,atrim=0:${(cuadros / fps).toFixed(6)}`);
  else args.push('-map', '0:v:0', '-an');
  args.push('-c:v', 'copy', '-bsf:v', 'h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:chroma_sample_loc_type=0,' + tiempo, '-video_track_timescale', '90000', '-movflags', '+faststart', '-map_metadata', '-1', salida);
  const p = lanza(buscaPrograma('ffmpeg'), args, { stdio: ['pipe', 'ignore', 'pipe'], timeout: 10 * 60000 });
  let queja = ''; p.stderr.on('data', d => { if (queja.length < 4000) queja += d; });
  const fin = new Promise((ok, mal) => { p.once('error', mal); p.once('close', c => (c === 0 ? ok() : mal(new Error(`código ${c}`)))); });
  try {
    await Promise.all([fin, pipeline(async function* () { for (const t of tramos) yield* fs.createReadStream(t.archivo); }, p.stdin)]);
  } catch (e) { mata(p); throw new ErrorExporta(`No se pudieron unir los tramos (${e.message}). ${queja.trim().split('\n').slice(0, 3).join(' · ')}`, audio ? 'comprueba que el audio se abra y que haya espacio en el disco.' : 'comprueba que haya espacio en el disco.', { causa: e }); }
}

/** ¿El índice va antes que los datos? Así empieza a verse sin bajar entero. */
function empiezaRapido(archivo) {
  const f = fs.openSync(archivo, 'r'), b = Buffer.alloc(16);
  try {
    for (let pos = 0; fs.readSync(f, b, 0, 16, pos) >= 8;) {
      const tipo = b.toString('latin1', 4, 8); let largo = b.readUInt32BE(0);
      if (tipo === 'moov') return true; if (tipo === 'mdat') return false;
      if (largo === 1) largo = Number(b.readBigUInt64BE(8)); if (largo < 8) return false;
      pos += largo;
    }
    return false;
  } finally { fs.closeSync(f); }
}

/** Comprueba el MP4 terminado. Devuelve los datos medidos o lanza un error con todo lo que no cumple. */
export async function verifica(archivo, { ancho, alto, fps, cuadros, audio = false, nivelMax = nivel(ancho, alto, fps) }) {
  const { stdout } = await corre(buscaPrograma('ffprobe'), ['-v', 'error', '-show_entries',
    'stream=index,codec_type,codec_name,profile,level,pix_fmt,width,height,r_frame_rate,color_range,color_primaries,color_transfer,color_space:packet=stream_index,pts_time', '-of', 'json', archivo], { maxBuffer: 1 << 28, windowsHide: true, timeout: 5 * 60000 });
  const j = JSON.parse(stdout), v = j.streams?.find(x => x.codec_type === 'video') || {}, sonido = !!j.streams?.some(x => x.codec_type === 'audio'), mal = [];
  if (v.codec_name !== 'h264' || v.profile !== 'High') mal.push(`códec ${v.codec_name} ${v.profile} (debe ser H.264 High)`);
  if (v.level > nivelMax) mal.push(`nivel ${v.level} (máximo ${nivelMax})`);
  if (v.pix_fmt !== 'yuv420p') mal.push(`formato ${v.pix_fmt}`);
  if (v.width !== ancho || v.height !== alto) mal.push(`tamaño ${v.width}×${v.height} (debe ser ${ancho}×${alto})`);
  for (const k of ['color_primaries', 'color_transfer', 'color_space']) if (v[k] !== 'bt709') mal.push(`${k}=${v[k] || 'sin dato'}`);
  if (v.color_range !== 'tv') mal.push(`color_range=${v.color_range || 'sin dato'}`);
  const [a, b] = String(v.r_frame_rate).split('/'); if (Math.abs(a / b - fps) > .01) mal.push(`${v.r_frame_rate} cuadros por segundo (deben ser ${fps})`);
  const ts = (j.packets || []).filter(p => p.stream_index === v.index).map(p => +p.pts_time).sort((x, y) => x - y);
  if (ts.length !== cuadros) mal.push(`${ts.length} cuadros (deben ser ${cuadros})`);
  if (Math.abs(ts[0]) > .001) mal.push(`empieza en ${ts[0]} s`);
  const salto = ts.findIndex((t, i) => i && Math.abs(t - ts[i - 1] - 1 / fps) > .002); if (salto > 0) mal.push(`tiempos desiguales en el cuadro ${salto}`);
  if (sonido !== !!audio) mal.push(audio ? 'falta el audio' : 'trae audio y debía ir mudo');
  if (!empiezaRapido(archivo)) mal.push('sin faststart');
  if (mal.length) throw new ErrorExporta(`El video no cumple: ${mal.join(', ')}.`, 'es un fallo del exportador: guarda este mensaje y repite con otra opción.', { fatal: false });
  return { ancho, alto, fps, cuadros: ts.length, nivel: (v.level / 10).toFixed(1), bytes: fs.statSync(archivo).size };
}

/** Pone el archivo en su sitio con un nombre que no exista: video.mp4, video_2.mp4, video_3.mp4… */
export function coloca(temporal, deseada) {
  const { dir, name, ext } = path.parse(path.resolve(deseada));
  fs.mkdirSync(dir, { recursive: true });
  // El MP4 se copia al lado con nombre provisional y se enlaza o renombra: nadie ve nunca un video a medias.
  const provisional = path.join(dir, `.${name}.${process.pid}.parcial`);
  try {
    fs.copyFileSync(temporal, provisional);
    for (let i = 1; ; i++) {
      const f = path.join(dir, `${name}${i > 1 ? `_${i}` : ''}${ext || '.mp4'}`);
      try { fs.closeSync(fs.openSync(f, 'wx')); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
      try { fs.renameSync(provisional, f); } catch (e) { fs.rmSync(f, { force: true }); throw e; }
      return f;
    }
  } catch (e) { fs.rmSync(provisional, { force: true }); throw new ErrorExporta(`No se pudo guardar en «${dir}»: ${e.message}`, 'revisa los permisos y el espacio del disco.', { causa: e }); }
}
