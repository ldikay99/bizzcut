import { create } from 'zustand';

/** edited = the edit (preview render, or the cut + live overlay); original = cut.mp4 without effects;
 *  split = original | edited side by side with a draggable divider. */
export type CompareMode = 'edited' | 'original' | 'split';

interface PlayerUi {
  mode: CompareMode;
  /** 0..1, persisted */
  volume: number;
  /** persisted; unmuting restores `volume` */
  muted: boolean;
  /** backslash held: show the original while held */
  hold: boolean;
  /** split divider position 0..1 (share of the frame showing the original) */
  split: number;
  /** a source video URL this browser could not play (HEVC, ProRes ...): the player keeps the cut for it */
  sourceFailed: string | null;
  /** the AI view over the picture (BodyView): body, hands, protected regions, free zones; editor only */
  eyes: boolean;
  set(p: Partial<Omit<PlayerUi, 'set'>>): void;
}

const VOL_KEY = 'reel.volume.v1';
function loadVolume(): { volume: number; muted: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(VOL_KEY) ?? '{}') as { volume?: number; muted?: boolean };
    return { volume: typeof v.volume === 'number' ? Math.min(1, Math.max(0, v.volume)) : 1, muted: !!v.muted };
  } catch {
    return { volume: 1, muted: false };
  }
}

export const usePlayerUi = create<PlayerUi>((set) => ({
  mode: 'edited',
  ...loadVolume(),
  hold: false,
  split: 0.5,
  sourceFailed: null,
  eyes: false,
  set: (p) => set(p),
}));

export const FULLSCREEN_EVENT = 'reel:fullscreen';

export function toggleFullscreen() {
  window.dispatchEvent(new Event(FULLSCREEN_EVENT));
}

usePlayerUi.subscribe((s, prev) => {
  if (s.volume !== prev.volume || s.muted !== prev.muted) localStorage.setItem(VOL_KEY, JSON.stringify({ volume: s.volume, muted: s.muted }));
});

export function setVolume(v: number) {
  const volume = Math.min(1, Math.max(0, Math.round(v * 100) / 100));
  // dragging to 0 mutes; raising the level unmutes
  usePlayerUi.setState(volume === 0 ? { muted: true } : { volume, muted: false });
}

export function toggleMute() {
  const s = usePlayerUi.getState();
  // unmuting at level 0 would stay silent: restore a usable level
  usePlayerUi.setState(s.muted ? { muted: false, volume: s.volume > 0 ? s.volume : 0.5 } : { muted: true });
}
