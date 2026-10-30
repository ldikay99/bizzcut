// Every effect of the catalog drawn by the live compositor in a real browser (driven by allfx.mjs).
//
//   /src/preview/parity/allfx.html?project=<id>[&only=orbit,refs][&at=12][&bench=1][&w=405][&dpr=1.5][&sync=1]
//
// Each effect is the clip the editor adds (no params; captions on the project's words, transitions cut mid-clip),
// alone on the cut from `at`, captured at three moments of its window. Per effect it reports: exact / approximate /
// not drawn live, exceptions (console errors, shader compile / link errors, page errors), fallbacks (the compositor
// gave the clip up), frames that never finished loading (an asset or a NotReady that never resolves) and frames where
// it drew nothing. bench=1 then plays each effect's window at player size and records the draw time per frame.
// Results: window.__allfx = { done, gpu, results, baseline, error }.
import type { Clip, EffectSpec, Plan, Word } from '../../api/types';
import { createPreview } from '../api';
import type { BenchResult } from './bench';
import { runBench } from './bench';

export interface FxResult {
  fx: string;
  track: string;
  /** exact: drawn live and faithful; approx: drawn live, flagged approximate; none: not drawn live (fallback) */
  status: 'exact' | 'approx' | 'none';
  errors: string[];
  fallback: boolean;
  /** what a capture was still waiting for when it timed out */
  stuck: string[];
  /** mean difference from the plain frame at each sample (0: the effect drew nothing) */
  drawn: number[];
  captureMs: number[];
  bench?: BenchResult;
}

const qs = new URLSearchParams(location.search);
const id = qs.get('project') ?? '';
const status = document.getElementById('status')!;
const out = document.getElementById('out')!;
const state: { done: boolean; gpu: string; results: FxResult[]; baseline: BenchResult | null; error?: string } = { done: false, gpu: '', results: [], baseline: null };
(window as unknown as { __allfx: typeof state }).__allfx = state;

let current: FxResult | null = null;
const note = (s: string) => {
  if (current) current.errors.push(s.slice(0, 600));
};
const origError = console.error.bind(console);
const origWarn = console.warn.bind(console);
const fmt = (a: unknown[]) => a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack ?? ''}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
console.error = (...a: unknown[]) => {
  note(fmt(a));
  origError(...a);
};
let stuck: string[] | null = null;
console.warn = (...a: unknown[]) => {
  // compositor.capture: 'capture: timed out waiting for', [pending...]
  if (typeof a[0] === 'string' && a[0].startsWith('capture: timed out')) stuck = (a[1] as string[]) ?? ['?'];
  origWarn(...a);
};
window.addEventListener('error', (e) => note(`page error: ${e.message}`));
window.addEventListener('unhandledrejection', (e) => note(`unhandled rejection: ${String(e.reason?.stack ?? e.reason)}`));

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`GET ${url}: ${r.status}`);
  return (await r.json()) as T;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** the clip the editor adds (state/actions addEffect: no params, transitions cut mid-clip) */
export function bareClip(spec: EffectSpec, start: number, words: string | null): Clip {
  const d = Math.max(0.3, Number(spec.default_duration ?? 3));
  const c: Clip = { id: `fx_${spec.name}`, track: spec.track, fx: spec.name, start: r4(start), end: r4(start + d), enabled: true };
  if (spec.params.some((p) => p.key === 'at')) c.at = String(r4(start + d / 2));
  if (spec.name === 'captions' && words) c.words = words;
  return c;
}

