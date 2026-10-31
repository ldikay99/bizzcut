// Listening (docs/AI.md "Listening"): a connected model cannot hear, so the engine (studio/listen.py, model-free
// measurements) turns sound into evidence - a sound described in words, a description matched, the best moments of a
// recording, an A/B, the listening timeline of the edit and its sound check with prioritised fixes.
// Project-scoped like every tool: a source is the edit itself, a file of the project's assets, one of its exports or
// a version's final render, or its own source video - never a path outside the project, never another project.
// Runs as a job (the engine's own lane), so it is queued, cancellable and never in front of cuts or exports.
// Answers carry results and task guidance only: no server paths, no engine source.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError, type JobInfo, type ProjectRef } from '../types.js';
import { isInside, slashPath, statOrNull, writeJsonAtomic } from '../util/fsx.js';
import { AUDIO_EXT, VIDEO_EXT } from './formats.js';
import { projectFile } from './mediaEdits.js';
import { exportsDir, FILES } from './projects.js';
import type { Actor } from './scope.js';
import type { Studio } from './studio.js';
import type { JobContext } from './jobs.js';

/** A sound to listen to. Exactly one of: edit (the edit itself, as the export mixes it), asset (a file of the
 *  project), export (an export's file name, list_downloads), final (a version id: its final render), source (true:
 *  the project's own source video). start / end (seconds of that file / of the edit) narrow it. */
export interface ListenSource {
  edit?: boolean;
  asset?: string;
  export?: string;
  final?: string;
  source?: boolean;
  start?: number;
  end?: number;
}

export const LISTEN_COMMANDS = ['describe', 'match', 'find', 'compare', 'timeline', 'check'] as const;
export type ListenCommand = (typeof LISTEN_COMMANDS)[number];

const MAX_SPAN = 1800;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function oneSource(s: ListenSource | undefined, where: string, allowEdit: boolean): void {
  const given = (['edit', 'asset', 'export', 'final', 'source'] as const).filter((k) => s?.[k] !== undefined && s?.[k] !== false && s?.[k] !== '');
  if (given.length !== 1) {
    throw new HttpError(
      400,
      `${where}: give exactly one of ${allowEdit ? 'edit: true (the edit itself, mixed as the export mixes it), ' : ''}asset (a file of the project, list_assets), ` +
        'export (an export file name, list_downloads), final (a version id: its final render) or source: true (the project\'s original video)',
    );
  }
  if (given[0] === 'edit' && !allowEdit) throw new HttpError(400, `${where}: the edit itself can be read by listen_timeline and check_sound; here give a file (asset, export, final or source)`);
  const { start, end } = s ?? {};
  for (const [k, v] of [['start', start], ['end', end]] as const) {
    if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) throw new HttpError(400, `${where}.${k}: seconds, 0 or more`);
  }
  if (start !== undefined && end !== undefined && end <= start) throw new HttpError(400, `${where}: end (${end}) must be after start (${start})`);
  if (start !== undefined && end !== undefined && end - start > MAX_SPAN) throw new HttpError(400, `${where}: at most ${MAX_SPAN} s per call`);
}

export class ListenService {
  constructor(private studio: Studio) {}

  /** The file of a source, inside this project only (404 / 403 for anything else). null = the edit itself. */
  async resolve(ref: ProjectRef, s: ListenSource, where = 'source', allowEdit = true): Promise<{ file: string | null; label: string }> {
    oneSource(s, where, allowEdit);
    if (s.edit) return { file: null, label: 'the edit' };
    let file: string;
    if (s.asset !== undefined) {
      file = await projectFile(this.studio, ref, String(s.asset));
    } else if (s.export !== undefined) {
      const name = String(s.export);
      if (!name || name !== path.basename(name) || name.includes('..')) throw new HttpError(400, `${where}.export: the export's file name as list_downloads shows it (no folders)`);
      const dir = exportsDir(ref);
      file = path.join(dir, name);
      if (!isInside(dir, file) || !(await statOrNull(file))?.isFile()) {
        const have = (await fs.readdir(dir).catch(() => [] as string[])).filter((n) => !/\.part\.\w+$/i.test(n));
        throw new HttpError(404, `no export "${name}" in this project${have.length ? ` (its exports: ${have.slice(0, 12).join(', ')})` : ': export first (export {id, preset})'}`);
      }
    } else if (s.final !== undefined) {
      file = await this.studio.projects.finalFile(ref, String(s.final)).catch(() => '');
      if (!file || !(await statOrNull(file))?.isFile()) throw new HttpError(404, `version "${s.final}" has no final render yet: render it first (render {id, version}) or listen to the edit (edit: true)`);
    } else {
      if (!ref.source || !(await statOrNull(ref.source))?.isFile()) throw new HttpError(404, 'this project has no source video file to listen to');
      file = ref.source;
    }
    const ext = path.extname(file).toLowerCase();
    if (!AUDIO_EXT.includes(ext) && !VIDEO_EXT.includes(ext)) throw new HttpError(415, `${path.basename(file)}: listen to a sound or a video file (${[...AUDIO_EXT, ...VIDEO_EXT].join(' ')})`);
    return { file, label: path.basename(file) };
  }

