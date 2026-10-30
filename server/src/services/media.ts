// Project media (CONTRACT "Media clips"): every file added to a project (upload, add_asset, import) is made ready for the
// editor in the background with `python -m studio.media prepare` - probe at once (the editor can place and play a file
// the browser decodes right away), then the waveform, the filmstrip and, only for files a browser cannot play, a small
// hardware-encoded proxy. Nothing heavy runs: no transcription, no tracking. Results live next to the file:
//   <project>/assets/.media/<file name>/meta.json, peaks.json, strip.jpg, proxy.mp4
// and every step is pushed to open editors as {type: "assets", id, name, media}.
// Also: lining up a second recording with the main video by sound (`python -m studio.media sync`).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { engineEnv, cleanEnv } from '../config.js';
import { HttpError, type ProjectRef } from '../types.js';
import { promises as fs } from 'node:fs';
import { isInside, readJson, slashPath, statOrNull, writeFileAtomic } from '../util/fsx.js';
import { limiter } from './thumbs.js';
import type { Studio } from './studio.js';

/** What the editor needs to use a file of the project (URLs are relative to the server). */
export interface AssetMedia {
  /** probed: placeable (plays when web); proxy: making the playable copy; ready: everything done; failed: unreadable */
  state: 'pending' | 'probed' | 'proxy' | 'ready' | 'failed';
  kind?: 'video' | 'image' | 'audio';
  duration?: number | null;
  w?: number | null;
  h?: number | null;
  fps?: number | null;
  has_audio?: boolean;
  /** a browser plays the file itself */
  web?: boolean;
  /** what the editor plays: the file, or its proxy; null while a proxy is being made */
  play?: string | null;
  proxy?: string | null;
  strip?: { url: string; n: number; fw: number; fh: number } | null;
  peaks?: string | null;
  /** 0-1 while the proxy is made */
  progress?: number;
  error?: string;
}

interface MetaFile {
  sig?: string;
  state?: AssetMedia['state'];
  kind?: AssetMedia['kind'];
  duration?: number | null;
  w?: number | null;
  h?: number | null;
  fps?: number | null;
  has_audio?: boolean;
  web?: boolean;
  proxy?: { file: string } | null;
  strip?: { file: string; n: number; fw: number; fh: number } | null;
  peaks?: { file: string; rate: number } | null;
  error?: string;
}

/**
 * Media clips whose file is not one of the project's own (outside its folder), new in `next` (paths the previous plan
 * already used are left alone, so a project moved with its files still saves). Every save refuses them: a clip can never
 * make the engine read another project or any other file of the machine.
 */
export function foreignMedia(
  next: { effects: { fx: string; [k: string]: unknown }[] },
  prev: { effects: { fx: string; [k: string]: unknown }[] } | null,
  dir: string,
  source?: string | null,
): string[] {
  const norm = (p: string) => path.resolve(p).toLowerCase();
  const known = new Set((prev?.effects ?? []).filter((c) => c.fx === 'media' && typeof c.src === 'string' && c.src).map((c) => norm(String(c.src))));
  if (source) known.add(norm(source)); // its own main video (in a corner over another recording)
  const out: string[] = [];
  for (const c of next.effects) {
    if (c.fx !== 'media' || typeof c.src !== 'string' || !c.src.trim()) continue;
    const src = c.src.trim();
    if (!path.isAbsolute(src) || known.has(norm(src))) continue;
    if (!isInside(dir, src)) out.push(src);
  }
  return out;
}

/** at most two files are prepared at once (a drop of many files must not stall the machine) */
const slot = limiter(2);

/** The same stamp the engine writes (studio/media.py file_sig): size and whole-second mtime. */
export function fileSig(st: { size: number; mtimeMs: number }): string {
  return `${st.size}:${Math.floor(st.mtimeMs / 1000)}`;
}

/** The folder of a file's prepared media. */
export function mediaDir(ref: ProjectRef, name: string): string {
  return path.join(ref.dir, 'assets', '.media', name);
}

