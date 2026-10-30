#!/usr/bin/env node
// Emoji parity: the live preview's drawing of every library item (Chrome Canvas 2D, headless, SwiftShader by default)
// against the engine's rasteriser (studio/emoji.py), both styles, at the asked sizes. Starts its own dev server and
// browser and stops them when done.
//
//   node web/src/preview/parity/emoji.mjs [--sizes 96,192] [--only heart,rocket] [--color #7A3CFF] [--out <dir>]
//        [--gpu] [--browser <exe>] [--python <exe>]
// Writes <out>/live/<name>.<style>.<size>.png and prints the comparison of tools/emoji/parity.py (MAD 0-255 over the
// item's pixels, % of pixels off by more than 40).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '../../..');
const repo = path.resolve(web, '..');
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']);
    return acc;
  }, []),
);
const outDir = args.out ?? mkdtempSync(path.join(os.tmpdir(), 'rs-emoji-'));
const live = path.join(outDir, 'live');
mkdirSync(live, { recursive: true });
const exe = args.browser ?? ['/usr/bin/google-chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));
const python = args.python ?? [path.join(repo, '.venv/bin/python'), path.join(repo, '.venv/Scripts/python.exe'), path.resolve(repo, '../../../.venv/bin/python')].find((p) => existsSync(p)) ?? 'python3';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const vport = 5400 + Math.floor(Math.random() * 300);
  const vite = spawn(process.execPath, [path.join(web, 'node_modules/vite/bin/vite.js'), '--port', String(vport), '--strictPort'], { cwd: web, stdio: 'ignore' });
  const cport = 9300 + Math.floor(Math.random() * 400);
  const profile = mkdtempSync(path.join(os.tmpdir(), 'rs-emoji-profile-'));
  const gl = args.gpu ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-rasterization'];
  const browser = spawn(exe, [`--remote-debugging-port=${cport}`, `--user-data-dir=${profile}`, '--headless=new', '--no-first-run', ...gl, 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 200; i++) {
      try {
        if ((await fetch(`http://127.0.0.1:${vport}/`)).ok) break;
      } catch {
        await sleep(150);
      }
    }
    let wsUrl = null;
    for (let i = 0; i < 200 && !wsUrl; i++) {
      try {
        wsUrl = (await (await fetch(`http://127.0.0.1:${cport}/json/version`)).json()).webSocketDebuggerUrl;
      } catch {
        await sleep(150);
      }
    }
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
      const p = m.id && pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message));
      else p.res(m.result);
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Runtime.enable', {}, sessionId);
    const q = new URLSearchParams({ sizes: args.sizes ?? '96' });
    if (args.only) q.set('only', args.only);
    if (args.color) q.set('color', args.color);
    await send('Page.navigate', { url: `http://127.0.0.1:${vport}/src/preview/parity/emoji.html?${q}` }, sessionId);
    const evalv = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId)).result.value;
    const lib = path.join(repo, 'library', 'emoji');
    const data = `{"catalog":${readFileSync(path.join(lib, 'catalog.json'), 'utf8')},"draw":${readFileSync(path.join(lib, 'draw.json'), 'utf8')}}`;
    for (let i = 0; i < 100 && !(await evalv('!!window.__emoji').catch(() => false)); i++) await sleep(200);
    await evalv(`window.__emojiData = ${data}; true`);
    const t0 = Date.now();
    while (!(await evalv('!!(window.__emoji && window.__emoji.done)'))) {
      if (Date.now() - t0 > 300000) throw new Error('timed out');
      await sleep(500);
    }
    const res = await evalv('window.__emoji');
    ws.close();
    if (res.error) throw new Error(res.error);
    for (const [k, b64] of Object.entries(res.images)) writeFileSync(path.join(live, `${k}.png`), Buffer.from(b64, 'base64'));
    console.log(`${Object.keys(res.images).length} live drawings in ${live}`);
  } finally {
    browser.kill();
    vite.kill();
    await sleep(500);
    rmSync(profile, { recursive: true, force: true });
  }
  const cmp = spawnSync(python, [path.join(repo, 'tools', 'emoji', 'parity.py'), live, ...(args.color ? ['--color', args.color] : [])], { cwd: repo, stdio: 'inherit' });
  process.exitCode = cmp.status ?? 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
