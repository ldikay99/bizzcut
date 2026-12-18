// Live soundtrack check in headless Chrome (CDP, own profile and port, muted output, killed at the end):
//   1. opens the editor on a project and waits for its stem
//   2. plays from `--from` for `--seconds`, records the player's output (tap after the limiter) and compares it with
//      the export's audio (studio.soundtrack --parity --capture): voice / stem offset (must be within one frame),
//      loudness live vs export, true peak
//   3. watches the clock while playing at 1x / 2x / after a seek: drift between the sound and the picture, resyncs
//   4. moves a sound-effect clip and a bed: time until the moved sound is scheduled (instant layer) and until the new
//      stem plays; mute of the Music bed heard at once
//
//   node src/preview/parity/audio.mjs --base http://127.0.0.1:5331 --project <id> --export <file> [--from 0 --seconds 20]
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']] : a), []));
const base = args.base ?? 'http://127.0.0.1:5331';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const py = args.python ?? process.env.REEL_PYTHON ?? 'python';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function killTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}

async function main() {
  if (!exe) throw new Error('Chrome not found');
  const project = args.project;
  const from = Number(args.from ?? 0);
  const seconds = Number(args.seconds ?? 20);
  const port = 9700 + Math.floor(Math.random() * 200);
  const profile = mkdtempSync(path.join(os.tmpdir(), 'rs-audio-profile-'));
  const out = args.out ?? mkdtempSync(path.join(os.tmpdir(), 'rs-audio-check-'));
  const flags = [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--headless=new', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--window-size=1400,900'];
  const browser = spawn(exe, [...flags, 'about:blank'], { stdio: 'ignore' });
  const report = { project, from, seconds };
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
      } else if (m.method === 'Runtime.exceptionThrown') console.log('[page error]', m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
      else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) console.log('[console]', m.params.args.map((a) => a.value ?? a.description).join(' '));
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Runtime.enable', {}, sessionId);
    const evalv = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const waitFor = async (expr, ms = 120000, what = expr) => {
      const t = Date.now();
      for (;;) {
        const v = await evalv(expr).catch(() => null);
        if (v) return v;
        if (Date.now() - t > ms) throw new Error(`timed out waiting for ${what}`);
        await sleep(200);
      }
    };
    await send('Page.navigate', { url: `${base}/?project=${encodeURIComponent(project)}` }, sessionId);
    const t0 = Date.now();
    await waitFor(`window.__rsSoundtrack && window.__rsSoundtrack.ui().state === 'ready' && !!window.__rsSoundtrack.player.manifest`, 240000, 'the first stem');
    report.first_stem_s = (Date.now() - t0) / 1000;
    console.log(`stem ready ${report.first_stem_s.toFixed(1)} s after opening`);
    await waitFor(`window.__rsSoundtrack.playback.video && window.__rsSoundtrack.playback.video.readyState >= 2`, 60000, 'the video');

    // ---- 2. record the live output from `from` and compare with the export
    await evalv(`(async () => { const s = window.__rsSoundtrack; s.playback.seek(${from}); await new Promise(r => setTimeout(r, 400)); s.playback.play(1);
      await new Promise(r => setTimeout(r, 50)); return true })()`);
    await waitFor(`window.__rsSoundtrack.player.running`, 10000, 'the AudioContext');
    const cap = await evalv(`(async () => { const s = window.__rsSoundtrack; const r = await s.player.tapOutput(${seconds});
      const q = new Int16Array(r.pcm.length); for (let i = 0; i < q.length; i++) q[i] = Math.max(-32768, Math.min(32767, Math.round(r.pcm[i] * 32767)));
      window.__cap = q; return { sr: r.sr, t0: r.t0, n: q.length, stats: s.player.stats() } })()`);
    await evalv(`window.__rsSoundtrack.playback.pause(), true`);
    // the same stretch before the limiter: how much the ceiling takes
    await evalv(`(async () => { const s = window.__rsSoundtrack; s.playback.seek(${from}); await new Promise(r => setTimeout(r, 400)); s.playback.play(1); return true })()`);
    const pre = await evalv(`(async () => { const s = window.__rsSoundtrack; const r = await s.player.tapOutput(${Math.min(seconds, 15)}, 'in');
      let sq = 0, pk = 0; for (const v of r.pcm) { sq += v * v; pk = Math.max(pk, Math.abs(v)); } s.playback.pause();
      return { rms_db: 10 * Math.log10(sq / r.pcm.length + 1e-20), peak_db: 20 * Math.log10(pk + 1e-12) } })()`);
    report.pre_limiter = pre;
    console.log('before the limiter:', JSON.stringify(pre));
    // the PCM in pieces (base64 over CDP)
    const parts = [];
    const STEP = 1 << 20;
    for (let i = 0; i < cap.n; i += STEP) {
      parts.push(Buffer.from(await evalv(`(() => { const a = window.__cap.subarray(${i}, ${i + STEP}); let s = ''; const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
        for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode.apply(null, u.subarray(k, k + 0x8000)); return btoa(s) })()`), 'base64'));
    }
    const pcm = Buffer.concat(parts);
    const hdr = Buffer.alloc(44);
    hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + pcm.length, 4); hdr.write('WAVE', 8); hdr.write('fmt ', 12); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20);
    hdr.writeUInt16LE(2, 22); hdr.writeUInt32LE(cap.sr, 24); hdr.writeUInt32LE(cap.sr * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(pcm.length, 40);
    const wav = path.join(out, 'live_capture.wav');
    writeFileSync(wav, Buffer.concat([hdr, pcm]));
    report.capture = { t0: cap.t0, seconds: cap.n / 2 / cap.sr, stats: cap.stats };
    console.log(`recorded ${(cap.n / 2 / cap.sr).toFixed(1)} s from ${cap.t0.toFixed(3)} s -> ${wav}`);
    if (args.export && args.cut && args.stem !== '0') {
      const stemDir = await evalv(`window.__rsSoundtrack.player.manifest && location.origin`);
      void stemDir;
      const man = await evalv(`window.__rsSoundtrack.player.stats().manifest`);
      const key = /soundtrack\/([0-9a-f]{20})\//.exec(man)?.[1];
      const dir = path.join(args.projectDir, 'cut.studio', 'soundtrack', key);
      const r = spawnSync(py, ['-m', 'studio.soundtrack', args.cut, 'x', dir, '--parity', args.export, '--capture', wav, '--t0', String(cap.t0), '--json'], { cwd: repo, encoding: 'utf8' });
      const line = (r.stdout || '').split(/\r?\n/).reverse().find((l) => l.includes('"result"'));
      report.parity = line ? JSON.parse(line) : { error: String(r.error ?? '') + (r.stderr || '').slice(-800) + (r.stdout || '').slice(-400) };
      console.log('live vs export:', JSON.stringify(report.parity));
    }

    // ---- 3. drift while playing (1x, 2x, after a seek, a loop)
    const drift = await evalv(`(async () => { const s = window.__rsSoundtrack; const p = s.player; const out = {};
      const watch = async (ms) => { const d = []; const md = []; const t = performance.now(); while (performance.now() - t < ms) { await new Promise(r => requestAnimationFrame(r)); const st = p.stats(); if (st.scheduledChunks) { d.push(Math.abs(st.lastDrift)); md.push(Math.abs(st.medianDrift)); } }
        md.sort((a, b) => a - b);
        d.sort((a, b) => a - b); return { n: d.length, median_ms: +(1000 * (d[d.length >> 1] ?? 0)).toFixed(1), p95_ms: +(1000 * (d[Math.floor(d.length * 0.95)] ?? 0)).toFixed(1), median_of_medians_ms: +(1000 * (md[md.length >> 1] ?? 0)).toFixed(1), p95_median_ms: +(1000 * (md[Math.floor(md.length * 0.95)] ?? 0)).toFixed(1) } };
      const r0 = p.stats().resyncs;
      s.playback.seek(${from + 2}); s.playback.play(1); await new Promise(r => setTimeout(r, 600)); out.x1 = await watch(3000);
      s.playback.seek(${from + 8}, true); await new Promise(r => setTimeout(r, 300)); out.after_seek = await watch(2000);
      s.playback.play(2); await new Promise(r => setTimeout(r, 400)); out.x2 = await watch(2500);
      s.playback.pause();
      s.playback.setLoop({ loop: true, loopIn: ${from + 1}, loopOut: ${from + 3} }); s.playback.seek(${from + 1}); s.playback.play(1); await new Promise(r => setTimeout(r, 300)); out.loop = await watch(4500);
      s.playback.pause(); s.playback.setLoop({ loop: false });
      out.resyncs = p.stats().resyncs - r0; out.stats = p.stats(); return out })()`);
    report.drift = drift;
    console.log('drift |sound - picture|:', JSON.stringify(drift));

    // ---- 4. an edit: move the first transition 1 s later; mute the Music bed
    const lat = await evalv(`(async () => { const s = window.__rsSoundtrack; const p = s.player; const out = {};
      const plan0 = window.__rsSoundtrack.events().slice();
      const t0 = performance.now(); const before = s.latency.history.length;
      s.edit((pl) => { const i = pl.effects.findIndex(c => (c.track || '').startsWith('transitions')); if (i < 0) return pl;
        const c = pl.effects[i]; const d = +(0.5 + Math.random()).toFixed(3); const n = { ...c, start: +c.start + d, end: +c.end + d }; if (c.at !== undefined) n.at = +c.at + d;
        const effects = pl.effects.slice(); effects[i] = n; return { ...pl, effects } }, 'move a transition');
      out.events_changed = JSON.stringify(plan0) !== JSON.stringify(s.events());
      out.instant_layer = p.stats().live; out.instant_ms = +(performance.now() - t0).toFixed(1);
      const t = performance.now(); while (s.latency.history.length === before && performance.now() - t < 180000) await new Promise(r => setTimeout(r, 50));
      out.stem = s.latency.history[s.latency.history.length - 1]; out.live_after_stem = p.stats().live;
      const m0 = performance.now(); s.edit((pl) => ({ ...pl, tracks: { ...(pl.tracks || {}), music: { ...((pl.tracks || {}).music || {}), mute: true } } }), 'mute music');
      out.music_mute_ms = +(performance.now() - m0).toFixed(1);
      const t2 = performance.now(); const b2 = s.latency.history.length; while (s.latency.history.length === b2 && performance.now() - t2 < 180000) await new Promise(r => setTimeout(r, 50));
      out.mute_stem = s.latency.history[s.latency.history.length - 1]; out.has_music_after = p.manifest.has_music;
      s.edit((pl) => { const tr = { ...(pl.tracks || {}) }; const m = { ...(tr.music || {}) }; delete m.mute; if (Object.keys(m).length) tr.music = m; else delete tr.music; return { ...pl, tracks: tr } }, 'unmute music');
      // back to the plan the check started from (three undo steps), saved
      s.undo(); s.undo(); s.undo(); await new Promise(r => setTimeout(r, 2500));
      return out })()`);
    report.edit = lat;
    console.log('edit latency:', JSON.stringify(lat));
    ws.close();
  } finally {
    killTree(browser);
    await sleep(800);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* files still held for a moment */
    }
  }
  writeFileSync(path.join(out, 'audio_check.json'), JSON.stringify(report, null, 1));
  console.log(`report: ${path.join(out, 'audio_check.json')}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
