import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseSceneLimits } from './services/sceneLimits.js';
import { NO_QUOTAS, parseQuotas, parseTenants, type Quotas, type Tenant } from './services/tenants.js';

export interface Config {
  /** Repository root: the engine runs from here (`python -m studio ...`). */
  repoRoot: string;
  /** Python interpreter used for the engine (the project venv by default). */
  python: string;
  /** Folders scanned for `<stem>.studio/` projects. */
  mediaRoots: string[];
  host: string;
  port: number;
  /** When set, REST and MCP-over-HTTP require `Authorization: Bearer <token>`. */
  token: string | undefined;
  /** Built editor (served at /) when present. */
  webDist: string;
  /** Server state: registry of projects opened outside the media roots, catalog cache. */
  stateDir: string;
  /** Watch project files and push external edits to editors. */
  watch: boolean;
  /** Poll for file changes instead of native events (REEL_WATCH_POLL=1, or a poll interval in ms): needed when the
   * media folder is a bind mount whose host-side edits raise no inotify events (Docker Desktop on Windows / macOS). */
  watchPoll: number;
  /** Host names /mcp accepts (REEL_ALLOWED_HOSTS, comma-separated): DNS-rebinding protection when the server binds
   * every interface but is only published on loopback (a container). Empty: only checked on a loopback bind. */
  allowedHosts: string[];
  /** Origins allowed to call the API, media, events and MCP from a browser (REEL_ALLOWED_ORIGINS, comma-separated,
   * e.g. https://reel.example.com, or "self"). When set, a browser request must come from the page's own host
   * (Origin host = Host / X-Forwarded-Host) or one of these; anything else is refused (CSRF / cross-site WebSocket
   * protection behind a proxy with basic auth). Empty: no Origin check (local use, the Vite dev proxy). */
  allowedOrigins: string[];
  /** Public base URL behind a reverse proxy (REEL_PUBLIC_URL, e.g. https://reel.example.com): used in openapi.json. */
  publicUrl?: string;
  /** Where finished uploads of new videos go (default `<first media root>/uploads`). */
  uploadRoot: string;
  /** Largest accepted upload in bytes (UPLOAD_MAX, e.g. "20GB"). */
  uploadMax: number;
  /** Unfinished uploads are deleted after this many hours without progress. */
  uploadTtlHours: number;
  /** Projects MCP sessions may reach (REEL_MCP_PROJECTS: comma-separated ids; empty or "*" = every project of the owner). */
  mcpProjects?: string;
  /** MCP-only bearer tokens bound to projects (REEL_MCP_TOKENS: "token=id1,id2;token2=*"); they open /mcp and nothing else. */
  mcpTokens?: Map<string, string>;
  /** Calls per hour per token of the scene tools (REEL_SCENE_LIMITS="build_scene=30,scene_brief=60,get_scene_guide=120,list_scene_templates=120"). */
  sceneLimits?: Record<string, number>;
  /** Scene lint at the end of build_scene (REEL_SCENE_LINT=off disables it; lint_scene keeps working). */
  sceneLint?: 'auto' | 'off';
  /** Tenants of a shared server (REEL_TENANTS, services/tenants.ts): id -> hashed tokens and quotas. */
  tenants?: Map<string, Tenant>;
  /** Where each tenant's folder lives (REEL_TENANT_ROOT, default `<first media root>/tenants`). */
  tenantRoot?: string;
  /** Limits of the owner's own work (REEL_OWNER_QUOTAS; default none). Tenants: REEL_QUOTAS / per tenant. */
  ownerQuotas?: Quotas;
  /**
   * Peers that count as this machine besides loopback (REEL_LOCAL_PEERS: IPs, CIDRs, or "gateway" = the container's
   * default gateway, which is how a port published on the host's loopback reaches a container). A call from a local
   * peer, with a local Host and no proxy headers, needs no token when REEL_TOKEN is unset.
   */
  localPeers?: string[];
  /** Lifetime of an editor sign-in cookie in hours (REEL_SESSION_HOURS, default 168 = 7 days). */
  sessionHours?: number;
  /** Calls from this machine need no token even when REEL_TOKEN is set (REEL_LOCAL_OPEN=1: a VPS whose own
   * SSH tunnel and checks stay token-free while everything through the proxy signs in). */
  localOpen?: boolean;
  /** A reverse proxy that already signs people in (the team VPS: Traefik basic auth) adds the header X-Reel-Proxy with
   * this secret (REEL_PROXY_SECRET); a call carrying it is the owner. The proxy overwrites whatever a client sends. */
  proxySecret?: string;
}

/** Where the engine downloads catalogue fonts and the server serves them from (REEL_FONT_CACHE, default
 * <state dir>/fonts); the engine also reads the read-only setup cache vendor/fonts/cache. */
