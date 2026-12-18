#!/usr/bin/env node
// Parity sweep over the whole catalog: every effect as a bare clip (what the editor adds: no params, captions on the
// project's words, transitions cut at the middle), laid out one after another on a project's cut in batches. The
// engine renders each batch's sample frames once (`render --still`, cached under <project>/renders/sweep/<hash>/),
// then run.mjs captures the live compositor at the same frames and compares.
//
//   node web/src/preview/parity/sweep.mjs --project <id> [--url http://127.0.0.1:5274] [--only orbit,refs]
//        [--python <exe>] [--repo <reel-studio root>] [--out <dir>] [--no-live] [--no-engine] [--browser <exe>] [--plan]
//        [--clips <variants.json>] [--angle swiftshader] [--media-root <MEDIA_ROOTS dir>]
// --plan samples the project's own plan instead (every clip with its real params).
// Writes <out>/sweep.md + sweep.json (per effect: MAD over the frame and inside the effect's footprint) and the
// engine | live | difference images of every sample under <out>/<batch>/.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']);
    return acc;
  }, []),
);
const base = args.url ?? 'http://127.0.0.1:5274';
const project = args.project;
if (!project) {
  console.error('usage: sweep.mjs --project <id> [--url ...] [--only a,b] [--python exe] [--out dir] [--no-live] [--no-engine]');
  process.exit(2);
}
const repo = path.resolve(args.repo ?? path.join(here, '../../../..'));
const python =
  args.python ??
  [path.join(repo, '.venv/Scripts/python.exe'), path.join(repo, '.venv/bin/python')].find((p) => existsSync(p)) ??
  'python';
const outDir = args.out ?? mkdtempSync(path.join(os.tmpdir(), 'rs-sweep-'));
mkdirSync(outDir, { recursive: true });
const only = args.only ? new Set(args.only.split(',')) : null;

async function get(url) {
  const r = await fetch(base + url);
  if (!r.ok) throw new Error(`GET ${url}: ${r.status}`);
  return r.json();
}

function run(cmd, argv, opts = {}) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
      if (opts.echo) process.stdout.write(d);
    });
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => (code === 0 ? res(out) : rej(new Error(`${path.basename(cmd)} exited ${code}\n${out.slice(-3000)}`))));
  });
}

const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** the clip the editor adds for an effect at `start` (state/actions addEffect: no params, transitions cut mid-clip) */
function bareClip(spec, start, words) {
  const d = Math.max(0.3, Number(spec.default_duration ?? 3));
  const c = { id: `sw_${spec.name}`, track: spec.track, fx: spec.name, start: r4(start), end: r4(start + d), enabled: true };
  if (spec.params.some((p) => p.key === 'at')) c.at = String(r4(start + d / 2));
  if (spec.name === 'captions') c.words = words;
  return c;
}

/** sample frames of a clip: early in the intro, the middle and late (transitions: before, at and after the cut) */
function sampleFrames(c, fps) {
  const d = c.end - c.start;
  const lts = c.track === 'transitions' ? [d * 0.3, d * 0.5 - 0.5 / fps, d * 0.72] : [Math.min(0.3, d * 0.2), d * 0.5, d * 0.85];
  return [...new Set(lts.map((lt) => Math.floor((c.start + lt) * fps)))].filter((f) => f / fps >= c.start && f / fps < c.end);
}

