import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_PORT } from '../config.js';
import { isProjectId } from '../util/ids.js';

const HELP = `reel - drive Reel Studio from the terminal (talks to the running server, so open editors update live)

usage: reel <command> [args] [--url URL] [--token TOKEN] [--json] [--version VID]

--version VID: the version a project command works on (plan, edits, undo, still, render, export); default: the
project's default version

server
  serve [--port N] [--host H] [--roots DIR;DIR]   start the server in the foreground
  health                                          server + engine status
  mcp [--standalone] [--project ID[,ID]]          MCP over stdio (bridges to the running server if there is one);
                                                  --project: the session reaches only these projects

projects
  ls                                              list projects
  open <video|project> [--wait]                   create/open a project, print its id and editor URL
  show <id>                                       overview: settings, clips, cut points, media
  delete <id> [--source] [--finals]               move a project to the trash (restorable for 14 days);
                                                  --source: also its uploaded video (never your own files),
                                                  --finals: also its final renders and exports
  trash                                           recently deleted projects
  restore <trashId|id>                            put a deleted project back
  retry <id> [--wait]                             run a failed analysis and first cut again

plan (times are seconds in EDIT time)
  plan <id> [--get | --set plan.json]             read or replace the plan
  add <id> <fx> <start> [end] [k=v ...]           add a clip (end defaults to the effect's duration)
  mv <id> <clipId> <start> [end]                  move a clip (keeps its duration without end)
  rm <id> <clipId>                                remove a clip
  set <id> <clipId> k=v ...                       change params (k= removes; start/end/enabled/track/fx set the clip, _label= names it)
  edit <id> <ops.json> [--dry-run]                a batch of edits in one undo step (ops: add, update, move, remove, swap, preset)
                                                  add / set / edit are checked against the catalog; --force keeps unknown params
                                                  and off-cut transitions, --snap puts near-miss transitions on the cut
  check <id>                                      check the edit: invalid params, overlaps, cuts without a transition
  settings <id> k=v ...                           grade=, sfx=, loudness=, ceiling=, music=<file>|none
  effects [category | words ...]                  effect catalog, or the effects that fit a request ("show comments")
  describe <fx>                                   one effect: purpose, when to use, every param with unit and range
  undo <id> | redo <id>                           server-side undo/redo
  history <id> | revert <id> <rev>                revisions of the plan

cut, words
  transcript <id>                                 what is said, with edit-time ranges
  find <id> <phrase ...>                          when a phrase is said (edit time)
  timeline <id>                                   cut points (with their transition), shots, free stretches
  words <id> --set words.json                     replace corrected caption words (edit time)
  edl <id> [--set edl.json] [--wait]              read or replace kept source segments (re-cuts)

versions (several edits of the same video; commands work on --version, else the default one)
  versions <id>                                   list versions (* = default)
  versions <id> new [name] [--from <vid>]         duplicate a version (default: the default one)
  versions <id> use <vid>                         make a version the default (no one's open version changes)
  versions <id> rename <vid> <name>               rename a version
  versions <id> rm <vid>                          delete a version (the only one: the project starts over empty)

output
  preview <id> [--wait]                           draft preview render
  render <id> [--wait]                            final render of the version (<name>_<VID>_FINAL.mp4)
  still <id> <t>                                  one finished frame at edit time t -> PNG path
  frame <id> <t ...>                              frames of the video without effects -> JPEG urls and "@t" refs
  asset <id> <file | url> [--name N]              add an image / clip / LUT to the project's assets -> path for params
  reference <id> <file | url | asset | r_...>     understand a reference video / image: shots, pacing, palette, audio, structure
            [--transcribe] [--wait]               (contact sheet and keyframes as urls; frames: reel tool reference_frames)
  upload <id> <file> [--name N]                   any size, resumable chunks (8 MB) into the project's assets
  upload new <file>                               a new project from a video / audio file of any size
  downloads <id>                                  finals and exports with signed download links (1 h)
  download <id> [file | final] [--out DIR]        save a final (of --version) or an export
  export <id> <preset> [k=v ...] [--wait]         reels-1080 reels-4k youtube-1080 youtube-4k square-1080
                                                  master-prores web-small audio-wav audio-mp3
  presets                                         export presets
  captions <id> [srt|vtt] [--out FILE]            caption file of the edit (UTF-8, any language)
  job <jobId> [--wait] | cancel <jobId>           job status / cancel

scenes (code-animated takes; the other scene tools: reel tool scene_brief / build_scene ...)
  lint <id> <scene> [--geometry] [--platforms tiktok,reels,shorts] [--all]
                                                  check a built scene on the server: text out of its box or the frame,
                                                  cut by the edge, under the apps' UI or the captions, contrast, static
                                                  stretches, too much text; each issue with the param to change
                                                  (--all: the notes too; exit code 2 when there are errors)

emojis (our own library, two styles: volume = soft 3D, flat; place one with: reel add <id> emoji <start> <end> name=heart)
  emojis [--category C] [--page N]               categories with counts and a page of names
  emojis search <english words> [--style flat] [--category C]
                                                  a few items with preview urls, e.g. reel emojis search money bag
fonts (any language: font params take a bundled font, "Family:700" of the catalogue or user:<name>)
  fonts search [words] [--script S] [--category C] [--weight W]
                                                  the free catalogue, e.g. reel fonts search --script arabic
  fonts <id>                                      the project's own fonts
  fonts add <id> <file> [--name N]                add a TTF / OTF / WOFF / WOFF2 to the project (only it uses it)
  fonts rm <id> <name>                            remove one

brand (stated once per project: scenes, captions, text clips and check_edit read it)
  brand <id>                                      the brand kit and its contrast warnings
  brand <id> k=v ...                              change it: name=, palette.primary=#1F6FEB, fonts.display="Montserrat:800",
                                                  logo.asset=logo.png, tone=warm,direct, banned="no neon,no stock", cta=,
                                                  keyword=, language=es (k= removes a field)
  brand <id> --set kit.json [--replace]           change it from a JSON file (--replace: the file is the whole kit)
  brand <id> --clear                              delete it

any MCP tool (every editing feature: keyframes, presets, rows, trims, media, sound...; docs/AI.md)
  tools                                           list the MCP tools
  tool <name> ['{json}' | k=v ...]                call one, e.g. reel tool set_keyframe id=P clipId=c_1 param=zoom t=0 value=1.2
                                                  (values are JSON when they parse: numbers, true, [..], {..})

owner (this machine's state dir, no server needed)
  vault report [--since 7d|30d|DATE] [--format md|json] [--dir DIR]
                                                  the idea vault report: most used tools and templates, frictions
                                                  with a suggested fix, failing params, ideas, limitations

<id> may also be a video or .studio path. Environment: REEL_URL (default http://127.0.0.1:${DEFAULT_PORT}), REEL_TOKEN.
`;

