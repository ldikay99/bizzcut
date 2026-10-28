// Project assets (uploaded B-roll, images, music, LUTs): upload by button or drop, drag onto param fields,
// or add to the selected clip.
import { memo, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Plus, Upload } from 'lucide-react';
import type { Asset } from '../../api/types';
import { FileKindIcon } from '../../brand/FileIcons';
import { parseMedia, serializeMedia } from '../../model/media';
import { ASSET_EVENT, DND_ASSET, addFiles, assetKind, formatBytes, useUploads } from '../../lib/uploads';
import { updateClipParams } from '../../state/actions';
import { toast, useEditor, useSingleSelection } from '../../state/store';
import { refreshAssets } from '../../state/sync';
import { pickFiles } from '../upload/files';
import { UploadCard } from '../upload/UploadCard';

const FILE_KEYS = ['source', 'file', 'lut', 'image', 'video', 'music', 'bg', 'broll', 'logo', 'audio'];

const AssetTile = memo(function AssetTile({ a, onUse, useLabel }: { a: Asset; onUse?(): void; useLabel?: string }) {
  const kind = assetKind({ name: a.name, type: a.type });
  return (
    <div
      className="asset"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DND_ASSET, JSON.stringify(a));
        e.dataTransfer.setData('text/plain', a.name);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      title={`${a.name}\nDrag onto a field in the inspector to use it`}
    >
      <div className="asset-art">
        {kind === 'image' && a.url ? <img src={a.url} alt="" draggable={false} /> : <FileKindIcon kind={kind} size={30} />}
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
    </div>
  );
});

export function AssetsSection() {
  const id = useEditor((s) => s.projectId);
  const assets = useEditor((s) => s.assets);
  const catalog = useEditor((s) => s.catalog);
  const clip = useSingleSelection();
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
    if (mediaKey) {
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
            if (id && p.files.length) addFiles(p.files, { purpose: 'asset', project: id, handles: p.handles });
          }}
        >
          <Upload size={12} /> Upload
        </button>
      </h3>
      {uploads.map((u) => (
        <UploadCard key={u.key} u={u} compact />
      ))}
      {!assets.length && !uploads.length && (
        <div className="asset-empty muted small">Drop images, B-roll, music or LUTs anywhere in the editor to add them to this project.</div>
      )}
      {assets.length > 0 && (
        <div className="asset-grid">
          {assets.map((a) => (
            <AssetTile key={a.path} a={a} onUse={canUse ? () => use(a) : undefined} useLabel={canUse ? `Add to ${spec?.label ?? clip?.fx}` : undefined} />
          ))}
        </div>
      )}
    </>
  );
}
