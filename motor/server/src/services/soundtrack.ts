// Live soundtrack for the editor's player (studio/soundtrack.py): the export's music + sound design + media-clip sound,
// without the voice, as 4-channel FLAC chunks the player streams with WebAudio on the playback clock.
//
// - One warm engine worker (`python -m studio.soundtrack --serve`): no import cost per edit, in-memory caches of the
//   voice, the music arrangement and every synthesized sound. Started on the first request, stopped after IDLE_MS.
// - Requests are keyed by the parts of the plan that can change the sound (soundKey) + the cut, the music / media
//   files and the engine's audio code: an edit that only moves a title on the picture never rebuilds anything, undo /
//   redo find their stem on disk. Newest request per project wins: a running build of an older plan is cancelled,
//   an older queued one dropped. Nothing waits on a build: callers get the state now and a `soundtrack` event later.
// - Stems live in <project>/cut.studio/soundtrack/<key>/ (newest kept within a byte budget), the sample bank of the
//   player's instant layer (canonical synth sounds) in <state dir>/soundtrack-bank/ (machine-wide, no user data).
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { cleanEnv, type Config } from '../config.js';
import { killTree } from '../engine/engine.js';
import type { Clip, Plan, ProjectRef } from '../types.js';
import { HttpError } from '../types.js';
import { readJson, slashPath, statOrNull, writeJsonAtomic } from '../util/fsx.js';
import type { EventBus } from './events.js';
import { isEnabled } from './plan.js';
import { soundPackDir } from './soundPacks.js';

/** Plan settings that change the soundtrack. */
export const PLAN_SOUND_KEYS = ['sfx', 'sfx_dir', 'music', 'audio', 'loudness', 'ceiling', 'music_db', 'sound_pack', 'sfx_bank'] as const;
/** Clip keys studio/sfx.py events() reads (text / labels / images only by their number of `|` items). */
export const CLIP_SOUND_KEYS = ['fx', 'start', 'end', 'at', 'track', 'dir', 'sfx', 'sfx_gain', 'speed', 'stagger', 'ticks', 'times', 'scene_sounds', 'in'] as const;
export const CLIP_COUNT_KEYS = ['text', 'labels', 'images'] as const;
/** Media clip keys the media sound (studio/media_clip.py audio_bed) and its scene sounds (scene_sounds, sfx, sfx_gain) read. */
export const MEDIA_SOUND_KEYS = ['fx', 'src', 'start', 'end', 'in', 'fade_in', 'fade_out', 'match', 'mute', 'offset', 'speed', 'sync', 'track', 'volume', 'scene_sounds', 'sfx', 'sfx_gain'] as const;
/** Row switches that change what is heard (order: the engine's render order breaks ties between sounds). */
export const ROW_SOUND_KEYS = ['mute', 'hidden', 'solo', 'gain_db', 'order'] as const;
/** Engine files whose code makes the stem. */
export const AUDIO_CODE = ['sfx.py', 'music.py', 'master.py', 'audio.py', 'voice.py', 'voice_dsp.py', 'audio_fx.py', 'media_clip.py', 'soundtrack.py', 'render.py',
  'sound/engine.py', 'sound/bank.py', 'sound/presets.py', 'sound/dsp.py', 'sound/packs.py', 'sound/bank/ORIGIN.json', 'sound/bank/VETOED.json'];

const IDLE_MS = 5 * 60_000;
/** stems kept per project (newest first) within this many bytes; at least MIN_KEEP */
const KEEP_BYTES = 400 * 1024 * 1024;
const MIN_KEEP = 3;
export const STEM_DIR = path.join('cut.studio', 'soundtrack');
const KEY_RE = /^[0-9a-f]{20}$/;
const FILE_RE = /^(manifest\.json|c_\d{3,5}\.flac)$/;
const BANK_FILE_RE = /^(index\.json|[a-z_]+_[0-9a-f]{10}\.wav)$/;

export type SoundtrackState = 'ready' | 'building' | 'queued' | 'error' | 'no-cut';

