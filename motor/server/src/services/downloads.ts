// What a project has delivered and links to download it: the final render of every version and the exports, each
// with a signed link (services/signed.ts) that works for a limited time without the bearer token - so a connected
// model (also one whose token only opens /mcp) can fetch the file with its own HTTP client or hand the link to the
// user. Only files of this project: finals next to its source, exports in its exports/ folder.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError, type JobInfo } from '../types.js';
import { statOrNull } from '../util/fsx.js';
import { exportsDir } from './projects.js';
import { absoluteUrl, LINK_TTL, signPath } from './signed.js';
import type { Studio } from './studio.js';

export interface Download {
  kind: 'final' | 'export';
  name: string;
  version: string | null;
  size: number;
  updated: string;
  /** absolute signed link (REEL_PUBLIC_URL, else this server's address) */
  url: string;
  /** the same link as a path of this server */
  path: string;
  expires: string;
}

/** Final renders of every version and the exports of a project, with signed links (ttl seconds, default 1 h). */
export async function listDownloads(studio: Studio, id: string, opts: { ttl?: number; job?: JobInfo | null } = {}) {
  const ref = await studio.projects.resolve(id);
  const ttl = opts.ttl ?? LINK_TTL.get;
  const sign = (p: string) => {
    const s = signPath(studio.cfg, p, 'get', ttl);
    // ?download=1: saved under the file's own name
    const withName = `${s.path}&download=1`;
    return { url: absoluteUrl(studio.cfg, withName), path: withName, expires: s.expires };
  };
  const out: Download[] = [];
  const view = await studio.projects.versionsView(ref);
  for (const v of view.versions) {
    if (!v.final_url) continue;
    const file = await studio.projects.finalFile(ref, v.id).catch(() => null);
    const st = file ? await statOrNull(file) : null;
    if (!file || !st?.isFile()) continue;
    out.push({ kind: 'final', name: path.basename(file), version: v.id, size: st.size, updated: st.mtime.toISOString(), ...sign(`/media/${encodeURIComponent(ref.id)}/@final/${v.id}`) });
  }
  const dir = exportsDir(ref);
  const stem = ref.stem.replace(/\.proxy$/i, '').toLowerCase();
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    /* no exports yet */
  }
  for (const n of names.sort()) {
    if (!n.toLowerCase().startsWith(stem) || /\.part\.\w+$/i.test(n)) continue;
    const st = await statOrNull(path.join(dir, n));
    if (!st?.isFile()) continue;
    const m = /_([A-Z0-9]{1,32})_[^_]+\.\w+$/i.exec(n);
    out.push({ kind: 'export', name: n, version: m ? m[1]!.toLowerCase() : null, size: st.size, updated: st.mtime.toISOString(), ...sign(`/media/${encodeURIComponent(ref.id)}/@exports/${encodeURIComponent(n)}`) });
  }
  let file: Download | null = null;
  if (opts.job) {
    const j = opts.job;
    if (j.project !== ref.id || (j.kind !== 'render' && j.kind !== 'export')) throw new HttpError(400, `job ${j.id} is not a render or export of this project`);
    if (j.state !== 'done') throw new HttpError(409, `job ${j.id} is ${j.state}: wait for it (job_status {jobId, wait: true}) and ask again`);
    const out0 = String((j.result as { out?: unknown } | null)?.out ?? '');
    file = out.find((d) => d.name === path.basename(out0)) ?? null;
    if (!file) throw new HttpError(404, `the file of job ${j.id} is gone (${path.basename(out0)})`);
  }
  return {
    ...(file ? { file } : {}),
    downloads: out,
    note: out.length
      ? 'GET the url with any HTTP client (no other auth needed) before it expires; ask again for fresh links.'
      : 'nothing to download yet: render (final video of a version) or export (a platform preset) first',
  };
}
