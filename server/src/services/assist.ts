// What an editing client (a connected model, a script, the reel CLI) needs besides the plain plan endpoints: validated
// batch edits in one undo step, a check of the whole edit, the cut points / shots / free space of the timeline, finding
// a phrase in the transcript, raw video frames to look at, and adding an image or clip to the project's assets.
// Everything goes through the same service paths as the editor (ProjectStore.updatePlan: lock, history, versions, events).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Catalog, Clip, EffectSpec, Plan, ProjectRef } from '../types.js';
import { HttpError } from '../types.js';
import { newClipId } from '../util/ids.js';
import { slashPath, statOrNull } from '../util/fsx.js';
import { ASSET_EXT, AUDIO_EXT, formatList, IMAGE_EXT, VIDEO_EXT } from './formats.js';
import {
  applyPreset,
  checkClip,
  didYouMean,
  findSpec,
  moveClipTo,
  num,
  overlapWarnings,
  presetsOf,
  specIndex,
  swapEffect,
  timeKeys,
  words as foldWords,
  type CheckContext,
  type CheckOptions,
  type Problem,
} from './fxcheck.js';
import { checkPlan, CLIP_KEYS, invalidPlanMessage, isEnabled, isUiKey, roundTime } from './plan.js';
import { KINDS, addRow, deleteRow, groupRows, isKind, kindOf as rowKind, moveRow, planRows, renameRow, rowById, rowsView, setRowFlags } from './rows.js';
import { FILES, sourceToEdit } from './projects.js';
import type { Studio } from './studio.js';
import { makeThumb } from './thumbs.js';
import { safeName, uniquePath } from './uploads.js';
import { fetchPublic } from './netguard.js';
import { ISSUE_HINT, ISSUE_TEXT, PUSH_FX, clipIssue, readFaceTrack } from './pushframe.js';
import { assetSource, DEFAULT_OWNER, OWNER_ACTOR, type Actor } from './scope.js';
import { withUserPresets } from './userPresets.js';
import { brandEditOps } from './brand.js';

// ---------------------------------------------------------------------------------------------------------------
// edits
// ---------------------------------------------------------------------------------------------------------------

type Params = Record<string, unknown>;
export type EditOp =
  | { op: 'add'; fx: string; start: number; end?: number; track?: string; _label?: string; enabled?: boolean | string; params?: Params; ref?: string }
  | { op: 'update'; clipId: string; fx?: string; start?: number; end?: number; track?: string; _label?: string | null; enabled?: boolean | string; params?: Params }
  | { op: 'move'; clipId: string; start: number; end?: number }
  | { op: 'remove'; clipId: string }
  | { op: 'swap'; clipId: string; fx: string; preset?: string; params?: Params }
  | { op: 'preset'; clipId: string; preset: string }
  | { op: 'add_row'; kind: string; name?: string; position?: 'top' | 'bottom'; ref?: string }
  | { op: 'update_row'; row: string; name?: string; to?: number | 'top' | 'bottom' | 'up' | 'down'; hidden?: boolean; lock?: boolean; mute?: boolean; solo?: boolean; gain_db?: number }
  | { op: 'remove_row'; row: string; delete_clips?: boolean };

export const OP_TYPES = ['add', 'update', 'move', 'remove', 'swap', 'preset', 'add_row', 'update_row', 'remove_row'] as const;
/** kinds rows can be added for (a cut has one transition: one transitions row) */
export const ROW_ADD_KINDS = (Object.keys(KINDS) as (keyof typeof KINDS)[]).filter((k) => KINDS[k].multi);

export interface EditOptions extends CheckOptions {
  /** check everything, save nothing */
  dry_run?: boolean;
  /** history line (default: what changed) */
  summary?: string;
  base_rev?: number | null;
  /** media references the caller may not use (scope.ts: a connected model stays inside its project) */
  media?: (plan: Plan, touched: string[]) => (Problem & { clipId?: string })[];
}

export interface EditProblem extends Problem {
  /** index of the op in the batch */
  op: number;
  clipId?: string;
}

interface EditResult {
  op: number;
  action: string;
  /** '' for row ops */
  clipId: string;
  /** row ops: the row id */
  row?: string;
  fx?: string;
  start?: number;
  end?: number;
}

/** Duration, cut points and folder of a project: what clip checks compare against. */
export async function checkContext(studio: Studio, ref: ProjectRef, catalog?: Catalog | null): Promise<CheckContext> {
  const tl = await studio.projects.readTimeline(ref);
  const a = tl ? null : await studio.projects.readAnalysis(ref);
  const cat = catalog === undefined ? await studio.catalog.get().catch(() => null) : catalog;
  return {
    // the project's user presets work like catalog presets in preset / swap ops (userPresets.ts)
    catalog: cat ? await withUserPresets(cat, ref, DEFAULT_OWNER) : cat,
    duration: tl?.duration ?? (typeof a?.duration_after === 'number' ? a.duration_after : null),
    cuts: (tl?.cuts ?? []).map((c) => Math.round(c * 1000) / 1000),
    dir: ref.dir,
    source: ref.source,
  };
}

const paramsIn = (p: unknown): Params => (p && typeof p === 'object' && !Array.isArray(p) ? (p as Params) : {});

