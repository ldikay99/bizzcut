import { memo, useMemo } from 'react';
import { EyeOff } from 'lucide-react';
import type { Clip, EffectSpec } from '../../api/types';
import type { LaneLayout } from '../../model/layout';
import { buildRangeIndex, queryRange } from '../../model/layout';
import { getKeyframes } from '../../model/keyframes';
import { clipName } from '../../model/plan';
import type { TrackState } from '../../model/trackState';
import { TRACK_BY_ID } from '../../model/tracks';
import { laneName } from '../../state/pieces';
import { TrackHeader } from './TrackHeader';
import { LaneIcon } from './laneIcons';
import { HEADER_W, LANE_PAD, ROW_H } from './viewport';

export function laneHeight(rows: number) {
  return Math.max(1, rows) * ROW_H + LANE_PAD * 2;
}

const ClipItem = memo(function ClipItem({ c, row, pps, selected, color, spec, locked }: {
  c: Clip;
  row: number;
  pps: number;
  selected: boolean;
  color: string;
  spec: EffectSpec | undefined;
  locked: boolean;
}) {
  const left = c.start * pps;
  const dur = c.end - c.start;
  const width = Math.max(3, dur * pps);
  const name = clipName(c, spec);
  const handle = Math.min(8, Math.max(3, width / 4));
  const fi = Math.min(dur, Number(c.fade_in ?? 0) || 0);
  const fo = Math.min(dur, Number(c.fade_out ?? 0) || 0);
  const kf = getKeyframes(c);
  const keyTimes = useMemo(() => [...new Set(Object.values(kf).flatMap((ks) => (Array.isArray(ks) ? ks.map((k) => Number(k[0])) : [])))], [kf]);
  const opacity = Number(c.opacity ?? 1);
  return (
    <div
      className={`clip ${selected ? 'selected' : ''} ${c.enabled ? '' : 'disabled'} ${locked ? 'locked' : ''}`}
      data-clip={c.id}
      style={{
        transform: `translate3d(${left}px, ${LANE_PAD + row * ROW_H}px, 0)`,
        width,
        height: ROW_H - 2,
        '--c': color,
      } as React.CSSProperties}
      title={`${name}${spec?.desc ? ` - ${spec.desc}` : ''}\n${c.start.toFixed(2)} - ${c.end.toFixed(2)} s${c.enabled ? '' : ' · disabled'}${locked ? ' · lane locked' : ''}${
        fi || fo ? `\nfade in ${fi.toFixed(2)} s, fade out ${fo.toFixed(2)} s` : ''
      }${keyTimes.length ? `\n${keyTimes.length} keyframe time(s)` : ''}`}
    >
      {fi > 0 && <div className="clip-fade in" style={{ width: fi * pps }} />}
      {fo > 0 && <div className="clip-fade out" style={{ width: fo * pps }} />}
      {!locked && <div className="clip-h l" data-edge="start" style={{ width: handle }} />}
      {width > 18 && (
        <span className="clip-label">
          {width > 40 && <LaneIcon track={c.track} size={11} />}
          {!c.enabled && <EyeOff size={11} />}
          <span className="ellipsis">{name}</span>
          {opacity < 1 && width > 90 && <span className="clip-fx"> {Math.round(opacity * 100)}%</span>}
        </span>
      )}
      {keyTimes.map((t) => (
        <span key={t} className="clip-key" style={{ left: t * pps }} />
      ))}
      {selected && !locked && width > 30 && (
        <>
          <div className="fade-h in" data-fade="in" style={{ left: fi * pps }} title="Drag: fade in" />
          <div className="fade-h out" data-fade="out" style={{ right: fo * pps }} title="Drag: fade out" />
        </>
      )}
      {!locked && <div className="clip-h r" data-edge="end" style={{ width: handle }} />}
    </div>
  );
});

export const Lane = memo(function Lane({ lane, pps, win, selection, catalog, width, dropTarget, st }: {
  lane: LaneLayout;
  pps: number;
  /** quantised visible window [t0, t1] (only changes when scrolling past a block) */
  win: [number, number];
  selection: Set<string>;
  catalog: Map<string, EffectSpec>;
  width: number;
  dropTarget: boolean;
  st: TrackState | undefined;
}) {
  const def = TRACK_BY_ID[lane.track];
  const index = useMemo(() => buildRangeIndex(lane.clips), [lane.clips]);
  const visible = useMemo(() => queryRange(index, win[0], win[1]), [index, win]);
  const h = laneHeight(lane.rowCount);
  const locked = !!st?.locked;
  return (
    <div className={`lane ${dropTarget ? 'drop' : ''} ${st && !st.visible ? 'lane-off' : ''} ${locked ? 'lane-locked' : ''}`} data-lane={lane.track} style={{ height: h, width }}>
      <TrackHeader
        lane={lane.track}
        name={laneName(lane.track)}
        icon={<LaneIcon track={lane.track} size={13} />}
        color={def.color}
        st={st}
        kind={lane.track === 'audio' ? 'audio' : 'picture'}
        count={lane.clips.length}
        title={def.exclusive ? `${def.label}: clips cannot overlap` : `${def.label}: overlapping clips stack`}
      />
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
            locked={locked}
          />
        ))}
      </div>
    </div>
  );
});
