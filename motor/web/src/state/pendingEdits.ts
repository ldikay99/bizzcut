// Unsaved edits mirrored to IndexedDB, so a reload, a crash or a dropped connection never loses them: on open,
// edits that did not reach the server are restored (merged if the server changed meanwhile).
import type { Edl, Plan, Word } from '../api/types';
import { idbDel, idbGet, idbSet } from '../lib/idb';

export interface PendingEdits {
  doc: { plan: Plan; words: Word[]; edl: Edl | null };
  /** what the server had when these edits were made (base for a 3-way merge) */
  base: { plan: Plan; words: Word[]; edl: Edl | null };
  summary: string;
  at: number;
}

const key = (project: string, version: string | null | undefined) => `pending:${project}:${version ?? '-'}`;

export function savePending(project: string, version: string | null | undefined, p: PendingEdits): Promise<unknown> {
  return idbSet(key(project, version), p).catch(() => undefined);
}

export function clearPending(project: string, version: string | null | undefined): Promise<unknown> {
  return idbDel(key(project, version)).catch(() => undefined);
}

export async function loadPending(project: string, version: string | null | undefined): Promise<PendingEdits | null> {
  try {
    const v = (await idbGet(key(project, version))) as PendingEdits | undefined;
    return v && v.doc && v.base ? v : null;
  } catch {
    return null;
  }
}