function findPreset(spec: EffectSpec | undefined, want: string): { preset?: ReturnType<typeof presetsOf>[number]; problem?: Problem } {
  const list = presetsOf(spec);
  const w = want.trim().toLowerCase();
  const p = list.find((x) => x.id === want) ?? list.find((x) => x.id.toLowerCase() === w || x.label.toLowerCase() === w);
  if (p) return { preset: p };
  if (!list.length) return { problem: { path: 'preset', msg: `${spec?.name ?? 'this effect'} has no style presets`, hint: 'set its params directly (describe_effect lists them)' } };
  return { problem: { path: 'preset', msg: `unknown preset "${want}" for ${spec!.name}${(() => { const m = didYouMean(want, list.map((x) => x.id)); return m.length ? ` - did you mean ${m.map((x) => `"${x}"`).join(' or ')}?` : ''; })()}`, hint: 'list_presets gives the ids' } };
}

/**
 * Apply a batch of ops to a plan copy, checking every clip it touches. Returns the new plan, what each op did and
 * every problem (errors keep the plan from being saved).
 */
export function runOps(base: Plan, ops: EditOp[], ctx: CheckContext, opts: CheckOptions = {}) {
  const plan: Plan = { ...base, effects: base.effects.map((c) => ({ ...c })) };
  const errors: EditProblem[] = [];
  const warnings: EditProblem[] = [];
  const results: EditResult[] = [];
  const refs = new Map<string, string>();
  const touched = new Set<string>();
  const taken = new Set(plan.effects.map((c) => c.id));
  const idx = specIndex(ctx.catalog);
  const resolveId = (id: string) => refs.get(id) ?? id;
  /** refs of rows added earlier in the batch (add_row ref) */
  const rowRefs = new Map<string, string>();
  const resolveRow = (r: string) => rowRefs.get(r) ?? r;
  /** a row change: the batch works on one plan object (the clip checks read it) */
  const setPlan = (next: Plan) => {
    if (next === plan) return;
    if (next.tracks) plan.tracks = next.tracks;
    else delete plan.tracks;
    if (next.effects !== plan.effects) {
      const keep = new Set(next.effects.map((c) => c.id));
      for (const id of [...touched]) if (!keep.has(id)) touched.delete(id);
      plan.effects = next.effects;
    }
  };

  ops.forEach((raw, i) => {
    const op = raw as EditOp & Record<string, unknown>;
    const tag = (list: EditProblem[], ps: Problem[], clipId?: string) => list.push(...ps.map((p) => ({ op: i, ...(clipId ? { clipId } : {}), ...p })));
    if (!op || typeof op !== 'object' || !OP_TYPES.includes(op.op as never)) {
      errors.push({ op: i, path: 'op', msg: `op must be one of ${OP_TYPES.join(', ')}, got ${JSON.stringify(op?.op)}` });
      return;
    }
    const at = (clipId: string): number | null => {
      const k = plan.effects.findIndex((c) => c.id === resolveId(clipId));
      if (k >= 0) return k;
      const near = didYouMean(String(clipId), plan.effects.map((c) => c.id));
      errors.push({ op: i, clipId, path: 'clipId', msg: `clip ${clipId} not found${near.length ? ` - did you mean ${near.join(' or ')}?` : ''}`, hint: 'get_plan lists every clip id' });
      return null;
    };
    // `changed`: the fields this op set; problems elsewhere on an existing clip (older params) are only warnings
    const check = (clip: Clip, k: number | null, changed?: Iterable<string>) => {
      const r = checkClip(clip, { ...ctx, plan }, opts);
      if (changed) {
        const set = new Set(changed);
        if (set.has('start') || set.has('end') || set.has('fx')) set.add('at');
        const mine = (p: Problem) => set.has(p.path.replace(/^params\./, '').split('.')[0]!);
        r.warnings.push(...r.errors.filter((p) => !mine(p)).map((p) => ({ ...p, msg: `${p.msg} (already in the clip)` })));
        r.errors = r.errors.filter(mine);
      }
      tag(errors, r.errors, clip.id);
      tag(warnings, r.warnings, clip.id);
      if (k === null) plan.effects.push(r.clip);
      else plan.effects[k] = r.clip;
      touched.add(r.clip.id);
      return r.clip;
    };
    const rowAt = (row: unknown): string | null => {
      const id = typeof row === 'string' ? resolveRow(row) : '';
      if (id && rowById(plan, id)) return id;
      const known = planRows(plan).map((r) => r.id);
      const near = didYouMean(String(row ?? ''), known);
      errors.push({ op: i, path: 'row', msg: `row ${JSON.stringify(row)} not found${near.length ? ` - did you mean ${near.join(' or ')}?` : ''}`, hint: `rows: ${known.join(', ')} (list_rows)` });
      return null;
    };
    /** the row a clip op asks for: a ref of a row added in this batch, or "new" = a new row of the effect's kind on top */
    const trackFor = (track: string, fx: string): string => {
      if (track !== 'new') return resolveRow(track);
      const kind = idx.get(fx)?.track;
      if (!isKind(kind) || !KINDS[kind].multi) {
        errors.push({ op: i, path: 'track', msg: `track "new": ${fx} has no row kind that takes added rows`, hint: 'leave track out (its row is used)' });
        return track;
      }
      const r = addRow(plan, kind);
      setPlan(r.plan);
      results.push({ op: i, action: `added row ${r.id}`, clipId: '', row: r.id });
      return r.id;
    };
    const setParams = (c: Clip, ps: Params) => {
      for (const [k, v] of Object.entries(ps)) {
        if (CLIP_KEYS.has(k)) {
          errors.push({ op: i, clipId: c.id, path: `params.${k}`, msg: `"${k}" is a clip field, not a param: give it at the top level of the op` });
          continue;
        }
        if (v === null) delete c[k];
        else c[k] = v;
      }
    };

    switch (op.op) {
      case 'add': {
        const { spec, problem } = typeof op.fx === 'string' ? findSpec(ctx.catalog, op.fx) : { spec: undefined, problem: undefined };
        const isTr = !!spec && (spec.category === 'transition' || spec.track === 'transitions');
        // a transition given only its cut time (`at`, no times) is centred on it
        const cutAt = isTr && op.end === undefined ? num(paramsIn(op.params).at) : undefined;
        if (typeof op.fx !== 'string' || (num(op.start) === undefined && cutAt === undefined)) {
          errors.push({ op: i, path: typeof op.fx !== 'string' ? 'fx' : 'start', msg: 'add needs fx (effect name) and start (seconds, edit time); a transition may give params.at (the cut) instead' });
          return;
        }
        if (problem && ctx.catalog?.effects.length) {
          errors.push({ op: i, ...problem });
          return;
        }
        const id = newClipId(taken);
        taken.add(id);
        const len = spec?.default_duration ?? 3;
        const start = cutAt !== undefined ? roundTime(Math.max(0, cutAt - len / 2)) : roundTime(num(op.start)!);
        const end = num(op.end) !== undefined ? roundTime(num(op.end)!) : roundTime(start + len);
        const clip = { id, fx: spec?.name ?? op.fx, start, end } as Clip;
        if (op.track) clip.track = trackFor(op.track, clip.fx);
        if (op.enabled !== undefined) clip.enabled = op.enabled as boolean;
        if (op._label !== undefined) clip._label = op._label;
        setParams(clip, paramsIn(op.params));
        // captions read the project's corrected words (as the editor fills them): without it the engine draws nothing
        if (clip.fx === 'captions' && !clip.words && ctx.dir) clip.words = slashPath(path.join(ctx.dir, FILES.words));
        const c = check(clip, null);
        if (typeof op.ref === 'string' && op.ref) refs.set(op.ref, c.id);
        results.push({ op: i, action: 'added', clipId: c.id, fx: c.fx, start: c.start, end: c.end });
        return;
      }
      case 'update': {
        const k = at(op.clipId);
        if (k === null) return;
        let c: Clip = { ...plan.effects[k]! };
        if (op.fx !== undefined && op.fx !== c.fx) {
          const to = findSpec(ctx.catalog, op.fx);
          if (to.problem && ctx.catalog?.effects.length) {
            errors.push({ op: i, clipId: c.id, ...to.problem });
            return;
          }
          c = to.spec ? swapEffect(c, idx.get(c.fx), to.spec, plan) : { ...c, fx: op.fx };
        }
        if (op.start !== undefined) c.start = roundTime(Number(op.start));
        if (op.end !== undefined) c.end = roundTime(Number(op.end));
        if (op.track !== undefined) c.track = trackFor(op.track, c.fx);
        if (op.enabled !== undefined) c.enabled = op.enabled as boolean;
        if (op._label === null) delete c._label;
        else if (op._label !== undefined) c._label = op._label;
        setParams(c, paramsIn(op.params));
        const changed = [...Object.keys(paramsIn(op.params)), ...(['fx', 'start', 'end', 'track', 'enabled', '_label'] as const).filter((f) => op[f] !== undefined)];
        c = check(c, k, op.fx !== undefined && op.fx !== plan.effects[k]!.fx ? undefined : changed);
        results.push({ op: i, action: 'updated', clipId: c.id, fx: c.fx, start: c.start, end: c.end });
        return;
      }
      case 'move': {
        const k = at(op.clipId);
        if (k === null) return;
        if (num(op.start) === undefined) {
          errors.push({ op: i, clipId: op.clipId, path: 'start', msg: 'move needs start (seconds, edit time)' });
          return;
        }
        const old = plan.effects[k]!;
        const c = check(moveClipTo(old, num(op.start)!, num(op.end), idx.get(old.fx)), k, ['start', 'end', ...timeKeys(idx.get(old.fx))]);
        results.push({ op: i, action: 'moved', clipId: c.id, fx: c.fx, start: c.start, end: c.end });
        return;
      }
      case 'remove': {
        const k = at(op.clipId);
        if (k === null) return;
        const [c] = plan.effects.splice(k, 1);
        touched.delete(c!.id);
        results.push({ op: i, action: 'removed', clipId: c!.id, fx: c!.fx });
        return;
      }
      case 'swap': {
        const k = at(op.clipId);
        if (k === null) return;
        const old = plan.effects[k]!;
        const to = findSpec(ctx.catalog, String(op.fx ?? ''));
        if (!to.spec) {
          errors.push({ op: i, clipId: old.id, ...(to.problem ?? { path: 'fx', msg: 'swap needs fx' }) });
          return;
        }
        let c = to.spec.name === old.fx ? { ...old } : swapEffect(old, idx.get(old.fx), to.spec, plan); // the same effect: only preset / params apply
        if (op.preset) {
          const pr = findPreset(to.spec, op.preset);
          if (pr.problem) errors.push({ op: i, clipId: old.id, ...pr.problem });
          else c = applyPreset(c, pr.preset!, to.spec);
        }
        setParams(c, paramsIn(op.params));
        c = check(c, k);
        results.push({ op: i, action: `swapped ${old.fx} -> ${c.fx}`, clipId: c.id, fx: c.fx, start: c.start, end: c.end });
        return;
      }
      case 'preset': {
        const k = at(op.clipId);
        if (k === null) return;
        const old = plan.effects[k]!;
        const spec = idx.get(old.fx);
        const pr = findPreset(spec, String(op.preset ?? ''));
        if (pr.problem) {
          errors.push({ op: i, clipId: old.id, ...pr.problem });
          return;
        }
        const c = check(applyPreset(old, pr.preset!, spec), k, Object.keys(pr.preset!.params));
        results.push({ op: i, action: `preset ${pr.preset!.id}`, clipId: c.id, fx: c.fx });
        return;
      }
      case 'add_row': {
        const kind = op.kind;
        if (!isKind(kind) || !KINDS[kind].multi) {
          const near = didYouMean(String(kind ?? ''), ROW_ADD_KINDS);
          errors.push({ op: i, path: 'kind', msg: `add_row kind ${JSON.stringify(kind)} is not one of ${ROW_ADD_KINDS.join(', ')}${near.length ? ` - did you mean ${near.join(' or ')}?` : ''}`, hint: 'transitions have one row (one transition per cut)' });
          return;
        }
        if (op.position !== undefined && op.position !== 'top' && op.position !== 'bottom') {
          errors.push({ op: i, path: 'position', msg: 'position must be "top" (default: draws over its group) or "bottom"' });
          return;
        }
        const r = addRow(plan, kind, { name: typeof op.name === 'string' ? op.name : undefined, position: op.position });
        setPlan(r.plan);
        if (typeof op.ref === 'string' && op.ref) rowRefs.set(op.ref, r.id);
        results.push({ op: i, action: `added row ${r.id}`, clipId: '', row: r.id });
        return;
      }
      case 'update_row': {
        const id = rowAt(op.row);
        if (!id) return;
        const done: string[] = [];
        if (op.name !== undefined) {
          if (typeof op.name !== 'string') {
            errors.push({ op: i, path: 'name', msg: 'name must be a string ("" = the default name)' });
            return;
          }
          setPlan(renameRow(plan, id, op.name));
          done.push(`renamed "${rowById(plan, id)!.name}"`);
        }
        const flags: Record<string, boolean | number> = {};
        for (const k of ['hidden', 'lock', 'mute', 'solo'] as const) {
          if (op[k] === undefined) continue;
          if (typeof op[k] !== 'boolean') errors.push({ op: i, path: k, msg: `${k} must be true or false` });
          else flags[k] = op[k] as boolean;
        }
        if (op.gain_db !== undefined) {
          if (num(op.gain_db) === undefined) errors.push({ op: i, path: 'gain_db', msg: 'gain_db must be a number (dB)' });
          else flags.gain_db = num(op.gain_db)!;
        }
        if (Object.keys(flags).length) {
          setPlan(setRowFlags(plan, id, flags));
          done.push(Object.entries(flags).map(([k, v]) => `${k} ${v}`).join(', '));
        }
        if (op.to !== undefined) {
          const rows = groupRows(plan, rowById(plan, id)!.group);
          const at = rows.findIndex((r) => r.id === id);
          const to = op.to === 'top' ? 0 : op.to === 'bottom' ? rows.length - 1 : op.to === 'up' ? at - 1 : op.to === 'down' ? at + 1 : num(op.to);
          if (to === undefined || !Number.isInteger(to)) {
            errors.push({ op: i, path: 'to', msg: 'to must be "top", "bottom", "up", "down" or a position in the row\'s group (0 = top)' });
            return;
          }
          setPlan(moveRow(plan, id, to));
          done.push(`moved to position ${Math.max(0, Math.min(rows.length - 1, to))} of ${rows.length} in its group`);
        }
        results.push({ op: i, action: `updated row ${id}${done.length ? `: ${done.join('; ')}` : ''}`, clipId: '', row: id });
        return;
      }
      case 'remove_row': {
        const id = rowAt(op.row);
        if (!id) return;
        if (rowKind(id) === id) {
          errors.push({ op: i, path: 'row', msg: `${id} is an original row: it stays (rename or hide it instead)` });
          return;
        }
        const n = plan.effects.filter((c) => c.track === id).length;
        if (n && op.delete_clips !== true) {
          errors.push({ op: i, path: 'row', msg: `row ${id} has ${n} clip${n === 1 ? '' : 's'}`, hint: 'pass delete_clips: true to delete them with the row, or move them to another row first (update track)' });
          return;
        }
        setPlan(deleteRow(plan, id));
        results.push({ op: i, action: `removed row ${id}${n ? ` and its ${n} clip${n === 1 ? '' : 's'}` : ''}`, clipId: '', row: id });
      }
    }
  });

  // stacking: checked once on the final plan, for the clips this batch touched
  for (const id of touched) {
    const c = plan.effects.find((x) => x.id === id);
    if (c) warnings.push(...overlapWarnings(c, plan, ctx.catalog).map((p) => ({ op: results.find((r) => r.clipId === id)?.op ?? -1, clipId: id, ...p })));
  }
  return { plan, results, errors, warnings, touched: [...touched] };
}

