#!/usr/bin/env node
// Stacking check (docs/CONTRACT.md "Rows"): two overlapping boxes on two rows, rendered by the engine (still) and drawn
// live (parity page), once with each row on top. The colour where they overlap must be the top row's in both, and
// engine and live must agree; swapping the rows must swap the colour.
//
//   node web/src/preview/parity/stack.mjs --project <id> [--url http://127.0.0.1:5274] [--out <dir>] [--t 2]
// Needs the editor's dev server (vite) with its API behind it. The project's plan is replaced for the check and put
// back afterwards (both as normal saved revisions of that project). Exit code 1 when a check fails.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : '1']);
    return acc;
  }, []),
);
const base = args.url ?? 'http://127.0.0.1:5274';
const project = args.project;
if (!project) {
  console.error('usage: stack.mjs --project <id> [--url ...] [--out dir] [--t 2]');
  process.exit(2);
}
const outDir = args.out ?? mkdtempSync(path.join(os.tmpdir(), 'rs-stack-'));
mkdirSync(outDir, { recursive: true });
const here = path.dirname(fileURLToPath(import.meta.url));
const T = Number(args.t ?? 2);
const RED = [224, 32, 32];
const BLUE = [32, 64, 224];
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
/** a solid box: the text is drawn in the box colour, so the whole box is one colour */
const box = (id, track, colour, x, y) => ({
  id, track, fx: 'text', start: T - 1.5, end: T + 1.5, enabled: true, text: 'STACK ROWS', anim: 'none', out: 'none', pos: 'custom', x, y,
  size: 0.1, bg: 'box', bg_color: hex(colour), bg_opacity: 1, color: hex(colour), sfx: 'off',
});
const OVERLAP = [0.5, 0.325];
const ONLY_A = [0.1, 0.285];
const ONLY_B = [0.9, 0.365];

async function api(method, url, body) {
  const r = await fetch(`${base}${url}`, { method, headers: body ? { 'Content-Type': 'application/json', 'X-Reel-Source': 'parity' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${await r.text()}`);
  return r.json();
}

const dist = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

async function runCase(name, plan) {
  await api('PUT', `/api/projects/${encodeURIComponent(project)}/plan`, plan);
  const dir = path.join(outDir, name);
  const probe = [OVERLAP, ONLY_A, ONLY_B].map((p) => p.join(',')).join(';');
  const r = spawnSync(process.execPath, [path.join(here, 'run.mjs'), '--project', project, '--url', base, '--t', String(T), '--probe', probe, '--out', dir], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${name}: the parity page failed`);
  const rep = JSON.parse(readFileSync(path.join(dir, 'report.json'), 'utf8'));
  if (rep.error) throw new Error(`${name}: ${rep.error}`);
  const s = rep.results[0];
  if (!s?.probes) throw new Error(`${name}: no sample`);
  return { dir, sample: s };
}

async function main() {
  const proj = await api('GET', `/api/projects/${encodeURIComponent(project)}`);
  const original = proj.plan;
  // only the two boxes (no grade lane, no camera move): the base video and the plan grade stay
  const plain = { ...original, tracks: undefined, effects: [] };
  const cases = [
    { name: 'text-2-on-top', top: BLUE, plan: { ...plain, tracks: { 'text-2': { kind: 'text', name: 'Text 2', order: 1 } } } },
    { name: 'text-2-below', top: RED, plan: { ...plain, tracks: { 'text-2': { kind: 'text', name: 'Text 2', order: -1 } } } },
  ];
  let ok = true;
  const lines = [];
  try {
    for (const c of cases) {
      // the red box on the original Text row, the blue one on Text 2; plan order is the same in both cases
      c.plan.effects = [box('stk_red', 'text', RED, 0.45, 0.3), box('stk_blue', 'text-2', BLUE, 0.55, 0.33)];
      const { dir, sample } = await runCase(c.name, c.plan);
      const [ov, a, b] = sample.probes;
      const checks = [
        [`engine shows the top row where they overlap`, dist(ov.engine, c.top) < 60],
        [`live shows the top row where they overlap`, dist(ov.live, c.top) < 60],
        [`engine and live agree where they overlap`, dist(ov.engine, ov.live) < 40],
        [`both boxes are drawn (red alone, blue alone)`, dist(a.engine, RED) < 60 && dist(b.engine, BLUE) < 60 && dist(a.live, RED) < 60 && dist(b.live, BLUE) < 60],
        [`engine and live match inside the effects (MAD ${sample.fpMad.toFixed(1)})`, sample.fpMad < 18],
      ];
      lines.push(`${c.name}: overlap engine ${ov.engine} live ${ov.live} (want ${c.top}); ${dir}`);
      for (const [what, pass] of checks) {
        lines.push(`  ${pass ? 'ok  ' : 'FAIL'} ${what}`);
        if (!pass) ok = false;
      }
    }
  } finally {
    await api('PUT', `/api/projects/${encodeURIComponent(project)}/plan`, original);
  }
  console.log(`\n${lines.join('\n')}\n\n${ok ? 'stacking: engine == live, higher row on top' : 'stacking check FAILED'}`);
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
