// Browser check of re-opening a project (headless Chrome over CDP, no dependencies, Node 22+): how long the editor
// takes to show everything again, and what it downloads, when the project is opened the first time, re-opened after
// going back to the home page (same tab: in-app navigation), and after a full page reload.
//
//   node scripts/reopen-check.mjs --base http://127.0.0.1:5281 --project <id> [--throttle 20,60] [--json out.json]
//                                 [--settle 8] [--limit 1500] [--passes reopen,reload] [--verbose] [--profile]
//   pnpm check:reopen -- --base ... --project ...
//
// One fresh browser profile. Passes: "first" (nothing in the browser), "reopen" (home page, then the project again),
// "reopen2" (once more), "reload" (the page reloaded on the project). In each pass it waits for: the project (editor
// ready), the main video's first frame, the full live frame at 0 s (matte, fonts, effects: nothing pending), the
// timeline filmstrip, the soundtrack stem, then seeks onto each clip that plays another video (B-roll, media clips)
// and a few other moments and times the full frame there. Requests are grouped per resource (bytes on the wire,
// count, served from the browser's cache / 304, when the last one finished). Between passes the editor sits idle for
// --settle seconds (background downloads finish). --throttle "<Mbps>,<rtt ms>": a remote server's link.
// --limit: ms a re-opened pass may take to its full frame / each seek before the check fails (default 1500).
// Read-only: it only opens, seeks and navigates. CHROME overrides the browser path. Exit code 1 when a check fails.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']] : a), []));
const base = (args.base ?? 'http://127.0.0.1:5281').replace(/\/+$/, '');
const project = args.project;
if (!project) {
  console.error('usage: node scripts/reopen-check.mjs --base <server url> --project <id> [--throttle 20,60] [--json out.json]');
  process.exit(2);
}
const throttle = args.throttle ? (([mbps, rtt]) => ({ mbps, rtt }))(String(args.throttle).split(',').map(Number)) : null;
const SETTLE = Number(args.settle ?? 8) * 1000;
const LIMIT = Number(args.limit ?? 1500);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = process.env.CHROME ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const log = (...a) => console.log(...a);
const fails = [];
const fail = (msg) => {
  fails.push(msg);
  log(`  FAIL ${msg}`);
};

