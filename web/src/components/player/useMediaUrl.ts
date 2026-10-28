import { api } from '../../api';
import { useEditor } from '../../state/store';

/** Media the player shows: the draft preview when present (and chosen), else the cut. */
export function useMediaUrl() {
  const id = useEditor((s) => s.projectId);
  const media = useEditor((s) => s.project?.media);
  const pref = useEditor((s) => s.previewSource);
  const cutUrl = id ? api().mediaUrl(id, media?.cut) : null;
  const previewUrl = id ? api().mediaUrl(id, media?.preview) : null;
  const usePreview = pref === 'preview' ? !!previewUrl : pref === 'cut' ? false : !!previewUrl;
  return { cutUrl, previewUrl, url: usePreview ? previewUrl : cutUrl, isPreview: usePreview };
}
