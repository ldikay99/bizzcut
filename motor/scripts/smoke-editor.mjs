// Browser smoke test of a running Reel Studio server: the editor must really run, not just answer 200.
// Headless Chrome over CDP, no dependencies (Node 22+). Steps:
//   1. /api/health ok, the editor page is HTML and not sandboxed
//   2. a throwaway project from a 2-second synthetic clip (scripts/smoke/clip.mp4), unless --project names one
//   3. the editor opens it: the page is not blank, the timeline and the library tabs are up
//   4. each library tab opens (Effects ... History) and none stays on its loading text for --tab-limit seconds
//   5. no uncaught page error, no script / style / page that failed to load
//   6. the throwaway project is deleted for good (trash purged), whatever happened
//
//   node scripts/smoke-editor.mjs --base http://127.0.0.1:5178 [--project <id>] [--keep] [--token <REEL_TOKEN>]
//                                 [--open-limit 30] [--tab-limit 10]
//
// Exit codes: 0 passed, 1 the editor is broken (a deploy rolls back), 3 the check could not run (no Chrome, server
// unreachable before anything was tried). CHROME overrides the browser path.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    return m ? [m[1], m[2] ?? '1'] : [a, '1'];
  }),
);
const base = String(args.base ?? 'http://127.0.0.1:5178').replace(/\/+$/, '');
const token = args.token ?? process.env.REEL_TOKEN ?? '';
const OPEN_LIMIT = Number(args['open-limit'] ?? 30) * 1000;
const TAB_LIMIT = Number(args['tab-limit'] ?? 10) * 1000;
const TABS = ['Effects', 'Styles', 'Templates', 'Transcript', 'Audio', 'Media', 'Brand', 'History'];
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
const log = (s) => console.log(`  ${s}`);

class Broken extends Error {}
class CannotRun extends Error {}

const auth = token ? { Authorization: `Bearer ${token}` } : {};
async function api(method, url, body, headers = {}) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: { ...auth, ...(body && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  return { status: res.status, headers: res.headers, json, text };
}

const chromePath = () =>
  process.env.CHROME ??
  ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find((p) => existsSync(p));

/** a throwaway project from the synthetic clip: its id */
async function makeProject() {
  const clip = readFileSync(path.join(here, 'smoke', 'clip.mp4'));
  const name = `zz-smoke-editor-${Date.now().toString(36)}.mp4`;
  const up = await api('POST', '/api/uploads', { name, size: clip.length, type: 'video/mp4', purpose: 'project' });
  if (up.status !== 201 || !up.json?.id) throw new Broken(`upload refused: ${up.status} ${up.text.slice(0, 200)}`);
  const put = await api('PATCH', `/api/uploads/${up.json.id}`, new Uint8Array(clip), { 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes 0-${clip.length - 1}/${clip.length}` });
  const id = put.json?.result?.project;
  if (put.status !== 200 || !id) throw new Broken(`upload failed: ${put.status} ${put.text.slice(0, 200)}`);
  // the import is a job of about a second: the project answers once it is there
  const until = Date.now() + 30000;
  for (;;) {
    const p = await api('GET', `/api/projects/${encodeURIComponent(id)}`);
    if (p.status === 200) return id;
    if (Date.now() > until) throw new Broken(`the new project ${id} did not open: ${p.status} ${p.text.slice(0, 200)}`);
    await sleep(300);
  }
}

/** delete the throwaway project for good: to the trash with its uploaded source, then the trash entry */
async function dropProject(id) {
  for (let i = 0; i < 10; i++) {
    const d = await api('DELETE', `/api/projects/${encodeURIComponent(id)}?deleteSource=1&deleteFinals=1`).catch((e) => ({ status: 0, text: String(e) }));
    if (d.status === 200) {
      const trash = d.json?.trashId;
      const p = trash ? await api('DELETE', `/api/trash/${encodeURIComponent(trash)}`).catch(() => ({ status: 0 })) : { status: 0 };
      return p.status === 200 ? 'deleted' : `in the trash (${trash ?? '?'}), purge failed`;
    }
    // jobs of the new project still finishing (a file in use): try again
    if (d.status !== 409) return `not deleted: ${d.status} ${String(d.text).slice(0, 120)}`;
    await sleep(1000);
  }
  return 'not deleted: still in use';
}

/** headless Chrome with a CDP session on one page */
async function openBrowser(exe, work) {
  const port = 9400 + Math.floor(Math.random() * 500);
  const proc = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${path.join(work, 'profile')}`, '--no-first-run', '--no-default-browser-check', '--headless=new', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1600,1000', ...(process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(/\s+/) : []), 'about:blank'], { stdio: 'ignore' });
  let wsUrl = null;
  for (let i = 0; i < 100 && !wsUrl; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) wsUrl = (await r.json()).webSocketDebuggerUrl;
    } catch {
      await sleep(100);
    }
  }
  if (!wsUrl) {
    proc.kill('SIGKILL');
    throw new CannotRun('Chrome did not start');
  }
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => {
    ws.addEventListener('open', r, { once: true });
    ws.addEventListener('error', j, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  const handlers = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message));
      else p.res(m.result);
    } else if (m.method) for (const h of handlers) h(m);
  });
  let sid = null;
  const send = (method, params = {}, s = sid) => {
    const id = ++seq;
    ws.send(JSON.stringify({ id, method, params, ...(s ? { sessionId: s } : {}) }));
    return new Promise((res, rej) => pending.set(id, { res, rej }));
  };
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
  sid = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
  const close = () => {
    try {
      ws.close();
    } catch {
      /* closed */
    }
    proc.kill('SIGKILL');
  };
  return { send, on: (h) => handlers.push(h), close, proc };
}

