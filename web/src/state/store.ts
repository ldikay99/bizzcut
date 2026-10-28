import { create } from 'zustand';
import type { Asset, Clip, EffectSpec, Edl, Job, Plan, Project, Template, VersionList, Word } from '../api/types';
import type { History } from '../model/history';
import { createHistory } from '../model/history';
import type { Clipboard } from '../model/ops';
import type { SnapKind } from '../model/snapping';

/** What undo/redo walks over: the plan and the edit-time transcript. */
export interface Doc {
  plan: Plan;
  words: Word[];
  /** kept pieces of the source (Video / Voice lanes); null when the project has none */
  edl: Edl | null;
}

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

export interface Toast {
  id: number;
  kind: 'info' | 'error' | 'success';
  text: string;
  /** one button on the toast (e.g. Undo); the toast closes when it is pressed */
  action?: { label: string; run: () => void };
}

export interface EditorState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  projectId: string | null;
  project: Omit<Project, 'plan' | 'words'> | null;
  duration: number;
  fps: number;
  catalog: Map<string, EffectSpec>;
  effects: EffectSpec[];
  templates: Template[];
  history: History<Doc>;
  /** last document the server has (base for 3-way merges and for "unsaved" detection) */
  base: Doc;
  selection: string[];
  clipboard: Clipboard | null;
  pxPerSec: number;
  snapping: boolean;
  snapKinds: Record<SnapKind, boolean>;
  save: { state: SaveState; error: string | null; at: number | null };
  jobs: Record<string, Job>;
  /** plan the latest preview job was started from (stale when the current plan is another object) */
  previewPlan: Plan | null;
  showStill: boolean;
  previewSource: 'auto' | 'cut' | 'preview';
  /** bumped by "Render exact frame": the player asks the engine for the frame at the playhead */
  stillRequest: number;
  toasts: Toast[];
  exportOpen: boolean;
  /** versions of the project (null: the server has none / no support) */
  versions: VersionList | null;
  /** true while switching versions (the editor is reloading the other plan) */
  switchingVersion: boolean;
  assets: Asset[];
  /** how many server-side undos were applied beyond the session stack (redo walks them back) */
  serverUndoDepth: number;
  /** the re-cut job started by the last edl save (shown discreetly until done) */
  recutJob: string | null;
  /** pieces whose voice was unlinked from the picture (UI; a non-zero audio_offset also counts) */
  unlinkedPieces: number[];
  /** the keyframe section is open for the selected clip */
  keysOpen: boolean;
}

const emptyDoc: Doc = { plan: { version: 2, effects: [] }, words: [], edl: null };

export const useEditor = create<EditorState>(() => ({
  status: 'idle',
  error: null,
  projectId: null,
  project: null,
  duration: 0,
  fps: 30,
  catalog: new Map(),
  effects: [],
  templates: [],
  history: createHistory(emptyDoc),
  base: emptyDoc,
  selection: [],
  clipboard: null,
  pxPerSec: 60,
  snapping: true,
  snapKinds: { playhead: true, clip: true, cut: true, word: true, loop: true, zero: true },
  save: { state: 'saved', error: null, at: null },
  jobs: {},
  previewPlan: null,
  // off: editing never queues engine renders; a frame the live preview can't draw is rendered on request
  showStill: false,
  previewSource: 'cut',
  stillRequest: 0,
  toasts: [],
  exportOpen: false,
  versions: null,
  switchingVersion: false,
  assets: [],
  serverUndoDepth: 0,
  recutJob: null,
  unlinkedPieces: [],
  keysOpen: true,
}));

export function activeVersionName(s: EditorState): string | null {
  const v = s.versions;
  return v ? v.items.find((x) => x.id === v.active)?.name ?? null : null;
}

export const selectDoc = (s: EditorState): Doc => s.history.entries[s.history.index].doc;
export const selectPlan = (s: EditorState): Plan => selectDoc(s).plan;
export const selectWords = (s: EditorState): Word[] => selectDoc(s).words;

export function getDoc(): Doc {
  return selectDoc(useEditor.getState());
}

export function useDoc(): Doc {
  return useEditor(selectDoc);
}

export function usePlan(): Plan {
  return useEditor(selectPlan);
}

export function useWords(): Word[] {
  return useEditor(selectWords);
}

/** The selected clip if exactly one is selected. */
export function useSingleSelection(): Clip | null {
  return useEditor((s) => {
    if (s.selection.length !== 1) return null;
    return selectPlan(s).effects.find((c) => c.id === s.selection[0]) ?? null;
  });
}

let toastSeq = 1;
export function toast(text: string, kind: Toast['kind'] = 'info', ms = 3500, action?: Toast['action']) {
  const t: Toast = { id: toastSeq++, kind, text, action };
  useEditor.setState((s) => ({ toasts: [...s.toasts.slice(-4), t] }));
  window.setTimeout(() => dismissToast(t.id), ms);
  return t.id;
}

export function dismissToast(id: number) {
  useEditor.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
}

export function trackJob(job: { id: string } & Partial<Job>) {
  useEditor.setState((s) => ({ jobs: { ...s.jobs, [job.id]: { ...(s.jobs[job.id] ?? {}), ...job } as Job } }));
}