async function main() {
  const proj = await get(`/api/projects/${encodeURIComponent(project)}`);
  const cat = await get('/api/catalog');
  const fps = proj.timeline?.fps ?? 30;
  const dur = proj.timeline?.duration ?? 0;
  // a server that shows media paths as `media:/...` (MEDIA_ROOTS): --media-root <dir> maps them back to the disk
  const real = (p) => (args['media-root'] && /^media:\//.test(p) ? path.join(args['media-root'], p.slice('media:/'.length)) : p);
  const folder = real(proj.paths.folder);
  const cut = real(proj.paths.cut);
  if (/^media:\//.test(folder)) throw new Error('the server hides its media paths: pass --media-root <its MEDIA_ROOTS folder>');
  const meta = Object.fromEntries(Object.entries(proj.plan).filter(([k]) => k !== 'effects'));
  // every catalog effect in catalog order, packed into batches as long as the cut (fixed layout: --only reuses the
  // engine stills of a full sweep)
  const batches = [];
  let cur = null;
  // --plan: the project's own plan as one batch (real params, overlapping clips), sampled the same way
  if (args.plan) batches.push({ clips: proj.plan.effects.filter((c) => c.enabled !== false && c.track !== 'grade' && c.track !== 'audio'), real: proj.plan.effects });
  else {
    // --clips <file.json>: [{ fx, ...params, dur? }] variants laid out the same way (named by fx + their index)
    const specs = new Map(cat.effects.map((s) => [s.name, s]));
    const list = args.clips ? JSON.parse(readFileSync(args.clips, 'utf8')).map((c, k) => ({ spec: specs.get(c.fx), extra: c, k })) : cat.effects.map((spec) => ({ spec, extra: null }));
    for (const { spec, extra, k } of list) {
      const d = Math.max(0.3, Number(extra?.dur ?? spec.default_duration ?? 3));
      if (!cur || cur.t + d > dur - 0.4) batches.push((cur = { t: 0.3, clips: [] }));
      const c = bareClip({ ...spec, default_duration: d }, cur.t, proj.paths.words_out);
      if (extra) {
        const { dur: _d, ...params } = extra;
        Object.assign(c, params, { id: `sw_${spec.name}_${k}`, fx: `${spec.name}`, _label: `${spec.name}#${k}` });
      }
      cur.clips.push(c);
      cur.t += d + 0.35;
    }
  }
  const rows = [];
  for (const [bi, b] of batches.entries()) {
    const want = b.clips.filter((c) => !only || only.has(c.fx) || only.has(c._label));
    if (!want.length) continue;
    const plan = { ...meta, effects: b.real ?? b.clips };
    const hash = createHash('sha1').update(JSON.stringify(plan)).digest('hex').slice(0, 10);
    const dir = path.join(folder, 'renders', 'sweep', hash);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan, null, 1));
    writeFileSync(path.join(dir, 'clips.json'), JSON.stringify(plan.effects));
    const frames = b.clips.flatMap((c) => sampleFrames(c, fps).map((f) => ({ f, fx: c._label ?? c.fx, track: c.track })));
    const sel = frames.filter((s) => want.some((c) => (c._label ?? c.fx) === s.fx));
    const missing = sel.filter((s) => !existsSync(path.join(dir, `s_${(s.f / fps).toFixed(2)}.png`)));
    if (missing.length && !args['no-engine']) {
      // the engine names stills <stem>_<t>.png only when there are several
      const ts = missing.map((s) => (s.f / fps).toFixed(4));
      if (ts.length === 1) ts.push((frames.find((s) => s.f !== missing[0].f).f / fps).toFixed(4));
      const t0 = Date.now();
      console.log(`batch ${bi} (${hash}): engine, ${ts.length} stills`);
      await run(python, ['-m', 'studio.render', cut, path.join(dir, 'plan.json'), path.join(dir, 's.png'), '--still', ts.join(',')], { cwd: repo });
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    if (args['no-live']) continue;
    const bdir = path.join(outDir, `b${bi}_${hash}`);
    const rel = `/media/${encodeURIComponent(project)}/renders/sweep/${hash}`;
    const argv = [path.join(here, 'run.mjs'), '--project', project, '--url', base, '--fxurl', `${rel}/clips.json`, '--stills', `${rel}/s`,
      '--t', sel.map((s) => ((s.f + 0.2) / fps).toFixed(4)).join(','), '--out', bdir];
    if (args.browser) argv.push('--browser', args.browser);
    if (args.angle) argv.push('--angle', args.angle);
    if (args.png) argv.push('--png');
    console.log(`batch ${bi}: live, ${sel.length} frames (${want.map((c) => c.fx).join(', ')})`);
    try {
      await run(process.execPath, argv);
    } catch (e) {
      console.error(String(e.message).slice(0, 2000));
    }
    const rep = existsSync(path.join(bdir, 'report.json')) ? JSON.parse(readFileSync(path.join(bdir, 'report.json'), 'utf8')) : { results: [] };
    if (rep.error) console.error(`  page error: ${rep.error.slice(0, 500)}`);
    for (const s of sel) {
      const r = rep.results.find((x) => x.frame === s.f);
      rows.push({ fx: s.fx, track: s.track, frame: s.f, batch: path.basename(bdir), live: r ? r.clips.find((c) => (c.label ?? c.fx) === s.fx)?.live ?? null : null, mad: r?.mad ?? null, fpMad: r?.fpMad ?? null, fpArea: r?.fpArea ?? null, fpBad: r?.fpBad ?? null });
    }
  }
  if (args['no-live']) return;
  const by = new Map();
  for (const r of rows) {
    const e = by.get(r.fx) ?? { fx: r.fx, track: r.track, live: r.live, n: 0, mad: 0, fpMad: 0, fpArea: 0, worst: 0, frames: [] };
    if (r.mad !== null) {
      e.n++;
      e.mad += r.mad;
      e.fpMad += r.fpMad;
      e.fpArea += r.fpArea;
      e.worst = Math.max(e.worst, r.fpArea > 0.002 ? r.fpMad : r.mad);
    }
    e.frames.push(r.frame);
    by.set(r.fx, e);
  }
  const list = [...by.values()].map((e) => ({ ...e, mad: e.n ? e.mad / e.n : null, fpMad: e.n ? e.fpMad / e.n : null, fpArea: e.n ? e.fpArea / e.n : null }));
  writeFileSync(path.join(outDir, 'sweep.json'), JSON.stringify({ project, rows, effects: list }, null, 1));
  const f1 = (x) => (x === null || x === undefined ? '-' : x.toFixed(1));
  const md = [`# Parity sweep - ${project}`, '', '| effect | lane | exact | samples | MAD | MAD in effect | effect area | worst sample |', '|---|---|---|---|---|---|---|---|'];
  for (const e of list) md.push(`| ${e.fx} | ${e.track} | ${e.live === null ? '?' : e.live ? 'yes' : 'approx/no'} | ${e.n} | ${f1(e.mad)} | ${f1(e.fpMad)} | ${e.fpArea === null ? '-' : (e.fpArea * 100).toFixed(1) + '%'} | ${f1(e.worst)} |`);
  writeFileSync(path.join(outDir, 'sweep.md'), md.join('\n') + '\n');
  console.log(md.join('\n'));
  console.log(`\nsweep: ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
