import { create } from 'zustand';
import type { Asset, Clip, EffectSpec, Job, Plan, Project, Template, VersionList, Word } from '../api/types';
import type { History } from '../model/history';
import { createHistory } from '../model/history';
import type { Clipboard } from '../model/ops';
import type { SnapKind } from '../model/snapping';

/** What undo/redo walks over: the plan and the edit-time transcript. */
export interface Doc {
  plan: Plan;
  words: Word[];
}

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

export interface Toast {
  id: number;
  kind: 'info' | 'error' | 'success';
  text: string;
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
  toasts: Toast[];
  exportOpen: boolean;
  /** versions of the project (null: the server has none / no support) */
  versions: VersionList | null;
  /** true while switching versions (the editor is reloading the other plan) */
  switchingVersion: boolean;
  assets: Asset[];
}

const emptyDoc: Doc = { plan: { version: 2, effects: [] }, words: [] };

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
  showStill: true,
  previewSource: 'auto',
  toasts: [],
  exportOpen: false,
  versions: null,
  switchingVersion: false,
  assets: [],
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
export function toast(text: string, kind: Toast['kind'] = 'info', ms = 3500) {
  const t: Toast = { id: toastSeq++, kind, text };
  useEditor.setState((s) => ({ toasts: [...s.toasts.slice(-4), t] }));
  window.setTimeout(() => useEditor.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), ms);
}

export function trackJob(job: { id: string } & Partial<Job>) {
  useEditor.setState((s) => ({ jobs: { ...s.jobs, [job.id]: { ...(s.jobs[job.id] ?? {}), ...job } as Job } }));
}
