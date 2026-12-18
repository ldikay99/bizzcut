// Who may touch what. Every MCP session runs as an Actor: today the single owner of the server, later one tenant of
// many. An actor sees and changes only the projects in its scope (one project, a list, or every project of its
// owner), only the jobs and trash entries of those projects, and - when it is a connected model ("strict media") -
// only media inside its project: "@t" frames, files added to the project (assets), the project's own source video
// and the bundled library. Original source videos, other projects, accounts, settings and arbitrary server files are
// out of reach: opening by path, adding a server file, deleting sources or finals are owner (UI / admin) actions.
import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.js';
import type { Catalog, Clip, JobInfo, Plan, ProjectRef } from '../types.js';
import { HttpError } from '../types.js';
import { isInside } from '../util/fsx.js';
import { isProjectId, normPath, projectId } from '../util/ids.js';
import { localPath } from '../util/pathmap.js';
import { ASSET_EXT, SOURCE_EXT } from './formats.js';
import { GENERIC_PARAMS, MEDIA_CLIP_PARAMS, specIndex, type Problem } from './fxcheck.js';
import { CLIP_KEYS, isUiKey } from './plan.js';
import { exportsDir } from './projects.js';
import { currentActor } from './principal.js';
import type { Studio } from './studio.js';
import { OWNER_TENANT, tenantDir } from './tenants.js';

// ---------------------------------------------------------------------------------------------------------------
// actors
// ---------------------------------------------------------------------------------------------------------------

/** The tenant of the server's owner (services/tenants.ts); every project outside a tenant's folder is theirs. */
export const DEFAULT_OWNER = OWNER_TENANT;

/** '*' = every project of the actor's owner; a set = only these project ids. */
export type ProjectScope = '*' | ReadonlySet<string>;

export interface Actor {
  /** owner = the editor UI, the REST API and the reel CLI of the server's owner; user = a tenant's editor / REST API
   * (REEL_TENANTS); mcp = a connected model (of the owner or of a tenant) */
  kind: 'owner' | 'user' | 'mcp';
  /** tenant id */
  owner: string;
  projects: ProjectScope;
  /** owner-only actions: create a project from any server path, delete source videos and finals, purge the trash */
  admin: boolean;
  /** media references must stay inside the project (assets, its own source, "@t", the bundled library) */
  strictMedia: boolean;
  /** who is calling, for rate limits and the idea vault: 'owner', 'mcp:local' or 'mcp:<hash of the token>' (never the token) */
  key?: string;
}

export const OWNER_ACTOR: Actor = Object.freeze({ kind: 'owner', owner: DEFAULT_OWNER, projects: '*', admin: true, strictMedia: false, key: 'owner' });

/** A connected model: never admin, strict media, scoped to `projects` (default: every project of the owner). */
export function mcpActor(opts: { projects?: ProjectScope; owner?: string; key?: string } = {}): Actor {
  return Object.freeze({ kind: 'mcp', owner: opts.owner ?? DEFAULT_OWNER, projects: opts.projects ?? '*', admin: false, strictMedia: true, key: opts.key ?? 'mcp:local' });
}

/** A tenant's editor, REST API and CLI (REEL_TENANTS): every project of the tenant, never admin, strict media. */
export function tenantActor(tenant: string): Actor {
  return Object.freeze({ kind: 'user', owner: tenant, projects: '*', admin: false, strictMedia: true, key: `user:${tenant}` });
}

/** "a-1,b-2" -> those ids; "", "*" or nothing -> '*'. Invalid ids are dropped (an empty result scopes to nothing). */
export function parseScope(value: string | null | undefined): ProjectScope {
  const v = (value ?? '').trim();
  if (!v || v === '*') return '*';
  // ids of non-Latin names come percent-encoded in a header (X-Reel-Project) or a token list
  const decode = (x: string) => {
    try {
      return decodeURIComponent(x).normalize('NFC');
    } catch {
      return x;
    }
  };
  return new Set(v.split(/[\s,;]+/).map(decode).filter((x) => x && isProjectId(x)));
}

