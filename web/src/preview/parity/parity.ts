// Parity test: for sample times of a real plan, render the engine's still (POST /api/projects/:id/still) and the
// live compositor's frame at full engine size, and report how much they differ - overall and inside the effects'
// footprint (pixels where the engine frame differs from the plain graded camera frame).
//
//   /src/preview/parity/index.html?project=<id>[&t=1.2,3.4][&n=24]      parity run
//   /src/preview/parity/index.html?project=<id>&bench=9,17               playback benchmark over 9 s .. 17 s
// Results: window.__parity = { done, results, images, gpu, bench } (read by run.mjs).
import type { Clip, Plan, Word } from '../../api/types';
import type { Preview } from '../api';
import { createPreview } from '../api';
import { renderList } from '../anim';

interface SampleResult {
  t: number;
  frame: number;
  clips: { id: string; fx: string; label?: string; live: boolean }[];
  mad: number;
  psnr: number;
  fpArea: number;
  fpMad: number;
  fpBad: number;
  /** mean difference outside the effects (base video + grade) */
  bgMad: number;
  liveMs: number;
  stillMs: number;
}

const qs = new URLSearchParams(location.search);
const id = qs.get('project') ?? '';
const status = document.getElementById('status')!;
const out = document.getElementById('out')!;
const state: { done: boolean; results: SampleResult[]; images: Record<string, string>; gpu: string; bench: unknown; error?: string } = { done: false, results: [], images: {}, gpu: '', bench: null };
(window as unknown as { __parity: typeof state }).__parity = state;

function log(s: string) {
  status.textContent = s;
}

async function json<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

function media(file: string | null | undefined): string | null {
  if (!file) return null;
  if (/^(https?:|\/)/.test(file)) return file;
  return `/media/${encodeURIComponent(id)}/${file.split('/').map(encodeURIComponent).join('/')}`;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  return img;
}

function pixels(src: CanvasImageSource, w: number, h: number): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

/** sample times: a settled moment of every clip, the middle of each transition, a plain frame */
function autoTimes(plan: Plan, fps: number, dur: number, n: number): number[] {
  const ts: number[] = [];
  for (const c of renderList(plan)) {
    if (c.track === 'grade') continue;
    const d = c.end - c.start;
    if (c.track === 'transitions') {
      const at = c.at !== undefined && c.at !== '' ? Number(c.at) : (c.start + c.end) / 2;
      ts.push(at - 1.5 / fps);
    } else if (c.track === 'camera') ts.push(c.start + d * 0.5);
    else ts.push(c.start + Math.min(1.1, Math.max(0.45, d * 0.45)));
  }
  ts.push(Math.min(dur - 0.5, 0.5));
  const frames = [...new Set(ts.filter((t) => t >= 0 && t < dur - 0.05).map((t) => Math.floor(t * fps)))].sort((a, b) => a - b);
  while (frames.length > n) frames.splice(Math.floor(frames.length / 2) % frames.length, 1);
  return frames.map((f) => (f + 0.2) / fps);
}

function heat(d: number): [number, number, number] {
  const x = Math.min(1, d / 80);
  return [Math.round(255 * Math.min(1, x * 2)), Math.round(255 * Math.max(0, x * 2 - 1)), 40];
}

