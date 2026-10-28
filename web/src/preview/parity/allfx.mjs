#!/usr/bin/env node
// Run the all-effects check (allfx.html) in a headless Chrome over the DevTools protocol - no dependencies.
//
//   node web/src/preview/parity/allfx.mjs [--url http://127.0.0.1:5173] [--project <id>] [--only orbit,refs] [--at 12]
//        [--bench] [--sync] [--w 405] [--dpr 1.5] [--out <dir>] [--headed] [--browser <exe>] [--timeout 3600]
// Needs the editor's dev server (vite) with its API behind it. Without --project the first project with a cut is used.
// Writes <out>/allfx.json + allfx.md; exit code 1 when any effect threw, fell back or never finished loading.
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
const base = args.url ?? 'http://127.0.0.1:5173';
const outDir = args.out ?? mkdtempSync(path.join(os.tmpdir(), 'rs-allfx-'));
mkdirSync(outDir, { recursive: true });
const exe =
  args.browser ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((p) => existsSync(p));
if (!exe) {
  console.error('Google Chrome not found (pass --browser <exe>)');
  process.exit(2);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pickProject() {
  if (args.project) return args.project;
  const list = await (await fetch(`${base}/api/projects`)).json();
  const p = list.find((x) => x.hasCut);
  if (!p) throw new Error('no project with a cut (pass --project <id>)');
  return p.id;
}

async function main() {
  const project = await pickProject();
  const q = new URLSearchParams({ project });
  for (const k of ['only', 'at', 'w', 'dpr']) if (args[k]) q.set(k, args[k]);
  if (args.bench) q.set('bench', '1');
  if (args.sync) q.set('sync', '1');
  const pageUrl = `${base}/src/preview/parity/allfx.html?${q}`;
  const port = 9300 + Math.floor(Math.random() * 400);
  const profile = mkdtempSync(path.join(os.tmpdir(), 'rs-allfx-profile-'));
  const flags = [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-gpu-rasterization',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1400,1000'];
  if (!args.headed) flags.push('--headless=new');
  const browser = spawn(exe, [...flags, 'about:blank'], { stdio: 'ignore' });
  try {
    let wsUrl = null;
    for (let i = 0; i < 400 && !wsUrl; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/json/version`);
        if (r.ok) wsUrl = (await r.json()).webSocketDebuggerUrl;
      } catch {
        await sleep(150);
      }
    }
    if (!wsUrl) throw new Error('browser did not start');
    const ws = new WebSocket(wsUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let seq = 0;
    const pending = new Map();
    const send = (method, params = {}, sessionId) => {
      const id = ++seq;
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      return new Promise((res, rej) => pending.set(id, { res, rej }));
    };
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) p.rej(new Error(m.error.message));
        else p.res(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        console.log('[page error]', m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
      }
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Runtime.enable', {}, sessionId);
    await send('Page.navigate', { url: pageUrl }, sessionId);
    console.log('page:', pageUrl);
    const evalv = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId)).result.value;
    const t0 = Date.now();
    let last = '';
    for (;;) {
      await sleep(1500);
      const st = await evalv(`(() => { const p = window.__allfx; return p ? { done: p.done, s: document.getElementById('status')?.textContent } : null })()`);
      if (st?.s && st.s !== last) {
        last = st.s;
        console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)}s  ${st.s}`);
      }
      if (st?.done) break;
      // a navigation that never happened (the tab is still blank): try again
      if (!st && Date.now() - t0 > 20000 && (await evalv('location.href')) === 'about:blank') await send('Page.navigate', { url: pageUrl }, sessionId);
      if (Date.now() - t0 > Number(args.timeout ?? 3600) * 1000) throw new Error('timed out');
    }
    const res = await evalv('JSON.parse(JSON.stringify(window.__allfx))');
    ws.close();
    writeFileSync(path.join(outDir, 'allfx.json'), JSON.stringify({ project, ...res }, null, 1));
    const f1 = (x) => (x === undefined || x === null ? '-' : x.toFixed(1));
    const lines = [`# Live preview - every effect (${project})`, '', `GPU: ${res.gpu}`, ''];
    if (res.error) lines.push(`Error: ${res.error}`, '');
    const bl = res.baseline;
    if (bl) lines.push(`Baseline (no effects): draw ${f1(bl.msMedian)} / ${f1(bl.msP95)} ms (median / p95)${bl.syncMedian !== undefined ? `, with GPU ${f1(bl.syncMedian)} / ${f1(bl.syncP95)} ms` : ''}, ${f1(bl.fps)} fps at ${bl.renderW} px`, '');
    lines.push('| effect | lane | live | check | drawn (MAD vs plain) | draw ms median / p95 | with GPU median / p95 | fps | render px | problems |', '|---|---|---|---|---|---|---|---|---|---|');
    let fails = 0;
    for (const r of res.results) {
      const bad = r.errors.length || r.fallback || r.stuck.length;
      if (bad) fails++;
      const b = r.bench;
      const probs = [...(r.fallback ? ['fallback'] : []), ...r.errors.map((e) => e.split('\n')[0]), ...r.stuck.map((s) => `stuck ${s}`)].join('; ').replace(/\|/g, '/');
      lines.push(`| ${r.fx} | ${r.track} | ${r.status} | ${bad ? 'FAIL' : 'ok'} | ${r.drawn.map((x) => x.toFixed(1)).join(' / ')} | ${b ? `${f1(b.msMedian)} / ${f1(b.msP95)}` : '-'} | ${b?.syncMedian !== undefined ? `${f1(b.syncMedian)} / ${f1(b.syncP95)}` : '-'} | ${b ? f1(b.fps) : '-'} | ${b ? b.renderW : '-'} | ${probs} |`);
    }
    const quiet = res.results.filter((r) => r.drawn.length && Math.max(...r.drawn) < 0.3).map((r) => r.fx);
    lines.push('', `${res.results.length} effects: ${res.results.filter((r) => r.status === 'exact').length} exact, ${res.results.filter((r) => r.status === 'approx').length} approximate, ${fails} failing.`);
    if (quiet.length) lines.push(`Drew nothing visible with default params: ${quiet.join(', ')}`);
    writeFileSync(path.join(outDir, 'allfx.md'), lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    console.log(`\nreport: ${outDir}`);
    if (fails || res.error) process.exitCode = 1;
  } finally {
    browser.kill();
    await sleep(500);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* the browser may still hold files for a moment */
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode ?? 0));
