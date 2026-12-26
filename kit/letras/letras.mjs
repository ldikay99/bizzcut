#!/usr/bin/env node
// Cualquier letra por su nombre. Las incluidas están en familias/; las demás del catálogo se traen la primera vez y quedan en bajadas/.
//   node kit/letras/letras.mjs buscar serif cirilico      nombre, categoría, alfabeto o rasgo
//   node kit/letras/letras.mjs traer "Playfair Display"   deja lista una familia
//   node kit/letras/letras.mjs todas                      baja el catálogo completo (unos 2 GB)
//   node kit/letras/letras.mjs falta "Oswald" "Привет"     qué caracteres no trae
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const AQUI = path.dirname(fileURLToPath(import.meta.url));
const BAJADAS = path.join(AQUI, 'bajadas'), FIRMAS = ['00010000', '4f54544f', '74727565', '774f4646', '774f4632', '74746366'];   // ttf, otf, true, woff, woff2, ttc
let _indice;
export const indice = () => _indice ||= JSON.parse(fs.readFileSync(path.join(AQUI, 'indice.json'), 'utf8'));
const llano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Ficha de una familia por su nombre, sin importar tildes, espacios ni mayúsculas. null si no está en el catálogo. */
export function familia(nombre) { const n = llano(nombre); return indice().familias.find(f => llano(f.nombre) === n) || null; }

/** Nombres parecidos, para cuando se escribe mal. */
export function parecidas(nombre, cuantas = 5) {
  const pares = s => new Set(Array.from({ length: Math.max(1, s.length - 1) }, (_, i) => s.slice(i, i + 2))), a = pares(llano(nombre));
  return indice().familias.map(f => { const b = pares(llano(f.nombre)); let c = 0; for (const p of a) if (b.has(p)) c++; return [2 * c / (a.size + b.size), f.nombre]; }).sort((x, y) => y[0] - x[0]).slice(0, cuantas).filter(q => q[0] > .3).map(q => q[1]);
}

/** Familias que cumplen todas las palabras: categoría, alfabeto, «variable», «cursiva», «incluida» o parte del nombre. */
export function buscar(...palabras) {
  return indice().familias.filter(f => palabras.every(p => { const q = llano(p); return llano(f.nombre).includes(q) || llano(f.categoria) === q || f.alfabetos.some(a => llano(a) === q) || (q === 'variable' && f.archivos.some(a => a.ejes)) || (q === 'cursiva' && f.archivos.some(a => a.cursiva)) || (q === 'incluida' && f.incluida); }));
}

/** La letra que mejor reemplaza a otra en un alfabeto: { categoria, peso } describen a la original. Prefiere las incluidas y las que tienen ese peso. */
export function paraAlfabeto(alfabeto, { categoria = 'sans', peso = 700 } = {}) {
  const fijas = indice().alfabetos[alfabeto] || {}, orden = [fijas[categoria], fijas.sans, ...Object.values(fijas)].filter(Boolean);
  const tiene = f => f && f.archivos.some(a => a.ejes?.wght ? peso >= a.ejes.wght[0] && peso <= a.ejes.wght[1] : Math.abs(a.peso - peso) <= 100);
  return orden.map(familia).find(tiene) || familia(orden[0] || '') || null;
}

const vale = (b, tam) => b.length > 1000 && FIRMAS.includes(b.subarray(0, 4).toString('hex')) && (!tam || b.length === tam);
const carpetaDe = f => f.incluida ? path.join(AQUI, 'familias', f.carpeta) : path.join(BAJADAS, f.carpeta);

/** Deja la familia en el disco y devuelve { ...ficha, archivos: [{ ruta, peso, cursiva, ejes }] }. La primera vez puede necesitar internet. */
export async function traer(nombre) {
  const f = familia(nombre); if (!f) { const p = parecidas(nombre); throw new Error(`No hay una letra «${nombre}» en el catálogo.${p.length ? ` ¿Será ${p.join(', ')}?` : ''} Si el cliente la tiene, pon la ruta de su archivo.`); }
  const dir = carpetaDe(f), sano = (r, t) => fs.existsSync(r) && fs.statSync(r).size === t;
  if (!f.incluida) {
    fs.mkdirSync(dir, { recursive: true });
    for (const a of [...f.archivos, { archivo: f.textoLicencia, texto: true }].filter(q => q.archivo)) {
      const ruta = path.join(dir, a.archivo); if (a.texto ? fs.existsSync(ruta) : sano(ruta, a.tam)) continue;
      const url = `${indice().origen}/${f.dir}/${encodeURIComponent(a.archivo)}`; let b, fallo;
      for (let i = 0; i < 3 && !b; i++) try { const r = await fetch(url); if (!r.ok) throw new Error('respuesta ' + r.status); const q = Buffer.from(await r.arrayBuffer()); if (!a.texto && !vale(q, a.tam)) throw new Error('llegó incompleta'); b = q; } catch (e) { fallo = e; await new Promise(s => setTimeout(s, 400 * (i + 1))); }
      if (!b) throw new Error(`No se pudo traer «${f.nombre}» (${fallo.message}). Hace falta internet la primera vez, o bajar todo con: node kit/letras/letras.mjs todas`);
      const tmp = `${ruta}.${process.pid}`; fs.writeFileSync(tmp, b); fs.renameSync(tmp, ruta);
    }
  }
  return { ...f, archivos: f.archivos.map(a => ({ ...a, ruta: path.join(dir, a.archivo) })) };
}

