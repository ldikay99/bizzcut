// Quotas per tenant (services/tenants.ts): storage, upload size, concurrent jobs, exported minutes per month and scene
// builds per month. Checked when the work is asked for, so a refused call costs nothing: 413 for bytes (an upload or
// a file that does not fit), 429 for counts and minutes (with `retry_after` when waiting helps). The owner of the
// server has no limits unless REEL_OWNER_QUOTAS sets some. Usage of the month is kept in `<state dir>/usage/`.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.js';
import { HttpError } from '../types.js';
import { readJson, toJsonText, writeFileAtomic } from '../util/fsx.js';
import { DEFAULT_TENANT_QUOTAS, NO_QUOTAS, OWNER_TENANT, tenantDir, uploadDirOf, type Quotas } from './tenants.js';

interface Usage {
  month: string;
  exportSeconds: number;
  sceneBuilds: number;
}

/** Bytes under `dir`, links not followed (a link loop or a link out of the folder never counts or hangs). */
export async function bytesUnder(dir: string, budget = { entries: 200_000 }): Promise<number> {
  let total = 0;
  let names: import('node:fs').Dirent[];
  try {
    names = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const n of names) {
    if (--budget.entries < 0) break;
    const p = path.join(dir, n.name);
    if (n.isDirectory()) total += await bytesUnder(p, budget);
    else if (n.isFile()) total += (await fs.lstat(p).catch(() => null))?.size ?? 0;
  }
  return total;
}

const gb = (n: number) => `${(n / 1024 ** 3).toFixed(n < 1024 ** 3 ? 2 : 1)} GB`;
const month = (now = new Date()) => now.toISOString().slice(0, 7);

export class QuotaService {
  private used = new Map<string, { bytes: number; at: number }>();
  private usage = new Map<string, Usage>();
  /** bytes promised to uploads still running, per tenant */
  private pending = new Map<string, Map<string, number>>();

  constructor(private cfg: Config) {}

  /** The limits of a tenant (the owner: REEL_OWNER_QUOTAS, none by default). */
  of(owner: string): Quotas {
    if (owner === OWNER_TENANT) return this.cfg.ownerQuotas ?? NO_QUOTAS;
    return this.cfg.tenants?.get(owner)?.quotas ?? DEFAULT_TENANT_QUOTAS;
  }

  /** Where a tenant's bytes are counted: its folder (the owner: the uploads folder). */
  private storageDir(owner: string): string {
    return owner === OWNER_TENANT || !this.cfg.tenantRoot ? uploadDirOf(this.cfg, owner) : tenantDir(this.cfg.tenantRoot, owner);
  }

  /** Bytes a tenant keeps now (measured at most every 30 s; `changed` measures again). */
  async storageUsed(owner: string): Promise<number> {
    const hit = this.used.get(owner);
    if (hit && Date.now() - hit.at < 30_000) return hit.bytes;
    const bytes = await bytesUnder(this.storageDir(owner));
    this.used.set(owner, { bytes, at: Date.now() });
    return bytes;
  }

  /** Something was written or removed for this tenant: measure its storage again next time. */
  changed(owner: string): void {
    this.used.delete(owner);
  }

  private pendingOf(owner: string): number {
    let n = 0;
    for (const v of this.pending.get(owner)?.values() ?? []) n += v;
    return n;
  }

  /** An upload of `size` bytes may start (413 past the upload size or the storage left); its bytes are held until
   * `release(id)`. */
  async checkUpload(owner: string, size: number): Promise<void> {
    const q = this.of(owner);
    if (q.upload !== null && size > q.upload) {
      throw new HttpError(413, `file too large for this account: ${gb(size)} (at most ${gb(q.upload)} per upload)`, undefined, { quota: 'upload', limit: q.upload });
    }
    await this.checkStorage(owner, size);
  }

