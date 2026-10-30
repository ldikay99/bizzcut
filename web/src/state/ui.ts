import { create } from 'zustand';

export type LeftTab = 'effects' | 'styles' | 'templates' | 'transcript' | 'audio' | 'media' | 'brand' | 'history' | 'inspector' | 'chat';

interface UiState {
  leftW: number;
  rightW: number;
  timelineH: number;
  leftTab: LeftTab;
  /** width of the inspector column (it opens while a clip is selected) */
  inspW: number;
  set(p: Partial<Omit<UiState, 'set'>>): void;
}

const KEY = 'reel.ui.v1';

function loadUi(): Partial<UiState> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<UiState>;
  } catch {
    return {};
  }
}

export const useUi = create<UiState>((set) => ({
  leftW: 320,
  rightW: 360,
  timelineH: 300,
  leftTab: 'effects',
  inspW: 300,
  ...loadUi(),
  set: (p) => set(p),
}));

let t: number | undefined;
useUi.subscribe((s) => {
  window.clearTimeout(t);
  t = window.setTimeout(() => {
    const { leftW, rightW, timelineH, leftTab, inspW } = s;
    localStorage.setItem(KEY, JSON.stringify({ leftW, rightW, timelineH, leftTab, inspW }));
  }, 300);
});