const line = (p: EditProblem) => `op ${p.op}${p.clipId ? ` (${p.clipId})` : ''} ${p.path}: ${p.msg}${p.hint ? ` -> ${p.hint}` : ''}`;

/** One validated batch = one saved revision = one undo step. All or nothing: any error saves nothing. */
export async function applyEdits(studio: Studio, id: string, ops: EditOp[], opts: EditOptions = {}) {
  if (!Array.isArray(ops) || !ops.length) throw new HttpError(400, 'ops must be a non-empty array of edits ({op: "add" | "update" | "move" | "remove" | "swap" | "preset", ...})');
  if (ops.length > 500) throw new HttpError(400, 'at most 500 ops per batch');
  const ref = await studio.projects.resolve(id);
  // captions and text clips added here take the brand kit's fonts and colours where the op leaves them unset
  const branded = await brandEditOps(studio, ref, ops);
  ops = branded.ops;
  const brandDefaults = branded.applied.length ? branded.applied : undefined;
  const ctx = await checkContext(studio, ref);
  const fail = (errors: EditProblem[], warnings: EditProblem[]) =>
    new HttpError(400, `${errors.length} problem${errors.length === 1 ? '' : 's'}, nothing was saved:\n${errors.map(line).join('\n')}`, { errors, warnings });
  const scoped = (r: ReturnType<typeof runOps>) => {
    for (const p of opts.media?.(r.plan, r.touched) ?? []) r.errors.push({ op: r.results.find((x) => x.clipId === p.clipId)?.op ?? -1, ...p });
    return r;
  };
  if (opts.dry_run) {
    const r = scoped(runOps(await studio.projects.readPlan(ref), ops, ctx, opts));
    return { ok: r.errors.length === 0, dry_run: true, results: r.results, errors: r.errors, warnings: r.warnings, clips: r.plan.effects.filter((c) => r.touched.includes(c.id)), brand_defaults: brandDefaults };
  }
  let out: ReturnType<typeof runOps> | null = null;
  const saved = await studio.projects.updatePlan(
    ref,
    (plan) => {
      out = scoped(runOps(plan, ops, ctx, opts));
      if (out.errors.length) throw fail(out.errors, out.warnings);
      return out.plan;
    },
    opts.summary || undefined,
    opts.base_rev,
  );
  const r = out as unknown as ReturnType<typeof runOps>;
  return {
    ok: true,
    rev: saved.rev,
    results: r.results,
    warnings: [...r.warnings, ...saved.warnings.map((w) => ({ op: -1, path: w.path, msg: w.msg }))],
    clips: saved.plan.effects.filter((c) => r.touched.includes(c.id)),
    brand_defaults: brandDefaults,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// the whole edit
// ---------------------------------------------------------------------------------------------------------------

/** Every clip checked against the catalog and the editorial rules, plus what the edit is missing. */
export async function lintProject(studio: Studio, id: string) {
  const ref = await studio.projects.resolve(id);
  const ctx = await checkContext(studio, ref);
  const plan = await studio.projects.readPlan(ref);
  const idx = specIndex(ctx.catalog);
  const problems: (Problem & { clipId: string; fx: string })[] = [];
  const warnings: (Problem & { clipId: string; fx: string })[] = [];
  for (const c of plan.effects) {
    if (!isEnabled(c)) continue;
    const r = checkClip(c, { ...ctx, plan });
    problems.push(...r.errors.map((p) => ({ clipId: c.id, fx: c.fx, ...p })));
    warnings.push(...r.warnings.map((p) => ({ clipId: c.id, fx: c.fx, ...p })), ...overlapWarnings(c, plan, ctx.catalog).map((p) => ({ clipId: c.id, fx: c.fx, ...p })));
  }
  // push / split layouts: is the face still well framed in the space they leave? (the project's face track)
  const pushes = plan.effects.filter((c) => isEnabled(c) && PUSH_FX.has(c.fx));
  let framingChecked: boolean | null = null;
  if (pushes.length) {
    const track = await readFaceTrack(ref.dir).catch(() => null);
    framingChecked = !!track;
    if (track) {
      const fr = (plan as { framing?: { zoom?: number; x?: number; y?: number } }).framing ?? null;
      for (const c of pushes) {
        const it = clipIssue(c.fx, c as unknown as Record<string, unknown>, c.start, c.end, track, fr);
        if (it)
          warnings.push({
            clipId: c.id,
            fx: c.fx,
            path: 'params.frame_y',
            msg: `${ISSUE_TEXT[it.issue]} at ${it.from.toFixed(2)}-${it.to.toFixed(2)} s (face centre at ${Math.round(it.face_y * 100)} % of the height)`,
            hint: ISSUE_HINT[it.issue],
          });
      }
    }
  }
  const isTr = (c: Clip) => {
    const s = idx.get(c.fx);
    return isEnabled(c) && (s ? s.category === 'transition' || s.track === 'transitions' : rowKind(c.track) === 'transitions');
  };
  const trans = plan.effects.filter(isTr);
  const bare = ctx.cuts.filter((t) => !trans.some((c) => Math.abs((num(c.at) ?? (c.start + c.end) / 2) - t) <= 0.12));
  const suggestions: string[] = [];
  if (bare.length) suggestions.push(`${bare.length} of ${ctx.cuts.length} cuts have no transition (at ${bare.map((t) => t.toFixed(2)).join(', ')} s): put one on each, chosen by what the cut does`);
  const hook = plan.effects.filter((c) => isEnabled(c) && c.start < 6 && ['cards', 'text', 'social', 'data'].includes(idx.get(c.fx)?.category ?? ''));
  if ((ctx.duration ?? 0) > 8 && !hook.some((c) => ['cards'].includes(idx.get(c.fx)?.category ?? ''))) {
    suggestions.push('the hook (first 6 s) shows no examples: add refs (mode push, live 1) or orbit with "@t" frames of later shots');
  }
  if (framingChecked === false) suggestions.push('push / split layouts: the face framing could not be checked yet (no face track: open the project in the editor once, or render a still and look at it)');
  if (!plan.effects.some((c) => c.fx === 'captions' && isEnabled(c))) suggestions.push('no captions: add captions over talking stretches where nothing else is on screen');
  return {
    ok: problems.length === 0,
    clips: plan.effects.length,
    duration: ctx.duration,
    problems,
    warnings,
    cuts_without_transition: bare,
    suggestions,
    note: 'look at the frames too: still(t) at the middle of each new clip shows covered faces and unreadable text',
  };
}

// ---------------------------------------------------------------------------------------------------------------
// timeline
// ---------------------------------------------------------------------------------------------------------------

/** Cut points (with their transition), shots and sentences in edit time, what each lane is busy with, free stretches. */
export async function timelineInfo(studio: Studio, id: string) {
  const ref = await studio.projects.resolve(id);
  const [tl, analysis, plan, transcript, cat] = await Promise.all([
    studio.projects.readTimeline(ref),
    studio.projects.readAnalysis(ref),
    studio.projects.readPlan(ref),
    studio.getTranscript(id),
    studio.catalog.get().catch(() => null),
  ]);
  const idx = specIndex(cat);
  const duration = tl?.duration ?? null;
  const on = plan.effects.filter(isEnabled);
  const lane = (c: Clip) => String(c.track ?? idx.get(c.fx)?.track ?? 'overlay');
  const kind = (c: Clip) => rowKind(lane(c)) ?? lane(c);
  const cuts = (tl?.cuts ?? []).map((t) => {
    const tr = on.find((c) => kind(c) === 'transitions' && Math.abs((num(c.at) ?? (c.start + c.end) / 2) - t) <= 0.12);
    return { t: Math.round(t * 1000) / 1000, transition: tr ? { id: tr.id, fx: tr.fx } : null };
  });
  const shots: { start: number; end: number; text: string }[] = [];
  if (tl && Array.isArray(analysis?.shots)) {
    for (const s of analysis!.shots as { s: number; e: number; text?: string }[]) {
      const a = sourceToEdit(s.s, tl);
      const b = sourceToEdit(Math.max(s.s, s.e - 0.001), tl);
      if (a === null && b === null) continue;
      shots.push({ start: Math.round((a ?? 0) * 1000) / 1000, end: Math.round((b ?? duration ?? 0) * 1000) / 1000, text: s.text ?? '' });
    }
  }
  const lanes: Record<string, { id: string; fx: string; start: number; end: number }[]> = {};
  for (const c of on) (lanes[lane(c)] ??= []).push({ id: c.id, fx: c.fx, start: c.start, end: c.end });
  for (const l of Object.values(lanes)) l.sort((a, b) => a.start - b.start);
  // stretches with no graphic (overlay, text, captions): where a new graphic or captions can go
  const busy = on.filter((c) => ['overlay', 'text', 'captions'].includes(kind(c))).map((c) => [c.start, c.end] as const).sort((a, b) => a[0] - b[0]);
  const free: { start: number; end: number }[] = [];
  let t = 0;
  for (const [a, b] of busy) {
    if (a - t >= 1) free.push({ start: Math.round(t * 1000) / 1000, end: Math.round(a * 1000) / 1000 });
    t = Math.max(t, b);
  }
  if (duration !== null && duration - t >= 1) free.push({ start: Math.round(t * 1000) / 1000, end: duration });
  return {
    duration,
    fps: tl?.fps ?? null,
    cuts,
    shots,
    sentences: transcript.sentences,
    lanes,
    rows: rowsView(plan),
    free_for_graphics: free,
    note:
      'all times are seconds in edit time; a transition goes on a cut (at = cut.t, clip centred on it); lanes are keyed by row id; ' +
      'rows are listed top to bottom: inside a group a higher row draws on top',
  };
}

// ---------------------------------------------------------------------------------------------------------------
// transcript search
// ---------------------------------------------------------------------------------------------------------------

function similar(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  const m = Math.max(a.length, b.length);
  if (m < 4) return 0;
  let d = 0;
  // cheap edit distance for short words
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp;
    }
  }
  d = prev[b.length]!;
  return d <= Math.floor(m / 4) ? 1 - d / m : 0;
}

