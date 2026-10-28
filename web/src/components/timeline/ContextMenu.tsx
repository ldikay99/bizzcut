import { useEffect, useRef } from 'react';
import * as A from '../../state/actions';
import { deleteSelectedPieces, setPieceAudioFrom, splitPieceAtPlayhead } from '../../state/pieces';
import { getDoc, useEditor } from '../../state/store';
import { layoutEdl } from '../../model/edl';

/** Right-click menu: clips, or a Video / Voice piece (`piece` = its index). */
export function ContextMenu({ x, y, onClose, piece }: { x: number; y: number; onClose(): void; piece?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const n = useEditor((s) => s.selection.length);
  const unlinked = useEditor((s) => s.unlinkedPieces);
  useEffect(() => {
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  const item = (label: string, kbd: string, fn: () => void) => (
    <button
      className="menu-item"
      onClick={() => {
        fn();
        onClose();
      }}
    >
      <span>{label}</span>
      <kbd>{kbd}</kbd>
    </button>
  );
  const left = Math.min(x, window.innerWidth - 240);
  const top = Math.min(y, window.innerHeight - 280);

  if (piece !== undefined) {
    const doc = getDoc();
    const p = doc.edl ? layoutEdl(doc.edl)[piece] : undefined;
    const isUnlinked = unlinked.includes(piece) || !!p?.audioOffset;
    return (
      <div className="menu" ref={ref} style={{ left, top }} role="menu">
        <div className="menu-head muted small">Video piece {piece + 1}</div>
        {item('Split at playhead', 'S', () => void splitPieceAtPlayhead())}
        {item('Delete (later clips follow)', 'Del', () => void deleteSelectedPieces())}
        <div className="menu-sep" />
        {item(isUnlinked ? 'Link the voice back' : 'Unlink the voice (fix sync)', 'Alt+click', () => {
          if (isUnlinked) {
            useEditor.setState((s) => ({ unlinkedPieces: s.unlinkedPieces.filter((i) => i !== piece) }));
            if (p?.audioOffset) setPieceAudioFrom(getDoc(), piece, { audio_offset: 0 }, `Linked the voice of piece ${piece + 1} back`);
          } else useEditor.setState((s) => ({ unlinkedPieces: [...s.unlinkedPieces, piece] }));
        })}
        {item(p?.muteAudio ? 'Unmute this voice' : 'Mute this voice', '', () =>
          setPieceAudioFrom(getDoc(), piece, { mute_audio: !p?.muteAudio }, `${p?.muteAudio ? 'Unmuted' : 'Muted'} the voice of piece ${piece + 1}`),
        )}
      </div>
    );
  }

  return (
    <div className="menu" ref={ref} style={{ left, top }} role="menu">
      <div className="menu-head muted small">{n} clip{n === 1 ? '' : 's'}</div>
      {item('Split at playhead', 'S', A.splitAtPlayhead)}
      {item('Duplicate', 'Ctrl+D', A.duplicateSelected)}
      {item('Copy', 'Ctrl+C', () => A.copySelected())}
      {item('Cut', 'Ctrl+X', () => A.copySelected(true))}
      {item('Paste at playhead', 'Ctrl+V', () => void A.paste())}
      {item('Enable / disable', 'E', A.toggleEnabledSelected)}
      {item('Delete', 'Del', A.deleteSelected)}
    </div>
  );
}