interface Opts {
  url: string;
  token?: string;
  /** --version: sent as X-Reel-Version */
  version?: string;
  json: boolean;
  wait: boolean;
  flags: Map<string, string | true>;
  args: string[];
}

class CliError extends Error {}

function parse(argv: string[]): Opts {
  const flags = new Map<string, string | true>();
  const args: string[] = [];
  const valued = new Set(['url', 'token', 'set', 'port', 'host', 'roots', 'from', 'name', 'project', 'version', 'out', 'script', 'category', 'weight', 'since', 'format', 'dir']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=', 2) as [string, string | undefined];
      if (v !== undefined) flags.set(k, v);
      else if (valued.has(k) && i + 1 < argv.length) flags.set(k, argv[++i]!);
      else flags.set(k, true);
    } else if (a === '-h') flags.set('help', true);
    else args.push(a);
  }
  const port = process.env.REEL_PORT || process.env.PORT || String(DEFAULT_PORT);
  const url = String(flags.get('url') ?? process.env.REEL_URL ?? `http://127.0.0.1:${port}`).replace(/\/+$/, '');
  const token = (flags.get('token') as string | undefined) ?? process.env.REEL_TOKEN;
  const version = typeof flags.get('version') === 'string' ? (flags.get('version') as string) : undefined;
  return { url, token, version, json: flags.has('json'), wait: flags.has('wait'), flags, args };
}

async function api<T = unknown>(o: Opts, method: string, p: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(o.url + p, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
        ...(o.version ? { 'x-reel-version': o.version } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new CliError(`the Reel Studio server is not running at ${o.url} - start it with: reel serve`);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const details = data?.details && !Array.isArray(data.details.errors) ? '\n' + JSON.stringify(data.details, null, 1) : '';
    throw new CliError(`${res.status}: ${data?.error ?? res.statusText}${details}`);
  }
  return data as T;
}

function need(o: Opts, n: number, usage: string): string[] {
  if (o.args.length < n + 1) throw new CliError(`usage: reel ${usage}`);
  return o.args.slice(1);
}

/** Accept a project id or a path to a video / .studio folder. */
async function projectIdOf(o: Opts, idOrPath: string): Promise<string> {
  if (isProjectId(idOrPath.normalize('NFC')) && !existsSync(idOrPath)) return idOrPath.normalize('NFC');
  const r = await api<{ id: string }>(o, 'POST', '/api/projects', { source: path.resolve(idOrPath) });
  return r.id;
}

interface BrandView {
  kit: { name?: string; palette?: Record<string, string>; fonts?: Record<string, string>; logo?: Record<string, string>; tone?: string[]; banned?: string[]; captions?: Record<string, string>; handle?: string; cta?: string; keyword?: string; language?: string } | null;
  warnings: string[];
  next: string;
}

function kv(pairs: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of pairs) {
    const i = p.indexOf('=');
    if (i <= 0) throw new CliError(`expected key=value, got "${p}"`);
    out[p.slice(0, i)] = p.slice(i + 1);
  }
  return out;
}

const num = (s: string, what: string) => {
  const n = Number(s);
  if (!Number.isFinite(n)) throw new CliError(`${what} must be a number of seconds, got "${s}"`);
  return n;
};

function print(o: Opts, data: unknown, human?: () => string) {
  if (o.json || !human) process.stdout.write(JSON.stringify(data, null, 1) + '\n');
  else process.stdout.write(human() + '\n');
}

interface Job {
  id: string;
  kind: string;
  state: string;
  progress: { fraction?: number; stage?: string; msg?: string };
  result: Record<string, unknown> | null;
  error: string | null;
}

async function waitJob(o: Opts, job: Job): Promise<Job> {
  let j = job;
  const tty = process.stderr.isTTY;
  while (j.state === 'queued' || j.state === 'running') {
    j = await api<Job>(o, 'GET', `/api/jobs/${j.id}?wait=2`);
    const pct = j.progress.fraction !== undefined ? `${Math.round(j.progress.fraction * 100)}%` : '';
    const line = `${j.kind} ${j.state} ${pct} ${j.progress.stage ?? ''} ${(j.progress.msg ?? '').slice(0, 70)}`.replace(/\s+/g, ' ');
    if (tty) process.stderr.write(`\r${line.padEnd(100).slice(0, 100)}`);
    else process.stderr.write(line + '\n');
  }
  if (tty) process.stderr.write('\n');
  return j;
}

async function jobOut(o: Opts, job: Job) {
  const j = o.wait ? await waitJob(o, job) : job;
  print(o, j, () => {
    if (j.state === 'error') return `job ${j.id} failed: ${j.error}`;
    if (j.state === 'cancelled') return `job ${j.id} cancelled`;
    if (j.state === 'done') return `job ${j.id} done${j.result?.out ? `: ${j.result.out}` : ''}`;
    return `job ${j.id} ${j.state} (reel job ${j.id} --wait)`;
  });
  if (j.state === 'error') process.exitCode = 1;
}

interface Issue {
  clipId?: string;
  fx?: string;
  op?: number;
  path: string;
  msg: string;
  hint?: string;
}

interface EditsResult {
  rev?: number | null;
  results: { op: number; action: string; clipId: string; start?: number; end?: number }[];
  clips: { id: string; fx: string; start: number; end: number }[];
  warnings: Issue[];
}

/** Validated batch edit (POST /api/projects/:id/edits); --force / --snap pass through. */
function edits(o: Opts, id: string, ops: unknown[], dryRun = false) {
  return api<EditsResult>(o, 'POST', `/api/projects/${id}/edits`, { ops, ...(dryRun ? { dry_run: true } : {}), ...(o.flags.has('force') ? { force: true } : {}), ...(o.flags.has('snap') ? { snap: true } : {}) });
}

const warnLines = (r: { warnings: Issue[] }) => r.warnings.map((w) => `\n  warning ${w.path}: ${w.msg}${w.hint ? ` -> ${w.hint}` : ''}`).join('');

const NL = '\n';
const fmt = (t: unknown) => (typeof t === 'number' ? t.toFixed(2) : String(t));

/** One MCP session with the running server (every tool, also the ones without a command of their own). */
async function mcp<T>(o: Opts, fn: (c: import('@modelcontextprotocol/sdk/client/index.js').Client) => Promise<T>): Promise<T> {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const transport = new StreamableHTTPClientTransport(new URL(`${o.url}/mcp`), { requestInit: o.token ? { headers: { authorization: `Bearer ${o.token}` } } : undefined });
  const client = new Client({ name: 'reel-cli', version: '1' });
  try {
    await client.connect(transport);
  } catch (err) {
    throw new CliError(`cannot open the MCP endpoint at ${o.url}/mcp (${(err as Error).message}) - is the server running (reel serve)?`);
  }
  try {
    return await fn(client);
  } finally {
    await client.close().catch(() => undefined);
  }
}

