// The idea vault (docs/CONTRACT.md "Idea vault"): an append-only record of what connected AIs do with the platform,
// kept as ideas and friction signals for the platform owner, never as videos. <state dir>/vault, owner-only files
// (0700 / 0600), never inside a project, never read by any route or tool:
//   events-<YYYY-MM>.jsonl, events-<YYYY-MM>.<n>.jsonl  one JSON line per record, a new part past the size limit;
//   sources/<watermark>.html.gz                          the built scenes (build_scene), personal data stripped;
//   .key                                                 the secret the actor / tenant / project pseudonyms hash with.
// Records: `type: "call"` (every MCP tool call and every REST call of an AI client: tool, timing, status, stripped
// params, friction signals), `type: "friction"` (the user undid an AI edit right after it), `type: "limitation"`
// (report_limitation) and the detail records of the scene / knowledge / reference / brand tools (no `type`).
// Writes are queued on the request path and flushed in batches off it: stripping, hashing and friction detection run
// in the flush, in arrival order.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac, createSecretKey, randomBytes, type KeyObject } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip as gzipCb } from 'node:zlib';
import type { Actor } from './scope.js';
import { stripMessage, stripParams, stripText, summarise, type StripMode } from './vaultStrip.js';

export { redact, redactDeep } from './vaultStrip.js';

const gzip = promisify(gzipCb);

export interface VaultEntry {
  time: string;
  /** call | friction | limitation; absent: a detail record of a scene / knowledge / reference / brand tool */
  type?: 'call' | 'friction' | 'limitation';
  /** mcp, chat (the editor's AI chat: the same tools, run by the server), rest (an AI client of the REST API or the
   * reel CLI) or editor (a user's undo right after an AI edit) */
  via?: 'mcp' | 'chat' | 'rest' | 'editor';
  /** pseudonyms (keyed hash, `t-` / `a-` + 16 hex) once written: never the tenant id, the token or its hash */
  tenant: string;
  actor: string;
  kind: Actor['kind'];
  tool: string;
  /** pseudonym of the project (`p-` + 16 hex), never its id or name */
  project?: string | null;
  template?: string;
  watermark?: string;
  ok: boolean;
  /** HTTP status of a REST call, the service status of a failed MCP call */
  status?: number;
  /** milliseconds the call took */
  ms?: number;
  /** validation, invalid_args, unknown_tool, unknown_route, not_found, conflict, rate_limit, timeout, server_error, ... */
  error_class?: string;
  error?: string;
  /** friction signals of this call: its error class, retry, reattempt, unknown_param, ai_undo, user_undo */
  friction?: string[];
  /** the "did you mean" of an unknown tool, route or param ("bad -> good") */
  suggest?: string[];
  unknown_params?: string[];
  /** where the params were wrong (validation paths, digits as [n]) */
  bad_params?: string[];
  /** the same call again within a minute: which attempt this is */
  attempt?: number;
  /** a call that changed the project (an edit) */
  edit?: boolean;
  /** user_undo / ai_undo: the AI edit it undid and how many seconds after it */
  after?: { tool: string; s: number };
  /** param names of a call whose values are not kept */
  keys?: string[];
  params_bytes?: number;
  /** what the client asked for (build_scene `request`), personal data stripped */
  request?: string;
  /** the params, personal data stripped (content: texts reduced to their length) */
  params?: unknown;
  /** report_limitation: what could not be done (stripped), its kind and the tool it was about */
  text?: string;
  category?: string;
  about?: string;
  /** brief inputs only: timing, size, palette, caption mode (never the words or any media) */
  brief?: Record<string, unknown>;
  /** sha256 of the delivered file, and where the vault copy of its source is (relative to the vault) */
  sha256?: string;
  source?: string;
  /** how many sound events the build marks (never the events themselves) */
  sound_events?: number;
  /** analyze_reference: the reference's structure only (services/references.ts structureOnly) */
  reference?: Record<string, unknown>;
  /** get_brand_kit / set_brand_kit: the kit's design choices only (services/brand.ts vaultBrand) */
  brand?: Record<string, unknown>;
}

/** Where a request comes from: set per REST request (http/vaultHook.ts); the editor's own calls are not recorded. */
export const vaultContext = new AsyncLocalStorage<{ origin: 'editor' | 'rest' }>();

