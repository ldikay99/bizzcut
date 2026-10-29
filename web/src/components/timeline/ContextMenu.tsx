import { useEffect, useRef } from 'react';
import * as A from '../../state/actions';
import { addRowOf, closeGapsAt, deleteSelectedPieces, moveRowTo, setPieceAudioFrom, splitPieceAtPlayhead } from '../../state/pieces';
import { getDoc, useEditor } from '../../state/store';
import { layoutEdl } from '../../model/edl';
import { groupRows, rowById } from '../../model/rows';
import { TRACK_BY_ID, kindOf } from '../../model/tracks';
import type { RowUi } from './TrackHeader';

/** Right-click menu: clips, a Video / Voice piece (`piece` = its index), a gap of the footage (`gap` = the index of the
 *  piece after it) or a row (`row` = its id). */
export function ContextMenu({ x, y, onClose, piece, gap, row, rowUi }: { x: number; y: number; onClose(): void; piece?: number; gap?: number; row?: string; rowUi?: RowUi }) {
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
  const item = (label: string, kbd: string, fn: () => void, disabled = false, title?: string) => (
    <button
      className="menu-item"
      role="menuitem"
      disabled={disabled}
      title={title}
      onClick={() => {
        fn();
        onClose();
      }}
    >
      <span>{label}</span>
      {kbd && <kbd>{kbd}</kbd>}
    </button>
  );
  const left = Math.min(x, window.innerWidth - 240);
  const top = Math.min(y, window.innerHeight - 280);

  if (row !== undefined && rowUi) {
    const plan = getDoc().plan;
    const r = rowById(plan, row);
    if (!r) return null;
    const rows = groupRows(plan, r.group);
    const i = rows.findIndex((x) => x.id === row);
    const n = plan.effects.filter((c) => c.track === row).length;
    const def = TRACK_BY_ID[r.kind];
    return (
      <div className="menu" ref={ref} style={{ left, top }} role="menu" aria-label={`${r.name} row`}>
        <div className="menu-head muted small">
          {r.name} · {n ? `${n} clip${n === 1 ? '' : 's'}` : 'empty'}
        </div>
        {item('Rename', 'F2', () => rowUi.rename(row))}
        {item('Move up (draws over the row above)', 'Alt+Up', () => moveRowTo(row, i - 1), i <= 0)}
        {item('Move down', 'Alt+Down', () => moveRowTo(row, i + 1), i >= rows.length - 1)}
        {item('Move to the top', '', () => moveRowTo(row, 0), i <= 0)}
        {item('Move to the bottom', '', () => moveRowTo(row, rows.length - 1), i >= rows.length - 1)}
        <div className="menu-sep" />
        {def.multi && item(`New ${def.label} row on top`, '', () => addRowOf(r.kind))}
        {item(
          n ? `Delete the row and its ${n} clip${n === 1 ? '' : 's'}` : 'Delete the row',
          'Del',
          () => rowUi.remove(row),
          r.base,
          r.base ? 'The original row of a kind stays (rename or hide it instead)' : undefined,
        )}
      </div>
    );
  }

  if (gap !== undefined) {
    const n = (getDoc().edl?.segments ?? []).filter((s) => Number(s.gap_before ?? 0) > 0).length;
    return (
      <div className="menu" ref={ref} style={{ left, top }} role="menu">
        <div className="menu-head muted small">Gap in the video</div>
        {item('Close this gap (ripple)', 'Del', () => void closeGapsAt([gap]))}
        {item(`Close all gaps (${n})`, '', () => void closeGapsAt('all'), n === 0)}
      </div>
    );
  }

  if (piece !== undefined) {
    const doc = getDoc();
    const p = doc.edl ? layoutEdl(doc.edl)[piece] : undefined;
    const isUnlinked = unlinked.includes(piece) || !!p?.audioOffset;
    return (
      <div className="menu" ref={ref} style={{ left, top }} role="menu">
        <div className="menu-head muted small">Video piece {piece + 1}</div>
        {item('Split at playhead', 'S', () => void splitPieceAtPlayhead())}
        {item('Lift (leave a gap)', 'Del', () => void deleteSelectedPieces(false))}
        {item('Ripple delete (later clips follow)', 'Shift+Del', () => void deleteSelectedPieces(true))}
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

  const sel = useEditor.getState().selection;
  const kinds = new Set(getDoc().plan.effects.filter((c) => sel.includes(c.id)).map((c) => kindOf(c.track)));
  const moveKind = kinds.size === 1 ? [...kinds][0] : null;
  return (
    <div className="menu" ref={ref} style={{ left, top }} role="menu">
      <div className="menu-head muted small">{n} clip{n === 1 ? '' : 's'}</div>
      {item('Split at playhead', 'S', A.splitAtPlayhead)}
      {item('Duplicate', 'Ctrl+D', A.duplicateSelected)}
      {item('Copy', 'Ctrl+C', () => A.copySelected())}
      {item('Cut', 'Ctrl+X', () => A.copySelected(true))}
      {item('Paste at playhead', 'Ctrl+V', () => void A.paste())}
      {item('Enable / disable', 'E', A.toggleEnabledSelected)}
      {moveKind && TRACK_BY_ID[moveKind].multi && item(`Move to a new ${TRACK_BY_ID[moveKind].label} row`, '', () => A.moveToNewRow(sel, moveKind))}
      {item('Delete', 'Del', A.deleteSelected)}
    </div>
  );
}