/** Un archivo del cliente (ttf, otf, woff, woff2). Se usa donde está: no se copia al repo, porque su licencia es de quien la compró. */
export function propia(ruta) {
  if (!fs.existsSync(ruta)) throw new Error(`No encuentro la letra ${ruta}`); const b = fs.readFileSync(ruta);
  if (!vale(b)) throw new Error(`${path.basename(ruta)} no es una letra ttf, otf, woff o woff2`);
  return { nombre: path.parse(ruta).name, propia: true, categoria: null, alfabetos: [], archivos: [{ ruta: path.resolve(ruta), archivo: path.basename(ruta), peso: null }] };
}

/** Caracteres que trae un ttf u otf (tabla cmap). Para woff y woff2 devuelve null: ahí se mide en el navegador. */
export function caracteres(ruta) {
  const b = fs.readFileSync(ruta), firma = b.subarray(0, 4).toString('latin1'); if (firma.startsWith('wOF')) return null;
  const ini = firma === 'ttcf' ? b.readUInt32BE(12) : 0, n = b.readUInt16BE(ini + 4); let c = 0;
  for (let i = 0; i < n; i++) { const p = ini + 12 + i * 16; if (b.toString('latin1', p, p + 4) === 'cmap') c = b.readUInt32BE(p + 8); }
  if (!c) return null; const s = new Set(), subs = []; for (let i = 0; i < b.readUInt16BE(c + 2); i++) subs.push(c + b.readUInt32BE(c + 4 + i * 8 + 4));
  for (const o of new Set(subs)) {
    const fmt = b.readUInt16BE(o);
    if (fmt === 12) for (let i = 0, g = b.readUInt32BE(o + 12); i < g; i++) { const p = o + 16 + i * 12, a = b.readUInt32BE(p), z = b.readUInt32BE(p + 4), id = b.readUInt32BE(p + 8); for (let k = a; k <= z; k++) if (id + k - a) s.add(k); }
    else if (fmt === 4) {
      const m = b.readUInt16BE(o + 6) / 2, fin = o + 14, com = fin + m * 2 + 2, del = com + m * 2, ran = del + m * 2;
      for (let i = 0; i < m; i++) { const z = b.readUInt16BE(fin + i * 2), a = b.readUInt16BE(com + i * 2), d = b.readUInt16BE(del + i * 2), r = b.readUInt16BE(ran + i * 2); for (let k = a; k <= z && k < 0xffff; k++) { let id = r ? b.readUInt16BE(ran + i * 2 + r + (k - a) * 2) : k; if (id) id = (id + d) & 0xffff; if (id) s.add(k); } }
    }
  }
  return s;
}
/** Los caracteres de un texto que la letra no trae. [] si están todos; null si no se puede saber desde aquí. */
export function faltan(ruta, texto) { const c = caracteres(ruta); return c && [...new Set(texto)].filter(q => !/[\s\u200b-\u200f\u2060\ufe00-\ufe0f]/.test(q) && !c.has(q.codePointAt(0))); }

/** Baja el catálogo completo desde las descargas de BizzCut y lo deja en bajadas/. */
export async function todas(di = console.log) {
  fs.mkdirSync(BAJADAS, { recursive: true });
  for (const p of indice().paquetes) {
    const hecho = path.join(BAJADAS, `.${p.archivo}.listo`); if (fs.existsSync(hecho)) { di(`${p.archivo}: ya estaba`); continue; }
    di(`${p.archivo} (${Math.round(p.tam / 2 ** 20)} MB)…`); const r = await fetch(p.url); if (!r.ok) throw new Error(`${p.archivo}: respuesta ${r.status}`);
    const tmp = path.join(os.tmpdir(), `${process.pid}-${p.archivo}`), sale = fs.createWriteStream(tmp);
    try {
      for await (const t of r.body) if (!sale.write(t)) await new Promise(s => sale.once('drain', s)); await new Promise((s, m) => sale.end(e => e ? m(e) : s()));
      if (fs.statSync(tmp).size !== p.tam) throw new Error(`${p.archivo} llegó incompleto: vuelve a correr la orden`);
      const x = spawnSync(process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xzf', tmp, '-C', BAJADAS], { encoding: 'utf8' }); if (x.status !== 0) throw new Error(`No se pudo abrir ${p.archivo}: ${x.stderr || x.error}`);
      fs.writeFileSync(hecho, '');
    } finally { fs.rmSync(tmp, { force: true }); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [orden, ...r] = process.argv.slice(2), linea = f => `${f.incluida ? '●' : '○'} ${f.nombre} · ${f.categoria} · ${f.alfabetos.filter(a => a !== 'latino').join(', ') || 'latino'}`;
  try {
    if (orden === 'buscar') { const l = buscar(...r); console.log(l.slice(0, 60).map(linea).join('\n')); console.log(`${l.length} familias${l.length > 60 ? ' (salen 60)' : ''} · ● incluida · ○ se trae sola al usarla`); }
    else if (orden === 'traer') { const f = await traer(r.join(' ')); console.log(f.archivos.map(a => a.ruta).join('\n')); }
    else if (orden === 'falta') { const f = await traer(r[0]), q = faltan(f.archivos[0].ruta, r.slice(1).join(' ')); console.log(q.length ? `Le faltan: ${q.join(' ')}` : 'Los trae todos'); }
    else if (orden === 'todas') await todas();
    else console.log('Uso: node kit/letras/letras.mjs buscar <palabras> | traer <nombre> | falta <nombre> <texto> | todas');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
