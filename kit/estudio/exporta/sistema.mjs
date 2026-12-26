// Lo que depende del computador: programas, memoria, carpetas temporales y limpieza. Windows, Linux y macOS.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const RAIZ = path.resolve(AQUI, '..', '..', '..');
/** Otra carpeta de la que también se sirven páginas, si los proyectos viven fuera del repo. */
export let EXTRA = process.env.EXPORTA_RAIZ ? path.resolve(process.env.EXPORTA_RAIZ) : null;
const dentro = (base, f) => { const r = path.relative(base, f); return r.startsWith('..') || path.isAbsolute(r) ? null : r; };
/** Ruta web de un archivo del repo o de EXPORTA_RAIZ; null si está en otra parte. */
export function rutaWeb(archivo) {
  const r = dentro(RAIZ, archivo), x = r === null && EXTRA ? dentro(EXTRA, archivo) : null, web = v => v.split(path.sep).map(encodeURIComponent).join('/');
  return r !== null ? '/' + web(r) : x !== null ? '/__extra/' + web(x) : null;
}
/** Permite servir estas carpetas aunque estén fuera del repo: abre la que las contiene a todas, nunca un disco entero. */
export function sirveTambien(carpetas) {
  const fuera = carpetas.map(c => path.resolve(c)).filter(c => dentro(RAIZ, c) === null); if (!fuera.length || process.env.EXPORTA_RAIZ) return;
  let base = fuera[0]; while (fuera.some(c => dentro(base, c) === null) && path.dirname(base) !== base) base = path.dirname(base);
  if (path.dirname(base) === base) throw new ErrorExporta('Estas carpetas no tienen ninguna en común.', 'sácalas en órdenes separadas.');
  EXTRA = base;
}
const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';

/** Error con la causa y el arreglo. `fatal`: repetir el tramo no serviría de nada. */
export class ErrorExporta extends Error {
  constructor(que, arreglo, { fatal = true, causa } = {}) {
    super(arreglo ? `${que}\n  Arreglo: ${arreglo}` : que, causa ? { cause: causa } : undefined);
    this.name = 'ErrorExporta'; this.fatal = fatal;
  }
}

// ---------- programas ----------
const existe = f => { try { return !!f && fs.statSync(f).isFile(); } catch { return false; } };

function enPath(nombre) {
  const carpetas = (process.env.PATH || '').split(path.delimiter).filter(Boolean).map(d => d.replace(/^"|"$/g, ''));
  for (const d of carpetas) for (const e of WIN ? ['.exe'] : ['']) { const f = path.join(d, nombre + e); if (existe(f)) return f; }
}