/** the resource a request is for */
function kindOf(u) {
  const p = u.pathname;
  if (/\/preview\/meta$/.test(p)) return 'meta';
  if (/\/preview\/matte\//.test(p)) return 'matte';
  if (/\/api\/preview\/fonts\//.test(p)) return 'fonts';
  if (/\/preview\/clips$/.test(p)) return 'broll list';
  if (/\/preview\/(file|clip\/)/.test(p)) return /\.(png|jpe?g|webp|gif)$/i.test(u.searchParams.get('path') ?? '') ? 'images' : 'broll / media';
  if (/\/soundtrack\/bank/.test(p)) return 'sound bank';
  if (/\/soundtrack|stem/.test(p)) return 'sound stem';
  if (/waveform|peaks/.test(p)) return 'waveform';
  if (/@thumb|@sheet|sheets?\/|strip|thumb/.test(p)) return 'thumbnails';
  if (/^\/media\//.test(p) && /\.(mp4|mov|m4v|webm)$/i.test(p)) return 'video';
  if (/^\/media\//.test(p) && /\.(png|jpe?g|webp|gif)$/i.test(p)) return 'images';
  if (/\/(words|transcript)/.test(p)) return 'words';
  if (/\/assets$|\/assets\?/.test(p + u.search)) return 'assets';
  if (/^\/api\/(catalog|effects)/.test(p)) return 'catalog';
  if (/^\/api\/projects\/[^/]+(\/versions|\/history)?$/.test(p)) return 'project';
  if (/^\/api\//.test(p)) return 'api other';
  if (/^\/media\//.test(p)) return 'media other';
  return 'app';
}

function killTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}

const work = mkdtempSync(path.join(tmpdir(), 'rs-reopen-check-'));
const port = 9300 + Math.floor(Math.random() * 400);
if (!exe) throw new Error('Chrome not found (set CHROME)');
const browser = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${path.join(work, 'profile')}`, '--no-first-run', '--no-default-browser-check', '--headless=new', '--mute-audio',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
let ws;
const passes = [];
try {
  let wsUrl = null;
  for (let i = 0; i < 300 && !wsUrl; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) wsUrl = (await r.json()).webSocketDebuggerUrl;
    } catch {
      await sleep(150);
    }
  }
  if (!wsUrl) throw new Error('Chrome did not start');
  ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  let sessionId;
  /** every request of the current phase */
  let net = new Map();
  const send = (method, params = {}, sid = sessionId) => {
    const id = ++seq;
    ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) }));
    return new Promise((res, rej) => pending.set(id, { res, rej }));
  };
  const origin = new URL(base).origin;
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message));
      else p.res(m.result);
      return;
    }
    const P = m.params ?? {};
    // workers (the matte decoder, the waveform) fetch on their own: their requests count too
    if (m.method === 'Target.attachedToTarget') {
      const sid = P.sessionId;
      void send('Network.enable', {}, sid).catch(() => undefined);
      void send('Runtime.runIfWaitingForDebugger', {}, sid).catch(() => undefined);
      return;
    }
    if (m.method === 'Network.requestWillBeSent') {
      let u;
      try {
        u = new URL(P.request.url);
      } catch {
        return;
      }
      if (u.origin !== origin || u.protocol === 'blob:') return;
      net.set(P.requestId, { kind: kindOf(u), path: u.pathname + (u.searchParams.get('path') ? ` ${u.searchParams.get('path').split(/[\\/]/).pop()}` : ''), t0: Date.now(), bytes: 0, cached: false });
    } else if (m.method === 'Network.responseReceived' && net.has(P.requestId)) {
      const r = net.get(P.requestId);
      r.status = P.response.status;
      if (P.response.fromDiskCache || P.response.fromServiceWorker || P.response.fromPrefetchCache || P.response.status === 304) r.cached = true;
    } else if (m.method === 'Network.requestServedFromCache' && net.has(P.requestId)) net.get(P.requestId).cached = true;
    else if (m.method === 'Network.loadingFinished' && net.has(P.requestId)) {
      const r = net.get(P.requestId);
      r.bytes = P.encodedDataLength || 0;
      r.done = Date.now();
    } else if (m.method === 'Network.loadingFailed' && net.has(P.requestId)) {
      const r = net.get(P.requestId);
      r.failed = P.errorText;
      r.done = Date.now();
    } else if (m.method === 'Runtime.exceptionThrown') log('  [page error]', P.exceptionDetails?.exception?.description?.split('\n')[0] ?? P.exceptionDetails?.text);
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
  sessionId = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable', { maxTotalBufferSize: 1e6, maxResourceBufferSize: 1e5 });
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  if (throttle) await send('Network.emulateNetworkConditions', { offline: false, latency: throttle.rtt, downloadThroughput: (throttle.mbps * 1e6) / 8, uploadThroughput: (throttle.mbps * 1e6) / 8 });
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  // --trace-videos: where every <video> that loads a project file was given its source
  if (args['trace-videos'])
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__vsrc = []; (() => { const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src'); Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...d, set(v) { window.__vsrc.push({ at: Math.round(performance.now()), src: String(v).slice(-50), stack: (new Error().stack || '').split('\\n').slice(2, 7).map((l) => l.trim()).join(' < ') }); return d.set.call(this, v) } }) })()`,
    });
  // the main thread's long tasks (page time), to tell a busy page from a slow download
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true }) } catch {}`,
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const waitFor = async (expr, ms, what) => {
    const t0 = Date.now();
    for (;;) {
      const v = await ev(expr).catch(() => null);
      if (v) return v;
      if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what ?? expr}`);
      await sleep(50);
    }
  };
  const editorUrl = `${base}/?project=${encodeURIComponent(project)}&rscheck=1`;

  // one snapshot of what is on screen (polled every 50 ms)
  const SNAP = (since) => `(async () => {
    const R = window.__reel; if (!R) return null;
    const s = R.useEditor.getState();
    const ready = s.status === 'ready' && s.projectId === ${JSON.stringify(project)};
    const v = R.playback.video;
    const d = ready && window.__preview ? await R.preview() : null;
    const strips = [...document.querySelectorAll('.filmstrip')];
    const st = window.__rsSoundtrack ? window.__rsSoundtrack.ui().state : null;
    return {
      ready, video: !!v && v.readyState >= 2, time: R.playback.time,
      drawn: d && d.t >= 0 && d.at > ${since} ? { t: d.t, pending: d.pending, at: d.at } : null, now: performance.now(),
      strip: strips.length > 0 && strips.every((x) => !x.querySelector('.film-empty')),
      sound: st === 'ready',
    };
  })()`;

  /** wait for each milestone, from `t0` (Date.now); also seeks onto `spots` and times the full frame there */
  async function measure(name, t0, since, spots) {
    const ms = {};
    const mark = (k) => ms[k] ?? (ms[k] = Date.now() - t0);
    const deadline = t0 + 120000;
    const waited = {};
    // --- open: the editor, the video, the full frame where the playhead is
    for (;;) {
      const s = await ev(SNAP(since)).catch(() => null);
      if (s?.ready) mark('editor');
      if (s?.ready && s.video) mark('video');
      if (s?.drawn) for (const w of s.drawn.pending) waited[w.replace(/\d+/g, '#')] = Date.now() - t0;
      if (s?.ready && s.video && s?.drawn && s.drawn.pending.length === 0 && Math.abs(s.drawn.t - s.time) < 0.05) mark('frame');
      if (s?.strip) mark('filmstrip');
      if (s?.sound) mark('sound');
      if (ms.frame !== undefined) break;
      if (Date.now() > deadline) {
        log(`  [${name}] timed out; last pending: ${JSON.stringify(s?.drawn?.pending)}`);
        break;
      }
      await sleep(50);
    }
    // --profile covers the opening only
    const profile = args.profile ? (await send('Profiler.stop')).profile : null;
    // --- seek onto each spot: the full frame there (B-roll, media clips, effects)
    const seeks = [];
    for (const sp of spots) {
      const r = await ev(`(async () => {
        const R = window.__reel; const pb = R.playback; if (pb.playing) pb.pause();
        // the helper videos alive right now (reused: taken over from the last player)
        const els = [];
        for (const pool of [window.__preview.pool, window.__preview.mediaPool]) for (const s of pool.slots.values()) els.push(s.key + ' rs' + s.v.readyState + (s.v.dataset.reused ? ' reused' : '') + (s.url.startsWith('blob:') ? ' blob' : ''));
        const t0 = performance.now(); pb.seek(${sp.t});
        // what the frame waited for, and until when (ms after the seek)
        const waited = {};
        for (;;) {
          await new Promise((r) => requestAnimationFrame(r));
          const d = await R.preview();
          if (d.at > t0) for (const w of d.pending) waited[w.replace(/\d+/g, '#')] = Math.round(performance.now() - t0);
          if (d.at > t0 && Math.abs(d.t - pb.time) < 0.05 && !d.pending.length) return { ms: Math.round(performance.now() - t0), waited, els };
          if (performance.now() - t0 > 30000) return { ms: null, pending: d.pending, waited };
        }
      })()`);
      seeks.push({ ...sp, ms: r.ms, pending: r.pending, waited: r.waited, els: r.els });
      const s = await ev(SNAP(since)).catch(() => null);
      if (s?.strip) mark('filmstrip');
      if (s?.sound) mark('sound');
    }
    // --- the rest (filmstrip, stem) if not there yet
    while ((ms.filmstrip === undefined || ms.sound === undefined) && Date.now() < deadline) {
      const s = await ev(SNAP(since)).catch(() => null);
      if (s?.strip) mark('filmstrip');
      if (s?.sound) mark('sound');
      await sleep(50);
    }
    await ev(`(() => { const pb = window.__reel.playback; pb.seek(0); return true })()`);
    return { ms, seeks, waited, profile };
  }

  /** wait until no request is open and none started for `quiet` ms (max `max`) */
  async function settle(quiet, max) {
    const t0 = Date.now();
    for (;;) {
      const open = [...net.values()].some((r) => !r.done && !/\/events/.test(r.path));
      const last = Math.max(0, ...[...net.values()].map((r) => r.done ?? r.t0));
      if (!open && Date.now() - last > quiet) return;
      if (Date.now() - t0 > max) return;
      await sleep(250);
    }
  }

  function summarize(reqs, t0) {
    const by = new Map();
    for (const r of reqs) {
      const e = by.get(r.kind) ?? { n: 0, bytes: 0, cached: 0, failed: 0, last: 0 };
      e.n++;
      e.bytes += r.bytes;
      if (r.cached) e.cached++;
      if (r.failed) e.failed++;
      if (r.done) e.last = Math.max(e.last, r.done - t0);
      by.set(r.kind, e);
    }
    return Object.fromEntries([...by.entries()].sort((a, b) => b[1].bytes - a[1].bytes));
  }

  // the spots: each clip that plays another video (B-roll, media clips), and a few other moments
  let spots = null;
  const order = ['first', 'reopen', 'reopen2', 'reload'].filter((p, i) => !i || !args.passes || String(args.passes).split(',').includes(p));
  for (const name of order) {
    net = new Map();
    log(`\n[${name}]${throttle ? ` (${throttle.mbps} Mbps, ${throttle.rtt} ms RTT)` : ''}`);
    let t0;
    // performance.now() of the page when this pass started (a draw before it is the last session's)
    let since = 0;
    if (args.profile) {
      await send('Profiler.enable');
      await send('Profiler.setSamplingInterval', { interval: 500 });
      await send('Profiler.start');
    }
    if (name === 'first') {
      t0 = Date.now();
      await send('Page.navigate', { url: editorUrl });
    } else if (name === 'reload') {
      t0 = Date.now();
      await send('Page.reload', { ignoreCache: false });
    } else {
      // back to the home page (the in-app link), then the project again, like a person does
      await ev(`(() => { history.pushState(null, '', '/?rscheck=1'); window.dispatchEvent(new Event('reel:navigate')); return true })()`);
      await waitFor(`!document.querySelector('.editor') && window.__reel.useEditor.getState().status !== 'loading'`, 30000, 'the home page');
      await sleep(2000);
      net = new Map();
      since = await ev('performance.now()');
      t0 = Date.now();
      await ev(`(() => { history.pushState(null, '', ${JSON.stringify(`/?project=${encodeURIComponent(project)}&rscheck=1`)}); window.dispatchEvent(new Event('reel:navigate')); return true })()`);
    }
    await waitFor(`!!window.__reel && window.__reel.useEditor.getState().projectId === ${JSON.stringify(project)}`, 60000, 'the editor');
    if (!spots) {
      await waitFor(`!!window.__reel.getDoc().plan && window.__reel.useEditor.getState().status === 'ready'`, 60000, 'the plan');
      spots = await ev(`(() => {
        const R = window.__reel; const plan = R.getDoc().plan; const dur = R.useEditor.getState().duration;
        const vid = /\\.(mp4|mov|m4v|webm|mkv)(@-?[\\d.]+)?$/i;
        const out = plan.effects.filter((c) => c.enabled !== false && Object.entries(c).some(([k, v]) => !k.startsWith('_') && typeof v === 'string' && v.split('|').some((p) => vid.test(p.trim()))))
          .map((c) => ({ t: +(c.start + Math.min(0.3, (c.end - c.start) / 3)).toFixed(3), what: c.fx + ' ' + c.id }));
        for (const f of [0.2, 0.5, 0.8]) out.push({ t: +(dur * f).toFixed(3), what: 'at ' + Math.round(f * 100) + '%' });
        return out.sort((a, b) => a.t - b.t);
      })()`);
      log(`  spots: ${spots.map((s) => `${s.t} s (${s.what})`).join(', ')}`);
    }
    const m = await measure(name, t0, since, spots);
    if (args.profile) {
      // --profile: where the main thread spent its time while opening and seeking (self time per function)
      const { profile } = m;
      const self = new Map();
      const dt = new Map();
      for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
      for (const n of profile.nodes) {
        const f = n.callFrame;
        const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`;
        self.set(k, (self.get(k) ?? 0) + (dt.get(n.id) ?? 0));
      }
      const top = [...self.entries()].filter(([k]) => !/^\((idle|program|root)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 25);
      log(`  profile (self ms): ${top.map(([k, v]) => `\n    ${v.toFixed(0).padStart(6)}  ${k}`).join('')}`);
    }
    // the main thread's long tasks while the project opened (before the first seek)
    const lt = await ev(`(window.__lt || []).filter(([s]) => s >= ${since} && s - ${since} < ${m.ms.frame ?? 10000}).map(([s, d]) => [Math.round(s - ${since}), Math.round(d)])`).catch(() => []);
    const ltSum = lt.reduce((a, [, d]) => a + d, 0);
    const shown = Object.entries(m.ms).map(([k, v]) => `${k} ${v} ms`).join(', ');
    log(`  ${shown}; main thread busy ${ltSum} ms in long tasks${lt.length ? ` (${lt.filter(([, d]) => d >= 100).map(([s, d]) => `${d} ms at ${s}`).join(', ')})` : ''}${Object.keys(m.waited).length ? `; the first frame waited for ${Object.entries(m.waited).map(([k, v]) => `${k} (${v} ms)`).join(', ')}` : ''}`);
    for (const s of m.seeks) log(`  seek ${String(s.t).padStart(6)} s ${s.what.padEnd(26)} ${s.ms === null ? `NEVER (pending ${JSON.stringify(s.pending)})` : `${s.ms} ms`}${Object.keys(s.waited ?? {}).length ? `  waited for ${Object.entries(s.waited).map(([k, v]) => `${k} (${v} ms)`).join(', ')}` : ''}${args.verbose && s.els?.length ? `\n      elements: ${s.els.join(', ')}` : ''}`);
    if (args['trace-videos']) for (const x of await ev('window.__vsrc')) log(`  video src at ${x.at} ms: ${x.src}\n      ${x.stack}`);
    const until = Date.now();
    await settle(3000, SETTLE + 60000);
    await sleep(SETTLE);
    const reqs = [...net.values()];
    const sum = summarize(reqs, t0);
    let total = 0;
    for (const [k, e] of Object.entries(sum)) {
      total += e.bytes;
      log(`  ${k.padEnd(14)} ${String(e.n).padStart(4)} req ${(e.bytes / 1e6).toFixed(2).padStart(8)} MB  ${String(e.cached).padStart(3)} cached${e.failed ? ` ${e.failed} aborted` : ''}  last done ${e.last} ms`);
    }
    log(`  total ${reqs.length} requests, ${(total / 1e6).toFixed(2)} MB (measured until ${until - t0} ms, then idle)`);
    passes.push({ name, ms: m.ms, busy: ltSum, longTasks: lt, seeks: m.seeks, net: sum, requests: reqs.length, bytes: total, list: reqs.map((r) => ({ kind: r.kind, path: r.path, status: r.status, bytes: r.bytes, cached: r.cached, failed: r.failed ?? null, at: r.t0 - t0, ms: r.done ? r.done - r.t0 : null })) });
    if (name !== 'first') {
      if (m.ms.frame === undefined || m.ms.frame > LIMIT) fail(`[${name}] full frame after ${m.ms.frame ?? 'never'} ms (limit ${LIMIT})`);
      for (const s of m.seeks) if (s.ms === null || s.ms > LIMIT) fail(`[${name}] seek ${s.t} s (${s.what}): ${s.ms ?? 'never'} ms (limit ${LIMIT})`);
    }
  }
} finally {
  try {
    ws?.close();
  } catch {
    /* closed */
  }
  killTree(browser);
  await sleep(300);
  // Chrome on Windows keeps its profile locked for a moment after it exits: a leftover folder is not a failed check
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    log(`  (could not remove the browser profile ${work}; remove it by hand)`);
  }
}

log('\nsummary (ms from opening; MB on the wire)');
const keys = ['editor', 'video', 'frame', 'filmstrip', 'sound'];
log(`  ${'pass'.padEnd(8)} ${keys.map((k) => k.padStart(9)).join(' ')} ${'seeks max'.padStart(9)} ${'MB'.padStart(8)} ${'req'.padStart(5)}`);
for (const p of passes) {
  const sk = p.seeks.map((s) => s.ms ?? Infinity);
  log(`  ${p.name.padEnd(8)} ${keys.map((k) => String(p.ms[k] ?? '-').padStart(9)).join(' ')} ${String(Math.max(...sk)).padStart(9)} ${(p.bytes / 1e6).toFixed(2).padStart(8)} ${String(p.requests).padStart(5)}`);
}
if (args.json) writeFileSync(args.json, JSON.stringify(passes, null, 1));
log(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
