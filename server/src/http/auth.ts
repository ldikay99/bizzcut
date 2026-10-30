// Who is calling, for every request of /api, /media and /mcp, and the run of each route as that caller.
//
//   credential                                   caller
//   Authorization: Bearer <REEL_TOKEN>           the owner (admin)
//   Authorization: Bearer <a tenant token>       that tenant (REEL_TENANTS): its own projects, nothing else
//   X-Reel-Token: <token>                        the same, for clients whose Authorization header carries a proxy's
//                                                basic auth
//   cookie reel_session (POST /api/session)      the editor after signing in: the same caller as its token, signed
//                                                by the server, expiring, dead as soon as that token is removed
//   ?use=&exp=&sig= (services/signed.ts)         one upload or one file, its methods, until it expires
//   REEL_MCP_TOKENS token                        /mcp only (its projects)
//   nothing, from this machine                   the owner, while REEL_TOKEN is unset (local single-user use)
//   nothing, from anywhere else                  refused (401): a server reachable from outside needs a token
//
// "This machine" = a loopback peer (or REEL_LOCAL_PEERS, e.g. the container's gateway), a loopback / allowed Host
// (no DNS rebinding) and no proxy headers (a proxy on the same machine forwards remote callers). `?token=` is no
// longer accepted anywhere: it ends up in logs, history and Referer headers. Browser calls from another origin are
// refused on /api, /media, /mcp and the events socket whatever the configuration (REEL_ALLOWED_ORIGINS adds more).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { STATUS_CODES } from 'node:http';
import type { FastifyInstance, FastifyReply, FastifyRequest, RouteOptions } from 'fastify';
import type { Config } from '../config.js';
import { runAs } from '../services/principal.js';
import { bearerOf, matchToken, OWNER_ACTOR, tenantActor, type Actor } from '../services/scope.js';
import { sessionKey, verifySigned } from '../services/signed.js';
import type { Studio } from '../services/studio.js';
import { VERSION } from '../services/studio.js';
import { sha256 } from '../services/tenants.js';
import { HttpError } from '../types.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** the caller (null: a signed link or a public route - no caller) */
    actor: Actor | null;
  }
}

/** paths a signed link may open: one resumable upload, a final render or an export of a project, an emoji preview */
const SIGNABLE = /^\/(api\/uploads\/u_[0-9a-f]{24}|api\/emoji-previews\/[a-z0-9-]+\.(?:volume|flat)\.(?:64|128|256)\.png|media\/(?:[a-z0-9-]|%[0-9A-F]{2})+\/@(final\/[a-z0-9]+|exports\/[^/]+))$/;
export const SESSION_COOKIE = 'reel_session';

/** The caller of a route (http/auth.ts set it); a route reached without one is refused. */
export function callerOf(req: FastifyRequest): Actor {
  if (!req.actor) throw new HttpError(401, 'sign in first', undefined, { auth: 'required' });
  return req.actor;
}

/** The server-wide routes only the owner reaches (videos of the media roots, the engine doctor, a catalog refresh). */
export function isAdminCall(req: FastifyRequest): boolean {
  return !!req.actor?.admin;
}

// ---------------------------------------------------------------------------------------------------------------
// this machine
// ---------------------------------------------------------------------------------------------------------------

const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function ipv4(ip: string): number | null {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0]! << 24) >>> 0) + (p[1]! << 16) + (p[2]! << 8) + p[3]!;
}

/** The container's default gateway (/proc/net/route): how a port published on the host's loopback reaches it. */
let gatewayCache: string | null | undefined;
export function defaultGateway(): string | null {
  if (gatewayCache !== undefined) return gatewayCache;
  gatewayCache = null;
  try {
    for (const line of readFileSync('/proc/net/route', 'utf8').split('\n').slice(1)) {
      const f = line.trim().split(/\s+/);
      if (f[1] === '00000000' && f[2] && f[2] !== '00000000') {
        const n = parseInt(f[2], 16);
        gatewayCache = [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255].join('.');
        break;
      }
    }
  } catch {
    /* not Linux, or no /proc */
  }
  return gatewayCache;
}

/** Is `ip` loopback or one of `peers` ("1.2.3.4", "10.0.0.0/8", "gateway")? */
export function isLocalPeer(ip: string | undefined, peers: string[] = []): boolean {
  if (!ip) return false;
  const a = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (a === '::1') return true;
  const n = ipv4(a);
  if (n !== null && n >>> 24 === 127) return true;
  for (const p of peers) {
    if (p === 'gateway') {
      if (a === defaultGateway()) return true;
      continue;
    }
    const [base, bits] = p.split('/');
    if (bits === undefined) {
      if (base === a) return true;
      continue;
    }
    const b = ipv4(base ?? '');
    const k = Number(bits);
    if (n === null || b === null || !Number.isInteger(k) || k < 0 || k > 32) continue;
    const mask = k === 0 ? 0 : (~0 << (32 - k)) >>> 0;
    if ((n & mask) === (b & mask)) return true;
  }
  return false;
}

