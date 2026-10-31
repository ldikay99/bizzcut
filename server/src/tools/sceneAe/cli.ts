// Owner-only tool: a built scene (HTML + GSAP, docs/SCENES.md) -> an editable After Effects project script.
//
//   pnpm exec tsx src/tools/sceneAe/cli.ts <scene.html> --out <folder> [--fps 30] [--frames 6] [--fonts <dir>] [--no-check]
//
// Writes <folder>/build.jsx (run it in After Effects: File > Scripts > Run Script File...), <folder>/assets/ (pictures
// and painted parts), scene_ae.json (the sampled data) and report.json; then checks the result: build.jsx runs
// against a stand-in of the After Effects scripting DOM and the rebuilt layers are drawn and compared with the scene's
// own frames (SSIM, check/compare.png). Not exposed over MCP or REST: the export carries the look and motion of a
// scene in an editable form, so it stays an internal tool until a client-facing version is designed (docs/AI.md).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkExport } from './check.js';
import { exportScene } from './export.js';
import { writeJsx } from './jsx.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

function arg(argv: string[], k: string): string | undefined {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : undefined;
}

export async function run(argv: string[]) {
  const file = argv.find((a) => a.endsWith('.html'));
  const out = arg(argv, '--out');
  if (!file || !out) {
    console.log('usage: cli.ts <scene.html> --out <folder> [--fps 30] [--frames 6] [--fonts <dir>] [--no-check]');
    return 2;
  }
  const fontsDir = arg(argv, '--fonts') ?? path.join(REPO, 'vendor', 'fonts');
  const T0 = Date.now();
  const ex = await exportScene({ file: path.resolve(file), out: path.resolve(out), fontsDir, fps: arg(argv, '--fps') ? Number(arg(argv, '--fps')) : undefined, log: (s) => console.log(s) });
  const tExport = Date.now() - T0;
  await fs.writeFile(path.join(out, 'build.jsx'), writeJsx(ex), 'utf8');
  const report: Record<string, unknown> = { scene: ex.name, size: [ex.w, ex.h], fps: ex.fps, frames: ex.frames, stats: ex.stats, fonts: ex.fonts, warnings: ex.warnings, export_ms: tExport };
  console.log(`export: ${ex.comps.length} compositions, ${ex.stats.layers} layers, ${ex.stats.keys} transform keys, ${ex.stats.pictures} pictures, ${(tExport / 1000).toFixed(1)} s`);
  if (!argv.includes('--no-check')) {
    const n = Math.max(2, Number(arg(argv, '--frames') ?? 6));
    const times = Array.from({ length: n }, (_, i) => Math.round(((i + 0.5) * ex.duration * 100) / n) / 100);
    const chk = await checkExport({ file: path.resolve(file), out: path.resolve(out), fontsDir, times, log: (s) => console.log(s) });
    report.check = chk;
    console.log(`check (stand-in DOM, drawn in Chrome): mean SSIM ${chk.mean_ssim}, lowest ${chk.min_ssim}; ${chk.layers} layers, ${chk.keys} keys, ${chk.source_text_keys} Source Text keys; sheet ${chk.sheet}`);
  }
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('scene-ae:', e instanceof Error ? e.message : e); process.exit(1); });
}
