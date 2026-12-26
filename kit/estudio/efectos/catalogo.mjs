#!/usr/bin/env node
// Rehace efectos.jpg y EFECTOS.md con los ejemplos de pieza.json y las fichas de escena/efectos/catalogo.js: node kit/estudio/efectos/catalogo.mjs
// --solo-texto: no saca fotos, solo la tabla.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { EFECTOS, PASOS_EFECTO, FILTRO, DESDE } from '../escena/efectos/catalogo.js';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), EST = path.resolve(AQUI, '..'), D = JSON.parse(fs.readFileSync(path.join(AQUI, 'pieza.json'), 'utf8')), corta = o => JSON.parse(JSON.stringify(o).replace(/"(?:\.\.\/)+[^"]*\/([^"/]+)"/g, '"$1"')), esc = id => D.escenas.find(e => e.id === id), texto = s => s.replace(/\|/g, '\\|');
const PASO = { quema: ['transición', 'quema'], tele: ['transición', 'tele'], rebobina: ['transición', 'rebobina'], televisor: ['filtro', 'televisor'] }, ORDEN = ['fuego', 'quema', 'fotos', 'televisor', 'arma', 'vidrio', 'letras3d', 'oro', 'bloques', 'dibuja', 'cuadritos', 'puestos', 'papelitos', 'qr', 'tele', 'rebobina'], falta = [...Object.keys(EFECTOS), ...Object.keys(PASOS_EFECTO), ...Object.keys(FILTRO)].filter(k => !ORDEN.includes(k)); if (falta.length) { console.log(`✗ Falta el ejemplo de: ${falta.join(', ')}. Ponlo en efectos/pieza.json y en ORDEN.`); process.exit(1); }
const mayus = s => s[0].toUpperCase() + s.slice(1), dice = k => mayus(EFECTOS[k]?.dice || PASOS_EFECTO[k]?.dice || FILTRO[k]);
if (!process.argv.includes('--solo-texto')) {
  const { cuadros, cerrar } = await import('../exporta/index.mjs'), { rutaWeb } = await import('../exporta/sistema.mjs'), sal = path.join(AQUI, 'salida'); fs.rmSync(sal, { recursive: true, force: true });
  try {
    const { normaliza } = await import('../escena/esquema.js'), P = normaliza(structuredClone(D), {}).pieza, a = id => P.escenas.find(e => e.id === id), saca = (extra, n) => { const r = spawnSync(process.execPath, [path.join(EST, 'estudio.mjs'), 'hoja', AQUI, '--ancho', '460', ...extra], { encoding: 'utf8' }); if (r.status) throw new Error(r.stdout + r.stderr); return path.join(sal, `hoja_v${n}`); }, H1 = saca([], 1), pasos = { quema: [-.1, .02], tele: [-.12, .16], rebobina: [-.1, .08] }, T = Object.entries(pasos).flatMap(([k, l]) => { const e = a(k); return l.map(q => +(e.a + q * e.transicion.dur / .5).toFixed(3)); }), H2 = saca(['--t', [...T, +(a('televisor').a + 1).toFixed(3), +(a('televisor').a + 1.7).toFixed(3)].join(',')], 2), sueltas = fs.readdirSync(H2), de = t => { const f = sueltas.find(n => Math.abs(parseFloat(n) - t) < .006); if (!f) throw new Error(`No salió la foto del segundo ${t}`); return rutaWeb(path.join(H2, f)); }, una = id => { const n = String(P.escenas.findIndex(e => e.id === id) + 1).padStart(2, '0') + '.jpg', e = a(id), l = fs.readdirSync(H1), t = l.map(parseFloat).filter((q, i) => !/^\d\d\.jpg$/.test(l[i]) && q > e.a && q < e.b).sort((p, q) => p - q); return rutaWeb(path.join(H1, l.includes(n) ? n : l.find(q => !/^\d\d\.jpg$/.test(q) && parseFloat(q) === (t[1] ?? t[0])))); };
    const efectos = ORDEN.map(k => ({ nombre: k, clase: PASO[k]?.[0] || 'escena', dice: dice(k), fotos: k === 'televisor' ? [de(+(a(k).a + 1).toFixed(3)), de(+(a(k).a + 1.7).toFixed(3))] : pasos[k] ? pasos[k].map(q => de(+(a(k).a + q * a(k).transicion.dur / .5).toFixed(3))) : [una(k), una(k + '.2')] })), f = path.join(sal, 'datos.json'); fs.writeFileSync(f, JSON.stringify({ efectos }));
    const [r] = await cuadros('kit/estudio/efectos/hoja.html', { datos: rutaWeb(f) }, [0], { tipo: 'image/jpeg' }); fs.writeFileSync(path.join(EST, 'efectos.jpg'), r.datos); console.log('✓ kit/estudio/efectos.jpg');
  } finally { await cerrar?.(); if (!process.argv.includes('--deja')) fs.rmSync(sal, { recursive: true, force: true }); }
}
const j = o => JSON.stringify(o).replace(/":/g, '": ').replace(/,"/g, ', "').replace(/,\{/g, ', {').replace(/\{"/g, '{ "').replace(/"\}/g, '" }').replace(/([\]\}\dle])\}/g, '$1 }').replace(/\}\}/g, '} }'), ficha = k => { const c = EFECTOS[k], l = [esc(k), esc(k + '.2')].map(e => { const { id, transicion, ...q } = corta(e); return j(q); }); return `### ${k}\n${c.dice}.\n\n${Object.entries(c.composiciones).map(([a, b]) => `- **${a}:** ${b}`).join('\n')}\n\nTextos: ${c.textos}.\n\n| Dato | Qué es |\n|---|---|\n${Object.entries(c.datos).map(([a, b]) => `| \`${a}\` | ${texto(b)} |`).join('\n')}\n\n\`\`\`json\n${l.join(',\n')}\n\`\`\`\n`; };
fs.writeFileSync(path.join(EST, 'EFECTOS.md'), `# Efectos listos
Fuego, metal, vidrio, letras con volumen y más, sin programar: se escriben en \`pieza.json\` como cualquier escena y se mezclan entre sí y con las del motor. Míralos en \`kit/estudio/efectos.jpg\`.

- Sirven en 9:16, 16:9, 4:5 y 1:1. Si no dices \`dur\`, cada uno dura lo que se tarda en leer.
- Los colores salen de la marca. Lo que va entre \`*asteriscos*\` sale en el color de acento.
- \`revisa\` avisa si falta un dato o un archivo, y \`ayuda\` los lista en la terminal.
- Los nombres de fotos y logos de aquí son de ejemplo: pon los tuyos en la carpeta de la pieza.
- Para sacar la hoja, igual que siempre: \`node kit/estudio/estudio.mjs hoja <carpeta>\`.

| Efecto | Va en | Qué hace |
|---|---|---|
${ORDEN.map(k => `| \`${k}\` | ${PASO[k] ? `\`"${PASO[k][0] === 'filtro' ? 'filtro' : 'transicion'}"\`` : '\`"tipo"\`'} | ${texto(dice(k))} |`).join('\n')}

## Para mezclarlos
- **Tres o cuatro por pieza bastan.** Un protagonista por escena; entre dos efectos fuertes, una frase limpia (\`titular\`, \`producto\`, \`lista\`).
- **Un ejemplo que funciona:** \`fotos\` (lo que pasa) → \`quema\` → \`arma\` (el logo) → \`cierre\`.
- \`fotos\` y \`letras3d\` cortan seco con la que sigue, porque ya terminan en movimiento.
- Para que alguien escanee el código de verdad, usa \`qr\` en B: queda entero y quieto. No pongas el \`filtro\` encima.
- Las cifras de \`puestos\` y el enlace de \`qr\` son reales, del negocio.

## Transiciones y filtro
Van en la escena que **entra**:

\`\`\`json
{ "tipo": "titular", "textos": ["Y ahora", "*sí*"], "transicion": { "tipo": "quema", "desde": "esquina" } },
{ "tipo": "titular", "textos": ["Se *acabó*"], "transicion": "tele" },
{ "tipo": "titular", "textos": ["Otra *vez*"], "transicion": "rebobina" },
{ "tipo": "gancho", "textos": ["Hace *años*"], "filtro": "televisor" }
\`\`\`

| Transición | Dura | Datos |
|---|---|---|
| \`quema\` | ${String(PASOS_EFECTO.quema.dur).replace('.', ',')} s | \`desde\`: ${DESDE.join(', ')}; \`semilla\`: número, otro dibujo del fuego |
| \`tele\` | ${String(PASOS_EFECTO.tele.dur).replace('.', ',')} s | |
| \`rebobina\` | ${String(PASOS_EFECTO.rebobina.dur).replace('.', ',')} s | |

## Escenas
${ORDEN.filter(k => EFECTOS[k]).map(ficha).join('\n')}
## Agregar otro
1. Su dibujo en \`escena/tipos/<nombre>.js\` y su línea en \`escena/efectos/index.js\`.
2. Su ficha en \`escena/efectos/catalogo.js\`: qué hace, composiciones, datos y qué exige. De ahí salen \`ayuda\`, \`revisa\` y esta página.
3. Dos ejemplos en \`efectos/pieza.json\` (\`nombre\` y \`nombre.2\`) y \`node kit/estudio/efectos/catalogo.mjs\`, que rehace la hoja y este archivo.

El mismo segundo tiene que dar siempre el mismo dibujo: nada de relojes ni de \`Math.random\`.
`); console.log('✓ kit/estudio/EFECTOS.md');