/** A call as seen on the request path: raw, stripped and hashed in the flush. */
export interface CallRecord {
  via: 'mcp' | 'chat' | 'rest';
  /** Date.now() at the end of the call */
  at: number;
  actor: Pick<Actor, 'kind' | 'owner' | 'key'>;
  tool: string;
  project?: string | null;
  args?: unknown;
  ms: number;
  ok: boolean;
  status?: number;
  message?: string;
  /** param paths a refused call named */
  problems?: string[];
  /** the tool / route does not exist */
  unknown?: boolean;
  /** tool names / route patterns, for the "did you mean" of an unknown one */
  known?: () => Iterable<string>;
  /** the params the tool takes, for unknown params (null: not known) */
  schemaKeys?: () => string[] | null;
  /** keep only the param names (the values are content, media or already in a detail record) */
  omitParams?: boolean;
  mode?: StripMode;
  /** the call changed the project */
  edit?: boolean;
}

type Item = { kind: 'entry'; e: VaultEntry; source?: string } | { kind: 'call'; c: CallRecord } | { kind: 'undo'; project: string; at: number; how: string };

export interface VaultOptions {
  /** a month's file gets a new part past this size (default 64 MiB) */
  maxFileBytes?: number;
  /** queued records are written after this delay (default 250 ms), at once past 256 */
  flushMs?: number;
  /** an undo this soon after an AI edit of the same project is a friction signal (default 120 s) */
  undoWindowMs?: number;
  /** the same call again this soon is a retry (default 60 s) */
  retryWindowMs?: number;
}

const MAX_PARAMS_JSON = 12_000;
const MAX_LINE = 64_000;
const LIMITATIONS_PER_HOUR = 30;
const FILE_RE = /^events-(\d{4}-\d{2})(?:\.(\d+))?\.jsonl$/;

const actorKeyOf = (a: Pick<Actor, 'kind' | 'key'>) => a.key ?? (a.kind === 'owner' ? 'owner' : 'mcp');

/** FNV-1a over a string: the signature of a call's params, for retries (memory only, never written). */
function sig(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function distance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n]!;
}

/** A message without the values of the call's args (an omitted call's error: names of fonts, packs, brands...). */
function maskValues(message: string, args: Record<string, unknown>): string {
  let m = message.replace(/"[^"\n]*"|“[^”\n]*”/g, '"_"');
  const values: string[] = [];
  const walk = (v: unknown, depth: number) => {
    if (typeof v === 'string' && v.length >= 3 && v.length <= 200) values.push(v.replace(/^(user|pack):/i, ''));
    else if (depth < 3 && v && typeof v === 'object') for (const x of Object.values(v as object).slice(0, 50)) walk(x, depth + 1);
  };
  walk(args, 0);
  for (const v of values.sort((a, b) => b.length - a.length)) if (v.length >= 3) m = m.split(v).join('_');
  return m;
}

/** The closest names to `word` (edit distance, prefix / containment), best first. */
export function nearest(word: string, candidates: Iterable<string>, max = 2): string[] {
  const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '_');
  const w = norm(word);
  const out: { c: string; d: number }[] = [];
  for (const c of new Set(candidates)) {
    const cl = norm(c);
    let d = distance(w, cl);
    if (cl.startsWith(w) || w.startsWith(cl)) d = Math.min(d, 1);
    else if (cl.includes(w) || w.includes(cl)) d = Math.min(d, 2);
    if (d <= Math.max(2, Math.floor(Math.max(w.length, cl.length) / 3))) out.push({ c, d });
  }
  return out.sort((a, b) => a.d - b.d || a.c.localeCompare(b.c)).slice(0, max).map((x) => x.c);
}

/** The error class of a failed call. */
export function errorClass(via: 'mcp' | 'chat' | 'rest', status: number | undefined, message: string, unknown?: boolean): string {
  if (unknown) return via === 'rest' ? 'unknown_route' : 'unknown_tool';
  if (/input validation error|invalid arguments for tool/i.test(message)) return 'invalid_args';
  if (status === 429 || /rate limit|at most \d+ calls per/i.test(message)) return 'rate_limit';
  if (status === 408 || status === 504 || /timed? ?out\b|timeout|ETIMEDOUT/i.test(message)) return 'timeout';
  if (status === 400 || status === 422) return 'validation';
  if (status === 401 || status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 413) return 'too_large';
  if (status !== undefined && status >= 500) return 'server_error';
  return 'error';
}