  /** Run one listening command as a job; resolves to the engine's result (no server paths in it). */
  async run(actor: Actor, id: string, cmd: ListenCommand, input: Record<string, unknown>, opts: { sheet?: boolean } = {}): Promise<{ job: JobInfo; done: Promise<Record<string, unknown>> }> {
    const ref = await this.studio.projects.resolve(id);
    await this.studio.scenes.gate(actor, `listen_${cmd}`, ref.id);
    const version = (await this.studio.projects.target(ref)).id;
    // validate and resolve every source before the job starts: a bad request is a 4xx now, not a failed job later
    const srcs: { file: string | null; label: string; s: ListenSource }[] = [];
    if (cmd === 'compare') {
      for (const k of ['a', 'b'] as const) srcs.push({ ...(await this.resolve(ref, input[k] as ListenSource, k, false)), s: input[k] as ListenSource });
    } else {
      const s = (input.source ?? { edit: true }) as ListenSource;
      srcs.push({ ...(await this.resolve(ref, s, 'source', cmd === 'timeline' || cmd === 'check')), s });
    }
    let like: { file: string | null; label: string; s: ListenSource } | null = null;
    if (cmd === 'find') {
      if (!input.query && !input.like) throw new HttpError(400, 'give query (a plain description: "a single soft key press") or like (a file of the project to find moments like it)');
      if (input.like) like = { ...(await this.resolve(ref, input.like as ListenSource, 'like', false)), s: input.like as ListenSource };
    }
    if (cmd === 'match' && !(typeof input.query === 'string' && input.query.trim())) throw new HttpError(400, 'query: a plain description of the sound ("a soft wooden knock", "a bright short whoosh")');
    const needsEdit = srcs.some((x) => x.file === null) || cmd === 'check' || cmd === 'timeline';
    const cut = needsEdit ? await this.studio.requireCut(ref) : null;
    const job = this.studio.jobs.submit({
      kind: 'listen',
      project: ref.id,
      version,
      run: (ctx) => this.job(ref, version, cmd, srcs, like, input, cut, opts.sheet === true, ctx),
    });
    return { job, done: this.studio.jobs.wait(job.id).then((j) => {
      if (j.state !== 'done') throw new HttpError(j.state === 'cancelled' ? 409 : 500, `listening ${j.state}: ${j.error ?? ''}`.trim());
      return j.result as Record<string, unknown>;
    }) };
  }

  private async job(
    ref: ProjectRef, version: string, cmd: ListenCommand, srcs: { file: string | null; label: string; s: ListenSource }[],
    like: { file: string | null; label: string; s: ListenSource } | null, input: Record<string, unknown>, cut: string | null, sheet: boolean, ctx: JobContext,
  ) {
    const tag = ctx.job.id;
    const tmp: string[] = [];
    const args: string[] = [cmd];
    const num = (flag: string, v: unknown) => {
      if (typeof v === 'number' && Number.isFinite(v)) args.push(flag, String(v));
    };
    try {
      if (cmd === 'compare') {
        args.push(srcs[0]!.file!, srcs[1]!.file!);
        num('--a-start', srcs[0]!.s.start); num('--a-end', srcs[0]!.s.end); num('--b-start', srcs[1]!.s.start); num('--b-end', srcs[1]!.s.end);
      } else {
        const s = srcs[0]!;
        if (s.file) args.push(s.file);
        else args.push('--edit');
        num('--start', s.s.start); num('--end', s.s.end);
        args.push(`--label=${s.label}`);
      }
      // values never start with '-' (the engine's argument parser would read them as flags)
      const clean = (v: unknown, max: number) => String(v).replace(/^[\s-]+/, '').slice(0, max);
      if (typeof input.query === 'string' && clean(input.query, 300)) args.push(`--query=${clean(input.query, 300)}`);
      if (Array.isArray(input.alts) && input.alts.length) args.push('--alts', ...input.alts.slice(0, 8).map((a) => clean(a, 200)).filter(Boolean));
      if (cmd === 'find') {
        num('--top', input.top);
        if (like?.file) {
          args.push('--like', like.file); num('--like-start', like.s.start); num('--like-end', like.s.end);
        }
      }
      if (cut && (cmd === 'timeline' || cmd === 'check')) {
        const plan = await this.studio.writeRenderPlan(ref, `listen.${tag}`, version);
        tmp.push(plan);
        args.push('--cut', cut, '--plan', plan);
        const { words } = await this.studio.projects.readWords(ref);
        if (words.length) {
          const wf = path.join(ref.dir, 'renders', `.listen.${tag}.words.json`);
          await writeJsonAtomic(wf, words);
          tmp.push(wf);
          args.push('--words', wf);
        }
      }
      let sheetRel: string | null = null;
      if (sheet && (cmd === 'timeline' || cmd === 'check')) {
        sheetRel = `renders/listen_${version}_${cmd}.png`;
        await fs.mkdir(path.join(ref.dir, 'renders'), { recursive: true });
        args.push('--sheet', path.join(ref.dir, sheetRel));
      }
      ctx.progress({ stage: 'listen', msg: cmd === 'check' || cmd === 'timeline' ? 'listening to the edit' : 'listening', fraction: 0 });
      const r = await this.studio.engine.run('listen', args, { signal: ctx.signal, onEvent: (e) => ctx.engineEvent(e) });
      if (!r.ok) throw new HttpError(400, r.error ?? 'listening failed');
      const out: Record<string, unknown> = { ...r.result };
      delete out.ok;
      if (sheetRel) {
        const st = await statOrNull(path.join(ref.dir, sheetRel));
        if (st) {
          out.sheet = { file: slashPath(path.join(ref.dir, sheetRel)), url: `/media/${encodeURIComponent(ref.id)}/${sheetRel}?v=${Math.round(st.mtimeMs)}` };
        } else delete out.sheet;
      }
      return out;
    } finally {
      for (const f of tmp) await fs.rm(f, { force: true }).catch(() => undefined);
    }
  }
}

/** Seconds as m:ss.ss for short texts. */
export function fmtT(t: number): string {
  const s = Math.max(0, t);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
}

export { r3 };
