// `media` params: "|" separated items - "@12.5" (frame of this video), "clip.mp4@3" (another clip from t),
// or a path (image, video or folder).

export type MediaItem =
  | { kind: 'frame'; t: number; raw: string }
  | { kind: 'clip'; src: string; t: number; raw: string }
  | { kind: 'path'; path: string; raw: string };

export function parseMedia(v: unknown): MediaItem[] {
  if (v === null || v === undefined) return [];
  const s = String(v).trim();
  if (!s) return [];
  return s.split('|').map((part): MediaItem => {
    const raw = part.trim();
    const m = /^(.*)@(-?\d+(?:\.\d+)?)$/.exec(raw);
    if (m) {
      const t = Number(m[2]);
      return m[1] ? { kind: 'clip', src: m[1], t, raw } : { kind: 'frame', t, raw };
    }
    return { kind: 'path', path: raw, raw };
  });
}

export function formatMediaItem(it: MediaItem): string {
  if (it.kind === 'frame') return `@${+it.t.toFixed(3)}`;
  if (it.kind === 'clip') return `${it.src}@${+it.t.toFixed(3)}`;
  return it.path;
}

export function serializeMedia(items: MediaItem[]): string {
  return items.map(formatMediaItem).filter(Boolean).join('|');
}

/** "a|b|c" line lists (multiline text params). */
export function splitLines(v: unknown): string[] {
  const s = v === null || v === undefined ? '' : String(v);
  return s === '' ? [] : s.split('|');
}

export function joinLines(lines: string[]): string {
  return lines.map((l) => l.replace(/\|/g, '/')).join('|');
}
