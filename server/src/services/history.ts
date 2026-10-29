import { promises as fs } from 'node:fs';
import path from 'node:path';
import { readJson, sha1, writeJsonAtomic } from '../util/fsx.js';
import type { Plan } from '../types.js';
import { planKey } from './plan.js';

export interface RevisionInfo {
  rev: number;
  at: string;
  summary: string;
  /** who made it: api (REST/MCP/CLI), file (external edit of plan.json), undo/redo/revert */
  source: string;
  hash: string;
  /** version the revision belongs to (projects with versions) */
  version?: string;
  /** other project files snapshotted with this revision (edl.json, words_out.json edits) */
  files?: SnapshotKind[];
  /** the same files as they were just before this revision (NNNNNN.<kind>.before.json): what undoing it restores */
  before?: SnapshotKind[];
}

/** edl.json / words_out.json snapshots stored next to a revision: NNNNNN.edl.json, NNNNNN.words.json */
export type SnapshotKind = 'edl' | 'words';
export const snapFile = (rev: number, kind: SnapshotKind) => `${String(rev).padStart(6, '0')}.${kind}.json`;
export const beforeFile = (rev: number, kind: SnapshotKind) => `${String(rev).padStart(6, '0')}.${kind}.before.json`;

/** Undo / redo pointers of one version: the revision its plan is at and the stacks around it. */
interface Lane {
  cursor: number | null;
  undo: number[];
  redo: number[];
}

interface IndexFile extends Lane {
  revs: RevisionInfo[];
  /**
   * One lane per version: each version has its own undo / redo. The top-level cursor / undo / redo mirror the lane
   * of the default version (what older servers read).
   */
  lanes?: Record<string, Lane>;
  /** the single lane of a history written before lanes existed: each version's lane is derived from it once */
  legacy?: Lane;
}

/**
 * The lane a call works on: `version`, with `def` = the project's default version (it owns the revisions recorded
 * before revisions carried a version). Without a version: the single top-level lane (one-version use, tests).
 */
export interface LaneRef {
  version?: string;
  def?: string;
}

export interface StepResult {
  rev: number;
  plan: Plan;
  version?: string;
  /** the revision the version was at before the step */
  from: number | null;
}

const STACK_LIMIT = 500;
export const revFile = (rev: number) => `${String(rev).padStart(6, '0')}.json`;
const belongs = (r: RevisionInfo | undefined, ref: LaneRef) => !!r && (r.version ?? ref.def) === ref.version;

/**
 * Append-only revision history of the plans in `<project>/history/NNNNNN.json`, plus server-side undo/redo
 * pointers per version in `history/index.json`. Revisions are never deleted; undo/redo only move a version's cursor.
 * Revision numbers are shared by all versions (a number names one plan of one version).
 */
export class History {
  readonly dir: string;
  private index: IndexFile | null = null;

  constructor(projectDir: string) {
    this.dir = path.join(projectDir, 'history');
  }

  private async load(): Promise<IndexFile> {
    if (this.index) return this.index;
    const idx = await readJson<IndexFile>(path.join(this.dir, 'index.json')).catch(() => undefined);
    if (idx && Array.isArray(idx.revs)) {
      this.index = { revs: idx.revs, cursor: idx.cursor ?? null, undo: idx.undo ?? [], redo: idx.redo ?? [] };
      if (idx.lanes && typeof idx.lanes === 'object') this.index.lanes = idx.lanes;
      if (idx.legacy) this.index.legacy = idx.legacy;
      return this.index;
    }
    // index missing or damaged: rebuild from the revision files
    const revs: RevisionInfo[] = [];
    let names: string[] = [];
    try {
      names = (await fs.readdir(this.dir)).filter((n) => /^\d{6}\.json$/.test(n)).sort();
    } catch {
      /* no history yet */
    }
    for (const n of names) {
      const file = path.join(this.dir, n);
      try {
        const plan = await readJson<Plan>(file);
        const st = await fs.stat(file);
        revs.push({ rev: Number(n.slice(0, 6)), at: st.mtime.toISOString(), summary: 'revision', source: 'unknown', hash: sha1(planKey(plan!)) });
      } catch {
        /* skip unreadable revision */
      }
    }
    const last = revs.at(-1)?.rev ?? null;
    this.index = { revs, cursor: last, undo: revs.slice(0, -1).map((r) => r.rev).slice(-STACK_LIMIT), redo: [] };
    return this.index;
  }

  private async save(ref?: LaneRef): Promise<void> {
    const idx = this.index!;
    // older servers read the top-level pointers: keep them on the default version's lane
    const def = ref?.def ? idx.lanes?.[ref.def] : undefined;
    if (def) Object.assign(idx, { cursor: def.cursor, undo: [...def.undo], redo: [...def.redo] });
    await writeJsonAtomic(path.join(this.dir, 'index.json'), idx);
  }