export class AssetMediaService {
  /** preparation running per file (absolute path) */
  private running = new Map<string, Promise<void>>();
  /** proxy progress per file */
  private progress = new Map<string, number>();
  /** files the engine could not prepare at all (no meta written), by file stamp: not retried until the file changes */
  private failed = new Map<string, string>();
  private retries = new Map<string, number>();

  constructor(private studio: Studio) {}

  /** URL of a file inside the project folder */
  private url(ref: ProjectRef, file: string): string {
    const rel = path.relative(ref.dir, file).split(path.sep).map(encodeURIComponent).join('/');
    return `/media/${ref.id}/${rel}`;
  }

  /** The prepared media of a file of the project; starts preparing it when nothing (current) is there. */
  async info(ref: ProjectRef, file: string): Promise<AssetMedia> {
    const st = await statOrNull(file);
    if (!st?.isFile()) return { state: 'failed', error: 'the file is missing' };
    const name = path.basename(file);
    const dir = mediaDir(ref, name);
    const m = await readJson<MetaFile>(path.join(dir, 'meta.json')).catch(() => undefined);
    if (!m || m.sig !== fileSig(st)) {
      if (this.failed.get(file) === fileSig(st) && !this.running.has(file)) return { state: 'failed', error: 'the engine could not read this file' };
      this.prepare(ref, file);
      return { state: 'pending' };
    }
    // a run that died (server restart, a crash): again, twice at most per file version
    if (m.state !== 'ready' && m.state !== 'failed' && !this.running.has(file) && (this.retries.get(`${file}|${m.sig}`) ?? 0) < 2) {
      this.retries.set(`${file}|${m.sig}`, (this.retries.get(`${file}|${m.sig}`) ?? 0) + 1);
      this.prepare(ref, file);
    }
    const v = Math.floor(st.mtimeMs);
    const at = (rel: string) => `${this.url(ref, path.join(dir, rel))}?v=${v}`;
    const proxy = m.proxy?.file ? at(m.proxy.file) : null;
    const own = `${this.url(ref, file)}?v=${v}`;
    const out: AssetMedia = {
      state: m.state ?? 'pending',
      kind: m.kind,
      duration: m.duration ?? null,
      w: m.w ?? null,
      h: m.h ?? null,
      fps: m.fps ?? null,
      has_audio: !!m.has_audio,
      web: !!m.web,
      play: m.kind === 'image' ? own : m.web ? own : proxy,
      proxy,
      strip: m.strip ? { url: at(m.strip.file), n: m.strip.n, fw: m.strip.fw, fh: m.strip.fh } : null,
      peaks: m.peaks?.file ? at(m.peaks.file) : null,
    };
    if (this.progress.has(file)) out.progress = this.progress.get(file);
    if (m.error) out.error = m.error;
    return out;
  }

  /** Prepare a file of the project in the background (deduplicated per file; events tell open editors each step). */
  prepare(ref: ProjectRef, file: string): Promise<void> {
    const cur = this.running.get(file);
    if (cur) return cur;
    const run = slot(() => this.run(ref, file))
      .catch(() => undefined)
      .finally(() => {
        this.running.delete(file);
        this.progress.delete(file);
      });
    this.running.set(file, run);
    return run;
  }

