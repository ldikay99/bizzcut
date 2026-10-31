#!/usr/bin/env node
// Drive the parity page in a headless Chrome (or another Chromium) over the DevTools protocol - no dependencies.
//
//   node web/src/preview/parity/run.mjs --project <id> [--url http://127.0.0.1:5274] [--n 20] [--t 1.2,3.4]
//                                       [--bench 9,17] [--out <dir>] [--headed] [--browser <exe>] [--port 9231]
// Writes <out>/report.json, <out>/report.md and one engine|live|difference JPEG per sample (default out: a folder in
// the OS temp dir). Exit code 0 when the page finished.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']);
    return acc;
  }, []),
);
const base = args.url ?? 'http://127.0.0.1:5274';
const project = args.project;
if (!project) {
  console.error('usage: run.mjs --project <id> [--url ...] [--n 20] [--t 1,2] [--bench a,b] [--out dir] [--headed]');
  process.exit(2);
}
const outDir = args.out ?? mkdtempSync(path.join(os.tmpdir(), 'rs-parity-'));
mkdirSync(outDir, { recursive: true });
const exe =
  args.browser ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].find((p) => existsSync(p));
if (!exe) {
  console.error('no Chromium browser found (pass --browser <exe>)');
  process.exit(2);
}
const port = Number(args.port) || 9300 + Math.floor(Math.random() * 400);   // --port: a fixed remote debugging port
const profile = mkdtempSync(path.join(os.tmpdir(), 'rs-parity-profile-'));
const q = new URLSearchParams({ project });
if (args.n) q.set('n', args.n);
if (args.t) q.set('t', args.t);
if (args.bench) q.set('bench', args.bench);
if (args.nostill) q.set('nostill', '1');
if (args.only) q.set('only', args.only);
if (args.png) q.set('png', '1');
if (args.fx) q.set('fx', args.fx);
if (args.fxurl) q.set('fxurl', args.fxurl);
if (args.stills) q.set('stills', args.stills);
if (args.w) q.set('w', args.w);
if (args.sync) q.set('sync', '1');
if (args.probe) q.set('probe', args.probe);
// --shot /?project=<id>: screenshot of any editor page after --wait seconds (headless rendering checks)
const pageUrl = args.shot ? `${base}${args.shot}` : `${base}/src/preview/parity/index.html?${q}`;
const flags = [
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--autoplay-policy=no-user-gesture-required',
  '--ignore-gpu-blocklist',
  '--enable-gpu-rasterization',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--window-size=1400,1000',
];
// --angle vulkan: the GL backend (AMD GPUs on Linux hang with the default GL-EGL)
if (args.angle) flags.push(`--use-angle=${args.angle}`);
if (!args.headed) flags.push('--headless=new');
const browser = spawn(exe, [...flags, 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cdpUrl() {
  for (let i = 0; i < 400; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return (await r.json()).webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(150);
  }
  throw new Error('browser did not start');
}

let seq = 0;
const pending = new Map();
function send(ws, method, params = {}, sessionId) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return new Promise((res, rej) => pending.set(id, { res, rej }));
}

async function main() {
  const ws = new WebSocket(await cdpUrl());
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message));
      else p.res(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled' && (args.verbose || m.params.type === 'error' || m.params.type === 'warning')) {
      console.log('[page]', m.params.args.map((a) => a.value ?? a.description).join(' '));
    } else if (m.method === 'Runtime.exceptionThrown') {
      console.log('[page error]', m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
    }
  });
  const { targetId } = await send(ws, 'Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send(ws, 'Target.attachToTarget', { targetId, flatten: true });
  await send(ws, 'Runtime.enable', {}, sessionId);
  await send(ws, 'Page.navigate', { url: pageUrl }, sessionId);
  console.log('page:', pageUrl);
  const evalv = async (expr) => (await send(ws, 'Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId)).result.value;
  if (args.shot) {
    await sleep(Number(args.wait ?? 12) * 1000);
    if (args.eval) console.log('eval:', JSON.stringify(await evalv(args.eval)));
    const shot = await send(ws, 'Page.captureScreenshot', { format: 'png' }, sessionId);
    writeFileSync(path.join(outDir, 'shot.png'), Buffer.from(shot.data, 'base64'));
    console.log(`screenshot: ${path.join(outDir, 'shot.png')}`);
    ws.close();
    return;
  }
  const t0 = Date.now();
  let last = '';
  for (;;) {
    await sleep(2000);
    const st = await evalv(`(() => { const p = window.__parity; return p ? { done: p.done, n: p.results.length, s: document.getElementById('status')?.textContent } : null })()`);
    if (st?.s && st.s !== last) {
      last = st.s;
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)}s  ${st.s}`);
    }
    if (st?.done) break;
    // a navigation that never happened (the tab is still blank): try again
    if (!st && Date.now() - t0 > 20000 && (await evalv('location.href')) === 'about:blank') await send(ws, 'Page.navigate', { url: pageUrl }, sessionId);
    if (Date.now() - t0 > (Number(args.timeout ?? 1800) * 1000)) throw new Error('timed out');
  }
  const res = await evalv(`(() => { const p = window.__parity; return { results: p.results, gpu: p.gpu, bench: p.bench, error: p.error, keys: Object.keys(p.images) } })()`);
  for (const k of res.keys) {
    // in 1 MB pieces: one huge DevTools message can stall the socket
    const len = await evalv(`window.__parity.images[${JSON.stringify(k)}].length`);
    let url = '';
    for (let i = 0; i < len; i += 1 << 20) url += await evalv(`window.__parity.images[${JSON.stringify(k)}].slice(${i}, ${i + (1 << 20)})`);
    writeFileSync(path.join(outDir, `${k}.${url.startsWith('data:image/png') ? 'png' : 'jpg'}`), Buffer.from(url.split(',')[1], 'base64'));
  }
  writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ project, gpu: res.gpu, results: res.results, bench: res.bench, error: res.error }, null, 2));
  const lines = [`# Live preview parity - ${project}`, '', `GPU: ${res.gpu}`, ''];
  if (res.error) lines.push(`Error: ${res.error}`, '');
  if (res.bench) lines.push('## Playback benchmark', '', '```', JSON.stringify(res.bench, null, 2), '```', '');
  if (res.results?.length) {
    lines.push('| t | frame | clips (* engine only) | MAD | PSNR | effect area | MAD in effects | >40 in effects | MAD outside |', '|---|---|---|---|---|---|---|---|---|');
    for (const r of res.results)
      lines.push(
        `| ${r.t.toFixed(2)} | ${r.frame} | ${r.clips.map((c) => c.fx + (c.live ? '' : '*')).join(', ')} | ${r.mad.toFixed(1)} | ${r.psnr.toFixed(1)} | ${(r.fpArea * 100).toFixed(1)}% | ${r.fpMad.toFixed(1)} | ${(r.fpBad * 100).toFixed(1)}% | ${(r.bgMad ?? 0).toFixed(1)} |`,
      );
    const byFx = new Map();
    for (const r of res.results)
      for (const c of r.clips) {
        if (['grade', 'camera'].includes(c.fx)) continue;
        const e = byFx.get(c.fx) ?? { n: 0, mad: 0, fp: 0, live: c.live };
        e.n++;
        e.mad += r.mad;
        e.fp += r.fpMad;
        byFx.set(c.fx, e);
      }
    lines.push('', '## Per effect (mean over the samples where it is active)', '', '| effect | live | samples | MAD | MAD in effects |', '|---|---|---|---|---|');
    for (const [fx, e] of [...byFx.entries()].sort())
      lines.push(`| ${fx} | ${e.live ? 'yes' : 'engine only'} | ${e.n} | ${(e.mad / e.n).toFixed(1)} | ${(e.fp / e.n).toFixed(1)} |`);
  }
  writeFileSync(path.join(outDir, 'report.md'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
  console.log(`\nreport: ${outDir}`);
  ws.close();
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    browser.kill();
    await sleep(500);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* the browser may still hold files for a moment */
    }
    // nothing left to wait for (a socket or the browser handle can keep node alive)
    process.exit(process.exitCode ?? 0);
  });
