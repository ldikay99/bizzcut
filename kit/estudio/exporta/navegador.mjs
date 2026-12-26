// Un solo Chrome sin ventana, compartido por todos los videos. Cada tramo usa su propia pestaña.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ErrorExporta, RAIZ, rutaWeb, guardaSombreadores, traeSombreadores, adopta, borra, buscaChrome, mata, puppeteer, temporal, vigila } from './sistema.mjs';
import { abreServidor } from './servidor.mjs';

const CLIENTE = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'cliente.js'), 'utf8');
const ESPERA = 1000 * (+process.env.ESPERA || 60);

const PLAZO = 5 * 60000;                     // tope de cualquier llamada suelta a la página; los cuadros tienen el suyo en index.mjs
/** Nada espera para siempre: si `promesa` no termina a tiempo, falla con `error()`. */
function conPlazo(promesa, ms, error) { let t; return Promise.race([promesa, new Promise((_, mal) => { t = setTimeout(() => mal(error()), ms); })]).finally(() => clearTimeout(t)); }

const banderas = cpu => ['--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--disable-background-networking',
  '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--gpu-disk-cache-size-kb=65536', '--gpu-program-cache-size-kb=65536',   // caben los sombreadores de varias piezas: con los 6 MB de fábrica, una borra los de la otra
  '--enable-unsafe-swiftshader',                                         // WebGL por procesador cuando no hay tarjeta
  ...(cpu ? ['--disable-gpu'] : ['--enable-gpu', '--ignore-gpu-blocklist']),
  ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [])];

