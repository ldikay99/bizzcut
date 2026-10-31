import { spawn, type ChildProcess } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { engineEnv, type Config } from '../config.js';

export interface EngineEvent {
  event: 'stage' | 'progress' | 'log' | 'result' | 'error' | string;
  [k: string]: unknown;
}

export interface RunOptions {
  /**
   * Flags the engine may not know yet (e.g. `--draft`). If the engine rejects one, it is dropped and the run is
   * retried with `fallback[flag]` (if any) in its place.
   */
  optional?: string[];
  fallback?: Record<string, string[]>;
  /** Ask for JSON-lines output (`--json`); on by default, dropped automatically for engines without it. */
  json?: boolean;
  onEvent?: (e: EngineEvent) => void;
  signal?: AbortSignal;
}

export interface RunResult {
  ok: boolean;
  code: number | null;
  /** `result` event fields (JSON mode) or fields parsed from the text output */
  result: Record<string, unknown>;
  error: string | null;
  detail: string | null;
  jsonMode: boolean;
  canceled: boolean;
  /** last lines of output, for error reports */
  tail: string[];
}

export class EngineCommandMissing extends Error {
  constructor(public command: string) {
    super(`engine command "${command}" is not available in this engine version`);
  }
}

export class EngineCanceled extends Error {
  constructor() {
    super('canceled');
  }
}

/** What each engine command supports, learned from its answers (so a missing flag costs one failed start, once). */
interface Caps {
  missing: boolean;
  unsupported: Set<string>;
}

const TAIL = 80;

/** Kill a process and all its children. Windows needs taskkill /T: the engine spawns sub-processes and pools. */
export function killTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    const k = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    k.on('error', () => child.kill());
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
    setTimeout(() => {
      try {
        if (child.exitCode === null) process.kill(-child.pid!, 'SIGKILL');
      } catch {
        /* already gone */
      }
    }, 3000).unref();
  }
}

/** Progress from the engine's plain-text output (engines without --json). */
export function textProgress(line: string): EngineEvent | null {
  let m = /(\d+)\/(\d+) jobs/.exec(line);
  if (m) return { event: 'progress', stage: 'render', done: Number(m[1]), total: Number(m[2]) };
  m = /^pass (\d) \((\w+)\)/.exec(line.trim());
  if (m) return { event: 'stage', stage: m[2], msg: line.trim() };
  m = /^render: (\d+) frames/.exec(line.trim());
  if (m) return { event: 'stage', stage: 'render', msg: line.trim() };
  return null;
}

/** Parse one stdout line: a JSON event in --json mode, or a free-text log line. */
export function parseLine(line: string, jsonMode: boolean): EngineEvent[] {
  const t = line.trim();
  if (!t) return [];
  if (t.startsWith('{')) {
    try {
      const obj = JSON.parse(t) as EngineEvent;
      if (obj && typeof obj === 'object' && typeof obj.event === 'string') return [obj];
    } catch {
      /* not JSON: fall through to a log line */
    }
  }
  const out: EngineEvent[] = [{ event: 'log', msg: t }];
  if (!jsonMode) {
    const p = textProgress(t);
    if (p) out.unshift(p);
  }
  return out;
}

