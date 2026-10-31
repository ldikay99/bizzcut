// Media from outside the project for the chat, with no legal risk for the user:
//  - openly licensed images (Wikimedia Commons, then Openverse: CC0, public domain and CC BY only, usable
//    commercially; CC BY-SA, non-commercial and no-derivatives licences are never offered) found by words, seen by
//    the model as one contact sheet, and copied into the project only when the model picks one it was shown;
//  - a link the user pasted and explicitly asked to use (their responsibility, like an upload): a media file is
//    downloaded through the public-only fetch (netguard); a video page of a platform (YouTube, Vimeo, TikTok...) with
//    yt-dlp when the server has it.
// Where every outside file came from (origin, source page, licence, author, the credit a CC BY licence asks for) is
// kept per project in <project>.studio/asset-sources.json and shown with the project files to the model.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanEnv } from '../config.js';
import { HttpError } from '../types.js';
import { writeFileAtomic } from '../util/fsx.js';
import { fetchPublic } from '../services/netguard.js';
import { socialPlatform } from '../services/references.js';

export const OPENVERSE = 'https://api.openverse.org/v1/images/';
/** Licences offered: usable commercially, no share-alike terms on the video. */
export const OPEN_LICENCES = ['cc0', 'pdm', 'by'];

export interface WebImage {
  /** short id the model uses to pick it (w1, w2...) */
  ref: string;
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  width?: number;
  height?: number;
  creator?: string;
  license: string;
  license_version?: string;
  license_url?: string;
  source_page?: string;
  provider?: string;
  /** the credit line a CC BY licence asks for (null: none required) */
  attribution: string | null;
}

export interface AssetSource {
  file: string;
  origin: 'open-licence' | 'user-link';
  /** the library an open-licence image came from (wikimedia commons, flickr...) */
  library?: string;
  at: string;
  title?: string;
  source_page?: string;
  url?: string;
  license?: string;
  license_url?: string;
  creator?: string;
  attribution?: string | null;
  note?: string;
}

const licenceName = (l: string, v?: string) => (l === 'cc0' ? 'CC0 1.0 (public domain dedication)' : l === 'pdm' ? 'Public Domain Mark' : `CC ${l.toUpperCase()}${v ? ` ${v}` : ''}`);

/** Openverse results as offered images (only the open licences, never mature content). */
export function openverseImages(j: unknown, max = 6): WebImage[] {
  const results = ((j ?? {}) as { results?: Record<string, unknown>[] }).results ?? [];
  const out: WebImage[] = [];
  for (const r of results) {
    const license = String(r.license ?? '').toLowerCase();
    if (!OPEN_LICENCES.includes(license) || r.mature === true) continue;
    if (typeof r.url !== 'string' || typeof r.id !== 'string') continue;
    const version = typeof r.license_version === 'string' ? r.license_version : undefined;
    const title = String(r.title ?? 'image').slice(0, 120);
    const creator = typeof r.creator === 'string' ? r.creator.slice(0, 120) : undefined;
    out.push({
      ref: `w${out.length + 1}`,
      id: r.id,
      title,
      url: r.url,
      thumbnail: typeof r.thumbnail === 'string' ? r.thumbnail : `${OPENVERSE}${encodeURIComponent(r.id)}/thumb/`,
      ...(typeof r.width === 'number' ? { width: r.width } : {}),
      ...(typeof r.height === 'number' ? { height: r.height } : {}),
      ...(creator ? { creator } : {}),
      license: licenceName(license, version),
      ...(version ? { license_version: version } : {}),
      ...(typeof r.license_url === 'string' ? { license_url: r.license_url } : {}),
      ...(typeof r.foreign_landing_url === 'string' ? { source_page: r.foreign_landing_url } : {}),
      ...(typeof r.source === 'string' ? { provider: r.source } : {}),
      attribution: license === 'by' ? `"${title}"${creator ? ` by ${creator}` : ''}, ${licenceName(license, version)}${typeof r.license_url === 'string' ? ` (${r.license_url})` : ''}` : null,
    });
    if (out.length >= max) break;
  }
  return out;
}