/** Both scopes at once (a session can narrow its token's scope, never widen it). */
export function narrowScope(a: ProjectScope, b: ProjectScope): ProjectScope {
  if (a === '*') return b;
  if (b === '*') return a;
  return new Set([...a].filter((x) => b.has(x)));
}

/** project id -> tenant, filled by the project store as it learns each project's folder (services/tenants.ts) */
const projectOwners = new Map<string, string>();
export function registerProjectOwner(projectId: string, owner: string): void {
  if (owner === DEFAULT_OWNER) projectOwners.delete(projectId);
  else projectOwners.set(projectId, owner);
}

/**
 * Which tenant owns a project: the tenant whose folder holds it (registered by the project store), else the owner. A
 * project store kept elsewhere (a database) sets its own resolver at start-up and every scope check below follows it.
 */
let ownerOf: (projectId: string) => string = (id) => projectOwners.get(id) ?? DEFAULT_OWNER;
export function setProjectOwnerResolver(fn: (projectId: string) => string): void {
  ownerOf = fn;
}
export function projectOwner(projectId: string): string {
  return ownerOf(projectId);
}

export function inScope(actor: Actor, id: string | null | undefined): boolean {
  if (!id) return false;
  if (ownerOf(id) !== actor.owner) return false;
  return actor.projects === '*' || actor.projects.has(id);
}

/** Out of scope looks exactly like a missing project (no probing of other tenants' ids). */
export function assertInScope(actor: Actor, id: string): void {
  if (!inScope(actor, id)) throw new HttpError(404, `project ${id} not found`);
}

/** The service layer's own check: the actor of the current call (services/principal.ts) may reach project `id`.
 * No actor = the server's own background work. */
export function checkReach(id: string): void {
  const a = currentActor();
  if (a) assertInScope(a, id);
}

/** May the current caller (or `actor`) reach project `id`? (No actor: the server itself, yes.) */
export function canReach(id: string | null | undefined, actor: Actor | null = currentActor()): boolean {
  return actor ? inScope(actor, id) : true;
}

/** Things of a tenant (uploads, trash entries, jobs without a project): the current caller's own only. */
export function canReachOwner(owner: string | null | undefined, actor: Actor | null = currentActor()): boolean {
  return actor ? (owner ?? DEFAULT_OWNER) === actor.owner : true;
}

/** Jobs of projects in scope only; the owner also sees server jobs (catalog, effect previews). */
export function jobsInScope(actor: Actor, jobs: JobInfo[]): JobInfo[] {
  return jobs.filter((j) => (j.project ? inScope(actor, j.project) : actor.admin));
}

export function assertJobInScope(actor: Actor, job: JobInfo): void {
  if (!(job.project ? inScope(actor, job.project) : actor.admin)) throw new HttpError(404, `job ${job.id} not found`);
}

/**
 * The token of a request: `Authorization: Bearer`, else `X-Reel-Token` (for clients whose Authorization header carries
 * a proxy's basic auth). Never a query parameter: a token in a URL ends up in logs, history and Referer headers.
 */
export function bearerOf(req: { headers: Record<string, unknown> }): string {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && /^bearer /i.test(auth)) return auth.slice(7).trim();
  const x = req.headers['x-reel-token'];
  return typeof x === 'string' ? x.trim() : '';
}

/** The configured token equal to `given` (constant-time per candidate), or null. */
export function matchToken(given: string, tokens: Iterable<string>): string | null {
  const a = Buffer.from(given);
  let hit: string | null = null;
  for (const t of tokens) {
    const b = Buffer.from(t);
    if (a.length === b.length && timingSafeEqual(a, b)) hit = t;
  }
  return given ? hit : null;
}

/**
 * The MCP actor of a session: the token's scope (REEL_MCP_TOKENS) or REEL_MCP_PROJECTS, narrowed by X-Reel-Project.
 * `owner`: the tenant the request authenticated as (a tenant token opens MCP on that tenant's projects only).
 */
