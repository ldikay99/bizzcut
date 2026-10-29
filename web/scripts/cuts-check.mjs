// Browser check of footage edits (headless Chrome over CDP, no dependencies, Node 22+): after a razor cut, a head
// trim dragged with the mouse and a lift (Delete), the player must show the SAME footage at every other time as before
// (nothing moves), black where footage was removed - while the source plays live through the edited pieces and again
// once the re-cut is done - and the cut the exports are built from (cut.mp4 + its timeline, the raw cut voice) must
// match: picture = the source frame of that moment, sound = the source's sound there, gaps black and silent.
//
//   node scripts/cuts-check.mjs --base http://127.0.0.1:5351 --project <id> [--ripple] [--keep] [--timeout 900]
//   pnpm check:cuts -- --base ... --project ...
//
// --ripple trims with the ripple tool (B) instead: everything after the trim must then move by the trimmed length
// (the old, magnetic behaviour - shown as "moved"). Use a server of your own on a SCRATCH copy of a project: the check
// edits it (it restores the edl / words / plan at the end unless --keep). Needs ffmpeg on PATH. CHROME overrides the
// browser path. Prints a report; exit code 1 when a check fails.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']] : a), []));
const base = args.base ?? 'http://127.0.0.1:5351';
const project = args.project;
if (!project) {
  console.error('usage: node scripts/cuts-check.mjs --base <server url> --project <id> [--ripple] [--keep]');
  process.exit(2);
}
const RIPPLE = !!args.ripple;
const TIMEOUT = Number(args.timeout ?? 900) * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = process.env.CHROME ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const work = mkdtempSync(path.join(tmpdir(), 'rs-cuts-check-'));
const profile = path.join(work, 'profile');
const port = 9500 + Math.floor(Math.random() * 300);
const SIG = 24; // signatures: 24 x 24 grey
const fails = [];
const report = { project, ripple: RIPPLE, steps: [] };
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

// ---------- images and sound through ffmpeg ----------
/** grey SIG x SIG of an image file or of a video frame at t */
function signature(file, t = null) {
  const a = ['-v', 'error', ...(t !== null ? ['-ss', t.toFixed(4)] : []), '-i', file, '-frames:v', '1', '-vf', `scale=${SIG}:${SIG}:flags=area,format=gray`, '-f', 'rawvideo', '-'];
  const r = spawnSync('ffmpeg', a, { maxBuffer: 1 << 20 });
  if (r.status !== 0 || r.stdout.length < SIG * SIG) throw new Error(`ffmpeg: ${String(r.stderr).slice(-300)}`);
  return Uint8Array.from(r.stdout.subarray(0, SIG * SIG));
}
const diff = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
};
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
/** mono 8 kHz PCM of [t, t + d) */
function pcm(file, t, d) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', t.toFixed(4), '-t', d.toFixed(4), '-i', file, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 22 });
  if (r.status !== 0) throw new Error(`ffmpeg audio: ${String(r.stderr).slice(-300)}`);
  const b = r.stdout;
  const x = new Float32Array(b.length >> 1);
  for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(i * 2) / 32768;
  return x;
}
/** best normalised correlation of b against a within +-lag samples */
function xcorr(a, b, lag = 80) {
  let best = -1;
  let at = 0;
  const n = Math.min(a.length, b.length) - 2 * lag;
  for (let L = -lag; L <= lag; L++) {
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = lag; i < lag + n; i++) {
      const p = a[i];
      const q = b[i + L];
      ab += p * q;
      aa += p * p;
      bb += q * q;
    }
    const c = ab / Math.sqrt(aa * bb + 1e-12);
    if (c > best) {
      best = c;
      at = L;
    }
  }
  return { c: best, lagMs: (at / 8000) * 1000 };
}
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / Math.max(1, x.length));