export interface SoundtrackStatus {
  project: string;
  /** the version whose plan it is (each version keeps its own newest request) */
  version?: string;
  key: string;
  state: SoundtrackState;
  /** manifest of the stem when ready (chunk files are next to it) */
  url?: string;
  error?: string;
  /** build time (ms) of a stem just made */
  ms?: number;
}

export interface SoundtrackEvent extends SoundtrackStatus {
  type: 'soundtrack';
}

const asList = (v: unknown) => (typeof v === 'string' ? v.split('|').filter((x) => x.trim()).length : Array.isArray(v) ? v.length : v == null ? 0 : 1);

function pick(o: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
}

/** Only what can change the sound, in plan order (stable JSON). Visual edits give the same key. */
export function soundView(plan: Plan): unknown {
  const effects = (plan.effects ?? []).filter(isEnabled).map((c: Clip) => {
    const o = c as unknown as Record<string, unknown>;
    if (o.fx === 'media') return pick(o, MEDIA_SOUND_KEYS);
    const v = pick(o, CLIP_SOUND_KEYS);
    for (const k of CLIP_COUNT_KEYS) if (o[k] !== undefined) v[`#${k}`] = asList(o[k]);
    return v;
  });
  const rows: Record<string, unknown> = {};
  const t = plan.tracks;
  const list = Array.isArray(t) ? t : t && typeof t === 'object' ? Object.entries(t as Record<string, unknown>).map(([id, v]) => ({ ...(v as object), id })) : [];
  for (const r of list as Record<string, unknown>[]) {
    if (!r || typeof r.id !== 'string') continue;
    const v = pick(r, ROW_SOUND_KEYS);
    if (Object.keys(v).length) rows[r.id] = v;
  }
  return { ...pick(plan as Record<string, unknown>, PLAN_SOUND_KEYS), rows: Object.keys(rows).sort().map((k) => [k, rows[k]]), effects };
}

const stamp = async (file: string | null | undefined) => {
  if (!file) return null;
  const st = await statOrNull(file);
  return st ? `${st.size}:${Math.round(st.mtimeMs)}` : 'missing';
};

/** Files the stem reads besides the plan: the music, media clip files, a sample pack. */
function filesOf(plan: Plan): string[] {
  const out: string[] = [];
  const m = plan.music;
  const mf = typeof m === 'string' ? m : m && typeof m === 'object' ? (m as { file?: unknown }).file : null;
  if (typeof mf === 'string' && mf) out.push(mf);
  if (typeof plan.sfx_dir === 'string' && plan.sfx_dir) out.push(plan.sfx_dir);
  for (const c of plan.effects ?? []) {
    const src = (c as unknown as Record<string, unknown>).src;
    if ((c as { fx?: string }).fx === 'media' && typeof src === 'string' && src) out.push(src);
  }
  return out;
}

/** The stem's content key: the sound view of the plan + the cut + every file and engine file it is made from. */
export async function soundtrackKey(cfg: Pick<Config, 'repoRoot'>, ref: ProjectRef, plan: Plan): Promise<string> {
  const files = filesOf(plan);
  const code = await Promise.all(AUDIO_CODE.map((f) => stamp(path.join(cfg.repoRoot, 'studio', f))));
  const parts = [
    1,
    soundView(plan),
    await stamp(path.join(ref.dir, 'cut.mp4')),
    await stamp(path.join(ref.dir, 'cut.timeline.json')),
    await stamp(path.join(ref.dir, 'cut.voice.flac')),
    await Promise.all(files.map(async (f) => [f, await stamp(f)])),
    code,
    // the project's active sound pack: its sounds and their events
    typeof plan.sound_pack === 'string' && plan.sound_pack ? await stamp(path.join(soundPackDir(ref), plan.sound_pack, 'pack.json')) : null,
  ];
  return crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 20);
}

interface WorkerReply {
  event: string;
  id?: string;
  ok?: boolean;
  canceled?: boolean;
  error?: string;
  detail?: string;
  manifest?: Record<string, unknown>;
  bank?: Record<string, unknown>;
  seconds?: number;
}

/** The warm engine process: one JSON request per line in, one result per line out. */
class StemWorker {
  private child: ChildProcess | null = null;
  private waiting = new Map<string, (r: WorkerReply) => void>();
  private buf = '';
  private idle: NodeJS.Timeout | null = null;
  lastError = '';