function hostName(h: string | undefined): string {
  const v = (h ?? '').toLowerCase().trim();
  return v.startsWith('[') ? v.slice(0, v.indexOf(']') + 1) : v.split(':')[0]!;
}

const isLoopbackName = (name: string) => LOOPBACK_NAMES.has(name) || name.endsWith('.localhost') || /^127\.\d+\.\d+\.\d+$/.test(name);

/** A call from this machine: local peer, local Host, no proxy in between. */
/** A call the signing-in reverse proxy let through (the X-Reel-Proxy header with REEL_PROXY_SECRET), compared in constant time. */
export function viaSigningProxy(req: FastifyRequest, cfg: Pick<Config, 'proxySecret'>): boolean {
  const want = cfg.proxySecret;
  const got = req.headers['x-reel-proxy'];
  if (!want || typeof got !== 'string' || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export function isLocalRequest(req: FastifyRequest, cfg: Pick<Config, 'localPeers' | 'allowedHosts'>): boolean {
  if (!isLocalPeer(req.socket?.remoteAddress ?? req.ip, cfg.localPeers)) return false;
  const h = req.headers;
  if (h['x-forwarded-for'] || h['x-forwarded-host'] || h['x-real-ip'] || h.forwarded) return false;
  const name = hostName(h.host);
  return isLoopbackName(name) || (cfg.allowedHosts ?? []).includes(name);
}

// ---------------------------------------------------------------------------------------------------------------
// tokens and sessions
// ---------------------------------------------------------------------------------------------------------------

type Identity = { who: 'owner' } | { who: 'tenant'; tenant: string } | { who: 'mcp' };

/** What a token opens (null: nothing). Constant time per candidate; tenant tokens are compared by their hash. */
export function identify(cfg: Pick<Config, 'token' | 'tenants' | 'mcpTokens'>, token: string): Identity | null {
  if (!token) return null;
  if (cfg.token && matchToken(token, [cfg.token])) return { who: 'owner' };
  if (cfg.tenants?.size) {
    const h = Buffer.from(sha256(token));
    let hit: string | null = null;
    for (const t of cfg.tenants.values()) for (const x of t.tokens) if (timingSafeEqual(h, Buffer.from(x.padEnd(64, '0').slice(0, 64)))) hit = t.id;
    if (hit) return { who: 'tenant', tenant: hit };
  }
  if (cfg.mcpTokens?.size && matchToken(token, cfg.mcpTokens.keys())) return { who: 'mcp' };
  return null;
}

const actorOf = (id: Identity): Actor | null => (id.who === 'owner' ? OWNER_ACTOR : id.who === 'tenant' ? tenantActor(id.tenant) : null);

interface Session {
  /** tenant ("owner" for the server's owner) */
  o: string;
  /** expiry, unix seconds */
  e: number;
  /** first 16 hex of the sha256 of the token it was opened with: removing that token ends the session */
  f: string;
}

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sessionMac = (cfg: Pick<Config, 'stateDir'>, body: string) => createHmac('sha256', sessionKey(cfg)).update(`session\n${body}`).digest('base64url');

/** A signed session cookie value for `tenant`, opened with `token`. */
export function makeSession(cfg: Pick<Config, 'stateDir' | 'sessionHours'>, tenant: string, token: string, now = Date.now()): { value: string; maxAge: number } {
  const maxAge = Math.round((cfg.sessionHours ?? 168) * 3600);
  const body = b64(JSON.stringify({ o: tenant, e: Math.floor(now / 1000) + maxAge, f: sha256(token).slice(0, 16) } satisfies Session));
  return { value: `v1.${body}.${sessionMac(cfg, body)}`, maxAge };
}

/** The caller of a session cookie: valid signature, not expired, its token still configured. */
export function readSession(cfg: Pick<Config, 'stateDir' | 'token' | 'tenants'>, value: string, now = Date.now()): Actor | null {
  const m = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(value);
  if (!m) return null;
  const want = Buffer.from(sessionMac(cfg, m[1]!));
  const got = Buffer.from(m[2]!);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  let s: Session;
  try {
    s = JSON.parse(Buffer.from(m[1]!, 'base64url').toString('utf8')) as Session;
  } catch {
    return null;
  }
  if (typeof s?.e !== 'number' || s.e * 1000 < now || typeof s.f !== 'string' || typeof s.o !== 'string') return null;
  if (s.o === OWNER_ACTOR.owner) return cfg.token && sha256(cfg.token).startsWith(s.f) ? OWNER_ACTOR : null;
  const t = cfg.tenants?.get(s.o);
  return t && t.tokens.some((x) => x.startsWith(s.f)) ? tenantActor(t.id) : null;
}

function cookieOf(req: FastifyRequest, name: string): string | null {
  const raw = req.headers.cookie;
  if (typeof raw !== 'string') return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

const secureRequest = (req: FastifyRequest, cfg: Pick<Config, 'publicUrl'>) =>
  String(req.headers['x-forwarded-proto'] ?? '').split(',')[0]!.trim() === 'https' || req.protocol === 'https' || !!cfg.publicUrl?.startsWith('https:');

function setCookie(reply: FastifyReply, req: FastifyRequest, cfg: Pick<Config, 'publicUrl'>, value: string, maxAge: number) {
  reply.header('Set-Cookie', `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureRequest(req, cfg) ? '; Secure' : ''}`);
}

// ---------------------------------------------------------------------------------------------------------------
// origins
// ---------------------------------------------------------------------------------------------------------------

/** Why a browser call from another site is refused (null: allowed or not a browser cross-site call). */
export function originProblem(req: FastifyRequest, cfg: Pick<Config, 'allowedOrigins' | 'localPeers'>): string | null {
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || !origin) return null;
  if ((cfg.allowedOrigins ?? []).includes(origin.toLowerCase())) return null;
  let o: URL | null = null;
  try {
    o = new URL(origin);
  } catch {
    /* "null" or garbage: refused */
  }
  if (o) {
    // the editor's own page: same host as the request (directly, or the public host the proxy forwards)
    const fwd = req.headers['x-forwarded-host'];
    const host = ((typeof fwd === 'string' && fwd.split(',')[0]!.trim()) || req.headers.host || '').toLowerCase();
    if (o.host.toLowerCase() === host) return null;
    // a page of this machine (the editor's dev server) calling a server of this machine
    if (isLoopbackName(o.hostname.toLowerCase()) && isLocalPeer(req.socket?.remoteAddress ?? req.ip, cfg.localPeers)) return null;
  }
  return `origin ${origin} is not allowed (REEL_ALLOWED_ORIGINS)`;
}

// ---------------------------------------------------------------------------------------------------------------
// the hooks
// ---------------------------------------------------------------------------------------------------------------

/**
 * Refuse a request. A refused WebSocket upgrade gets its answer on the raw socket, which is then closed: an upgrade
 * the server only answered would stay open (a refused caller could pile them up, and the server could not stop).
 */
function deny(req: FastifyRequest, reply: FastifyReply, code: number, body: Record<string, unknown>) {
  if (code === 401) reply.header('WWW-Authenticate', 'Bearer');
  if (req.headers.upgrade) {
    const json = JSON.stringify(body);
    req.raw.socket.end(`HTTP/1.1 ${code} ${STATUS_CODES[code] ?? ''}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(json)}\r\nConnection: close\r\n\r\n${json}`);
    return reply.hijack();
  }
  return reply.code(code).send(body);
}

/** failed sign-ins per address in the current window: a token is not guessed by trying */
const failures = new Map<string, { n: number; until: number }>();
const FAIL_MAX = 10;
const FAIL_WINDOW = 5 * 60 * 1000;

function noteFailure(ip: string): void {
  const now = Date.now();
  const f = failures.get(ip);
  if (!f || f.until < now) failures.set(ip, { n: 1, until: now + FAIL_WINDOW });
  else f.n++;
  if (failures.size > 10_000) for (const [k, v] of failures) if (v.until < now) failures.delete(k);
}
const tooManyFailures = (ip: string) => {
  const f = failures.get(ip);
  return !!f && f.until > Date.now() && f.n >= FAIL_MAX;
};

/**
 * Register before any route: resolves the caller of every /api, /media, /mcp request (or refuses it), runs each route
 * handler as that caller (services/principal.ts), and adds the sign-in routes of the editor.
 */
export function registerAuth(app: FastifyInstance, studio: Studio): void {
  const cfg = studio.cfg;
  app.decorateRequest('actor', null);

  // every handler runs as its request's caller: the service layer checks that actor itself
  app.addHook('onRoute', (r: RouteOptions) => {
    if ((r as { websocket?: boolean }).websocket) return; // the events socket reads req.actor itself
    const handler = r.handler as (this: unknown, req: FastifyRequest, reply: FastifyReply) => unknown;
    r.handler = function (this: unknown, req: FastifyRequest, reply: FastifyReply) {
      return runAs(req.actor, () => handler.call(this, req, reply));
    } as RouteOptions['handler'];
  });

  app.addHook('onRequest', async (req, reply) => {
    const url = req.url.split('?')[0]!;
    if (!/^\/(api|media|mcp)(\/|$)/.test(url)) return; // the editor's static files are public
    const bad = originProblem(req, cfg);
    if (bad) return deny(req, reply, 403, { error: bad });
    // signing in, or asking whether that is needed: open to anyone (the route itself checks the token)
    if (url === '/api/session') {
      req.actor = sessionCaller(req);
      return;
    }
    // a built scene's download link carries its own credential (32 random hex, one build, 15 minutes)
    if (/^\/api\/scene-builds\/[0-9a-f]{32}$/.test(url) && req.method === 'GET') return;
    // a signed link (services/signed.ts) opens its one upload or file, for its methods, until it expires
    if (SIGNABLE.test(url) && verifySigned(cfg, req.method, req.url)) return;
    const given = bearerOf(req);
    if (given) {
      const id = identify(cfg, given);
      if (!id) return deny(req, reply, 401, { error: 'wrong token' });
      // a project-bound MCP token (REEL_MCP_TOKENS) opens /mcp and nothing else: no REST, no media, no events
      if (id.who === 'mcp') {
        if (url === '/mcp') return;
        if (url === '/api/health') return reply.send({ ok: true, version: VERSION, auth: 'mcp' });
        return deny(req, reply, 403, { error: 'this token only opens the MCP endpoint (/mcp)' });
      }
      req.actor = actorOf(id);
      return;
    }
    const cookie = cookieOf(req, SESSION_COOKIE);
    const fromCookie = cookie ? readSession(cfg, cookie) : null;
    if (fromCookie) {
      req.actor = fromCookie;
      return;
    }
    if ((((!cfg.token || cfg.localOpen) && isLocalRequest(req, cfg)) || viaSigningProxy(req, cfg))) {
      req.actor = OWNER_ACTOR;
      return;
    }
    // liveness only without a credential
    if (url === '/api/health') return reply.send({ ok: true, version: VERSION, auth: 'required' });
    const why = cfg.token
      ? 'missing or wrong token: sign in, or send Authorization: Bearer <token> (REEL_TOKEN)'
      : 'this server answers calls from other machines only with a token: set REEL_TOKEN (or REEL_TENANTS) on the server and sign in';
    return deny(req, reply, 401, { error: why, auth: 'required' });
  });

  /** the caller of a request to /api/session: its token, its cookie, or this machine */
  const sessionCaller = (req: FastifyRequest): Actor | null => {
    const given = bearerOf(req);
    const id = given ? identify(cfg, given) : null;
    if (id) return actorOf(id);
    const cookie = cookieOf(req, SESSION_COOKIE);
    const s = cookie ? readSession(cfg, cookie) : null;
    if (s) return s;
    return (((!cfg.token || cfg.localOpen) && isLocalRequest(req, cfg)) || viaSigningProxy(req, cfg)) ? OWNER_ACTOR : null;
  };

  const who = (a: Actor | null) => (a ? { signedIn: true, kind: a.kind, tenant: a.owner } : { signedIn: false });
  const hidden = { config: { openapi: { hidden: true } } };

  app.get('/api/session', hidden, async (req) => ({
    ...who(req.actor),
    // "none": this caller needs no sign-in (the owner on this machine without REEL_TOKEN)
    auth: (((!cfg.token || cfg.localOpen) && isLocalRequest(req, cfg)) || viaSigningProxy(req, cfg)) ? 'none' : 'token',
  }));

  app.post('/api/session', { ...hidden, bodyLimit: 4096 }, async (req, reply) => {
    const ip = req.socket?.remoteAddress ?? req.ip ?? '';
    if (tooManyFailures(ip)) return reply.code(429).header('Retry-After', '300').send({ error: 'too many wrong tokens: wait 5 minutes', retry_after: 300 });
    const token = typeof (req.body as { token?: unknown } | null)?.token === 'string' ? ((req.body as { token: string }).token).trim() : '';
    const id = identify(cfg, token);
    if (!id) {
      noteFailure(ip);
      return reply.code(401).send({ error: 'wrong token' });
    }
    if (id.who === 'mcp') return reply.code(403).send({ error: 'this token only opens the MCP endpoint (/mcp), not the editor' });
    const actor = actorOf(id)!;
    const s = makeSession(cfg, actor.owner, token);
    setCookie(reply, req, cfg, s.value, s.maxAge);
    return { ...who(actor), expires: new Date(Date.now() + s.maxAge * 1000).toISOString() };
  });

  app.delete('/api/session', hidden, async (req, reply) => {
    setCookie(reply, req, cfg, '', 0);
    return { signedIn: false };
  });

  // what the caller's tenant has used and may use (an AI plans around it)
  app.get('/api/quota', { schema: { summary: 'Usage and limits of the caller (storage, upload, jobs, export minutes, scene builds)', tags: ['system'], operationId: 'getQuota' } as Record<string, unknown> }, async (req: FastifyRequest) =>
    studio.quotas.report(callerOf(req).owner),
  );
}