export function mcpActorFor(cfg: Pick<Config, 'mcpProjects' | 'mcpTokens'>, opts: { token?: string | null; header?: string | null; owner?: string } = {}): Actor {
  const owner = opts.owner ?? DEFAULT_OWNER;
  const hit = owner === DEFAULT_OWNER && opts.token && cfg.mcpTokens?.size ? matchToken(opts.token, cfg.mcpTokens.keys()) : null;
  const bound = hit ? cfg.mcpTokens!.get(hit) : undefined;
  // REEL_MCP_PROJECTS names the owner's projects: a tenant's session starts from all of its own
  let scope = parseScope(bound ?? (owner === DEFAULT_OWNER ? cfg.mcpProjects : undefined));
  if (opts.header) scope = narrowScope(scope, parseScope(opts.header));
  // a session is counted per token (hashed: the key is written to the idea vault); no token = the local sessions
  const key = opts.token ? `mcp:${createHash('sha256').update(opts.token).digest('hex').slice(0, 16)}` : 'mcp:local';
  return mcpActor({ projects: scope, key, owner });
}

// ---------------------------------------------------------------------------------------------------------------
// paths
// ---------------------------------------------------------------------------------------------------------------

const PARENT = /(^|[\\/])\.\.([\\/]|$)/;
const SCHEME = /^([a-z][a-z0-9+.-]*:\/\/|data:|file:)/i;
const DRIVE = /^[a-zA-Z]:[\\/]/;

function realSync(p: string): string | null {
  try {
    return realpathSync.native(p);
  } catch {
    try {
      return realpathSync(p);
    } catch {
      return null;
    }
  }
}

/** The real location of `p`: symlinks and junctions resolved on the longest part that exists. */
export function realResolve(p: string): string {
  let cur = path.resolve(p);
  const rest: string[] = [];
  for (;;) {
    const r = realSync(cur);
    if (r) return path.join(r, ...rest.reverse());
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.push(path.basename(cur));
    cur = up;
  }
}

/** Is `p` really (after symlinks / junctions) inside one of `roots`? */
export function realInside(roots: string[], p: string): boolean {
  const rp = realResolve(p);
  return roots.some((r) => isInside(realResolve(r), rp));
}

function pathProblem(p: unknown): string | null {
  if (typeof p !== 'string' || !p.trim()) return 'give a path';
  if (p.includes('\0')) return 'the path contains a NUL character';
  if (PARENT.test(p)) return 'paths with ".." are not accepted';
  if (!path.isAbsolute(p) && !DRIVE.test(p)) return 'give an absolute path';
  return null;
}

/** The roots a project may be opened from / files may be copied from (uploads included). A tenant: its own folder. */
export function mediaRootsOf(cfg: Config, owner: string = DEFAULT_OWNER): string[] {
  if (owner !== DEFAULT_OWNER) return cfg.tenantRoot ? [tenantDir(cfg.tenantRoot, owner)] : [];
  return [...cfg.mediaRoots, cfg.uploadRoot];
}

/** Folders an actor's media must never come from: the server state and (for the owner) the tenants' folders. */
function closedRoots(cfg: Config, owner: string): string[] {
  return [cfg.stateDir, ...(owner === DEFAULT_OWNER && cfg.tenantRoot ? [cfg.tenantRoot] : [])];
}

/**
 * What open_project may open for this actor: the folder of a project in scope (by id), or - for an actor that may
 * see every project of its owner - a video / project folder inside the media roots or the uploads folder. The owner
 * (editor, CLI) may still open any path.
 */
