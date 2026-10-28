import { create } from 'zustand';

/** edited = the edit (preview render, or the cut + live overlay); original = cut.mp4 without effects;
 *  split = original | edited side by side with a draggable divider. */
export type CompareMode = 'edited' | 'original' | 'split';

interface PlayerUi {
  mode: CompareMode;
  /** backslash held: show the original while held */
  hold: boolean;
  /** split divider position 0..1 (share of the frame showing the original) */
  split: number;
  set(p: Partial<Omit<PlayerUi, 'set'>>): void;
}

export const usePlayerUi = create<PlayerUi>((set) => ({
  mode: 'edited',
  hold: false,
  split: 0.5,
  set: (p) => set(p),
}));

export const FULLSCREEN_EVENT = 'reel:fullscreen';

export function toggleFullscreen() {
  window.dispatchEvent(new Event(FULLSCREEN_EVENT));
}