/** Where a phrase is said: edit-time start/end of each match (case, accents and punctuation ignored; near spellings count). */
export async function findPhrase(studio: Studio, id: string, query: string, max = 10) {
  const t = await studio.getTranscript(id);
  const q = foldWords(query);
  if (!q.length) throw new HttpError(400, 'give a word or phrase to find');
  const toks = t.words.map((w) => foldWords(w.w).join(''));
  const matches: { start: number; end: number; text: string; context: string; score: number; first_word: { w: string; s: number; e: number } }[] = [];
  for (let i = 0; i + q.length <= toks.length; i++) {
    let score = 0;
    for (let j = 0; j < q.length; j++) score += similar(q[j]!, toks[i + j]!);
    score /= q.length;
    if (score < 0.75) continue;
    const ws = t.words.slice(i, i + q.length);
    const ctx = t.words.slice(Math.max(0, i - 6), i + q.length + 6).map((w) => w.w.trim()).join(' ');
    matches.push({ start: ws[0]!.s, end: ws.at(-1)!.e, text: ws.map((w) => w.w.trim()).join(' '), context: ctx, score: Math.round(score * 100) / 100, first_word: { w: ws[0]!.w, s: ws[0]!.s, e: ws[0]!.e } });
  }
  matches.sort((a, b) => b.score - a.score || a.start - b.start);
  const top = matches.slice(0, max).sort((a, b) => a.start - b.start);
  return { query, words: t.words.length, matches: top, ...(top.length ? {} : { hint: 'not found: read get_transcript (the speech may use other words), or check the language' }) };
}

