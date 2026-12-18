// Browser check of the one-click effect swap (Styles panel), in headless Chrome over CDP (no dependencies, Node 22+).
// For each swap it clicks the card with a real mouse event and checks that the clip changed, the same card is still
// under the pointer (the grid did not slide other cards or another effect's styles under it), the Styles tab and
// the selection stayed, and the clip landed in its lane; at the end, that the server has what the editor shows.
//
//   node scripts/swap-check.mjs <editor url> <project id> <clip id> "Effect A,Effect B,..."
//   e.g. node scripts/swap-check.mjs http://127.0.0.1:5221 bruto-proxy-7b4eb6cd c_a9e4 "Timeline,Hand-drawn Sticker,Orbit"
//
// Use a server of your own on a scratch copy of a project: the check edits the clip. CHROME overrides the browser path.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [base, project, clipId, list] = process.argv.slice(2);
if (!base || !project || !clipId || !list) {
  console.error('usage: node scripts/swap-check.mjs <editor url> <project id> <clip id> "Effect A,Effect B"');
  process.exit(2);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9400 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(path.join(tmpdir(), 'swap-check-'));
const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
let ws;
const done = (code) => {
  ws?.close();
  chrome.kill();
  setTimeout(() => {
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Chrome's helpers may still hold the profile: it is a temp folder */
    }
    process.exit(code);
  }, 800);
};

let tabs;
for (let i = 0; i < 100 && !tabs; i++) {
  try {
    tabs = await (await fetch(`http://localhost:${port}/json`)).json();
  } catch {
    await sleep(200);
  }
}
ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
const pending = new Map();
let seq = 0;
const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) pending.get(d.id)(d.result);
  else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
};
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => {
  const id = ++seq;
  pending.set(id, r);
  ws.send(JSON.stringify({ id, method, params }));
});
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const click = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
};
const planClip = async () => {
  const p = await (await fetch(`${base}/api/projects/${project}/plan`)).json();
  return (p.plan ?? p).effects.find((c) => c.id === clipId);
};

await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${base}/?project=${encodeURIComponent(project)}` });
for (let i = 0; i < 200 && !(await ev(`!!document.querySelector('[data-clip="${clipId}"]')`)); i++) await sleep(150);
await sleep(800);

const at = await ev(`(() => { const e = document.querySelector('[data-clip="${clipId}"]'); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + Math.min(20, r.width / 2), y: r.y + r.height / 2 }; })()`);
await click(at.x, at.y);
await sleep(600);
if ((await ev(`document.querySelector('.left-panel .tab.active')?.title`)) !== 'Styles') {
  const t = await ev(`(() => { const r = document.querySelector('.left-panel .tab[title="Styles"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await click(t.x, t.y);
  await sleep(500);
}

/** a swap card on screen (scrolled to when needed) */
const card = (label) =>
  ev(`(async () => {
    const sc = document.querySelector('.left-panel .styles-scroll');
    const find = () => [...document.querySelectorAll('.left-panel .style-card')].find((c) => c.querySelector('.style-label')?.textContent === ${JSON.stringify(label)} && /Replace with|\\(current\\)/.test(c.querySelector('.style-hit').title));
    for (let i = 0; i < 60; i++) {
      const c = find();
      if (c) {
        const r = c.getBoundingClientRect();
        const s = sc.getBoundingClientRect();
        if (r.top >= s.top && r.bottom <= s.bottom) return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        c.scrollIntoView({ block: 'center' });
      } else if (i === 0) sc.scrollTop = 0;
      else sc.scrollTop += 300;
      await new Promise((r) => setTimeout(r, 120));
    }
    return null;
  })()`);
const labelAt = (x, y) => ev(`document.elementFromPoint(${x}, ${y})?.closest('.style-card')?.querySelector('.style-label')?.textContent ?? null`);

let failed = 0;
const check = (ok, msg) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!ok) failed++;
};
for (const label of list.split(',')) {
  const c = await card(label);
  if (!c) {
    check(false, `no swap card "${label}"`);
    continue;
  }
  await click(c.x, c.y);
  await sleep(200);
  const s = await ev(`({ fx: document.querySelector('.left-panel .styles-fx')?.textContent, tab: document.querySelector('.left-panel .tab.active')?.title, sel: [...document.querySelectorAll('.clip.selected')].map((e) => e.dataset.clip)})`);
  const under = await labelAt(c.x, c.y);
  check(s.fx === label, `swap to ${label}: the panel shows ${s.fx}`);
  check(under === label, `  the card under the pointer is ${under}`);
  check(s.tab === 'Styles' && s.sel.length === 1 && s.sel[0] === clipId, `  tab ${s.tab}, selection ${s.sel.join(',')}`);
  await sleep(300);
}
await sleep(2500);
const saved = await planClip();
const last = list.split(',').at(-1);
const spec = (await (await fetch(`${base}/api/catalog`)).json()).effects.find((e) => e.label === last);
check(saved?.fx === spec?.name, `server has ${saved?.fx} (${JSON.stringify(saved)})`);
check(!spec || saved?.track === spec.track || !['overlay', 'text'].includes(spec.track), `  in the ${saved?.track} lane`);
check(errors.length === 0, `no page exceptions${errors.length ? `: ${errors.join(' | ')}` : ''}`);
done(failed ? 1 : 0);
