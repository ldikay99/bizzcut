// Assets for the editor's live preview compositor (web/src/preview). Everything is produced by the engine
// (`python -m studio.preview_assets ...`), cached on disk and served as plain files:
//   GET /api/projects/:id/preview/meta?look=<grade>     face track, shots, matte chunk list, base-grade LUTs (JSON)
//   GET /api/projects/:id/preview/matte/:chunk?w=288    one 90-frame person-matte atlas (grayscale PNG, 10 x 9 frames)
//   GET /api/projects/:id/preview/file?path=<abs>       a media file the plan references (clip cards, B-roll, LUTs)
//   GET /api/preview/fonts/:kind                         static instances of the engine fonts (TTF)
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import type { ProjectRef } from '../types.js';
import { HttpError } from '../types.js';
import { isInside, statOrNull } from '../util/fsx.js';
import { sendFile } from './media.js';

const FONT_KINDS = new Set(['bold', 'serif', 'mono', 'hand', 'ui', 'uim', 'uib', 'anton', 'mont', 'monts', 'montb', 'didone', 'didoneb', 'didonei']);
const LOOKS = new Set(['creator', 'cinematic', 'natural', 'none']);
const CHUNK = 90;

/** one engine run per key at a time; later callers wait for the running one */
const inflight = new Map<string, Promise<unknown>>();
function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const cur = inflight.get(key) as Promise<T> | undefined;
  if (cur) return cur;
  const p = fn().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** `python -m studio.preview_assets <args> --json` (own module: the `studio` dispatcher only knows its fixed commands). */
function runAssets(studio: Studio, args: string[]): Promise<{ ok: boolean; error: string | null; result: Record<string, unknown> }> {
  return new Promise((resolve) => {
    const child = spawn(studio.cfg.python, ['-m', 'studio.preview_assets', ...args, '--json'], {
      cwd: studio.cfg.repoRoot,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', RS_JSON: '1' },
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-4000)));
    child.on('error', (e) => resolve({ ok: false, error: e.message, result: {} }));
    child.on('close', (code) => {
      let result: Record<string, unknown> = {};
      let error: string | null = null;
      for (const line of out.split(/\r?\n/)) {
        try {
          const ev = JSON.parse(line) as Record<string, unknown>;
          if (ev.event === 'result') result = ev;
          if (ev.event === 'error') error = String(ev.msg ?? 'engine error');
        } catch {
          /* not a JSON line */
        }
      }
      resolve({ ok: code === 0 && !error, error: error ?? (code === 0 ? null : err.trim().split('\n').pop() ?? `exit ${code}`), result });
    });
  });
}

async function mtime(p: string): Promise<number> {
  return (await statOrNull(p))?.mtimeMs ?? 0;
}

/** Newest mtime of the track folders (a new chunk or a re-track changes them). */
async function trackStamp(work: string): Promise<number> {
  let m = 0;
  try {
    for (const d of await fs.readdir(work)) {
      if (!d.startsWith('track_')) continue;
      const dir = path.join(work, d);
      m = Math.max(m, await mtime(dir), await mtime(path.join(dir, 'meta.json')));
    }
  } catch {
    /* no work dir yet */
  }
  return m;
}

function cutOf(ref: ProjectRef) {
  const cut = path.join(ref.dir, 'cut.mp4');
  const work = path.join(ref.dir, 'cut.studio');
  return { cut, work, cache: path.join(work, 'preview') };
}

/** Every path-like value the plan references (media params: "a.mp4@3|b.png|folder"). */
function planPaths(plan: unknown): string[] {
  const out: string[] = [];
  const effects = (plan && typeof plan === 'object' && Array.isArray((plan as { effects?: unknown }).effects) ? (plan as { effects: unknown[] }).effects : []) as Record<string, unknown>[];
  for (const c of effects) {
    for (const [k, v] of Object.entries(c ?? {})) {
      if (k.startsWith('_') || typeof v !== 'string' || !v) continue;
      for (const part of v.split('|')) {
        const p = part.trim().replace(/@-?\d+(\.\d+)?$/, '');
        if (p && /[\\/]/.test(p)) out.push(path.resolve(p));
      }
    }
  }
  return out;
}