// ---------------------------------------------------------------------------------------------------------------
// frames and assets
// ---------------------------------------------------------------------------------------------------------------

/** Frames of the edited video (no effects) at edit times, as JPEG files; "@t" in a media param shows the same frame. */
export async function grabFrames(studio: Studio, id: string, times: number[], width = 360) {
  const ref = await studio.projects.resolve(id);
  const cut = path.join(ref.dir, FILES.cut);
  if (!(await statOrNull(cut))) throw new HttpError(409, 'this project has no cut yet (open the video or set the edl first)');
  if (!times.length || times.length > 8) throw new HttpError(400, 'give 1 to 8 times');
  const tl = await studio.projects.readTimeline(ref);
  const w = Math.max(64, Math.min(1080, Math.round(width / 2) * 2));
  const out: { t: number; ref: string; file: string; url: string }[] = [];
  for (const raw of times) {
    if (!Number.isFinite(raw) || raw < 0) throw new HttpError(400, `bad time ${raw}: seconds in edit time, >= 0`);
    if (tl && raw > tl.duration + 0.05) throw new HttpError(400, `${raw} s is after the end of the video (${tl.duration} s)`);
    const t = tl ? Math.min(raw, Math.max(0, tl.duration - 1 / (tl.fps || 30))) : raw;
    const rel = `renders/frames/frame_${t.toFixed(2)}_w${w}.jpg`;
    const file = path.join(ref.dir, rel);
    const cst = await statOrNull(cut);
    const fst = await statOrNull(file);
    if (!fst || (cst && fst.mtimeMs < cst.mtimeMs)) await makeThumb(cut, file, t, w);
    const st = await statOrNull(file);
    out.push({ t: Math.round(t * 1000) / 1000, ref: `@${Math.round(t * 100) / 100}`, file: slashPath(file), url: `/media/${ref.id}/${rel}?v=${Math.round(st?.mtimeMs ?? 0)}` });
  }
  return out;
}

