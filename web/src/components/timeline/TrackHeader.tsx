// Lane header, Premiere-style: icon + name, then eye (hide), lock, M (mute), S (solo) for picture lanes; M and a
// volume slider for audio lanes. Every switch is an undoable edit of plan.tracks. Rows also have a menu (rename,
// reorder, add, delete), a double-click rename and keys while the header has the focus: F2 / Enter rename, Alt +
// arrows move the row, Delete removes an added row; dragging the header reorders rows inside their group.
import { memo, useEffect, useRef } from 'react';
import { Eye, EyeOff, GripVertical, Lock, MoreHorizontal, Unlock } from 'lucide-react';
import type { TrackState } from '../../model/trackState';
import type { LaneKey } from '../../model/trackState';
import type { Row } from '../../model/rows';
import { sealHistory } from '../../state/actions';
import { moveRowTo, renameRowTo, setLane } from '../../state/pieces';
import { capturePointer } from '../../lib/pointer';

/** Row commands that need the timeline (its menu, the rename field, the delete confirmation). */
export interface RowUi {
  menu(id: string, x: number, y: number): void;
  rename(id: string | null): void;
  remove(id: string): void;
}

interface Props {
  lane: LaneKey | 'video';
  name: string;
  icon: React.ReactNode;
  color: string;
  st?: TrackState;
  kind: 'picture' | 'audio' | 'base';
  count?: number;
  extra?: React.ReactNode;
  title?: string;
  /** a timeline row: menu, rename, reorder */
  row?: Row;
  /** position in its group and the group's size (keyboard moves) */
  index?: number;
  groupSize?: number;
  ui?: RowUi;
  renaming?: boolean;
  /** shares its stacking position with a neighbour (older plans: Overlay, Text and Captions mix by clip order) */
  tied?: boolean;
}

function Gain({ lane, db }: { lane: LaneKey; db: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  const MIN = -24;
  const MAX = 12;
  const pct = ((db - MIN) / (MAX - MIN)) * 100;
  const set = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const v = MIN + ((clientX - r.left) / r.width) * (MAX - MIN);
    setLane(lane, { gain_db: Math.round(v * 2) / 2 }, `gain:${lane}`);
  };
  return (
    <div
      ref={ref}
      className="lane-gain"
      role="slider"
      tabIndex={0}
      aria-label="Lane volume"
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      aria-valuenow={db}
      aria-valuetext={`${db} dB`}
      title={`Volume ${db > 0 ? '+' : ''}${db} dB (double-click: 0 dB, arrows: 0.5 dB)`}
      onPointerDown={(e) => {
        e.stopPropagation();
        drag.current = true;
        capturePointer(e.currentTarget, e.pointerId);
        set(e.clientX);
      }}
      onPointerMove={(e) => drag.current && set(e.clientX)}
      onPointerUp={() => {
        drag.current = false;
        sealHistory();
      }}
      onDoubleClick={() => setLane(lane, { gain_db: 0 })}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.5 : 0;
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        setLane(lane, { gain_db: Math.max(MIN, Math.min(MAX, db + d)) }, `gain:${lane}`);
      }}
    >
      <div className="lane-gain-zero" style={{ left: `${((0 - MIN) / (MAX - MIN)) * 100}%` }} />
      <div className="lane-gain-thumb" style={{ left: `${pct}%` }} />
    </div>
  );
}

