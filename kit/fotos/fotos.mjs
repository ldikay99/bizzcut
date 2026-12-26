#!/usr/bin/env node
// Banco de fotos libres (CC0 y dominio público): encontrarlas en segundos, llevarlas a la pieza con su crédito y traer más cuando falte algo.
//   node kit/fotos/fotos.mjs busca "café de noche" --vertical --n 8      rutas y hoja de contacto
//   node kit/fotos/fotos.mjs busca "vela" "bombillo" "luz led" --n 5      varias búsquedas en una sola hoja, una fila por cada una
//   node kit/fotos/fotos.mjs trae vela-encendida mapa-mundi proyectos/x/fotos     copia y anota el crédito
//   node kit/fotos/fotos.mjs consigue "bicicleta de reparto"              busca en línea, solo CC0 o dominio público
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const AQUI = path.dirname(fileURLToPath(import.meta.url));
const BAJADAS = path.join(AQUI, 'bajadas');
let _i;
export const indice = () => _i ||= JSON.parse(fs.readFileSync(path.join(AQUI, 'indice.json'), 'utf8'));

// ───── palabras ─────
const VACIAS = new Set('de del la el los las un una unos unas en con y o a al por para que se su sus lo es sin sobre muy mas como foto fotos imagen imagenes the of in on at with and or an to for photo picture'.split(' '));
// Cada grupo se busca como si fuera la misma palabra.
const SINONIMOS = `celular movil telefono smartphone phone cellphone|computador computadora ordenador pc portatil laptop computer|bombillo bombilla foco ampolleta bulb|dinero plata efectivo billete moneda cash money|pago tarjeta datafono payment|carro auto coche automovil vehiculo car|moto motocicleta motorcycle|bus autobus colectivo|bicicleta bici ciclismo bike bicycle|tienda negocio local comercio almacen shop store|ropa prenda moda vestir vestuario clothes fashion|zapato calzado tenis zapatilla sneaker shoe|belleza cosmetico maquillaje makeup beauty cosmetics|barberia barbero peluqueria peluquero barber|gimnasio gym pesa mancuerna ejercicio entrenamiento fitness deporte|salud medico medicina hospital clinica doctor health|dentista odontologia dental diente|mascota animal pet|perro can cachorro dog puppy|gato felino gatito cat kitten|casa hogar vivienda inmueble home house|construccion obra edificacion construction|oficina escritorio trabajo office desk work|reunion junta sala meeting|comida alimento plato restaurante food meal|postre dulce torta pastel dessert cake|cafe cafeteria espresso capuchino coffee|bebida jugo coctel trago drink juice|web website internet red online digital sitio pagina navegador browser|servidor datacenter nube hosting server|codigo programacion desarrollo software code|tecnologia tech electronica technology|mapa cartografia map|ruta camino carretera via road|navegacion brujula rumbo gps compass|viaje turismo maleta vacacion travel|avion vuelo aeropuerto plane airplane|tren ferrocarril metro train|barco nave velero bote ship boat|ciudad urbano urbe city|edificio rascacielos torre building|noche nocturno nocturna night|dia diurno day|amanecer atardecer ocaso sunset sunrise|naturaleza paisaje nature landscape|mar oceano playa ola sea ocean beach|montana cerro volcan mountain|bosque selva arbol forest tree|flor rosa flower|cielo nube sky cloud|espacio universo cosmos galaxia space|luna moon|cohete lanzamiento rocket launch|ciencia laboratorio investigacion science lab|musica musical cancion sonido audio music|concierto escenario show concert stage|tocadiscos vinilo disco gramofono fonografo turntable vinyl|arte pintura cuadro obra art painting|grabado ilustracion dibujo engraving drawing|antiguo viejo vintage retro clasico historico old antique|moderno actual nuevo contemporaneo modern new|fuego llama fogata hoguera fire flame|vela velon candle|luz iluminacion lampara light lamp|farol linterna quinque lantern|ojo mirada iris eye|mano dedo hand finger|textura fondo superficie texture background|madera tabla wood|papel paper|metal acero hierro oxido steel|tela tejido textil hilo fabric|piedra roca marmol stone|reloj hora tiempo clock watch time|televisor television tele tv|camara fotografia camera|libro lectura biblioteca book library|carta correo sobre mail letter|escribir escritura lapiz boligrafo pluma write writing|llave cerradura candado seguridad key lock|navidad fiesta celebracion fuegos party|microfono podcast voz microphone|telefono llamada call|entrega domicilio envio reparto paquete delivery|planta hoja mata plant leaf|agua gota lluvia water rain|amor corazon pareja love heart|exito meta logro triunfo|ahorro ahorrar alcancia savings|estudio educacion clase escuela school|audifono auricular headphones|frio nieve hielo snow|calor sol verano sun`.split('|').map(g => g.split(' '));
const plano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Pares que se confundirían sin la última vocal: plata y plato, tela y tele, puerta y puerto…
const ENTERAS = new Set('plata plato tela tele puerta puerto vela velo pasta pasto barra barro libra libro saludo saluda copa copo hoja punta punto cuadra cuadro grano brocha broche'.split(' '));
/** Raíz de una palabra: sin plural ni género, para que «luces» encuentre «luz» y «antiguas» encuentre «antiguo». */
export const raiz = p => { let s = plano(p); if (s.length > 4 && s.endsWith('ces')) s = s.slice(0, -3) + 'z'; else if (s.length > 4 && /[^aeiou]es$/.test(s)) s = s.slice(0, -2); else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1); return s.length > 3 && !ENTERAS.has(s) ? s.replace(/[aoe]$/, '') : s; };
export const palabras = s => plano(s).split(/[^a-z0-9]+/).filter(p => p && !VACIAS.has(p)).map(raiz);
const GRUPOS = new Map();
for (const g of SINONIMOS) { const r = [...new Set(g.map(raiz))]; for (const p of r) GRUPOS.set(p, new Set([...(GRUPOS.get(p) || []), ...r])); }