const MAX_ASSET = 500 * 1024 ** 2;
/** base64 travels inside one request (REST bodies stop at 50 MB) */
export const MAX_ASSET_DATA = 40 * 1024 ** 2;
const kindOf = (ext: string) => (IMAGE_EXT.includes(ext) ? 'image' : VIDEO_EXT.includes(ext) ? 'video' : AUDIO_EXT.includes(ext) ? 'audio' : ext === '.cube' ? 'lut' : 'file');

/**
 * Add a file to `<project>/assets/` from base64 data, a file on the server, or an http(s) url. The file is always
 * copied into the project (never referenced where it is). A server file must be inside the media folders (or the
 * project); a url must be a public http(s) server (netguard.ts: no loopback, private, link-local or metadata
 * addresses, also after redirects), at most 500 MB, a media content type, 60 s. The returned path goes straight into
 * media params (images, source, file).
 */
export async function addAsset(studio: Studio, id: string, input: { name?: string; data?: string; path?: string; url?: string }, opts: { actor?: Actor; fetch?: Parameters<typeof fetchPublic>[1] } = {}) {
  const actor = opts.actor ?? OWNER_ACTOR;
  const ref = await studio.projects.resolve(id);
  const given = [input.data, input.path, input.url].filter((x) => typeof x === 'string' && x).length;
  if (given !== 1) throw new HttpError(400, 'give exactly one of data (base64), path (a file on the server) or url (http/https)');
  let bytes: Buffer | null = null;
  let from: string | null = null;
  let name = input.name ?? '';
  if (input.data) {
    if (input.data.length > Math.ceil((MAX_ASSET_DATA * 4) / 3) + 200) throw new HttpError(413, `data too large (at most ${MAX_ASSET_DATA / 1024 ** 2} MB as base64; bigger files: POST /api/uploads purpose=asset)`);
    const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(input.data);
    const b64 = (m ? m[2]! : input.data).replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/=_-]+$/.test(b64)) throw new HttpError(400, 'data must be base64 (optionally a data: url)');
    bytes = Buffer.from(b64, 'base64');
    if (bytes.length > MAX_ASSET_DATA) throw new HttpError(413, 'data too large');
    if (!name && m) name = `asset.${m[1]!.split('/')[1]!.replace('jpeg', 'jpg').replace('svg+xml', 'svg')}`;
  } else if (input.path) {
    from = assetSource(studio, actor, ref, input.path);
    const st = await statOrNull(from);
    if (!st?.isFile()) throw new HttpError(404, `no file at ${input.path} on the server`);
    if (st.size > MAX_ASSET) throw new HttpError(413, 'file too large for add_asset (use the resumable upload, POST /api/uploads)');
    // the copy keeps the type of the file it copies (a name cannot turn a .txt into a .png)
    const ext = path.extname(from);
    name = name ? `${path.basename(name, path.extname(name))}${ext}` : path.basename(from);
  } else {
    const r = await fetchPublic(input.url!, { maxBytes: MAX_ASSET, timeoutMs: 60_000, maxRedirects: 5, ...opts.fetch });
    bytes = r.bytes;
    if (!name) {
      let base = 'download';
      try {
        base = decodeURIComponent(path.basename(r.url.pathname)) || 'download';
      } catch {
        /* keep "download" */
      }
      const ct = r.contentType;
      const ext = path.extname(base) || (/png/.test(ct) ? '.png' : /jpe?g/.test(ct) ? '.jpg' : /webp/.test(ct) ? '.webp' : /gif/.test(ct) ? '.gif' : /mp4/.test(ct) ? '.mp4' : '');
      name = path.extname(base) ? base : `${base}${ext}`;
    }
  }
  if (bytes && bytes.length > MAX_ASSET) throw new HttpError(413, 'file too large');
  if (bytes && !bytes.length) throw new HttpError(400, 'the file is empty');
  name = safeName(name || 'asset');
  const ext = path.extname(name).toLowerCase();
  if (!ASSET_EXT.has(ext)) throw new HttpError(415, `"${ext || 'no extension'}" files cannot be added to a project. Accepted: ${formatList([...ASSET_EXT])}. Give a name with the right extension.`);
  const dir = path.join(ref.dir, 'assets');
  await fs.mkdir(dir, { recursive: true });
  const dest = await uniquePath(dir, name);
  if (from) await fs.copyFile(from, dest);
  else await fs.writeFile(dest, bytes!, { flag: 'wx' });
  const st = await statOrNull(dest);
  const p = slashPath(dest);
  const kind = kindOf(ext);
  if (kind === 'video' || kind === 'image' || kind === 'audio') void studio.media.prepare(ref, dest);   // probe, waveform, filmstrip (+ proxy)
  return {
    name: path.basename(dest),
    path: p,
    url: `/media/${ref.id}/assets/${encodeURIComponent(path.basename(dest))}`,
    size: st?.size ?? 0,
    kind,
    use:
      kind === 'image' ? `images: "${p}" (cards, cutaway, split-screen) or source: "${p}" (bg-replace mode=image)` :
      kind === 'video' ? `a media clip (place_media, or fx "media" with src: "${p}" on a video row), images: "${p}@0" (plays from 0 s in cutaway / refs live=1) or source: "${p}" (bg-replace mode=video)` :
      kind === 'lut' ? `lut file: "${p}"` : kind === 'audio' ? `set_settings music.file: "${p}"` : p,
  };
}