  constructor(private cfg: Pick<Config, 'python' | 'repoRoot'>) {}

  private start(): ChildProcess {
    const child = spawn(this.cfg.python, ['-m', 'studio.soundtrack', '--serve'], {
      cwd: this.cfg.repoRoot,
      env: { ...cleanEnv(), PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (d: string) => {
      this.buf += d;
      const lines = this.buf.split(/\r?\n/);
      this.buf = lines.pop() ?? '';
      for (const l of lines) {
        if (!l.startsWith('{')) continue;
        try {
          const m = JSON.parse(l) as WorkerReply;
          if (m.event === 'result' && m.id !== undefined) {
            const fn = this.waiting.get(m.id);
            this.waiting.delete(m.id);
            fn?.(m);
          }
        } catch {
          /* a log line */
        }
      }
    });
    child.stderr!.on('data', (d: Buffer) => (this.lastError = (this.lastError + d.toString()).slice(-2000)));
    const gone = (why: string) => {
      if (this.child === child) this.child = null;
      for (const [id, fn] of this.waiting) fn({ event: 'result', id, ok: false, error: `the soundtrack engine stopped (${why}) ${this.lastError.trim().split('\n').slice(-2).join(' ')}`.trim() });
      this.waiting.clear();
    };
    child.on('error', (e) => gone(e.message));
    child.on('close', (code) => gone(`exit ${code}`));
    child.stdin!.on('error', () => undefined);
    return child;
  }

  request(msg: Record<string, unknown> & { id: string }): Promise<WorkerReply> {
    if (this.idle) clearTimeout(this.idle);
    this.idle = null;
    if (!this.child) this.child = this.start();
    const child = this.child;
    return new Promise((resolve) => {
      this.waiting.set(msg.id, (r) => {
        resolve(r);
        if (!this.waiting.size) this.armIdle();
      });
      child.stdin!.write(JSON.stringify(msg) + '\n');
    });
  }

  cancel(id: string) {
    this.child?.stdin?.write(JSON.stringify({ cancel: id }) + '\n');
  }

  private armIdle() {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), IDLE_MS);
    this.idle.unref();
  }

  get running(): boolean {
    return !!this.child;
  }

  stop() {
    if (this.idle) clearTimeout(this.idle);
    this.idle = null;
    const c = this.child;
    this.child = null;
    if (c) {
      c.stdin?.end();
      killTree(c);
    }
  }
}

interface Build {
  id: string;
  ref: ProjectRef;
  /** project id + version: the unit where the newest request wins */
  slot: string;
  version?: string;
  key: string;
  plan: Plan;
  t0: number;
  canceled: boolean;
}

export interface SoundtrackDeps {
  cfg: Pick<Config, 'python' | 'repoRoot' | 'stateDir'>;
  bus: EventBus;
}

/**
 * Builds, caches and serves soundtrack stems (one warm worker, newest request per project and version wins: two
 * people on versions A and B of one project never cancel each other's builds). Stems are content-keyed, so two
 * versions that sound the same share one.
 */
export class Soundtracks {
  private worker: StemWorker;
  private queue = new Map<string, Build>();
  private running: Build | null = null;
  private seq = 0;
  /** last plan asked for per project and version: rebuilt when the cut changes under it */
  private last = new Map<string, { ref: ProjectRef; plan: Plan; version?: string }>();
  private bankRun: Promise<Record<string, unknown>> | null = null;
  /** build times (ms) of the last stems, newest last (for the roadmap numbers / health) */
  readonly timings: number[] = [];

  constructor(private deps: SoundtrackDeps) {
    this.worker = new StemWorker(deps.cfg);
  }

  dir(ref: ProjectRef, key?: string): string {
    return key ? path.join(ref.dir, STEM_DIR, key) : path.join(ref.dir, STEM_DIR);
  }

  url(ref: ProjectRef, key: string): string {
    return `/api/projects/${encodeURIComponent(ref.id)}/soundtrack/${key}/manifest.json`;
  }