export async function abreChrome({ cpu = false } = {}) {
  vigila();
  const pptr = puppeteer(), programa = buscaChrome(), perfil = fs.mkdtempSync(path.join(temporal(), 'perfil-'));
  if (!cpu) traeSombreadores(programa, perfil);   // compilarlos es lo que más tarda en una hoja; los de la vez pasada sirven
  let br;
  try {
    // Por tubería: si este programa muere de golpe, la tubería se cierra y Chrome se cierra solo.
    br = await pptr.launch({ executablePath: programa, headless: true, pipe: true, userDataDir: perfil, args: banderas(cpu), protocolTimeout: 0,
      defaultViewport: { width: 640, height: 640 }, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
  } catch (e) { throw new ErrorExporta(`Chrome no arrancó (${programa}): ${String(e.message).split('\n')[0]}`, 'cierra programas si falta memoria, o indica otro navegador con la variable CHROME.', { fatal: false, causa: e }); }
  const proceso = br.process();
  adopta(proceso);
  return {
    br, proceso, vivo: () => br.connected,
    async cierra() {
      let t; const plazo = new Promise(ok => { t = setTimeout(() => ok(false), 5000); });
      const bien = br.connected && await Promise.race([br.close().then(() => true, () => false), plazo]); clearTimeout(t);
      mata(proceso);
      if (bien && !cpu) guardaSombreadores(programa, perfil);
      borra(perfil);
    },
  };
}

/** Abre una página del repo, espera a que esté lista y devuelve sus datos. */
export async function abrePieza(chrome, servidor, pagina, consulta) {
  const archivo = path.resolve(RAIZ, pagina);
  if (!rutaWeb(archivo)) throw new ErrorExporta(`«${pagina}» está fuera de BizzCut.`, 'pon la página dentro de esa carpeta, o la carpeta de tus proyectos en la variable EXPORTA_RAIZ.');
  if (!fs.existsSync(archivo)) throw new ErrorExporta(`No existe la página «${pagina}».`, 'revisa la ruta; se cuenta desde la raíz del repo.');
  const p = await conPlazo(chrome.br.newPage(), ESPERA, () => { mata(chrome.proceso); return new Error('no responde'); }).catch(e => { throw new ErrorExporta(`Chrome no abrió otra pestaña: ${e.message}`, 'suele ser falta de memoria.', { fatal: false, causa: e }); });
  const avisos = []; let alCerrar;
  const cayo = new Promise((_, mal) => {
    p.once('error', e => mal(new ErrorExporta(`Se cayó la pestaña de «${pagina}»: ${e.message}`, 'suele ser falta de memoria; cierra programas o usa menos videos a la vez.', { fatal: false })));
    chrome.br.once('disconnected', alCerrar = () => mal(new ErrorExporta('Chrome se cerró a mitad del trabajo.', 'suele ser falta de memoria o un fallo de la tarjeta gráfica; prueba con { cpu: true }.', { fatal: false })));
  });
  cayo.catch(() => {});
  p.on('pageerror', e => avisos.push(`error de la página: ${e.message}`));
  p.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) avisos.push(`no cargó ${decodeURIComponent(r.url().replace(servidor.origen, ''))} (${r.status()})`); });
  p.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) avisos.push(`consola: ${m.text()}`); });
  /** Llama a una función del cliente y traduce sus fallos. */
  const llama = async (fn, dato, plazo = PLAZO) => {
    const pide = Promise.race([p.evaluate(fn, dato), cayo]);
    try { return await (plazo ? conPlazo(pide, plazo, () => new ErrorExporta(`«${pagina}» no respondió en ${plazo / 1000} s.`, 'aligera esa escena o revisa que no tenga un bucle sin fin.', { fatal: false })) : pide); }
    catch (e) {
      if (e instanceof ErrorExporta) throw e;
      const m = String(e.message || e);
      if (m.includes('PIEZA:')) throw new ErrorExporta(`Falla el código de «${pagina}»: ${m.slice(m.indexOf('PIEZA:') + 7)}`, 'corrige esa función en la página; repetir no lo cambia.', { causa: e });
      if (!chrome.vivo()) return await cayo;
      throw new ErrorExporta(`Falló un cuadro de «${pagina}»: ${m}`, 'si se repite, prueba con { cpu: true }.', { fatal: false, causa: e });
    }
  };
  // Si la pestaña está colgada y no se deja cerrar, se cierra Chrome entero; los demás tramos siguen desde donde iban.
  const cierra = async () => { chrome.br.off('disconnected', alCerrar); if (chrome.vivo()) await conPlazo(p.close(), 8000, () => new Error('colgada')).catch(e => { if (e.message === 'colgada') mata(chrome.proceso); }); };
  try {
    await p.evaluateOnNewDocument(CLIENTE);
    const detalle = () => (avisos.length ? ` La página avisó: ${[...new Set(avisos)].slice(0, 6).join('; ')}.` : '');
    try { await Promise.race([p.goto(servidor.direccion(pagina, consulta), { waitUntil: 'load', timeout: ESPERA }), cayo]); await Promise.race([p.waitForFunction(() => window.pieza && typeof window.pieza.dibuja === 'function', { timeout: ESPERA, polling: 50 }), cayo]); }
    catch (e) { if (e instanceof ErrorExporta) throw e; throw new ErrorExporta(`«${pagina}» no creó window.pieza en ${ESPERA / 1000} s.${detalle()}`, 'revisa kit/estudio/CONTRATO.md: la página tiene que definir window.pieza con lienzo, dur y dibuja(t).', { causa: e }); }
    const datos = await conPlazo(llama(() => window.__exporta.listo(), null, 0), ESPERA, () => new ErrorExporta(`listo() de «${pagina}» no terminó en ${ESPERA / 1000} s.${detalle()}`, 'revisa qué archivo no carga, o sube el plazo con la variable ESPERA (segundos).'));
    return { p, datos, avisos, llama, cierra };
  } catch (e) { await cierra(); throw e; }
}

// ---------- sesión compartida ----------
// Llamadas seguidas (evaluar, cuadros, exportar) usan el mismo Chrome; se cierra solo cuando nadie lo pide.
let sesion = null, usos = 0, reloj = null;

export async function toma({ cpu = !!process.env.EXPORTA_CPU } = {}) {
  usos++; clearTimeout(reloj);
  try {
    const antes = sesion;
    if (antes) { const s = await antes.catch(() => null); if ((!s || !s.chrome.vivo() || (s.cpu !== cpu && usos === 1)) && sesion === antes) await tira(); }
    sesion ||= (async () => { const servidor = await abreServidor(); try { return { servidor, cpu, chrome: await abreChrome({ cpu }) }; } catch (e) { await servidor.cierra(); throw e; } })();
    return await sesion;
  } catch (e) { suelta(); throw e; }
}
async function tira() { const s = sesion; sesion = null; const x = await s?.catch(() => null); if (x) { await x.chrome.cierra(); await x.servidor.cierra(); } }
export function suelta() { usos = Math.max(0, usos - 1); if (!usos) { clearTimeout(reloj); reloj = setTimeout(() => { if (!usos) tira(); }, 1500); } }
/** Cierra Chrome ya, sin esperar. */
export async function cerrar() { clearTimeout(reloj); usos = 0; await tira(); }
/** El proceso de Chrome que abrió este programa (para las pruebas de caída). */
export const procesoChrome = async () => (await sesion)?.chrome.proceso;
