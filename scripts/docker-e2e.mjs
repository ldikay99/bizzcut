// End-to-end check of a running Reel Studio (a container, a VPS behind a proxy) in headless Chrome over CDP.
// Everything goes through the page itself (same origin, the browser's own basic-auth, wss events), the way a team
// member uses it:
//   1. editor home + project list, open the project, live preview (video + preview canvas), events socket
//   2. versions: list, every final downloads (?download=1: Content-Disposition, Range -> 206)
//   3. still frame, 4. export (preset) with job progress over the socket, output in the media folder, download
//   5. upload a video in 8 MB chunks as a new project (analysis + first cut), 6. transcription on demand
//
//   node scripts/docker-e2e.mjs --base http://127.0.0.1:5180 --stem laura_02 [--user team:secret] [--insecure]
//        [--preset reels-1080] [--skip export,upload,transcribe] [--upload-from @source|@final/a] [--out <dir>]
// Chrome only (never Edge); own profile and port; killed at the end.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']] : a), []));
const base = (args.base ?? 'http://127.0.0.1:5178').replace(/\/+$/, '');
const stem = args.stem ?? 'laura_02';
const preset = args.preset ?? 'reels-1080';
const uploadFrom = args['upload-from'] ?? '@source';
const skip = new Set(String(args.skip ?? '').split(',').filter(Boolean));
const out = args.out ?? mkdtempSync(path.join(os.tmpdir(), 'rs-e2e-'));
const [user, pass] = args.user ? [args.user.slice(0, args.user.indexOf(':')), args.user.slice(args.user.indexOf(':') + 1)] : [null, null];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find((p) => existsSync(p));

function killTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}

const report = { base, stem, steps: {}, errors: [] };
const step = (name, data) => {
  report.steps[name] = data;
  console.log(`[ok] ${name}: ${JSON.stringify(data)}`);
};

