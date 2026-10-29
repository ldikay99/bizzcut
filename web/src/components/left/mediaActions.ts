// An asset dragged from the Media panel onto the timeline or the picture becomes a media clip there.
import type { Asset, TrackId } from '../../api/types';
import { placeMedia } from '../../lib/mediaAdd';
import { mediaKind } from '../../model/mediaClip';
import { mediaSource } from '../../preview/mediaSources';

/** length of a file of the project as far as the editor knows it (server probe, else the browser's own) */
export function assetDuration(a: Pick<Asset, 'path' | 'media'>): number | null {
  return a.media?.duration ?? mediaSource(a.path)?.duration ?? null;
}

/** a DND_ASSET payload dropped at edit time t (row: the row under the pointer, or a new one) */
export function dropAsset(json: string, t: number, row: { track?: TrackId; newRow?: boolean } = {}) {
  let a: Asset;
  try {
    a = JSON.parse(json) as Asset;
  } catch {
    return;
  }
  if (!a?.path || !['video', 'image', 'audio'].includes(a.media?.kind ?? mediaKind(a.path))) return;
  placeMedia(a.path, t, { duration: assetDuration(a), label: a.name.replace(/\.[^.]+$/, ''), row });
}