let _pesos;
function pesos() {
  if (_pesos) return _pesos;
  const fichas = indice().fotos.map(f => { const m = new Map(), pon = (t, v) => { for (const p of palabras(t)) m.set(p, Math.max(m.get(p) || 0, v)); };
    pon(`${f.descripcion} ${f.descripcion_en}`, 1.5); pon(f.tema.replace(/-/g, ' '), 2); pon([...f.claves, ...f.claves_en].join(' '), 3); pon(f.id.replace(/-/g, ' '), 3.4); pon(f.epoca || '', 2); pon(f.color, 1); return m; });
  const cuantas = new Map(); for (const m of fichas) for (const p of m.keys()) cuantas.set(p, (cuantas.get(p) || 0) + 1);
  return _pesos = { fichas, raro: p => Math.log(1 + fichas.length / (cuantas.get(p) || 1)) };
}

/** Fotos que mejor responden a la consulta. Filtros: vertical, horizontal, tema, epoca ('antiguo' | 'moderno'), color, n. */
export function buscar(consulta, { vertical, horizontal, tema, epoca, color, n = 8 } = {}) {
  const { fichas, raro } = pesos(), pedidas = [...new Set(palabras(consulta))], salen = [];
  indice().fotos.forEach((f, i) => {
    if (vertical && !f.recorte_vertical) return; if (horizontal && f.orientacion !== 'horizontal') return;
    if (tema && !plano(f.tema).startsWith(plano(tema))) return; if (epoca && f.epoca !== plano(epoca)) return; if (color && !plano(f.color).includes(/^cafe/.test(plano(color)) ? 'marron' : raiz(color))) return;
    const m = fichas[i]; let total = 0, halladas = 0;
    for (const p of pedidas) {
      let v = (m.get(p) || 0) * raro(p);
      if (!v) for (const s of GRUPOS.get(p) || []) if (m.has(s)) v = Math.max(v, .6 * m.get(s) * Math.min(raro(s), 4));
      if (!v && p.length > 3) for (const [q, w] of m) if (q.startsWith(p) || (q.length > 3 && q.length >= .7 * p.length && p.startsWith(q))) v = Math.max(v, .45 * w * 3);
      if (v) { halladas++; total += p === pedidas[0] ? v * 1.6 : v; } // en «café de noche» manda el café
    }
    if (!pedidas.length || halladas) salen.push([halladas, total + (vertical && f.orientacion === 'vertical' ? 1.5 : 0), f]);
  });
  return salen.sort((a, b) => b[0] - a[0] || b[1] - a[1]).slice(0, n).map(q => ({ ...q[2], ruta: path.join(AQUI, q[2].archivo), completa: q[0] === pedidas.length }));
}