export async function openTarget(studio: Studio, actor: Actor, source: string): Promise<string> {
  if (isProjectId(source) && !path.isAbsolute(source)) {
    assertInScope(actor, source);
    return (await studio.projects.resolve(source)).dir;
  }
  source = localPath(source);
  // the owner's editor and CLI open any of the owner's files, never a tenant's folder or the server state
  if (actor.admin) {
    if (typeof source === 'string' && source.trim() && realInside(closedRoots(studio.cfg, actor.owner), path.resolve(source))) {
      throw new HttpError(403, 'that folder is not a place projects are opened from');
    }
    return source;
  }
  const bad = pathProblem(source);
  if (bad) throw new HttpError(400, `${bad}: give a project id (list_projects) or a video inside the media folders`);
  const abs = path.resolve(source);
  const roots = mediaRootsOf(studio.cfg, actor.owner);
  if (!realInside(roots, abs) || realInside(closedRoots(studio.cfg, actor.owner), abs)) {
    throw new HttpError(403, 'only videos inside the media folders (or uploaded to the server) can be opened; upload the video in the editor, or give a project id from list_projects');
  }
  // the project this path maps to must be in scope (a session bound to one project cannot create others)
  const dir = /\.studio$/i.test(abs)
    ? abs
    : /\.studio$/i.test(path.basename(path.dirname(abs)))
      ? path.dirname(abs)
      : SOURCE_EXT.includes(path.extname(abs).toLowerCase())
        ? path.join(path.dirname(abs), path.basename(abs, path.extname(abs)) + '.studio')
        : abs;
  assertInScope(actor, projectId(dir));
  return abs;
}

/**
 * A server file add_asset may copy into a project: inside the media roots / uploads (or, for an actor bound to some
 * projects, only inside that project's folder), never in the server state, an asset type, a regular file.
 */
export function assetSource(studio: Studio, actor: Actor, ref: ProjectRef, p: string): string {
  p = localPath(p);
  const bad = pathProblem(p);
  if (bad) throw new HttpError(400, bad);
  const abs = path.resolve(p);
  const roots = actor.projects === '*' ? [...mediaRootsOf(studio.cfg, actor.owner), ref.dir] : [ref.dir];
  if (!realInside(roots, abs) || (!realInside([ref.dir], abs) && realInside(closedRoots(studio.cfg, actor.owner), abs))) {
    throw new HttpError(403, `${abs} is outside the media folders of this server; send the file as data (base64) or upload it (POST /api/uploads purpose=asset)`);
  }
  // never another project's files: its edit folder or its source video (this project's own are fine)
  if (!realInside([ref.dir], abs) && !(ref.source && normPath(realResolve(ref.source)) === normPath(realResolve(abs)))) {
    const dirs = path.dirname(abs).split(/[\\/]/);
    const stem = path.basename(abs, path.extname(abs));
    if (dirs.some((d) => /\.studio$/i.test(d)) || existsSync(path.join(path.dirname(abs), `${stem}.studio`))) {
      throw new HttpError(403, `${path.basename(abs)} belongs to another project: projects never read each other's files`);
    }
  }
  let st;
  try {
    st = statSync(abs);
  } catch {
    throw new HttpError(404, `no file at ${abs} on the server`);
  }
  if (!st.isFile()) throw new HttpError(400, `${abs} is not a file`);
  const ext = path.extname(abs).toLowerCase();
  if (!ASSET_EXT.has(ext)) throw new HttpError(415, `"${ext || 'no extension'}" files cannot be added to a project`);
  return abs;
}

/**
 * Renders and exports are written only next to the project (finals), in its exports/ folder or inside it, and never
 * over a source video: not this project's, not another project's (also when a link points there).
 */
