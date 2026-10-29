// Project assets (videos, photos, sounds, B-roll, music, LUTs) as the Media panel's bin uses them: the art of a file,
// the live list (a finished upload shows up at once), and "use this file in the selected clip". The files themselves are
// listed by the bin (MediaPanel.tsx), together with everything else the edit contains.
import { useEffect, useSyncExternalStore } from 'react';
import type { Asset } from '../../api/types';
import { FileKindIcon } from '../../brand/FileIcons';
import { parseMedia, serializeMedia } from '../../model/media';
import { ASSET_EVENT } from '../../lib/uploads';
import { mediaSource, mediaVersion, onMediaSources } from '../../preview/mediaSources';
import { updateClipParams } from '../../state/actions';
import { toast, useEditor, useSingleSelection } from '../../state/store';
import { refreshAssets } from '../../state/sync';

const FILE_KEYS = ['source', 'file', 'lut', 'image', 'video', 'music', 'bg', 'broll', 'logo', 'audio'];

/** the art of a media tile: the middle frame of its filmstrip, the photo itself, or the kind's icon */
export function Art({ a, kind }: { a: Asset; kind: string }) {
  const src = mediaSource(a.path);
  const strip = src?.strip ?? null;
  if (kind === 'video' && strip) {
    const j = Math.floor(strip.n / 2);
    return (
      <div
        className="asset-strip"
        style={{ backgroundImage: `url("${strip.url}")`, backgroundSize: `${strip.n * 100}% 100%`, backgroundPosition: `${(j / Math.max(1, strip.n - 1)) * 100}% 0` }}
      />
    );
  }
  if (kind === 'image' && (src?.url || a.url)) return <img src={src?.url ?? a.url!} alt="" draggable={false} />;
  return <FileKindIcon kind={kind as never} size={30} />;
}

/** a finished upload shows up at once, then the list is refreshed from the server; returns a version that changes as local copies / server media arrive */
export function useAssetEvents(): number {
  const id = useEditor((s) => s.projectId);
  const v = useSyncExternalStore(onMediaSources, mediaVersion);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ project?: string; asset?: Asset }>).detail;
      if (!id || d.project !== id) return;
      if (d.asset) useEditor.setState((s) => ({ assets: [...s.assets.filter((x) => x.path !== d.asset!.path), d.asset!] }));
      void refreshAssets(id);
    };
    window.addEventListener(ASSET_EVENT, on);
    return () => window.removeEventListener(ASSET_EVENT, on);
  }, [id]);
  return v;
}

/** "use this file in the selected clip": its media list, or its file field (null when the selection has none) */
export function useUseFile(): { label: string; use(path: string, name: string): void } | null {
  const catalog = useEditor((s) => s.catalog);
  const clip = useSingleSelection();
  const spec = clip ? catalog.get(clip.fx) : undefined;
  const mediaKey = spec?.params.find((p) => p.type === 'media')?.key;
  const fileKey = spec?.params.find((p) => FILE_KEYS.includes(p.key))?.key;
  if (!clip || !(mediaKey || fileKey)) return null;
  return {
    label: `Use in ${spec?.label ?? clip.fx}`,
    use: (path, name) => {
      if (clip.fx === 'media') updateClipParams(clip.id, { src: path }, 'Changed the file');
      else if (mediaKey) {
        const items = parseMedia(clip[mediaKey]);
        items.push({ kind: 'path', path, raw: path });
        updateClipParams(clip.id, { [mediaKey]: serializeMedia(items) }, 'Add asset');
      } else if (fileKey) updateClipParams(clip.id, { [fileKey]: path }, 'Set file');
      toast(`${name} added to ${spec?.label ?? clip.fx}`);
    },
  };
}