async function main() {
  if (!exe) throw new Error('Chrome not found (Edge is not used)');
  const port = 9500 + Math.floor(Math.random() * 300);
  const profile = mkdtempSync(path.join(os.tmpdir(), 'rs-e2e-profile-'));
  const flags = [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--headless=new', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1440,900',
    ...(args.insecure ? ['--ignore-certificate-errors'] : [])];
  const browser = spawn(exe, [...flags, 'about:blank'], { stdio: 'ignore' });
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
    const ws = new WebSocket(wsUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let seq = 0;
    const pending = new Map();
    let sessionId = null;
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
      if (m.method === 'Fetch.authRequired') {
        // the browser's basic-auth prompt, answered like a person would (credentials then cached for the origin)
        void send('Fetch.continueWithAuth', { requestId: m.params.requestId, authChallengeResponse: user ? { response: 'ProvideCredentials', username: user, password: pass } : { response: 'CancelAuth' } });
      } else if (m.method === 'Fetch.requestPaused') {
        void send('Fetch.continueRequest', { requestId: m.params.requestId });
      } else if (m.method === 'Runtime.exceptionThrown') {
        const t = m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text;
        report.errors.push(String(t).slice(0, 300));
        console.log('[page error]', String(t).slice(0, 300));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        const t = m.params.args.map((a) => a.value ?? a.description).join(' ');
        report.errors.push(t.slice(0, 300));
        console.log('[console]', t.slice(0, 300));
      }
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
    await send('Runtime.enable');
    await send('Page.enable');
    // only the page itself is intercepted: its basic-auth challenge is answered once and Chrome then sends the cached
    // credentials with every request (fetch, media, the socket), as for a person who typed them in the dialog.
    // Intercepting everything would copy each 8 MB upload chunk into a CDP event.
    if (user) await send('Fetch.enable', { handleAuthRequests: true, patterns: [{ urlPattern: '*', resourceType: 'Document' }] });
    const evalv = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const waitFor = async (expr, ms, what) => {
      const t = Date.now();
      for (;;) {
        const v = await evalv(expr).catch(() => null);
        if (v) return v;
        if (Date.now() - t > ms) throw new Error(`timed out waiting for ${what}`);
        await sleep(250);
      }
    };
    const shot = async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const f = path.join(out, `${name}.png`);
      writeFileSync(f, Buffer.from(data, 'base64'));
      return f;
    };
    // JSON through the page (same origin: proxy, auth, Origin check all apply)
    const api = (method, url, body) =>
      evalv(`(async () => { const r = await fetch(${JSON.stringify(url)}, { method: ${JSON.stringify(method)}, headers: { 'content-type': 'application/json' }${body !== undefined ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ''} });
        const t = await r.text(); let j = null; try { j = JSON.parse(t) } catch {} ; return { status: r.status, body: j ?? t.slice(0, 300) } })()`);
    const ok = (r, what) => {
      if (r.status >= 300) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
      return r.body;
    };

    // ---- 1. home, project, live preview, events socket
    let t = Date.now();
    await send('Page.navigate', { url: `${base}/` });
    await waitFor(`document.readyState === 'complete' && !!document.querySelector('#root, #app, body > div')`, 60000, 'the editor home');
    const projects = ok(await api('GET', '/api/projects'), 'list projects');
    const proj = projects.find((p) => (p.name ?? p.stem ?? p.id).toLowerCase().startsWith(stem.toLowerCase()) || p.id.startsWith(stem.toLowerCase().replace(/_/g, '-')));
    if (!proj) throw new Error(`project ${stem} not found among ${projects.map((p) => p.id).join(', ')}`);
    step('home', { ms: Date.now() - t, projects: projects.length, id: proj.id, proto: await evalv('location.protocol') });
    // our own events socket, opened the way the editor opens it (wss behind https, same host)
    await evalv(`(() => { window.__ev = []; const u = (location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/api/events';
      const s = new WebSocket(u); window.__evs = s; s.onmessage = (m) => { try { window.__ev.push(JSON.parse(m.data)) } catch {} }; return u })()`);
    await waitFor(`window.__evs.readyState === 1 && window.__ev.some(e => e.type === 'hello')`, 20000, 'the events socket');
    step('events-socket', { url: await evalv('window.__evs.url') });

    t = Date.now();
    await send('Page.navigate', { url: `${base}/?project=${encodeURIComponent(proj.id)}` });
    await waitFor(`(() => { const v = document.querySelector('.player .stage video'); return v && v.readyState >= 2 && v.videoWidth > 0 })()`, 120000, 'the player video');
    const videoMs = Date.now() - t;
    const canvas = await waitFor(`(() => { const c = document.querySelector('.player .stage canvas'); return c && c.width > 0 ? { w: c.width, h: c.height } : null })()`, 60000, 'the live preview canvas');
    await sleep(2500);
    const v = await evalv(`(() => { const v = document.querySelector('.player .stage video'); return { src: v.currentSrc.replace(location.origin, ''), w: v.videoWidth, h: v.videoHeight, dur: v.duration } })()`);
    step('editor', { video_ready_ms: videoMs, canvas, video: v, screenshot: await shot('editor') });
    // the socket of the editor itself (the app re-opens its own on navigation): ours again on this page
    await evalv(`(() => { window.__ev = []; const s = new WebSocket((location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/api/events'); window.__evs = s;
      s.onmessage = (m) => { try { window.__ev.push(JSON.parse(m.data)) } catch {} }; return true })()`);
    await waitFor(`window.__evs.readyState === 1`, 20000, 'the events socket (editor page)');

    // ---- 2. versions and their finals (download headers, ranges)
    const detail = ok(await api('GET', `/api/projects/${proj.id}`), 'project');
    const versions = detail.versions ?? [];
    const finals = [];
    for (const ver of versions) {
      const r = await evalv(`(async () => { const r = await fetch('/media/${proj.id}/@final/${ver.id}?download=1', { headers: { range: 'bytes=0-1048575' } });
        const b = await r.arrayBuffer(); return { status: r.status, len: b.byteLength, disp: r.headers.get('content-disposition'), range: r.headers.get('content-range') } })()`);
      finals.push({ id: ver.id, name: ver.name, ...r });
    }
    step('versions', { count: versions.length, active: detail.active, finals });
    if (versions.length > 1) {
      const target = versions.find((x) => x.id !== detail.active);
      const r = ok(await api('POST', `/api/projects/${proj.id}/versions/${target.id}/activate`, {}), 'activate version');
      const back = ok(await api('POST', `/api/projects/${proj.id}/versions/${detail.active}/activate`, {}), 'activate version back');
      step('version-switch', { to: target.id, active_after: r.active ?? r.version ?? null, back: back.active ?? null });
    }

    const jobDone = async (jobId, ms, what) => {
      const t0 = Date.now();
      for (;;) {
        const j = ok(await api('GET', `/api/jobs/${jobId}`), 'job');
        if (['done', 'error', 'canceled', 'failed'].includes(j.state)) {
          if (j.state !== 'done') throw new Error(`${what}: ${j.state} ${j.error ?? ''}`);
          return { job: j, ms: Date.now() - t0 };
        }
        if (Date.now() - t0 > ms) throw new Error(`${what}: timed out (${j.state})`);
        await sleep(1000);
      }
    };
    const socketJobEvents = (jobId) => evalv(`window.__ev.filter(e => (e.job && e.job.id === ${JSON.stringify(jobId)}) || e.id === ${JSON.stringify(jobId)} || e.jobId === ${JSON.stringify(jobId)}).length`);

    // ---- 3. still
    t = Date.now();
    const still = ok(await api('POST', `/api/projects/${proj.id}/still`, { t: 11.5 }), 'still');
    const img = await evalv(`(async () => { const r = await fetch(${JSON.stringify(still.url)}); return { status: r.status, type: r.headers.get('content-type'), bytes: (await r.arrayBuffer()).byteLength } })()`);
    step('still', { ms: Date.now() - t, url: still.url, ...img });

    // ---- 4. export
    if (!skip.has('export')) {
      const presets = ok(await api('GET', '/api/export/presets'), 'presets');
      t = Date.now();
      const job = ok(await api('POST', `/api/projects/${proj.id}/export`, { preset }), 'export');
      const { job: done, ms } = await jobDone(job.id, 30 * 60000, 'export');
      const res = done.result ?? {};
      const file = res.url ?? res.file ?? res.out;
      const url = res.url ?? (res.out ? `/media/${proj.id}/@exports/${encodeURIComponent(path.basename(String(res.out)))}` : null);
      const dl = url
        ? await evalv(`(async () => { const u = ${JSON.stringify(url)}; const r = await fetch(u + (u.includes('?') ? '&' : '?') + 'download=1', { headers: { range: 'bytes=100-199' } });
            const head = await fetch(u, { method: 'HEAD' }); return { status: r.status, range: r.headers.get('content-range'), disp: r.headers.get('content-disposition'), size: Number(head.headers.get('content-length')) } })()`)
        : null;
      step('export', { preset, presets: presets.length, ms, wall_ms: Date.now() - t, out: res.out ?? file, socket_events: await socketJobEvents(job.id), download: dl });
    }

    // ---- 5. upload a video as a new project (8 MB chunks, like the editor), then 6. transcribe it
    if (!skip.has('upload')) {
      t = Date.now();
      const up = await evalv(`(async () => {
        const src = await (await fetch('/media/${proj.id}/${uploadFrom}')).blob();
        const name = 'e2e_upload_' + Date.now().toString(36) + '.mp4';
        let r = await fetch('/api/uploads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, size: src.size, type: 'video/mp4', purpose: 'project' }) });
        const st = await r.json(); if (r.status >= 300) return { error: st };
        const CH = 8 * 1024 * 1024; let off = 0, chunks = 0, last = null;
        while (off < src.size) {
          const end = Math.min(src.size, off + CH);
          r = await fetch('/api/uploads/' + st.id, { method: 'PATCH', headers: { 'content-range': 'bytes ' + off + '-' + (end - 1) + '/' + src.size, 'content-type': 'application/offset+octet-stream' }, body: src.slice(off, end) });
          last = await r.json(); if (r.status >= 300) return { error: last, at: off };
          off = end; chunks++;
        }
        return { name, size: src.size, chunks, last };
      })()`);
      if (up.error) throw new Error(`upload: ${JSON.stringify(up.error)}`);
      const result = up.last?.result ?? {};
      step('upload', { ms: Date.now() - t, name: up.name, bytes: up.size, chunks: up.chunks, state: up.last?.state, project: result.project ?? null });
      const newId = result.project;
      if (newId) {
        if (result.job?.id) {
          const a = await jobDone(result.job.id, 15 * 60000, 'analysis of the upload');
          step('upload-analysis', { ms: a.ms });
        }
        if (!skip.has('transcribe')) {
          // wait for the import chain (analysis, first cut) to settle, then transcribe on demand
          await waitFor(`fetch('/api/jobs?active=1').then(r => r.json()).then(j => !(Array.isArray(j) ? j : j.jobs ?? []).some(x => x.project === ${JSON.stringify(newId)}))`, 15 * 60000, 'the import jobs');
          t = Date.now();
          const tr = ok(await api('POST', `/api/projects/${newId}/transcribe`, {}), 'transcribe');
          let ms = 0;
          if (tr.job?.id) ms = (await jobDone(tr.job.id, 20 * 60000, 'transcribe')).ms;
          const words = ok(await api('GET', `/api/projects/${newId}/transcript`), 'transcript');
          const list = Array.isArray(words) ? words : (words.words ?? []);
          step('transcribe', { ms, wall_ms: Date.now() - t, words: list.length, sample: list.slice(0, 6).map((w) => w.w).join(' '), word_events: await evalv(`window.__ev.filter(e => e.type === 'project' && e.id === ${JSON.stringify(newId)} && e.changed === 'words').length`) });
        }
      }
    }
    report.ok = true;
  } finally {
    killTree(browser);
    await sleep(500);
    // Chrome can hold its profile a moment after being killed: cleanup must never hide the result
    for (let i = 0; i < 20; i++) {
      try {
        rmSync(profile, { recursive: true, force: true });
        break;
      } catch {
        await sleep(500);
      }
    }
    writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
    console.log(`report: ${path.join(out, 'report.json')}`);
  }
}

main().catch((e) => {
  console.error('[FAIL]', e.message);
  process.exitCode = 1;
});