export function assertSafeOutput(studio: Studio, ref: ProjectRef, out: string): void {
  const abs = path.resolve(out);
  const places = [ref.dir, exportsDir(ref), path.dirname(ref.dir)];
  if (!places.some((d) => normPath(path.dirname(abs)) === normPath(d) || isInside(ref.dir, abs))) {
    throw new HttpError(500, `refused to write ${abs}: outside the project and its exports folder`);
  }
  const real = realResolve(abs);
  const sources = new Set<string>();
  for (const r of [ref, ...studio.projects.knownRefs()]) {
    if (!r.source) continue;
    sources.add(normPath(r.source));
    sources.add(normPath(realResolve(r.source)));
  }
  const sibling = (f: string) => {
    // a video that has a <stem>.studio folder next to it is some project's original, known to this server or not
    if (!SOURCE_EXT.includes(path.extname(f).toLowerCase())) return false;
    try {
      return statSync(path.join(path.dirname(f), path.basename(f, path.extname(f)) + '.studio')).isDirectory();
    } catch {
      return false;
    }
  };
  if (sources.has(normPath(abs)) || sources.has(normPath(real)) || sibling(abs) || sibling(real)) {
    throw new HttpError(409, `refused to write ${path.basename(abs)}: that file is the original video of a project`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// media references
// ---------------------------------------------------------------------------------------------------------------

/** Keys that hold files whatever the catalog says (older plans, effects added later, other lanes). */
const MEDIA_KEYS = new Set(['images', 'image', 'source', 'src', 'file', 'files', 'video', 'clip', 'broll', 'path', 'lut', 'music', 'audio_file', 'font_file', 'mask', 'words_file', 'media']);

/** "C:/a.png", "\\\\host\\share", "/srv/x.mp4", "file:..", "http://..": a value that points at a file or a url */
function looksLikePath(v: string): boolean {
  const s = v.trim();
  if (DRIVE.test(s) || /^[\\/]{2}/.test(s) || SCHEME.test(s)) return true;
  return /^\/[^\s]/.test(s) && /\.[a-z0-9]{2,5}(@[\d.]+)?$/i.test(s);
}

function splitItems(v: string): { item: string; file: string }[] {
  return v
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((item) => {
      const at = item.lastIndexOf('@');
      const t = at >= 0 ? item.slice(at + 1) : '';
      const timed = at >= 0 && t.trim() !== '' && Number.isFinite(Number(t));
      return { item, file: timed ? item.slice(0, at) : item };
    });
}

export interface MediaScope {
  /** problems of one value (a media param, music.file, an edl entry) */
  value(v: unknown, where: string): Problem[];
  /** problems of the plan's clips (every clip, or the given ids) and of its top-level settings */
  plan(plan: Plan, clips?: Iterable<string> | null): (Problem & { clipId?: string })[];
  /** a settings patch (set_settings) or any other object: music.file and every path-like string */
  object(obj: unknown, where: string): Problem[];
}

/**
 * The media check for an actor in a project: null for the owner (the editor UI picks files through uploads).
 * References already in the project's plan stay valid (the owner put them there), new ones must be inside the project.
 */
export async function mediaScope(studio: Studio, actor: Actor, ref: ProjectRef): Promise<MediaScope | null> {
  if (!actor.strictMedia) return null;
  const catalog = await studio.catalog.get().catch(() => null);
  const current = await studio.projects.readPlan(ref).catch(() => null);
  return buildMediaScope(studio.cfg, ref, catalog, current);
}

export function buildMediaScope(cfg: Config, ref: ProjectRef, catalog: Catalog | null, current: Plan | null): MediaScope {
  const roots = [ref.dir, path.join(cfg.repoRoot, 'library')];
  const source = ref.source ? normPath(realResolve(ref.source)) : null;
  const idx = specIndex(catalog);
  const known = new Set<string>();

  const absOf = (file: string): string | null => {
    if (path.isAbsolute(file) || DRIVE.test(file)) return path.resolve(file);
    if (PARENT.test(file)) return null;
    // a relative name is a file of the project (assets/ first, like the clip checks)
    const inAssets = path.join(ref.dir, 'assets', file);
    try {
      statSync(inAssets);
      return inAssets;
    } catch {
      return path.join(ref.dir, file);
    }
  };
  const allowed = (item: string, file: string): string | null => {
    if (known.has(item)) return null;
    if (!file) return null; // "@t": a frame of this video
    if (file.includes('\0')) return 'contains a NUL character';
    if (SCHEME.test(file) && !DRIVE.test(file)) return 'urls are not media: download it into the project with add_asset first';
    const abs = absOf(file);
    if (!abs) return 'paths with ".." are not accepted';
    if (known.has(normPath(abs))) return null;
    if (source && normPath(realResolve(abs)) === source) return null;
    if (realInside(roots, abs)) return null;
    return 'is outside this project';
  };
  const value = (v: unknown, where: string, all = true): Problem[] => {
    if (typeof v !== 'string' || !v.trim()) return [];
    const out: Problem[] = [];
    for (const { item, file } of splitItems(v)) {
      if (!all && !looksLikePath(file)) continue;
      const why = allowed(item, file);
      if (why) {
        out.push({
          path: where,
          msg: `"${item}" ${why}`,
          hint: 'media must be "@t" frames of this video, files added with add_asset (the project assets), the project\'s own source video, or the bundled library (list_music)',
        });
      }
    }
    return out;
  };
  /** [key, value, check every item?] of a clip's file-like params */
  const clipValues = (c: Clip): [string, unknown, boolean][] => {
    const spec = idx.get(c.fx);
    const types = new Map((spec?.params ?? []).map((p) => [p.key, p.type]));
    const out: [string, unknown, boolean][] = [];
    for (const [k, v] of Object.entries(c)) {
      if (CLIP_KEYS.has(k) || isUiKey(k) || typeof v !== 'string') continue;
      const type = types.get(k);
      if (type === 'media' || (MEDIA_KEYS.has(k) && (type === undefined || type === 'media'))) out.push([k, v, true]);
      else if (k === 'words' && /\.json$/i.test(v.trim())) out.push([k, v, true]);
      else if (type === undefined && !GENERIC_PARAMS[k] && !(c.fx === 'media' && MEDIA_CLIP_PARAMS[k])) out.push([k, v, false]);
    }
    return out;
  };
  const object = (obj: unknown, where: string, depth = 0): Problem[] => {
    if (depth > 6 || obj === null || obj === undefined) return [];
    if (typeof obj === 'string') return value(obj, where, false);
    if (Array.isArray(obj)) return obj.flatMap((x, i) => object(x, `${where}[${i}]`, depth + 1));
    if (typeof obj !== 'object') return [];
    const out: Problem[] = [];
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const at = where ? `${where}.${k}` : k;
      if (typeof v === 'string' && (MEDIA_KEYS.has(k) || (where === 'music' && k === 'file'))) out.push(...value(v, at));
      else out.push(...object(v, at, depth + 1));
    }
    return out;
  };
  const settingsOf = (plan: Plan) => {
    const { effects: _e, ...rest } = plan;
    return rest;
  };

  // what the project already references is the owner's choice: kept as it is
  if (current) {
    const remember = (v: unknown) => {
      if (typeof v !== 'string') return;
      for (const { item, file } of splitItems(v)) {
        known.add(item);
        const abs = file ? absOf(file) : null;
        if (abs) known.add(normPath(abs));
      }
    };
    for (const c of current.effects) for (const [, v] of clipValues(c)) remember(v);
    const walk = (o: unknown, depth = 0): void => {
      if (depth > 6 || o === null || o === undefined) return;
      if (typeof o === 'string') return remember(o);
      if (typeof o === 'object') for (const v of Object.values(o as Record<string, unknown>)) walk(v, depth + 1);
    };
    walk(settingsOf(current));
  }

  return {
    value: (v, where) => value(v, where),
    object: (obj, where) => object(obj, where),
    plan(plan, clips) {
      const only = clips ? new Set(clips) : null;
      const out: (Problem & { clipId?: string })[] = [];
      for (const c of plan.effects) {
        if (only && !only.has(c.id)) continue;
        for (const [k, v, all] of clipValues(c)) out.push(...value(v, `params.${k}`, all).map((p) => ({ ...p, clipId: c.id })));
      }
      out.push(...object(settingsOf(plan), ''));
      return out;
    },
  };
}
