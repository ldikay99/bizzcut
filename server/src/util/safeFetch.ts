// Downloads asked for by clients (add_asset / import_asset url): the server must never become a way into the machine's
// own network (SSRF). Only http / https on ports 80 / 443 (or 8080 / 8443), to public addresses: the address is checked
// when the connection is made (so a name that resolves to a private address - or changes to one between two lookups -
// is refused), every redirect is checked the same way (at most 3), the size is capped while it streams, and the whole
// download has a time limit.
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { HttpError } from '../types.js';

const PORTS = new Set(['', '80', '443', '8080', '8443']);

/** Addresses a download may never reach: loopback, private, link-local (cloud metadata), CGNAT, multicast, reserved. */
export function blockedAddress(ip: string): boolean {
  const v4 = net.isIPv4(ip) ? ip : /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4) {
    const [a, b] = v4.split('.').map(Number) as [number, number];
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  if (!net.isIPv6(ip)) return true;
  const x = ip.toLowerCase();
  return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x) || x.startsWith('64:ff9b') || x.startsWith('2001:db8');
}

/** The url when a client may have it downloaded (scheme, port, no credentials, not an address literal that is blocked). */
export function checkUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new HttpError(400, `not a url: ${raw}`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new HttpError(400, 'only http and https urls');
  if (u.username || u.password) throw new HttpError(400, 'urls with a user name or password are not downloaded');
  if (!PORTS.has(u.port)) throw new HttpError(400, `port ${u.port} is not allowed (80, 443, 8080, 8443)`);
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && blockedAddress(host)) throw new HttpError(403, 'that address is on a private or local network: only public addresses can be downloaded from');
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) throw new HttpError(403, 'local names cannot be downloaded from');
  return u;
}

/** dns lookup that refuses blocked addresses (used by the socket itself: no gap between the check and the connect) */
function guardedLookup(hostname: string, options: object, cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  dnsLookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err, '', 4);
    const list = addrs as LookupAddress[];
    const bad = list.find((a) => blockedAddress(a.address));
    if (bad || !list.length) return cb(Object.assign(new Error(`${hostname} is on a private or local network`), { code: 'EBLOCKED' }), '', 4);
    if ((options as { all?: boolean }).all) return cb(null, list);
    cb(null, list[0]!.address, list[0]!.family);
  });
}

export interface Downloaded {
  bytes: Buffer;
  contentType: string;
  url: URL;
}

/** GET a public http(s) url into memory (at most maxBytes, timeoutMs overall, 3 redirects, each one checked). */
export async function safeDownload(raw: string, maxBytes: number, timeoutMs = 60_000): Promise<Downloaded> {
  let u = checkUrl(raw);
  const end = Date.now() + timeoutMs;
  for (let hop = 0; hop <= 3; hop++) {
    const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
      const mod = u.protocol === 'https:' ? https : http;
      const req = mod.get(u, { lookup: guardedLookup as never, timeout: Math.max(1000, end - Date.now()), headers: { 'user-agent': 'reel-studio', accept: '*/*' } }, resolve);
      req.on('timeout', () => req.destroy(new Error('the download took too long')));
      req.on('error', reject);
    }).catch((e: NodeJS.ErrnoException) => {
      throw new HttpError(e.code === 'EBLOCKED' ? 403 : 502, e.code === 'EBLOCKED' ? `${u.hostname} is on a private or local network: only public addresses can be downloaded from` : `could not download ${u.href}: ${e.message}`);
    });
    const code = res.statusCode ?? 0;
    if (code >= 300 && code < 400 && res.headers.location) {
      res.resume();
      u = checkUrl(new URL(res.headers.location, u).href);
      continue;
    }
    if (code < 200 || code >= 300) {
      res.resume();
      throw new HttpError(502, `download failed: ${code} ${res.statusMessage ?? ''}`.trim());
    }
    if (Number(res.headers['content-length'] ?? 0) > maxBytes) {
      res.destroy();
      throw new HttpError(413, 'file too large');
    }
    const chunks: Buffer[] = [];
    let n = 0;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => res.destroy(new Error('the download took too long')), Math.max(1000, end - Date.now()));
      res.on('data', (c: Buffer) => {
        n += c.length;
        if (n > maxBytes) res.destroy(new HttpError(413, 'file too large'));
        else chunks.push(c);
      });
      res.on('end', () => (clearTimeout(timer), resolve()));
      res.on('error', (e) => (clearTimeout(timer), reject(e instanceof HttpError ? e : new HttpError(502, `could not download ${u.href}: ${e.message}`))));
      res.on('close', () => (clearTimeout(timer), n > maxBytes ? reject(new HttpError(413, 'file too large')) : resolve()));
    });
    return { bytes: Buffer.concat(chunks), contentType: String(res.headers['content-type'] ?? ''), url: u };
  }
  throw new HttpError(502, 'too many redirects');
}
