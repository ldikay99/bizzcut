// Adding videos, photos and sounds to a project so they are usable at once (CONTRACT "Media clips"): the upload starts,
// the server answers with the path the file will have, and the browser plays its own copy of the file (a blob URL)
// right away - a clip can be placed and played within a second, whatever the file's size. The server's waveform,
// filmstrip and (for files a browser cannot play) proxy take over as they arrive. Nothing heavy is started: no
// transcription, no analysis.
import { api } from '../api';
import type { ParamValue, TrackId } from '../api/types';
import type { Layout } from '../model/mediaClip';
import { mediaKind, newMediaParams } from '../model/mediaClip';
import { setLocalMedia } from '../preview/mediaSources';
import { addEffect, updateClipParams } from '../state/actions';
import { playback } from '../state/playback';
import { getDoc, toast, useEditor } from '../state/store';
import { addFiles, assetKind, useUploads } from './uploads';
import type { FileSystemFileHandleLike } from './uploads';

/** timings of the last adds (drop -> placeable -> first frame), for the editor's own checks */
export const addTimings: { name: string; size: number; placed?: number; local?: number; playable: boolean }[] = [];
(globalThis as { __reelMediaTimings?: typeof addTimings }).__reelMediaTimings = addTimings;

interface LocalProbe {
  url: string | null;
  kind: 'video' | 'image' | 'audio';
  w: number | null;
  h: number | null;
  duration: number | null;
}

/** what the browser itself can do with a local file: play it (and its size / length), or not */
function probeLocal(f: File): Promise<LocalProbe> {
  const kind = mediaKind(f.name);
  const url = URL.createObjectURL(f);
  if (kind === 'image') {
    return createImageBitmap(f)
      .then((b) => {
        const r = { url, kind, w: b.width, h: b.height, duration: null };
        b.close();
        return r;
      })
      .catch(() => (URL.revokeObjectURL(url), { url: null, kind, w: null, h: null, duration: null }));
  }
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'metadata';
    const done = (ok: boolean) => {
      const r: LocalProbe = ok
        ? { url, kind, w: v.videoWidth || null, h: v.videoHeight || null, duration: Number.isFinite(v.duration) ? v.duration : null }
        : { url: null, kind, w: null, h: null, duration: null };
      if (!ok) URL.revokeObjectURL(url);
      v.removeAttribute('src');
      v.load();
      resolve(r);
    };
    // a video track the browser cannot decode reports 0 x 0 (HEVC / ProRes in some browsers): not playable here
    v.onloadeddata = () => done(kind === 'audio' || v.videoWidth > 0);
    v.onerror = () => done(false);
    window.setTimeout(() => done(v.readyState >= 2 && (kind === 'audio' || v.videoWidth > 0)), 8000);
    v.src = url;
  });
}

/** the path the server promised for an upload (as soon as it started) */
function destOf(key: string): Promise<string | null> {
  return new Promise((resolve) => {
    const check = () => {
      const u = useUploads.getState().items.find((x) => x.key === key);
      if (!u || ['error', 'cancelled', 'unsupported'].includes(u.state)) return finish(null);
      if (u.dest) return finish(u.dest);
      if (u.asset?.path) return finish(u.asset.path);
    };
    const off = useUploads.subscribe(check);
    const finish = (v: string | null) => {
      off();
      resolve(v);
    };
    check();
  });
}

export interface AddMediaOptions {
  /** put each file on the timeline (at `at`, one after the other) */
  place?: boolean;
  at?: number;
  layout?: Layout;
  handles?: (FileSystemFileHandleLike | null)[];
}

/**
 * Add files to the project: media files (video, photo, sound) play from the browser's own copy while they upload and,
 * with `place`, become media clips at once; other files (LUTs, fonts) upload as before.
 */
export function addMediaFiles(files: File[], project: string, opts: AddMediaOptions = {}) {
  const media = files.filter((f) => ['video', 'image', 'audio'].includes(assetKind(f)));
  const rest = files.filter((f) => !media.includes(f));
  if (rest.length) addFiles(rest, { purpose: 'asset', project });
  if (!media.length) return;
  const keys = addFiles(media, { purpose: 'asset', project, handles: opts.handles?.filter((_, i) => media.includes(files[i])) });
  const at = opts.at ?? playback.time;
  media.forEach((f, i) => {
    const t0 = performance.now();
    const timing: (typeof addTimings)[number] = { name: f.name, size: f.size, playable: false };
    addTimings.push(timing);
    const startAt = at;
    const local = probeLocal(f);
    void Promise.all([destOf(keys[i]), local]).then(([dest, lp]) => {
      if (!dest || useEditor.getState().projectId !== project) return;
      timing.local = Math.round(performance.now() - t0);
      timing.playable = !!lp.url;
      setLocalMedia(dest, { url: lp.url, kind: lp.kind, w: lp.w, h: lp.h, duration: lp.duration });
      if (!opts.place) return;
      const id = placeMedia(dest, startAt, { layout: opts.layout, duration: lp.duration, label: f.name.replace(/\.[^.]+$/, '') });
      timing.placed = Math.round(performance.now() - t0);
      if (id && !lp.url) toast(`${f.name}: making a playable copy (this browser cannot decode it); the clip shows as soon as it is ready`);
    });
  });
}