export const COMMONS = 'https://commons.wikimedia.org/w/api.php';
/** Wikimedia asks API clients to name themselves. */
const UA = 'ReelStudio/1.0 (video editor; open-licence image search)';

/** A Wikimedia Commons licence name we offer: CC0, public domain or CC BY (never share-alike, NC or ND). */
export function commonsLicence(name: string): { license: string; by: boolean } | null {
  const n = name.trim();
  if (/\b(sa|nc|nd)\b|share.?alike|non.?commercial|no.?deriv/i.test(n)) return null;
  if (/^cc0\b/i.test(n)) return { license: 'CC0 1.0 (public domain dedication)', by: false };
  if (/^(public domain|pd\b|pdm\b)/i.test(n)) return { license: 'Public domain', by: false };
  const m = /^cc[ -]by[ -]?(\d(?:\.\d)?)?$/i.exec(n);
  if (m) return { license: `CC BY${m[1] ? ` ${m[1]}` : ''}`, by: true };
  return null;
}

const plain = (html: unknown) =>
  String(html ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Wikimedia Commons search results as offered images (only the licences we offer). */
export function commonsImages(j: unknown, max = 6): WebImage[] {
  const pages = Object.values(((j ?? {}) as { query?: { pages?: Record<string, Record<string, unknown>> } }).query?.pages ?? {}).sort(
    (a, b) => Number(a.index ?? 0) - Number(b.index ?? 0),
  );
  const out: WebImage[] = [];
  for (const pg of pages) {
    const ii = (Array.isArray(pg.imageinfo) ? pg.imageinfo[0] : null) as Record<string, unknown> | null;
    if (!ii || !/^image\/(jpeg|png|webp)$/.test(String(ii.mime ?? ''))) continue;
    const meta = (ii.extmetadata ?? {}) as Record<string, { value?: unknown }>;
    const lic = commonsLicence(plain(meta.LicenseShortName?.value));
    if (!lic) continue;
    const big = typeof ii.thumburl === 'string' ? ii.thumburl : typeof ii.url === 'string' ? ii.url : null;
    if (!big) continue;
    const title0 = (plain(meta.ObjectName?.value) || String(pg.title ?? '')).toLowerCase().slice(0, 28);
    if (out.some((x) => x.title.toLowerCase().slice(0, 28) === title0)) continue;
    const title = (plain(meta.ObjectName?.value) || String(pg.title ?? 'image').replace(/^File:/, '').replace(/\.\w+$/, '')).slice(0, 120);
    const creator = plain(meta.Artist?.value).slice(0, 120) || undefined;
    const licenseUrl = plain(meta.LicenseUrl?.value) || undefined;
    out.push({
      ref: `w${out.length + 1}`,
      id: `commons:${String(pg.pageid ?? title)}`,
      title,
      url: big,
      thumbnail: big.replace(/\/(\d+)px-([^/]+)$/, '/330px-$2'),
      ...(typeof ii.width === 'number' ? { width: ii.width, height: Number(ii.height) } : {}),
      ...(creator ? { creator } : {}),
      license: lic.license,
      ...(licenseUrl ? { license_url: licenseUrl } : {}),
      ...(typeof ii.descriptionurl === 'string' ? { source_page: ii.descriptionurl } : {}),
      provider: 'wikimedia commons',
      attribution: lic.by ? `"${title}"${creator ? ` by ${creator}` : ''}, ${lic.license}${licenseUrl ? ` (${licenseUrl})` : ''}, via Wikimedia Commons` : null,
    });
    if (out.length >= max) break;
  }
  return out;
}

async function getJson(url: string, o: { fetch?: typeof fetch; signal?: AbortSignal; timeoutMs: number; headers?: Record<string, string> }): Promise<unknown> {
  const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(o.timeoutMs)]) : AbortSignal.timeout(o.timeoutMs);
  const res = await (o.fetch ?? fetch)(url, { headers: { accept: 'application/json', ...(o.headers ?? {}) }, signal });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res.json();
}