let chrome;
/** Chrome, Chromium, Edge o Brave. La variable CHROME manda. */
export function buscaChrome() {
  if (chrome) return chrome;
  if (process.env.CHROME) {
    if (existe(process.env.CHROME)) return chrome = process.env.CHROME;
    throw new ErrorExporta(`La variable CHROME apunta a «${process.env.CHROME}», que no existe.`, 'corrígela o quítala para que se busque solo.');
  }
  const casa = os.homedir(), lista = [];
  if (WIN) {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean))
      for (const r of ['Google/Chrome/Application/chrome.exe', 'Chromium/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe']) lista.push(path.join(base, r));
  } else if (MAC) {
    for (const base of ['/Applications', path.join(casa, 'Applications')])
      for (const n of ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser']) lista.push(`${base}/${n}.app/Contents/MacOS/${n}`);
  }
  for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable', 'brave-browser', 'brave']) lista.push(enPath(n));
  if (!WIN && !MAC) lista.push('/usr/bin/google-chrome', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/lib/chromium/chromium', '/snap/bin/chromium', '/var/lib/flatpak/exports/bin/org.chromium.Chromium', '/usr/bin/microsoft-edge', '/usr/bin/brave-browser');
  // Orden de preferencia: primero todos los Chrome, después Chromium, Edge y Brave.
  const peso = f => { const i = ['chrome', 'chromium', 'edge', 'brave'].findIndex((n, k) => k ? f.toLowerCase().includes(n) : /google[- /]?chrome|google\/chrome/i.test(f.replace(/\\/g, '/'))); return i < 0 ? 9 : i; };
  chrome = lista.filter(existe).sort((a, b) => peso(a) - peso(b))[0];
  if (!chrome) throw new ErrorExporta('No encuentro Chrome, Chromium, Edge ni Brave.', 'instala uno, o indica dónde está con la variable CHROME (ruta completa del programa).');
  return chrome;
}

const programas = {};
/** ffmpeg o ffprobe. Las variables FFMPEG y FFPROBE mandan. */
export function buscaPrograma(nombre) {
  if (programas[nombre]) return programas[nombre];
  const fijo = process.env[nombre.toUpperCase()];
  if (fijo && !existe(fijo)) throw new ErrorExporta(`La variable ${nombre.toUpperCase()} apunta a «${fijo}», que no existe.`, 'corrígela o quítala.');
  const ext = WIN ? '.exe' : '', junto = nombre === 'ffprobe' && programas.ffmpeg ? path.join(path.dirname(programas.ffmpeg), nombre + ext) : null;
  const lista = [fijo, junto, enPath(nombre), ...(WIN
    ? [path.join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Links', nombre + ext), 'C:/ffmpeg/bin/' + nombre + ext, path.join(process.env.PROGRAMFILES || '', 'ffmpeg/bin', nombre + ext), 'C:/ProgramData/chocolatey/bin/' + nombre + ext, path.join(os.homedir(), 'scoop/shims', nombre + ext)]
    : ['/opt/homebrew/bin/', '/usr/local/bin/', '/usr/bin/', '/snap/bin/', path.join(os.homedir(), '.local/bin/')].map(d => d + nombre))];
  const f = lista.find(existe);
  if (!f) throw new ErrorExporta(`No encuentro ${nombre}.`, `instala ffmpeg (trae ${nombre}) con winget, brew o apt, o indica la ruta con la variable ${nombre.toUpperCase()}.`);
  return programas[nombre] = f;
}

let pptr;
export function puppeteer() {
  if (pptr) return pptr;
  try { return pptr = createRequire(path.join(RAIZ, 'kit/herramientas/render.js'))('puppeteer-core'); }
  catch (e) { throw new ErrorExporta('Falta puppeteer-core en kit/herramientas/node_modules.', 'corre el instalador del repo: ./instalar.sh, o instalar.ps1 en Windows.', { causa: e }); }
}

// ---------- memoria ----------
/** Memoria que se puede usar ya, en bytes. En macOS os.freemem() no cuenta lo que el sistema suelta al pedirlo. */
export function memoriaLibre() {
  if (MAC) {
    const r = spawnSync('vm_stat', { encoding: 'utf8' });
    if (r.status === 0) {
      const pagina = +(/page size of (\d+)/.exec(r.stdout) || [])[1] || 4096;
      const n = k => +(new RegExp(`${k}:\\s+(\\d+)`).exec(r.stdout) || [])[1] || 0;
      return pagina * (n('Pages free') + n('Pages inactive') + n('Pages speculative') + n('Pages purgeable'));
    }
  }
  return os.freemem();
}
export const nucleos = () => os.availableParallelism?.() || os.cpus().length;

// ---------- temporales, procesos hijos y limpieza ----------
const BASE = path.join(os.tmpdir(), 'bizzcut-exporta');
const hijos = new Set();          // procesos abiertos por este programa, y solo esos
let carpeta;

const vive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Borra una carpeta temporal nuestra, por su ruta exacta. Si Windows aún no la suelta, no es motivo para fallar: al salir se intenta otra vez. */
export const borra = d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* sigue en uso */ } };

/** Carpeta temporal de esta corrida. Solo se borra esta, por su ruta exacta; nunca las de otras corridas. */
export function temporal() {
  if (carpeta) return carpeta;
  fs.mkdirSync(BASE, { recursive: true });
  carpeta = fs.mkdtempSync(path.join(BASE, `${process.pid}-`));
  return carpeta;
}

/** Deja dicho cuántos tramos lleva este programa, para que otro exportador abierto en otra terminal reparta con él. */
export function anuncia(puestos) { try { fs.writeFileSync(path.join(temporal(), 'puestos'), String(puestos)); } catch { /* solo informa */ } }
/** Cuántos exportadores más están trabajando ahora en este computador. */
export function otrosExportadores() {
  let otros = 0;
  try {
    for (const n of fs.readdirSync(BASE)) {
      const pid = +(/^(\d+)-/.exec(n) || [])[1];
      if (!pid || pid === process.pid || !vive(pid)) continue;
      try { if (+fs.readFileSync(path.join(BASE, n, 'puestos'), 'utf8') > 0) otros++; } catch { /* aún no exporta */ }
    }
  } catch { /* no hay nadie */ }
  return otros;
}