// ───── hoja de contacto ─────
/** Una hoja con ffmpeg. filas: [{ titulo, fotos: [{ ruta, id }] }]. */
export function hoja(filas, salida) {
  const col = Math.min(8, Math.max(...filas.map(f => f.fotos.length))), W = 240, H = 300, celdas = [];
  for (const f of filas) for (let k = 0; k < Math.max(1, f.fotos.length); k += col) for (let c = 0; c < col; c++) celdas.push({ titulo: !k && !c ? f.titulo : '', ...f.fotos[k + c] });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-')), entradas = [], fc = [];
  const letra = ['C:/Windows/Fonts/arialbd.ttf', '/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'].find(f => fs.existsSync(f));
  if (letra) fs.copyFileSync(letra, path.join(dir, 'l.ttf'));
  const texto = (i, k, s, y, t, c) => { if (!letra || !s) return ''; fs.writeFileSync(path.join(dir, `${k}${i}.txt`), s); return `,drawtext=fontfile=l.ttf:textfile=${k}${i}.txt:expansion=none:x=6:y=${y}:fontsize=${t}:fontcolor=${c}:box=1:boxcolor=black@0.7:boxborderw=4`; };
  celdas.forEach((c, i) => {
    entradas.push(c.ruta ? ['-i', path.resolve(c.ruta)] : ['-f', 'lavfi', '-i', `color=0x1c1c1c:s=${W}x${H}:d=1`]);
    const s = String(c.id || ''), a = s.length > 27 ? s.slice(0, 26) + '…' : s;
    fc.push(`[${i}:v]scale=${W}:${H - 26}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-26-ih)/2:0x1c1c1c,setsar=1,format=yuv420p${texto(i, 'n', a, H - 20, 14, 'white')}${texto(i, 't', c.titulo, 5, 17, 'yellow')}[c${i}]`);
  });
  // Por tandas de filas: Windows no admite órdenes de más de 32 000 letras y una hoja de 90 fotos las pasa.
  const final = path.resolve(salida), tandas = [], correr = a => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: dir, encoding: 'utf8' }); if (r.error || r.status) { fs.rmSync(dir, { recursive: true, force: true }); throw new Error(`No salió la hoja: ${r.error ? (r.error.code === 'ENOENT' ? 'falta ffmpeg' : r.error.message) : r.stderr.trim().split('\n').pop()}`); } };
  fs.mkdirSync(path.dirname(final), { recursive: true });
  const paso = col * Math.max(1, Math.floor(30 / col));
  for (let k = 0; k < celdas.length; k += paso) {
    const n = Math.min(paso, celdas.length - k), nombre = `t${tandas.length}.png`;
    correr([...entradas.slice(k, k + n).flat(), '-filter_complex', [...fc.slice(k, k + n).map((f, i) => f.replace(/^\[\d+:v\]/, `[${i}:v]`).replace(/\[c\d+\]$/, `[c${i}]`)), n === 1 ? '[c0]null[s]' : Array.from({ length: n }, (_, i) => `[c${i}]`).join('') + `xstack=inputs=${n}:layout=${Array.from({ length: n }, (_, i) => `${i % col * W}_${Math.floor(i / col) * H}`).join('|')}[s]`].join(';'), '-map', '[s]', '-frames:v', '1', nombre]);
    tandas.push(nombre);
  }
  correr([...tandas.flatMap(t => ['-i', t]), ...(tandas.length > 1 ? ['-filter_complex', `vstack=inputs=${tandas.length}`] : []), '-frames:v', '1', '-q:v', '3', final]);
  fs.rmSync(dir, { recursive: true, force: true });
  return path.resolve(salida);
}

