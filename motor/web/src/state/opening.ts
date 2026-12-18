// Opening a project: the editor mounts at once under one cover that says what is still being prepared, and the cover
// lifts when the player has drawn its first COMPLETE frame (video, matte, fonts and every effect at the playhead), so
// the project appears with everything applied instead of piece by piece. The live preview reports what it still waits
// for (PreviewCanvas stats); without a live preview the first video frame is enough. A cap never keeps anyone waiting
// for a slow asset: the cover lifts and the rest finishes in place.
import { create } from 'zustand';

export interface Opening {
  /** the project this state is about */
  id: string | null;
  /** when the opening began (ms, performance.now) */
  since: number;
  /** the first complete frame was drawn (or the cap passed / the user skipped) */
  done: boolean;
  /** what the player still waits for, in the preview's words ("base video", "font", "matte", "media <id>"...) */
  pending: string[];
  /** a first frame was drawn at all (even with something still pending) */
  drawn: boolean;
}

export const useOpening = create<Opening>(() => ({ id: null, since: 0, done: true, pending: [], drawn: false }));

/** longest the cover may stay (ms): past it the editor shows and the rest finishes in place */
export const OPENING_CAP_MS = 12000;

export function beginOpening(id: string) {
  useOpening.setState({ id, since: performance.now(), done: false, pending: ['project'], drawn: false });
}

/** the player drew a frame; `pending` = what it still waits for (empty: complete) */
export function reportFrame(pending: string[]) {
  const s = useOpening.getState();
  if (s.done) return;
  useOpening.setState({ pending, drawn: true, done: pending.length === 0 || performance.now() - s.since > OPENING_CAP_MS });
}

export function finishOpening() {
  if (!useOpening.getState().done) useOpening.setState({ done: true });
}
