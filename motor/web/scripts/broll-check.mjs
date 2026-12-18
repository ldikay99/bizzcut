// Browser check of support media in the live preview (headless Chrome over CDP, no dependencies, Node 22+): every clip
// that plays another video (B-roll cutaways `file.mp4@t`, live cards, split screens, media clips) must show its first
// correct frame quickly after a seek onto it, while scrubbing across it and when playback reaches it, locally and
// through a throttled link (a remote server). Reports time-to-first-frame per clip, requests to the media files
// (count, bytes, ranges) and the video elements' events.
//
//   node scripts/broll-check.mjs --base http://127.0.0.1:5361 --project <id> [--throttle 20,60] [--only local|remote]
//                                [--no-lite] [--json out.json] [--limit 1500]
//   pnpm check:broll -- --base ... --project ...
//
// Each pass starts from a fresh browser profile (nothing cached in the browser), then re-opens the project in the same
// profile ("re-entry": what the HTTP cache keeps). --throttle "<Mbps>,<rtt ms>" (default 20,60) is the remote pass.
// --limit: the time-to-first-frame (ms) a clip may take before the check fails (default 1500 local, 2.5x remote).
// --no-lite: the preview plays the original files (what happens before the server made their light copies).
// Read-only: it only seeks and plays. CHROME overrides the browser path. Exit code 1 when a check fails.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']] : a), []));
const base = (args.base ?? 'http://127.0.0.1:5361').replace(/\/+$/, '');
const project = args.project;
if (!project) {
  console.error('usage: node scripts/broll-check.mjs --base <server url> --project <id> [--throttle 20,60] [--only local|remote]');
  process.exit(2);
}
const [mbps, rtt] = String(args.throttle ?? '20,60').split(',').map(Number);
const LIMIT = Number(args.limit ?? 1500);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = process.env.CHROME ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const fails = [];
const log = (...a) => console.log(...a);
const fail = (msg) => {
  fails.push(msg);
  log(`  FAIL ${msg}`);
};

function killTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}

/** page-side instrumentation: every <video> element's events, with the clip / pool key it serves */
const INSTRUMENT = `(() => {
  window.__vev = [];
  const EV = ['loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'seeking', 'seeked', 'waiting', 'stalled', 'error', 'emptied', 'abort', 'playing'];
  const mk = Document.prototype.createElement;
  let n = 0;
  Document.prototype.createElement = function (tag, o) {
    const el = mk.call(this, tag, o);
    if (String(tag).toLowerCase() === 'video') {
      const id = ++n;
      el.__vid = id;
      for (const e of EV) el.addEventListener(e, () => window.__vev.push({ id, e, at: performance.now(), ct: el.currentTime, src: (el.currentSrc || el.getAttribute('src') || '').slice(-60) }));
    }
    return el;
  };
})()`;

