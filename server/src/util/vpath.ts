// Server paths never leave the server. Every response (REST JSON, errors, WebSocket events, MCP results, job logs)
// shows a file of a known folder as `<root>:/<path inside it>` - `media:/clip.mp4`, `uploads:/a.mp4`,
// `library:/music/x.mp3` - and every request turns those names back into the server's own paths before anything
// reads them (REST bodies and queries, MCP arguments). Clients keep working with what they were given (the editor
// puts `media:/clip.mp4` in a plan, the server stores the real path), and nobody learns where the server keeps
// anything. Roots: the media folders, the uploads folder, the tenants' folder, the bundled library, the state dir,
// the app, the temp dir, the home dir, REEL_PATH_MAP targets, and the folders of projects opened elsewhere.
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

interface Root {
  name: string;
  dir: string;
  out: RegExp;
  in: RegExp;
  fwd: string;
}

const WIN = process.platform === 'win32';
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** names a root must never take (url schemes, drive letters are single letters anyway) */
const RESERVED = new Set(['http', 'https', 'data', 'file', 'blob', 'ws', 'wss', 'mailto', 'javascript', 'about', 'project', 'library-id']);
/** a URL of this server at that point of a string: `/media/<project id>[/...]` or `/api/...` */
const SERVER_URL = /^\/(?:api\/|media\/[^/?#.\s]+-[0-9a-f]{8}(?:[/?#]|$))/;
/** the character before a root that makes it the start of a path (not the middle of another one) */
const BEFORE = '(?<![\\w.~:/\\\\@-])';

export class VirtualPaths {
  private roots: Root[] = [];
  private names = new Set<string>();
  private dynamicKey = '';
  private refreshedAt = 0;

  /** `entries`: [name, dir] in priority order; `dynamic`: more folders (projects opened outside the roots). */
  constructor(
    entries: [string, string | undefined][],
    private dynamic: () => string[] = () => [],
  ) {
    for (const [name, dir] of entries) if (dir) this.add(name, dir);
  }

  /** Register a root; returns its name (a free variant when taken). */
  add(name: string, dir: string): string | null {
    const abs = path.resolve(dir);
    // a whole drive / filesystem root is never one folder of the server
    if (abs === path.parse(abs).root) return null;
    const fwd = abs.replace(/\\/g, '/');
    if (this.roots.some((r) => (WIN ? r.fwd.toLowerCase() === fwd.toLowerCase() : r.fwd === fwd))) return null;
    let base = name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'dir';
    if (/^[a-z]$/.test(base) || /^\d/.test(base) || RESERVED.has(base)) base = `dir-${base}`;
    let n = base;
    for (let i = 2; this.names.has(n); i++) n = `${base}${i}`;
    const forms = [...new Set([abs, fwd, WIN ? abs.replace(/\//g, '\\') : abs])].map(escapeRe);
    const out = new RegExp(`${BEFORE}(?:${forms.join('|')})(?=[\\\\/]|$|[^\\w.~-])`, WIN ? 'gi' : 'g');
    const inn = new RegExp(`${BEFORE}${escapeRe(n)}:(?=/|$)`, 'g');
    this.roots.push({ name: n, dir: abs, out, in: inn, fwd });
    // longest first: a folder inside another one wins (uploads inside media)
    this.roots.sort((a, b) => b.fwd.length - a.fwd.length);
    this.names.add(n);
    return n;
  }

  private refresh(): void {
    // at most every 2 s: the list of projects changes rarely, strings are mapped by the thousand
    const now = Date.now();
    if (now - this.refreshedAt < 2000) return;
    this.refreshedAt = now;
    const dirs = this.dynamic();
    const key = dirs.join('\n');
    if (key === this.dynamicKey) return;
    this.dynamicKey = key;
    for (const d of dirs) {
      const fwd = path.resolve(d).replace(/\\/g, '/');
      if (this.roots.some((r) => isUnder(r.fwd, fwd))) continue;
      // a stable name per folder (the same after a restart): its name and a short hash of where it is
      this.add(`${path.basename(fwd)}-${createHash('sha1').update(fwd).digest('hex').slice(0, 4)}`, d);
    }
  }

  /** The client form of a string: every server path of a known folder as `<root>:/...`. */
  toClient(s: string): string {
    if (s.length < 2 || !(s.includes('/') || s.includes('\\'))) return s;
    this.refresh();
    let out = s;
    for (const r of this.roots) {
      r.out.lastIndex = 0;
      if (!r.out.test(out)) continue;
      r.out.lastIndex = 0;
      // the server's own URLs (/media/<project id>/..., /api/...) are not files, also where a root is /media itself
      out = out.replace(r.out, (m: string, offset: number, all: string) => (SERVER_URL.test(all.slice(offset)) ? m : `${r.name}:`));
      // Windows separators after the root: forward slashes in the client form
      if (WIN) out = out.replace(new RegExp(`(${escapeRe(r.name)}:)((?:\\\\[^\\\\/\\s"'|,;<>]+)+)`, 'g'), (_m, a: string, b: string) => a + b.replace(/\\/g, '/'));
    }
    return out;
  }

  /** The server form of a string from a client: `<root>:/...` back to the real path. */
  toServer(s: string): string {
    if (s.length < 2 || !s.includes(':')) return s;
    this.refresh();
    let out = s;
    for (const r of this.roots) {
      r.in.lastIndex = 0;
      if (!r.in.test(out)) continue;
      r.in.lastIndex = 0;
      out = out.replace(r.in, r.fwd);
    }
    return out;
  }

  /** `toClient` on every string (and key) of a JSON-like value; returns a new value, the input is not changed. */
  clientDeep<T>(v: T): T {
    return mapDeep(v, (s) => this.toClient(s)) as T;
  }

  /** `toServer` on every string of a JSON-like value (keys too). */
  serverDeep<T>(v: T): T {
    return mapDeep(v, (s) => this.toServer(s)) as T;
  }

  /** [name, dir] of every root (tests, diagnostics on the server itself; never sent to a client). */
  list(): [string, string][] {
    this.refreshedAt = 0;
    this.refresh();
    return this.roots.map((r) => [r.name, r.dir]);
  }
}

function isUnder(root: string, p: string): boolean {
  const a = WIN ? root.toLowerCase() : root;
  const b = WIN ? p.toLowerCase() : p;
  return b === a || b.startsWith(a.endsWith('/') ? a : `${a}/`);
}

function mapDeep(v: unknown, fn: (s: string) => string, depth = 0): unknown {
  if (typeof v === 'string') return fn(v);
  if (v === null || typeof v !== 'object' || depth > 64) return v;
  if (Buffer.isBuffer(v) || ArrayBuffer.isView(v)) return v;
  if (Array.isArray(v)) {
    let changed = false;
    const out = v.map((x) => {
      const y = mapDeep(x, fn, depth + 1);
      if (y !== x) changed = true;
      return y;
    });
    return changed ? out : v;
  }
  if (v instanceof Date) return v;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) {
    // a class instance (an error, a stream): only its own JSON form matters, and only plain data is mapped
    const j = (v as { toJSON?: () => unknown }).toJSON;
    return typeof j === 'function' ? mapDeep(j.call(v), fn, depth + 1) : v;
  }
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const k2 = fn(k);
    const y = mapDeep(x, fn, depth + 1);
    if (k2 !== k || y !== x) changed = true;
    out[k2] = y;
  }
  return changed ? out : v;
}

/** The roots of a server: what its responses may name (by root) and its requests may use. */
export function serverRoots(cfg: {
  mediaRoots: string[];
  uploadRoot: string;
  tenantRoot?: string;
  repoRoot: string;
  stateDir: string;
}, pathMapTargets: string[] = []): [string, string | undefined][] {
  return [
    ['uploads', cfg.uploadRoot],
    ['tenants', cfg.tenantRoot],
    ...cfg.mediaRoots.map((r, i): [string, string] => [i === 0 ? 'media' : `media${i + 1}`, r]),
    ['library', path.join(cfg.repoRoot, 'library')],
    ...pathMapTargets.map((d): [string, string] => [path.basename(d) || 'mapped', d]),
    ['state', cfg.stateDir],
    ['app', cfg.repoRoot],
    ['tmp', os.tmpdir()],
    ['home', os.homedir()],
  ];
}