/**
 * Search openly licensed images by words (English words find more): Wikimedia Commons first (fast; CC0, public
 * domain and CC BY only, 1280 px versions), then Openverse when Commons has fewer than 3.
 */
export async function searchOpenImages(query: string, o: { fetch?: typeof fetch; signal?: AbortSignal; max?: number } = {}): Promise<WebImage[]> {
  const q = query.trim().slice(0, 200);
  if (!q) throw new HttpError(400, 'give the words to search');
  const max = o.max ?? 6;
  const errors: string[] = [];
  let found: WebImage[] = [];
  try {
    const url =
      `${COMMONS}?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=40&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}` +
      '&prop=imageinfo&iiprop=url|extmetadata|size|mime&iiurlwidth=1280&iiextmetadatafilter=LicenseShortName|Artist|LicenseUrl|ObjectName';
    found = commonsImages(await getJson(url, { ...o, timeoutMs: 15_000, headers: { 'user-agent': UA, 'api-user-agent': UA } }), max);
  } catch (err) {
    errors.push(`Wikimedia Commons ${String((err as Error)?.message ?? err).slice(0, 80)}`);
  }
  if (found.length < 3) {
    try {
      const url = `${OPENVERSE}?q=${encodeURIComponent(q)}&license=${OPEN_LICENCES.join(',')}&mature=false&page_size=20`;
      const seen = new Set(found.map((x) => x.url));
      for (const img of openverseImages(await getJson(url, { ...o, timeoutMs: 10_000 }), max)) if (!seen.has(img.url) && found.length < max) found.push(img);
    } catch (err) {
      errors.push(`Openverse ${String((err as Error)?.message ?? err).slice(0, 80)}`);
    }
  }
  if (!found.length && errors.length) throw new HttpError(502, `the open image libraries did not answer (${errors.join('; ')}): try again with fewer, simpler English words`);
  return found.map((x, i) => ({ ...x, ref: `w${i + 1}` }));
}

async function run(cmd: string, args: string[], timeoutMs: number): Promise<{ code: number; err: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: cleanEnv(), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', (d: string) => (err = (err + d).slice(-4000)));
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, err });
    });
  });
}

/** One JPEG with the thumbnails side by side (3 per row, each fitted in a 220 px square), in the order given. */
export async function thumbSheet(images: WebImage[], o: { fetchLimits?: Parameters<typeof fetchPublic>[1] } = {}): Promise<{ mimeType: string; data: string } | null> {
  if (!images.length) return null;
  const dir = path.join(os.tmpdir(), `reel-thumbs-${randomBytes(6).toString('hex')}`);
  await fs.mkdir(dir, { recursive: true });
  try {
    // each thumbnail fitted in a white 220 px square as a JPEG (ffmpeg reads the downloaded file by its real type),
    // a blank square when it cannot be fetched (the order stays: the model is told which square is which)
    let n = 0;
    for (const img of images) {
      n++;
      const square = path.join(dir, `t_${String(n).padStart(2, '0')}.jpg`);
      let made = false;
      try {
        const r = await fetchPublic(img.thumbnail, { maxBytes: 5 * 1024 ** 2, timeoutMs: 15_000, maxRedirects: 3, ...o.fetchLimits });
        const ext = /png/.test(r.contentType) ? '.png' : /webp/.test(r.contentType) ? '.webp' : /gif/.test(r.contentType) ? '.gif' : '.jpg';
        const src = path.join(dir, `src_${n}${ext}`);
        await fs.writeFile(src, r.bytes);
        const c = await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', 'scale=220:220:force_original_aspect_ratio=decrease,pad=220:220:(ow-iw)/2:(oh-ih)/2:white', '-frames:v', '1', '-q:v', '4', square], 20_000);
        made = c.code === 0;
      } catch {
        made = false;
      }
      if (!made) await run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=220x220', '-frames:v', '1', square], 20_000).catch(() => undefined);
    }
    const cols = Math.min(3, n);
    const rows = Math.ceil(n / cols);
    const out = path.join(dir, 'sheet.jpg');
    const r = await run('ffmpeg', ['-v', 'error', '-y', '-start_number', '1', '-i', path.join(dir, 't_%02d.jpg'), '-vf', `tile=${cols}x${rows}:padding=4:color=white`, '-frames:v', '1', '-q:v', '5', out], 30_000);
    if (r.code !== 0) return null;
    return { mimeType: 'image/jpeg', data: (await fs.readFile(out)).toString('base64') };
  } catch {
    return null;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// where outside files came from
// ---------------------------------------------------------------------------------------------------------------

const SOURCES = 'asset-sources.json';

export async function readSources(projectDir: string): Promise<AssetSource[]> {
  try {
    const j = JSON.parse(await fs.readFile(path.join(projectDir, SOURCES), 'utf8')) as { files?: AssetSource[] };
    return Array.isArray(j.files) ? j.files : [];
  } catch {
    return [];
  }
}

export async function recordSource(projectDir: string, s: AssetSource): Promise<void> {
  const list = (await readSources(projectDir)).filter((x) => x.file !== s.file);
  list.push(s);
  await writeFileAtomic(path.join(projectDir, SOURCES), JSON.stringify({ files: list.slice(-500) }, null, 1));
}

// ---------------------------------------------------------------------------------------------------------------
// links the user pasted
// ---------------------------------------------------------------------------------------------------------------

/** The urls written in a text (http / https only, trailing punctuation dropped). */
export function urlsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    const u = m[0].replace(/[),.;:!?\]}]+$/, '');
    try {
      const p = new URL(u);
      if ((p.protocol === 'http:' || p.protocol === 'https:') && !out.includes(p.href)) out.push(p.href);
    } catch {
      /* not a url */
    }
  }
  return out;
}

