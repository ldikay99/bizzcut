// Page-wide file drop: an overlay appears while files are dragged over the window. It does not catch pointer
// events, so specific targets underneath (a param field, the media panel) can take the drop first; anything not
// handled there lands here.
import { useEffect, useRef, useState } from 'react';
import { BrandMark } from '../../brand/Brand';
import type { Picked } from './files';
import { droppedFiles, hasFiles } from './files';

export function DropLayer({ title, hint, onFiles, enabled = true }: { title: string; hint?: string; onFiles(p: Picked, at: { x: number; y: number }): void; enabled?: boolean }) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const cb = useRef(onFiles);
  cb.current = onFiles;
  useEffect(() => {
    if (!enabled) return;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth.current++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(false);
    };
    const overFn = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault(); // allow dropping anywhere
      if (e.dataTransfer && !e.defaultPrevented) e.dataTransfer.dropEffect = 'copy';
    };
    const drop = (e: DragEvent) => {
      depth.current = 0;
      setOver(false);
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault(); // never let the browser navigate to the file
      if ((e as DragEvent & { reelHandled?: boolean }).reelHandled) return; // a drop target took it
      const at = { x: e.clientX, y: e.clientY };
      void droppedFiles(e.dataTransfer!).then((p) => p.files.length && cb.current(p, at));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', overFn);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', overFn);
      window.removeEventListener('drop', drop);
    };
  }, [enabled]);
  if (!over) return null;
  return (
    <div className="drop-layer" aria-hidden>
      <div className="drop-card">
        <BrandMark size={44} />
        <div className="drop-title">{title}</div>
        {hint && <div className="muted small">{hint}</div>}
      </div>
    </div>
  );
}

/** Mark a native drop event as handled by a specific target (the page-wide layer then ignores it). */
export function markHandled(e: { nativeEvent: Event }) {
  (e.nativeEvent as Event & { reelHandled?: boolean }).reelHandled = true;
}
