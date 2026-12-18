// Assets for the editor's live preview compositor (web/src/preview). Everything is produced by the engine
// (`python -m studio.preview_assets ...`), cached on disk and served as plain files:
//   GET /api/projects/:id/preview/meta?look=<grade>     face track, shots, matte chunk list, base-grade LUTs (JSON)
//   GET /api/projects/:id/preview/matte/:chunk?w=288    one 90-frame person-matte atlas (grayscale PNG, 10 x 9 frames;
//                                                        &fmt=r8: the same atlas as gzip-encoded raw bytes, see below;
//                                                        &v=<the meta's X-Reel-Matte>: immutable, kept by the browser)
//   GET /api/projects/:id/preview/file?path=<abs>       a media file the plan references (clip cards, B-roll, LUTs)
//   GET /api/projects/:id/preview/clips[?path=<abs>...]  the light streaming copies of the videos the plan plays (made
//                                                        once per file, in the background; the live preview plays them,
//                                                        renders keep the originals): [{ path, state, url }]
//   GET /api/projects/:id/preview/clip/<name>.mp4       one light copy (immutable: its name changes with the file)
//   GET /api/preview/fonts/:kind                         static instances of the engine fonts (TTF); ?prefetch=1 never
//                                                        waits for a first build (202 + Retry-After while it runs)
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { engineEnv } from '../config.js';
import { BUNDLED_KINDS } from '../services/fonts.js';
import type { Studio } from '../services/studio.js';
import type { ProjectRef } from '../types.js';
import { HttpError } from '../types.js';
import { statOrNull } from '../util/fsx.js';
import { normPath } from '../util/ids.js';
import { ASSET_EXT } from '../services/formats.js';
import { DEFAULT_OWNER, projectOwner, realInside, realResolve } from '../services/scope.js';
import { localPath } from '../util/pathmap.js';
import { IMMUTABLE, sendFile } from './media.js';

const FONT_KINDS = new Set(BUNDLED_KINDS);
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
      env: engineEnv(studio.cfg, { RS_JSON: '1' }),
    });
    let out = '';
    let err = '';
    // decoded as a stream: a multi-byte character split between two chunks stays whole (paths in any script)
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d: string) => (out += d));
    child.stderr.on('data', (d: string) => (err = (err + d).slice(-4000)));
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

/**
 * What the engine's font files are (names and sizes, hashed; checked at most every 30 s). The preview instances are
 * built from them and stamped with it: they are rebuilt only when the fonts themselves change. (Their mtime was used:
 * every deploy gives the image's files a new mtime, so every deploy rebuilt every instance (~30 s on the VPS) and
 * gave them new ETags, and the first visit after a deploy waited for its fonts.)
 */
let vendorFonts: { dir: string; at: number; sig: string } | null = null;
export async function vendorFontSig(dir: string): Promise<string> {
  const now = Date.now();
  if (vendorFonts && vendorFonts.dir === dir && now - vendorFonts.at < 30000) return vendorFonts.sig;
  const names = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => /\.(ttf|otf)$/i.test(f)).sort();
  const sizes = await Promise.all(names.map(async (f) => (await statOrNull(path.join(dir, f)))?.size ?? 0));
  const sig = createHash('sha1').update(names.map((f, i) => `${f}:${sizes[i]}`).join('|')).digest('hex').slice(0, 16);
  vendorFonts = { dir, at: now, sig };
  return sig;
}

/** a preview font built from the current engine fonts (its stamp names their signature) */
async function fontFresh(dir: string, kind: string, sig: string): Promise<boolean> {
  if (!(await statOrNull(path.join(dir, `${kind}.ttf`)))) return false;
  return (await fs.readFile(path.join(dir, `${kind}.sig`), 'utf8').catch(() => '')).trim() === sig;
}

async function stampFont(dir: string, kind: string, sig: string): Promise<void> {
  await fs.writeFile(path.join(dir, `${kind}.sig`), sig).catch(() => undefined);
}