  /** Wait until a file is placeable (probed) or done; the media as it is then. */
  async ready(ref: ProjectRef, file: string, timeoutMs = 120_000): Promise<AssetMedia> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const m = await this.info(ref, file);
      if (m.state === 'ready' || m.state === 'failed' || Date.now() > end) return m;
      const r = this.running.get(file);
      await Promise.race([r ?? Promise.resolve(), new Promise((res) => setTimeout(res, 150))]);
    }
  }

  private emit(ref: ProjectRef, file: string) {
    void this.info(ref, file)
      .then((media) => this.studio.bus.emit({ type: 'assets', id: ref.id, name: path.basename(file), path: slashPath(file), media }))
      .catch(() => undefined);
  }

  private async run(ref: ProjectRef, file: string): Promise<void> {
    const dir = mediaDir(ref, path.basename(file));
    // placeable at once: ffprobe answers in a fraction of a second, the engine's run (waveform, filmstrip, proxy)
    // follows and rewrites the same facts
    const st = await statOrNull(file);
    const cur = await readJson<MetaFile>(path.join(dir, 'meta.json')).catch(() => undefined);
    if (st && cur?.sig !== fileSig(st)) {
      // another file under this name: what was made for the old one goes
      for (const n of ['proxy.mp4', 'peaks.json', 'strip.jpg']) await fs.rm(path.join(dir, n), { force: true }).catch(() => undefined);
      const q = await quickProbe(file).catch(() => null);
      if (q) {
        await fs.mkdir(dir, { recursive: true });
        await writeFileAtomic(path.join(dir, 'meta.json'), JSON.stringify({ ...q, sig: fileSig(st), state: 'probed' }, null, 1)).catch(() => undefined);
        this.emit(ref, file);
      }
    }
    return new Promise<void>((resolve) => {
      const child = spawn(this.studio.cfg.python, ['-m', 'studio.media', 'prepare', file, dir, '--json'], {
        cwd: this.studio.cfg.repoRoot,
        windowsHide: true,
        env: engineEnv(this.studio.cfg, { RS_JSON: '1' }),
      });
      let buf = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (d: string) => {
        buf += d;
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          let ev: Record<string, unknown>;
          try {
            ev = JSON.parse(line) as Record<string, unknown>;
          } catch {
            continue;
          }
          if (ev.event === 'progress' && ev.stage === 'proxy') {
            const f = Number(ev.done) / Math.max(1, Number(ev.total) || 100);
            this.progress.set(file, Math.round(f * 100) / 100);
            this.emit(ref, file);
          } else if (ev.event === 'stage' || ev.event === 'result' || ev.event === 'error') this.emit(ref, file);
        }
      });
      child.stderr.on('data', () => undefined);
      const done = async () => {
        const st = await statOrNull(file);
        const m = await readJson<MetaFile>(path.join(dir, 'meta.json')).catch(() => undefined);
        if (st && m?.sig !== fileSig(st)) this.failed.set(file, fileSig(st));
        else this.failed.delete(file);
      };
      child.on('error', () => void done().finally(() => (this.emit(ref, file), resolve())));
      child.on('close', async () => {
        await done();
        this.progress.delete(file);
        this.emit(ref, file);
        resolve();
      });
    });
  }

  /**
   * Offset of a recording against the project's main video, from their sound: file time = source time + offset.
   * `file` must be a file of the project (its assets) or the media folders; `reference` defaults to the project's source.
   */
  async sync(ref: ProjectRef, file: string, reference?: string): Promise<{ offset: number; confidence: number; seconds: number; reference: string }> {
    const refFile = reference ?? ref.source;
    if (!refFile || !(await statOrNull(refFile))?.isFile()) throw new HttpError(409, 'the project has no source video to sync with');
    if (!(await statOrNull(file))?.isFile()) throw new HttpError(404, `no file ${path.basename(file)} in the project`);
    const r = await runEngine(this.studio, ['-m', 'studio.media', 'sync', refFile, file, '--json']);
    if (!r.ok) throw new HttpError(422, r.error ?? 'could not line the recordings up by sound');
    return { offset: Number(r.result.offset), confidence: Number(r.result.confidence), seconds: Number(r.result.seconds), reference: slashPath(refFile) };
  }
}

const BROWSER_VIDEO: Record<string, string[]> = { '.mp4': ['h264', 'av1'], '.m4v': ['h264', 'av1'], '.mov': ['h264'], '.webm': ['vp8', 'vp9', 'av1'] };
const WEB_AUDIO = ['aac', 'mp3', 'opus', 'vorbis', 'flac'];
const IMAGE = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'];