/** mean absolute difference of two canvases at 1/4 size */
function mad(a: HTMLCanvasElement, b: HTMLCanvasElement): number {
  const w = Math.max(1, Math.round(a.width / 4));
  const h = Math.max(1, Math.round(a.height / 4));
  const px = (c: HTMLCanvasElement) => {
    const s = document.createElement('canvas');
    s.width = w;
    s.height = h;
    const g = s.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(c, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  };
  const p = px(a);
  const q = px(b);
  let sum = 0;
  for (let i = 0; i < p.length; i += 4) sum += (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3;
  return sum / (w * h);
}

function row(r: FxResult) {
  const tr = document.createElement('tr');
  const bad = r.errors.length || r.fallback || r.stuck.length;
  const b = r.bench;
  tr.innerHTML =
    `<td>${r.fx}</td><td>${r.track}</td><td class="${r.status === 'exact' ? 'ok' : r.status === 'approx' ? 'warn' : 'bad'}">${r.status}</td>` +
    `<td class="${bad ? 'bad' : 'ok'}">${bad ? 'FAIL' : 'ok'}</td><td>${r.drawn.map((x) => x.toFixed(1)).join(' / ')}</td>` +
    `<td>${b ? `${b.msMedian.toFixed(1)} / ${b.msP95.toFixed(1)}${b.syncMedian !== undefined ? ` (gpu ${b.syncMedian.toFixed(1)} / ${b.syncP95!.toFixed(1)})` : ''} @${b.renderW}px` : ''}</td>` +
    `<td>${[...r.errors, ...r.stuck.map((s) => `stuck: ${s}`)].map((s) => s.replace(/</g, '&lt;').split('\n')[0]).join('<br>')}</td>`;
  return tr;
}

async function main() {
  if (!id) throw new Error('add ?project=<id>');
  const proj = await json<{ plan: Plan; words: Word[]; media: Record<string, string | null>; paths?: Record<string, string>; timeline?: { fps: number; duration: number } }>(`/api/projects/${encodeURIComponent(id)}`);
  const cat = await json<{ effects: EffectSpec[] }>('/api/catalog');
  const fps = proj.timeline?.fps ?? 30;
  const dur = proj.timeline?.duration ?? 0;
  const cutUrl = proj.media.cut_master ?? proj.media.cut ?? null;
  if (!cutUrl) throw new Error('the project has no cut');
  const canvas = document.getElementById('live') as HTMLCanvasElement;
  const pv = createPreview(canvas);
  const glc = document.createElement('canvas').getContext('webgl2');
  const dbg = glc?.getExtension('WEBGL_debug_renderer_info');
  state.gpu = dbg && glc ? String(glc.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  if (pv.backend !== 'webgl2') throw new Error(`no WebGL2 (${pv.backend})`);
  const meta = { ...proj.plan, effects: [] as Clip[] };
  pv.setInputs({ projectId: id, plan: meta, catalog: new Map(cat.effects.map((e) => [e.name, e])), words: proj.words ?? [], fps, duration: dur, cutUrl, baseVideo: null, playing: false, wordsPath: proj.paths?.words_out ?? null });
  pv.resize(1080, 1920, 1);
  for (let k = 0; k < 600 && !pv.size; k++) await new Promise((r) => setTimeout(r, 200));
  let cur: Clip | null = null;
  pv.on('coverage', (e) => {
    if (current && cur && e.fallback.includes(cur.id)) current.fallback = true;
  });
  pv.on('error', (e) => note(`preview error: ${e.message}`));

  const only = qs.get('only') ? new Set(qs.get('only')!.split(',')) : null;
  const specs = cat.effects.filter((e) => !only || only.has(e.name));
  const longest = Math.max(...specs.map((e) => Number(e.default_duration ?? 3)));
  const at = Math.max(0, Math.min(Number(qs.get('at') ?? dur * 0.33), dur - longest - 0.3));
  const bench = qs.has('bench');
  const cssW = Number(qs.get('w') ?? 405);
  const dpr = Number(qs.get('dpr') ?? 1.5);
  const sync = qs.has('sync');
  const table = document.createElement('table');
  table.innerHTML = '<tr><th>effect</th><th>lane</th><th>live</th><th>check</th><th>drawn (MAD vs plain)</th><th>draw ms median / p95</th><th>problems</th></tr>';
  out.appendChild(table);
  if (bench) {
    status.textContent = 'baseline (no effects)';
    state.baseline = await runBench(pv, canvas, [at, at + 3], cutUrl, fps, { cssW, dpr, sync });
    pv.resize(1080, 1920, 1);
  }
  for (const [k, spec] of specs.entries()) {
    status.textContent = `${k + 1}/${specs.length} ${spec.name}`;
    const c = bareClip(spec, at, proj.paths?.words_out ?? null);
    cur = c;
    const r: FxResult = { fx: spec.name, track: spec.track, status: 'none', errors: [], fallback: false, stuck: [], drawn: [], captureMs: [] };
    current = r;
    pv.setInputs({ plan: { ...meta, effects: [c] } });
    r.status = pv.canDraw(c) ? 'exact' : 'approx';
    const d = c.end - c.start;
    const lts = c.track === 'transitions' ? [d * 0.3, d * 0.5 - 0.5 / fps, d * 0.72] : [Math.min(0.3, d * 0.2), d * 0.5, d * 0.85];
    for (const lt of lts) {
      const t = (Math.floor((c.start + lt) * fps) + 0.2) / fps;
      stuck = null;
      const t0 = performance.now();
      try {
        const live = await pv.capture(t, { timeoutMs: 15000 });
        r.captureMs.push(performance.now() - t0);
        if (stuck) r.stuck.push(`t=${t.toFixed(2)}: ${(stuck as string[]).join(', ')}`);
        const plain = await pv.capture(t, { only: () => false, timeoutMs: 15000 });
        r.drawn.push(mad(live, plain));
      } catch (e) {
        note(`capture: ${String((e as Error)?.stack ?? e)}`);
      }
    }
    // not ported / unsupported options: every frame of it is a fallback (coverage reports it)
    if (r.fallback && !r.errors.length && r.status === 'approx') r.status = 'none';
    if (bench && !r.errors.length && !r.fallback) {
      status.textContent = `${k + 1}/${specs.length} ${spec.name}: playback`;
      try {
        r.bench = await runBench(pv, canvas, [c.start, Math.min(c.end, c.start + 4)], cutUrl, fps, { cssW, dpr, sync });
      } catch (e) {
        note(`bench: ${String(e)}`);
      }
      pv.resize(1080, 1920, 1);
    }
    current = null;
    state.results.push(r);
    table.appendChild(row(r));
  }
  cur = null;
  pv.setInputs({ plan: meta });
  const fails = state.results.filter((r) => r.errors.length || r.fallback || r.stuck.length).length;
  status.textContent = `done: ${state.results.length} effects, ${fails} failing, on ${state.gpu}`;
  state.done = true;
}

main().catch((e) => {
  state.error = String(e?.stack ?? e);
  state.done = true;
  status.textContent = `error: ${e}`;
});
