import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpError, type JobInfo } from '../types.js';
import { isInside, readJson, slashPath, statOrNull, toJsonText, writeFileAtomic } from '../util/fsx.js';
import { ASSET_EXT, AUDIO_EXT, formatList, IMAGE_EXT, SOURCE_EXT, sourceName, VIDEO_EXT } from './formats.js';
import type { Studio } from './studio.js';
import { currentActor } from './principal.js';
import { canReachOwner, DEFAULT_OWNER } from './scope.js';
import { uploadDirOf } from './tenants.js';

/** Suggested chunk size for clients (the contract's 8 MB). */
export const CHUNK_SIZE = 8 * 1024 * 1024;
/** Largest chunk accepted in one PATCH. */
export const MAX_CHUNK = 64 * 1024 * 1024;

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export type Purpose = 'project' | 'asset';

interface UploadMeta {
  id: string;
  name: string;
  size: number;
  type: string;
  purpose: Purpose;
  project: string | null;
  sha256: string | null;
  created: string;
  updated: string;
  /** asset uploads: where the file will be (known at once, so the editor can place it while it uploads) */
  dest?: string;
  /** the tenant that started it (scope.ts); a connected model only reaches uploads of its owner and projects */
  owner?: string;
}

export interface UploadStatus {
  id: string;
  name: string;
  size: number;
  offset: number;
  purpose: Purpose;
  project: string | null;
  complete: boolean;
  chunk: number;
  /** asset uploads: the path the file will have once complete (usable in clips right away) */
  dest?: string;
  /** after completion: the stored file and, for projects, the analyze job */
  result?: { path: string; url?: string; project?: string; job?: JobInfo | null };
}

/**
 * A file name that is safe on every OS: no folders, no control or reserved characters, no Windows device names,
 * at most 120 characters, extension kept.
 */
export function safeName(input: unknown): string {
  const raw = typeof input === 'string' ? input : '';
  const base = raw.split(/[\\/]/).pop() ?? '';
  let n = base
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '');
  if (!n) n = 'upload';
  if (WINDOWS_RESERVED.test(n)) n = `_${n}`;
  if (n.length > 120) {
    const ext = path.extname(n).slice(0, 12);
    n = n.slice(0, 120 - ext.length) + ext;
  }
  return n;
}

/** `dir/name`, or `dir/name-2.ext`, `-3`... when it exists. */
export async function uniquePath(dir: string, name: string): Promise<string> {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  for (let i = 1; ; i++) {
    const p = path.join(dir, i === 1 ? name : `${stem}-${i}${ext}`);
    if (!(await statOrNull(p))) return p;
  }
}

/**
 * Where a new project's source goes: a name whose STEM is free - no file with that stem in any source format and no
 * `<stem>.studio` folder - because the project folder is named after the stem (`clip.mp4` and `clip.mp3` would
 * otherwise share `clip.studio`, and the second upload would open the first one's project).
 */
export async function uniqueSourcePath(dir: string, name: string): Promise<string> {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let names: Set<string>;
  try {
    names = new Set((await fs.readdir(dir)).map((n) => n.toLowerCase()));
  } catch {
    names = new Set();
  }
  for (let i = 1; ; i++) {
    const s = i === 1 ? stem : `${stem}-${i}`;
    const taken = names.has(`${s}.studio`.toLowerCase()) || SOURCE_EXT.some((e) => names.has(`${s}${e}`.toLowerCase()));
    if (!taken) return path.join(dir, `${s}${ext}`);
  }
}

/** Parse `Content-Range: bytes a-b/total`. */
export function parseContentRange(h: unknown): { start: number; end: number; total: number } | null {
  if (typeof h !== 'string') return null;
  const m = /^\s*bytes\s+(\d+)-(\d+)\/(\d+)\s*$/i.exec(h);
  if (!m) return null;
  const [start, end, total] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (end < start || end >= total) return null;
  return { start, end, total };
}