async function browserPass(label, throttle) {
  const work = mkdtempSync(path.join(tmpdir(), 'rs-broll-check-'));
  const port = 9300 + Math.floor(Math.random() * 400);
  const browser = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${path.join(work, 'profile')}`, '--no-first-run', '--no-default-browser-check', '--headless=new', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const out = { label, throttle, entries: [] };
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
    const net = new Map();
    const send = (method, params = {}, sid = sessionId) => {
      const id = ++seq;
      ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) }));
      return new Promise((res, rej) => pending.set(id, { res, rej }));
    };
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
      if (m.method === 'Network.requestWillBeSent' && /\/preview\/(file|clip)/.test(P.request.url)) {
        const u = new URL(P.request.url);
        net.set(P.requestId, { url: u.pathname.split('/').pop() + ' ' + (u.searchParams.get('path') ?? '').split(/[\\/]/).pop() + (u.searchParams.get('lite') ? ' (lite)' : ''), range: P.request.headers.Range ?? null, t0: P.timestamp, bytes: 0 });
      } else if (m.method === 'Network.responseReceived' && net.has(P.requestId)) {
        const r = net.get(P.requestId);
        Object.assign(r, { status: P.response.status, ttfb: Math.round((P.timestamp - r.t0) * 1000), cached: r.cached || P.response.fromDiskCache || P.response.fromServiceWorker || P.response.status === 304, proxy: P.response.headers['x-reel-preview'] ?? P.response.headers['X-Reel-Preview'] ?? null });
      } else if (m.method === 'Network.dataReceived' && net.has(P.requestId)) net.get(P.requestId).bytes += P.encodedDataLength || 0;
      else if (m.method === 'Network.requestServedFromCache' && net.has(P.requestId)) net.get(P.requestId).cached = true;
      else if (m.method === 'Network.loadingFinished' && net.has(P.requestId)) net.get(P.requestId).ms = Math.round((P.timestamp - net.get(P.requestId).t0) * 1000);
      else if (m.method === 'Network.loadingFailed' && net.has(P.requestId)) net.get(P.requestId).failed = P.errorText;
      else if (m.method === 'Runtime.exceptionThrown') log('  [page error]', P.exceptionDetails?.exception?.description?.split('\n')[0] ?? P.exceptionDetails?.text);
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable', { maxTotalBufferSize: 1e6, maxResourceBufferSize: 1e5 });
    if (throttle) await send('Network.emulateNetworkConditions', { offline: false, latency: throttle.rtt, downloadThroughput: (throttle.mbps * 1e6) / 8, uploadThroughput: (throttle.mbps * 1e6) / 8 });
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENT });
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
        await sleep(100);
      }
    };

    for (const entry of ['cold', 're-entry']) {
      net.clear();
      log(`\n[${label}] ${entry}${throttle ? ` (${throttle.mbps} Mbps, ${throttle.rtt} ms RTT)` : ''}`);
      const opened = Date.now();
      await send('Page.navigate', { url: `${base}/?project=${encodeURIComponent(project)}&rscheck=1${args['no-lite'] ? '&nolite=1' : ''}` });
      await waitFor(`!!window.__reel && !!window.__preview && window.__reel.useEditor.getState().projectId === ${JSON.stringify(project)} && !!window.__reel.getDoc().plan`, 120000, 'the project');
      await waitFor(`(() => { const v = window.__reel.playback.video; return !!v && v.readyState >= 2 && !!window.__preview.meta })()`, 120000, 'the video and the preview meta');
      const openMs = Date.now() - opened;
      // the clips that play another video
      const clips = await ev(`(() => {
        const vid = /\\.(mp4|mov|m4v|webm|mkv)(@-?[\\d.]+)?$/i;
        return window.__reel.getDoc().plan.effects.filter((c) => c.enabled !== false && Object.entries(c).some(([k, v]) => !k.startsWith('_') && typeof v === 'string' && v.split('|').some((p) => vid.test(p.trim()))))
          .map((c) => { const p = String(c.images ?? c.src ?? '').split('|')[0].trim(); const m = /@(-?[\\d.]+)$/.exec(p); return { id: c.id, fx: c.fx, start: c.start, end: c.end, speed: Number(c.speed ?? 1), at: m ? Number(m[1]) : 0, file: p.replace(/@-?[\\d.]+$/, '').split(/[\\\\/]/).pop() } })
      })()`);
      log(`  opened in ${openMs} ms; ${clips.length} clip(s) play another video: ${clips.map((c) => `${c.id} (${c.fx} ${c.start}-${c.end})`).join(', ')}`);
      const fps = await ev('window.__reel.useEditor.getState().fps || 30');
      // the state of the element that draws clip c (pool slot whose key names it)
      const slotExpr = (id) => `(() => { const p = window.__preview; for (const pool of [p.pool, p.mediaPool]) for (const s of pool.slots.values()) if (s.key.includes(${JSON.stringify(id)})) return s; return null })()`;
      const pendFor = (c) => `(d) => d.pending.filter((w) => w.includes(${JSON.stringify(c.id)}) || (${JSON.stringify(c.fx)} === 'cutaway' && w === 'cutaway media'))`;
      const rows = [];
      // --- 1. play through each clip from 1.5 s before it (first: its decoder was never used in this page)
      for (const c of clips) {
        const from = Math.max(0, c.start - 1.5);
        await ev(`(async () => { const pb = window.__reel.playback; if (pb.playing) pb.pause(); pb.seek(${from}); await new Promise((r) => setTimeout(r, 700)); return true })()`);
        const r = await ev(`(async () => {
          const p = window.__preview; const pb = window.__reel.playback;
          const rec = [];
          const off = p.on('stats', (s) => {
            if (s.t === undefined || s.t < ${c.start} || s.t >= ${c.end}) return;
            const sl = ${slotExpr(c.id)};
            const lt = Math.floor(s.t * ${fps}) / ${fps} - ${c.start};
            const want = ${c.at} + lt * ${c.speed};
            const ok = !!sl && sl.v.readyState >= 2 && !sl.v.seeking && (${c.fx === 'cutaway'} ? Math.abs(sl.v.currentTime - want) < 0.12 * Math.max(1, ${c.speed}) : true);
            rec.push({ t: s.t, at: performance.now(), ok, drift: sl ? sl.v.currentTime - want : null });
          });
          let tStart = null;
          const offT = pb.onTime((t) => { if (tStart === null && t >= ${c.start}) tStart = performance.now(); });
          pb.play(1);
          const until = performance.now() + (${c.end - from} + 2) * 1000;
          while (pb.time < ${c.end} && performance.now() < until) await new Promise((r) => setTimeout(r, 50));
          pb.pause(); off(); offT();
          const first = rec.find((x) => x.ok);
          const okN = rec.filter((x) => x.ok).length;
          const drift = rec.filter((x) => x.drift !== null).map((x) => Math.abs(x.drift));
          return { trace: rec.filter((_, i) => i % 4 === 0).map((x) => [+x.t.toFixed(2), x.drift === null ? null : +x.drift.toFixed(3), x.ok ? 1 : 0]), frames: rec.length, ok: okN, firstMs: first && tStart !== null ? Math.round(first.at - tStart) : null, firstT: first ? first.t : null, maxDrift: drift.length ? Math.max(...drift) : null, medDrift: drift.length ? drift.sort((a, b) => a - b)[drift.length >> 1] : null };
        })()`);
        rows.push({ clip: c.id, kind: 'play', ms: r.firstMs, detail: r });
        log(`  play into ${c.id}: first correct frame ${r.firstMs === null ? 'NEVER' : `${r.firstMs} ms after the playhead reached it`}; ${r.ok}/${r.frames} drawn frames correct; drift median ${r.medDrift?.toFixed(3) ?? '-'} s, max ${r.maxDrift?.toFixed(3) ?? '-'} s`);
      }
      // --- 2. seek onto each clip (paused, its decoder let go first): time until its correct frame is drawn
      for (const c of clips) {
        const t = Math.round((c.start + Math.min(0.4, (c.end - c.start) / 3)) * fps) / fps + 0.5 / fps;
        const expect = c.at + (Math.floor(t * fps) / fps - c.start) * c.speed;
        const r = await ev(`(async () => {
          const pb = window.__reel.playback; if (pb.playing) pb.pause();
          ${args['warm-seek'] ? '' : `for (const pool of [window.__preview.pool, window.__preview.mediaPool]) for (const s of [...pool.slots.values()]) if (s.key.includes(${JSON.stringify(c.id)})) pool.drop(s.key);`}
          const t0 = performance.now(); pb.seek(${t});
          const pend = ${pendFor(c)};
          for (;;) {
            await new Promise((r) => requestAnimationFrame(r));
            const d = await window.__reel.preview(); const s = ${slotExpr(c.id)};
            const okT = !s || ${c.fx === 'cutaway'} === false || Math.abs(s.v.currentTime - ${expect}) < 1.5 / ${fps} * Math.max(1, ${c.speed});
            if (Math.abs(d.t - ${Math.floor(t * fps) / fps}) < 0.1 / ${fps} && d.at > t0 && !pend(d).length && okT) return { ms: Math.round(performance.now() - t0), ct: s ? s.v.currentTime : null, url: s ? s.url.slice(-40) : null };
            if (performance.now() - t0 > 30000) return { ms: null, pending: d.pending, ct: s ? s.v.currentTime : null, rs: s ? s.v.readyState : null };
          }
        })()`);
        rows.push({ clip: c.id, kind: 'seek', ms: r.ms, detail: r });
        log(`  seek onto ${c.id} at ${t.toFixed(3)} s: ${r.ms === null ? `NEVER (30 s; pending ${JSON.stringify(r.pending)}, element at ${r.ct}, readyState ${r.rs})` : `${r.ms} ms`} (element at ${r.ct?.toFixed?.(3)} s, want ${expect.toFixed(3)} s)`);
      }
      // --- 3. scrub across each clip (a seek every 33 ms, like dragging the playhead), then stop in it
      for (const c of clips) {
        const a = c.start - 0.3;
        const b = Math.min(c.end - 0.1, c.start + 1.2);
        const r = await ev(`(async () => {
          const pb = window.__reel.playback; if (pb.playing) pb.pause();
          const pend = ${pendFor(c)};
          let fresh = 0, inside = 0, moves = 0;
          // every drawn frame inside the clip while the playhead moves: did it have the clip's own frame?
          const off = window.__preview.on('stats', (s) => {
            if (s.t === undefined || s.t < ${c.start} || s.t >= ${c.end}) return;
            inside++;
            if (!pend({ pending: s.pending ?? [] }).length) fresh++;
          });
          for (let t = ${a}; t <= ${b}; t += 0.033) {
            pb.seek(t);
            if (t >= ${c.start}) moves++;
            await new Promise((r) => setTimeout(r, 33));
          }
          off();
          const t0 = performance.now();
          for (;;) {
            await new Promise((r) => requestAnimationFrame(r));
            const d = await window.__reel.preview();
            if (d.at > t0 && !pend(d).length) return { settle: Math.round(performance.now() - t0), fresh, inside, moves };
            if (performance.now() - t0 > 30000) return { settle: null, fresh, inside, moves, pending: d.pending };
          }
        })()`);
        rows.push({ clip: c.id, kind: 'scrub', ms: r.settle, detail: r });
        log(`  scrub across ${c.id} (${r.moves} moves inside it): ${r.fresh}/${r.inside} drawn frames had the clip's frame; settled ${r.settle === null ? 'NEVER' : `${r.settle} ms`} after the last move`);
      }
      // idle (paused) after the cold pass: the light copies get kept in the browser (what re-opening the project reads)
      if (entry === 'cold') {
        const t0 = Date.now();
        const kept = await ev(`(async () => {
          const want = [...window.__preview.pool.slots.values()].some((s) => s.url.includes('/preview/clip/') || s.url.startsWith('blob:'));
          const t0 = performance.now();
          for (;;) {
            const n = typeof caches === 'undefined' ? 0 : (await (await caches.open('reel-lite-v1')).keys()).length;
            if (n > 0 || !want) return { n, want, s: (performance.now() - t0) / 1000 };
            if (performance.now() - t0 > 60000) return { n, want, s: null };
            await new Promise((r) => setTimeout(r, 500));
          }
        })()`);
        log(`  idle after the cold pass: ${kept.want ? (kept.s === null ? 'light copies NOT kept in the browser after 60 s' : `${kept.n} light cop${kept.n === 1 ? 'y' : 'ies'} kept in the browser after ${kept.s.toFixed(1)} s`) : 'no light copies in use'}`);
        out.keptAfter = kept.s;
        void t0;
      }
      // the network and the elements
      const reqs = [...net.values()];
      const byFile = new Map();
      for (const q of reqs) {
        const k = q.url;
        const e = byFile.get(k) ?? { n: 0, bytes: 0, cached: 0, failed: 0, ttfb: [], status: new Set() };
        e.n++;
        e.bytes += q.bytes;
        if (q.cached) e.cached++;
        if (q.failed) e.failed++;
        if (q.ttfb !== undefined) e.ttfb.push(q.ttfb);
        e.status.add(q.status ?? 'none');
        byFile.set(k, e);
      }
      for (const [k, e] of byFile) log(`  requests ${k}: ${e.n} (status ${[...e.status].join('/')}, ${e.failed} aborted, ${e.cached} from cache), ${(e.bytes / 1e6).toFixed(1)} MB, first byte ${e.ttfb.length ? `${Math.min(...e.ttfb)}-${Math.max(...e.ttfb)} ms` : '-'}`);
      const vev = await ev('window.__vev');
      const counts = {};
      for (const x of vev) counts[x.e] = (counts[x.e] ?? 0) + 1;
      log(`  video element events: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
      out.entries.push({ entry, openMs, clips, rows, requests: reqs, events: counts });
      for (const r of rows) {
        const lim = throttle ? LIMIT * 2.5 : LIMIT;
        if (r.ms === null) fail(`[${label} ${entry}] ${r.kind} ${r.clip}: the clip's frame never showed`);
        else if (r.ms > lim) fail(`[${label} ${entry}] ${r.kind} ${r.clip}: ${r.ms} ms to the first frame (limit ${lim})`);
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
    rmSync(work, { recursive: true, force: true, maxRetries: 5 });
  }
  return out;
}

const passes = [];
if (!exe) throw new Error('Chrome not found (set CHROME)');
if (args.only !== 'remote') passes.push(await browserPass('local', null));
if (args.only !== 'local') passes.push(await browserPass('remote', { mbps, rtt }));
log('\nsummary (ms to the first correct frame: seek / scrub settle / play)');
for (const p of passes) for (const e of p.entries) {
  const ids = [...new Set(e.rows.map((r) => r.clip))];
  for (const id of ids) {
    const g = (k) => e.rows.find((r) => r.clip === id && r.kind === k)?.ms ?? 'never';
    log(`  ${p.label.padEnd(6)} ${e.entry.padEnd(8)} ${id.padEnd(14)} ${String(g('seek')).padStart(6)} ${String(g('scrub')).padStart(6)} ${String(g('play')).padStart(6)}`);
  }
}
if (args.json) writeFileSync(args.json, JSON.stringify(passes, null, 1));
log(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
