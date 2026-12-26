// Pruebas del exportador: node kit/estudio/pruebas/exporta.mjs
// Una sola: node --test-name-pattern=colores kit/estudio/pruebas/exporta.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { cerrar, cuadros, evaluar, exportar, reparto } from '../exporta/index.mjs';
import { procesoChrome } from '../exporta/navegador.mjs';
import { buscaPrograma, guardaSombreadores, traeSombreadores } from '../exporta/sistema.mjs';

const P = 'kit/estudio/pruebas/exporta/', D = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba exportación ñ ')), sin = { alAvanzar: null };
after(async () => { await cerrar(); fs.rmSync(D, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
const ff = (...a) => execFileSync(buscaPrograma('ffmpeg'), ['-v', 'error', '-nostdin', ...a], { maxBuffer: 1 << 28, windowsHide: true });
const huella = f => ff('-i', f, '-f', 'framemd5', '-').toString().split('\n').filter(l => /^0,/.test(l)).map(l => l.split(',').pop().trim());
/** Primer cuadro del video, convertido a RGB como lo hace un reproductor. */
const primero = f => ff('-i', f, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int+full_chroma_inp,format=rgb24', '-f', 'rawvideo', '-');

for (const [modo, camino] of [['2d', 'web'], ['webgl', 'web'], ['2d', 'hardware'], ['2d', 'puente'], ['2d', 'crudo']]) test(`colores del lienzo: ${modo} por «${camino}»`, async t => {
  const colores = await evaluar(P + 'colores.html', { modo }, 'pieza.colores');
  const [r] = await exportar([{ pagina: P + 'colores.html', consulta: { modo }, salida: path.join(D, `colores_${modo}_${camino}.mp4`), tramo: [0, .5] }], { ...sin, camino });
  if (r.camino !== camino) return t.skip(`este navegador no tiene «${camino}»`);
  let peor = 0; const cuadro = primero(r.salida);
  colores.forEach((k, i) => { const n = parseInt(k.slice(1), 16), p = ((Math.floor(i / 3) * 320 + 160) * 720 + i % 3 * 240 + 120) * 3, v = [...cuadro.subarray(p, p + 3)], d = Math.max(...[n >> 16, n >> 8 & 255, n & 255].map((x, j) => Math.abs(x - v[j]))); peor = Math.max(peor, d); assert.ok(d <= 4, `${k} salió ${v}`); });
  t.diagnostic(`diferencia máxima: ${peor} de 255`);
});

test('los sombreadores compilados pasan a la corrida siguiente y dos corridas nunca usan los mismos', () => {
  const programa = path.join(D, 'navegador falso'), dato = n => path.join(D, n, 'Default', 'GPUCache', 'data_1'), lee = n => { traeSombreadores(programa, path.join(D, n)); return fs.existsSync(dato(n)) ? fs.readFileSync(dato(n), 'utf8') : null; }; fs.writeFileSync(programa, 'x');
  assert.equal(lee('primera'), null);
  for (const v of ['uno', 'dos', 'tres', 'cuatro']) { const n = 'de ' + v; fs.mkdirSync(path.dirname(dato(n)), { recursive: true }); fs.writeFileSync(dato(n), v); guardaSombreadores(programa, path.join(D, n)); assert.ok(!fs.existsSync(dato(n))); const fin = Date.now() + 5; while (Date.now() < fin); }
  assert.deepEqual(['a', 'b', 'c', 'd'].map(lee), ['cuatro', 'tres', 'dos', null]);                    // se guardan tres; el que ya se tomó no se repite
  const casa = path.join(os.tmpdir(), 'bizzcut-exporta', 'sombreadores'); for (const d of fs.readdirSync(casa)) try { fs.rmdirSync(path.join(casa, d)); } catch { /* las que tienen algo se quedan */ }
});

test('mismo segundo, misma imagen, en cualquier orden', async () => {
  for (const p of ['dibujo2d.html', 'webgl.html']) { const f = await cuadros(P + p, {}, [1, 3, 0, 1], { ancho: 540 }); assert.equal(f[0].ancho, 540); assert.ok(f[0].datos.equals(f[3].datos), p); assert.ok(!f[0].datos.equals(f[1].datos), p); }
});

test('cuadros exactos, tramo parcial y dos corridas iguales', async t => {
  const j = { pagina: P + 'dibujo2d.html', consulta: { escala: .5 }, salida: path.join(D, 'tramo.mp4'), tramo: '1-2.5' };
  const [a, b] = await exportar([j, j], sin);
  assert.equal(a.cuadros, 45); assert.equal(a.ancho, 540); assert.notEqual(a.salida, b.salida);
  // Lo que se dibuja es idéntico siempre (se ve por «crudo»). El H.264 por procesador de Chrome varía un poco entre corridas: aquí se mide cuánto.
  const c = { ...j, salida: path.join(D, 'crudo.mp4'), tramo: '1-1.5' }, [x, y] = await exportar([c, c], { ...sin, camino: 'crudo' }); assert.deepEqual(huella(x.salida), huella(y.salida));
  const igual = Math.min(...[...ff('-i', a.salida, '-i', b.salida, '-lavfi', 'psnr=stats_file=-', '-f', 'null', '-').toString().matchAll(/psnr_avg:([\d.]+|inf)/g)].map(m => (m[1] === 'inf' ? 99 : +m[1])));
  t.diagnostic(`peor cuadro entre dos corridas: ${igual} dB`); assert.ok(igual > 42);
  // El primer cuadro del tramo es el segundo 1, no el 0.
  const [uno, cero] = await cuadros(j.pagina, j.consulta, [1, 0]), png = n => { const f = path.join(D, n); fs.writeFileSync(f, n === 'uno.png' ? uno.datos : cero.datos); return f; };
  const psnr = f => +/psnr_avg:([\d.]+)/.exec(ff('-i', a.salida, '-i', f, '-frames:v', '1', '-lavfi', `[0:v]format=gbrp[x];[1:v]format=gbrp[y];[x][y]psnr=stats_file=-`, '-f', 'null', '-').toString())[1];
  assert.ok(psnr(png('uno.png')) > psnr(png('cero.png')) + 5);
});

test('cuatro videos a la vez, 2D y WebGL, con sus formatos', async () => {
  const r = await exportar([['dibujo2d', { formato: '9x16' }, 720], ['webgl', {}, 720], ['dibujo2d', { formato: '16x9', estilo: 'B' }, 1280], ['dibujo2d', { formato: '1x1' }, 720]].map(([p, c], i) => ({ pagina: `${P}${p}.html`, consulta: { ...c, escala: 2 / 3, dur: 2 }, salida: path.join(D, `cuatro_${i}.mp4`), calidad: 'borrador' })), sin);
  assert.deepEqual(r.map(x => [x.cuadros, x.ancho]), [[60, 720], [60, 720], [60, 1280], [60, 720]]);
});

test('se cae Chrome a mitad de un tramo y el video sale completo', async () => {
  let caidas = 0, motivo = '';
  const r = await exportar([{ pagina: P + 'dibujo2d.html', consulta: { dur: 6 }, salida: path.join(D, 'caida.mp4') }], { simultaneos: 2,
    alAvanzar: async ({ hechos, fin }) => { if (!fin && hechos > 10 && !caidas) { caidas = 1; const p = await procesoChrome(); p.kill('SIGKILL'); } }, alReintentar: x => { motivo = x.motivo; } });
  assert.equal(caidas, 1, 'no alcanzó a caerse: alarga la prueba'); assert.ok(r[0].reintentos > 0); assert.match(motivo, /Chrome se cerró/); assert.equal(r[0].cuadros, 180);
});

for (const modo of ['espera', 'bucle']) test(`una página colgada se reinicia y sigue desde ese cuadro (${modo})`, async () => {
  let veces = 0; const sv = http.createServer((q, r) => { r.setHeader('Access-Control-Allow-Origin', '*'); r.end(veces++ ? 'sigue' : 'cuélgate'); }); await new Promise(ok => sv.listen(0, '127.0.0.1', ok));
  const saltos = [], [r] = await exportar([{ pagina: P + 'cuelga.html', consulta: { modo, aviso: `http://127.0.0.1:${sv.address().port}` }, salida: path.join(D, `cuelga_${modo}.mp4`) }], { ...sin, segundosPorCuadro: 5, alReintentar: x => saltos.push(x) }); sv.close(); sv.closeAllConnections();
  assert.equal(r.cuadros, 60); assert.equal(saltos.length, 1); assert.match(saltos[0].motivo, /se quedó cerca del segundo/);
  // Tras el corte sigue el cuadro que tocaba: el último es el del final, no una repetición.
  const [fin] = await cuadros(P + 'cuelga.html', { aviso: 'about:blank' }, [59 / 30]), f = path.join(D, `fin_${modo}.png`); fs.writeFileSync(f, fin.datos);
  assert.ok(+/psnr_avg:([\d.]+|inf)/.exec(ff('-i', r.salida, '-i', f, '-lavfi', '[0:v]select=eq(n\\,59),format=gbrp[x];[1:v]format=gbrp[y];[x][y]psnr=stats_file=-', '-f', 'null', '-').toString())[1].replace('inf', '99') > 35);
});

test('si se cuelga siempre, para y dice dónde', async () => {
  await assert.rejects(exportar([{ pagina: P + 'cuelga.html', consulta: { siempre: 1 }, salida: path.join(D, 'nunca.mp4') }], { ...sin, segundosPorCuadro: 2, alReintentar: null }), /segundo (0\.9|1\.0)/);
});

test('«final» pesa bastante menos que «maxima» y se ve igual', async t => {
  const j = c => ({ pagina: P + 'dibujo2d.html', consulta: {}, salida: path.join(D, `peso_${c}.mp4`), tramo: '1-3', calidad: c });
  const [f, m] = await exportar([j('final'), j('maxima')], sin), ssim = +/All:([\d.]+)/.exec(ff('-i', f.salida, '-i', m.salida, '-lavfi', 'ssim=stats_file=-', '-f', 'null', '-').toString().trim().split('\n').at(-1))[1];
  t.diagnostic(`${(f.bytes / 1e6).toFixed(2)} MB frente a ${(m.bytes / 1e6).toFixed(2)} MB · SSIM ${ssim}`); assert.ok(f.bytes < .7 * m.bytes); assert.ok(ssim > .98);
});

test('un proyecto fuera de BizzCut se exporta con EXPORTA_RAIZ, y sin ella se explica', () => {
  const fuera = path.join(D, 'mis videos'), pagina = path.join(fuera, 'uno', 'pieza.html'), salida = path.join(D, 'fuera.mp4');
  fs.mkdirSync(path.dirname(pagina), { recursive: true }); fs.copyFileSync(P + 'dibujo2d.html', pagina); fs.writeFileSync(path.join(fuera, '.env'), 'x');
  const corre = (raiz, js) => { try { return execFileSync(process.execPath, ['--input-type=module', '-e', js], { env: { ...process.env, EXPORTA_RAIZ: raiz }, encoding: 'utf8', stdio: 'pipe', windowsHide: true }); } catch (e) { return String(e.stderr); } };
  const saca = `import { exportar, cerrar } from './kit/estudio/exporta/index.mjs'; await exportar([{ pagina: ${JSON.stringify(pagina)}, consulta: { escala: .5 }, salida: ${JSON.stringify(salida)}, tramo: [0, .5] }], { alAvanzar: null }); await cerrar();`;
  assert.match(corre('', saca), /EXPORTA_RAIZ/); assert.ok(!fs.existsSync(salida));
  assert.equal(corre(fuera, saca), ''); assert.ok(fs.existsSync(salida));
  assert.equal(corre(fuera, `import { abreServidor } from './kit/estudio/exporta/servidor.mjs'; const s = await abreServidor(); for (const r of ['.env', '..%2Ftramo.mp4']) process.stdout.write((await fetch(s.origen + '/__extra/' + r)).status + ' '); await s.cierra();`), '403 403 ');
});

test('nunca pisa un archivo', async () => {
  const f = path.join(D, 'mio.mp4'); fs.writeFileSync(f, 'original');
  const [r] = await exportar([{ pagina: P + 'colores.html', consulta: {}, salida: f, tramo: [0, .2] }], sin);
  assert.equal(fs.readFileSync(f, 'utf8'), 'original'); assert.equal(path.basename(r.salida), 'mio_2.mp4');
});

test('audio opcional', async () => {
  const a = path.join(D, 'tono.wav'); ff('-f', 'lavfi', '-i', 'sine=440:duration=0.4', a);
  const [r] = await exportar([{ pagina: P + 'colores.html', consulta: {}, salida: path.join(D, 'con audio.mp4'), audio: a }], sin);
  assert.equal(r.cuadros, 30);
});

test('un video roto se explica y no detiene a los demás', async () => {
  await assert.rejects(exportar([{ pagina: P + 'rota.html', consulta: {}, salida: path.join(D, 'rota.mp4') }, { pagina: P + 'colores.html', consulta: {}, salida: path.join(D, 'sana.mp4') }], sin), e => {
    assert.match(e.message, /noExiste/); assert.match(e.message, /Arreglo:/); assert.ok(e.resultados[1].salida); assert.equal(e.resultados[0].salida, null); return true; });
  await assert.rejects(evaluar(P + 'no_existe.html', {}, '1'), /No existe la página/);
  assert.ok(!fs.existsSync(path.join(D, 'rota.mp4')));
});

test('el reparto cede memoria y núcleos', () => {
  const G = 2 ** 30, r = o => reparto({ libre: 16 * G, hilos: 12, otros: 0, ...o });
  assert.equal(r({}), 4); assert.equal(r({ otros: 1 }), 2); assert.equal(r({ hilos: 2 }), 1);
  assert.equal(r({ libre: 2.4 * G }), 1);                         // solo cabe uno
  assert.equal(r({ activos: 3, libre: 1.6 * G }), 3);             // no abre más
  assert.equal(r({ activos: 3, libre: 1.2 * G }), 2);             // y si baja de la reserva, suelta
});

test('al cancelar no quedan Chrome ni temporales', async () => {
  const guion = path.join(D, 'cancela.mjs'), url = f => JSON.stringify(new URL(f, import.meta.url).href);
  fs.writeFileSync(guion, `import { exportar } from ${url('../exporta/index.mjs')}; import { procesoChrome } from ${url('../exporta/navegador.mjs')}; import { temporal } from ${url('../exporta/sistema.mjs')};
    exportar([{ pagina: '${P}dibujo2d.html', consulta: { dur: 20 }, salida: ${JSON.stringify(path.join(D, 'cancelada.mp4'))} }], { alAvanzar: async ({ hechos }) => { if (hechos > 5) { console.log(JSON.stringify({ pid: (await procesoChrome()).pid, dir: temporal() })); process.emit('SIGINT'); } } });`);
  let salida = ''; try { execFileSync(process.execPath, [guion], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); } catch (e) { salida = e.stdout.toString(); assert.equal(e.status, 130); }
  const { pid, dir } = JSON.parse(salida); assert.throws(() => process.kill(pid, 0), 'Chrome sigue abierto'); assert.ok(!fs.existsSync(dir), 'quedó la carpeta temporal'); assert.ok(!fs.existsSync(path.join(D, 'cancelada.mp4')));
});
