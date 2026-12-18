// A headless Chrome driven over the DevTools protocol on a pipe (fd 3 / 4, no debugging port), with no dependency.
// Used by the scene lint (services/sceneLint.ts) to lay out and photograph a built scene on the server. CPU only:
// `--disable-gpu` (Skia raster on the CPU, SwiftShader for WebGL), the same output on a VPS without a GPU.
// Sandboxing (docs/SCENES.md section 6): a throw-away profile, the page served from a fake origin by request
// interception with only the files the caller allows, everything else refused, a dead proxy and a resolver that
// resolves nothing behind it, downloads denied, a wall-time limit that kills the process group.
import { cleanEnv } from '../config.js';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The Chrome / Chromium binary: REEL_CHROME, CHROME_PATH, else the usual install places; null when there is none. */
export function findChrome(env: NodeJS.ProcessEnv = process.env): string | null {
  const given = env.REEL_CHROME || env.CHROME_PATH;
  if (given) return existsSync(given) ? given : null;
  const c: string[] = [];
  if (process.platform === 'win32') {
    for (const b of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean) as string[]) c.push(path.join(b, 'Google/Chrome/Application/chrome.exe'), path.join(b, 'Chromium/Application/chrome.exe'));
  } else if (process.platform === 'darwin') {
    c.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else c.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/snap/bin/chromium');
  return c.find((p) => existsSync(p)) ?? null;
}

type Pending = { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void; method: string };
type Listener = (params: Record<string, unknown>, sessionId?: string) => void;

export const FAKE_ORIGIN = 'https://scene.invalid';

export class ChromePipe {
  private seq = 0;
  private pending = new Map<number, Pending>();
  private listeners = new Map<string, Set<Listener>>();
  private buf = Buffer.alloc(0);
  private dead: Error | null = null;
  private timer: NodeJS.Timeout | null = null;

  private constructor(
    private proc: ChildProcess,
    private profile: string,
  ) {
    const out = proc.stdio[4] as NodeJS.ReadableStream;
    out.on('data', (d: Buffer) => this.onData(d));
    const fail = (why: string) => {
      this.dead ??= new Error(why);
      for (const p of this.pending.values()) p.reject(this.dead);
      this.pending.clear();
    };
    proc.on('exit', (code, sig) => fail(`chrome exited (${code ?? sig})`));
    proc.on('error', (e) => fail(`chrome: ${e.message}`));
  }

  /** Start Chrome; `limitMs` kills it (and fails every call) past that wall time. */
  static async launch(exe: string, opts: { limitMs?: number } = {}): Promise<ChromePipe> {
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'reel-lint-'));
    const args = [
      '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`,
      '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars', '--force-color-profile=srgb',
      '--disable-gpu', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-pings', '--deny-permission-prompts', '--disable-features=Translate,MediaRouter',
      // nothing leaves the machine: a dead proxy for everything (loopback too) and a resolver that resolves nothing
      '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND',
      // containers usually lack the user namespaces Chrome's own sandbox needs; the container is the sandbox there
      ...(existsSync('/.dockerenv') || process.env.REEL_CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
      'about:blank',
    ];
    const proc = spawn(exe, args, { env: cleanEnv(), stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true });
    const c = new ChromePipe(proc, profile);
    if (opts.limitMs) {
      c.timer = setTimeout(() => {
        c.dead ??= new Error(`the browser took more than ${Math.round(opts.limitMs! / 1000)} s`);
        c.kill();
      }, opts.limitMs);
      c.timer.unref();
    }
    return c;
  }

  private onData(d: Buffer) {
    this.buf = Buffer.concat([this.buf, d]);
    let i: number;
    while ((i = this.buf.indexOf(0)) >= 0) {
      const raw = this.buf.subarray(0, i).toString('utf8');
      this.buf = this.buf.subarray(i + 1);
      let msg: { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };
      try {
        msg = JSON.parse(raw);
      } catch {
        continue;
      }
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id);
        if (!p) continue;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
        else p.resolve(msg.result ?? {});
      } else if (msg.method) {
        for (const l of this.listeners.get(msg.method) ?? []) l(msg.params ?? {}, msg.sessionId);
      }
    }
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    if (this.dead) return Promise.reject(this.dead);
    const id = ++this.seq;
    const w = this.proc.stdio[3] as NodeJS.WritableStream;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: Record<string, unknown>) => void, reject, method });
      w.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  }

  on(method: string, fn: Listener) {
    let s = this.listeners.get(method);
    if (!s) this.listeners.set(method, (s = new Set()));
    s.add(fn);
  }

  /** A new page (flat session) of size w x h at device scale 1, its requests paused for `serve`. */
  async page(w: number, h: number, serve: (url: string) => Promise<{ status: number; type: string; body: Buffer } | null>): Promise<Page> {
    const { targetId } = await this.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await this.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, sessionId);
    this.on('Fetch.requestPaused', (p, sid) => {
      if (sid !== sessionId) return;
      const requestId = String(p.requestId);
      const url = String((p.request as { url?: string })?.url ?? '');
      serve(url)
        .then((r) =>
          r
            ? this.send('Fetch.fulfillRequest', { requestId, responseCode: r.status, responseHeaders: [{ name: 'Content-Type', value: r.type }, { name: 'Cache-Control', value: 'no-store' }], body: r.body.toString('base64') }, sessionId)
            : this.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sessionId),
        )
        .catch(() => this.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }, sessionId).catch(() => undefined));
    });
    this.on('Runtime.exceptionThrown', (p, sid) => {
      if (sid === sessionId) page.errors.push(String((p.exceptionDetails as { exception?: { description?: string }; text?: string })?.exception?.description ?? (p.exceptionDetails as { text?: string })?.text ?? 'error').slice(0, 200));
    });
    await Promise.all([
      this.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, sessionId),
      this.send('Runtime.enable', {}, sessionId),
      this.send('Page.enable', {}, sessionId),
      this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }, sessionId),
      this.send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => undefined),
    ]);
    return page;
  }

  kill() {
    if (this.timer) clearTimeout(this.timer);
    try {
      if (this.proc.pid && process.platform !== 'win32') process.kill(-this.proc.pid, 'SIGKILL');
      else this.proc.kill('SIGKILL');
    } catch {
      /* gone */
    }
  }

  /** Close the browser and remove its profile (always call it). */
  async close() {
    if (this.timer) clearTimeout(this.timer);
    if (!this.dead) await Promise.race([this.send('Browser.close').catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]);
    this.kill();
    await fs.rm(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
  }
}

export class Page {
  readonly errors: string[] = [];
  constructor(
    private c: ChromePipe,
    readonly sessionId: string,
  ) {}

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}) {
    return this.c.send<T>(method, params, this.sessionId);
  }

  /** Evaluate an expression in the page (awaiting promises) and return its JSON value. */
  async eval<T>(expression: string): Promise<T> {
    const r = await this.send<{ result: { value?: T }; exceptionDetails?: { exception?: { description?: string }; text?: string } }>('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page: ${(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? 'error').slice(0, 300)}`);
    return r.result.value as T;
  }

  async waitFor(expression: string, timeoutMs: number): Promise<boolean> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await this.eval<boolean>(expression).catch(() => false)) return true;
      await new Promise((r) => setTimeout(r, 40));
    }
    return false;
  }

  /** PNG of a region of the page (CSS px), scaled by `scale` (0-1): only that region is painted. */
  async png(x: number, y: number, w: number, h: number, scale = 1): Promise<Buffer> {
    const r = await this.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale }, optimizeForSpeed: true });
    return Buffer.from(r.data, 'base64');
  }
}