  private emit(s: SoundtrackStatus) {
    this.deps.bus.emit({ type: 'soundtrack', ...s } as SoundtrackEvent);
  }

  /** State of the stem for `plan` (of `version`) now; starts (or keeps) its build in the background. */
  async request(ref: ProjectRef, plan: Plan, version?: string): Promise<SoundtrackStatus> {
    const v = version ? { version } : {};
    if (!(await statOrNull(path.join(ref.dir, 'cut.mp4')))?.isFile()) return { project: ref.id, ...v, key: '', state: 'no-cut' };
    const key = await soundtrackKey(this.deps.cfg, ref, plan);
    const slot = `${ref.id}\u0000${version ?? ''}`;
    this.last.set(slot, { ref, plan, version });
    const man = path.join(this.dir(ref, key), 'manifest.json');
    // a build of another stem for this version is obsolete (the plan went elsewhere); the other versions' are not
    const mine = (b: Build | null) => !!b && b.slot === slot;
    if ((await statOrNull(man))?.isFile()) {
      const now = new Date();
      await fs.utimes(this.dir(ref, key), now, now).catch(() => undefined);
      const q = this.queue.get(slot);
      if (q && q.key !== key) this.queue.delete(slot);
      if (mine(this.running) && this.running!.key !== key) this.cancelRunning();
      return { project: ref.id, ...v, key, state: 'ready', url: this.url(ref, key) };
    }
    // the same stem already on its way (for this version or another one with the same sound)
    if (this.running && this.running.ref.id === ref.id && this.running.key === key && !this.running.canceled) return { project: ref.id, ...v, key, state: 'building' };
    if (mine(this.running)) this.cancelRunning();
    this.queue.set(slot, { id: `st${++this.seq}`, ref, slot, version, key, plan, t0: Date.now(), canceled: false });
    const busy = !!this.running;
    void this.pump();
    return { project: ref.id, ...v, key, state: busy ? 'queued' : 'building' };
  }

  private cancelRunning() {
    const r = this.running;
    if (!r || r.canceled) return;
    r.canceled = true;
    this.worker.cancel(r.id);
  }

  /** The cut was rebuilt (or the media of the project changed): the last plan's stem of each version is rebuilt. */
  async mediaChanged(projectId: string) {
    for (const l of [...this.last.values()]) {
      if (l.ref.id === projectId) await this.request(l.ref, l.plan, l.version).catch(() => undefined);
    }
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    const next = this.queue.entries().next();
    if (next.done) return;
    const [pid, b] = next.value;
    this.queue.delete(pid);
    this.running = b;
    const root = this.dir(b.ref);
    const part = path.join(root, `${b.key}.part-${b.id}`);
    const planFile = path.join(root, `.plan.${b.id}.json`);
    try {
      // another version with the same sound got this stem built while this request waited
      if ((await statOrNull(path.join(this.dir(b.ref, b.key), 'manifest.json')))?.isFile()) {
        this.emit({ project: b.ref.id, ...(b.version ? { version: b.version } : {}), key: b.key, state: 'ready', url: this.url(b.ref, b.key), ms: 0 });
        return;
      }
      await fs.mkdir(root, { recursive: true });
      await writeJsonAtomic(planFile, { ...b.plan, effects: (b.plan.effects ?? []).filter(isEnabled) });
      const r = await this.worker.request({ id: b.id, cut: path.join(b.ref.dir, 'cut.mp4'), plan: planFile, out: part });
      if (r.ok && !b.canceled) {
        const dst = this.dir(b.ref, b.key);
        await fs.rm(dst, { recursive: true, force: true });
        await fs.rename(part, dst);
        const ms = Date.now() - b.t0;
        this.timings.push(ms);
        if (this.timings.length > 50) this.timings.shift();
        this.emit({ project: b.ref.id, ...(b.version ? { version: b.version } : {}), key: b.key, state: 'ready', url: this.url(b.ref, b.key), ms });
        await this.prune(b.ref).catch(() => undefined);
      } else if (!r.ok && !r.canceled && !b.canceled) {
        this.emit({ project: b.ref.id, ...(b.version ? { version: b.version } : {}), key: b.key, state: 'error', error: r.error ?? 'soundtrack failed' });
      }
    } catch (err) {
      this.emit({ project: b.ref.id, ...(b.version ? { version: b.version } : {}), key: b.key, state: 'error', error: (err as Error).message });
    } finally {
      await fs.rm(part, { recursive: true, force: true }).catch(() => undefined);
      await fs.rm(planFile, { force: true }).catch(() => undefined);
      this.running = null;
      void this.pump();
    }
  }

