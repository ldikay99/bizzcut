// Project assets (videos, photos, sounds, B-roll, music, LUTs): upload by button or drop, drag onto the timeline / the
// picture (a media clip there) or onto param fields, add to the selected clip. Videos, photos and sounds are usable at
// once: they play from the browser's own copy while they upload; each tile puts the file in the edit as a picture in
// picture, full frame, in sync with the main video (a second camera of the same moment), or as the main picture from the
// playhead to the next cut.
import { memo, useEffect, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ArrowLeftRight, AudioLines, Maximize2, PictureInPicture2, Plus, Upload } from 'lucide-react';
import type { Asset } from '../../api/types';
import { FileKindIcon } from '../../brand/FileIcons';
import { parseMedia, serializeMedia } from '../../model/media';
import { ASSET_EVENT, DND_ASSET, assetKind, formatBytes, useUploads } from '../../lib/uploads';
import { addMediaFiles, placeMedia, switchHere, syncWhole } from '../../lib/mediaAdd';
import { formatTime } from '../../model/time';
import { mediaSource, mediaVersion, onMediaSources } from '../../preview/mediaSources';
import { updateClipParams } from '../../state/actions';
import { playback } from '../../state/playback';
import { toast, useEditor, useSingleSelection } from '../../state/store';
import { refreshAssets } from '../../state/sync';
import { pickFiles } from '../upload/files';
import { UploadCard } from '../upload/UploadCard';
import { assetDuration } from './mediaActions';

const FILE_KEYS = ['source', 'file', 'lut', 'image', 'video', 'music', 'bg', 'broll', 'logo', 'audio'];

/** the art of a media tile: the middle frame of its filmstrip, the photo itself, or the kind's icon */
function Art({ a, kind }: { a: Asset; kind: string }) {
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

const AssetTile = memo(function AssetTile({ a, onUse, useLabel }: { a: Asset; onUse?(): void; useLabel?: string; v: number }) {
  const kind = a.media?.kind ?? assetKind({ name: a.name, type: a.type });
  const media = kind === 'video' || kind === 'image' || kind === 'audio';
  const m = a.media;
  const dur = assetDuration(a);
  const local = mediaSource(a.path);
  const making = m?.state === 'proxy' || (m && !m.web && m.kind === 'video' && !m.proxy && m.state !== 'ready' && m.state !== 'failed');
  const label = a.name.replace(/\.[^.]+$/, '');
  return (
    <div
      className="asset"
      draggable
      data-asset={a.name}
      onDragStart={(e) => {
        e.dataTransfer.setData(DND_ASSET, JSON.stringify(a));
        e.dataTransfer.setData('text/plain', a.name);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      title={`${a.name}\n${media ? 'Drag onto the timeline or the picture to put it in the edit, or onto a field in the inspector' : 'Drag onto a field in the inspector to use it'}`}
    >
      <div className="asset-art">
        <Art a={a} kind={kind} />
        {dur ? <span className="asset-dur mono">{formatTime(dur)}</span> : null}
        {making && (
          <span className="asset-prog" title="This browser cannot play the file: a light copy is being made">
            <i style={{ width: `${Math.round((m?.progress ?? 0) * 100)}%` }} />
          </span>
        )}
        {m?.state === 'failed' && <span className="asset-bad">cannot be read</span>}
      </div>
      <div className="asset-name ellipsis">{a.name}</div>
      <div className="row between">
        <span className="muted small">{a.size ? formatBytes(a.size) : kind}</span>
        {onUse && (
          <button className="icon-btn" title={useLabel} onClick={onUse}>
            <Plus size={13} />
          </button>
        )}
      </div>
      {media && m?.state !== 'failed' && (
        <div className="asset-actions" role="group" aria-label={`Put ${a.name} in the edit`}>
          {kind !== 'audio' && (
            <button className="icon-btn" title="Picture in picture at the playhead" onClick={() => placeMedia(a.path, playback.time, { layout: 'pip-br', duration: dur, label })}>
              <PictureInPicture2 size={13} />
            </button>
          )}
          {kind !== 'audio' && (
            <button className="icon-btn" title="Full frame at the playhead (a cutaway)" onClick={() => placeMedia(a.path, playback.time, { layout: 'full', duration: dur, label })}>
              <Maximize2 size={13} />
            </button>
          )}
          {kind === 'audio' && (
            <button className="icon-btn" title="Add the sound at the playhead" onClick={() => placeMedia(a.path, playback.time, { duration: dur, label })}>
              <Plus size={13} />
            </button>
          )}
          {kind !== 'image' && (m?.has_audio ?? local?.has_audio ?? true) && (
            <button className="icon-btn" title="Sync with the main video by sound: a second recording of the same moment, over the whole edit" onClick={() => void syncWhole(a.path, label)}>
              <AudioLines size={13} />
            </button>
          )}
          {kind === 'video' && (
            <button className="icon-btn" title="Show it instead of the main video from the playhead to the next cut (in sync)" onClick={() => void switchHere(a.path, label)}>
              <ArrowLeftRight size={13} />
            </button>
          )}
        </div>
      )}
    </div>
  );
});

export function AssetsSection() {
  const id = useEditor((s) => s.projectId);
  const assets = useEditor((s) => s.assets);
  const catalog = useEditor((s) => s.catalog);
  const clip = useSingleSelection();
  const v = useSyncExternalStore(onMediaSources, mediaVersion); // local copies and server media arriving
  const uploads = useUploads(useShallow((s) => s.items.filter((u) => u.purpose === 'asset' && u.project === id && u.state !== 'done')));

  // a finished upload shows up at once, then the list is refreshed from the server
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

  const spec = clip ? catalog.get(clip.fx) : undefined;
  const mediaKey = spec?.params.find((p) => p.type === 'media')?.key;
  const fileKey = spec?.params.find((p) => FILE_KEYS.includes(p.key))?.key;
  const use = (a: Asset) => {
    if (!clip) return;
    if (clip.fx === 'media') updateClipParams(clip.id, { src: a.path }, 'Changed the file');
    else if (mediaKey) {
      const items = parseMedia(clip[mediaKey]);
      items.push({ kind: 'path', path: a.path, raw: a.path });
      updateClipParams(clip.id, { [mediaKey]: serializeMedia(items) }, 'Add asset');
    } else if (fileKey) updateClipParams(clip.id, { [fileKey]: a.path }, 'Set file');
    toast(`${a.name} added to ${spec?.label ?? clip.fx}`);
  };
  const canUse = !!clip && !!(mediaKey || fileKey);

  return (
    <>
      <h3 className="form-title row between">
        Assets
        <button
          className="btn btn-small"
          disabled={!id}
          onClick={async () => {
            const p = await pickFiles('any');
            if (id && p.files.length) addMediaFiles(p.files, id, { handles: p.handles });
          }}
        >
          <Upload size={12} /> Upload
        </button>
      </h3>
      {uploads.map((u) => (
        <UploadCard key={u.key} u={u} compact />
      ))}
      {!assets.length && !uploads.length && (
        <div className="asset-empty muted small">
          Drop videos, photos, sounds, music or LUTs anywhere in the editor to add them to this project - on the player or the timeline to put them in the edit right away.
        </div>
      )}
      {assets.length > 0 && (
        <div className="asset-grid">
          {assets.map((a) => (
            <AssetTile key={a.path} a={a} v={v} onUse={canUse ? () => use(a) : undefined} useLabel={canUse ? `Use in ${spec?.label ?? clip?.fx}` : undefined} />
          ))}
        </div>
      )}
    </>
  );
}
