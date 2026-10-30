import { useMemo, useSyncExternalStore } from 'react';
import { api } from '../../api';
import { cutIsCurrent } from '../../model/edlMap';
import { selectDoc, useEditor } from '../../state/store';
import { usePlayerUi } from './playerUi';
import { localMediaUrl, onLocalMedia } from '../../lib/mediaCache';

let cached = 0;
const subscribeCached = (fn: () => void) => onLocalMedia(() => { cached++; fn(); });
const cachedVersion = () => cached;

/**
 * Media the player shows: the draft preview when present (and chosen), else the cut. When the Video pieces were
 * edited and cut.mp4 is not rebuilt yet (`cutStale`), the SOURCE is played through the edited pieces instead
 * (`liveSource`), so the edit shows at once; a source the browser cannot play keeps the old cut (`updatingCut`).
 * A new project opens before its first cut exists: the same live playback of the source until it is there.
 */
export function useMediaUrl() {
  const id = useEditor((s) => s.projectId);
  const media = useEditor((s) => s.project?.media);
  const pref = useEditor((s) => s.previewSource);
  const edl = useEditor((s) => selectDoc(s).edl);
  const tl = useEditor((s) => s.project?.timeline);
  const fps = useEditor((s) => s.fps);
  const failed = usePlayerUi((s) => s.sourceFailed);
  // the light playback copy plays from memory once downloaded (lib/mediaCache): seeks never wait for the network
  useSyncExternalStore(subscribeCached, cachedVersion);
  const cutUrl = id ? localMediaUrl(api().mediaUrl(id, media?.cut)) : null;
  const previewUrl = id ? api().mediaUrl(id, media?.preview) : null;
  const sourceUrl = id ? api().mediaUrl(id, media?.source ?? null) : null;
  // no cut yet (a new project while its first cut is encoded) counts as stale: the source plays through the pieces
  const cutStale = useMemo(() => (cutUrl ? !cutIsCurrent(edl, tl, fps) : !!edl?.segments?.length), [cutUrl, edl, tl, fps]);
  const usePreview = pref === 'preview' ? !!previewUrl : pref === 'cut' ? false : !!previewUrl;
  const liveSource = !usePreview && cutStale && !!sourceUrl && failed !== sourceUrl;
  return {
    cutUrl,
    previewUrl,
    sourceUrl,
    url: usePreview ? previewUrl : liveSource ? sourceUrl : cutUrl,
    isPreview: usePreview,
    cutStale,
    liveSource,
    updatingCut: cutStale && !liveSource && !usePreview,
  };
}