async function main() {
  console.log(`editor smoke test: ${base}`);
  // --- 1. the server and the editor page
  const health = await api('GET', '/api/health').catch((e) => {
    throw new CannotRun(`server unreachable: ${e.message}`);
  });
  if (health.status !== 200 || health.json?.ok !== true) throw new Broken(`/api/health: ${health.status} ${health.text.slice(0, 120)}`);
  const page = await api('GET', '/');
  if (page.status !== 200 || !/text\/html/.test(page.headers.get('content-type') ?? '')) throw new Broken(`editor page: ${page.status} ${page.headers.get('content-type')}`);
  if (/sandbox/i.test(page.headers.get('content-security-policy') ?? '')) throw new Broken('the editor page is served with "Content-Security-Policy: sandbox" (it would be blank)');
  log(`health ok (version ${health.json.version ?? '?'}), editor page served`);
  const exe = chromePath();
  if (!exe) throw new CannotRun('Chrome not found (set CHROME)');

  const work = mkdtempSync(path.join(tmpdir(), 'rs-smoke-'));
  let project = args.project ?? null;
  const own = !project;
  let browser = null;
  const problems = [];
  let pendingNow = () => [];
  try {
    // --- 2. a project to open
    if (own) {
      const t = Date.now();
      project = await makeProject();
      log(`throwaway project ${project} made in ${secs(Date.now() - t)}`);
    }
    // --- 3. the editor
    browser = await openBrowser(exe, work);
    const { send } = browser;
    const origin = new URL(base).origin;
    const docs = new Map();
    // every request still open (a stuck panel names what it is waiting behind)
    const open = new Map();
    pendingNow = () => [...open.values()].map((r) => `${r.method} ${r.url.replace(origin, '').slice(0, 90)} (${secs(Date.now() - r.at)})`);
    browser.on((m) => {
      const P = m.params ?? {};
      if (m.method === 'Network.requestWillBeSent' && P.request.url.startsWith(origin)) open.set(P.requestId, { method: P.request.method, url: P.request.url, at: Date.now() });
      else if (m.method === 'Network.loadingFinished' || m.method === 'Network.loadingFailed') open.delete(P.requestId);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = P.exceptionDetails ?? {};
        problems.push(`uncaught page error: ${(d.exception?.description ?? d.text ?? '?').split('\n')[0].slice(0, 200)}`);
      } else if (m.method === 'Network.requestWillBeSent') {
        if (['Document', 'Script', 'Stylesheet'].includes(P.type)) docs.set(P.requestId, { url: P.request.url, type: P.type });
      } else if (m.method === 'Network.responseReceived' && docs.has(P.requestId)) {
        const r = P.response;
        const csp = Object.entries(r.headers ?? {}).find(([k]) => k.toLowerCase() === 'content-security-policy')?.[1] ?? '';
        if (r.status >= 400) problems.push(`${P.type.toLowerCase()} failed to load: ${r.status} ${r.url.replace(origin, '')}`);
        if (P.type === 'Document' && r.url.startsWith(origin) && /sandbox/i.test(csp)) problems.push(`page served sandboxed (blank editor): ${r.url.replace(origin, '')}`);
      } else if (m.method === 'Network.loadingFailed' && docs.has(P.requestId) && !P.canceled) {
        problems.push(`${docs.get(P.requestId).type.toLowerCase()} failed to load: ${P.errorText} ${docs.get(P.requestId).url.replace(origin, '')}`);
      }
    });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    if (token) await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('reel.token', ${JSON.stringify(token)}) } catch {}` });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const opened = Date.now();
    await send('Page.navigate', { url: `${base}/?project=${encodeURIComponent(project)}` });
    const UI = `(() => {
      const root = document.getElementById('root');
      const err = document.querySelector('.panel-error');
      return {
        children: root ? root.childElementCount : -1,
        text: (document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').slice(0, 160),
        timeline: !!document.querySelector('.timeline'),
        tabs: document.querySelectorAll('.left-panel [role=tab]').length,
        error: err ? err.innerText.replace(/\\s+/g, ' ').slice(0, 200) : null,
      };
    })()`;
    let ui = null;
    for (;;) {
      ui = await ev(UI).catch(() => null);
      if (ui?.error) throw new Broken(`the editor shows an error: ${ui.error}`);
      if (ui && ui.timeline && ui.tabs >= TABS.length) break;
      if (problems.length) throw new Broken(problems[0]);
      if (Date.now() - opened > OPEN_LIMIT) {
        const what = !ui || ui.children <= 0 ? 'the page is blank' : `no ${ui.timeline ? '' : 'timeline '}${ui.tabs >= TABS.length ? '' : 'library tabs'}`;
        const waiting = pendingNow();
        if (waiting.length) log(`requests still open: ${waiting.slice(0, 12).join(', ')}`);
        throw new Broken(`editor not up after ${secs(OPEN_LIMIT)}: ${what}${ui?.text ? ` (page text: "${ui.text}")` : ''}`);
      }
      await sleep(100);
    }
    log(`editor up in ${secs(Date.now() - opened)} (timeline, ${ui.tabs} library tabs)`);

    // --- 4. every library tab
    const times = [];
    for (const name of TABS) {
      const t = Date.now();
      const clicked = await ev(`(() => { const b = [...document.querySelectorAll('.left-panel [role=tab]')].find((x) => x.textContent.trim() === ${JSON.stringify(name)}); if (!b) return false; b.click(); return true })()`);
      if (!clicked) throw new Broken(`no "${name}" tab`);
      let st = null;
      for (;;) {
        st = await ev(`(() => {
          const b = [...document.querySelectorAll('.left-panel [role=tab]')].find((x) => x.textContent.trim() === ${JSON.stringify(name)});
          const body = document.querySelector('.left-panel .panel-body');
          const err = body && body.querySelector('.panel-error');
          const text = body ? body.innerText.replace(/\\s+/g, ' ').trim() : '';
          return { selected: !!b && b.getAttribute('aria-selected') === 'true', filled: !!body && (text.length > 0 || body.childElementCount > 0), loading: /\\bLoading\\b/i.test(text) ? text.slice(0, 80) : null, error: err ? err.innerText.replace(/\\s+/g, ' ').slice(0, 200) : null };
        })()`).catch(() => null);
        if (st?.error) throw new Broken(`${name} tab shows an error: ${st.error}`);
        if (st?.selected && st.filled && !st.loading) break;
        if (Date.now() - t > TAB_LIMIT) {
          if (times.length) log(`tabs: ${times.join(', ')}`);
          const waiting = pendingNow();
          if (waiting.length) log(`requests still open: ${waiting.slice(0, 12).join(', ')}${waiting.length > 12 ? ` and ${waiting.length - 12} more` : ''}`);
          throw new Broken(`${name} tab ${st?.loading ? `still on "${st.loading}"` : st?.selected ? 'empty' : 'did not open'} after ${secs(TAB_LIMIT)}`);
        }
        await sleep(100);
      }
      times.push(`${name} ${secs(Date.now() - t)}`);
    }
    log(`tabs: ${times.join(', ')}`);
    // late errors (a panel that threw while loading)
    await sleep(300);
    if (problems.length) throw new Broken(problems.join('; '));
    log('no page errors, every script and style loaded');
  } finally {
    browser?.close();
    if (own && project && !args.keep) log(`throwaway project: ${await dropProject(project)}`);
    // Chrome on Windows holds its profile files for a moment after it closes: the leftover folder is not a broken
    // editor, so a failed clean-up is only reported (it never fails the check or rolls a deploy back)
    await sleep(200);
    try {
      rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch (e) {
      log(`could not remove the browser profile ${work} (${e.code ?? e.message}); remove it by hand`);
    }
  }
}

try {
  await main();
  console.log(`PASS editor smoke test in ${secs(Date.now() - t0)}`);
  process.exit(0);
} catch (e) {
  const code = e instanceof CannotRun ? 3 : 1;
  console.log(`${code === 3 ? 'NOT RUN' : 'FAIL'} editor smoke test after ${secs(Date.now() - t0)}: ${e instanceof Broken || e instanceof CannotRun ? e.message : e.stack ?? e}`);
  process.exit(code);
}
