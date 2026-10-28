// Downloads for add_asset without server-side request forgery: only http(s), every address a host name resolves to is
// checked (loopback, private, link-local / cloud metadata, CGNAT, multicast, reserved, IPv4 inside IPv6), the socket
// connects only to an address that passed the check (no DNS rebinding between the check and the connect), every
// redirect hop is checked again, and size, time and content type are limited.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { HttpError } from '../types.js';

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;

export interface FetchLimits {
  /** largest accepted body in bytes */
  maxBytes: number;
  /** whole download, every redirect included */
  timeoutMs?: number;
  maxRedirects?: number;
  /** name resolution (tests inject one) */
  lookup?: Lookup;
  /** address policy (tests may relax it for their own loopback server) */
  blocked?: (ip: string) => boolean;
}

export interface Fetched {
  bytes: Buffer;
  contentType: string;
  url: URL;
}

const defaultLookup: Lookup = (host) => dns.promises.lookup(host, { all: true, verbatim: true });

// ---------------------------------------------------------------------------------------------------------------
// address policy
// ---------------------------------------------------------------------------------------------------------------

function v4ToInt(ip: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0]! << 24) >>> 0) + (p[1]! << 16) + (p[2]! << 8) + p[3]!;
}

/** [network, prefix] ranges that are never fetched */
const V4_BLOCKED: [string, number][] = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata (169.254.169.254)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
];
const V4_RANGES = V4_BLOCKED.map(([n, p]) => {
  const mask = p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0;
  return { net: (v4ToInt(n)! & mask) >>> 0, mask };
});

function v4Blocked(ip: string): boolean {
  const n = v4ToInt(ip);
  if (n === null) return true;
  return V4_RANGES.some((r) => ((n & r.mask) >>> 0) === r.net);
}

