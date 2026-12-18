// Drop target for a param field: takes an asset dragged from the Media panel, or files from the desktop (uploaded
// as project assets first). The page-wide drop layer leaves drops handled here alone.
import { useState } from 'react';
import type { Asset } from '../../api/types';
import { DND_ASSET, uploadAssets } from '../../lib/uploads';
import { toast, useEditor } from '../../state/store';
import { markHandled } from './DropLayer';
import { droppedFiles, hasFiles } from './files';

export function readAssetDrag(dt: DataTransfer): Asset | null {
  try {
    const raw = dt.getData(DND_ASSET);
    return raw ? (JSON.parse(raw) as Asset) : null;
  } catch {
    return null;
  }
}

export function AssetDrop({ onAssets, children, label = 'Drop to use here' }: { onAssets(a: Asset[]): void; children: React.ReactNode; label?: string }) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const accepts = (dt: DataTransfer) => [...dt.types].includes(DND_ASSET) || hasFiles(dt);
  return (
    <div
      className={`asset-drop ${over ? 'over' : ''} ${busy ? 'busy' : ''}`}
      data-drop-label={busy ? 'Uploading…' : label}
      onDragOver={(e) => {
        if (!accepts(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!over) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!accepts(e.dataTransfer)) return;
        e.preventDefault();
        markHandled(e);
        const a = readAssetDrag(e.dataTransfer);
        if (a) return onAssets([a]);
        const project = useEditor.getState().projectId;
        if (!project) return;
        void droppedFiles(e.dataTransfer).then(async (p) => {
          if (!p.files.length) return;
          setBusy(true);
          try {
            onAssets(await uploadAssets(p.files, project, p.handles));
          } catch (err) {
            toast(`Upload failed: ${(err as Error).message}`, 'error');
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      {children}
    </div>
  );
}
