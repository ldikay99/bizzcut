// What the live preview plays for a media clip's file (src path): the file itself when the browser decodes it, its
// proxy while / once the server made one, or - right after a drop, while the file is still uploading - the local file
// itself (a blob URL: the clip plays at once, whatever its size). Fed by the editor (assets list, uploads); read by
// the media effect (fx/media.ts) and the timeline's clip art.
export interface MediaSource {
  /** URL to play / show; null: known but not playable yet (a proxy is being made) */
  url: string | null;
  kind?: 'video' | 'image' | 'audio';
  w?: number | null;
  h?: number | null;
  duration?: number | null;
  /** an image with see-through pixels */
  alpha?: boolean;
  has_audio?: boolean;
  /** 0-1 while the server makes a playable copy */
  progress?: number;
  /** filmstrip and waveform for the timeline */
  strip?: { url: string; n: number; fw: number; fh: number } | null;
  peaks?: string | null;
}

const local = new Map<string, MediaSource>();
const served = new Map<string, MediaSource>();
const listeners = new Set<() => void>();
let version = 0;

export const mediaKey = (p: string) => p.replace(/\\/g, '/').toLowerCase();

function changed() {
  version++;
  for (const f of listeners) f();
}

/** a file still on this machine (just dropped / uploading): played from the browser's own copy */
export function setLocalMedia(path: string, src: MediaSource) {
  local.set(mediaKey(path), src);
  changed();
}

export function dropLocalMedia(path: string) {
  const k = mediaKey(path);
  const s = local.get(k);
  if (!s) return;
  if (s.url?.startsWith('blob:')) URL.revokeObjectURL(s.url);
  local.delete(k);
  changed();
}

/** the server's view of the project's files (assets list / asset events) */
export function setServedMedia(path: string, src: MediaSource) {
  served.set(mediaKey(path), src);
  changed();
}

/** what to play for a src: the local copy first (instant), else what the server serves; undefined = unknown file */
export function mediaSource(path: string): MediaSource | undefined {
  const k = mediaKey(path);
  const l = local.get(k);
  const s = served.get(k);
  if (l && s) return { ...s, ...l, strip: s.strip ?? l.strip, peaks: s.peaks ?? l.peaks, url: l.url ?? s.url };
  return l ?? s;
}

export function onMediaSources(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const mediaVersion = () => version;
