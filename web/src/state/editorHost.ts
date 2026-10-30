// Read-only hooks for the live preview compositor (web/src/preview/**, owned by another engineer).
// The compositor draws the current plan at the playback time on the player's surface; it never edits.
//
//   import { editorHost } from '../state/editorHost';
//   editorHost.onTime((t) => draw(editorHost.getPlan(), t));
//
// The Player mounts `web/src/preview/Surface.tsx` (default export, props: { host, width, height }) when that
// file exists, instead of the built-in overlay. The compositor reports what it can draw with
// `editorHost.registerPreview({ canDraw })`: paused frames with an effect it cannot draw ask the server for the
// exact frame; everything else stays local (no server calls).
import { localMediaUrl } from '../lib/mediaCache';
import type { Clip, Plan, Word } from '../api/types';
import { api } from '../api';
import { playback } from './playback';
import { getDoc, useEditor } from './store';
import type { TrackState } from '../model/trackState';
import { trackStates } from '../model/trackState';
import { renderList } from '../preview/anim';

export interface PreviewCapabilities {
  /** true when the live preview draws this effect faithfully (so no server still is needed for it) */
  canDraw(fx: string): boolean;
}

let caps: PreviewCapabilities | null = null;
const capSubs = new Set<() => void>();

export interface ProjectInfo {
  id: string;
  fps: number;
  duration: number;
  /** URL of the base video the editor plays (cut.mp4) */
  cutUrl: string | null;
  /** URL of the original source video, when the server serves it */
  sourceUrl: string | null;
}

export const editorHost = {
  /** the plan being edited (includes unsaved edits) */
  getPlan(): Plan {
    return getDoc().plan;
  },
  subscribePlan(fn: (plan: Plan) => void): () => void {
    let last = getDoc().plan;
    return useEditor.subscribe((s) => {
      const p = s.history.entries[s.history.index].doc.plan;
      if (p !== last) {
        last = p;
        fn(p);
      }
    });
  },
  /** edit-time words (captions) */
  getWords(): Word[] {
    return getDoc().words;
  },
  getTime(): number {
    return playback.time;
  },
  /** called every animation frame while playing, and on every seek */
  onTime(fn: (t: number) => void): () => void {
    return playback.onTime(fn);
  },
  isPlaying(): boolean {
    return playback.playing;
  },
  onPlayState(fn: (playing: boolean) => void): () => void {
    let last: boolean | null = null;
    return playback.onState((s) => {
      if (s.playing !== last) {
        last = s.playing;
        fn(s.playing);
      }
    });
  },
  getSelection(): string[] {
    return useEditor.getState().selection;
  },
  subscribeSelection(fn: (ids: string[]) => void): () => void {
    return useEditor.subscribe((s, prev) => {
      if (s.selection !== prev.selection) fn(s.selection);
    });
  },
  /** mute / solo / hide per lane, resolved: clips on lanes where `visible` is false must not be drawn */
  getTracks(): Record<string, TrackState> {
    return trackStates(getDoc().plan);
  },
  /** clips that render at time t (enabled, on a visible row), in render order: the last one draws on top */
  activeClips(t: number): Clip[] {
    return renderList(getDoc().plan).filter((c) => c.start <= t && c.end > t);
  },
  getProject(): ProjectInfo | null {
    const s = useEditor.getState();
    if (!s.projectId) return null;
    const media = s.project?.media ?? {};
    return {
      id: s.projectId,
      fps: s.fps,
      duration: s.duration,
      cutUrl: localMediaUrl(api().mediaUrl(s.projectId, media.cut)),
      sourceUrl: api().mediaUrl(s.projectId, media.source ?? null),
    };
  },
  /** URL for a project file or an asset path */
  mediaUrl(file: string): string | null {
    const id = useEditor.getState().projectId;
    return id ? api().mediaUrl(id, file) : null;
  },
  registerPreview(c: PreviewCapabilities | null) {
    caps = c;
    capSubs.forEach((f) => f());
  },
  onPreviewChange(fn: () => void): () => void {
    capSubs.add(fn);
    return () => void capSubs.delete(fn);
  },
};

/** null: no live preview registered yet */
export function previewCaps(): PreviewCapabilities | null {
  return caps;
}

export type EditorHost = typeof editorHost;
