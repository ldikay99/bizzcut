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
}

/** edl.json / words_out.json snapshots stored next to a revision: NNNNNN.edl.json, NNNNNN.words.json */
export type SnapshotKind = 'edl' | 'words';
export const snapFile = (rev: number, kind: SnapshotKind) => `${String(rev).padStart(6, '0')}.${kind}.json`;

interface IndexFile {
  revs: RevisionInfo[];
  /** revision currently in plan.json */
  cursor: number | null;
  undo: number[];
  redo: number[];
}

const STACK_LIMIT = 500;
export const revFile = (rev: number) => `${String(rev).padStart(6, '0')}.json`;

/**
 * Append-only revision history of plan.json in `<project>/history/NNNNNN.json`, plus server-side undo/redo
 * pointers in `history/index.json`. Revisions are never deleted; undo/redo only move the cursor.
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

  private async save(): Promise<void> {
    await writeJsonAtomic(path.join(this.dir, 'index.json'), this.index);
  }

  async list(): Promise<RevisionInfo[]> {
    return [...(await this.load()).revs];
  }

  async state(): Promise<{ cursor: number | null; canUndo: boolean; canRedo: boolean; count: number }> {
    const idx = await this.load();
    return { cursor: idx.cursor, canUndo: idx.undo.length > 0, canRedo: idx.redo.length > 0, count: idx.revs.length };
  }

  async get(rev: number): Promise<Plan | undefined> {
    if (!Number.isInteger(rev) || rev < 1) return undefined;
    return readJson<Plan>(path.join(this.dir, revFile(rev)));
  }

  /** Hash of the revision plan.json is at (null without history). */
  async cursorHash(): Promise<string | null> {
    const idx = await this.load();
    return idx.revs.find((r) => r.rev === idx.cursor)?.hash ?? null;
  }

  /**
   * Store `plan` as a new revision and move the cursor to it. Returns null when it equals the current revision.
   * `initial` (the plan as it was before the server first touched it) becomes revision 1 of an empty history.
   */
  async record(
    plan: Plan,
    meta: {
      summary: string;
      source: string;
      initial?: Plan | null;
      version?: string;
      /** snapshots to keep with this revision (an edl / words edit) */
      files?: Partial<Record<SnapshotKind, unknown>>;
      /** the same files before the edit: kept with the previous revision the first time a kind is snapshotted */
      before?: Partial<Record<SnapshotKind, unknown>>;
      /** always a revision of its own (never folded into the previous one as a part of the same edit) */
      separate?: boolean;
    },
  ): Promise<RevisionInfo | null> {
    const idx = await this.load();
    const hash = sha1(planKey(plan));
    if (idx.revs.length === 0 && meta.initial) {
      const ih = sha1(planKey(meta.initial));
      if (ih !== hash) {
        await this.append(idx, meta.initial, { summary: 'initial', source: 'file', hash: ih, version: meta.version });
      }
    }
    const kinds = Object.keys(meta.files ?? {}) as SnapshotKind[];
    const atCursor = idx.revs.find((r) => r.rev === idx.cursor);
    if (!kinds.length && atCursor?.hash === hash) return null;
    // the same edit saved in parts (plan, then edl, then words with one summary): one revision, not three
    if (kinds.length && !meta.separate && atCursor && atCursor.hash === hash && atCursor.summary === meta.summary && atCursor.source === meta.source && atCursor.rev === idx.revs.at(-1)?.rev) {
      for (const k of kinds) await writeJsonAtomic(path.join(this.dir, snapFile(atCursor.rev, k)), meta.files![k]);
      atCursor.files = [...new Set([...(atCursor.files ?? []), ...kinds])];
      await this.save();
      return atCursor;
    }
    // first snapshot of a kind: keep what it was before, so undoing past this edit can restore it
    for (const k of kinds) {
      const cur = idx.revs.find((r) => r.rev === idx.cursor);
      if (cur && meta.before?.[k] != null && !idx.revs.some((r) => r.files?.includes(k))) {
        await writeJsonAtomic(path.join(this.dir, snapFile(cur.rev, k)), meta.before[k]);
        cur.files = [...(cur.files ?? []), k];
      }
    }
    if (idx.cursor !== null) idx.undo.push(idx.cursor);
    if (idx.undo.length > STACK_LIMIT) idx.undo.splice(0, idx.undo.length - STACK_LIMIT);
    idx.redo = [];
    const info = await this.append(idx, plan, { summary: meta.summary, source: meta.source, hash, version: meta.version });
    for (const k of kinds) await writeJsonAtomic(path.join(this.dir, snapFile(info.rev, k)), meta.files![k]);
    if (kinds.length) info.files = kinds;
    await this.save();
    return info;
  }

  /** The edl / words that were current at revision `rev` (the latest snapshot at or before it), if any. */
  async fileAt(rev: number, kind: SnapshotKind): Promise<unknown | undefined> {
    const idx = await this.load();
    const at = idx.revs.filter((r) => r.rev <= rev && r.files?.includes(kind)).at(-1);
    if (!at) return undefined;
    return readJson<unknown>(path.join(this.dir, snapFile(at.rev, kind))).catch(() => undefined);
  }

  private async append(idx: IndexFile, plan: Plan, m: { summary: string; source: string; hash: string; version?: string }): Promise<RevisionInfo> {
    const rev = (idx.revs.at(-1)?.rev ?? 0) + 1;
    await writeJsonAtomic(path.join(this.dir, revFile(rev)), plan);
    const info: RevisionInfo = { rev, at: new Date().toISOString(), summary: m.summary, source: m.source, hash: m.hash, ...(m.version ? { version: m.version } : {}) };
    idx.revs.push(info);
    idx.cursor = rev;
    return info;
  }

  /** Move the cursor back one step. Returns the plan to write to plan.json, or null when there is nothing to undo. */
  async undo(): Promise<{ rev: number; plan: Plan; version?: string } | null> {
    return this.step('undo');
  }

  async redo(): Promise<{ rev: number; plan: Plan; version?: string } | null> {
    return this.step('redo');
  }

  private async step(dir: 'undo' | 'redo'): Promise<{ rev: number; plan: Plan; version?: string } | null> {
    const idx = await this.load();
    const from = dir === 'undo' ? idx.undo : idx.redo;
    const to = dir === 'undo' ? idx.redo : idx.undo;
    while (from.length) {
      const target = from.pop()!;
      const plan = await this.get(target);
      if (!plan) continue; // revision file deleted by hand: skip it
      if (idx.cursor !== null) to.push(idx.cursor);
      idx.cursor = target;
      await this.save();
      return { rev: target, plan, version: idx.revs.find((r) => r.rev === target)?.version };
    }
    return null;
  }
}
