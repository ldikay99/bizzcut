#!/usr/bin/env node
// Revisa un carrusel: letra menor a 34 px, texto fuera del margen seguro o cortado por su caja. node revisar.mjs carrusel.html N [margen]
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import path from 'node:path';
const require = createRequire('/home/dikay/Documentos/bizzcut/kit/herramientas/'); const puppeteer = require('puppeteer-core');
const [arch, N, M = 48] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu', '--allow-file-access-from-files'] });
let malos = 0;
for (let n = 1; n <= +N; n++) {
  const p = await b.newPage(); await p.setViewport({ width: 1080, height: 1350 });
  await p.goto(pathToFileURL(path.resolve(arch)).href + '#' + String(n).padStart(2, '0')); await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate((M) => {
    const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode, s = t.textContent.trim(); if (!s) continue;
      const e = t.parentElement; if (e.closest('[data-libre],script,style,template,.pan')) continue;
      const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
      const rg = document.createRange(); rg.selectNodeContents(t); const q = rg.getBoundingClientRect(); if (!q.width) continue;
      // tamaño real en pantalla (con transformaciones): alto de línea aproximado
      let esc = 1, a = e; while (a && a !== document.body) { const m = new DOMMatrix(getComputedStyle(a).transform); esc *= Math.hypot(m.a, m.b); a = a.parentElement; }
      const px = parseFloat(cs.fontSize) * esc, txt = s.slice(0, 38);
      if (px < 33.5) out.push(`letra ${px.toFixed(0)}px: «${txt}»`);
      if (q.left < M - 1 || q.right > 1080 - M + 1 || q.top < M - 1 || q.bottom > 1350 - M + 1) { if (!e.closest('[data-sangra]')) out.push(`fuera de margen (${q.left | 0},${q.top | 0})-(${q.right | 0},${q.bottom | 0}): «${txt}»`); }
      let c = e; while (c && c !== document.body) { const k = getComputedStyle(c); if (k.overflow !== 'visible' && c.tagName !== 'SECTION') { const cr = c.getBoundingClientRect(); if (q.right > cr.right + 2 || q.bottom > cr.bottom + 2 || q.left < cr.left - 2 || q.top < cr.top - 2) { if (!e.closest('[data-sangra]')) out.push(`cortado por su caja: «${txt}»`); break; } } c = c.parentElement; }
    }
    return out;
  }, +M);
  if (r.length) { malos += r.length; console.log(`#${n}\n  ` + r.join('\n  ')); }
  await p.close();
}
console.log(malos ? `${malos} avisos` : 'sin avisos'); await b.close();
