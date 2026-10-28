import { memo, useMemo } from 'react';
import { EyeOff } from 'lucide-react';
import type { Clip, EffectSpec } from '../../api/types';
import type { LaneLayout } from '../../model/layout';
import { buildRangeIndex, queryRange } from '../../model/layout';
import { clipName } from '../../model/plan';
import { TRACK_BY_ID } from '../../model/tracks';
import { HEADER_W, LANE_PAD, ROW_H } from './viewport';

export function laneHeight(rows: number) {
  return Math.max(1, rows) * ROW_H + LANE_PAD * 2;
}

const ClipItem = memo(function ClipItem({ c, row, pps, selected, color, spec }: {
  c: Clip;
  row: number;
  pps: number;
  selected: boolean;
  color: string;
  spec: EffectSpec | undefined;
}) {
  const left = c.start * pps;
  const width = Math.max(3, (c.end - c.start) * pps);
  const name = clipName(c, spec);
  const handle = Math.min(8, Math.max(3, width / 4));
  return (
    <div
      className={`clip ${selected ? 'selected' : ''} ${c.enabled ? '' : 'disabled'}`}
      data-clip={c.id}
      style={{
        transform: `translate3d(${left}px, ${LANE_PAD + row * ROW_H}px, 0)`,
        width,
        height: ROW_H - 2,
        '--c': color,
      } as React.CSSProperties}
      title={`${name} (${c.fx})\n${c.start.toFixed(2)} - ${c.end.toFixed(2)} s${c.enabled ? '' : '\ndisabled'}`}
    >
      <div className="clip-h l" data-edge="start" style={{ width: handle }} />
      {width > 18 && (
        <span className="clip-label">
          {!c.enabled && <EyeOff size={11} />}
          {name}
          {width > 120 && c._label && <span className="clip-fx"> {c.fx}</span>}
        </span>
      )}
      <div className="clip-h r" data-edge="end" style={{ width: handle }} />
    </div>
  );
});

export const Lane = memo(function Lane({ lane, pps, win, selection, catalog, width, dropTarget }: {
  lane: LaneLayout;
  pps: number;
  /** quantised visible window [t0, t1] (only changes when scrolling past a block) */
  win: [number, number];
  selection: Set<string>;
  catalog: Map<string, EffectSpec>;
  width: number;
  dropTarget: boolean;
}) {
  const def = TRACK_BY_ID[lane.track];
  const index = useMemo(() => buildRangeIndex(lane.clips), [lane.clips]);
  const visible = useMemo(() => queryRange(index, win[0], win[1]), [index, win]);
  const h = laneHeight(lane.rowCount);
  return (
    <div className={`lane ${dropTarget ? 'drop' : ''}`} data-lane={lane.track} style={{ height: h, width }}>
      <div className="lane-head" title={def.exclusive ? `${def.label}: clips cannot overlap` : `${def.label}: overlapping clips stack`}>
        <span className="dot" style={{ background: def.color }} />
        {def.label}
        <span className="muted small"> {lane.clips.length || ''}</span>
      </div>
      <div className="lane-body" style={{ left: HEADER_W, width: width - HEADER_W }}>
        {visible.map((c) => (
          <ClipItem
            key={c.id}
            c={c}
            row={lane.rows.get(c.id) ?? 0}
            pps={pps}
            selected={selection.has(c.id)}
            color={def.color}
            spec={catalog.get(c.fx)}
          />
        ))}
      </div>
    </div>
  );
});
