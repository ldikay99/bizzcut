// Tenants: the clients of a shared server. The server's owner is the tenant "owner" (the editor on this machine, the
// reel CLI, REEL_TOKEN); every other tenant is declared in REEL_TENANTS with its own token and quotas, and keeps its
// projects in its own folder `<tenant root>/<id>/` (REEL_TENANT_ROOT, default `<first media root>/tenants`). A project
// belongs to the tenant whose folder holds it; everything else belongs to the owner. The service layer checks every
// project, job, upload and trash entry against the actor of the call (services/principal.ts, services/scope.ts).
import { createHash } from 'node:crypto';
import path from 'node:path';
import { isInside } from '../util/fsx.js';

/** The tenant every project belongs to while the server has one owner (scope.ts re-exports it). */
export const OWNER_TENANT = 'owner';

/** Per-tenant limits; null = no limit. */
export interface Quotas {
  /** bytes kept in the tenant's folder (sources, projects, renders, exports, assets) */
  storage: number | null;
  /** largest single upload, bytes */
  upload: number | null;
  /** jobs queued or running at once (analysis, cuts, previews, renders, exports, stills, references) */
  jobs: number | null;
  /** minutes of exported / rendered video per calendar month */
  exportMinutes: number | null;
  /** scene builds per calendar month */
  sceneBuilds: number | null;
}

export const NO_QUOTAS: Quotas = Object.freeze({ storage: null, upload: null, jobs: null, exportMinutes: null, sceneBuilds: null });

/** What a tenant gets when REEL_QUOTAS says nothing: room to work, not to take the machine. */
export const DEFAULT_TENANT_QUOTAS: Quotas = Object.freeze({
  storage: 50 * 1024 ** 3,
  upload: 4 * 1024 ** 3,
  jobs: 4,
  exportMinutes: 600,
  sceneBuilds: 300,
});

export interface Tenant {
  id: string;
  /** sha256 (hex) of each token of the tenant: the tokens themselves are never kept */
  tokens: string[];
  quotas: Quotas;
}

const TENANT_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function isTenantId(id: unknown): id is string {
  return typeof id === 'string' && TENANT_ID.test(id) && id !== OWNER_TENANT;
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** "20GB", "500 MB", "1073741824" -> bytes (null: not a size). */
function size(value: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(b|k|kb|m|mb|g|gb|t|tb)?\s*$/i.exec(value);
  if (!m) return null;
  const unit = (m[2] ?? 'b').toLowerCase()[0]!;
  const mult = { b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 }[unit] ?? 1;
  return Math.floor(Number(m[1]) * mult);
}

/**
 * "storage=50GB,upload=4GB,jobs=4,export_minutes=600,scene_builds=300" over `base`; "off" / "none" / "-1" = no limit
 * for that key. Unknown keys and bad values are ignored.
 */
export function parseQuotas(value: string | undefined, base: Quotas = DEFAULT_TENANT_QUOTAS): Quotas {
  const out: Quotas = { ...base };
  const keys: Record<string, keyof Quotas> = { storage: 'storage', upload: 'upload', jobs: 'jobs', export_minutes: 'exportMinutes', exportminutes: 'exportMinutes', scene_builds: 'sceneBuilds', scenebuilds: 'sceneBuilds' };
  for (const part of (value ?? '').split(/[,\s]+/)) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const k = keys[part.slice(0, i).trim().toLowerCase()];
    const v = part.slice(i + 1).trim();
    if (!k) continue;
    if (/^(off|none|-1|unlimited)$/i.test(v)) {
      out[k] = null;
      continue;
    }
    const n = k === 'storage' || k === 'upload' ? size(v) : Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : null;
    if (n !== null) out[k] = n;
  }
  return out;
}

/**
 * REEL_TENANTS: "acme=<token>;beta=sha256:<hex of the token>" (also newline-separated). A tenant may list several
 * tokens ("acme=<t1>,<t2>") and its own quotas after a space or "|": "acme=<token>|jobs=2,storage=10GB". Tokens shorter
 * than 16 characters are ignored (a typo must not open a tenant).
 */
export function parseTenants(value: string | undefined, quotas: Quotas = DEFAULT_TENANT_QUOTAS): Map<string, Tenant> {
  const out = new Map<string, Tenant>();
  for (const raw of (value ?? '').split(/[;\n]/)) {
    const part = raw.trim();
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const id = part.slice(0, i).trim().toLowerCase();
    if (!isTenantId(id)) continue;
    const [toks = '', own = ''] = part.slice(i + 1).split('|');
    const tokens: string[] = [];
    for (const t of toks.split(',').map((x) => x.trim())) {
      if (/^sha256:[0-9a-f]{64}$/i.test(t)) tokens.push(t.slice(7).toLowerCase());
      else if (t.length >= 16) tokens.push(sha256(t));
    }
    if (!tokens.length) continue;
    const prev = out.get(id);
    out.set(id, { id, tokens: [...(prev?.tokens ?? []), ...tokens], quotas: parseQuotas(own, prev?.quotas ?? quotas) });
  }
  return out;
}

/** The folder of a tenant's files (its uploads, projects, exports). */
export function tenantDir(tenantRoot: string, tenant: string): string {
  return path.join(tenantRoot, tenant);
}

/** Which tenant a project folder (or any file) belongs to: the tenant whose folder holds it, else the owner. */
export function tenantOfPath(tenantRoot: string | undefined, p: string): string {
  if (!tenantRoot || !isInside(tenantRoot, p)) return OWNER_TENANT;
  const first = path.relative(tenantRoot, path.resolve(p)).split(/[\\/]/)[0] ?? '';
  return isTenantId(first.toLowerCase()) ? first.toLowerCase() : OWNER_TENANT;
}

/** Where a tenant's new videos are uploaded to (the owner: UPLOAD_ROOT). */
export function uploadDirOf(cfg: { uploadRoot: string; tenantRoot?: string }, owner: string): string {
  return owner === OWNER_TENANT || !cfg.tenantRoot ? cfg.uploadRoot : path.join(tenantDir(cfg.tenantRoot, owner), 'uploads');
}

/** Was this file received by the server (an upload of the owner or of a tenant), so deleting it with its project is allowed? */
export function isUploadedFile(cfg: { uploadRoot: string; tenantRoot?: string }, file: string): boolean {
  if (isInside(cfg.uploadRoot, file)) return true;
  const t = tenantOfPath(cfg.tenantRoot, file);
  return t !== OWNER_TENANT && isInside(uploadDirOf(cfg, t), file);
}
