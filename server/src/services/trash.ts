import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError, type ProjectRef } from '../types.js';
import { isInside, readJson, slashPath, statOrNull, toJsonText, writeFileAtomic } from '../util/fsx.js';
import { normPath } from '../util/ids.js';
import { exportsDir, finalPath, type ProjectStore } from './projects.js';
import { canReachOwner, DEFAULT_OWNER, projectOwner } from './scope.js';
import { isUploadedFile } from './tenants.js';

/** Deleted projects stay restorable this long, then they are purged for good. */
export const TRASH_DAYS = 14;
const DAY = 24 * 3600 * 1000;
const LOCK_CODES = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type TrashKind = 'project' | 'source' | 'final' | 'export';

export interface TrashItem {
  kind: TrashKind;
  /** where it was (absolute) - where a restore puts it back */
  from: string;
  /** path inside the trash entry */
  stored: string;
  size: number;
}

export interface TrashManifest {
  trashId: string;
  projectId: string;
  name: string;
  deletedAt: string;
  /** false while the items are being moved (a crash mid-way leaves an entry that can still be restored) */
  complete: boolean;
  items: TrashItem[];
  /** the tenant whose project it was (absent: the server's owner); only that tenant lists, restores or purges it */
  owner?: string;
}

export interface DeleteOptions {
  /** also move the source video to the trash - only when it is an upload (inside the server's uploads folder) */
  deleteSource?: boolean;
  /** also move the rendered finals and exports of the project to the trash */
  deleteFinals?: boolean;
}

export interface RemovalPlan {
  project: { name: string; folder: string; size: number };
  source: { name: string; size: number; deletable: boolean; reason: string } | null;
  finals: { name: string; size: number; kind: 'final' | 'export' }[];
}

/** Recursive size in bytes (best effort). */
export async function sizeOf(p: string): Promise<number> {
  const st = await statOrNull(p);
  if (!st) return 0;
  if (!st.isDirectory()) return st.size;
  let total = 0;
  for (const e of await fs.readdir(p, { withFileTypes: true }).catch(() => [])) total += await sizeOf(path.join(p, e.name));
  return total;
}

/**
 * Rename with retries while Windows holds a file open (a player, the indexer, an antivirus scan); `beforeRetry` runs
 * between attempts (closes our own open streams). EXDEV (trash on another drive) is left to the caller.
 */
async function renameRetry(from: string, to: string, beforeRetry?: () => void | Promise<void>, tries = 14): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? '';
      if (!LOCK_CODES.has(code) || i >= tries) throw err;
      await beforeRetry?.();
      await sleep(Math.min(800, 60 * (i + 1)));
    }
  }
}

/**
 * Move a file or folder; never leaves it half-moved. Same drive: one atomic rename. Another drive: the original is
 * first renamed in place to a hidden name (atomic: it disappears from the project list at once, or nothing changes),
 * copied, and only then removed; a copy that fails is rolled back.
 */