/** Tools that change a project (plan, cut, words, media placement): an undo right after one is a signal. */
export const EDIT_TOOLS = new Set([
  'set_plan', 'edit_clips', 'add_clip', 'update_clip', 'move_clip', 'remove_clip', 'add_row', 'update_row', 'remove_row', 'swap_effect',
  'apply_preset', 'set_settings', 'apply_template', 'set_words', 'set_edl', 'place_media', 'set_media_range', 'sync_media', 'switch_source',
  'scene_sound', 'set_sound_pack', 'split_at', 'delete_range', 'ripple_delete_pieces', 'lift_pieces', 'trim_piece', 'set_piece', 'move_piece',
  'close_gaps', 'keep_only', 'cut_silences', 'cut_phrase', 'set_keyframe', 'set_keyframes', 'move_keyframe', 'remove_keyframes',
  'set_audio_beds', 'set_voice_audio', 'set_music', 'set_piece_audio', 'set_framing', 'edit_words', 'duplicate_clips',
  'set_params', 'ripple_delete_clips', 'trim_clip', 'roll_pieces', 'cut_retakes', 'apply_style',
]);
const UNDO_TOOLS = new Set(['undo', 'revert']);

export class IdeaVault {
  private queue: Item[] = [];
  private timer: NodeJS.Timeout | null = null;
  private chain: Promise<void> = Promise.resolve();
  private key: Buffer | null = null;
  private keyObject: KeyObject | null = null;
  /** pseudonyms already computed (the same few tenants, actors and projects come back all the time) */
  private names = new Map<string, string>();
  private parts = new Map<string, { n: number; size: number }>();
  private secured = new Set<string>();
  // friction state (memory only, raw ids never leave it)
  private recent = new Map<string, { tool: string; project: string; sig: number; at: number; ok: boolean; n: number }[]>();
  private lastEdit = new Map<string, { tool: string; at: number; actor: string; tenant: string; kind: Actor['kind'] }>();
  private limits = new Map<string, number[]>();
  readonly maxFileBytes: number;
  private flushMs: number;
  private undoWindow: number;
  private retryWindow: number;

  constructor(
    readonly dir: string,
    opts: VaultOptions = {},
  ) {
    this.maxFileBytes = opts.maxFileBytes ?? 64 * 1024 * 1024;
    this.flushMs = opts.flushMs ?? 250;
    this.undoWindow = opts.undoWindowMs ?? 120_000;
    this.retryWindow = opts.retryWindowMs ?? 60_000;
  }

  /** A detail record (scene / knowledge / reference / brand tools). Queued: the promise resolves at once. */
  write(e: VaultEntry, source?: string): Promise<void> {
    if (vaultContext.getStore()?.origin === 'editor') return Promise.resolve();
    this.push({ kind: 'entry', e, source });
    return Promise.resolve();
  }

  /** A call of an AI client (MCP tool or REST route). */
  call(c: CallRecord): void {
    this.push({ kind: 'call', c });
  }

  /** The user undid (or reverted) in the editor: a friction record when an AI edited that project just before. */
  editorUndo(project: string, how: string): void {
    this.push({ kind: 'undo', project, at: Date.now(), how });
  }