export function registerPreview(app: FastifyInstance, studio: Studio): void {
  const P = (req: FastifyRequest) => req.params as Record<string, string>;
  const Q = (req: FastifyRequest) => (req.query ?? {}) as Record<string, string>;
  const hidden = { config: { openapi: { hidden: true } } };

  app.get('/api/projects/:id/preview/meta', hidden, async (req, reply) => {
    const ref = await studio.projects.resolve(P(req).id!);
    const { cut, work, cache } = cutOf(ref);
    const st = await statOrNull(cut);
    if (!st) throw new HttpError(409, 'this project has no cut yet');
    const look = LOOKS.has(Q(req).look ?? '') ? Q(req).look! : 'creator';
    const file = path.join(cache, `meta_${look}.json`);
    const stamp = `${st.size}:${Math.floor(st.mtimeMs)}:${Math.floor(await trackStamp(work))}`;
    const stampFile = `${file}.stamp`;
    const cur = await fs.readFile(stampFile, 'utf8').catch(() => '');
    if (cur !== stamp || !(await statOrNull(file))) {
      await once(`meta:${file}`, async () => {
        const r = await runAssets(studio, ['meta', cut, file, '--look', look]);
        if (!r.ok) throw new HttpError(500, r.error ?? 'preview meta failed');
        await fs.writeFile(stampFile, stamp);
      });
    }
    return sendFile(req, reply, file);
  });

  app.get('/api/projects/:id/preview/matte/:chunk', hidden, async (req, reply) => {
    const ref = await studio.projects.resolve(P(req).id!);
    const { cut, work, cache } = cutOf(ref);
    if (!(await statOrNull(cut))) throw new HttpError(409, 'this project has no cut yet');
    const a = Math.floor(Number(P(req).chunk) / CHUNK) * CHUNK;
    if (!Number.isFinite(a) || a < 0) throw new HttpError(400, 'bad chunk');
    const w = Math.max(64, Math.min(540, Math.round(Number(Q(req).w) || 288)));
    const dir = path.join(cache, 'matte');
    const file = path.join(dir, `c${String(a).padStart(7, '0')}_w${w}.png`);
    const npz = (await fs.readdir(work).catch(() => [] as string[])).filter((d) => d.startsWith('track_')).map((d) => path.join(work, d, `c${String(a).padStart(7, '0')}.npz`));
    let src = 0;
    for (const f of npz) src = Math.max(src, await mtime(f));
    if (!src) throw new HttpError(404, 'this part of the video is not tracked yet');
    if ((await mtime(file)) < src) {
      // the requested chunk and the next two in one engine start (the player prefetches ahead of the playhead)
      const want = [a, a + CHUNK, a + 2 * CHUNK];
      await once(`matte:${file}`, async () => {
        const r = await runAssets(studio, ['matte', cut, dir, '--width', String(w), ...want.flatMap((c) => ['--chunk', String(c)])]);
        if (!r.ok) throw new HttpError(500, r.error ?? 'preview matte failed');
      });
      if (!(await statOrNull(file))) throw new HttpError(404, 'no matte for this chunk');
    }
    return sendFile(req, reply, file, 'no-cache');
  });

  app.get('/api/projects/:id/preview/file', hidden, async (req, reply) => {
    const ref = await studio.projects.resolve(P(req).id!);
    const want = Q(req).path;
    if (!want || want.includes('\0')) throw new HttpError(400, 'path required');
    const abs = path.resolve(want);
    const roots = [ref.dir, ...studio.cfg.mediaRoots];
    let ok = roots.some((r) => isInside(r, abs));
    if (!ok) {
      const plan = await studio.projects.readPlan(ref).catch(() => null);
      const listed = planPaths(plan);
      ok = listed.some((p) => p === abs || isInside(p, abs));
    }
    if (!ok) throw new HttpError(403, 'not a file of this project');
    return sendFile(req, reply, abs, 'no-cache');
  });

  app.get('/api/preview/fonts/:kind', hidden, async (req, reply) => {
    const kind = (P(req).kind ?? '').replace(/\.ttf$/i, '');
    if (!FONT_KINDS.has(kind)) throw new HttpError(404, 'unknown font');
    const dir = path.join(studio.cfg.stateDir, 'preview-fonts');
    const file = path.join(dir, `${kind}.ttf`);
    const vendor = path.join(studio.cfg.repoRoot, 'vendor', 'fonts');
    const newest = Math.max(...(await Promise.all((await fs.readdir(vendor).catch(() => [] as string[])).map((f) => mtime(path.join(vendor, f))))), 0);
    if ((await mtime(file)) < newest) {
      await once(`fonts:${dir}`, async () => {
        const r = await runAssets(studio, ['fonts', dir]);
        if (!r.ok) throw new HttpError(500, r.error ?? 'preview fonts failed');
      });
    }
    return sendFile(req, reply, file, 'public, max-age=86400');
  });
}