/** a raw matte atlas (.r8.gz): sent as the gzip file it is (the editor inflates it in a worker with the native
 * DecompressionStream; no Content-Encoding, so proxies and caches pass it through untouched), with an ETag (a re-open
 * revalidates in one round trip, 304) and immutable when its URL names the current matte version */
function sendGzipBytes(req: FastifyRequest, reply: import('fastify').FastifyReply, file: string, cache: string) {
  return sendFile(req, reply, file, cache, { type: 'application/gzip' });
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

/** what the meta and the matte atlases of a cut are made from: the cut file and its tracking */
async function previewStamp(cutSt: { size: number; mtimeMs: number }, work: string): Promise<string> {
  return `${cutSt.size}:${Math.floor(cutSt.mtimeMs)}:${Math.floor(await trackStamp(work))}`;
}

/**
 * The matte version the editor puts in its atlas URLs (`?v=`): it changes with the cut and the tracking, so an atlas
 * URL with the current version never changes and the browser may keep it (sent in the meta's X-Reel-Matte header).
 */
export function matteVersion(stamp: string): string {
  return createHash('sha1').update(stamp).digest('hex').slice(0, 16);
}

function cutOf(ref: ProjectRef) {
  const cut = path.join(ref.dir, 'cut.mp4');
  const work = path.join(ref.dir, 'cut.studio');
  return { cut, work, cache: path.join(work, 'preview') };
}

/** Every path-like value the plan references (media params: "a.mp4@3|b.png|folder"). */
/** every string inside a JSON param value (none when it does not parse) */
function jsonStrings(v: string): string[] {
  const out: string[] = [];
  const walk = (x: unknown) => {
    if (typeof x === 'string') out.push(x);
    else if (x && typeof x === 'object') for (const y of Object.values(x)) walk(y);
  };
  try {
    walk(JSON.parse(v));
  } catch {
    /* not JSON: nothing listed */
  }
  return out;
}

export function planPaths(plan: unknown): string[] {
  const out: string[] = [];
  const effects = (plan && typeof plan === 'object' && Array.isArray((plan as { effects?: unknown }).effects) ? (plan as { effects: unknown[] }).effects : []) as Record<string, unknown>[];
  for (const c of effects) {
    for (const [k, v] of Object.entries(c ?? {})) {
      if (k.startsWith('_') || typeof v !== 'string' || !v) continue;
      // JSON values (people's comments: {avatar, image} photos) list their paths inside
      const parts = /^\s*[[{]/.test(v) ? jsonStrings(v) : v.split('|');
      for (const part of parts) {
        const p = part.trim().replace(/@-?\d+(\.\d+)?$/, '');
        if (p && /[\\/]/.test(p)) out.push(path.resolve(p));
      }
    }
  }
  return out;
}

// ---------- light streaming copies of the videos the plan plays ----------
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|mts|m2ts|ts|3gp|wmv|flv|mpg|mpeg|ogv|mxf)$/i;
/** a video this small loads and seeks fast as it is: no copy */
export const LITE_MIN_BYTES = 8 * 1024 * 1024;
const LITE_NAME = /^[0-9a-f]{20}\.mp4$/;
/** a failed copy is not retried for this long (an unreadable file would start the encoder on every request) */
const LITE_RETRY_MS = 10 * 60 * 1000;

export type LiteState = 'ready' | 'queued' | 'building' | 'original' | 'failed' | 'missing';
export interface LiteClip {
  path: string;
  state: LiteState;
  /** what the preview plays: the light copy when ready, else null (it plays the original through preview/file) */
  url: string | null;
  error?: string;
}

/** the copy's file name: the file's identity (path, size, mtime) hashed, so an edited file gets a new name (and URL) */
export function liteName(abs: string, size: number, mtimeMs: number): string {
  const key = `${process.platform === 'win32' ? abs.toLowerCase() : abs}|${size}|${Math.floor(mtimeMs)}`;
  return `${createHash('sha1').update(key).digest('hex').slice(0, 20)}.mp4`;
}

export function liteDir(ref: ProjectRef): string {
  return path.join(cutOf(ref).cache, 'clips');
}

/** builds in order, one at a time per server (each one decodes the whole file) */
const liteQueue: { key: string; run: () => Promise<void> }[] = [];
const liteState = new Map<string, { state: 'queued' | 'building' } | { state: 'failed'; at: number; error: string }>();
let liteBusy = false;
function pumpLite() {
  if (liteBusy) return;
  const job = liteQueue.shift();
  if (!job) return;
  liteBusy = true;
  liteState.set(job.key, { state: 'building' });
  void job.run().finally(() => {
    liteBusy = false;
    pumpLite();
  });
}

type Builder = (studio: Studio, src: string, out: string) => Promise<{ ok: boolean; error: string | null }>;
/** the engine command that writes one light copy (tests replace it) */
let liteBuilder: Builder = (studio, src, out) => runAssets(studio, ['clip', src, out]);
export function setLiteBuilder(fn: Builder | null): void {
  liteBuilder = fn ?? ((studio, src, out) => runAssets(studio, ['clip', src, out]));
}

/** where the light copy of `abs` stands; queues its build when it is missing */
export async function liteClip(studio: Studio, ref: ProjectRef, abs: string): Promise<Omit<LiteClip, 'path'>> {
  const st = await statOrNull(abs);
  if (!st || !st.isFile()) return { state: 'missing', url: null };
  if (st.size < LITE_MIN_BYTES) return { state: 'original', url: null };
  const name = liteName(abs, st.size, st.mtimeMs);
  const out = path.join(liteDir(ref), name);
  const url = `/api/projects/${encodeURIComponent(ref.id)}/preview/clip/${name}`;
  if (await statOrNull(out)) return { state: 'ready', url };
  const cur = liteState.get(out);
  if (cur && cur.state !== 'failed') return { state: cur.state, url: null };
  if (cur?.state === 'failed' && Date.now() - cur.at < LITE_RETRY_MS) return { state: 'failed', url: null, error: cur.error };
  liteState.set(out, { state: 'queued' });
  liteQueue.push({
    key: out,
    run: async () => {
      try {
        await fs.mkdir(path.dirname(out), { recursive: true });
        const r = await liteBuilder(studio, abs, out);
        if (!r.ok || !(await statOrNull(out))) throw new Error(r.error ?? 'no copy written');
        liteState.delete(out);
      } catch (e) {
        liteState.set(out, { state: 'failed', at: Date.now(), error: (e as Error).message });
      }
    },
  });
  pumpLite();
  return { state: 'queued', url: null };
}

/** the videos a plan plays (B-roll, live cards, media clips), each once */
export function planVideos(plan: unknown): string[] {
  return [...new Set(planPaths(plan).filter((p) => VIDEO_EXT.test(p)))];
}

/** may this project's preview read `abs`? (inside the project / a media root, or a file its plan references) */
/**
 * May the live preview of `ref` read `abs`? On the real path (links resolved): files of the project folder, the
 * bundled library and the project's own source video. A project of the server's owner may also read a media file
 * its plan names (the owner put it there: B-roll from another folder), exactly that file or one directly inside a
 * folder the plan names - never the server state, a tenant's folder, or anything that is not a media / font /
 * subtitle file. Nothing else: not the media roots, not a folder above a path the plan names.
 */
export function allowedBy(studio: Studio, ref: ProjectRef, listed: string[], abs: string): boolean {
  if (realInside([ref.dir, path.join(studio.cfg.repoRoot, 'library')], abs)) return true;
  const real = normPath(realResolve(abs));
  if (ref.source && normPath(realResolve(ref.source)) === real) return true;
  if (projectOwner(ref.id) !== DEFAULT_OWNER) return false;
  if (!ASSET_EXT.has(path.extname(abs).toLowerCase())) return false;
  if (realInside([studio.cfg.stateDir, ...(studio.cfg.tenantRoot ? [studio.cfg.tenantRoot] : [])], abs)) return false;
  const parent = normPath(path.dirname(realResolve(abs)));
  return listed.some((p) => {
    const rp = normPath(realResolve(p));
    return rp === real || rp === parent;
  });
}

/** at most two font builds at once (a first page load may ask for every font at the same moment) */
let fontSlots = 2;
const fontWaiters: (() => void)[] = [];
async function fontSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (fontSlots > 0) fontSlots--;
  else await new Promise<void>((r) => fontWaiters.push(r));
  try {
    return await fn();
  } finally {
    const next = fontWaiters.shift();
    if (next) next();
    else fontSlots++;
  }
}

/** build every font instance that is missing or older than the engine's fonts, one engine run in the background */
async function buildMissingFonts(studio: Studio, dir: string, sig: string): Promise<void> {
  const missing: string[] = [];
  for (const k of FONT_KINDS) if (!(await fontFresh(dir, k, sig)) && !inflight.has(`fonts:${dir}:${k}`)) missing.push(k);
  if (!missing.length) return;
  await once(`fonts:${dir}:background`, async () => {
    const r = await fontSlot(() => runAssets(studio, ['fonts', dir, ...missing.flatMap((k) => ['--kind', k])]));
    if (r.ok) for (const k of missing) await stampFont(dir, k, sig);
    return r;
  }).catch(() => undefined);
}

/**
 * The static preview instance of a bundled font kind (`<state>/preview-fonts/<kind>.ttf`, the engine's font at the
 * kind's weight), built on first use or when the engine's fonts are newer. Also what /api/fonts/file sends for a
 * bundled kind and for a catalogue family drawn with a substitute.
 */
/** A media file of this project (its folder, its source, the library, or a file its plan references) as a server
 *  path, from the form the editor holds ("uploads:/x.studio/assets/a.mp4" or a server path); 403 otherwise. */
export async function projectMediaFile(studio: Studio, ref: ProjectRef, raw: unknown): Promise<string> {
  const want = typeof raw === 'string' ? studio.paths.toServer(raw) : raw;
  if (!want || typeof want !== 'string' || want.includes(' ')) throw new HttpError(400, 'path required');
  const abs = path.resolve(localPath(want));
  if (allowedBy(studio, ref, [], abs)) return abs;
  if (allowedBy(studio, ref, planPaths(await studio.projects.readPlan(ref).catch(() => null)), abs)) return abs;
  throw new HttpError(403, 'not a file of this project');
}

export async function previewFontFile(studio: Studio, kind: string): Promise<string> {
  if (!FONT_KINDS.has(kind)) throw new HttpError(404, 'unknown font');
  const dir = path.join(studio.cfg.stateDir, 'preview-fonts');
  const file = path.join(dir, `${kind}.ttf`);
  const sig = await vendorFontSig(path.join(studio.cfg.repoRoot, 'vendor', 'fonts'));
  if (!(await fontFresh(dir, kind, sig))) {
    // first use on this machine (or the engine's fonts changed): build the requested font alone (a few seconds), then
    // the others in the background, so the first text does not wait for every instance (a stand-in shows meanwhile)
    await once(`fonts:${dir}:${kind}`, async () => {
      const r = await fontSlot(async () =>
        // built meanwhile (by the background run) while this one waited for a slot?
        (await fontFresh(dir, kind, sig)) ? { ok: true, error: null } : runAssets(studio, ['fonts', dir, '--kind', kind]),
      );
      if (!r.ok) throw new HttpError(500, r.error ?? 'preview fonts failed');
      await stampFont(dir, kind, sig);
    });
    void buildMissingFonts(studio, dir, sig);
  }
  return file;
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
    const look = LOOKS.has(Q(req).look ?? '') ? Q(req).look! : 'none';
    // the project is being opened: the light copies of the videos it plays start now, before the playhead gets there
    void studio.projects
      .readPlan(ref)
      .then(async (plan) => {
        for (const v of planVideos(plan)) await liteClip(studio, ref, v);
      })
      .catch(() => undefined);
    const file = path.join(cache, `meta_${look}.json`);
    const stamp = await previewStamp(st, work);
    const stampFile = `${file}.stamp`;
    const cur = await fs.readFile(stampFile, 'utf8').catch(() => '');
    if (cur !== stamp || !(await statOrNull(file))) {
      await once(`meta:${file}`, async () => {
        const r = await runAssets(studio, ['meta', cut, file, '--look', look]);
        if (!r.ok) throw new HttpError(500, r.error ?? 'preview meta failed');
        await fs.writeFile(stampFile, stamp);
      });
    }
    reply.header('X-Reel-Matte', matteVersion(stamp));
    return sendFile(req, reply, file);
  });

  app.get('/api/projects/:id/preview/matte/:chunk', hidden, async (req, reply) => {
    const ref = await studio.projects.resolve(P(req).id!);
    const { cut, work, cache } = cutOf(ref);
    const cutSt = await statOrNull(cut);
    if (!cutSt) throw new HttpError(409, 'this project has no cut yet');
    // the URL names the current matte version: the atlas under it never changes (a re-cut / re-track changes the version)
    const v = Q(req).v;
    const keep = typeof v === 'string' && v === matteVersion(await previewStamp(cutSt, work)) ? IMMUTABLE : 'no-cache';
    const a = Math.floor(Number(P(req).chunk) / CHUNK) * CHUNK;
    if (!Number.isFinite(a) || a < 0) throw new HttpError(400, 'bad chunk');
    const w = Math.max(64, Math.min(540, Math.round(Number(Q(req).w) || 288)));
    const dir = path.join(cache, 'matte');
    const file = path.join(dir, `c${String(a).padStart(7, '0')}_w${w}.png`);
    const raw = path.join(dir, `c${String(a).padStart(7, '0')}_w${w}.r8.gz`);
    const wantRaw = Q(req).fmt === 'r8';
    const npz = (await fs.readdir(work).catch(() => [] as string[])).filter((d) => d.startsWith('track_')).map((d) => path.join(work, d, `c${String(a).padStart(7, '0')}.npz`));
    let src = 0;
    for (const f of npz) src = Math.max(src, await mtime(f));
    if (!src) throw new HttpError(404, 'this part of the video is not tracked yet');
    if (wantRaw && (await mtime(raw)) >= src) return sendGzipBytes(req, reply, raw, keep);
    const want = [a, a + CHUNK, a + 2 * CHUNK];
    const build = () =>
      once(`matte:${file}`, async () => {
        const r = await runAssets(studio, ['matte', cut, dir, '--width', String(w), ...want.flatMap((c) => ['--chunk', String(c)])]);
        if (!r.ok) throw new HttpError(500, r.error ?? 'preview matte failed');
      });
    if (wantRaw && (await mtime(file)) >= src) {
      // a cache from before the raw format: the PNG now, the raw atlas for the next time
      void build().catch(() => undefined);
      return sendFile(req, reply, file, 'no-cache');
    }
    if ((await mtime(file)) < src) {
      // the requested chunk and the next two in one engine start (the player prefetches ahead of the playhead)
      await build();
      if (!(await statOrNull(file))) throw new HttpError(404, 'no matte for this chunk');
    }
    if (wantRaw && (await mtime(raw)) >= src) return sendGzipBytes(req, reply, raw, keep);
    return sendFile(req, reply, file, wantRaw ? 'no-cache' : keep);
  });

  // GET and HEAD (exposeHeadRoutes is off app-wide): media loaders and proxies may ask for a file's headers first
  app.route({
    method: ['GET', 'HEAD'],
    url: '/api/projects/:id/preview/file',
    ...hidden,
    handler: async (req, reply) => {
      const ref = await studio.projects.resolve(P(req).id!);
      // a root name ("uploads:/x.studio/assets/a.mp4", what the editor holds) mapped here: the query reaches this
      // handler as the client wrote it
      const raw = Q(req).path;
      const want = typeof raw === 'string' ? studio.paths.toServer(raw) : raw;
      if (!want || typeof want !== 'string' || want.includes('\0')) throw new HttpError(400, 'path required');
      const abs = path.resolve(localPath(want));
      let ok = allowedBy(studio, ref, [], abs);
      if (!ok) ok = allowedBy(studio, ref, planPaths(await studio.projects.readPlan(ref).catch(() => null)), abs);
      if (!ok) throw new HttpError(403, 'not a file of this project');
      // a big video: its light copy gets made in the background (the preview switches to it once it is there)
      if (req.method === 'GET' && VIDEO_EXT.test(abs) && !req.headers.range?.startsWith('bytes=0-0')) void liteClip(studio, ref, abs).catch(() => undefined);
      return sendFile(req, reply, abs, 'no-cache');
    },
  });

  app.get('/api/projects/:id/preview/clips', hidden, async (req) => {
    const ref = await studio.projects.resolve(P(req).id!);
    const q = (req.query ?? {}) as Record<string, string | string[] | undefined>;
    const asked = ([] as string[])
      .concat(q.path ?? [])
      .filter((p) => typeof p === 'string' && p.length > 0 && !p.includes('\0'))
      .map((p) => studio.paths.toServer(p));
    const plan = await studio.projects.readPlan(ref).catch(() => null);
    const listed = planPaths(plan);
    // the plan's videos and the ones asked for (an edit not saved yet), each in the form the editor sent it
    const wanted = new Map<string, string>();
    for (const p of asked.slice(0, 64)) wanted.set(path.resolve(localPath(p)), p);
    for (const p of planVideos(plan)) if (!wanted.has(p)) wanted.set(p, p);
    const clips: LiteClip[] = [];
    for (const [abs, shown] of wanted) {
      if (!VIDEO_EXT.test(abs) || !allowedBy(studio, ref, listed, abs)) continue;
      clips.push({ path: shown, ...(await liteClip(studio, ref, abs)) });
    }
    return { clips };
  });

  app.route({
    method: ['GET', 'HEAD'],
    url: '/api/projects/:id/preview/clip/:name',
    ...hidden,
    handler: async (req, reply) => {
      const ref = await studio.projects.resolve(P(req).id!);
      const name = P(req).name ?? '';
      if (!LITE_NAME.test(name)) throw new HttpError(404, 'no such clip');
      reply.header('X-Reel-Preview', 'lite');
      // its name changes with the file: the browser keeps it (re-opening the project reads it from the browser's cache)
      return sendFile(req, reply, path.join(liteDir(ref), name), 'private, max-age=31536000, immutable');
    },
  });

  app.get('/api/preview/fonts/:kind', hidden, async (req, reply) => {
    const kind = (P(req).kind ?? '').replace(/\.ttf$/i, '');
    if (!FONT_KINDS.has(kind)) throw new HttpError(404, 'unknown font');
    const dir = path.join(studio.cfg.stateDir, 'preview-fonts');
    const file = path.join(dir, `${kind}.ttf`);
    const sig = await vendorFontSig(path.join(studio.cfg.repoRoot, 'vendor', 'fonts'));
    const prefetch = !!Q(req).prefetch || req.headers['x-reel-prefetch'] === '1';
    if (prefetch && !(await fontFresh(dir, kind, sig))) {
      // a background prefetch: build everything missing in one engine run, ask again later
      void buildMissingFonts(studio, dir, sig);
      return reply.code(202).header('Retry-After', '10').header('Cache-Control', 'no-store').send({ building: true });
    }
    return sendFile(req, reply, await previewFontFile(studio, kind), 'public, max-age=86400');
  });
}