/** The facts of studio/media.py probe_media straight from ffprobe (same rules for "a browser plays it"). */
export function quickProbe(file: string): Promise<Partial<MetaFile> | null> {
  return new Promise((resolve) => {
    const p = spawn('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { env: cleanEnv(), windowsHide: true });
    let out = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d: string) => (out += d));
    p.on('error', () => resolve(null));
    p.on('close', (code) => {
      if (code !== 0) return resolve(null);
      try {
        const j = JSON.parse(out) as { streams?: Record<string, unknown>[]; format?: { duration?: string } };
        const ext = path.extname(file).toLowerCase();
        const streams = j.streams ?? [];
        const auds = streams.filter((s) => s.codec_type === 'audio');
        const vids = streams.filter((s) => s.codec_type === 'video' && !((s.disposition as { attached_pic?: number } | undefined)?.attached_pic));
        const dur = Number(j.format?.duration) || null;
        if (IMAGE.includes(ext)) {
          const v = vids[0] ?? {};
          return resolve({ kind: 'image', duration: null, w: Number(v.width) || null, h: Number(v.height) || null, fps: null, has_audio: false, web: ext !== '.bmp' });
        }
        if (!vids.length) return resolve(auds.length ? { kind: 'audio', duration: dur, w: null, h: null, fps: null, has_audio: true, web: ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.flac'].includes(ext) } : null);
        const v = vids[0]!;
        const side = (v.side_data_list as { rotation?: number }[] | undefined)?.find((x) => x.rotation !== undefined)?.rotation;
        const rot = Math.abs(Math.round(Number(side ?? (v.tags as { rotate?: string } | undefined)?.rotate ?? 0) / 90) * 90) % 180;
        let w = Number(v.width) || 0;
        let h = Number(v.height) || 0;
        if (rot === 90) [w, h] = [h, w];
        const [n, d] = String(v.avg_frame_rate ?? v.r_frame_rate ?? '30/1').split('/').map(Number);
        const pix = String(v.pix_fmt ?? '');
        const hdr = ['smpte2084', 'arib-std-b67'].includes(String(v.color_transfer ?? ''));
        const a = String(auds[0]?.codec_name ?? '');
        const web = (BROWSER_VIDEO[ext] ?? []).includes(String(v.codec_name)) && ['yuv420p', 'yuvj420p'].includes(pix) && !hdr && (!auds.length || WEB_AUDIO.includes(a));
        resolve({ kind: 'video', duration: dur, w, h, fps: n && d ? Math.round((n / d) * 1000) / 1000 : null, has_audio: auds.length > 0, web });
      } catch {
        resolve(null);
      }
    });
  });
}

/** `python <args> --json`: the result event (or the error). */
function runEngine(studio: Studio, args: string[]): Promise<{ ok: boolean; error: string | null; result: Record<string, unknown> }> {
  return new Promise((resolve) => {
    const child = spawn(studio.cfg.python, args, { cwd: studio.cfg.repoRoot, windowsHide: true, env: engineEnv(studio.cfg, { RS_JSON: '1' }) });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d: string) => (out += d));
    child.stderr.on('data', (d: string) => (err = (err + d).slice(-4000)));
    child.on('error', (e) => resolve({ ok: false, error: e.message, result: {} }));
    child.on('close', (code) => {
      let result: Record<string, unknown> = {};
      let error: string | null = null;
      for (const line of out.split(/\r?\n/)) {
        try {
          const ev = JSON.parse(line) as Record<string, unknown>;
          if (ev.event === 'result') result = ev;
          if (ev.event === 'error') error = String(ev.msg ?? 'engine error');
        } catch {
          /* not a JSON line */
        }
      }
      resolve({ ok: code === 0 && !error, error: error ?? (code === 0 ? null : err.trim().split('\n').pop() ?? `exit ${code}`), result });
    });
  });
}