export async function moveSafe(from: string, to: string, beforeRetry?: () => void | Promise<void>): Promise<{ leftover: string | null }> {
  await fs.mkdir(path.dirname(to), { recursive: true });
  try {
    await renameRetry(from, to, beforeRetry);
    return { leftover: null };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err;
  }
  const hidden = path.join(path.dirname(from), `.${path.basename(from)}.moving-${randomBytes(3).toString('hex')}`);
  await renameRetry(from, hidden, beforeRetry);
  try {
    await fs.cp(hidden, to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
  } catch (err) {
    await fs.rm(to, { recursive: true, force: true }).catch(() => undefined);
    await renameRetry(hidden, from).catch(() => undefined);
    throw err;
  }
  try {
    await fs.rm(hidden, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    return { leftover: null };
  } catch {
    return { leftover: hidden }; // a hidden copy the sweep removes later; the move itself is complete
  }
}

function lockedMessage(what: string, err: unknown): HttpError {
  const code = (err as NodeJS.ErrnoException).code ?? '';
  if (LOCK_CODES.has(code)) {
    return new HttpError(
      409,
      `${what} is open in another program (a video player, an Explorer preview or the editor in another tab). Close it and try again. Nothing was deleted.`,
    );
  }
  return new HttpError(500, `${what} could not be moved to the trash (${(err as Error).message}). Nothing was deleted.`);
}

/** Recoverable deletes: `<state dir>/trash/<trashId>/` holds the moved files and a manifest. */
export class Trash {
  private timer: NodeJS.Timeout | null = null;
  private leftovers = new Set<string>();

  constructor(
    private stateDir: string,
    private uploadRoot: string,
    private projects: ProjectStore,
    private tenantRoot?: string,
  ) {}

  get root(): string {
    return path.join(this.stateDir, 'trash');
  }

  private entryDir(trashId: string): string {
    if (!/^t-[a-z0-9]+-[a-f0-9]{6}$/.test(trashId)) throw new HttpError(404, 'trash entry not found');
    return path.join(this.root, trashId);
  }

  /** Purge expired entries now and every 6 hours. */
  start(): void {
    void this.sweep().catch(() => undefined);
    this.timer = setInterval(() => void this.sweep().catch(() => undefined), 6 * 3600 * 1000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** May the source of this project be deleted with it? Only files the server itself received (uploads). */
  sourcePolicy(ref: ProjectRef): { deletable: boolean; reason: string } {
    if (!ref.source) return { deletable: false, reason: 'the project has no source file' };
    if (isUploadedFile({ uploadRoot: this.uploadRoot, tenantRoot: this.tenantRoot }, ref.source)) return { deletable: true, reason: 'uploaded to the server' };
    return { deletable: false, reason: 'your own file outside the uploads folder - never deleted' };
  }

  /** Rendered finals and exports of the project (only next to it, never anything else in the folder). */
  async outputs(ref: ProjectRef): Promise<{ file: string; kind: 'final' | 'export' }[]> {
    const out = new Map<string, { file: string; kind: 'final' | 'export' }>();
    const v = await this.projects.versions(ref);
    const ids = new Set([...v.items.map((i) => i.id), ...(v.retired ?? [])]);
    for (const item of v.items) {
      const f = await this.projects.versionFinalFile(ref, item);
      if (f) out.set(normPath(f), { file: f, kind: 'final' });
    }
    const base = path.dirname(ref.dir);
    const name = ref.stem.replace(/\.proxy$/i, '');
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const idAlt = [...ids].map((i) => i.toUpperCase()).join('|');
    const finalRe = new RegExp(`^${esc}_(${idAlt}|editado)_FINAL\\.mp4$`, 'i');
    const exportRe = new RegExp(`^${esc}_(${idAlt})_[a-z0-9-]+\\.[a-z0-9]+$`, 'i');
    for (const n of await fs.readdir(base).catch(() => [] as string[])) {
      if (finalRe.test(n)) out.set(normPath(path.join(base, n)), { file: path.join(base, n), kind: 'final' });
    }
    const legacy = finalPath(ref);
    if ((await statOrNull(legacy))?.isFile()) out.set(normPath(legacy), { file: legacy, kind: 'final' });
    const ex = exportsDir(ref);
    for (const n of await fs.readdir(ex).catch(() => [] as string[])) {
      if (exportRe.test(n) && (await statOrNull(path.join(ex, n)))?.isFile()) out.set(normPath(path.join(ex, n)), { file: path.join(ex, n), kind: 'export' });
    }
    return [...out.values()].filter((o) => isInside(base, o.file));
  }

  /** What a delete would remove (for the confirm dialog). */
  async plan(ref: ProjectRef): Promise<RemovalPlan> {
    const src = ref.source && (await statOrNull(ref.source))?.isFile() ? ref.source : null;
    const policy = this.sourcePolicy(ref);
    return {
      project: { name: ref.stem, folder: path.basename(ref.dir), size: await sizeOf(ref.dir) },
      source: src ? { name: path.basename(src), size: (await statOrNull(src))?.size ?? 0, ...policy } : null,
      finals: await Promise.all(
        (await this.outputs(ref)).map(async (o) => ({ name: path.basename(o.file), size: (await statOrNull(o.file))?.size ?? 0, kind: o.kind })),
      ),
    };
  }

  /**
   * Move the project folder (and, when asked, its uploaded source and its renders) into a new trash entry. All or
   * nothing: when one item cannot be moved, the ones already moved go back and the error says what is in use.
   * The caller has stopped the project's jobs and released its files.
   */
  async put(ref: ProjectRef, opts: DeleteOptions, release: () => void | Promise<void>): Promise<TrashManifest> {
    if (!(await statOrNull(ref.dir))?.isDirectory()) throw new HttpError(404, 'the project folder is already gone');
    const todo: { kind: TrashKind; from: string }[] = [{ kind: 'project', from: ref.dir }];
    if (opts.deleteSource && ref.source && this.sourcePolicy(ref).deletable && (await statOrNull(ref.source))?.isFile()) {
      todo.push({ kind: 'source', from: ref.source });
    }
    if (opts.deleteFinals) for (const o of await this.outputs(ref)) todo.push({ kind: o.kind, from: o.file });

    const trashId = `t-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const dir = this.entryDir(trashId);
    await fs.mkdir(dir, { recursive: true });
    const owner = projectOwner(ref.id);
    const m: TrashManifest = { trashId, projectId: ref.id, name: ref.stem, deletedAt: new Date().toISOString(), complete: false, items: [], ...(owner !== DEFAULT_OWNER ? { owner } : {}) };
    const save = () => writeFileAtomic(path.join(dir, 'manifest.json'), toJsonText(m));
    await save();
    const done: TrashItem[] = [];
    try {
      for (const [i, t] of todo.entries()) {
        const stored = t.kind === 'project' ? path.join('project', path.basename(t.from)) : path.join('files', `${i}-${path.basename(t.from)}`);
        const size = await sizeOf(t.from);
        try {
          const r = await moveSafe(t.from, path.join(dir, stored), release);
          if (r.leftover) this.leftovers.add(r.leftover);
        } catch (err) {
          throw lockedMessage(t.kind === 'project' ? `The project folder ${path.basename(t.from)}` : path.basename(t.from), err);
        }
        done.push({ kind: t.kind, from: slashPath(t.from), stored: stored.replace(/\\/g, '/'), size });
        m.items = [...done];
        await save();
      }
    } catch (err) {
      const stuck: TrashItem[] = [];
      for (const d of [...done].reverse()) {
        await moveSafe(path.join(dir, d.stored), d.from).catch(() => stuck.push(d));
      }
      if (!stuck.length) {
        await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
        throw err;
      }
      // something could not go back either: never remove the entry - it stays restorable from Recently deleted
      m.items = stuck;
      m.complete = true;
      await save().catch(() => undefined);
      throw new HttpError(409, `${(err as Error).message.replace(' Nothing was deleted.', '')} Part of the project could not be put back and is in Recently deleted: restore it from there.`);
    }
    m.complete = true;
    await save();
    return m;
  }

  /** The entries of the current caller's tenant (services/principal.ts), newest first. */
  async list(): Promise<(TrashManifest & { expiresAt: string; size: number })[]> {
    const out: (TrashManifest & { expiresAt: string; size: number })[] = [];
    for (const n of await fs.readdir(this.root).catch(() => [] as string[])) {
      const m = await readJson<TrashManifest>(path.join(this.root, n, 'manifest.json')).catch(() => undefined);
      if (!m?.trashId || !Array.isArray(m.items) || !canReachOwner(m.owner)) continue;
      out.push({ ...m, expiresAt: new Date(Date.parse(m.deletedAt) + TRASH_DAYS * DAY).toISOString(), size: m.items.reduce((a, i) => a + (i.size || 0), 0) });
    }
    return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  async get(trashId: string): Promise<TrashManifest> {
    const m = await readJson<TrashManifest>(path.join(this.entryDir(trashId), 'manifest.json')).catch(() => undefined);
    // another tenant's entry is not found, exactly like a missing one
    if (!m || !canReachOwner(m.owner)) throw new HttpError(404, 'trash entry not found (restored, purged or expired)');
    return m;
  }

  /** The newest entry of a project id (restore by project id). */
  async latestFor(projectId: string): Promise<string | null> {
    return (await this.list()).find((m) => m.projectId === projectId)?.trashId ?? null;
  }

  /**
   * Put everything back where it was. Refused (nothing moved) when something now occupies one of those places,
   * e.g. the same video was uploaded again and has a new project.
   */
  async restore(trashId: string): Promise<{ dir: string; manifest: TrashManifest }> {
    const dir = this.entryDir(trashId);
    const m = await this.get(trashId);
    const present = [];
    for (const it of m.items) if (await statOrNull(path.join(dir, it.stored))) present.push(it);
    if (!present.some((i) => i.kind === 'project')) throw new HttpError(410, 'the project folder is no longer in this trash entry');
    for (const it of present) {
      if (await statOrNull(it.from)) {
        throw new HttpError(409, `${path.basename(it.from)} exists again at its old place (a new upload with the same name?). Rename or delete that one first. Nothing was restored.`);
      }
    }
    const back: TrashItem[] = [];
    try {
      for (const it of present) {
        const r = await moveSafe(path.join(dir, it.stored), it.from);
        if (r.leftover) this.leftovers.add(r.leftover);
        back.push(it);
      }
    } catch (err) {
      for (const it of back.reverse()) await moveSafe(it.from, path.join(dir, it.stored)).catch(() => undefined);
      throw lockedMessage('A file of the deleted project', err);
    }
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }).catch(() => undefined);
    const project = present.find((i) => i.kind === 'project')!;
    return { dir: path.resolve(project.from), manifest: m };
  }

  /** Delete an entry for good. */
  async purge(trashId: string): Promise<void> {
    const dir = this.entryDir(trashId);
    if (!(await statOrNull(dir))) throw new HttpError(404, 'trash entry not found');
    await this.get(trashId);
    try {
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    } catch (err) {
      throw lockedMessage('A file in the trash', err);
    }
  }

  /** Purge entries older than TRASH_DAYS, and hidden copies left by moves across drives. */
  async sweep(now = Date.now()): Promise<number> {
    let purged = 0;
    for (const m of await this.list()) {
      if (now - Date.parse(m.deletedAt) > TRASH_DAYS * DAY) {
        await fs.rm(path.join(this.root, m.trashId), { recursive: true, force: true, maxRetries: 4, retryDelay: 150 }).catch(() => undefined);
        purged++;
      }
    }
    for (const l of [...this.leftovers]) {
      await fs.rm(l, { recursive: true, force: true }).then(() => this.leftovers.delete(l), () => undefined);
    }
    return purged;
  }
}