/** a media clip for a file of the project at `at` (its own length, inside the video); returns the clip id */
export function placeMedia(
  path: string,
  at = playback.time,
  o: { layout?: Layout; duration?: number | null; label?: string; sync?: { offset: number } | null; params?: Record<string, ParamValue>; row?: { track?: TrackId; newRow?: boolean } } = {},
) {
  const s = useEditor.getState();
  const kind = mediaKind(path);
  const total = s.duration || getDoc().plan.effects.reduce((m, c) => Math.max(m, c.end), 0) || 10;
  const start = o.sync ? Math.max(0, at) : Math.max(0, Math.min(at, total - 0.5));
  const len = kind === 'image' ? 5 : o.duration && o.duration > 0 ? o.duration : 5;
  const end = Math.min(total, start + len);
  const params = { ...newMediaParams(path, { layout: o.layout, sync: o.sync ?? null }), ...(o.params ?? {}) };
  return addEffect('media', start, { params, end, label: o.label, ...(o.row ?? {}) });
}

/** line a media clip up with the main video by sound (server: cross-correlation of the two sounds), one undo step */
export async function syncClip(clipId: string) {
  const s = useEditor.getState();
  const c = getDoc().plan.effects.find((x) => x.id === clipId);
  const id = s.projectId;
  if (!c || !id || !api().syncMedia) return;
  try {
    const r = await api().syncMedia!(id, { asset: String(c.src ?? '') });
    if (r.confidence < 0.25) {
      toast(`The sounds do not match clearly (confidence ${Math.round(r.confidence * 100)}%): are both recordings of the same moment? Set the offset by hand.`, 'error');
      return;
    }
    updateClipParams(clipId, { sync: '1', offset: Math.round(r.offset * 1000) / 1000, in: undefined, mute: (c.mute as ParamValue | undefined) ?? '1' }, `Synced by sound (${r.offset >= 0 ? '+' : ''}${r.offset.toFixed(3)} s)`);
    toast(`In sync with the main video (${r.offset >= 0 ? '+' : ''}${r.offset.toFixed(3)} s, confidence ${Math.round(r.confidence * 100)}%)`, 'success');
  } catch (e) {
    toast(`Could not sync: ${(e as Error).message}`, 'error');
  }
}

/** offset of a file against the main video: from a clip already synced on it, else measured by sound (server) */
async function offsetOf(path: string): Promise<number | null> {
  const known = getDoc().plan.effects.find((c) => c.fx === 'media' && String(c.sync ?? '') === '1' && String(c.src ?? '').toLowerCase() === path.toLowerCase());
  if (known) return Number(known.offset ?? 0) || 0;
  const id = useEditor.getState().projectId;
  if (!id || !api().syncMedia) return null;
  try {
    const r = await api().syncMedia!(id, { asset: path });
    if (r.confidence < 0.25) {
      toast(`The sounds do not match clearly (confidence ${Math.round(r.confidence * 100)}%): are both recordings of the same moment?`, 'error');
      return null;
    }
    return r.offset;
  } catch (e) {
    toast(`Could not sync: ${(e as Error).message}`, 'error');
    return null;
  }
}

/** a second recording of the same moment, in sync over the whole edit (picture in picture, its sound muted) */
export async function syncWhole(path: string, label?: string) {
  toast('Lining it up with the main video by sound…');
  const off = await offsetOf(path);
  if (off === null) return null;
  const total = useEditor.getState().duration;
  const id = placeMedia(path, 0, { layout: mediaKind(path) === 'audio' ? undefined : 'pip-br', sync: { offset: off }, duration: total, label });
  if (id) toast(`In sync with the main video (${off >= 0 ? '+' : ''}${off.toFixed(3)} s)`, 'success');
  return id;
}

/** show a recording instead of the main video from the playhead to the next cut (full frame, in sync, muted) */
export async function switchHere(path: string, label?: string) {
  const s = useEditor.getState();
  const t0 = playback.time;
  const cuts = s.project?.timeline?.cuts ?? [];
  const t1 = cuts.find((c) => c > t0 + 0.2) ?? s.duration;
  if (t1 - t0 < 0.1) return null;
  const off = await offsetOf(path);
  if (off === null) return null;
  return placeMedia(path, t0, { layout: 'full', sync: { offset: off }, duration: t1 - t0, label });
}