// ---------- the browser ----------
async function main() {
  if (!exe) throw new Error('Chrome not found (set CHROME)');
  const info = await (await fetch(`${base}/api/projects/${encodeURIComponent(project)}`)).json();
  if (!info?.dir) throw new Error(`no project ${project} on ${base}`);
  const browser = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--headless=new', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
  let ws;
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
      } else if (m.method === 'Runtime.exceptionThrown') log('  [page error]', m.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? m.params.exceptionDetails?.text);
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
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
        await sleep(250);
      }
    };
    const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
    const click = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 });
      await mouse('mousePressed', x, y);
      await mouse('mouseReleased', x, y);
    };
    const drag = async (x0, y, x1) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y, buttons: 0 });
      await mouse('mousePressed', x0, y);
      const n = 12;
      for (let k = 1; k <= n; k++) {
        await mouse('mouseMoved', x0 + ((x1 - x0) * k) / n, y);
        await sleep(16);
      }
      await mouse('mouseReleased', x1, y);
    };
    const KEYS = { c: ['KeyC', 67], v: ['KeyV', 86], b: ['KeyB', 66], Delete: ['Delete', 46], Escape: ['Escape', 27] };
    const key = async (k) => {
      // keys go to the page, never into a field that has the focus
      await ev(`(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); return true })()`);
      const [code, vk] = KEYS[k];
      const text = k.length === 1 ? k : undefined;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
      if (args.verbose) log(`    key ${k}: tool ${await ev('window.__reel.useTool.getState().tool')}, selection ${JSON.stringify(await ev('window.__reel.useEditor.getState().selection'))}`);
    };

    // ---------- open the editor ----------
    await send('Page.navigate', { url: `${base}/?project=${encodeURIComponent(project)}&rscheck=1` });
    await waitFor(`!!window.__reel && !!window.__reel.getDoc().edl && window.__reel.useEditor.getState().projectId === ${JSON.stringify(project)}`, 120000, 'the project');
    await waitFor(`!!document.querySelector('[data-lane="video"] [data-piece]')`, 60000, 'the Video lane');
    await waitFor(`(() => { const v = window.__reel.playback.video; return !!v && v.readyState >= 2 })()`, 120000, 'the video');
    // nothing but the picture in the screenshots
    await ev(`(() => { const s = document.createElement('style'); s.textContent = '.stage-edit, .stage-badges, .cut-updating, .preview-approx, .preview-stats, .split-label, .player-error { display: none !important }'; document.head.appendChild(s); return true })()`);
    const recutIdle = `(() => { const s = window.__reel.useEditor.getState(); const busy = Object.values(s.jobs || {}).some((j) => j.kind === 'cut' && j.project === s.projectId && (j.state === 'queued' || j.state === 'running')); return !busy && !window.__reel.playback.st.mapped })()`;
    await waitFor(recutIdle, TIMEOUT, 'a current cut');
    await ev(`window.dispatchEvent(new Event('reel:zoom-fit')), true`);
    await sleep(800);

    const layout = () => ev(`(() => { const r = window.__reel; const fps = r.useEditor.getState().fps; return { fps, pieces: r.layoutEdl(r.getDoc().edl, fps) } })()`);
    const L0 = await layout();
    const fps = L0.fps;
    const dur0 = L0.pieces.at(-1).outEnd;
    /** source time shown at edit time t in a layout (null: a gap / past the end) */
    const srcAt = (P, t) => {
      for (const p of P) if (t >= p.outStart - 1e-6 && t < p.outEnd - 1e-6) return p.srcStart + (t - p.outStart);
      return null;
    };
    // the piece to cut: around 40 % of the edit, at least 4 s long, with two pieces after it
    let k = L0.pieces.findIndex((p, i) => p.outStart >= dur0 * 0.35 && p.outEnd - p.outStart >= 4 && i + 2 < L0.pieces.length && L0.pieces[i + 2].outEnd - L0.pieces[i + 2].outStart >= 1);
    if (k < 0) k = L0.pieces.findIndex((p, i) => p.outEnd - p.outStart >= 4 && i + 2 < L0.pieces.length);
    if (k < 0) throw new Error('no piece of 4 s with two pieces after it');
    const pk = L0.pieces[k];
    log(`project ${project}: ${L0.pieces.length} pieces, ${dur0.toFixed(2)} s at ${fps} fps; cutting piece ${k} (${pk.outStart.toFixed(2)}-${pk.outEnd.toFixed(2)} s on the timeline, file ${pk.srcStart.toFixed(2)}-${pk.srcEnd.toFixed(2)} s)`);

    // sample times: the middle and both ends of every piece near the edit, and a few across the whole edit
    const frameT = (t) => Math.round(t * fps) / fps + 0.5 / fps;
    const samples = new Set();
    for (const [i, p] of L0.pieces.entries()) {
      const near = i >= k - 1 && i <= k + 3;
      if (!near && i % Math.max(1, Math.floor(L0.pieces.length / 6)) !== 0) continue;
      const len = p.outEnd - p.outStart;
      for (const f of near ? [0.1, 0.3, 0.5, 0.7, 0.9] : [0.5]) if (len * f > 0.15 && len * (1 - f) > 0.15) samples.add(frameT(p.outStart + len * f));
    }
    const S = [...samples].sort((a, b) => a - b).filter((_, i, all) => !args.quick || i % Math.ceil(all.length / 4) === 0);

    const stageClip = async () => ev(`(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 } })()`);
    let shot = 0;
    const capture = async (t) => {
      await ev(`(async () => { const pb = window.__reel.playback; if (pb.playing) pb.pause(); pb.seek(${t}); return true })()`);
      await waitFor(`(() => { const v = window.__reel.playback.video; return !!v && !v.seeking && v.readyState >= 2 })()`, 20000, 'the seek');
      // the live preview drew this frame with everything it needs (media clip frames, matte, fonts)
      const t0 = Date.now();
      for (;;) {
        await sleep(150);
        const d = await ev(`window.__reel.preview().then((d) => ({ t: d.t, pending: d.pending, age: performance.now() - d.at }))`);
        if (Math.abs(d.t - t) < 1 / fps && !d.pending.filter((w) => w !== 'font').length) break;
        if (Date.now() - t0 > 15000) {
          log(`    (frame ${t.toFixed(3)} still waits for ${JSON.stringify(d.pending)} at ${d.t})`);
          break;
        }
      }
      await sleep(250);
      const clip = await stageClip();
      const r = await send('Page.captureScreenshot', { format: 'png', clip });
      const f = path.join(work, `s${++shot}.png`);
      writeFileSync(f, Buffer.from(r.data, 'base64'));
      return signature(f);
    };
    const mode = () => ev(`window.__reel.playback.st.mapped ? 'live source' : 'cut.mp4'`);
    // the baseline: the whole set captured again until two passes agree - the live preview's face track, grade, fonts and
    // captions arrive a few seconds after the video (a frame without its effects is not the edit)
    await sleep(6000);
    let before = new Map();
    for (let pass = 0; pass < 6; pass++) {
      const now = new Map();
      for (const t of S) now.set(t, await capture(t));
      const worst = before.size ? Math.max(...S.map((t) => diff(now.get(t), before.get(t)))) : Infinity;
      before = now;
      if (worst < 1.5) break;
      await sleep(3000);
    }
    log(`  ${S.length} sample times captured from ${await mode()}`);

    /** compare the player now with before: every unchanged moment must look the same, removed ones black */
    const compare = async (label, L) => {
      const m = await mode();
      if (args.verbose) log(`    player: ${JSON.stringify(await ev(`(() => { const pb = window.__reel.playback; const ui = window.__reel.usePlayerUi.getState(); return { mapped: pb.st.mapped, src: pb.video && pb.video.getAttribute('src'), failed: ui.sourceFailed || null } })()`))}`);
      if (args.verbose) log(`    edl now: ${JSON.stringify(await ev(`window.__reel.getDoc().edl.segments.slice(${Math.max(0, k - 1)}, ${k + 5})`))}; jobs: ${JSON.stringify(await ev(`Object.values(window.__reel.useEditor.getState().jobs || {}).filter((j) => j.kind === 'cut').map((j) => j.state)`))}`);
      let same = 0;
      let moved = 0;
      let black = 0;
      const rows = [];
      for (const t of S) {
        const was = srcAt(L0.pieces, t);
        const now = srcAt(L.pieces, t);
        if (now === null && t >= L.pieces.at(-1).outEnd - 1e-6) {
          rows.push({ t, kind: 'past the end' });
          continue;
        }
        const sig = await capture(t);
        if (now === null) {
          const lum = mean(sig);
          // a clip of a video / overlay row over the gap (B-roll, a media clip) still shows there, like in an NLE
          const cover = await ev(`(() => { const c = window.__reel.getDoc().plan.effects.find((c) => c.enabled !== false && c.start <= ${t} && ${t} < c.end && /^(overlay|video-)/.test(String(c.track))); return c ? c.fx + ' ' + c.id : null })()`);
          if (cover) {
            rows.push({ t, kind: 'gap, covered', by: cover, lum: +lum.toFixed(1) });
            continue;
          }
          if (args.verbose) log(`    gap ${t.toFixed(3)}: ${JSON.stringify(await ev(`(() => { const pb = window.__reel.playback; const c = document.querySelector('.preview-host canvas'); return { time: pb.time, mapped: pb.st.mapped, gapAt: pb.map ? pb.map.gapAt(${t}) : null, gap: pb.gap, vt: pb.video && pb.video.currentTime, canvas: c ? getComputedStyle(c).visibility + ' ' + getComputedStyle(c.parentElement).visibility : 'none', still: !!document.querySelector('img.still') } })()`))}`);
          if (lum > 28) fail(`${label}: ${t.toFixed(3)} s is a gap but the picture is not black (mean ${lum.toFixed(1)})`);
          else black++;
          rows.push({ t, kind: 'gap', lum: +lum.toFixed(1) });
          continue;
        }
        const d = diff(sig, before.get(t));
        if (Math.abs(now - was) > 0.5 / fps) {
          moved++;
          rows.push({ t, kind: 'moved', from: was, to: now, d: +d.toFixed(1) });
          if (!RIPPLE) fail(`${label}: at ${t.toFixed(3)} s the edit now shows file ${now.toFixed(3)} s instead of ${was.toFixed(3)} s (moved)`);
          continue;
        }
        if (d > 7) fail(`${label}: at ${t.toFixed(3)} s the picture changed (diff ${d.toFixed(1)}) although it is the same footage (file ${now.toFixed(3)} s) - ${m}`);
        else same++;
        rows.push({ t, kind: 'same', d: +d.toFixed(1) });
      }
      const maxD = Math.max(0, ...rows.filter((r) => r.kind === 'same').map((r) => r.d));
      if (RIPPLE && moved) log(`  [${label}] ${moved} sampled moments now show other footage (the ripple moved them by the trimmed length)`);
      log(`  [${label}] player = ${m}: ${same} same footage (max diff ${maxD.toFixed(1)}/255), ${black} black gap, ${moved} moved`);
      report.steps.push({ label, mode: m, same, black, moved, maxDiff: maxD, rows });
    };
    const modelCheck = (label, L, removed) => {
      let bad = 0;
      for (const t of S) {
        const was = srcAt(L0.pieces, t);
        const now = srcAt(L.pieces, t);
        const inRemoved = removed.some(([a, b]) => t >= a - 1e-6 && t < b - 1e-6);
        if (inRemoved ? now !== null : RIPPLE ? false : Math.abs((now ?? -1) - was) > 0.5 / fps) bad++;
      }
      if (bad) fail(`${label}: ${bad} sample(s) of the model do not show what they showed before`);
    };
    const pieceRect = async (i) => {
      const r = await ev(`(() => { const e = document.querySelector('[data-lane="video"] [data-piece="${i}"]'); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`);
      if (r && args.verbose) log(`    piece ${i} at x ${r.x.toFixed(0)}-${(r.x + r.w).toFixed(0)}, y ${r.y.toFixed(0)}: ${await hit(r.x + r.w / 2, r.y + r.h / 2)}`);
      return r;
    };
    const hit = (x, y) => ev(`(() => { const e = document.elementFromPoint(${x}, ${y}); if (!e) return 'nothing'; const p = e.closest('[data-piece]'); return e.tagName + '.' + String(e.className).slice(0, 40) + (p ? ' in piece ' + p.dataset.piece : '') })()`);
    const xOf = async (i, t, P) => {
      const r = await pieceRect(i);
      if (!r) throw new Error(`piece ${i} is not on screen`);
      return r.x + ((t - P[i].outStart) / (P[i].outEnd - P[i].outStart)) * r.w;
    };

    // ---------- 1. razor (C) on piece k ----------
    log('step 1: razor cut (C) with the mouse');
    await key('Escape');
    await key('c');
    const tc = pk.outStart + (pk.outEnd - pk.outStart) * 0.45;
    const r1 = await pieceRect(k);
    await click(await xOf(k, tc, L0.pieces), r1.y + r1.h / 2);
    await key('v');
    await sleep(500);
    const L1 = await layout();
    if (L1.pieces.length !== L0.pieces.length + 1) fail(`razor: expected ${L0.pieces.length + 1} pieces, got ${L1.pieces.length}`);
    const cutAt = L1.pieces[k].outEnd;
    log(`  cut at ${cutAt.toFixed(3)} s`);
    modelCheck('razor', L1, []);
    await compare('after the razor cut', L1);

    // ---------- 2. head trim of the second half, dragged with the mouse ----------
    log(`step 2: head trim of piece ${k + 1} dragged with the mouse (${RIPPLE ? 'ripple tool B' : 'selection tool V'})`);
    if (RIPPLE) await key('b');
    const p2 = L1.pieces[k + 1];
    const r2 = await pieceRect(k + 1);
    const pps = r2.w / (p2.outEnd - p2.outStart);
    const want = Math.min(1.5, (p2.outEnd - p2.outStart) * 0.4);
    await drag(r2.x + 3, r2.y + r2.h / 2, r2.x + 3 + want * pps);
    await key('v');
    await sleep(500);
    const L2 = await layout();
    const q2 = L2.pieces[k + 1];
    const trimmed = q2.srcStart - p2.srcStart;
    log(`  trimmed ${trimmed.toFixed(3)} s off its head: now file ${q2.srcStart.toFixed(3)}-${q2.srcEnd.toFixed(3)} s at ${q2.outStart.toFixed(3)}-${q2.outEnd.toFixed(3)} s on the timeline (gap before it ${q2.gapBefore.toFixed(3)} s)`);
    if (trimmed < 1 / fps) fail('trim: the drag trimmed nothing');
    if (!RIPPLE && Math.abs(q2.outEnd - p2.outEnd) > 1e-3) fail(`trim: the end of the trimmed piece moved from ${p2.outEnd} to ${q2.outEnd} s`);
    if (RIPPLE && Math.abs(L2.pieces.at(-1).outEnd - (L1.pieces.at(-1).outEnd - trimmed)) > 2 / fps) fail('ripple trim: the edit did not get shorter by the trimmed length');
    modelCheck('trim', L2, RIPPLE ? [] : [[p2.outStart, p2.outStart + trimmed]]);
    await compare(RIPPLE ? 'after the ripple trim' : 'after the head trim', L2);

    // ---------- 3. lift (Delete) of piece k + 2 ----------
    const L2b = await layout();
    const liftI = k + 2;
    const pl = L2b.pieces[liftI];
    log(`step 3: lift (click + Delete) of piece ${liftI} (${pl.outStart.toFixed(2)}-${pl.outEnd.toFixed(2)} s)`);
    const r3 = await pieceRect(liftI);
    await click(r3.x + r3.w / 2, r3.y + r3.h / 2);
    await sleep(200);
    await key('Delete');
    await sleep(500);
    const L3 = await layout();
    if (L3.pieces.length !== L2b.pieces.length - 1) fail('lift: the piece is still there');
    if (!RIPPLE && Math.abs(L3.pieces.at(-1).outEnd - L2b.pieces.at(-1).outEnd) > 1e-3 && liftI < L2b.pieces.length - 1) fail('lift: the edit changed length (something moved)');
    const removed = RIPPLE ? [] : [[p2.outStart, p2.outStart + trimmed], [pl.outStart, pl.outEnd]];
    modelCheck('lift', L3, removed);
    await compare('after the lift', L3);

    // ---------- 4. play across the gap (live) ----------
    const gap = RIPPLE ? null : [pl.outStart, pl.outEnd];
    const playAcross = async (label) => {
      if (!gap) return;
      const from = Math.max(0, gap[0] - 1.0);
      const until = gap[1] + 1.0;
      await ev(`(async () => { const pb = window.__reel.playback; pb.seek(${from}); await new Promise((r) => setTimeout(r, 600)); pb.play(1); return true })()`);
      const seen = [];
      const t0 = Date.now();
      while (Date.now() - t0 < (until - from) * 1000 + 4000) {
        const clip = await stageClip();
        // the picture is from somewhere between the clock before and after the screenshot
        const t0 = await ev('window.__reel.playback.time');
        const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip });
        const t = await ev('window.__reel.playback.time');
        const f = path.join(work, `p${++shot}.jpg`);
        writeFileSync(f, Buffer.from(r.data, 'base64'));
        seen.push({ t0, t, lum: mean(signature(f)) });
        if (t >= until) break;
      }
      await ev('window.__reel.playback.pause(), true');
      const covers = await ev(`window.__reel.getDoc().plan.effects.filter((c) => c.enabled !== false && /^(overlay|video-)/.test(String(c.track))).map((c) => [c.start, c.end])`);
      const covered = (t) => covers.some(([a, b]) => t >= a - 0.1 && t < b + 0.1);
      const inGap = seen.filter((s) => s.t0 > gap[0] + 0.1 && s.t < gap[1] - 0.1 && !covered(s.t0) && !covered(s.t));
      const lit = inGap.filter((s) => s.lum > 28);
      const after = seen.filter((s) => s.t0 > gap[1] + 0.3);
      const back = after.filter((s) => s.lum > 28);
      const mono = seen.every((s, i) => i === 0 || s.t >= seen[i - 1].t - 1e-3);
      log(`  [${label}] played ${from.toFixed(2)} -> ${seen.at(-1)?.t.toFixed(2)} s: ${inGap.length} frames in the gap (${lit.length} not black), ${after.length} after it (${back.length} with picture), clock ${mono ? 'monotonic' : 'JUMPED'}`);
      if (!seen.some((s) => s.t > gap[0] + 0.15 && s.t < gap[1] - 0.15)) fail(`${label}: the clock never was inside the gap ${gap[0].toFixed(2)}-${gap[1].toFixed(2)} s (it skipped it?)`);
      if (lit.length) fail(`${label}: ${lit.length} frame(s) in the gap were not black`);
      if (after.length && !back.length) fail(`${label}: no picture after the gap`);
      if (!mono) fail(`${label}: the clock went backwards while playing`);
      report.steps.push({ label, played: seen.map((s) => [+s.t.toFixed(3), +s.lum.toFixed(1)]) });
    };
    await playAcross(`play across the gap (${await mode()})`);

    // ---------- 5. after the re-cut ----------
    log('step 5: waiting for the re-cut');
    const tw = Date.now();
    await sleep(1500);
    await waitFor(recutIdle, TIMEOUT, 'the re-cut');
    await waitFor(`(() => { const v = window.__reel.playback.video; return !!v && v.readyState >= 2 })()`, 60000, 'the new cut');
    await sleep(1500);
    log(`  re-cut done after ${((Date.now() - tw) / 1000).toFixed(0)} s`);
    const L5 = await layout();
    await compare('after the re-cut (cut.mp4)', L5);
    await playAcross('play across the gap (cut.mp4)');

    // ---------- 6. the cut the exports use: cut.mp4 / cut.timeline.json / cut.voice.flac against the source ----------
    log('step 6: cut.mp4 and the cut voice against the source file');
    const tl = JSON.parse(readFileSync(path.join(info.dir, 'cut.timeline.json'), 'utf8'));
    const tlOk = tl.segments.length === L5.pieces.length && tl.segments.every((s, i) => Math.abs(s.out_start - L5.pieces[i].outStart) < 1e-3 && Math.abs(s.src_start - L5.pieces[i].srcStart) < 1e-3 && Math.abs(s.out_end - L5.pieces[i].outEnd) < 1e-3);
    if (!tlOk) fail('cut.timeline.json is not the edited layout');
    const cut = path.join(info.dir, 'cut.mp4');
    const voice = path.join(info.dir, 'cut.voice.flac');
    let pics = 0;
    let worst = 0;
    let sounds = 0;
    let worstC = 1;
    const shift = 0.5;
    for (const t of S) {
      if (t >= L5.pieces.at(-1).outEnd - 1 / fps) continue;
      const src = srcAt(L5.pieces, t);
      // ffmpeg -ss gives the first frame at or after the time: ask for the start of the frame the sample is in
      const tf = Math.floor(t * fps + 1e-6) / fps - 1e-4;
      const c = signature(cut, tf);
      if (src === null) {
        if (mean(c) > 28) fail(`cut.mp4 at ${t.toFixed(3)} s (a gap) is not black`);
        if (existsSync(voice)) {
          const a = pcm(voice, t - 0.1, 0.2);
          if (rms(a) > 3e-3) fail(`cut voice at ${t.toFixed(3)} s (a gap) is not silent (rms ${rms(a).toFixed(4)})`);
        }
        continue;
      }
      const sf = src - (t - tf);
      const sgt = signature(info.source, sf);
      const d = diff(c, sgt);
      const dShift = diff(c, signature(info.source, sf + shift));
      worst = Math.max(worst, d);
      pics++;
      if (d > 8 && d >= dShift) fail(`cut.mp4 at ${t.toFixed(3)} s does not show file ${src.toFixed(3)} s (diff ${d.toFixed(1)}, ${shift} s later ${dShift.toFixed(1)})`);
      // the sound: 0.4 s around t, away from the joins (crossfades)
      const P = L5.pieces.find((p) => t >= p.outStart && t < p.outEnd);
      if (existsSync(voice) && P && t - P.outStart > 0.3 && P.outEnd - t > 0.5) {
        const a = pcm(voice, t - 0.01, 0.42);
        const b = pcm(info.source, src - 0.01, 0.42);
        if (rms(b) > 0.003) {
          const { c: cc, lagMs } = xcorr(b, a);
          sounds++;
          worstC = Math.min(worstC, cc);
          if (cc < 0.5) fail(`cut voice at ${t.toFixed(3)} s does not sound like file ${src.toFixed(3)} s (correlation ${cc.toFixed(2)}, lag ${lagMs.toFixed(1)} ms)`);
        }
      }
    }
    log(`  cut.timeline.json ${tlOk ? 'is' : 'is NOT'} the edited layout; ${pics} frames match the source (worst diff ${worst.toFixed(1)}/255); ${sounds} sound windows match (worst correlation ${worstC.toFixed(2)})`);
    report.cut = { timeline: tlOk, frames: pics, worstDiff: worst, sounds, worstCorrelation: worstC };
  } finally {
    // put the project back as it was (unless --keep)
    if (!args.keep) {
      try {
        const opts = (body) => ({ method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const id = encodeURIComponent(project);
        const info = await (await fetch(`${base}/api/projects/${id}`)).json();
        const orig = JSON.parse(readFileSync(path.join(work, 'orig.json'), 'utf8'));
        if (JSON.stringify(info.plan) !== JSON.stringify(orig.plan)) await fetch(`${base}/api/projects/${id}/plan`, opts(orig.plan));
        await fetch(`${base}/api/projects/${id}/edl`, opts(orig.edl));
        if (orig.words) await fetch(`${base}/api/projects/${id}/words`, opts(orig.words));
        log('project restored (edl, words, plan; a re-cut runs in the background)');
      } catch (e) {
        log(`could not restore the project: ${e.message}`);
      }
    }
    try {
      ws?.close();
    } catch {
      /* closed */
    }
    killTree(browser);
  }
}

// the original edl / words / plan, for the restore
const keepOriginal = async () => {
  const info = await (await fetch(`${base}/api/projects/${encodeURIComponent(project)}`)).json();
  writeFileSync(
    path.join(work, 'orig.json'),
    JSON.stringify({
      plan: info.plan,
      edl: JSON.parse(readFileSync(path.join(info.dir, 'edl.json'), 'utf8')),
      words: existsSync(path.join(info.dir, 'words_out.json')) ? JSON.parse(readFileSync(path.join(info.dir, 'words_out.json'), 'utf8')) : null,
    }),
  );
};

keepOriginal()
  .then(main)
  .then(
    () => {
      writeFileSync(path.join(work, 'report.json'), JSON.stringify(report, null, 1));
      log(fails.length ? `\n${fails.length} check(s) FAILED (report: ${path.join(work, 'report.json')})` : '\nall footage checks passed');
      setTimeout(() => {
        try {
          if (!fails.length) rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
        } catch {
          /* Chrome's helpers may still hold the profile for a moment: it is a temp folder */
        }
        process.exit(fails.length ? 1 : 0);
      }, 800);
    },
    (e) => {
      console.error(`error: ${e.stack ?? e}`);
      setTimeout(() => process.exit(1), 800);
    },
  );