function RenameField({ row, ui }: { row: Row; ui: RowUi }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save && ref.current) renameRowTo(row.id, ref.current.value);
    ui.rename(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.track-head[data-row="${row.id}"]`)?.focus());
  };
  return (
    <input
      ref={ref}
      className="track-rename"
      defaultValue={row.name}
      maxLength={40}
      aria-label={`Name of the row ${row.name}`}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

export const TrackHeader = memo(function TrackHeader({ lane, name, icon, color, st, kind, count, extra, title, row, index = 0, groupSize = 1, ui, renaming, tied }: Props) {
  const isLane = lane !== 'video';
  const L = lane as LaneKey;
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!row || !ui || e.target !== e.currentTarget) return;
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === 'F2' || (e.key === 'Enter' && !e.altKey)) {
      handled();
      ui.rename(row.id);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      handled();
      moveRowTo(row.id, index + (e.key === 'ArrowUp' ? -1 : 1));
      // the header re-renders at its new place: keep the keyboard on it
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`.track-head[data-row="${row.id}"]`)?.focus());
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !row.base) {
      handled();
      ui.remove(row.id);
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      handled();
      const r = e.currentTarget.getBoundingClientRect();
      ui.menu(row.id, r.left + 24, r.bottom);
    }
  };
  return (
    <div
      className={`lane-head track-head ${st && !st.visible ? 'off' : ''} ${row ? 'row-head' : ''} ${tied ? 'tied' : ''}`}
      title={title}
      data-row={row?.id}
      tabIndex={row ? 0 : undefined}
      role={row ? 'group' : undefined}
      aria-label={row ? `${name} row, ${index + 1} of ${groupSize} in its group, ${count ? `${count} clips` : 'empty'}` : undefined}
      onKeyDown={row ? onKeyDown : undefined}
      onDoubleClick={row && ui ? (e) => !(e.target as HTMLElement).closest('button, input') && ui.rename(row.id) : undefined}
      onContextMenu={
        row && ui
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              ui.menu(row.id, e.clientX, e.clientY);
            }
          : undefined
      }
    >
      {row && groupSize > 1 && (
        <span className="track-grip" aria-hidden>
          <GripVertical size={11} />
        </span>
      )}
      <span className="track-icon" style={{ color }}>
        {icon}
      </span>
      {row && ui && renaming ? (
        <RenameField row={row} ui={ui} />
      ) : (
        <span className="track-name ellipsis">
          {name}
          {count ? <span className="muted small"> {count}</span> : null}
        </span>
      )}
      {extra}
      {isLane && st && (
        <span className="track-btns" onPointerDown={(e) => e.stopPropagation()}>
          {kind === 'picture' && (
            <button
              className={`tbtn ${st.hidden ? 'on-warn' : ''}`}
              title={st.hidden ? `Show the ${name} lane` : `Hide the ${name} lane (not drawn, not rendered)`}
              aria-pressed={st.hidden}
              onClick={() => setLane(L, { hidden: !st.hidden })}
            >
              {st.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
          )}
          {kind !== 'base' && (
            <button className={`tbtn ${st.locked ? 'on' : ''}`} title={st.locked ? 'Unlock lane' : 'Lock lane (no edits, no ripple)'} aria-pressed={st.locked} onClick={() => setLane(L, { lock: !st.locked })}>
              {st.locked ? <Lock size={12} /> : <Unlock size={12} />}
            </button>
          )}
          <button className={`tbtn txt ${st.muted ? 'on-warn' : ''}`} title={st.muted ? `Unmute ${name}` : `Mute ${name}${kind === 'picture' ? ' (its clips are not rendered)' : ''}`} aria-pressed={st.muted} onClick={() => setLane(L, { mute: !st.muted })}>
            M
          </button>
          {kind === 'picture' && (
            <button className={`tbtn txt ${st.soloed ? 'on' : ''}`} title={st.soloed ? 'Unsolo' : `Solo ${name}: only soloed picture lanes render`} aria-pressed={st.soloed} onClick={() => setLane(L, { solo: !st.soloed })}>
              S
            </button>
          )}
          {kind === 'audio' && !row && <Gain lane={L} db={st.gainDb} />}
          {row && ui && (
            <button
              className="tbtn"
              title={`Row menu: rename, move, add a row${row.base ? '' : ', delete'}`}
              aria-label={`${name} row menu`}
              aria-haspopup="menu"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                ui.menu(row.id, r.left, r.bottom + 2);
              }}
            >
              <MoreHorizontal size={12} />
            </button>
          )}
        </span>
      )}
    </div>
  );
});
