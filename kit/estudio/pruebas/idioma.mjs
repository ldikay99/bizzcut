// Pruebas de idiomas y letras: node kit/estudio/pruebas/idioma.mjs   (sin Chrome: traducir, partir renglones y escoger letras; con --navegador: revisa la misma pieza en cuatro idiomas)
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
import { ficha, palabras, codigo, numeros, cuenta } from '../escena/idioma.js'; import { saca, traduce } from '../escena/traduce.js'; import { letrasPara } from '../letras.mjs'; import { faltan, familia, traer } from '../../letras/letras.mjs';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), FAM = path.join(AQUI, '../../letras/familias'), D = path.join(AQUI, 'escena_idioma'), lee = f => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8')), P = lee('pieza.json'), IDS = ['en', 'ru', 'zh', 'ar'];
let n = 0; const prueba = async (que, f) => { try { await f(); n++; console.log(`  ✓ ${que}`); } catch (e) { console.error(`  ✗ ${que}`); throw e; } }, todo = o => JSON.stringify(o);

await prueba('el idioma se entiende por nombre o por código', () => { assert.deepEqual(['ruso', 'chino', 'inglés', 'ar'].map(codigo), ['ru', 'zh', 'en', 'ar']); });
await prueba('la traducción cambia solo los textos: objetos, colores y horas quedan iguales', () => {
  for (const id of IDS) { const { j, faltan: f } = traduce(P, lee(`idiomas/${id}.json`), { de: 'es' }); assert.deepEqual(f, []); assert.equal(todo(j.escenas.map(e => [e.tipo, e.datos?.objeto])), todo(P.escenas.map(e => [e.tipo, e.datos?.objeto]))); assert.equal(j.marca.cuenta, P.marca.cuenta); assert.notEqual(todo(j), todo(P)); }
});
await prueba('un texto que cambió en el original vuelve a pedirse', () => { const j = structuredClone(P); j.escenas[1].textos = 'Tu día'; assert.deepEqual(traduce(j, lee('idiomas/ru.json'), { de: 'es' }).faltan.map(q => q.dice), ['Tu día']); assert.ok(saca(j).some(q => q.dice === 'Tu día')); });
await prueba('ningún renglón empieza con un signo de cierre, ni en chino ni en japonés', () => { for (const [id, s] of [['zh', '你的生意，也能有这样的广告。真的！'], ['ja', '予約は「いつでも」受付中です。']]) { const l = palabras(s, ficha(id)); assert.equal(l.join(''), s); assert.ok(l.length > 3); for (const p of l) assert.doesNotMatch(p, /^[，。！？、」』）]/); } });
await prueba('el chino se lee por letras y los números siguen al idioma', () => { assert.ok(cuenta('你的生意也能有这样的广告', ficha('zh')) >= 3); assert.match(numeros('$60.000', 'es', 'en'), /60,000/); });
await prueba('una letra de título cualquiera: se usa donde alcanza y en ruso trae quien la supla', async () => { const L = await letrasPara({ letras: { titulo: 'Bungee' }, idioma: 'ru', dir: D }); assert.equal(L.roles.titulo.familia in L.familias, true); assert.ok(L.idioma.display || L.idioma.sans); assert.ok(faltan(path.join(FAM, 'bungee', fs.readdirSync(path.join(FAM, 'bungee')).find(f => /\.ttf$/.test(f))), 'Привет').length > 0); });
await prueba('el archivo propio de un cliente, y una letra que no existe dice qué hacer', async () => {
  const T = path.join(D, 'salida/letra propia ñ'); fs.mkdirSync(T, { recursive: true }); try { fs.copyFileSync(path.join(FAM, 'orbitron', fs.readdirSync(path.join(FAM, 'orbitron')).find(f => /\.ttf$/.test(f))), path.join(T, 'mi letra.ttf')); const L = await letrasPara({ letras: { datos: { archivo: 'mi letra.ttf' } }, dir: T }); assert.equal(Object.keys(L.familias).length, 1); } finally { fs.rmSync(T, { recursive: true, force: true }); }
  await assert.rejects(letrasPara({ letras: { titulo: 'Letra Que No Existe' }, dir: D }), /Letra Que No Existe/);
});
if (process.argv.includes('--internet')) await prueba('una letra del catálogo que no viene incluida se trae por su nombre', async () => { assert.ok(familia('Bagel Fat One')); await traer('Bagel Fat One'); const L = await letrasPara({ letras: { apoyo: 'Bagel Fat One' }, dir: D }); assert.equal(Object.values(L.familias)[0].nombre, 'Bagel Fat One'); });
if (process.argv.includes('--navegador')) {
  const { spawnSync } = await import('node:child_process'), corre = (...a) => { const r = spawnSync(process.execPath, [path.join(AQUI, '../estudio.mjs'), ...a], { encoding: 'utf8' }); return { bien: r.status === 0, t: r.stdout + r.stderr }; };
  await prueba('la misma pieza pasa revisa en inglés, ruso, chino y árabe', () => { const r = corre('revisa', D, '--idiomas', IDS.join(',')); assert.ok(r.bien, r.t); assert.equal(r.t.match(/✓/g).length, IDS.length, r.t); });
  await prueba('un carácter que ninguna letra trae es un error y dice cuál', () => {
    const T = fs.mkdtempSync(path.join(os.tmpdir(), 'idioma ñ ')); try { fs.cpSync(D, T, { recursive: true, filter: f => !/salida$/.test(f) }); const f = path.join(T, 'idiomas/ru.json'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('Ваш график', 'Ваш 漢')); const r = corre('revisa', T, '--idiomas', 'ru'); assert.ok(!r.bien); assert.match(r.t, /no trae.*漢/); } finally { fs.rmSync(T, { recursive: true, force: true }); }
  });
}
console.log(`${n} pruebas bien.`);