async function main() {
  if (!id) throw new Error('add ?project=<id>');
  const proj = await json<{ plan: Plan; words: Word[]; media: Record<string, string | null>; paths?: Record<string, string>; timeline?: { fps: number; duration: number } }>('GET', `/api/projects/${encodeURIComponent(id)}`);
  // fx=<json list>: replace the plan's clips (debugging single effects against engine renders of the same list)
  if (qs.get('fx')) proj.plan = { ...proj.plan, effects: (JSON.parse(qs.get('fx')!) as Clip[]).map((c, i) => ({ ...c, id: c.id ?? `dbg${i}`, enabled: c.enabled ?? true })) };
  const fps = proj.timeline?.fps ?? 30;
  const dur = proj.timeline?.duration ?? 0;
  const cutUrl = media(proj.media.cut);
  const canvas = document.getElementById('live') as HTMLCanvasElement;
  const pv: Preview = createPreview(canvas);
  const glc = document.createElement('canvas').getContext('webgl2');
  const dbg = glc?.getExtension('WEBGL_debug_renderer_info');
  state.gpu = dbg && glc ? String(glc.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  pv.setInputs({ projectId: id, plan: proj.plan, catalog: new Map(), words: proj.words ?? [], fps, duration: dur, cutUrl, baseVideo: null, playing: false, wordsPath: proj.paths?.words_out ?? null });
  pv.resize(1080, 1920, 1);

  const bench = qs.get('bench');
  if (bench) {
    state.bench = await runBench(pv, bench.split(',').map(Number), cutUrl!, fps);
    state.done = true;
    log('bench done');
    return;
  }

  const n = Number(qs.get('n') ?? 24);
  const times = qs.get('t') ? qs.get('t')!.split(',').map((x) => (Math.floor(Number(x) * fps) + 0.2) / fps) : autoTimes(proj.plan, fps, dur, n);
  const table = document.createElement('table');
  table.innerHTML = '<tr><th>t</th><th>clips</th><th>MAD</th><th>PSNR</th><th>effect area</th><th>MAD in effects</th><th>&gt;40 in effects</th><th>MAD outside</th></tr>';
  out.appendChild(table);
  const row = document.createElement('div');
  row.className = 'row';
  out.appendChild(row);
  for (const [k, t] of times.entries()) {
    const frame = Math.floor(t * fps + 0.002);
    const te = frame / fps;
    const active = renderList(proj.plan).filter((c) => c.start <= te && te < c.end);
    log(`${k + 1}/${times.length}  t=${t.toFixed(2)}  live`);
    const t0 = performance.now();
    // only=none: base video + plan grade only; only=grade: + the grade lane (isolating colour differences)
    const onlyQ = qs.get('only');
    const live = await pv.capture(t, onlyQ ? { only: (c: Clip) => onlyQ === 'grade' && c.track === 'grade' } : {});
    if (qs.has('png')) state.images[`live_f${String(frame).padStart(5, '0')}`] = live.toDataURL('image/png');
    const liveMs = performance.now() - t0;
    const base = await pv.capture(t, { only: (c: Clip) => c.track === 'grade' || c.track === 'camera' });
    log(`${k + 1}/${times.length}  t=${t.toFixed(2)}  engine still`);
    const t1 = performance.now();
    // nostill=1: compare against the last still the server rendered for this time (debugging the live side)
    const st = qs.has('nostill')
      ? { url: `/media/${encodeURIComponent(id)}/renders/still_${Number(t.toFixed(3)).toFixed(2)}.png` }
      : await json<{ url: string }>('POST', `/api/projects/${encodeURIComponent(id)}/still`, { t: Number(t.toFixed(3)) });
    const still = await loadImage(st.url);
    const stillMs = performance.now() - t1;
    const W = live.width;
    const H = live.height;
    const a = pixels(still, W, H);
    const b = pixels(live, W, H);
    const c0 = pixels(base, W, H);
    let sum = 0;
    let se = 0;
    let fpArea = 0;
    let fpSum = 0;
    let fpBad = 0;
    let bgSum = 0;
    const dv = document.createElement('canvas');
    dv.width = W;
    dv.height = H;
    const dg = dv.getContext('2d')!;
    const di = dg.createImageData(W, H);
    for (let i = 0; i < a.length; i += 4) {
      const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
      sum += d;
      se += ((a[i] - b[i]) ** 2 + (a[i + 1] - b[i + 1]) ** 2 + (a[i + 2] - b[i + 2]) ** 2) / 3;
      const fe = (Math.abs(a[i] - c0[i]) + Math.abs(a[i + 1] - c0[i + 1]) + Math.abs(a[i + 2] - c0[i + 2])) / 3;
      const inFp = fe > 16;
      if (inFp) {
        fpArea++;
        fpSum += d;
        if (d > 40) fpBad++;
      } else bgSum += d;
      const [r, g, bb] = heat(d);
      di.data[i] = inFp ? r : r * 0.5;
      di.data[i + 1] = inFp ? g : g * 0.5;
      di.data[i + 2] = inFp ? bb : 10;
      di.data[i + 3] = 255;
    }
    dg.putImageData(di, 0, 0);
    const px = a.length / 4;
    const mse = se / px;
    const res: SampleResult = {
      t,
      frame,
      clips: active.map((c) => ({ id: c.id, fx: c.fx, label: c._label, live: pv.canDraw(c) })),
      mad: sum / px,
      psnr: mse > 0 ? 10 * Math.log10((255 * 255) / mse) : 99,
      fpArea: fpArea / px,
      fpMad: fpArea ? fpSum / fpArea : 0,
      fpBad: fpArea ? fpBad / fpArea : 0,
      bgMad: px - fpArea ? bgSum / (px - fpArea) : 0,
      liveMs,
      stillMs,
    };
    state.results.push(res);
    // engine | live | difference, side by side at 1/2 size
    const sb = document.createElement('canvas');
    sb.width = Math.round((W * 3) / 2);
    sb.height = Math.round(H / 2);
    const sg = sb.getContext('2d')!;
    sg.drawImage(still, 0, 0, W / 2, H / 2);
    sg.drawImage(live, W / 2, 0, W / 2, H / 2);
    sg.drawImage(dv, W, 0, W / 2, H / 2);
    const url = sb.toDataURL('image/jpeg', 0.86);
    state.images[`f${String(frame).padStart(5, '0')}`] = url;
    const tr = document.createElement('tr');
    const cls = res.fpMad > 18 ? 'bad' : 'ok';
    tr.innerHTML = `<td>${t.toFixed(2)}</td><td>${res.clips.map((c) => `${c.fx}${c.live ? '' : '*'}`).join(', ')}</td><td>${res.mad.toFixed(1)}</td><td>${res.psnr.toFixed(1)}</td><td>${(res.fpArea * 100).toFixed(1)}%</td><td class="${cls}">${res.fpMad.toFixed(1)}</td><td>${(res.fpBad * 100).toFixed(1)}%</td><td>${res.bgMad.toFixed(1)}</td>`;
    table.appendChild(tr);
    const fig = document.createElement('figure');
    fig.innerHTML = `<img src="${url}" alt="engine, live, difference"><figcaption>t=${t.toFixed(2)}  engine | live | difference</figcaption>`;
    row.appendChild(fig);
  }
  state.done = true;
  log(`done: ${state.results.length} frames on ${state.gpu}  (* = drawn by the engine only)`);
}

/** play the cut from a to b with the compositor drawing every presented frame */
async function runBench(pv: Preview, [a, b]: number[], cutUrl: string, fps: number) {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.crossOrigin = 'anonymous';
  v.src = cutUrl;
  document.body.appendChild(v);
  v.style.cssText = 'position:fixed;left:-2000px;width:4px;height:4px';
  await new Promise((r) => (v.onloadeddata = r));
  const canvas = document.getElementById('live') as HTMLCanvasElement;
  canvas.style.cssText = `position:static;width:${Number(qs.get('w') ?? 405)}px;height:auto`;
  const cssW = Number(qs.get('w') ?? 405);
  // warm-up on the compositor's own video: load fonts / matte / helper videos of the range
  for (let t = a; t < b; t += 0.5) await pv.capture(t, { timeoutMs: 6000 });
  pv.setInputs({ baseVideo: v });
  pv.resize(cssW, Math.round((cssW * 16) / 9), 1);
  v.currentTime = a;
  await new Promise((r) => (v.onseeked = r));
  pv.setInputs({ playing: true, rate: 1 });
  const ms: number[] = [];
  let drawn = 0;
  let presented0 = -1;
  let presented = 0;
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const t0 = performance.now();
  const cb = (_now: number, md: VideoFrameCallbackMetadata) => {
    if (presented0 < 0) presented0 = md.presentedFrames;
    presented = md.presentedFrames - presented0;
    const s = performance.now();
    pv.drawFrame(md.mediaTime);
    ms.push(performance.now() - s);
    drawn++;
    if (md.mediaTime >= b) {
      resolve();
      return;
    }
    v.requestVideoFrameCallback(cb);
  };
  v.requestVideoFrameCallback(cb);
  await v.play();
  await done;
  v.pause();
  const secs = (performance.now() - t0) / 1000;
  ms.sort((x, y) => x - y);
  return {
    range: [a, b],
    seconds: secs,
    drawn,
    presented,
    fps: drawn / secs,
    expected: fps,
    msMedian: ms[Math.floor(ms.length / 2)],
    msP95: ms[Math.floor(ms.length * 0.95)],
    size: [canvas.width, canvas.height],
  };
}

main().catch((e) => {
  state.error = String(e?.stack ?? e);
  state.done = true;
  log(`error: ${e}`);
});