/** A local file through the resumable upload, in the chunks the server suggests (8 MB). */
async function upload(o: Opts, id: string | null, file: string) {
  const st = await fs.stat(file).catch(() => null);
  if (!st?.isFile()) throw new CliError(`no file ${file}`);
  const name = typeof o.flags.get('name') === 'string' ? (o.flags.get('name') as string) : path.basename(file);
  const s = await api<{ id: string; offset: number; chunk: number }>(o, 'POST', '/api/uploads', { name, size: st.size, purpose: id ? 'asset' : 'project', ...(id ? { project: id } : {}) });
  const handle = await fs.open(file, 'r');
  let offset = s.offset;
  let last: Record<string, unknown> = {};
  try {
    while (offset < st.size) {
      const len = Math.min(s.chunk, st.size - offset);
      const buf = Buffer.alloc(len);
      await handle.read(buf, 0, len, offset);
      const res = await fetch(`${o.url}/api/uploads/${s.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/octet-stream', 'content-range': `bytes ${offset}-${offset + len - 1}/${st.size}`, ...(o.token ? { authorization: `Bearer ${o.token}` } : {}) },
        body: buf,
      });
      last = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new CliError(`${res.status}: ${String(last.error ?? res.statusText)} (upload ${s.id})`);
      offset = Number(last.offset ?? offset + len);
      if (process.stderr.isTTY) process.stderr.write(`\r${name} ${Math.round((offset / st.size) * 100)}%`);
    }
  } finally {
    await handle.close();
    if (process.stderr.isTTY) process.stderr.write('\n');
  }
  const result = last.result as { path?: string; project?: string } | undefined;
  return print(o, last, () => (result?.project && !id ? `project ${result.project}` : `${result?.path ?? ''}${NL}use: place_media {asset: "${result?.path ?? ''}"}`));
}

async function main(argv: string[]) {
  const o = parse(argv);
  const cmd = o.args[0];
  if (!cmd || cmd === 'help' || o.flags.has('help')) {
    process.stdout.write(HELP);
    return;
  }
  switch (cmd) {
    case 'serve': {
      if (o.flags.has('port')) process.env.PORT = String(o.flags.get('port'));
      if (o.flags.has('host')) process.env.HOST = String(o.flags.get('host'));
      if (o.flags.has('roots')) process.env.MEDIA_ROOTS = String(o.flags.get('roots'));
      const { startServer } = await import('../main.js');
      const srv = await startServer({}, { logger: o.flags.has('log') });
      const stop = () => void srv.close().finally(() => process.exit(0));
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      return new Promise<void>(() => undefined);
    }
    case 'mcp': {
      const { runStdio } = await import('../mcp/stdio.js');
      const project = typeof o.flags.get('project') === 'string' ? (o.flags.get('project') as string) : undefined;
      return runStdio({ url: o.url, token: o.token, standalone: o.flags.has('standalone'), project });
    }
    case 'health':
      return print(o, await api(o, 'GET', '/api/health?doctor=1'));
    case 'ls': {
      const list = await api<{ id: string; name: string; duration: number | null; source: string | null; updated: string }[]>(o, 'GET', '/api/projects');
      return print(o, list, () =>
        list.length ? list.map((p) => `${p.id.padEnd(30)} ${(p.duration ? `${p.duration.toFixed(1)}s` : '-').padStart(8)}  ${p.updated.slice(0, 16).replace('T', ' ')}  ${p.source ?? p.name}`).join('\n') : 'no projects',
      );
    }
    case 'open': {
      const [src] = need(o, 1, 'open <video|project>');
      const r = await api<{ id: string; created: boolean; job: Job | null }>(o, 'POST', '/api/projects', { source: path.resolve(src!) });
      const editor = `${o.url}/?project=${r.id}`;
      if (r.job && o.wait) await waitJob(o, r.job);
      return print(o, { ...r, editor }, () => `${r.id}\n${editor}` + (r.job && !o.wait ? `\ncreating: job ${r.job.id} (reel job ${r.job.id} --wait)` : ''));
    }
    case 'delete': {
      const [idp] = need(o, 1, 'delete <id> [--source] [--finals]');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ trashId: string; name: string; items: { kind: string; name: string }[]; cancelledJobs: number }>(o, 'DELETE', `/api/projects/${id}`, {
        deleteSource: o.flags.has('source'),
        deleteFinals: o.flags.has('finals'),
      });
      return print(o, r, () =>
        [`moved to the trash: ${r.name} (${r.trashId})`, ...r.items.map((i) => `  ${i.kind.padEnd(8)} ${i.name}`), `undo: reel restore ${r.trashId}`].join(NL),
      );
    }
    case 'trash': {
      const list = await api<{ trashId: string; name: string; deletedAt: string; expiresAt: string; items: { kind: string }[] }[]>(o, 'GET', '/api/trash');
      return print(o, list, () =>
        list.length
          ? list.map((m) => `${m.trashId.padEnd(22)} ${m.deletedAt.slice(0, 16).replace('T', ' ')}  ${m.name}  (${m.items.map((i) => i.kind).join(', ')}; purged ${m.expiresAt.slice(0, 10)})`).join(NL)
          : 'the trash is empty',
      );
    }
    case 'restore': {
      const [tid] = need(o, 1, 'restore <trashId|project id>');
      const r = await api<{ id: string; name: string }>(o, 'POST', `/api/trash/${encodeURIComponent(tid!)}/restore`);
      return print(o, r, () => `restored ${r.name}: ${r.id}
${o.url}/?project=${r.id}`);
    }
    case 'retry': {
      const [idp] = need(o, 1, 'retry <id>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ job: Job }>(o, 'POST', `/api/projects/${id}/retry`);
      return jobOut(o, r.job);
    }
    case 'show': {
      const [idp] = need(o, 1, 'show <id>');
      const id = await projectIdOf(o, idp!);
      const p = await api<{ name: string; source: string; plan: { effects: { id: string; fx: string; track: string; start: number; end: number; enabled?: boolean }[] } & Record<string, unknown>; timeline: { duration: number; cuts: number[] } | null; media: Record<string, unknown> }>(o, 'GET', `/api/projects/${id}`);
      return print(o, p, () => {
        const { effects, ...settings } = p.plan;
        return [
          `${p.name}  (${p.source})`,
          `duration ${p.timeline ? fmt(p.timeline.duration) + 's' : '-'}   cuts ${p.timeline?.cuts?.map(fmt).join(' ') ?? '-'}`,
          `settings ${JSON.stringify(settings)}`,
          `clips (${effects.length}):`,
          ...[...effects].sort((a, b) => a.start - b.start).map((c) => `  ${c.id.padEnd(9)} ${fmt(c.start).padStart(7)}-${fmt(c.end).padEnd(7)} ${(c.track ?? '').padEnd(11)} ${c.fx}${c.enabled === false ? '  (disabled)' : ''}`),
        ].join('\n');
      });
    }
    case 'plan': {
      const [idp] = need(o, 1, 'plan <id> [--get | --set plan.json]');
      const id = await projectIdOf(o, idp!);
      const set = o.flags.get('set');
      if (typeof set === 'string') {
        const body = JSON.parse(await fs.readFile(set, 'utf8'));
        const r = await api<{ rev: number; plan: { effects: unknown[] }; warnings: { path: string; msg: string }[] }>(o, 'PUT', `/api/projects/${id}/plan`, body);
        return print(o, r, () => `saved rev ${r.rev} (${r.plan.effects.length} clips)` + r.warnings.map((w) => `\n  warning ${w.path}: ${w.msg}`).join(''));
      }
      return print(o, await api(o, 'GET', `/api/projects/${id}/plan`));
    }
    case 'add': {
      const [idp, fx, start, maybeEnd, ...rest] = need(o, 3, 'add <id> <fx> <start> [end] [k=v ...]');
      const id = await projectIdOf(o, idp!);
      const hasEnd = maybeEnd !== undefined && !maybeEnd.includes('=');
      const pairs = kv(hasEnd ? rest : [maybeEnd, ...rest].filter((x): x is string => !!x));
      const { track, ...params } = pairs;
      const op = { op: 'add', fx, start: num(start!, 'start'), ...(hasEnd ? { end: num(maybeEnd!, 'end') } : {}), ...(track ? { track } : {}), params };
      const r = await edits(o, id, [op]);
      const c = r.clips[0]!;
      return print(o, r, () => `${c.id}  ${c.fx} ${fmt(c.start)}-${fmt(c.end)}` + warnLines(r));
    }
    case 'mv': {
      const [idp, clip, start, end] = need(o, 3, 'mv <id> <clipId> <start> [end]');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ clip: { id: string; start: number; end: number } }>(o, 'POST', `/api/projects/${id}/clips/${clip}/move`, {
        start: num(start!, 'start'),
        ...(end !== undefined ? { end: num(end, 'end') } : {}),
      });
      return print(o, r, () => `${r.clip.id}  ${fmt(r.clip.start)}-${fmt(r.clip.end)}`);
    }
    case 'rm': {
      const [idp, clip] = need(o, 2, 'rm <id> <clipId>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ clips: number }>(o, 'DELETE', `/api/projects/${id}/clips/${clip}`);
      return print(o, r, () => `removed ${clip} (${r.clips} clips left)`);
    }
    case 'set': {
      const [idp, clip, ...pairs] = need(o, 3, 'set <id> <clipId> k=v ...');
      const id = await projectIdOf(o, idp!);
      const patch: Record<string, unknown> = {};
      const params: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(kv(pairs))) {
        if (k === 'start' || k === 'end') patch[k] = num(v, k);
        else if (k === 'enabled') patch.enabled = !['0', 'false', 'no', 'off'].includes(v.toLowerCase());
        else if (k === 'track' || k === 'fx') patch[k] = v;
        else if (k === '_label') patch._label = v === '' ? null : v;
        else params[k] = v === '' ? null : v;
      }
      const r = await edits(o, id, [{ op: 'update', clipId: clip, ...patch, params }]);
      return print(o, r, () => JSON.stringify(r.clips[0]) + warnLines(r));
    }
    case 'edit': {
      const [idp, file] = need(o, 2, 'edit <id> <ops.json> [--dry-run] [--force] [--snap]');
      const id = await projectIdOf(o, idp!);
      const body = JSON.parse(await fs.readFile(file!, 'utf8'));
      const ops = Array.isArray(body) ? body : body.ops;
      const r = await edits(o, id, ops, o.flags.has('dry-run'));
      return print(o, r, () => r.results.map((x) => `op ${x.op}: ${x.action} ${x.clipId}${x.start !== undefined ? ` ${fmt(x.start)}-${fmt(x.end)}` : ''}`).join(NL) + warnLines(r) + (r.rev !== undefined ? `${NL}saved rev ${r.rev}` : `${NL}dry run: nothing saved`));
    }
    case 'check': {
      const [idp] = need(o, 1, 'check <id>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ ok: boolean; problems: Issue[]; warnings: Issue[]; suggestions: string[] }>(o, 'GET', `/api/projects/${id}/check`);
      return print(o, r, () =>
        [
          r.ok ? 'no problems' : `${r.problems.length} problems`,
          ...r.problems.map((p) => `  ${p.clipId} ${p.fx} ${p.path}: ${p.msg}${p.hint ? ` -> ${p.hint}` : ''}`),
          ...r.warnings.map((p) => `  warning ${p.clipId} ${p.fx}: ${p.msg}`),
          ...r.suggestions.map((x) => `  suggestion: ${x}`),
        ].join(NL),
      );
    }
    case 'settings': {
      const [idp, ...pairs] = need(o, 1, 'settings <id> k=v ...');
      const id = await projectIdOf(o, idp!);
      const body: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(kv(pairs))) {
        if (k === 'sfx') body.sfx = !['0', 'false', 'no', 'off'].includes(v.toLowerCase());
        else if (k === 'ceiling') body.ceiling = num(v, k);
        else if (k === 'loudness') body.loudness = Number.isFinite(Number(v)) ? Number(v) : v;
        else if (k === 'music') body.music = v === '' || v === 'none' ? null : { file: path.resolve(v).replace(/\\/g, '/'), under_voice: 9, duck: 4, carve: 4 };
        else body[k] = v === '' ? null : v;
      }
      return print(o, await api(o, 'PATCH', `/api/projects/${id}/settings`, body));
    }
    case 'effects': {
      const rest = o.args.slice(1);
      const cats = ['transition', 'camera', 'text', 'cards', 'social', 'data', 'motion', 'grade', 'captions', 'background', 'overlay', 'transitions'];
      const single = rest.length === 1 && cats.includes(rest[0]!);
      const q = !rest.length ? '' : single ? `?category=${encodeURIComponent(rest[0]!)}` : `?search=${encodeURIComponent(rest.join(' '))}`;
      const r = await api<{ effects: { name: string; category: string; status: string; purpose: string }[] }>(o, 'GET', `/api/catalog/effects${q}`);
      return print(o, r.effects, () => r.effects.map((e) => `${e.name.padEnd(24)} ${e.category.padEnd(11)} ${e.status === 'ok' ? '' : `[${e.status}] `}${e.purpose}`).join(NL));
    }
    case 'describe': {
      const [fx] = need(o, 1, 'describe <fx>');
      const e = await api<{ name: string; purpose: string; use_when: string; avoid_when: string; status: string; track: string; position: { how: string };
        params: { key: string; type: string; unit?: string; help: string; role: string }[]; example: unknown }>(o, 'GET', `/api/catalog/effects/${encodeURIComponent(fx!)}`);
      return print(o, e, () =>
        [
          `${e.name} (${e.track}, ${e.status}): ${e.purpose}`,
          e.use_when && `use when: ${e.use_when}`,
          e.avoid_when && `avoid: ${e.avoid_when}`,
          `position: ${e.position.how}`,
          'params:',
          ...e.params.map((p) => `  ${p.key.padEnd(14)} ${p.role.padEnd(8)} ${p.help}${p.unit ? ` [${p.unit}]` : ''}`),
          `example: ${JSON.stringify(e.example)}`,
        ].filter(Boolean).join(NL),
      );
    }
    case 'undo':
    case 'redo': {
      const [idp] = need(o, 1, `${cmd} <id>`);
      const id = await projectIdOf(o, idp!);
      const r = await api<{ ok: boolean; rev: number | null }>(o, 'POST', `/api/projects/${id}/${cmd}`);
      return print(o, r, () => (r.ok ? `${cmd}: now at rev ${r.rev}` : `nothing to ${cmd}`));
    }
    case 'history': {
      const [idp] = need(o, 1, 'history <id>');
      const id = await projectIdOf(o, idp!);
      const revs = await api<{ rev: number; at: string; summary: string; source: string }[]>(o, 'GET', `/api/projects/${id}/history`);
      return print(o, revs, () => revs.map((r) => `${String(r.rev).padStart(5)}  ${r.at.slice(0, 19).replace('T', ' ')}  ${r.source.padEnd(6)} ${r.summary}`).join('\n') || 'no revisions yet');
    }
    case 'revert': {
      const [idp, rev] = need(o, 2, 'revert <id> <rev>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ rev: number }>(o, 'POST', `/api/projects/${id}/revert`, { rev: Number(rev) });
      return print(o, r, () => `restored rev ${rev} as rev ${r.rev}`);
    }
    case 'transcript': {
      const [idp] = need(o, 1, 'transcript <id>');
      const id = await projectIdOf(o, idp!);
      const t = await api<{ sentences: { s: number; e: number; text: string }[] }>(o, 'GET', `/api/projects/${id}/transcript`);
      return print(o, t, () => t.sentences.map((s) => `[${fmt(s.s)}-${fmt(s.e)}] ${s.text}`).join('\n'));
    }
    case 'find': {
      const [idp, ...q] = need(o, 2, 'find <id> <phrase ...>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ matches: { start: number; end: number; text: string; context: string }[]; hint?: string }>(o, 'GET', `/api/projects/${id}/find?q=${encodeURIComponent(q.join(' '))}`);
      return print(o, r, () => (r.matches.length ? r.matches.map((m) => `[${fmt(m.start)}-${fmt(m.end)}] ${m.text}   ...${m.context}...`).join(NL) : (r.hint ?? 'not found')));
    }
    case 'timeline': {
      const [idp] = need(o, 1, 'timeline <id>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ duration: number; cuts: { t: number; transition: { id: string; fx: string } | null }[]; free_for_graphics: { start: number; end: number }[] }>(o, 'GET', `/api/projects/${id}/timeline`);
      return print(o, r, () =>
        [
          `duration ${fmt(r.duration)} s`,
          `cuts: ${r.cuts.map((c) => `${fmt(c.t)}${c.transition ? ` (${c.transition.fx})` : ' (none)'}`).join(', ') || 'none'}`,
          `free for graphics: ${r.free_for_graphics.map((f) => `${fmt(f.start)}-${fmt(f.end)}`).join(', ') || 'none'}`,
        ].join(NL),
      );
    }
    case 'words': {
      const [idp] = need(o, 1, 'words <id> --set words.json');
      const id = await projectIdOf(o, idp!);
      const set = o.flags.get('set');
      if (typeof set !== 'string') return print(o, (await api<{ words: unknown }>(o, 'GET', `/api/projects/${id}/transcript`)).words);
      return print(o, await api(o, 'PUT', `/api/projects/${id}/words`, JSON.parse(await fs.readFile(set, 'utf8'))));
    }
    case 'edl': {
      const [idp] = need(o, 1, 'edl <id> [--set edl.json]');
      const id = await projectIdOf(o, idp!);
      const set = o.flags.get('set');
      if (typeof set !== 'string') return print(o, (await api<{ edl: unknown }>(o, 'GET', `/api/projects/${id}`)).edl);
      const r = await api<{ job: Job }>(o, 'PUT', `/api/projects/${id}/edl`, JSON.parse(await fs.readFile(set, 'utf8')));
      return jobOut(o, r.job);
    }
    case 'versions': {
      const [idp, sub, a1, ...rest] = need(o, 1, 'versions <id> [new|use|rename|rm] ...');
      const id = await projectIdOf(o, idp!);
      type V = { id: string; name: string; updated: string; final: string | null };
      const show = (v: { active: string; versions: V[] }) =>
        print(o, v, () => v.versions.map((x) => `${x.id === v.active ? '*' : ' '} ${x.id.padEnd(4)} ${x.updated.slice(0, 16).replace('T', ' ')}  ${x.name}${x.final ? `\n         final: ${x.final}` : ''}`).join('\n'));
      if (!sub) return show(await api(o, 'GET', `/api/projects/${id}/versions`));
      if (sub === 'new') {
        const name = [a1, ...rest].filter(Boolean).join(' ') || undefined;
        const from = o.flags.get('from');
        const item = await api<V>(o, 'POST', `/api/projects/${id}/versions`, { name, ...(typeof from === 'string' ? { from } : {}) });
        return print(o, item, () => `created version ${item.id} (${item.name}) - edit it with --version ${item.id}`);
      }
      if (sub === 'use') {
        if (!a1) throw new CliError('usage: reel versions <id> use <vid>');
        const r = await api<{ active: string; rev: number | null }>(o, 'POST', `/api/projects/${id}/versions/${a1}/activate`);
        return print(o, r, () => `default version: ${r.active} (rev ${r.rev})`);
      }
      if (sub === 'rename') {
        if (!a1 || !rest.length) throw new CliError('usage: reel versions <id> rename <vid> <name>');
        const item = await api<V>(o, 'PATCH', `/api/projects/${id}/versions/${a1}`, { name: rest.join(' ') });
        return print(o, item, () => `${item.id}: ${item.name}`);
      }
      if (sub === 'rm') {
        if (!a1) throw new CliError('usage: reel versions <id> rm <vid>');
        return show(await api(o, 'DELETE', `/api/projects/${id}/versions/${a1}`));
      }
      throw new CliError(`unknown versions command "${sub}" (new, use, rename, rm)`);
    }
    case 'preview':
    case 'render': {
      const [idp] = need(o, 1, `${cmd} <id>`);
      const id = await projectIdOf(o, idp!);
      return jobOut(o, await api<Job>(o, 'POST', `/api/projects/${id}/${cmd}`));
    }
    case 'still': {
      const [idp, t] = need(o, 2, 'still <id> <t>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ url: string; file: string }>(o, 'POST', `/api/projects/${id}/still`, { t: num(t!, 't') });
      return print(o, r, () => `${r.file}\n${o.url}${r.url}`);
    }
    case 'frame': {
      const [idp, ...ts] = need(o, 2, 'frame <id> <t ...>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ t: number; ref: string; url: string }[]>(o, 'POST', `/api/projects/${id}/frames`, { times: ts.map((t) => num(t, 't')) });
      return print(o, r, () => r.map((f) => `${f.ref.padEnd(8)} ${o.url}${f.url}`).join(NL));
    }
    case 'asset': {
      const [idp, src] = need(o, 2, 'asset <id> <file | url> [--name N]');
      const id = await projectIdOf(o, idp!);
      const name = typeof o.flags.get('name') === 'string' ? (o.flags.get('name') as string) : undefined;
      // a local file is sent as data, so it also works against a server on another machine
      const body = /^https?:\/\//i.test(src!) ? { url: src, name } : { data: (await fs.readFile(src!)).toString('base64'), name: name ?? path.basename(src!) };
      const r = await api<{ path: string; use: string }>(o, 'POST', `/api/projects/${id}/assets`, body);
      return print(o, r, () => `${r.path}${NL}use: ${r.use}`);
    }
    case 'reference': {
      const [idp, src] = need(o, 2, 'reference <id> <file | url | asset | r_...> [--transcribe] [--wait]');
      const id = await projectIdOf(o, idp!);
      const name = typeof o.flags.get('name') === 'string' ? (o.flags.get('name') as string) : undefined;
      // a local file is sent as data (works against a server on another machine); a name of the project's files is an asset
      const body: Record<string, unknown> = /^r_[0-9a-f]{16}$/.test(src!)
        ? { ref: src }
        : /^https?:\/\//i.test(src!)
          ? { url: src, name }
          : existsSync(src!)
            ? { data: (await fs.readFile(src!)).toString('base64'), name: name ?? path.basename(src!) }
            : { asset: src };
      if (o.flags.has('transcribe')) body.transcribe = true;
      let r = await api<Record<string, any>>(o, 'POST', `/api/projects/${id}/references`, body); // eslint-disable-line @typescript-eslint/no-explicit-any
      if (r.job) {
        if (!o.wait) return print(o, r, () => `reference ${r.ref}: analysing (job ${r.job.id}); reel reference ${id} ${r.ref} --wait`);
        const j = await waitJob(o, r.job as Job);
        if (j.state !== 'done') throw new CliError(`the analysis failed: ${j.error ?? j.state}`);
        r = await api(o, 'GET', `/api/projects/${id}/references/${r.ref}`);
      }
      return print(o, r, () => {
        const lines = [`reference ${r.ref} (${r.kind})${r.cached ? ', cached' : ''}`];
        if (r.video) lines.push(`${r.video.duration} s ${r.video.width}x${r.video.height} ${r.video.fps} fps; ${r.shots.length} shots, ${r.pacing.cuts_per_min} cuts / min`);
        for (const t of r.transitions ?? []) lines.push(`  ${String(t.t).padStart(8)}  ${t.type}${t.dur ? ` ${t.dur}s from ${t.start}` : ''}`);
        if (r.structure) lines.push(`structure (heuristic): ${r.structure.pattern}`, ...r.structure.parts.map((p: { role: string; start: number; end: number }) => `  ${p.role.padEnd(10)} ${p.start} - ${p.end}`));
        if (r.contact_sheet) lines.push(`contact sheet: ${o.url}${r.contact_sheet}`);
        if (r.preview) lines.push(`preview: ${o.url}${r.preview}`);
        return lines.join(NL);
      });
    }
    case 'export': {
      const [idp, preset, ...pairs] = need(o, 2, 'export <id> <preset> [k=v ...]');
      const id = await projectIdOf(o, idp!);
      const options: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(kv(pairs))) options[k] = Number.isFinite(Number(v)) && v !== '' ? Number(v) : v;
      return jobOut(o, await api<Job>(o, 'POST', `/api/projects/${id}/export`, { preset, ...(pairs.length ? { options } : {}) }));
    }
    case 'presets': {
      const list = await api<{ name: string; desc: string }[]>(o, 'GET', '/api/export/presets');
      return print(o, list, () => list.map((p) => `${p.name.padEnd(15)} ${p.desc}`).join('\n'));
    }
    case 'job': {
      const [jid] = need(o, 1, 'job <jobId> [--wait]');
      return jobOut(o, await api<Job>(o, 'GET', `/api/jobs/${jid}`));
    }
    case 'cancel': {
      const [jid] = need(o, 1, 'cancel <jobId>');
      return print(o, await api(o, 'POST', `/api/jobs/${jid}/cancel`));
    }
    case 'upload': {
      const [idp, file] = need(o, 2, 'upload <id> <file> [--name N]   |   upload new <file>');
      return upload(o, idp === 'new' ? null : await projectIdOf(o, idp!), file!);
    }
    case 'downloads': {
      const [idp] = need(o, 1, 'downloads <id>');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ downloads: { kind: string; name: string; version: string | null; size: number; url: string }[]; note: string }>(o, 'GET', `/api/projects/${id}/downloads`);
      return print(o, r, () => (r.downloads.length ? r.downloads.map((d) => `${d.kind.padEnd(7)} ${(d.version ?? '-').padEnd(3)} ${(d.size / 1024 ** 2).toFixed(1).padStart(8)} MB  ${d.name}${NL}        ${d.url}`).join(NL) : r.note));
    }
    case 'download': {
      const [idp, name] = need(o, 1, 'download <id> [file name | final] [--out DIR]');
      const id = await projectIdOf(o, idp!);
      const r = await api<{ downloads: { kind: string; name: string; version: string | null; path: string }[] }>(o, 'GET', `/api/projects/${id}/downloads`);
      const pick = name === 'final' || !name ? r.downloads.find((d) => d.kind === 'final' && (!o.version || d.version === o.version)) ?? r.downloads[0] : r.downloads.find((d) => d.name === name);
      if (!pick) throw new CliError(name ? `no file "${name}" (reel downloads ${idp})` : 'nothing to download yet: render or export first');
      const dest = path.join(typeof o.flags.get('out') === 'string' ? (o.flags.get('out') as string) : '.', pick.name);
      const res = await fetch(o.url + pick.path);
      if (!res.ok || !res.body) throw new CliError(`download failed: ${res.status}`);
      const { Readable } = await import('node:stream');
      const { pipeline } = await import('node:stream/promises');
      const { createWriteStream } = await import('node:fs');
      await pipeline(Readable.fromWeb(res.body as never), createWriteStream(dest));
      return print(o, { file: path.resolve(dest) }, () => path.resolve(dest));
    }
    case 'captions': {
      const [idp, fmtArg] = need(o, 1, 'captions <id> [srt|vtt] [--out FILE]');
      const format = (fmtArg ?? 'srt').toLowerCase();
      if (format !== 'srt' && format !== 'vtt') throw new CliError('format: srt or vtt');
      const id = await projectIdOf(o, idp!);
      const res = await fetch(`${o.url}/api/projects/${encodeURIComponent(id)}/captions.${format}`, { headers: o.token ? { authorization: `Bearer ${o.token}` } : {} });
      const text = await res.text();
      if (!res.ok) throw new CliError(`${res.status}: ${(JSON.parse(text || '{}') as { error?: string }).error ?? res.statusText}`);
      const out = o.flags.get('out');
      if (typeof out === 'string') {
        await fs.writeFile(out, text, 'utf8');
        return print(o, { file: path.resolve(out) }, () => path.resolve(out));
      }
      process.stdout.write(text);
      return;
    }
    case 'brand': {
      const [idp, ...pairs] = need(o, 1, 'brand <id> [k=v ...] [--set kit.json] [--replace] [--clear]');
      const id = await projectIdOf(o, idp!);
      const at = `/api/projects/${encodeURIComponent(id)}/brand`;
      const show = (r: BrandView) => () => {
        const k = r.kit;
        if (!k) return `no brand kit (${r.next})`;
        const lines = [
          k.name ? `name      ${k.name}` : '',
          k.palette ? `palette   ${Object.entries(k.palette).map(([n, c]) => `${n} ${c}`).join('  ')}` : '',
          k.fonts ? `fonts     ${Object.entries(k.fonts).map(([n, f]) => `${n} ${f}`).join('  ')}` : '',
          k.logo ? `logo      ${Object.entries(k.logo).map(([n, f]) => `${n} ${f}`).join('  ')}` : '',
          k.tone ? `tone      ${k.tone.join(', ')}` : '',
          k.banned ? `banned    ${k.banned.join('; ')}` : '',
          k.captions ? `captions  ${Object.entries(k.captions).map(([n, f]) => `${n} ${f}`).join('  ')}` : '',
          ...(['handle', 'cta', 'keyword', 'language'] as const).map((f) => (k[f] ? `${f.padEnd(9)} ${k[f]}` : '')),
          ...r.warnings.map((w) => `warning   ${w}`),
        ];
        return lines.filter(Boolean).join(NL);
      };
      if (o.flags.has('clear')) {
        const r = await api<BrandView>(o, 'DELETE', at);
        return print(o, r, show(r));
      }
      let body: Record<string, unknown> = {};
      const file = o.flags.get('set');
      if (typeof file === 'string') body = JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>;
      for (const [k, v] of Object.entries(kv(pairs))) {
        const value: unknown = v === '' ? null : k === 'tone' || k === 'banned' ? v.split(',').map((x) => x.trim()).filter(Boolean) : v;
        const [top, sub] = k.split('.', 2) as [string, string | undefined];
        if (sub) body[top] = { ...((body[top] as Record<string, unknown> | undefined) ?? {}), [sub]: value };
        else body[top] = value;
      }
      if (!Object.keys(body).length) {
        const r = await api<BrandView>(o, 'GET', at);
        return print(o, r, show(r));
      }
      const r = await api<BrandView>(o, o.flags.has('replace') ? 'PUT' : 'PATCH', at, body);
      return print(o, r, show(r));
    }
    case 'lint': {
      const [idp, scene] = need(o, 2, 'lint <id> <scene> [--geometry] [--platforms tiktok,reels,shorts] [--all]');
      const id = await projectIdOf(o, idp!);
      const pf = o.flags.get('platforms');
      const r = await api<{ scene: string; ok: boolean; mode: string; counts: Record<string, number>; issues: { check: string; severity: string; t: number; until?: number; element: string; measured: string; param?: string; beat?: string; hint: string }[]; more?: number; ms: { total: number } }>(
        o, 'POST', `/api/projects/${encodeURIComponent(id)}/scenes/lint`,
        { scene, ...(o.flags.has('geometry') ? { mode: 'geometry' } : {}), ...(typeof pf === 'string' ? { platforms: pf.split(',').map((x) => x.trim()).filter(Boolean) } : {}) },
      );
      if (!r.ok) process.exitCode = 2;
      return print(o, r, () =>
        [
          `${r.scene}: ${r.counts.error} errors, ${r.counts.warn} warnings, ${r.counts.info} notes (${r.mode}, ${(r.ms.total / 1000).toFixed(1)} s)`,
          ...r.issues.filter((i) => o.flags.has('all') || i.severity !== 'info').map((i) => `${i.severity.padEnd(5)} ${String(i.t).padStart(6)}${i.until !== undefined ? `-${i.until}` : ''} s  ${i.check}  ${i.element}${NL}        ${i.measured}${i.param ? ` [${i.param}]` : ''}${NL}        -> ${i.hint}`),
          ...(r.counts.info && !o.flags.has('all') ? [`(${r.counts.info} notes: --all lists them)`] : []),
          ...(r.more ? [`(${r.more} more)`] : []),
        ].join(NL),
      );
    }
    case 'emojis': {
      const [sub, ...rest] = o.args.slice(1);
      const q = new URLSearchParams();
      for (const k of ['category', 'page', 'style']) if (typeof o.flags.get(k) === 'string') q.set(k, o.flags.get(k) as string);
      if (sub === 'search') {
        if (!rest.length) throw new CliError('usage: reel emojis search <english words> [--style flat] [--category C]');
        q.set('query', rest.join(' '));
        const r = await api<{ items: { name: string; category: string; keywords: string[]; preview: string }[]; note?: string }>(o, 'GET', `/api/emojis/search?${q}`);
        return print(o, r, () => (r.items.length ? r.items.map((i) => `${i.name.padEnd(20)} ${i.category.padEnd(14)} ${i.keywords.join(', ')}`).join(NL) : (r.note ?? 'nothing matched')));
      }
      const r = await api<{ total: number; categories: Record<string, { count: number; about: string }>; page: number; pages: number; items: { name: string; keywords: string[] }[] }>(o, 'GET', `/api/emojis?${q}`);
      return print(o, r, () =>
        [`${r.total} items`, ...Object.entries(r.categories).map(([c, v]) => `  ${c.padEnd(14)} ${String(v.count).padStart(3)}  ${v.about}`), `page ${r.page} / ${r.pages}`, ...r.items.map((i) => `  ${i.name.padEnd(20)} ${i.keywords.join(', ')}`)].join(NL),
      );
    }
    case 'fonts': {
      const [sub, ...rest] = need(o, 1, 'fonts search [words] | fonts <id> | fonts add <id> <file> [--name N] | fonts rm <id> <name>');
      if (sub === 'search') {
        const q = new URLSearchParams();
        if (rest.length) q.set('q', rest.join(' '));
        for (const k of ['script', 'category', 'weight']) if (typeof o.flags.get(k) === 'string') q.set(k, o.flags.get(k) as string);
        const r = await api<{ total: number; families: { family: string; category: string; scripts: string[]; ref_example: string }[] }>(o, 'GET', `/api/fonts?${q}`);
        return print(o, r, () => `${r.total} famil${r.total === 1 ? 'y' : 'ies'}${NL}${r.families.map((f) => `${f.ref_example.padEnd(34)} ${f.category.padEnd(12)} ${f.scripts.filter((x) => !/-ext$/.test(x)).join(' ')}`).join(NL)}`);
      }
      if (sub === 'add') {
        const [idp, file] = rest;
        if (!idp || !file) throw new CliError('usage: reel fonts add <id> <file> [--name N]');
        const id = await projectIdOf(o, idp);
        const bytes = await fs.readFile(file).catch(() => null);
        if (!bytes) throw new CliError(`no file ${file}`);
        const name = typeof o.flags.get('name') === 'string' ? `?name=${encodeURIComponent(o.flags.get('name') as string)}` : '';
        const res = await fetch(`${o.url}/api/projects/${encodeURIComponent(id)}/fonts${name}`, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream', ...(o.token ? { authorization: `Bearer ${o.token}` } : {}) },
          body: bytes,
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string; ref?: string; family?: string; scripts?: string[] };
        if (!res.ok) throw new CliError(`${res.status}: ${data.error ?? res.statusText}`);
        return print(o, data, () => `${data.ref}  (${data.family}; ${(data.scripts ?? []).join(' ')})${NL}use: reel set ${idp} <clipId> font=${data.ref}`);
      }
      if (sub === 'rm') {
        const [idp, name] = rest;
        if (!idp || !name) throw new CliError('usage: reel fonts rm <id> <name>');
        const id = await projectIdOf(o, idp);
        return print(o, await api(o, 'DELETE', `/api/projects/${encodeURIComponent(id)}/fonts/${encodeURIComponent(name.replace(/^user:/, ''))}`), () => `removed ${name}`);
      }
      const id = await projectIdOf(o, sub!);
      const r = await api<{ fonts: { ref: string; family: string; weight: number; italic: boolean; scripts: string[] }[] }>(o, 'GET', `/api/projects/${encodeURIComponent(id)}/fonts`);
      return print(o, r, () => (r.fonts.length ? r.fonts.map((f) => `${f.ref.padEnd(28)} ${f.family} ${f.weight}${f.italic ? ' italic' : ''}  ${f.scripts.join(' ')}`).join(NL) : 'no fonts of its own (reel fonts add <id> <file>)'));
    }
    case 'tools': {
      const tools = await mcp(o, async (c) => (await c.listTools()).tools);
      return print(o, tools.map((t) => ({ name: t.name, title: t.title })), () => tools.map((t) => `${t.name.padEnd(22)} ${t.title ?? ''}`).join(NL));
    }
    case 'tool': {
      const [name, ...rest] = need(o, 1, "tool <name> ['{json args}' | k=v ...]");
      const args: Record<string, unknown> = rest.length && rest[0]!.trim().startsWith('{') ? JSON.parse(rest.join(' ')) : {};
      if (!rest.length || !rest[0]!.trim().startsWith('{')) {
        for (const [k, v] of Object.entries(kv(rest))) {
          try {
            args[k] = JSON.parse(v);
          } catch {
            args[k] = v;
          }
        }
      }
      if (o.version && args.version === undefined) args.version = o.version;
      const r = await mcp(o, (c) => c.callTool({ name: name!, arguments: args }));
      const content = (r.content ?? []) as { type: string; text?: string }[];
      const text = content.filter((x) => x.type === 'text').map((x) => x.text).join(NL);
      const images = content.filter((x) => x.type === 'image').length;
      if (r.isError) process.exitCode = 1;
      process.stdout.write(`${text}${images ? `${NL}(${images} image${images === 1 ? '' : 's'})` : ''}${NL}`);
      return;
    }
    case 'vault': {
      // owner tooling: reads <state dir>/vault on this machine; no route or tool serves it
      if (o.args[1] !== 'report') throw new CliError('usage: reel vault report [--since 7d|30d|DATE] [--format md|json] [--dir DIR]');
      const { loadConfig } = await import('../config.js');
      const { IdeaVault } = await import('../services/vault.js');
      const { buildReport, parseSince, reportMarkdown } = await import('../services/vaultReport.js');
      const { TOOL_NAMES } = await import('../mcp/server.js');
      const { NOT_RECORDED } = await import('../mcp/vaultTools.js');
      let since: Date;
      try {
        since = parseSince(typeof o.flags.get('since') === 'string' ? (o.flags.get('since') as string) : '7d');
      } catch (err) {
        throw new CliError((err as Error).message);
      }
      const dir = typeof o.flags.get('dir') === 'string' ? (o.flags.get('dir') as string) : path.join(loadConfig().stateDir, 'vault');
      if (!existsSync(dir)) throw new CliError(`no idea vault at ${dir}`);
      const report = buildReport(await new IdeaVault(dir).read({ since }), { since, tools: TOOL_NAMES.filter((t) => !NOT_RECORDED.has(t)) });
      const format = o.json ? 'json' : String(o.flags.get('format') ?? 'md');
      process.stdout.write(format === 'json' ? JSON.stringify(report, null, 1) + NL : reportMarkdown(report));
      return;
    }
    default:
      throw new CliError(`unknown command "${cmd}" (reel help)`);
  }
}

export async function run(argv = process.argv.slice(2)) {
  // UTF-8 out, also into pipes and files on Windows (a console shows it through the wide-character API; JSON keeps
  // real characters, never \u escapes)
  process.stdout.setDefaultEncoding('utf8');
  process.stderr.setDefaultEncoding('utf8');
  try {
    await main(argv);
  } catch (err) {
    if (err instanceof CliError) {
      process.stderr.write(`reel: ${err.message}\n`);
      process.exitCode = 1;
    } else throw err;
  }
}

const norm = (u: string) => (process.platform === 'win32' ? u.toLowerCase() : u);
if (process.argv[1] && norm(import.meta.url) === norm(pathToFileURL(process.argv[1]).href)) void run();
