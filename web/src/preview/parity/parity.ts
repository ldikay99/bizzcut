// Parity test: for sample times of a real plan, render the engine's still (POST /api/projects/:id/still) and the
// live compositor's frame at full engine size, and report how much they differ - overall and inside the effects'
// footprint (pixels where the engine frame differs from the plain graded camera frame).
//
//   /src/preview/parity/index.html?project=<id>[&t=1.2,3.4][&n=24]      parity run
//   /src/preview/parity/index.html?project=<id>&bench=9,17[&sync=1]      playback benchmark over 9 s .. 17 s
//   ...&probe=0.5,0.32;0.3,0.3                                            colours of engine and live at those points
//                                                                          (fractions of the frame, 5x5 px mean)
// Results: window.__parity = { done, results, images, gpu, bench } (read by run.mjs).
import type { Clip, Plan, Word } from '../../api/types';
import type { Preview } from '../api';
import { createPreview } from '../api';
import { renderList, rowKind } from '../anim';
import { runBench } from './bench';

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
  /** probe=x,y;...: the mean colour around each point in the engine still and the live frame */
  probes?: { x: number; y: number; engine: number[]; live: number[] }[];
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
    const kind = rowKind(c.track);
    if (kind === 'grade') continue;
    const d = c.end - c.start;
    if (kind === 'transitions') {
      const at = c.at !== undefined && c.at !== '' ? Number(c.at) : (c.start + c.end) / 2;
      ts.push(at - 1.5 / fps);
    } else if (kind === 'camera') ts.push(c.start + d * 0.5);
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
  // fx=<json list> / fxurl=<url of a json list>: replace the plan's clips (single effects against engine renders of
  // the same list, e.g. the batches of sweep.mjs)
  const fxList = qs.get('fx') ? (JSON.parse(qs.get('fx')!) as Clip[]) : qs.get('fxurl') ? await json<Clip[]>('GET', qs.get('fxurl')!) : null;
  if (fxList) proj.plan = { ...proj.plan, effects: fxList.map((c, i) => ({ ...c, id: c.id ?? `dbg${i}`, enabled: c.enabled ?? true })) };
  const fps = proj.timeline?.fps ?? 30;
  const dur = proj.timeline?.duration ?? 0;
  const cutUrl = media(proj.media.cut_master ?? proj.media.cut);
  const canvas = document.getElementById('live') as HTMLCanvasElement;
  const pv: Preview = createPreview(canvas);
  const glc = document.createElement('canvas').getContext('webgl2');
  const dbg = glc?.getExtension('WEBGL_debug_renderer_info');
  state.gpu = dbg && glc ? String(glc.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  pv.setInputs({ projectId: id, plan: proj.plan, catalog: new Map(), words: proj.words ?? [], fps, duration: dur, cutUrl, baseVideo: null, playing: false, wordsPath: proj.paths?.words_out ?? null });
  pv.resize(1080, 1920, 1);
  // the preview meta (face track, grade, matte index) can take a while on a busy server: wait for it once
  for (let k = 0; k < 600 && !pv.size; k++) await new Promise((r) => setTimeout(r, 200));

  const bench = qs.get('bench');
  if (bench) {
    state.bench = await runBench(pv, canvas, bench.split(',').map(Number), cutUrl!, fps, { cssW: Number(qs.get('w') ?? 405), sync: qs.has('sync') });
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
    // a busy machine can take a while to seek and load: a frame captured before it is ready is not a parity result
    const live = await pv.capture(t, { timeoutMs: 60000, ...(onlyQ ? { only: (c: Clip) => onlyQ === 'grade' && rowKind(c.track) === 'grade' } : {}) });
    if (qs.has('png')) state.images[`live_f${String(frame).padStart(5, '0')}`] = live.toDataURL('image/png');
    const liveMs = performance.now() - t0;
    const base = await pv.capture(t, { timeoutMs: 60000, only: (c: Clip) => rowKind(c.track) === 'grade' || rowKind(c.track) === 'camera' });
    log(`${k + 1}/${times.length}  t=${t.toFixed(2)}  engine still`);
    const t1 = performance.now();
    // nostill=1: compare against the last still the server rendered for this time (debugging the live side);
    // stills=<prefix>: against `render --still` output named <prefix>_<frame / fps>.png (sweep.mjs batches)
    const st = qs.get('stills')
      ? { url: `${qs.get('stills')}_${(frame / fps).toFixed(2)}.png` }
      : qs.has('nostill')
        ? { url: `/media/${encodeURIComponent(id)}/renders/still_${Number(t.toFixed(3)).toFixed(2)}.png` }
        : await json<{ url: string }>('POST', `/api/projects/${encodeURIComponent(id)}/still`, { t: Number(t.toFixed(3)) });
    let still: HTMLImageElement;
    try {
      still = await loadImage(st.url);
    } catch (e) {
      console.warn(`no engine still for t=${t.toFixed(2)}: ${e}`);
      continue;
    }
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
    const probe = qs.get('probe');
    if (probe) {
      const mean = (px: Uint8ClampedArray, x: number, y: number) => {
        const cx = Math.round(x * (W - 1));
        const cy = Math.round(y * (H - 1));
        const acc = [0, 0, 0];
        let n = 0;
        for (let yy = Math.max(0, cy - 2); yy <= Math.min(H - 1, cy + 2); yy++)
          for (let xx = Math.max(0, cx - 2); xx <= Math.min(W - 1, cx + 2); xx++) {
            const i = (yy * W + xx) * 4;
            for (let k = 0; k < 3; k++) acc[k] += px[i + k];
            n++;
          }
        return acc.map((v) => Math.round(v / n));
      };
      res.probes = probe.split(';').map((pt) => {
        const [x, y] = pt.split(',').map(Number);
        return { x, y, engine: mean(a, x, y), live: mean(b, x, y) };
      });
    }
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

main().catch((e) => {
  state.error = String(e?.stack ?? e);
  state.done = true;
  log(`error: ${e}`);
});
