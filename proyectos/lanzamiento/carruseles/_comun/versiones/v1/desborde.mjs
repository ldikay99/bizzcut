import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const require = createRequire('/home/dikay/Documentos/bizzcut/kit/herramientas/'); const puppeteer = require('puppeteer-core');
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu', '--allow-file-access-from-files'] });
for (const f of process.argv.slice(2)) { const p = await b.newPage(); await p.goto(pathToFileURL(f).href); await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate(() => { const pie = document.querySelector('.pie').getBoundingClientRect(), u = [...document.querySelectorAll('.r')].pop().getBoundingClientRect(); return { alto: innerHeight, finFilas: Math.round(u.bottom), pie: Math.round(pie.top), finPie: Math.round(pie.bottom) }; });
  console.log(f.split('/').slice(-3, -2)[0], JSON.stringify(r), r.finFilas > r.pie - 20 ? 'CHOCA' : (r.pie - r.finFilas > 260 ? 'sobra ' + (r.pie - r.finFilas) : 'ok')); await p.close(); }
await b.close();