// ---------- sombreadores ya compilados ----------
// Cada corrida abre Chrome con un perfil vacío, y compilar los sombreadores de una escena 3D toma varios segundos. Aquí se guarda solo esa parte del perfil
// para la corrida siguiente. Se mueve, no se copia: copiar cien archivos con un antivirus mirando tarda más que compilar. Quien la mueve se la queda
// hasta que termina, así que dos corridas a la vez nunca usan la misma: la otra toma una de repuesto o compila. Si algo falla, se compila y ya.
const PARTES = [['Default', 'GPUCache'], ['GrShaderCache'], ['ShaderCache']], TOPE = 96 * 1024 ** 2, REPUESTOS = 3;
const pesa = d => { try { return fs.readdirSync(d, { withFileTypes: true }).reduce((n, f) => n + (f.isDirectory() ? pesa(path.join(d, f.name)) : fs.statSync(path.join(d, f.name)).size), 0); } catch { return 0; } };
/** Una carpeta por navegador y versión: si Chrome se actualiza, empieza otra. */
function casaSombreadores(programa) { const s = fs.statSync(programa); return path.join(BASE, 'sombreadores', createHash('sha1').update(`${programa}|${s.size}|${s.mtimeMs}`).digest('hex').slice(0, 12)); }
const guardados = d => { try { return fs.readdirSync(d).filter(n => /^c\d+-\d+$/.test(n)).sort((a, b) => parseInt(b.slice(1)) - parseInt(a.slice(1))); } catch { return []; } };
function mueve(de, a) { for (const p of PARTES) { const x = path.join(de, ...p), y = path.join(a, ...p); if (fs.existsSync(x)) { fs.mkdirSync(path.dirname(y), { recursive: true }); fs.renameSync(x, y); } } }
/** Pone en `perfil`, que está vacío, los de la última corrida que los haya soltado. */
export function traeSombreadores(programa, perfil) {
  if (process.env.EXPORTA_SIN_CACHE) return;
  try { const d = casaSombreadores(programa); for (const c of guardados(d)) { const mio = path.join(perfil, 'traidos'); fs.mkdirSync(perfil, { recursive: true }); try { fs.renameSync(path.join(d, c), mio); } catch { continue; /* otra corrida se adelantó */ } mueve(mio, perfil); return; } } catch { for (const p of PARTES) borra(path.join(perfil, ...p)); }
}
/** Con Chrome ya cerrado, los deja para la corrida siguiente. */
export function guardaSombreadores(programa, perfil) {
  if (process.env.EXPORTA_SIN_CACHE) return;
  try {
    const n = PARTES.reduce((s, p) => s + pesa(path.join(perfil, ...p)), 0); if (!n || n > TOPE) return;   // si creció demasiado, la próxima empieza de cero
    const d = casaSombreadores(programa), listo = path.join(perfil, 'listos'); fs.mkdirSync(d, { recursive: true }); mueve(perfil, listo);
    fs.renameSync(listo, path.join(d, `c${Date.now()}-${process.pid}`)); guardados(d).slice(REPUESTOS).forEach(c => borra(path.join(d, c)));
  } catch { /* solo ahorra tiempo */ }
}

export function lanza(programa, args, opciones = {}) {
  const p = spawn(programa, args, { windowsHide: true, ...opciones });
  adopta(p);
  return p;
}
export function adopta(p) { if (p?.pid) { hijos.add(p); p.once('exit', () => hijos.delete(p)); } }

/** Mata un proceso nuestro con los que él abrió. */
export function mata(p) {
  if (!p?.pid || p.exitCode !== null || p.signalCode) return;
  if (WIN) spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true });
  else { try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* ya no está */ } } }
}

export function limpia() {
  for (const p of [...hijos]) mata(p);
  hijos.clear();
  if (carpeta) { borra(carpeta); carpeta = null; }
}

let vigilando = false;
export let cancelado = false;
/** Ctrl+C, cierre de la terminal o final del programa: no queda nada nuestro abierto. */
export function vigila() {
  if (vigilando) return;
  vigilando = true;
  process.on('exit', limpia);
  for (const [s, codigo] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(s, () => {
    if (!cancelado) { cancelado = true; console.error('\nCancelado: cierro lo que abrí y borro los temporales.'); }
    process.exit(codigo);
  });
}
