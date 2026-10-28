import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_PORT } from '../config.js';

const HELP = `reel - drive Reel Studio from the terminal (talks to the running server, so open editors update live)

usage: reel <command> [args] [--url URL] [--token TOKEN] [--json]

server
  serve [--port N] [--host H] [--roots DIR;DIR]   start the server in the foreground
  health                                          server + engine status
  mcp [--standalone]                              MCP over stdio (bridges to the running server if there is one)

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
  settings <id> k=v ...                           grade=, sfx=, loudness=, ceiling=, music=<file>|none
  effects [category]                              effect catalog
  undo <id> | redo <id>                           server-side undo/redo
  history <id> | revert <id> <rev>                revisions of the plan

cut, words
  transcript <id>                                 what is said, with edit-time ranges
  words <id> --set words.json                     replace corrected caption words (edit time)
  edl <id> [--set edl.json] [--wait]              read or replace kept source segments (re-cuts)

versions (several edits of the same video; edits apply to the active one)
  versions <id>                                   list versions (* = active)
  versions <id> new [name] [--from <vid>]         duplicate a version (default: the active one)
  versions <id> use <vid>                         switch to a version
  versions <id> rename <vid> <name>               rename a version
  versions <id> rm <vid>                          delete a version (the only one: the project starts over empty)

output
  preview <id> [--wait]                           draft preview render
  render <id> [--wait]                            final render of the active version (<name>_<VID>_FINAL.mp4)
  still <id> <t>                                  one finished frame at edit time t -> PNG path
  export <id> <preset> [k=v ...] [--wait]         reels-1080 reels-4k youtube-1080 youtube-4k square-1080
                                                  master-prores web-small audio-wav audio-mp3
  presets                                         export presets
  job <jobId> [--wait] | cancel <jobId>           job status / cancel

<id> may also be a video or .studio path. Environment: REEL_URL (default http://127.0.0.1:${DEFAULT_PORT}), REEL_TOKEN.
`;

interface Opts {
  url: string;
  token?: string;
  json: boolean;
  wait: boolean;
  flags: Map<string, string | true>;
  args: string[];
}

class CliError extends Error {}

function parse(argv: string[]): Opts {
  const flags = new Map<string, string | true>();
  const args: string[] = [];
  const valued = new Set(['url', 'token', 'set', 'port', 'host', 'roots', 'from']);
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
  return { url, token, json: flags.has('json'), wait: flags.has('wait'), flags, args };
}

async function api<T = unknown>(o: Opts, method: string, p: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(o.url + p, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new CliError(`the Reel Studio server is not running at ${o.url} - start it with: reel serve`);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const details = data?.details ? '\n' + JSON.stringify(data.details, null, 1) : '';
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
  if (/^[a-z0-9-]+$/.test(idOrPath) && !existsSync(idOrPath)) return idOrPath;
  const r = await api<{ id: string }>(o, 'POST', '/api/projects', { source: path.resolve(idOrPath) });
  return r.id;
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

const NL = '\n';
const fmt = (t: unknown) => (typeof t === 'number' ? t.toFixed(2) : String(t));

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
      return runStdio({ url: o.url, token: o.token, standalone: o.flags.has('standalone') });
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
      const r = await api<{ clip: { id: string; start: number; end: number }; warnings: string[] }>(o, 'POST', `/api/projects/${id}/clips`, {
        fx,
        start: num(start!, 'start'),
        ...(hasEnd ? { end: num(maybeEnd!, 'end') } : {}),
        ...(track ? { track } : {}),
        params,
      });
      return print(o, r, () => `${r.clip.id}  ${fx} ${fmt(r.clip.start)}-${fmt(r.clip.end)}` + r.warnings.map((w) => `\n  warning: ${w}`).join(''));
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
        else params[k] = v === '' ? null : v;
      }
      const r = await api<{ clip: Record<string, unknown> }>(o, 'PATCH', `/api/projects/${id}/clips/${clip}`, { ...patch, params });
      return print(o, r, () => JSON.stringify(r.clip));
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
      const cat = await api<{ effects: { name: string; category: string; track: string; desc: string }[] }>(o, 'GET', '/api/catalog');
      const filter = o.args[1];
      const list = filter ? cat.effects.filter((e) => e.category === filter || e.track === filter) : cat.effects;
      return print(o, filter ? list : cat, () => list.map((e) => `${e.name.padEnd(24)} ${e.category.padEnd(11)} ${e.desc}`).join('\n'));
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
        return print(o, item, () => `created version ${item.id} (${item.name}) - switch with: reel versions ${id} use ${item.id}`);
      }
      if (sub === 'use') {
        if (!a1) throw new CliError('usage: reel versions <id> use <vid>');
        const r = await api<{ active: string; rev: number | null }>(o, 'POST', `/api/projects/${id}/versions/${a1}/activate`);
        return print(o, r, () => `active version: ${r.active} (rev ${r.rev})`);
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
    default:
      throw new CliError(`unknown command "${cmd}" (reel help)`);
  }
}

export async function run(argv = process.argv.slice(2)) {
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