export function fontCacheDir(cfg: Pick<Config, 'stateDir'>): string {
  return path.resolve(process.env.REEL_FONT_CACHE || path.join(cfg.stateDir, 'fonts'));
}

/** Largest user font file in bytes (REEL_FONT_MAX, e.g. "20MB"; default 20 MB). */
export function fontMax(): number {
  return parseSize(process.env.REEL_FONT_MAX, 20 * 1024 ** 2);
}

/** Variables an engine / ffmpeg process may inherit, by exact name (system, locale, temp, GPU, thread counts). */
const ENV_NAMES = new Set([
  'PATH', 'PATHEXT', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LANGUAGE', 'TZ', 'TMPDIR', 'TEMP', 'TMP', 'SHELL',
  'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432',
  'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS',
  'LD_LIBRARY_PATH', 'DYLD_LIBRARY_PATH', 'DYLD_FALLBACK_LIBRARY_PATH', 'FONTCONFIG_PATH', 'FONTCONFIG_FILE', 'VIRTUAL_ENV',
  'REEL_ROOT', 'REEL_PYTHON', 'REEL_STATE_DIR', 'REEL_PATH_MAP', 'REEL_FONT_CACHE', 'REEL_FONT_FETCH', 'REEL_TEXT_LANG',
  'REEL_VARIANT', 'REEL_CHROME', 'REEL_FETCH_MODELS', 'REEL_FETCH_MUSIC', 'MEDIA_ROOTS',
]);
/** ... and by prefix: locale, the engine's own switches, Python, math libraries, GPUs, model caches. */
const ENV_PREFIXES = ['LC_', 'RS_', 'PYTHON', 'OMP_', 'MKL_', 'OPENBLAS_', 'NUMEXPR_', 'CUDA_', 'NVIDIA_', 'HF_', 'XDG_', 'OPENVINO', 'ORT_', 'ONNX'];
/** Never passed on, whatever the name above says: credentials. */
const ENV_SECRET = /TOKEN|SECRET|PASSW|PASSWD|CREDENTIAL|COOKIE|SESSION|AUTH|PRIVATE|API_?KEY|ACCESS_?KEY|_DSN$|DATABASE_URL/i;

/** The inherited part of an engine environment: an allowlist of `env`, never a credential (REEL_TOKEN, tenant tokens,
 * cloud keys). Exported for the tests. */
export function cleanEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined || ENV_SECRET.test(k)) continue;
    const up = k.toUpperCase();
    if (ENV_NAMES.has(up) || ENV_PREFIXES.some((p) => up.startsWith(p))) out[k] = v;
  }
  return out;
}

/** Environment of an engine process: an allowlist of the server's own (cleanEnv), UTF-8 in and out, and the font
 * cache the server serves from. */
export function engineEnv(cfg: Pick<Config, 'stateDir'> | null | undefined, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    ...cleanEnv(),
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
    ...(cfg?.stateDir ? { REEL_FONT_CACHE: fontCacheDir(cfg) } : {}),
    ...extra,
  };
}

/** "tokA=proj-1,proj-2;tokB=*" -> token -> scope */
export function parseMcpTokens(value: string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (value ?? '').split(';')) {
    const i = part.indexOf('=');
    const tok = (i >= 0 ? part.slice(0, i) : part).trim();
    if (tok.length >= 16) out.set(tok, i >= 0 ? part.slice(i + 1).trim() : '*');
  }
  return out;
}

/** "https://a.com, http://b:8080/" -> ["https://a.com", "http://b:8080"] (scheme + host + port, lower-case). */
export function parseOrigins(value: string | undefined): string[] {
  const out: string[] = [];
  for (const part of (value ?? '').split(',')) {
    const t = part.trim();
    if (!t) continue;
    if (t.toLowerCase() === 'self') {
      out.push('self');
      continue;
    }
    try {
      out.push(new URL(t).origin.toLowerCase());
    } catch {
      /* ignored: not an origin */
    }
  }
  return out;
}

/** REEL_WATCH_POLL: unset/0 = native events, 1 = poll every second, N >= 100 = poll every N ms. */
export function parseWatchPoll(value: string | undefined): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n === 1 ? 1000 : Math.max(100, Math.round(n));
}

/** "20GB", "500 MB", "1073741824" -> bytes. */
export function parseSize(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(b|k|kb|m|mb|g|gb|t|tb)?\s*$/i.exec(value);
  if (!m) return fallback;
  const unit = (m[2] ?? 'b').toLowerCase()[0]!;
  const mult = { b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 }[unit] ?? 1;
  return Math.floor(Number(m[1]) * mult);
}

