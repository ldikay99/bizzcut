// Lane header, Premiere-style: icon + name, then eye (hide), lock, M (mute), S (solo) for picture lanes; M and a
// volume slider for audio lanes. Every switch is an undoable edit of plan.tracks.
import { memo, useRef } from 'react';
import { Eye, EyeOff, Lock, Unlock } from 'lucide-react';
import type { TrackState } from '../../model/trackState';
import type { LaneKey } from '../../model/trackState';
import { sealHistory } from '../../state/actions';
import { setLane } from '../../state/pieces';
import { capturePointer } from '../../lib/pointer';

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

export const TrackHeader = memo(function TrackHeader({ lane, name, icon, color, st, kind, count, extra, title }: Props) {
  const isLane = lane !== 'video';
  const L = lane as LaneKey;
  return (
    <div className={`lane-head track-head ${st && !st.visible ? 'off' : ''}`} title={title}>
      <span className="track-icon" style={{ color }}>
        {icon}
      </span>
      <span className="track-name ellipsis">
        {name}
        {count ? <span className="muted small"> {count}</span> : null}
      </span>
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
          {kind === 'audio' && lane !== 'audio' && <Gain lane={L} db={st.gainDb} />}
        </span>
      )}
    </div>
  );
});
