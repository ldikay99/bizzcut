// Signed links: a URL that opens exactly one server path for a limited time, without the bearer token. They are what a
// connected model hands to its own HTTP client (or to the user) to send the chunks of a big upload or to download a
// final / export, also when its token only opens /mcp (REEL_MCP_TOKENS). A signature covers the path, what the link
// may do (`upload` = HEAD / GET / PATCH / DELETE of one upload, `get` = GET / HEAD of one file) and the expiry; the
// key is random per server, kept in the state dir (owner-only), so links survive a restart and nothing else can make
// them. Phase 7 (signed URLs instead of ?token=) builds on this.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.js';

export type SignedUse = 'upload' | 'get';

const METHODS: Record<SignedUse, ReadonlySet<string>> = {
  upload: new Set(['HEAD', 'GET', 'PATCH', 'DELETE']),
  get: new Set(['HEAD', 'GET']),
};

/** Default and longest lifetimes of a link, seconds. */
export const LINK_TTL = { get: 3600, upload: 24 * 3600, max: 7 * 24 * 3600 };

const keys = new Map<string, Buffer>();

/** The signing key of this server (created on first use, 32 random bytes, file mode 0600). */
function keyOf(cfg: Pick<Config, 'stateDir'>): Buffer {
  const file = path.join(cfg.stateDir, 'signing.key');
  const cached = keys.get(file);
  if (cached) return cached;
  let key: Buffer | null = null;
  try {
    if (existsSync(file)) {
      const k = Buffer.from(readFileSync(file, 'utf8').trim(), 'hex');
      if (k.length >= 32) key = k;
    }
  } catch {
    key = null;
  }
  if (!key) {
    key = randomBytes(32);
    try {
      mkdirSync(cfg.stateDir, { recursive: true });
      writeFileSync(file, key.toString('hex'), { mode: 0o600 });
    } catch {
      /* read-only state dir: links work until the server restarts */
    }
  }
  keys.set(file, key);
  return key;
}

/** The same server key, for the editor's session cookies (http/auth.ts signs them under their own label). */
export function sessionKey(cfg: Pick<Config, 'stateDir'>): Buffer {
  return keyOf(cfg);
}

const mac = (cfg: Pick<Config, 'stateDir'>, use: SignedUse, p: string, exp: number) =>
  createHmac('sha256', keyOf(cfg)).update(`${use}\n${p}\n${exp}`).digest('base64url');

/** `p` (an URL path as the server receives it, already encoded) + `?use=&exp=&sig=`; ttl in seconds. */
export function signPath(cfg: Pick<Config, 'stateDir'>, p: string, use: SignedUse, ttl = LINK_TTL[use], now = Date.now()): { path: string; expires: string } {
  const exp = Math.floor(now / 1000) + Math.max(60, Math.min(LINK_TTL.max, Math.round(ttl)));
  return { path: `${p}?use=${use}&exp=${exp}&sig=${mac(cfg, use, p, exp)}`, expires: new Date(exp * 1000).toISOString() };
}

/** Is this request a valid signed link for its method and path? (`url` = the raw request url with its query.) */
export function verifySigned(cfg: Pick<Config, 'stateDir'>, method: string, url: string, now = Date.now()): boolean {
  const q = url.indexOf('?');
  if (q < 0) return false;
  const p = url.slice(0, q);
  const params = new URLSearchParams(url.slice(q + 1));
  const use = params.get('use') as SignedUse | null;
  const exp = Number(params.get('exp'));
  const sig = params.get('sig') ?? '';
  if (!use || !(use in METHODS) || !METHODS[use].has(method.toUpperCase())) return false;
  if (!Number.isInteger(exp) || exp * 1000 < now) return false;
  const want = Buffer.from(mac(cfg, use, p, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Absolute form of a server path for a client: REEL_PUBLIC_URL, else this server's own address. */
export function absoluteUrl(cfg: Pick<Config, 'publicUrl' | 'host' | 'port'>, p: string): string {
  if (cfg.publicUrl) return cfg.publicUrl + p;
  const host = !cfg.host || cfg.host === '0.0.0.0' || cfg.host === '::' ? '127.0.0.1' : cfg.host.includes(':') ? `[${cfg.host}]` : cfg.host;
  return `http://${host}:${cfg.port}${p}`;
}