/**
 * A whole plan from an editing client (set_plan), checked like edit_clips: structure (checkPlan), every new or
 * changed clip against the catalog (problems in params a clip already had stay warnings), and the media rule of the
 * caller. All or nothing: an error saves nothing. Returns the normalised plan to save.
 */
export async function checkWholePlan(studio: Studio, ref: ProjectRef, input: unknown, opts: CheckOptions & { media?: EditOptions['media'] } = {}) {
  const catalog = await studio.catalog.get().catch(() => null);
  const chk = checkPlan(input, { catalog, ids: 'random' });
  if (!chk.ok || !chk.plan) throw new HttpError(400, invalidPlanMessage(chk.errors), { errors: chk.errors, warnings: chk.warnings });
  const plan = chk.plan;
  const ctx = await checkContext(studio, ref, catalog);
  const before = new Map((await studio.projects.readPlan(ref).catch(() => null))?.effects.map((c) => [c.id, c]) ?? []);
  const errors: EditProblem[] = [];
  const warnings: EditProblem[] = [];
  plan.effects = plan.effects.map((clip, i) => {
    const r = checkClip(clip, { ...ctx, plan }, opts);
    const old = before.get(clip.id);
    let errs = r.errors;
    if (old) {
      const keys = new Set([...Object.keys(old), ...Object.keys(clip)].filter((k) => JSON.stringify(old[k]) !== JSON.stringify(clip[k])));
      if (keys.has('start') || keys.has('end') || keys.has('fx')) keys.add('at');
      const mine = (p: Problem) => keys.has(p.path.replace(/^params\./, '').split('.')[0]!);
      warnings.push(...errs.filter((p) => !mine(p)).map((p) => ({ op: i, clipId: clip.id, ...p, msg: `${p.msg} (already in the clip)` })));
      errs = errs.filter(mine);
    }
    errors.push(...errs.map((p) => ({ op: i, clipId: clip.id, ...p })));
    warnings.push(...r.warnings.map((p) => ({ op: i, clipId: clip.id, ...p })));
    return r.clip;
  });
  for (const p of opts.media?.(plan, plan.effects.map((c) => c.id)) ?? []) errors.push({ op: plan.effects.findIndex((c) => c.id === p.clipId), ...p });
  if (errors.length) {
    throw new HttpError(400, `${errors.length} problem${errors.length === 1 ? '' : 's'}, nothing was saved:\n${errors.map(line).join('\n')}`, { errors, warnings });
  }
  return { plan, warnings };
}

/** Clips active at edit time t (what a still at t shows). */
export function clipsAt(plan: Plan, t: number) {
  return plan.effects.filter((c) => isEnabled(c) && c.start <= t && t < c.end).map((c) => ({ id: c.id, fx: c.fx, track: c.track, start: c.start, end: c.end, ...(c._label ? { _label: c._label } : {}) }));
}

/** Param keys of a clip that are not plan fields (for compact views). */
export const clipParamKeys = (c: Clip) => Object.keys(c).filter((k) => !CLIP_KEYS.has(k) && !isUiKey(k));
