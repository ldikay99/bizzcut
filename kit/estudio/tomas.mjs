// Prepara las tomas: pasa cada video de la pieza a cuadros JPEG, a los cuadros por segundo de la pieza, para leerlos exactos y en cualquier orden.
// Lee cualquier cosa que abra ffmpeg (celular, cámara, cuadros variables). Quedan en salida/_tomas/, en trozos de un segundo para que cada proceso baje solo lo suyo, y se rehacen solos si el video cambió.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { buscaPrograma } from './exporta/sistema.mjs'; import { nombreToma, esVideo } from './escena/toma_nombre.js';
/** Todos los videos que nombran los datos de las escenas (cualquier campo «archivo» que sea un video). */
const videos = o => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => (k === 'archivo' && typeof v === 'string' ? (esVideo(v) ? [v] : []) : videos(v))) : []);
export function preparaTomas(dir, D, sirve = () => true) {
  for (const v of new Set(D.escenas.flatMap(e => videos(e.datos)).filter(sirve))) {
    const de = path.join(dir, v), a = path.join(dir, 'salida/_tomas', nombreToma(v, D.fps)), ficha = path.join(a, 'toma.json'); if (fs.existsSync(ficha) && fs.statSync(ficha).mtimeMs >= fs.statSync(de).mtimeMs) continue;
    const t = `${a}.${process.pid}`, trozo = D.fps, falla = m => { fs.rmSync(t, { recursive: true, force: true }); throw Object.assign(new Error(`No pude leer el video «${v}»: ${m}`), { name: 'ErrorExporta' }); }; fs.mkdirSync(t, { recursive: true });
    const r = spawnSync(buscaPrograma('ffmpeg'), ['-v', 'error', '-y', '-i', de, '-an', '-vf', `fps=${D.fps},scale='min(1080,iw)':-2:out_color_matrix=bt601:out_range=pc,format=yuvj420p`, '-c:v', 'mjpeg', '-q:v', '3', path.join(t, '%06d.jpg')], { encoding: 'utf8' }), l = fs.readdirSync(t).sort(); if (r.status || !l.length) falla((r.stderr || '').trim().split('\n').at(-1) || 'no trae imagen.');
    for (let k = 0; k * trozo < l.length; k++) fs.writeFileSync(path.join(t, `${k}.cuadros`), Buffer.concat(l.slice(k * trozo, (k + 1) * trozo).map(f => fs.readFileSync(path.join(t, f))))); l.forEach(f => fs.rmSync(path.join(t, f))); fs.writeFileSync(path.join(t, 'toma.json'), JSON.stringify({ n: l.length, trozo, de: v }));
    try { fs.rmSync(a, { recursive: true, force: true }); fs.renameSync(t, a); } catch (e) { if (!fs.existsSync(ficha)) falla(e.message); fs.rmSync(t, { recursive: true, force: true }); }
  }
}
