import path from 'node:path';

/**
 * Path mapping between the machine that wrote a project and the one reading it (REEL_PATH_MAP).
 *
 * Projects store absolute paths (plan params such as `images`, `words`, `src`, `music.file`; versions.json `final`;
 * analysis.json `video`). They were written on Windows (`C:/Users/me/Videos/a.studio/words_out.json`). In a Linux
 * container the same folder is mounted somewhere else (`/media`), so every path is translated at the I/O boundary:
 *
 *   read  (JSON from disk, plans and paths from clients)  stored form -> local form   (`toLocal`)
 *   write (JSON to disk)                                  local form  -> stored form  (`toStore`)
 *
 * Files keep the form they were written in, so the Windows app and the container can work on the same folder.
 *
 * REEL_PATH_MAP = "from=to;from2=to2" (also newline-separated). `from` is matched as a path prefix on whole segments:
 * Windows-style prefixes (drive letter or UNC) case-insensitively and with either slash, posix prefixes exactly.
 * `*` in `from` matches inside one segment (any user folder, any `reel-studio...` checkout). The first matching entry
 * wins, so list the specific ones first. Writing back uses the first entry without `*` whose `to` matches.
 * Without REEL_PATH_MAP every function here is the identity.
 */

export interface PathRule {
  from: string;
  to: string;
  win: boolean;
  wildcard: boolean;
  re: RegExp;
}

const WIN = /^(?:[A-Za-z]:[\\/]|\\\\|\/\/[^/])/;

const trimSlash = (p: string) => (p.length > 1 ? p.replace(/[\\/]+$/, '') : p);
const escapeRe = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

/** A Windows-looking path (drive letter or UNC), whatever the slashes. */
export function isWinPath(p: string): boolean {
  return WIN.test(p);
}

export function parsePathMap(value: string | undefined): PathRule[] {
  const rules: PathRule[] = [];
  for (const part of (value ?? '').split(/[;\n]/)) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const rawFrom = part.slice(0, i).trim();
    const rawTo = part.slice(i + 1).trim();
    if (!rawFrom || !rawTo) continue;
    const win = isWinPath(rawFrom);
    const from = trimSlash(win ? rawFrom.replace(/\\/g, '/') : rawFrom);
    const to = trimSlash(isWinPath(rawTo) ? rawTo.replace(/\\/g, '/') : rawTo);
    const wildcard = from.includes('*');
    const body = from.split('*').map(escapeRe).join('[^/]*');
    rules.push({ from, to, win, wildcard, re: new RegExp(`^${body}(?=/|$)`, win ? 'i' : '') });
  }
  return rules;
}

export class PathMap {
  readonly rules: PathRule[];

  constructor(value: string | PathRule[] | undefined) {
    this.rules = Array.isArray(value) ? value : parsePathMap(value);
  }

  get empty(): boolean {
    return this.rules.length === 0;
  }

  /** One path (no `|` lists): stored form -> local form. Unmatched input is returned unchanged. */
  localPath(p: string): string {
    if (this.empty || !p) return p;
    const lead = p.length - p.trimStart().length;
    const s = p.trim();
    const norm = isWinPath(s) ? s.replace(/\\/g, '/') : s;
    for (const r of this.rules) {
      const m = r.re.exec(norm);
      if (m) return p.slice(0, lead) + r.to + norm.slice(m[0].length);
    }
    return p;
  }

  /** One path: local form -> stored form (only entries without wildcards can be reversed). */
  storePath(p: string): string {
    if (this.empty || !p) return p;
    const lead = p.length - p.trimStart().length;
    const s = p.trim();
    const norm = isWinPath(s) ? s.replace(/\\/g, '/') : s;
    for (const r of this.rules) {
      if (r.wildcard) continue;
      const cmp = isWinPath(r.to) ? norm.toLowerCase() : norm;
      const to = isWinPath(r.to) ? r.to.toLowerCase() : r.to;
      if (cmp === to || cmp.startsWith(to + '/')) return p.slice(0, lead) + r.from + norm.slice(r.to.length);
    }
    return p;
  }

  /** A string value: a path, a media list (`a.mp4@3|b.png|@4`) or JSON text holding paths (comment avatars). */
  private mapString(s: string, one: (p: string) => string): string {
    if (/^\s*[[{]/.test(s)) {
      try {
        const parsed = JSON.parse(s) as unknown;
        const next = this.mapValue(parsed, one);
        return next === parsed ? s : JSON.stringify(next);
      } catch {
        /* not JSON: a plain string */
      }
    }
    if (!s.includes('|')) return one(s);
    const parts = s.split('|');
    const mapped = parts.map(one);
    return mapped.some((m, i) => m !== parts[i]) ? mapped.join('|') : s;
  }

  /** Deep copy-on-write: returns the same object when nothing changed. */
  private mapValue(v: unknown, one: (p: string) => string): unknown {
    if (typeof v === 'string') return this.mapString(v, one);
    if (Array.isArray(v)) {
      let out: unknown[] | null = null;
      for (let i = 0; i < v.length; i++) {
        const n = this.mapValue(v[i], one);
        if (n !== v[i]) (out ??= v.slice())[i] = n;
      }
      return out ?? v;
    }
    if (v && typeof v === 'object') {
      let out: Record<string, unknown> | null = null;
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        const n = this.mapValue(x, one);
        if (n !== x) (out ??= { ...(v as Record<string, unknown>) })[k] = n;
      }
      return out ?? v;
    }
    return v;
  }

  /** Every path inside a JSON value, stored form -> local form. */
  toLocal<T>(v: T): T {
    return this.empty ? v : (this.mapValue(v, (p) => this.localPath(p)) as T);
  }

  /** Every path inside a JSON value, local form -> stored form. */
  toStore<T>(v: T): T {
    return this.empty ? v : (this.mapValue(v, (p) => this.storePath(p)) as T);
  }

  /**
   * The path a project id is hashed from: the stored form, normalised the way the Windows server does it, so a
   * project keeps its id (links, MCP scopes) when the same folder is served from a container.
   */
  idKey(dir: string): string {
    const abs = path.resolve(dir);
    const stored = this.storePath(abs.replace(/\\/g, '/'));
    if (isWinPath(stored)) return path.win32.resolve(stored).toLowerCase();
    return process.platform === 'win32' ? abs.toLowerCase() : abs;
  }
}

let cached: { key: string | undefined; map: PathMap } | null = null;

/** The process-wide map from REEL_PATH_MAP (re-read when the variable changes, so tests can set it). */
export function pathMap(): PathMap {
  const key = process.env.REEL_PATH_MAP;
  if (!cached || cached.key !== key) cached = { key, map: new PathMap(key) };
  return cached.map;
}

/** A path from a client or a file, in this machine's form. */
export function localPath(p: string): string {
  return pathMap().localPath(p);
}