  /** `extra` more bytes fit in the tenant's storage (413 when they do not). */
  async checkStorage(owner: string, extra = 0): Promise<void> {
    const q = this.of(owner);
    if (q.storage === null) return;
    const used = (await this.storageUsed(owner)) + this.pendingOf(owner);
    if (used + extra > q.storage) {
      throw new HttpError(
        413,
        `storage full for this account: ${gb(used)} used of ${gb(q.storage)}${extra ? `, ${gb(extra)} more do not fit` : ''}. Delete old projects or exports (and empty the trash) to make room.`,
        undefined,
        { quota: 'storage', limit: q.storage, used },
      );
    }
  }

  hold(owner: string, id: string, bytes: number): void {
    const m = this.pending.get(owner) ?? new Map<string, number>();
    m.set(id, bytes);
    this.pending.set(owner, m);
  }

  release(owner: string, id: string): void {
    this.pending.get(owner)?.delete(id);
  }

  /** Most jobs a tenant may have queued or running at once. */
  jobLimit(owner: string): number | null {
    return this.of(owner).jobs;
  }

  private file(owner: string) {
    return path.join(this.cfg.stateDir, 'usage', `${owner}.json`);
  }

  private async usageOf(owner: string): Promise<Usage> {
    const now = month();
    let u = this.usage.get(owner);
    if (!u) u = await readJson<Usage>(this.file(owner)).catch(() => undefined);
    if (!u || u.month !== now) u = { month: now, exportSeconds: 0, sceneBuilds: 0 };
    this.usage.set(owner, u);
    return u;
  }

  private async save(owner: string, u: Usage): Promise<void> {
    await fs.mkdir(path.dirname(this.file(owner)), { recursive: true }).catch(() => undefined);
    await writeFileAtomic(this.file(owner), toJsonText(u)).catch(() => undefined);
  }

  /** An export / final render of `seconds` may start (429 past the month's minutes). */
  async checkExport(owner: string, seconds: number): Promise<void> {
    const q = this.of(owner);
    await this.checkStorage(owner);
    if (q.exportMinutes === null) return;
    const u = await this.usageOf(owner);
    const left = q.exportMinutes * 60 - u.exportSeconds;
    if (seconds > left) {
      throw new HttpError(
        429,
        `export minutes used up for this month: ${(u.exportSeconds / 60).toFixed(1)} of ${q.exportMinutes} min used, this video needs ${(seconds / 60).toFixed(1)} min`,
        undefined,
        { quota: 'export_minutes', limit: q.exportMinutes, used_minutes: +(u.exportSeconds / 60).toFixed(2) },
      );
    }
  }

  async addExport(owner: string, seconds: number): Promise<void> {
    if (!(seconds > 0)) return;
    const u = await this.usageOf(owner);
    u.exportSeconds += seconds;
    this.changed(owner);
    await this.save(owner, u);
  }

  /** One more scene build this month (429 past the quota). */
  async checkSceneBuild(owner: string): Promise<void> {
    const q = this.of(owner);
    if (q.sceneBuilds === null) return;
    const u = await this.usageOf(owner);
    if (u.sceneBuilds >= q.sceneBuilds) {
      throw new HttpError(429, `scene builds used up for this month: ${u.sceneBuilds} of ${q.sceneBuilds}`, undefined, { quota: 'scene_builds', limit: q.sceneBuilds, used: u.sceneBuilds });
    }
  }

  async addSceneBuild(owner: string): Promise<void> {
    const u = await this.usageOf(owner);
    u.sceneBuilds += 1;
    await this.save(owner, u);
  }

  /** What a tenant has used and may use (GET /api/quota). */
  async report(owner: string) {
    const q = this.of(owner);
    const u = await this.usageOf(owner);
    return {
      month: u.month,
      storage: { used: await this.storageUsed(owner), limit: q.storage },
      upload: { limit: q.upload },
      jobs: { limit: q.jobs },
      export_minutes: { used: +(u.exportSeconds / 60).toFixed(2), limit: q.exportMinutes },
      scene_builds: { used: u.sceneBuilds, limit: q.sceneBuilds },
    };
  }
}