  /**
   * The lane of a version. The first time a version is seen its lane is derived from the history as it was (one
   * lane for every version): the version that owned the cursor keeps its stacks (its own revisions only); any other
   * version starts at its latest revision on the undo stack.
   */
  private lane(idx: IndexFile, ref?: LaneRef): Lane {
    if (!ref?.version) return idx;
    if (!idx.lanes) {
      idx.legacy = { cursor: idx.cursor, undo: [...idx.undo], redo: [...idx.redo] };
      idx.lanes = {};
    }
    const have = idx.lanes[ref.version];
    if (have) return have;
    const L = idx.legacy ?? { cursor: null, undo: [], redo: [] };
    const info = (rev: number) => idx.revs.find((r) => r.rev === rev);
    // a "switch to version" entry only repeated the plan the version already had: not an undo step of its own
    const mine = (rev: number) => belongs(info(rev), ref) && info(rev)!.source !== 'version';
    let lane: Lane;
    if (L.cursor !== null && belongs(info(L.cursor), ref)) {
      lane = { cursor: L.cursor, undo: L.undo.filter(mine), redo: L.redo.filter(mine) };
    } else {
      const own = L.undo.filter(mine);
      const last = own.pop() ?? idx.revs.filter((r) => belongs(r, ref)).at(-1)?.rev ?? null;
      lane = { cursor: last, undo: own, redo: [] };
    }
    idx.lanes[ref.version] = lane;
    return lane;
  }

  /** Revisions (of one version when `ref` names one). */
  async list(ref?: LaneRef): Promise<RevisionInfo[]> {
    const idx = await this.load();
    return ref?.version ? idx.revs.filter((r) => belongs(r, ref)) : [...idx.revs];
  }

  async state(ref?: LaneRef): Promise<{ cursor: number | null; canUndo: boolean; canRedo: boolean; count: number }> {
    const idx = await this.load();
    const lane = this.lane(idx, ref);
    const count = ref?.version ? idx.revs.filter((r) => belongs(r, ref)).length : idx.revs.length;
    return { cursor: lane.cursor, canUndo: lane.undo.length > 0, canRedo: lane.redo.length > 0, count };
  }

  async get(rev: number): Promise<Plan | undefined> {
    if (!Number.isInteger(rev) || rev < 1) return undefined;
    return readJson<Plan>(path.join(this.dir, revFile(rev)));
  }

  async info(rev: number): Promise<RevisionInfo | undefined> {
    return (await this.load()).revs.find((r) => r.rev === rev);
  }

  /** Hash of the revision the version's plan is at (null without history). */
  async cursorHash(ref?: LaneRef): Promise<string | null> {
    const idx = await this.load();
    const lane = this.lane(idx, ref);
    return idx.revs.find((r) => r.rev === lane.cursor)?.hash ?? null;
  }

  /**
   * Store `plan` as a new revision of `version` and move its cursor to it. Returns null when it equals the current
   * revision. `initial` (the plan as it was before the server first touched this version) becomes its first revision.
   */
  async record(
    plan: Plan,
    meta: {
      summary: string;
      source: string;
      initial?: Plan | null;
      /** the version (lane) the revision belongs to */
      version?: string;
      /** the project's default version (see LaneRef) */
      def?: string;
      /** snapshots to keep with this revision (an edl / words edit) */
      files?: Partial<Record<SnapshotKind, unknown>>;
      /** the same files before the edit (what undoing this revision restores) */
      before?: Partial<Record<SnapshotKind, unknown>>;
      /** always a revision of its own (never folded into the previous one as a part of the same edit) */
      separate?: boolean;
    },
  ): Promise<RevisionInfo | null> {
    const idx = await this.load();
    const ref: LaneRef = { version: meta.version, def: meta.def };
    const lane = this.lane(idx, ref);
    const hash = sha1(planKey(plan));
    if (lane.cursor === null && meta.initial) {
      const ih = sha1(planKey(meta.initial));
      if (ih !== hash) {
        await this.append(idx, lane, meta.initial, { summary: 'initial', source: 'file', hash: ih, version: meta.version });
      }
    }
    const kinds = Object.keys(meta.files ?? {}) as SnapshotKind[];
    const atCursor = idx.revs.find((r) => r.rev === lane.cursor);
    if (!kinds.length && atCursor?.hash === hash) return null;
    // the same edit saved in parts (plan, then edl, then words with one summary): one revision, not three
    if (kinds.length && !meta.separate && atCursor && atCursor.hash === hash && atCursor.summary === meta.summary && atCursor.source === meta.source && atCursor.rev === idx.revs.at(-1)?.rev) {
      for (const k of kinds) {
        if (meta.before?.[k] != null && !atCursor.files?.includes(k) && !atCursor.before?.includes(k)) {
          await writeJsonAtomic(path.join(this.dir, beforeFile(atCursor.rev, k)), meta.before[k]);
          atCursor.before = [...(atCursor.before ?? []), k];
        }
        await writeJsonAtomic(path.join(this.dir, snapFile(atCursor.rev, k)), meta.files![k]);
      }
      atCursor.files = [...new Set([...(atCursor.files ?? []), ...kinds])];
      await this.save(ref);
      return atCursor;
    }
    // first snapshot of a kind: keep what it was before, so a revert to before this edit can restore it
    for (const k of kinds) {
      const cur = idx.revs.find((r) => r.rev === lane.cursor);
      if (cur && meta.before?.[k] != null && !idx.revs.some((r) => r.files?.includes(k))) {
        await writeJsonAtomic(path.join(this.dir, snapFile(cur.rev, k)), meta.before[k]);
        cur.files = [...(cur.files ?? []), k];
      }
    }
    if (lane.cursor !== null) lane.undo.push(lane.cursor);
    if (lane.undo.length > STACK_LIMIT) lane.undo.splice(0, lane.undo.length - STACK_LIMIT);
    lane.redo = [];
    const info = await this.append(idx, lane, plan, { summary: meta.summary, source: meta.source, hash, version: meta.version });
    for (const k of kinds) await writeJsonAtomic(path.join(this.dir, snapFile(info.rev, k)), meta.files![k]);
    if (kinds.length) info.files = kinds;
    const before = kinds.filter((k) => meta.before?.[k] != null);
    for (const k of before) await writeJsonAtomic(path.join(this.dir, beforeFile(info.rev, k)), meta.before![k]);
    if (before.length) info.before = before;
    await this.save(ref);
    return info;
  }

