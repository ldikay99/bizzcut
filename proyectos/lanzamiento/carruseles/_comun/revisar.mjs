#!/usr/bin/env node
// Revisa un carrusel: letra menor a 34 px, texto fuera del margen seguro o cortado por su caja. node revisar.mjs carrusel.html N [margen]
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import path from 'node:path';
const require = createRequire('/home/dikay/Documentos/bizzcut/kit/herramientas/'); const puppeteer = require('puppeteer-core');
const [arch, N, M = 48] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu', '--allow-file-access-from-files'] });
let malos = 0;
for (let n = 1; n <= +N; n++) {
  const p = await b.newPage(); await p.setViewport({ width: 1080, height: 1350 });
  await p.goto(pathToFileURL(path.resolve(arch)).href + '#' + String(n).padStart(2, '0')); await p.evaluate(() => document.fonts.ready); await p.addStyleTag({ content: '*{pointer-events:auto !important}' });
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
    // elementos que se cruzan: (1) algo pintado encima de un texto; (2) dos textos que se pisan. [data-cruza] = cruce querido (tachados, subrayados)
    const pinta = (x) => { if (x.closest('[data-cruza],.grano')) return false; const k = getComputedStyle(x); if (+k.opacity < 0.3 || k.mixBlendMode !== 'normal') return false;
      if (x instanceof SVGElement) return x.tagName !== 'svg' || k.backgroundColor !== 'rgba(0, 0, 0, 0)'; if (/^(IMG|CANVAS|VIDEO)$/.test(x.tagName)) return true;
      const m = k.backgroundColor.match(/rgba?\(([^)]+)\)/), al = m ? (m[1].split(',')[3] === undefined ? 1 : +m[1].split(',')[3]) : 0; return al > 0.25 || k.backgroundImage !== 'none' || parseFloat(k.borderTopWidth) > 0 && false; };
    const lin = [], w2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w2.nextNode()) { const t = w2.currentNode, s = t.textContent.trim(); if (!s) continue; const e = t.parentElement; if (e.closest('script,style,template')) continue;
      const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue; const libre = !!e.closest('[data-libre],.pan');
      const rg = document.createRange(); rg.selectNodeContents(t);
      for (const q of rg.getClientRects()) { if (q.width < 4 || q.right < 0 || q.left > 1080 || q.bottom < 0 || q.top > 1350) continue; lin.push({ e, q, s: s.slice(0, 30), libre });
        if (libre) continue; const visto = new Set();
        for (const fy of [0.12, 0.55, 1.04]) for (const fx of [0.08, 0.3, 0.5, 0.7, 0.92]) { const x = q.left + q.width * fx, y = q.top + q.height * fy; if (x < 0 || x >= 1080 || y < 0 || y >= 1350) continue;
          for (const el of document.elementsFromPoint(x, y)) { if (el === e || el.contains(e) || e.contains(el)) break; if (pinta(el) && !visto.has(el)) { visto.add(el); out.push(`tapado o rozado en (${x | 0},${y | 0}) por <${el.tagName.toLowerCase()}${el.className && el.className.baseVal === undefined ? '.' + el.className : ''}>: «${s.slice(0, 30)}»`); } } } } }
    for (let i = 0; i < lin.length; i++) for (let j = i + 1; j < lin.length; j++) { const A = lin[i], B = lin[j]; if (A.libre && B.libre) continue; if (A.e === B.e || A.e.contains(B.e) || B.e.contains(A.e)) continue; if (A.e.closest('[data-cruza]') || B.e.closest('[data-cruza]')) continue;
      const fa = parseFloat(getComputedStyle(A.e).fontSize), fb = parseFloat(getComputedStyle(B.e).fontSize);
      // caja de tinta aproximada: se recorta el aire del interlineado
      const ink = (q, f) => { const c = (q.top + q.bottom) / 2; return [q.left, c - f * 0.36, q.right, c + f * 0.36]; }, a = ink(A.q, fa), b = ink(B.q, fb);
      const ix = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), iy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (ix > 8 && iy > 8) out.push(`textos que se pisan (${ix | 0}×${iy | 0}): «${A.s}» / «${B.s}»`); }
    return [...new Set(out)];
  }, +M);
  if (r.length) { malos += r.length; console.log(`#${n}\n  ` + r.join('\n  ')); }
  await p.close();
}
console.log(malos ? `${malos} avisos` : 'sin avisos'); await b.close();