const here = path.dirname(fileURLToPath(import.meta.url));
/** server/ (works from src/ under tsx and from dist/ after a build). */
export const SERVER_DIR = path.resolve(here, '..');

export const DEFAULT_PORT = 5178;

function defaultPython(repoRoot: string): string {
  const win = path.join(repoRoot, '.venv', 'Scripts', 'python.exe');
  const posix = path.join(repoRoot, '.venv', 'bin', 'python');
  if (process.platform === 'win32') return existsSync(win) ? win : 'python';
  return existsSync(posix) ? posix : 'python3';
}

function defaultStateDir(): string {
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, 'reel-studio');
  return path.join(os.homedir(), '.reel-studio');
}

export function splitRoots(value: string | undefined): string[] {
  if (!value) return [];
  // ';' always separates; ':' only on posix (Windows paths contain drive colons)
  const sep = process.platform === 'win32' ? /;/ : /[;:]/;
  return value.split(sep).map((s) => s.trim()).filter(Boolean).map((s) => path.resolve(s));
}

export function loadConfig(overrides: Partial<Config> = {}, env: NodeJS.ProcessEnv = process.env): Config {
  const repoRoot = path.resolve(env.REEL_ROOT || path.resolve(SERVER_DIR, '..'));
  const roots = splitRoots(env.MEDIA_ROOTS);
  const mediaRoots = roots.length ? roots : [path.join(os.homedir(), 'videos')];
  const cfg: Config = {
    repoRoot,
    python: env.REEL_PYTHON || defaultPython(repoRoot),
    mediaRoots,
    host: env.HOST || env.REEL_HOST || '127.0.0.1',
    port: Number(env.PORT || env.REEL_PORT || DEFAULT_PORT),
    token: env.REEL_TOKEN || undefined,
    webDist: path.resolve(env.REEL_WEB_DIST || path.join(repoRoot, 'web', 'dist')),
    stateDir: path.resolve(env.REEL_STATE_DIR || defaultStateDir()),
    watch: env.REEL_WATCH !== '0',
    watchPoll: parseWatchPoll(env.REEL_WATCH_POLL),
    allowedHosts: (env.REEL_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
    allowedOrigins: parseOrigins(env.REEL_ALLOWED_ORIGINS),
    publicUrl: env.REEL_PUBLIC_URL ? env.REEL_PUBLIC_URL.replace(/\/+$/, '') : undefined,
    uploadRoot: path.resolve(env.UPLOAD_ROOT || path.join(mediaRoots[0]!, 'uploads')),
    uploadMax: parseSize(env.UPLOAD_MAX, 20 * 1024 ** 3),
    uploadTtlHours: Number(env.UPLOAD_TTL_HOURS || 24),
    mcpProjects: env.REEL_MCP_PROJECTS || undefined,
    mcpTokens: parseMcpTokens(env.REEL_MCP_TOKENS),
    sceneLimits: parseSceneLimits(env.REEL_SCENE_LIMITS),
    sceneLint: env.REEL_SCENE_LINT === 'off' || env.REEL_SCENE_LINT === '0' ? 'off' : 'auto',
    tenants: parseTenants(env.REEL_TENANTS, parseQuotas(env.REEL_QUOTAS)),
    tenantRoot: path.resolve(env.REEL_TENANT_ROOT || path.join(mediaRoots[0]!, 'tenants')),
    ownerQuotas: parseQuotas(env.REEL_OWNER_QUOTAS, NO_QUOTAS),
    localPeers: (env.REEL_LOCAL_PEERS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    sessionHours: Math.max(1, Math.min(24 * 90, Number(env.REEL_SESSION_HOURS) || 168)),
    localOpen: env.REEL_LOCAL_OPEN === '1',
    proxySecret: env.REEL_PROXY_SECRET && env.REEL_PROXY_SECRET.length >= 24 ? env.REEL_PROXY_SECRET : undefined,
  };
  const merged = { ...cfg, ...overrides };
  // the public host names (origins, public URL) are valid Host headers for /mcp too
  if (merged.allowedHosts.length) {
    for (const u of [...merged.allowedOrigins, ...(merged.publicUrl ? [merged.publicUrl] : [])]) {
      try {
        const h = new URL(u).hostname.toLowerCase();
        if (!merged.allowedHosts.includes(h)) merged.allowedHosts.push(h);
      } catch {
        /* not a URL */
      }
    }
  }
  // the default upload folder (and tenant folder) follow the media roots actually in use
  if (!overrides.uploadRoot && !env.UPLOAD_ROOT) merged.uploadRoot = path.join(merged.mediaRoots[0]!, 'uploads');
  if (!overrides.tenantRoot && !env.REEL_TENANT_ROOT) merged.tenantRoot = path.join(merged.mediaRoots[0]!, 'tenants');
  return merged;
}