// ───── llevarla a la pieza ─────
const candidatas = () => !fs.existsSync(BAJADAS) ? [] : fs.readdirSync(BAJADAS).flatMap(d => { const j = path.join(BAJADAS, d, 'candidatas.json'); return fs.existsSync(j) ? JSON.parse(fs.readFileSync(j, 'utf8')).map(c => ({ ...c, ruta: path.join(BAJADAS, d, c.archivo) })) : []; });
/** Copia una foto (del banco o de «consigue») a una carpeta y anota su crédito en CREDITOS.md. Devuelve la ruta nueva. */
export function traer(foto, carpeta) {
  const id = path.basename(String(foto)).replace(/\.jpe?g$/i, ''), f = indice().fotos.find(q => q.id === id) || candidatas().find(q => q.id === id);
  if (!f) { const p = buscar(id.replace(/-/g, ' '), { n: 4 }).map(q => q.id); throw new Error(`No hay una foto «${id}».${p.length ? ` ¿Será ${p.join(', ')}?` : ''}`); }
  fs.mkdirSync(carpeta, { recursive: true });
  const destino = path.join(carpeta, id + '.jpg'), lista = path.join(carpeta, 'CREDITOS.md');
  fs.copyFileSync(f.ruta || path.join(AQUI, f.archivo), destino);
  let t = fs.existsSync(lista) ? fs.readFileSync(lista, 'utf8') : '';
  if (!t.includes(`\`${id}.jpg\``)) {
    const cab = '| Archivo | Autor | Fuente | Licencia | Comprobada |\n|---|---|---|---|---|\n';
    if (!t.includes(cab)) t = (t ? t.trimEnd() + '\n\n' : '# Créditos de las fotos\n\n') + 'Fotos libres: se pueden usar en anuncios y no obligan a dar crédito.\n\n' + cab;
    fs.writeFileSync(lista, t.trimEnd() + `\n| \`${id}.jpg\` | ${f.autor.replace(/\|/g, '/')} | [${f.fuente}](${f.ficha}) | ${f.licencia} | ${f.comprobada} |\n`);
  }
  return destino;
}