async function moveFile(from: string, to: string): Promise<void> {
  await fs.mkdir(path.dirname(to), { recursive: true });
  try {
    await fs.rename(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err;
    await pipeline(createReadStream(from), createWriteStream(to, { flags: 'wx' }));
    await fs.rm(from, { force: true });
  }
}

/**
 * Resumable chunked uploads (see docs/CONTRACT.md "Uploads"). Chunks stream straight to `<UPLOAD_ROOT>/.partial/`;
 * nothing is buffered in memory. Metadata is on disk too, so an upload resumes after a server restart.
 */
export class Uploads {
  private busy = new Set<string>();
  private finished = new Map<string, UploadStatus>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private studio: Studio) {}

  get partialDir(): string {
    return path.join(this.studio.cfg.uploadRoot, '.partial');
  }

  private metaFile(id: string) {
    return path.join(this.partialDir, `${id}.json`);
  }

  private partFile(id: string) {
    return path.join(this.partialDir, `${id}.part`);
  }

  /** Delete unfinished uploads older than the TTL, now and every hour. */
  start(): void {
    void this.sweep().catch(() => undefined);
    this.timer = setInterval(() => void this.sweep().catch(() => undefined), 60 * 60 * 1000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async create(input: { name?: unknown; size?: unknown; type?: unknown; purpose?: unknown; project?: unknown; sha256?: unknown }, opts: { owner?: string } = {}): Promise<UploadStatus> {
    const purpose = input.purpose === 'asset' ? 'asset' : input.purpose === 'project' || input.purpose === undefined ? 'project' : null;
    if (!purpose) throw new HttpError(400, 'purpose must be "project" or "asset"');
    const size = Number(input.size);
    if (!Number.isInteger(size) || size <= 0) throw new HttpError(400, 'size must be the file size in bytes');
    if (size > this.studio.cfg.uploadMax) throw new HttpError(413, `file too large: ${size} bytes (limit ${this.studio.cfg.uploadMax})`);
    // the tenant it is for: the caller's (services/principal.ts); its upload size and storage quotas apply
    const owner = opts.owner ?? currentActor()?.owner ?? DEFAULT_OWNER;
    await this.studio.quotas.checkUpload(owner, size);
    let name = safeName(input.name);
    const type = String(input.type ?? '');
    if (purpose === 'project') {
      // the extension decides; a name without a known one gets it from the type the browser reported
      const fixed = sourceName(name, type);
      if (!fixed) {
        throw new HttpError(
          415,
          `${name} is not a video or audio file this editor opens. Videos: ${formatList(VIDEO_EXT)}. Audio (becomes a voice-over project): ${formatList(AUDIO_EXT)}.`,
        );
      }
      name = safeName(fixed);
    }
    const ext = path.extname(name).toLowerCase();
    if (purpose === 'asset' && !ASSET_EXT.has(ext)) {
      throw new HttpError(415, `"${ext || 'no extension'}" files cannot be added to a project. Accepted: ${formatList([...ASSET_EXT])}.`);
    }
    let project: string | null = null;
    if (purpose === 'asset') {
      if (typeof input.project !== 'string') throw new HttpError(400, 'an asset upload needs "project" (the project id)');
      project = (await this.studio.projects.resolve(input.project)).id;
    }
    const sha256 = typeof input.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(input.sha256) ? input.sha256.toLowerCase() : null;
    const now = new Date().toISOString();
    const meta: UploadMeta = { id: 'u_' + randomBytes(12).toString('hex'), name, size, type, purpose, project, sha256, created: now, updated: now, ...(owner !== DEFAULT_OWNER || opts.owner ? { owner } : {}) };
    if (purpose === 'asset') {
      const ref = await this.studio.projects.resolve(project!);
      meta.dest = await this.reserve(path.join(ref.dir, 'assets'), name);
    }
    await fs.mkdir(this.partialDir, { recursive: true });
    await fs.writeFile(this.partFile(meta.id), '');
    await writeFileAtomic(this.metaFile(meta.id), toJsonText(meta));
    this.studio.quotas.hold(owner, meta.id, size);
    return this.statusOf(meta, 0);
  }

  private statusOf(meta: UploadMeta, offset: number): UploadStatus {
    return {
      id: meta.id, name: meta.name, size: meta.size, offset, purpose: meta.purpose, project: meta.project, complete: false, chunk: CHUNK_SIZE,
      ...(meta.dest ? { dest: slashPath(meta.dest) } : {}),
    };
  }

  /** asset paths promised to uploads still running (two drops of "clip.mp4" get clip.mp4 and clip-2.mp4) */
  private reserved = new Set<string>();

  /** A free name in `dir` that no other running upload was promised; promised until the upload ends. */
  private async reserve(dir: string, name: string): Promise<string> {
    const ext = path.extname(name);
    const stem = name.slice(0, name.length - ext.length);
    for (let i = 1; ; i++) {
      const p = path.join(dir, i === 1 ? name : `${stem}-${i}${ext}`);
      if (this.reserved.has(p.toLowerCase()) || (await statOrNull(p))) continue;
      this.reserved.add(p.toLowerCase());
      return p;
    }
  }

  private async load(id: string): Promise<UploadMeta> {
    if (!/^u_[0-9a-f]{24}$/.test(id)) throw new HttpError(404, 'upload not found');
    const meta = await readJson<UploadMeta>(this.metaFile(id)).catch(() => undefined);
    // another tenant's upload is not found (a signed link of the upload carries no actor: the link is the right)
    if (!meta || !canReachOwner(meta.owner)) throw new HttpError(404, 'upload not found (finished, aborted or expired)');
    return meta;
  }

  /** Who an upload belongs to (purpose, project, owner): the scope check of a connected model. */
  async ownerOf(id: string): Promise<{ purpose: Purpose; project: string | null; owner: string | null }> {
    const done = this.finished.get(id);
    if (done) return { purpose: done.purpose, project: done.project, owner: this.finishedOwner.get(id) ?? null };
    const meta = await this.load(id);
    return { purpose: meta.purpose, project: meta.project, owner: meta.owner ?? null };
  }

  private finishedOwner = new Map<string, string>();

  async status(id: string): Promise<UploadStatus> {
    const done = this.finished.get(id);
    if (done && !canReachOwner(this.finishedOwner.get(id))) throw new HttpError(404, 'upload not found');
    if (done) return done;
    const meta = await this.load(id);
    const st = await statOrNull(this.partFile(id));
    return this.statusOf(meta, st?.size ?? 0);
  }

  /** Append one chunk. `start` must equal the current offset (HEAD tells it after an interruption). */
  async append(id: string, contentRange: unknown, body: Readable): Promise<UploadStatus> {
    const meta = await this.load(id);
    const range = parseContentRange(contentRange);
    if (!range) throw new HttpError(400, 'Content-Range: bytes <start>-<end>/<total> is required');
    if (range.total !== meta.size) throw new HttpError(400, `Content-Range total ${range.total} differs from the declared size ${meta.size}`);
    const len = range.end - range.start + 1;
    if (len > MAX_CHUNK) throw new HttpError(413, `chunk too large (max ${MAX_CHUNK} bytes)`);
    if (this.busy.has(id)) throw new HttpError(409, 'another chunk of this upload is being written');
    this.busy.add(id);
    try {
      const part = this.partFile(id);
      const offset = (await statOrNull(part))?.size ?? 0;
      if (range.start !== offset) {
        throw new HttpError(409, `expected a chunk starting at ${offset}`, undefined, { offset });
      }
      let received = 0;
      const limit = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          received += chunk.length;
          if (received > len) cb(new HttpError(400, 'chunk is longer than its Content-Range'));
          else cb(null, chunk);
        },
      });
      // the request is piped by hand: an overflow or a client that goes away must settle even if the request stream
      // never closes; the request itself is drained afterwards, so the response can still be sent
      const sink = pipeline(limit, createWriteStream(part, { flags: 'a' }));
      let ended = false;
      const onEnd = () => (ended = true);
      const onGone = () => {
        if (!ended) limit.destroy(new Error('the client went away'));
      };
      body.on('end', onEnd).on('aborted', onGone).on('error', onGone).on('close', onGone);
      body.pipe(limit);
      try {
        await sink;
      } catch (err) {
        // drop a bad chunk entirely; an interrupted one keeps what arrived (resume continues from there)
        if (err instanceof HttpError) await fs.truncate(part, offset);
        meta.updated = new Date().toISOString();
        await writeFileAtomic(this.metaFile(id), toJsonText(meta)).catch(() => undefined);
        throw err instanceof HttpError ? err : new HttpError(400, `upload interrupted: ${(err as Error).message}`);
      } finally {
        body.unpipe(limit);
        body.off('end', onEnd).off('aborted', onGone).off('error', onGone).off('close', onGone);
        if (!ended) body.resume(); // discard the rest of a refused chunk
      }
      meta.updated = new Date().toISOString();
      await writeFileAtomic(this.metaFile(id), toJsonText(meta));
      const now = offset + received;
      if (received < len) throw new HttpError(400, `chunk shorter than its Content-Range (got ${received} of ${len} bytes)`, undefined, { offset: now });
      if (now < meta.size) return this.statusOf(meta, now);
      return await this.finish(meta);
    } finally {
      this.busy.delete(id);
    }
  }

  /** Verify, move into place, and create the project (analyze + default cut job) or store the asset. */
  private async finish(meta: UploadMeta): Promise<UploadStatus> {
    const part = this.partFile(meta.id);
    const st = await statOrNull(part);
    if (st?.size !== meta.size) throw new HttpError(400, `size mismatch: ${st?.size} of ${meta.size} bytes`);
    if (meta.sha256) {
      const h = createHash('sha256');
      await pipeline(createReadStream(part), h);
      if (h.digest('hex') !== meta.sha256) {
        await this.abort(meta.id);
        throw new HttpError(422, 'sha256 mismatch: the upload was corrupted, start again');
      }
    }
    let result: UploadStatus['result'];
    if (meta.purpose === 'project') {
      // a tenant's video goes to its own folder: the project made from it is that tenant's (services/tenants.ts)
      const dir = uploadDirOf(this.studio.cfg, meta.owner ?? DEFAULT_OWNER);
      await fs.mkdir(dir, { recursive: true });
      const dest = await uniqueSourcePath(dir, meta.name);
      await moveFile(part, dest);
      const opened = await this.studio.openProject(dest);
      result = { path: slashPath(dest), project: opened.id, job: opened.job };
    } else {
      const ref = await this.studio.projects.resolve(meta.project!);
      // the promised path, unless something else took it meanwhile
      const dest = meta.dest && !(await statOrNull(meta.dest)) && isInside(ref.dir, meta.dest) ? meta.dest : await uniquePath(path.join(ref.dir, 'assets'), meta.name);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await moveFile(part, dest);
      if (meta.dest) this.reserved.delete(meta.dest.toLowerCase());
      result = { path: slashPath(dest), url: `/media/${ref.id}/assets/${encodeURIComponent(path.basename(dest))}`, project: ref.id };
      void this.studio.media.prepare(ref, dest);                     // probe, waveform, filmstrip (+ proxy) in the background
    }
    await fs.rm(this.metaFile(meta.id), { force: true });
    const done: UploadStatus = { ...this.statusOf(meta, meta.size), complete: true, result };
    this.finished.set(meta.id, done);
    if (meta.owner) this.finishedOwner.set(meta.id, meta.owner);
    this.studio.quotas.release(meta.owner ?? DEFAULT_OWNER, meta.id);
    this.studio.quotas.changed(meta.owner ?? DEFAULT_OWNER);
    if (this.finished.size > 200) {
      const old = this.finished.keys().next().value!;
      this.finished.delete(old);
      this.finishedOwner.delete(old);
    }
    return done;
  }

  async abort(id: string): Promise<boolean> {
    if (!/^u_[0-9a-f]{24}$/.test(id)) throw new HttpError(404, 'upload not found');
    const had = !!(await statOrNull(this.metaFile(id)));
    const meta = had ? await readJson<UploadMeta>(this.metaFile(id)).catch(() => undefined) : undefined;
    if (meta && !canReachOwner(meta.owner)) throw new HttpError(404, 'upload not found');
    if (!had && this.finished.has(id) && !canReachOwner(this.finishedOwner.get(id))) throw new HttpError(404, 'upload not found');
    if (meta?.dest) this.reserved.delete(meta.dest.toLowerCase());
    if (meta) this.studio.quotas.release(meta.owner ?? DEFAULT_OWNER, id);
    await fs.rm(this.partFile(id), { force: true });
    await fs.rm(this.metaFile(id), { force: true });
    if (!had && !this.finished.has(id)) throw new HttpError(404, 'upload not found');
    return true;
  }

  /** Remove unfinished uploads with no progress for uploadTtlHours (and orphan part files). */
  async sweep(now = Date.now()): Promise<number> {
    const ttl = this.studio.cfg.uploadTtlHours * 3600 * 1000;
    let removed = 0;
    let names: string[] = [];
    try {
      names = await fs.readdir(this.partialDir);
    } catch {
      return 0;
    }
    for (const n of names) {
      const m = /^(u_[0-9a-f]{24})\.(json|part)$/.exec(n);
      if (!m) continue;
      const id = m[1]!;
      if (this.busy.has(id)) continue;
      const meta = await readJson<UploadMeta>(this.metaFile(id)).catch(() => undefined);
      const st = await statOrNull(path.join(this.partialDir, n));
      const last = meta ? Date.parse(meta.updated) : (st?.mtimeMs ?? now);
      if (now - last > ttl) {
        await fs.rm(path.join(this.partialDir, n), { force: true });
        if (m[2] === 'json') removed++;
      }
    }
    return removed;
  }
}

/** Files in `<project>/assets/` for the editor's asset panel. */
export async function listAssets(dir: string, projectId: string) {
  const assets = path.join(dir, 'assets');
  let names: string[] = [];
  try {
    names = await fs.readdir(assets);
  } catch {
    return [];
  }
  const kind = (ext: string) =>
    IMAGE_EXT.includes(ext) ? 'image' : VIDEO_EXT.includes(ext) ? 'video' : AUDIO_EXT.includes(ext) ? 'audio' : ext === '.cube' ? 'lut' : 'other';
  const out = [];
  for (const n of names.sort()) {
    const full = path.join(assets, n);
    const st = await statOrNull(full);
    if (!st?.isFile()) continue;
    out.push({ name: n, path: slashPath(full), url: `/media/${projectId}/assets/${encodeURIComponent(n)}`, size: st.size, kind: kind(path.extname(n).toLowerCase()), updated: st.mtime.toISOString() });
  }
  return out;
}