/** Fields the text output of older engines reveals (`done: <path>`, `saved <path>`). */
function textResult(lines: string[]): Record<string, unknown> {
  const res: Record<string, unknown> = {};
  const stills: string[] = [];
  for (const l of lines) {
    const done = /^done: (.+?)(?:\s{2}\(|$)/.exec(l.trim());
    if (done) res.out = done[1]!.trim();
    const saved = /^saved (.+)$/.exec(l.trim());
    if (saved) stills.push(saved[1]!.trim());
  }
  if (stills.length) res.stills = stills;
  return res;
}

export class Engine {
  private caps = new Map<string, Caps>();

  constructor(private cfg: Pick<Config, 'python' | 'repoRoot'> & Partial<Pick<Config, 'stateDir'>>) {}

  get python(): string {
    return this.cfg.python;
  }

  private capsFor(cmd: string): Caps {
    let c = this.caps.get(cmd);
    if (!c) this.caps.set(cmd, (c = { missing: false, unsupported: new Set() }));
    return c;
  }

  /** Does the engine support `flag` for `cmd` (as far as we know)? */
  supports(cmd: string, flag: string): boolean {
    return !this.capsFor(cmd).unsupported.has(flag);
  }

  isMissing(cmd: string): boolean {
    return this.capsFor(cmd).missing;
  }

  /** every engine run since the server started, per command: how many, how long in total, how many failed (the work
   *  the server does in the background: `GET /api/health?engine=1` shows it; one log line per run with REEL_LOG_ENGINE=1) */
  readonly runs = new Map<string, { n: number; ms: number; failed: number; last: number }>();

  /** Run `python -m studio <cmd> <args...> [--json]` from the repo root. */
  async run(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
    const t0 = Date.now();
    let ok = false;
    try {
      const r = await this.runInner(cmd, args, opts);
      ok = r.ok;
      return r;
    } finally {
      const key = cmd === 'body' || cmd === 'sound' || cmd === 'listen' || cmd === 'emoji' ? `${cmd} ${args[0] ?? ''}`.trim() : cmd;
      const s = this.runs.get(key) ?? { n: 0, ms: 0, failed: 0, last: 0 };
      s.n++;
      s.ms += Date.now() - t0;
      if (!ok) s.failed++;
      s.last = Date.now();
      this.runs.set(key, s);
      if (process.env.REEL_LOG_ENGINE === '1') console.log(`engine ${key} ${Date.now() - t0} ms ${ok ? 'ok' : 'failed'}`);
    }
  }

  private async runInner(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
    const caps = this.capsFor(cmd);
    if (caps.missing) throw new EngineCommandMissing(cmd);
    for (let attempt = 0; attempt < 4; attempt++) {
      const extra: string[] = [];
      for (const f of opts.optional ?? []) {
        if (!caps.unsupported.has(f)) extra.push(f);
        else extra.push(...(opts.fallback?.[f] ?? []));
      }
      const jsonMode = opts.json !== false && !caps.unsupported.has('--json');
      if (jsonMode) extra.push('--json');
      const r = await this.spawnOnce(cmd, [...args, ...extra], jsonMode, opts);
      if (r.kind === 'missing') {
        caps.missing = true;
        throw new EngineCommandMissing(cmd);
      }
      if (r.kind === 'unrecognized') {
        const ours = r.flags.filter((f) => extra.includes(f));
        if (!ours.length) return r.result;
        ours.forEach((f) => caps.unsupported.add(f));
        continue;
      }
      return r.result;
    }
    throw new Error(`engine ${cmd}: could not find a supported set of flags`);
  }

  private spawnOnce(
    cmd: string,
    argv: string[],
    jsonMode: boolean,
    opts: RunOptions,
  ): Promise<{ kind: 'done'; result: RunResult } | { kind: 'missing' } | { kind: 'unrecognized'; flags: string[]; result: RunResult }> {
    return new Promise((resolve, reject) => {
      if (opts.signal?.aborted) return reject(new EngineCanceled());
      const child = spawn(this.cfg.python, ['-m', 'studio', cmd, ...argv], {
        cwd: this.cfg.repoRoot,
        env: engineEnv(this.cfg.stateDir ? { stateDir: this.cfg.stateDir } : null, { PYTHONUNBUFFERED: '1' }),
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const tail: string[] = [];
      const stdoutAll: string[] = [];
      let stderr = '';
      let result: Record<string, unknown> = {};
      let error: string | null = null;
      let detail: string | null = null;
      let canceled = false;
      const push = (l: string) => {
        tail.push(l);
        if (tail.length > TAIL) tail.shift();
      };
      const emit = (e: EngineEvent) => {
        if (e.event === 'result') {
          const { event: _e, ...rest } = e;
          result = rest;
        } else if (e.event === 'error') {
          error = String(e.msg ?? 'engine error');
          detail = e.detail ? String(e.detail) : null;
        }
        opts.onEvent?.(e);
      };
      const lineReader = (onLine: (l: string) => void) => {
        let buf = '';
        // a multi-byte character split between two chunks is kept whole until its last byte arrives
        const dec = new StringDecoder('utf8');
        return {
          data(chunk: Buffer) {
            buf += dec.write(chunk);
            const parts = buf.split(/\r\n|\n|\r/);
            buf = parts.pop() ?? '';
            parts.forEach(onLine);
          },
          end() {
            buf += dec.end();
            if (buf) onLine(buf);
            buf = '';
          },
        };
      };
      const out = lineReader((l) => {
        if (stdoutAll.length < 5000) stdoutAll.push(l);
        push(l);
        parseLine(l, jsonMode).forEach(emit);
      });
      const err = lineReader((l) => {
        if (stderr.length < 65536) stderr += l + '\n';
        push(l);
        if (l.trim()) opts.onEvent?.({ event: 'log', msg: l.trim(), stream: 'stderr' });
      });
      child.stdout!.on('data', out.data);
      child.stderr!.on('data', err.data);
      const onAbort = () => {
        canceled = true;
        killTree(child);
      };
      opts.signal?.addEventListener('abort', onAbort, { once: true });
      child.on('error', (e) => {
        opts.signal?.removeEventListener('abort', onAbort);
        reject(new Error(`could not start the engine (${this.cfg.python}): ${e.message}`));
      });
      child.on('close', (code) => {
        out.end();
        err.end();
        opts.signal?.removeEventListener('abort', onAbort);
        if (canceled) return reject(new EngineCanceled());
        const text = stdoutAll.join('\n');
        if (code === 2 && /one entry point/.test(text) && /Commands \(/.test(text)) return resolve({ kind: 'missing' });
        if (!jsonMode) result = { ...textResult(stdoutAll), ...result };
        const ok = code === 0 && error === null;
        if (!ok && !error) {
          const lastErr = stderr.trim().split('\n').filter(Boolean).slice(-6).join('\n');
          error = lastErr || `engine ${cmd} exited with code ${code}`;
        }
        const res: RunResult = { ok, code, result, error: ok ? null : error, detail, jsonMode, canceled, tail };
        const unrec = /unrecognized arguments: (.+)/.exec(stderr);
        if (code === 2 && unrec) {
          const flags = unrec[1]!.trim().split(/\s+/).filter((f) => f.startsWith('--'));
          return resolve({ kind: 'unrecognized', flags, result: res });
        }
        resolve({ kind: 'done', result: res });
      });
    });
  }
}
