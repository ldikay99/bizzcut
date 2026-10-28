// Between the live preview and the player's stage editor (components/player/StageEdit.tsx), without React:
//   preview -> stage  every drawn frame publishes what each clip drew (boxes in engine px) and the face
//   stage -> preview  while a gesture runs, the dragged clip / the video is drawn through the gesture (stageDraft);
//                     the plan itself only changes once, when the gesture ends
// Small on purpose: the player imports it statically, the compositor itself stays lazy.
import type { PreviewDrawn, StageDraft } from './api';

type Listener = (d: PreviewDrawn) => void;

let last: PreviewDrawn | null = null;
const subs = new Set<Listener>();
let sink: ((d: StageDraft | null) => void) | null = null;
let draft: StageDraft | null = null;

export const stageBus = {
  /** the last frame drawn by the live preview (null: none yet, or no WebGL2 preview) */
  get drawn(): PreviewDrawn | null {
    return last;
  },
  publish(d: PreviewDrawn | null) {
    last = d;
    if (d) subs.forEach((f) => f(d));
  },
  onDrawn(fn: Listener): () => void {
    subs.add(fn);
    return () => void subs.delete(fn);
  },
  get draft(): StageDraft | null {
    return draft;
  },
  /** draw the gesture (or stop: null); the preview redraws on its next animation frame */
  setDraft(d: StageDraft | null) {
    draft = d;
    sink?.(d);
  },
  /** the live preview takes the drafts (PreviewCanvas) */
  connect(fn: (d: StageDraft | null) => void): () => void {
    sink = fn;
    fn(draft);
    return () => {
      if (sink === fn) sink = null;
      last = null;
    };
  },
  get live(): boolean {
    return sink !== null;
  },
};
