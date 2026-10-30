import { create } from 'zustand';

export type LeftTab = 'effects' | 'styles' | 'templates' | 'transcript' | 'audio' | 'media' | 'brand' | 'history' | 'inspector';

interface UiState {
  leftW: number;
  rightW: number;
  timelineH: number;
  leftTab: LeftTab;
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
  rightW: 320,
  timelineH: 300,
  leftTab: 'effects',
  ...loadUi(),
  set: (p) => set(p),
}));

let t: number | undefined;
useUi.subscribe((s) => {
  window.clearTimeout(t);
  t = window.setTimeout(() => {
    const { leftW, rightW, timelineH, leftTab } = s;
    localStorage.setItem(KEY, JSON.stringify({ leftW, rightW, timelineH, leftTab }));
  }, 300);
});