  /** The edl / words that were current at revision `rev` (the latest snapshot at or before it), if any. */
  async fileAt(rev: number, kind: SnapshotKind): Promise<unknown | undefined> {
    const idx = await this.load();
    const at = idx.revs.filter((r) => r.rev <= rev && r.files?.includes(kind)).at(-1);
    if (!at) return undefined;
    return readJson<unknown>(path.join(this.dir, snapFile(at.rev, kind))).catch(() => undefined);
  }

  /**
   * The edl / words a step brings back: undoing revision `from` restores what those files were just before it,
   * redoing to `to` restores its own snapshots. A revision that did not touch them leaves them alone: the cut is
   * shared by every version, so undoing a plan edit of one version never rolls back a cut edit made since.
   */
  async stepFiles(dir: 'undo' | 'redo', from: number | null, to: number): Promise<Partial<Record<SnapshotKind, unknown>>> {
    const idx = await this.load();
    const out: Partial<Record<SnapshotKind, unknown>> = {};
    const read = (f: string) => readJson<unknown>(path.join(this.dir, f)).catch(() => undefined);
    if (dir === 'redo') {
      for (const k of idx.revs.find((r) => r.rev === to)?.files ?? []) {
        const v = await read(snapFile(to, k));
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    const f = from === null ? undefined : idx.revs.find((r) => r.rev === from);
    for (const k of f?.files ?? []) {
      // a revision written before `before` snapshots existed: the latest snapshot at or before the target
      const v = f!.before?.includes(k) ? await read(beforeFile(f!.rev, k)) : await this.fileAt(to, k);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  private async append(idx: IndexFile, lane: Lane, plan: Plan, m: { summary: string; source: string; hash: string; version?: string }): Promise<RevisionInfo> {
    const rev = (idx.revs.at(-1)?.rev ?? 0) + 1;
    await writeJsonAtomic(path.join(this.dir, revFile(rev)), plan);
    const info: RevisionInfo = { rev, at: new Date().toISOString(), summary: m.summary, source: m.source, hash: m.hash, ...(m.version ? { version: m.version } : {}) };
    idx.revs.push(info);
    lane.cursor = rev;
    return info;
  }

  /** Move the version's cursor back one step. Returns the plan to write, or null when there is nothing to undo. */
  async undo(ref?: LaneRef): Promise<StepResult | null> {
    return this.step('undo', ref);
  }

  async redo(ref?: LaneRef): Promise<StepResult | null> {
    return this.step('redo', ref);
  }

  private async step(dir: 'undo' | 'redo', ref?: LaneRef): Promise<StepResult | null> {
    const idx = await this.load();
    const lane = this.lane(idx, ref);
    const from = dir === 'undo' ? lane.undo : lane.redo;
    const to = dir === 'undo' ? lane.redo : lane.undo;
    while (from.length) {
      const target = from.pop()!;
      const plan = await this.get(target);
      if (!plan) continue; // revision file deleted by hand: skip it
      const prev = lane.cursor;
      if (prev !== null) to.push(prev);
      lane.cursor = target;
      await this.save(ref);
      return { rev: target, plan, version: idx.revs.find((r) => r.rev === target)?.version, from: prev };
    }
    return null;
  }
}