/** "fe80::1%eth0", "::ffff:10.0.0.1" -> 8 hextets (null when it is not an IPv6 address) */
function v6Parts(ip: string): number[] | null {
  let s = ip.replace(/^\[|\]$/g, '').split('%')[0]!.toLowerCase();
  const tail = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (tail) {
    const n = v4ToInt(tail[1]!);
    if (n === null) return null;
    s = s.slice(0, -tail[1]!.length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const all = [...head, ...Array(fill).fill('0'), ...rest];
  if (all.length !== 8 || !all.every((h) => /^[0-9a-f]{1,4}$/.test(h))) return null;
  return all.map((h) => parseInt(h, 16));
}

const v4Of = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

function v6Blocked(ip: string): boolean {
  const h = v6Parts(ip);
  if (!h) return true;
  const zeroTo = (n: number) => h.slice(0, n).every((x) => x === 0);
  if (zeroTo(8)) return true; // ::
  if (zeroTo(7) && h[7] === 1) return true; // ::1 loopback
  if (zeroTo(5) && h[5] === 0xffff) return v4Blocked(v4Of(h[6]!, h[7]!)); // ::ffff:a.b.c.d (IPv4-mapped)
  if (zeroTo(6)) return v4Blocked(v4Of(h[6]!, h[7]!)); // ::a.b.c.d (IPv4-compatible, deprecated)
  if (h[0] === 0x64 && h[1] === 0xff9b) return v4Blocked(v4Of(h[6]!, h[7]!)); // NAT64 64:ff9b::/96
  if (h[0] === 0x2002) return v4Blocked(v4Of(h[1]!, h[2]!)); // 6to4 carries an IPv4 address
  if ((h[0]! & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((h[0]! & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((h[0]! & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local (deprecated)
  if ((h[0]! & 0xff00) === 0xff00) return true; // multicast
  if (h[0] === 0x2001 && h[1] === 0x0db8) return true; // documentation
  if (h[0] === 0x2001 && h[1] === 0) return true; // Teredo (tunnels to anything)
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true; // discard-only 100::/64
  return false;
}

/** May the server open a connection to this IP for a user-given url? Anything that is not a public unicast address: no. */
export function isBlockedAddress(ip: string): boolean {
  const kind = net.isIP(ip.replace(/^\[|\]$/g, '').split('%')[0]!);
  if (kind === 4) return v4Blocked(ip);
  if (kind === 6) return v6Blocked(ip);
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// download
// ---------------------------------------------------------------------------------------------------------------

/** Content types a project asset can have (an HTML page or a JSON API answer never is one). */
const OK_TYPES = [/^image\//, /^video\//, /^audio\//, /^font\//, /^application\/(octet-stream|mp4|ogg|mxf|x-font-\w+|font-\w+|x-subrip)$/, /^binary\/octet-stream$/, /^text\/(plain|vtt)$/];

export function assetTypeOk(contentType: string): boolean {
  const t = contentType.split(';')[0]!.trim().toLowerCase();
  if (t === 'image/svg+xml') return false; // scripts inside, served from the editor's origin
  return !t || OK_TYPES.some((re) => re.test(t));
}

const blockedMsg = (host: string, ip: string) =>
  new HttpError(403, `refused to download from ${host}: it resolves to ${ip}, a private, loopback, link-local or reserved address (only public http/https servers)`);

/** Check a url before any connection: scheme, credentials, literal addresses. */
export function checkUrl(raw: string | URL, blocked: (ip: string) => boolean = isBlockedAddress): URL {
  let u: URL;
  try {
    u = typeof raw === 'string' ? new URL(raw) : raw;
  } catch {
    throw new HttpError(400, `not a url: ${String(raw)}`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new HttpError(400, `only http and https urls (got ${u.protocol})`);
  if (u.username || u.password) throw new HttpError(400, 'urls with a user name or password are not accepted');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host) throw new HttpError(400, 'the url has no host');
  if (net.isIP(host) && blocked(host)) throw blockedMsg(host, host);
  if (/^(localhost|localhost\.localdomain|ip6-localhost|ip6-loopback)$/i.test(host) || /\.(localhost|local|internal|home\.arpa)$/i.test(host)) {
    throw new HttpError(403, `refused to download from ${host}: not a public host`);
  }
  return u;
}

/**
 * GET a public http(s) url into memory. Redirects are followed by hand (each hop goes through checkUrl and the
 * address check again); the connection uses only addresses the check accepted.
 */
export async function fetchPublic(raw: string, limits: FetchLimits): Promise<Fetched> {
  const blocked = limits.blocked ?? isBlockedAddress;
  const lookup = limits.lookup ?? defaultLookup;
  const deadline = AbortSignal.timeout(limits.timeoutMs ?? 60_000);
  const maxRedirects = limits.maxRedirects ?? 5;
  let url = checkUrl(raw, blocked);
  for (let hop = 0; ; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    let pinned: { address: string; family: number }[];
    if (net.isIP(host)) pinned = [{ address: host, family: net.isIP(host) }];
    else {
      try {
        pinned = await lookup(host);
      } catch (e) {
        throw new HttpError(502, `could not resolve ${host}: ${(e as Error).message}`);
      }
      if (!pinned.length) throw new HttpError(502, `could not resolve ${host}`);
      const bad = pinned.find((a) => blocked(a.address));
      if (bad) throw blockedMsg(host, bad.address);
    }
    const res = await request(url, pinned, deadline);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      if (hop >= maxRedirects) throw new HttpError(502, `too many redirects (more than ${maxRedirects})`);
      let next: URL;
      try {
        next = new URL(res.headers.location, url);
      } catch {
        throw new HttpError(502, `bad redirect to ${res.headers.location}`);
      }
      url = checkUrl(next, blocked);
      continue;
    }
    if (status < 200 || status >= 300) {
      res.destroy();
      throw new HttpError(502, `download failed: ${status} ${res.statusMessage ?? ''}`.trim());
    }
    const contentType = String(res.headers['content-type'] ?? '');
    if (!assetTypeOk(contentType)) {
      res.destroy();
      throw new HttpError(415, `the url answered "${contentType.split(';')[0]}", not an image, video, audio, LUT, font or subtitle file`);
    }
    const len = Number(res.headers['content-length'] ?? 0);
    if (len > limits.maxBytes) {
      res.destroy();
      throw new HttpError(413, `file too large (${len} bytes; at most ${limits.maxBytes})`);
    }
    const bytes = await readBody(res, limits.maxBytes, deadline);
    return { bytes, contentType, url };
  }
}

function request(url: URL, pinned: { address: string; family: number }[], signal: AbortSignal): Promise<http.IncomingMessage> {
  // the socket may only connect to the addresses that passed the check (whatever the resolver says by now)
  const pinnedLookup = ((_host: string, opts: { all?: boolean }, cb: (...a: unknown[]) => void) => {
    if (opts?.all) cb(null, pinned);
    else cb(null, pinned[0]!.address, pinned[0]!.family);
  }) as unknown as net.LookupFunction;
  const mod = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      url,
      { method: 'GET', lookup: pinnedLookup, signal, headers: { 'user-agent': 'ReelStudio/asset', accept: '*/*' }, agent: false },
      resolve,
    );
    req.on('error', (e) => reject(signal.aborted ? new HttpError(504, 'download timed out') : new HttpError(502, `could not download ${url.href}: ${e.message}`)));
    req.end();
  });
}

function readBody(res: http.IncomingMessage, max: number, signal: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const fail = (e: HttpError) => {
      if (settled) return;
      settled = true;
      reject(e);
      res.destroy();
    };
    res.on('data', (c: Buffer) => {
      if (settled) return;
      total += c.length;
      if (total > max) return fail(new HttpError(413, `file too large (more than ${max} bytes)`));
      chunks.push(c);
    });
    res.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    res.on('error', (e) => fail(signal.aborted ? new HttpError(504, 'download timed out') : new HttpError(502, `download interrupted: ${e.message}`)));
    res.on('aborted', () => fail(new HttpError(502, 'download interrupted')));
  });
}