  /** Newest stems first, kept while within KEEP_BYTES (at least MIN_KEEP); stale parts removed. */
  private async prune(ref: ProjectRef) {
    const root = this.dir(ref);
    const names = await fs.readdir(root).catch(() => [] as string[]);
    const dirs: { name: string; mtime: number; bytes: number }[] = [];
    for (const n of names) {
      if (!KEY_RE.test(n)) continue;
      const d = path.join(root, n);
      const st = await statOrNull(d);
      if (!st?.isDirectory()) continue;
      let bytes = 0;
      for (const f of await fs.readdir(d).catch(() => [] as string[])) bytes += (await statOrNull(path.join(d, f)))?.size ?? 0;
      dirs.push({ name: n, mtime: st.mtimeMs, bytes });
    }
    dirs.sort((a, b) => b.mtime - a.mtime);
    let total = 0;
    for (const [i, d] of dirs.entries()) {
      total += d.bytes;
      if (i >= MIN_KEEP && total > KEEP_BYTES) await fs.rm(path.join(root, d.name), { recursive: true, force: true });
    }
  }

  /** A file of a stem (manifest or chunk), checked to be one. */
  async file(ref: ProjectRef, key: string, name: string): Promise<string> {
    if (!KEY_RE.test(key) || !FILE_RE.test(name)) throw new HttpError(404, 'not a soundtrack file');
    const f = path.join(this.dir(ref, key), name);
    if (!(await statOrNull(f))?.isFile()) throw new HttpError(404, 'soundtrack not found (it may have been replaced by a newer one)');
    return f;
  }

  bankDir(): string {
    return path.join(this.deps.cfg.stateDir, 'soundtrack-bank');
  }

  /**
   * The instant layer's sample bank: every sound in its canonical form, plus `sounds` ([name, params] the player
   * needs that the bank lacks). Returns index.json's content (sound key -> file, key moment, frames).
   */
  async bank(sounds: [string, Record<string, number | number[]>][] = []): Promise<Record<string, unknown>> {
    const dir = this.bankDir();
    const idx = (await readJson<Record<string, unknown>>(path.join(dir, 'index.json')).catch(() => undefined)) ?? null;
    if (idx && !sounds.length) return idx;
    const clean = sounds
      .filter((s) => Array.isArray(s) && typeof s[0] === 'string' && /^[a-z_]{2,24}$/.test(s[0]) && s[1] && typeof s[1] === 'object')
      .slice(0, 200)
      .map(([n, kw]) => [n, Object.fromEntries(Object.entries(kw).filter(([k, v]) => /^[a-z_0-9]{1,16}$/.test(k) && (typeof v === 'number' || (Array.isArray(v) && v.length <= 4 && v.every((x) => typeof x === 'number')))))]);
    const run = (this.bankRun ?? Promise.resolve({})).then(async () => {
      const r = await this.worker.request({ id: `bank${++this.seq}`, bank: dir, sounds: clean });
      if (!r.ok) throw new HttpError(500, r.error ?? 'sound bank failed');
      return (r.bank ?? {}) as Record<string, unknown>;
    });
    this.bankRun = run.catch(() => ({}));
    return run;
  }

  async bankFile(name: string): Promise<string> {
    if (!BANK_FILE_RE.test(name)) throw new HttpError(404, 'not a bank file');
    const f = path.join(this.bankDir(), name);
    if (!(await statOrNull(f))?.isFile()) throw new HttpError(404, 'bank file not found');
    return f;
  }

  status() {
    return { worker: this.worker.running, building: this.running ? slashPath(this.running.ref.dir) : null, queued: this.queue.size, timings: this.timings.slice(-10) };
  }

  close() {
    this.queue.clear();
    this.worker.stop();
  }
}