/** A YouTube watch / shorts / youtu.be link (Gemini watches these as video). */
export function isYouTube(u: string): boolean {
  try {
    const h = new URL(u).hostname.replace(/^www\.|^m\./, '');
    return h === 'youtu.be' || h === 'youtube.com' || h.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

/** The yt-dlp program: REEL_YTDLP, else "yt-dlp" on the PATH; null when it does not run. */
let ytdlp: Promise<string | null> | null = null;
export function findYtDlp(env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  if (ytdlp) return ytdlp;
  const cmd = env.REEL_YTDLP?.trim() || 'yt-dlp';
  ytdlp = run(cmd, ['--version'], 15_000)
    .then((r) => (r.code === 0 ? cmd : null))
    .catch(() => null);
  return ytdlp;
}

/**
 * Download the video of a platform page with yt-dlp into `dir` (an empty folder inside the project): one video, mp4,
 * at most 1080p and 500 MB, no playlist, no config files, 5 minutes. Returns the file.
 */
export async function downloadPlatformVideo(url: string, dir: string, o: { cmd?: string } = {}): Promise<string> {
  if (!socialPlatform(url)) throw new HttpError(400, 'only video pages of a known platform are downloaded this way');
  const cmd = o.cmd ?? (await findYtDlp());
  if (!cmd) throw new HttpError(501, 'downloading from video platforms is not available on this server (no yt-dlp): ask the user to download the video and upload it');
  await fs.mkdir(dir, { recursive: true });
  const r = await run(
    cmd,
    ['--ignore-config', '--no-playlist', '--no-cache-dir', '--no-progress', '--restrict-filenames', '--max-filesize', '500M', '-f', 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b[height<=1080]/b', '--merge-output-format', 'mp4', '-o', path.join(dir, 'link.%(ext)s'), '--', url],
    300_000,
  );
  const files = (await fs.readdir(dir).catch(() => [] as string[])).filter((n) => /^link\.(mp4|mkv|webm|mov)$/i.test(n));
  if (r.code !== 0 || !files.length) throw new HttpError(502, `the video could not be downloaded: ${r.err.split('\n').filter((l) => /ERROR/.test(l)).pop()?.slice(0, 200) ?? 'unknown error'}`);
  return path.join(dir, files[0]!);
}
