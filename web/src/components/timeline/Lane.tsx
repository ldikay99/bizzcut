import { memo, useMemo } from 'react';
import { EyeOff } from 'lucide-react';
import type { Clip, EffectSpec, TrackKind } from '../../api/types';
import type { LaneLayout } from '../../model/layout';
import { buildRangeIndex, queryRange } from '../../model/layout';
import { getKeyframes } from '../../model/keyframes';
import { clipName } from '../../model/plan';
import type { TrackState } from '../../model/trackState';
import { TRACK_BY_ID } from '../../model/tracks';
import type { RowUi } from './TrackHeader';
import { TrackHeader } from './TrackHeader';
import { LaneIcon } from './laneIcons';
import { HEADER_W, LANE_PAD, ROW_H } from './viewport';
import { MediaClipArt } from './MediaClipArt';
import { isSynced, mediaOut } from '../../model/mediaClip';

/** the part of its file a media clip shows, for the tooltip */
const mediaFileText = (c: Clip) =>
  isSynced(c as unknown as Record<string, unknown>)
    ? '\nfrom the file: follows the edit (synced)'
    : `\nfrom the file ${(Number(c.in ?? 0) || 0).toFixed(2)} - ${mediaOut(c).toFixed(2)} s${c.speed && Number(c.speed) !== 1 ? ` at ${c.speed}x` : ''}`;

export function laneHeight(rows: number) {
  return Math.max(1, rows) * ROW_H + LANE_PAD * 2;
}

const ClipItem = memo(function ClipItem({ c, row, pps, selected, color, spec, locked, kind }: {
  c: Clip;
  kind: TrackKind;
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
      title={`${name}${spec?.desc ? ` - ${spec.desc}` : ''}\non the timeline ${c.start.toFixed(2)} - ${c.end.toFixed(2)} s${c.fx === 'media' ? mediaFileText(c) : ''}${c.enabled ? '' : ' · disabled'}${locked ? ' · lane locked' : ''}${
        fi || fo ? `\nfade in ${fi.toFixed(2)} s, fade out ${fo.toFixed(2)} s` : ''
      }${keyTimes.length ? `\n${keyTimes.length} keyframe time(s)` : ''}`}
    >
      {c.fx === 'media' && <MediaClipArt c={c} pps={pps} width={width} />}
      {fi > 0 && <div className="clip-fade in" style={{ width: fi * pps }} />}
      {fo > 0 && <div className="clip-fade out" style={{ width: fo * pps }} />}
      {!locked && <div className="clip-h l" data-edge="start" style={{ width: handle }} />}
      {width > 18 && (
        <span className="clip-label">
          {width > 40 && <LaneIcon track={kind} size={11} />}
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

/** what a row's header says about stacking */
function rowTitle(lane: LaneLayout, tied: boolean): string {
  const { row } = lane;
  const def = TRACK_BY_ID[row.kind];
  const clips = def.exclusive ? 'clips on it cannot overlap' : 'overlapping clips on it stack inside the row';
  if (row.group === 'audio') return `${row.name}: ${clips}. Drag the header to reorder, double-click to rename.`;
  const stack = tied
    ? 'shares one layer with the rows next to it marked by the bar on the left: their clips stack in the order they were added. Drag a row to stack rows strictly (higher rows draw on top).'
    : 'higher rows draw on top of lower ones.';
  return `${row.name}: ${stack} ${clips[0].toUpperCase()}${clips.slice(1)}. Drag the header to reorder, double-click to rename.`;
}

export const Lane = memo(function Lane({ lane, pps, win, selection, catalog, width, dropTarget, st, index, groupSize, ui, renaming, tied, groupStart, offscreen }: {
  lane: LaneLayout;
  pps: number;
  /** quantised visible window [t0, t1] (only changes when scrolling past a block) */
  win: [number, number];
  selection: Set<string>;
  catalog: Map<string, EffectSpec>;
  width: number;
  dropTarget: boolean;
  st: TrackState | undefined;
  index: number;
  groupSize: number;
  ui: RowUi;
  renaming: boolean;
  tied: boolean;
  /** first row of its group (a divider above) */
  groupStart: boolean;
  /** far outside the vertical view: only the header is drawn */
  offscreen: boolean;
}) {
  const { row } = lane;
  const def = TRACK_BY_ID[row.kind];
  const index_ = useMemo(() => buildRangeIndex(lane.clips), [lane.clips]);
  const visible = useMemo(() => (offscreen ? [] : queryRange(index_, win[0], win[1])), [index_, win, offscreen]);
  const h = laneHeight(lane.rowCount);
  const locked = !!st?.locked;
  return (
    <div
      className={`lane ${dropTarget ? 'drop' : ''} ${st && !st.visible ? 'lane-off' : ''} ${locked ? 'lane-locked' : ''} ${groupStart ? 'group-start' : ''}`}
      data-lane={lane.track}
      style={{ height: h, width }}
    >
      <TrackHeader
        lane={lane.track}
        name={row.name}
        icon={<LaneIcon track={row.kind} size={13} />}
        color={def.color}
        st={st}
        kind={row.kind === 'audio' ? 'audio' : 'picture'}
        count={lane.clips.length}
        title={rowTitle(lane, tied)}
        row={row}
        index={index}
        groupSize={groupSize}
        ui={ui}
        renaming={renaming}
        tied={tied}
      />
      <div className="lane-body" style={{ left: HEADER_W, width: width - HEADER_W }}>
        {visible.map((c) => (
          <ClipItem
            key={c.id}
            c={c}
            kind={row.kind}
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