// ───── buscar en línea ─────
const UA = { 'User-Agent': 'photo-bank/1.0' }, espera = ms => new Promise(s => setTimeout(s, ms));
async function pide(url, tipo = 'json') {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(40000) }); if (r.ok) { const q = tipo === 'bytes' ? Buffer.from(await r.arrayBuffer()) : await r[tipo](); if (!(tipo === 'json' && q?.error)) return q; } else if (r.status !== 429 && r.status < 500) return null; const pausa = +r.headers.get('retry-after') || 3 * (i + 1); if (pausa > 20) { console.error(`  ${new URL(url).host} pide esperar ${pausa} s: sigo sin esa fuente.`); return null; } await espera(pausa * 1000); }
    catch { await espera(1500 * (i + 1)); }
  }
  return null;
}
const limpio = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&#0?39;|&rsquo;/g, "'").replace(/&hellip;/g, '…').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim();
const AJENAS = /unsplash|pexels|pixabay|mixkit/i, VEDADAS = /\b(nud(e|es|ity|ism|ist)|naked|topless|penis|penile|vulva|vagina|genital\w*|erotic\w*|porn\w*|sex(ual|y)?|breasts?|nipples?|masturbat\w*|bdsm|fetish\w*|corpse|gore|gun|rifle|pistol|weapons?)\b/i;
/** Del español al inglés con las palabras del banco: las fuentes casi solo entienden inglés. */
export function alIngles(consulta) {
  const d = indice().diccionario;
  return plano(consulta).split(/[^a-z0-9]+/).filter(p => p && !VACIAS.has(p)).map(p => d[raiz(p)] || p).join(' ');
}
const FUENTES = {
  async wordpress(q, n) {
    const l = await pide(`https://wordpress.org/photos/wp-json/wp/v2/photos?per_page=${n}&orderby=relevance&search=${encodeURIComponent(q)}`) || [];
    return l.map(p => ({ id: 'wp-' + p.slug, fuente: 'WordPress Photo Directory', ficha: p.link, descripcion_en: limpio(p.content.rendered).slice(0, 200), url: p['photo-thumbnail-url'].replace(/-\d+x\d+(\.\w+)$/, '$1'), etiquetas: '', comprueba: async c => { const h = await pide(c.ficha, 'text') || '', a = h.match(/CC0 licensed photo by (.+?) from the WordPress Photo Directory/); if (!/"license":\s*"https:\\?\/\\?\/creativecommons\.org\\?\/publicdomain\\?\/zero\\?\/1\.0/.test(h) || !a) return false; c.autor = limpio(a[1]); c.licencia = 'CC0 1.0'; return true; } }));
  },
  async commons(q, n) {
    const u = 'https://commons.wikimedia.org/w/api.php?format=json&action=query&generator=search&gsrnamespace=6&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1920&gsrlimit=' + Math.min(50, n * 2) + '&gsrsearch=' + encodeURIComponent(q + ' haswbstatement:P275=Q6938433|P6216=Q19652 filetype:bitmap filew:>1600');
    const d = await pide(u), l = Object.values(d?.query?.pages || {}).sort((a, b) => a.index - b.index);
    return l.map(p => { const i = p.imageinfo[0], m = i.extmetadata, v = k => limpio(m[k]?.value); return { id: 'co-' + p.pageid, fuente: 'Wikimedia Commons', ficha: i.descriptionurl, descripcion_en: (v('ImageDescription') || p.title.slice(5)).slice(0, 200), autor: v('Artist').slice(0, 80) || 'Desconocido', url: i.thumburl || i.url, lic: v('LicenseShortName'), etiquetas: `${p.title} ${v('Categories')} ${v('Credit')}`,
      comprueba: async c => { if (!/^(CC0|Public domain)$/i.test(c.lic)) return false; const h = await pide(c.ficha, 'text') || '', t = limpio(h.replace(/<(script|style)[\s\S]*?<\/\1>/g, '')); if (AJENAS.test(t) || /nominated for deletion|missing evidence of permission|No source since/i.test(t)) return false; const cero = /^CC0$/i.test(c.lic); if (cero ? !h.includes('creativecommons.org/publicdomain/zero/1.0') : !/public domain/i.test(t)) return false; c.licencia = cero ? 'CC0 1.0' : 'Dominio público'; return true; } }; }).slice(0, n);
  },
  async nasa(q, n) {
    const d = await pide(`https://images-api.nasa.gov/search?media_type=image&page_size=${n}&q=${encodeURIComponent(q)}`);
    return (d?.collection?.items || []).filter(r => r.links?.[0]).map(r => { const x = r.data[0], a = x.secondary_creator || x.photographer || ''; return { id: 'nasa-' + x.nasa_id.replace(/\W/g, '_'), fuente: 'NASA', ficha: 'https://images.nasa.gov/details/' + encodeURIComponent(x.nasa_id), descripcion_en: limpio(x.title).slice(0, 200), autor: a.startsWith('NASA') ? a : a ? 'NASA / ' + a : 'NASA', url: '', etiquetas: limpio(x.description),
      comprueba: async c => { const f = (await pide('https://images-api.nasa.gov/search?nasa_id=' + encodeURIComponent(x.nasa_id)))?.collection?.items?.find(k => k.data[0].nasa_id === x.nasa_id); if (!f || /copyright|©|\bESA\b|Rocket Lab|SpaceX|United Launch|Space Science Inst|University|STScI|\bAURA\b/.test(JSON.stringify(f.data))) return false; const l = ((await pide('https://images-api.nasa.gov/asset/' + encodeURIComponent(x.nasa_id)))?.collection?.items || []).map(k => k.href.replace('http:', 'https:').replace(/ /g, '%20')).filter(k => /\.jpg$/i.test(k)); c.url = l.find(k => k.includes('~large')) || l.find(k => k.includes('~orig')) || l[0]; c.licencia = 'Dominio público'; return !!c.url; } }; });
  },
};
/** Busca en línea, abre la ficha de cada candidata y baja solo las que siguen siendo CC0 o dominio público. Devuelve { carpeta, fotos, descartadas }. */
export async function conseguir(tema, { n = 12, en, fuentes } = {}) {
  const q = en || alIngles(tema), carpeta = path.join(BAJADAS, palabras(tema).join('-') || 'tema'), hoy = new Date().toISOString().slice(0, 10);
  const usar = (fuentes ? fuentes.split(',') : ['wordpress', 'commons', ...(/space|moon|earth|rocket|planet|galax|nasa|satellite|star|sun\b/i.test(q) ? ['nasa'] : [])]).filter(f => FUENTES[f]);
  const listas = await Promise.all(usar.map(f => FUENTES[f](q, n).catch(() => []))), cola = [];
  for (let k = 0; k < n * 2; k++) for (const l of listas) if (l[k]) cola.push(l[k]);
  fs.mkdirSync(carpeta, { recursive: true }); const fotos = []; let descartadas = 0;
  const obrero = async () => { while (cola.length && fotos.length < n) {
    const c = cola.shift(); if (AJENAS.test(c.etiquetas) || VEDADAS.test(`${c.descripcion_en} ${c.etiquetas}`) || !await c.comprueba(c)) { descartadas++; continue; }
    const b = await pide(c.url, 'bytes'); await espera(300); if (!b || b.length < 20000 || fotos.length >= n) continue;
    const archivo = c.id + '.jpg', r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', 'pipe:0', '-vf', "scale='min(2200,iw)':'min(2200,ih)':force_original_aspect_ratio=decrease", '-frames:v', '1', '-q:v', '3', path.join(carpeta, archivo)], { input: b });
    if (r.status) continue; const { comprueba, etiquetas, url, lic, ...ficha } = c; fotos.push({ ...ficha, archivo, comprobada: hoy });
  } };
  await Promise.all([obrero(), obrero(), obrero()]);
  fs.writeFileSync(path.join(carpeta, 'candidatas.json'), JSON.stringify(fotos, null, 1));
  return { carpeta, consulta: q, fotos: fotos.map(f => ({ ...f, ruta: path.join(carpeta, f.archivo) })), descartadas };
}

// ───── órdenes ─────
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [orden, ...r] = process.argv.slice(2), op = {}, libres = [];
  for (let i = 0; i < r.length; i++) if (r[i].startsWith('--')) { const k = r[i].slice(2); op[k] = ['vertical', 'horizontal', 'sin-hoja', 'json'].includes(k) ? true : r[++i]; } else libres.push(r[i]);
  if (op.n) op.n = Math.max(1, +op.n || 8);
  const relativa = p => path.relative(process.cwd(), p) || p, nombre = s => palabras(s).join('-').slice(0, 40) || 'todas';
  try {
    if (orden === 'busca') {
      const filas = (libres.length ? libres : ['']).map(q => ({ titulo: q || op.tema || 'todas', fotos: buscar(q, op) }));
      if (op.json) console.log(JSON.stringify(libres.length > 1 ? filas : filas[0].fotos, null, 1));
      else for (const f of filas) {
        if (filas.length > 1) console.log(`\n${f.titulo}`);
        for (const p of f.fotos) console.log(`${p.completa ? '●' : '○'} ${relativa(p.ruta)}\n    ${p.descripcion} · ${p.orientacion} · ${p.color} · texto: ${p.espacio_texto} · object-position: ${p.punto[0]}% ${p.punto[1]}%`);
        if (!f.fotos.some(p => p.completa)) console.log(`  Nada en el banco responde a todo «${f.titulo}». En línea: node kit/fotos/fotos.mjs consigue "${f.titulo}"`);
      }
      if (!op['sin-hoja'] && filas.some(f => f.fotos.length)) { const s = hoja(filas, op.hoja || path.join(os.tmpdir(), `fotos-${nombre(libres.join(' '))}.jpg`)); if (!op.json) console.log(`\nHoja: ${s}`); }
    } else if (orden === 'trae') { const carpeta = libres.pop(); if (!libres.length) throw new Error('Uso: trae <foto> [otra foto] <carpeta>'); for (const f of libres) console.log(relativa(traer(f, carpeta))); }
    else if (orden === 'consigue') {
      const q = await conseguir(libres.join(' '), op); console.log(`Buscado como «${q.consulta}» (se cambia con --en "…"). ${q.fotos.length} candidatas, ${q.descartadas} descartadas por licencia o contenido.`);
      for (const f of q.fotos) console.log(`${f.id}\n    ${f.descripcion_en.slice(0, 110)} · ${f.licencia} · ${f.ficha}`);
      if (q.fotos.length) console.log(`\nHoja: ${hoja([{ titulo: libres.join(' '), fotos: q.fotos }], path.join(q.carpeta, 'hoja.jpg'))}\nMírala antes de usar: que no haya caras reconocibles, marcas ni matrículas. Después: node kit/fotos/fotos.mjs trae <id> <carpeta>`);
    } else if (orden === 'temas') { const t = {}; for (const f of indice().fotos) t[f.tema] = (t[f.tema] || 0) + 1; for (const k in t) console.log(`${String(t[k]).padStart(4)}  ${k}`); }
    else console.log('Uso: node kit/fotos/fotos.mjs busca "<qué>" ["<otra>"] [--vertical] [--horizontal] [--tema x] [--epoca antiguo|moderno] [--color azul] [--n 8] [--hoja ruta.jpg]\n     trae <foto> [otra] <carpeta>   ·   consigue "<tema>" [--n 12] [--en "in english"]   ·   temas');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