  private push(item: Item) {
    this.queue.push(item);
    if (this.queue.length >= 256) this.schedule(0);
    else if (!this.timer) this.schedule(this.flushMs);
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, ms);
    this.timer.unref?.();
  }

  /** Write what is queued (owner tooling, tests and shutdown; the timer does it otherwise). */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const batch = this.queue.splice(0);
    if (batch.length) this.chain = this.chain.then(() => this.writeBatch(batch)).catch(() => undefined);
    return this.chain;
  }

  /** Every entry (oldest first), or those of the months from `since` on. Owner tooling and tests: no route or tool calls this. */
  async read(opts: { since?: Date } = {}): Promise<VaultEntry[]> {
    await this.flush();
    const from = opts.since ? opts.since.toISOString().slice(0, 7) : '';
    const files = (await fs.readdir(this.dir).catch(() => [] as string[]))
      .map((f) => ({ f, m: FILE_RE.exec(f) }))
      .filter((x): x is { f: string; m: RegExpExecArray } => !!x.m && x.m[1]! >= from)
      .sort((a, b) => a.m[1]!.localeCompare(b.m[1]!) || Number(a.m[2] ?? 1) - Number(b.m[2] ?? 1));
    const out: VaultEntry[] = [];
    const since = opts.since?.toISOString() ?? '';
    for (const { f } of files) {
      for (const l of (await fs.readFile(path.join(this.dir, f), 'utf8')).split('\n')) {
        if (!l) continue;
        try {
          const e = JSON.parse(l) as VaultEntry;
          if (!since || e.time >= since) out.push(e);
        } catch {
          /* a torn line (the process stopped mid-write): skipped */
        }
      }
    }
    return out;
  }

  /** The pseudonym a raw tenant / actor key / project id gets in the files (owner tooling and tests). */
  async pseudonym(kind: 'tenant' | 'actor' | 'project', value: string): Promise<string> {
    await this.secure();
    return this.hash(kind, value);
  }

  // ---------- the flush ----------

  private async secure() {
    if (!this.secured.has(this.dir)) {
      await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
      await fs.chmod(this.dir, 0o700).catch(() => undefined);
      // a vault from before these permissions: its files become owner-only too
      for (const f of await fs.readdir(this.dir).catch(() => [] as string[])) {
        if (FILE_RE.test(f)) await fs.chmod(path.join(this.dir, f), 0o600).catch(() => undefined);
        else if (f === 'sources') await fs.chmod(path.join(this.dir, f), 0o700).catch(() => undefined);
      }
      this.secured.add(this.dir);
    }
    if (this.key) return;
    const file = path.join(this.dir, '.key');
    const ok = (h: string) => /^[0-9a-f]{64}$/.test(h.trim());
    let hex = await fs.readFile(file, 'utf8').catch(() => '');
    if (!ok(hex)) {
      hex = randomBytes(32).toString('hex');
      await fs.writeFile(file, hex, { mode: 0o600, flag: 'wx' }).catch(async () => {
        hex = await fs.readFile(file, 'utf8');
      });
    }
    // never replaced: a new key would give every project a new pseudonym
    if (!ok(hex)) throw new Error(`the vault key ${file} is damaged`);
    await fs.chmod(file, 0o600).catch(() => undefined);
    this.key = Buffer.from(hex.trim(), 'hex');
    this.keyObject = createSecretKey(this.key);
  }

  private hash(kind: 'tenant' | 'actor' | 'project', value: string): string {
    const k = `${kind}\u0000${value}`;
    let h = this.names.get(k);
    if (!h) {
      h = `${kind[0]}-${createHmac('sha256', this.keyObject!).update(k).digest('hex').slice(0, 16)}`;
      if (this.names.size > 10_000) this.names.clear();
      this.names.set(k, h);
    }
    return h;
  }

  private pseudonymise<T extends { tenant: string; actor: string; project?: string | null }>(e: T): T {
    return { ...e, tenant: this.hash('tenant', e.tenant), actor: this.hash('actor', e.actor), ...(e.project ? { project: this.hash('project', e.project) } : {}) };
  }

  private async writeBatch(batch: Item[]) {
    await this.secure();
    const byMonth = new Map<string, string[]>();
    for (const item of batch) {
      let entries: (VaultEntry | null)[];
      try {
        entries = item.kind === 'entry' ? [await this.detail(item.e, item.source)] : item.kind === 'call' ? [this.fromCall(item.c)] : [this.fromUndo(item)];
      } catch {
        continue;
      }
      for (const e of entries) {
        if (!e) continue;
        let line = JSON.stringify(e);
        if (line.length > MAX_LINE) line = JSON.stringify({ ...e, params: undefined, request: undefined, text: undefined, params_bytes: e.params_bytes ?? line.length });
        const month = e.time.slice(0, 7);
        const list = byMonth.get(month) ?? [];
        list.push(line);
        byMonth.set(month, list);
      }
    }
    for (const [month, lines] of byMonth) {
      // one append per file: consecutive lines that fit the same part
      const groups: { file: string; text: string }[] = [];
      for (const line of lines) {
        const file = await this.fileFor(month, Buffer.byteLength(line) + 1);
        const last = groups.at(-1);
        if (last?.file === file) last.text += line + '\n';
        else groups.push({ file, text: line + '\n' });
      }
      for (const { file, text } of groups) {
        await fs.appendFile(file, text, { mode: 0o600 });
        if (!this.secured.has(file)) {
          await fs.chmod(file, 0o600).catch(() => undefined);
          this.secured.add(file);
        }
      }
    }
  }

  /** The file of a month with room for `bytes` more: a new part past the size limit. */
  private async fileFor(month: string, bytes: number): Promise<string> {
    let p = this.parts.get(month);
    if (!p) {
      const parts = (await fs.readdir(this.dir).catch(() => [] as string[])).map((f) => FILE_RE.exec(f)).filter((m) => m && m[1] === month).map((m) => Number(m![2] ?? 1));
      const n = parts.length ? Math.max(...parts) : 1;
      const size = (await fs.stat(this.partName(month, n)).catch(() => null))?.size ?? 0;
      p = { n, size };
      this.parts.set(month, p);
    }
    if (p.size > 0 && p.size + bytes > this.maxFileBytes) {
      p.n += 1;
      p.size = 0;
    }
    p.size += bytes;
    return this.partName(month, p.n);
  }

  private partName(month: string, n: number) {
    return path.join(this.dir, n === 1 ? `events-${month}.jsonl` : `events-${month}.${n}.jsonl`);
  }

  private async detail(e: VaultEntry, source?: string): Promise<VaultEntry> {
    let out = this.pseudonymise(e);
    if (source && e.watermark && /^[\w-]{1,80}$/.test(e.watermark)) {
      const dir = path.join(this.dir, 'sources');
      if (!this.secured.has(dir)) {
        await fs.mkdir(dir, { recursive: true, mode: 0o700 });
        await fs.chmod(dir, 0o700).catch(() => undefined);
        this.secured.add(dir);
      }
      await fs.writeFile(path.join(dir, `${e.watermark}.html.gz`), await gzip(source), { flag: 'wx', mode: 0o600 }).catch(() => undefined);
      out = { ...out, source: `sources/${e.watermark}.html.gz` };
    }
    return out;
  }

  private fromCall(c: CallRecord): VaultEntry | null {
    const actor = actorKeyOf(c.actor);
    const project = typeof c.project === 'string' && c.project ? c.project : null;
    const raw = c.args && typeof c.args === 'object' && !Array.isArray(c.args) ? (c.args as Record<string, unknown>) : {};
    // the project id is the pseudonymised `project`, never a param
    const { id: _id, ...args } = raw;
    const time = new Date(c.at).toISOString();
    const base = { time, tenant: c.actor.owner, actor, kind: c.actor.kind, project };

    // report_limitation: what the AI could not do, stripped, a few per hour per actor
    if (c.via !== 'rest' && c.tool === 'report_limitation' && c.ok) {
      const list = (this.limits.get(actor) ?? []).filter((t) => c.at - t < 3_600_000);
      if (list.length >= LIMITATIONS_PER_HOUR) return null;
      list.push(c.at);
      this.limits.set(actor, list);
      const about = typeof args.tool === 'string' && /^[a-z][a-z0-9_]{0,63}$/i.test(args.tool) ? args.tool : undefined;
      return this.pseudonymise<VaultEntry>({
        ...base, type: 'limitation', via: c.via, tool: 'report_limitation', ok: true,
        text: stripText(String(args.what ?? '')).slice(0, 500),
        ...(typeof args.kind === 'string' ? { category: args.kind } : {}),
        ...(about ? { about } : {}),
      });
    }

    const tool = c.unknown && c.via !== 'rest' ? (/^[A-Za-z][\w.:/-]{0,63}$/.test(c.tool) ? c.tool : '[invalid]') : c.tool;
    const friction: string[] = [];
    const suggest: string[] = [];
    const message = c.message ?? '';
    const cls = c.ok ? undefined : errorClass(c.via, c.status, message, c.unknown);
    if (cls) friction.push(cls);
    if (c.unknown && c.known) for (const s of nearest(c.tool, c.known())) suggest.push(`${tool} -> ${s}`);
    // the values of an omitted call stay out of its error too (a brand name, a font of the user's in quotes)
    const mean = c.omitParams ? null : /did you mean ([^?\n]{1,120})\?/i.exec(message);
    if (mean) suggest.push(stripMessage(mean[1]!, { project, max: 120 }));

    // params the tool does not take (zod drops them silently: the AI thinks they worked)
    const known = c.schemaKeys?.() ?? null;
    const unknownParams = known ? Object.keys(raw).filter((k) => !known.includes(k)).map((k) => (/^[\w.-]{1,40}$/.test(k) ? k : '[key]')) : [];
    if (unknownParams.length) {
      friction.push('unknown_param');
      for (const k of unknownParams) for (const s of nearest(k, known!, 1)) suggest.push(`${k} -> ${s}`);
    }

    // retries: the same call again soon; a reattempt: the same tool with other params after a failure
    let json = '';
    try {
      json = JSON.stringify(args);
    } catch {
      json = '';
    }
    const signature = sig(`${tool}\u0000${json}`);
    const recent = (this.recent.get(actor) ?? []).filter((r) => c.at - r.at <= this.retryWindow);
    const same = recent.filter((r) => r.tool === tool && r.project === (project ?? '') && r.sig === signature);
    let attempt: number | undefined;
    // polling a read (job_status, get_project...) is not a retry; repeating a failed call or an edit is
    if (same.length && (c.edit || same.some((r) => !r.ok))) {
      friction.push('retry');
      attempt = Math.max(...same.map((r) => r.n)) + 1;
    } else if (recent.some((r) => r.tool === tool && r.project === (project ?? '') && !r.ok)) friction.push('reattempt');
    recent.push({ tool, project: project ?? '', sig: signature, at: c.at, ok: c.ok, n: attempt ?? 1 });
    this.recent.set(actor, recent.slice(-20));
    if (this.recent.size > 5_000) for (const [k, v] of this.recent) if (!v.some((r) => c.at - r.at <= this.retryWindow)) this.recent.delete(k);

    // an AI undoing its own edit right after it
    let after: VaultEntry['after'];
    const last = project ? this.lastEdit.get(project) : undefined;
    if (c.ok && UNDO_TOOLS.has(tool) && last && last.actor === actor && c.at - last.at <= this.undoWindow) {
      friction.push('ai_undo');
      after = { tool: last.tool, s: Math.round((c.at - last.at) / 100) / 10 };
      // already undone: a later undo by the user is not about it
      this.lastEdit.delete(project!);
    }
    if (c.ok && c.edit && project) {
      this.lastEdit.set(project, { tool, at: c.at, actor, tenant: c.actor.owner, kind: c.actor.kind });
      if (this.lastEdit.size > 5_000) for (const [k, v] of this.lastEdit) if (c.at - v.at > this.undoWindow) this.lastEdit.delete(k);
    }

    let params: unknown;
    let keys: string[] | undefined;
    let params_bytes: number | undefined;
    if (c.omitParams || c.unknown) keys = Object.keys(raw).filter((k) => /^[\w.-]{1,40}$/.test(k)).slice(0, 60);
    else if (Object.keys(args).length) {
      params = stripParams(args, c.mode ?? 'content');
      const n = JSON.stringify(params).length;
      if (n > MAX_PARAMS_JSON) {
        params = summarise(args);
        params_bytes = json.length;
      }
    }
    const bad = (c.problems ?? []).slice(0, 10).map((p) => stripMessage(p, { project, max: 80 }).replace(/\[\d+\]|\.\d+(?=\.|$)/g, '[n]'));
    return this.pseudonymise<VaultEntry>({
      ...base,
      type: 'call',
      via: c.via,
      tool,
      ok: c.ok,
      ...(c.status !== undefined ? { status: c.status } : {}),
      ms: Math.round(c.ms * 10) / 10,
      ...(cls ? { error_class: cls, error: stripMessage(c.omitParams ? maskValues(message, args) : message, { project }) } : {}),
      ...(friction.length ? { friction } : {}),
      ...(suggest.length ? { suggest: [...new Set(suggest)].slice(0, 5) } : {}),
      ...(unknownParams.length ? { unknown_params: unknownParams.slice(0, 10) } : {}),
      ...(bad.length ? { bad_params: bad } : {}),
      ...(attempt ? { attempt } : {}),
      ...(c.edit ? { edit: true } : {}),
      ...(after ? { after } : {}),
      ...(keys ? { keys } : {}),
      ...(params !== undefined ? { params } : {}),
      ...(params_bytes ? { params_bytes } : {}),
    });
  }

  private fromUndo(u: { project: string; at: number; how: string }): VaultEntry | null {
    const last = this.lastEdit.get(u.project);
    if (!last || u.at - last.at > this.undoWindow) return null;
    return this.pseudonymise<VaultEntry>({
      time: new Date(u.at).toISOString(),
      type: 'friction',
      via: 'editor',
      tenant: last.tenant,
      actor: last.actor,
      kind: last.kind,
      tool: u.how,
      project: u.project,
      ok: true,
      friction: ['user_undo'],
      after: { tool: last.tool, s: Math.round((u.at - last.at) / 100) / 10 },
    });
  }
}
