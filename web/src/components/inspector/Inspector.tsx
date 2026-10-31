import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { EmptySelect } from '../../brand/Illustrations';
import type { Clip, EffectSpec, ParamSpec } from '../../api/types';
import type { Box, StageCtx } from '../../model/stageMap';
import { positionUI, writePositionParam } from '../../model/stageMap';
import { stageBus } from '../../preview/stageBus';
import { clipParams } from '../../model/plan';
import { canMoveToTrack, kindOf, trackDef } from '../../model/tracks';
import { planRows } from '../../model/rows';
import * as A from '../../state/actions';
import { playback } from '../../state/playback';
import { useEditor, usePlan, useSingleSelection } from '../../state/store';
import { Field, TimeControl, Toggle } from '../fields/Controls';
import { ParamField } from './ParamField';
import { MediaClipPanel } from './MediaClipPanel';
import { PushFraming } from './PushFraming';
import { AnimationSection, PieceInspector } from './Animation';
import { Select } from '../fields/Select';
import { MultiInspector } from './MultiInspector';

function ExtraParams({ clip, spec }: { clip: Clip; spec: EffectSpec | undefined }) {
  const known = new Set(spec?.params.map((p) => p.key) ?? []);
  const extra = Object.entries(clipParams(clip)).filter(([k]) => !known.has(k));
  const [k, setK] = useState('');
  const [v, setV] = useState('');
  return (
    <>
      {extra.length > 0 && <h4 className="form-sub">{spec ? 'Other params' : 'Params'}</h4>}
      {extra.map(([key, val]) => (
        <Field key={key} label={key}>
          <div className="row">
            <input
              className="input grow mono"
              value={val === null ? '' : String(val)}
              onChange={(e) => A.updateClipParams(clip.id, { [key]: e.target.value }, key, `param:${clip.id}:${key}`)}
              onBlur={A.sealHistory}
              onKeyDown={(e) => e.stopPropagation()}
            />
            <button className="icon-btn" title="Remove param" onClick={() => A.updateClipParams(clip.id, { [key]: undefined }, `Remove ${key}`)}>
              <X size={12} />
            </button>
          </div>
        </Field>
      ))}
      <details className="add-param">
        <summary className="small muted">Add a custom param</summary>
        <div className="row">
          <input className="input input-small" placeholder="key" value={k} onChange={(e) => setK(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <input className="input input-small grow" placeholder="value" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <button
            className="icon-btn"
            disabled={!k.trim() || (['id', 'fx', 'track', 'start', 'end', 'enabled'].includes(k.trim()) || k.trim().startsWith('_'))}
            onClick={() => {
              A.updateClipParams(clip.id, { [k.trim()]: v }, `Add ${k.trim()}`);
              setK('');
              setV('');
            }}
          >
            <Plus size={13} />
          </button>
        </div>
      </details>
    </>
  );
}

/** the frame the player shows now, as the stage sees it (positions typed here switch layouts like a drag would) */
function stageNow(clip: Clip): { ctx: StageCtx; box: Box | null } {
  const d = stageBus.drawn;
  const W = d?.W ?? 1080;
  const H = d?.H ?? 1920;
  const face: [number, number, number] = d ? [d.face[0] / W, d.face[1] / H, d.face[2] / W] : [0.5, 0.36, 0.2];
  const b = d?.boxes.get(clip.id);
  const quad = b?.main.length === 8 ? [0, 1, 2, 3].map((k) => [b.main[k * 2] / W, b.main[k * 2 + 1] / H] as [number, number]) : undefined;
  const box = b ? { x0: b.x0 / W, y0: b.y0 / H, x1: b.x1 / W, y1: b.y1 / H, quad } : null;
  return { ctx: { W, H, face, lt: Math.max(0, playback.time - clip.start) }, box };
}

const PLACE_KEYS = new Set(['x', 'y', 'w', 'h', 'label_x', 'layer_x', 'layer_y', 'ref_x', 'ref_y']);

/**
 * Where the clip sits: the params a drag on the player writes (its own x / y / size, or the layer transform
 * Move X / Move Y / Scale), to type or slide them, keyframes included. Shown for every clip that can be placed.
 */
function PositionSection({ clip, spec }: { clip: Clip; spec: EffectSpec | undefined }) {
  const ui = positionUI(clip);
  if (!ui || !spec) return null;
  const params = ui.keys
    .map((k) => spec.params.find((p) => p.key === k))
    .filter((p): p is ParamSpec => !!p)
    // places on the frame read as fractions on both axes (sizes keep their px view)
    .map((p) => (PLACE_KEYS.has(p.key) ? { ...p, unit: 'frac' } : p));
  if (!params.length) return null;
  const write = (key: string, value: number | null) => {
    const { ctx, box } = stageNow(clip);
    return writePositionParam(clip, key, value, ctx, box, spec);
  };
  const layer = ui.keys[0] === 'layer_x';
  const ref = ui.keys[0] === 'ref_x';
  return (
    <>
      <h4 className="form-sub">{ref ? 'Reference in its pane' : 'Position'}</h4>
      <div className="muted small">
        {ref
          ? 'Drag the reference on the player to move it, its corners to zoom it, or type: Reference X / Y move it by fractions of the frame (+ = right / down), Reference zoom scales it (1 = fills its pane, below 1 the whole picture on the background colour).'
          : layer
            ? 'Drag it on the player, or type: Move X / Y shift it by fractions of the frame (+ = right / down), Scale sizes it about the frame centre.'
            : 'Drag it on the player, or type: X / Y are fractions of the frame (0 = left / top, 1 = right / bottom).'}
      </div>
      {params.map((p) => (
        <ParamField key={p.key} clip={clip} spec={p} write={write} />
      ))}
    </>
  );
}

const NEW_ROW = '+new-row';

function SingleClip({ clip }: { clip: Clip }) {
  const spec = useEditor((s) => s.catalog.get(clip.fx));
  const plan = usePlan();
  const def = trackDef(clip.track);
  const compatible = planRows(plan).filter((r) => canMoveToTrack(clip.track, r.id));
  const multi = def.multi && !!kindOf(clip.track);
  // the params shown under Position are not repeated under Effect
  const placed = new Set(spec ? positionUI(clip)?.keys ?? [] : []);
  const effectParams = (spec?.params ?? []).filter((p) => !placed.has(p.key));
  // keyed by the effect too: a swapped clip gets fresh fields (no half-typed text or open editor of the old effect
  // writing into the new one)
  return (
    <div className="form inspector-form" key={`${clip.id}:${clip.fx}`}>
      <div className="insp-head" style={{ '--c': def.color } as React.CSSProperties}>
        <div className="insp-title">
          <span className="dot" style={{ background: def.color }} />
          {spec?.label ?? clip.fx}
          <span className="muted small mono">{clip.fx}</span>
        </div>
        {spec?.desc && <div className="muted small">{spec.desc}</div>}
        {!spec && <div className="warn small">Not in the catalog: params are shown raw.</div>}
      </div>
      <Field label="Name" help="shown on the timeline (UI only)">
        <input
          className="input"
          value={typeof clip._label === 'string' ? clip._label : ''}
          placeholder={spec?.label ?? clip.fx}
          onChange={(e) => A.updateClipParams(clip.id, { _label: e.target.value || undefined }, 'Rename', `name:${clip.id}`)}
          onBlur={A.sealHistory}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </Field>
      <div className="grid2">
        <Field label="Start">
          <TimeControl value={clip.start} allowEmpty={false} onChange={(t) => t !== null && A.setClipTimes(clip.id, t, clip.end)} />
        </Field>
        <Field label="End">
          <TimeControl value={clip.end} allowEmpty={false} onChange={(t) => t !== null && A.setClipTimes(clip.id, clip.start, t)} />
        </Field>
      </div>
      <div className="row between small">
        <span className="muted">
          Duration <span className="mono">{(clip.end - clip.start).toFixed(2)} s</span>
        </span>
        <button className="link small" onClick={() => playback.setLoop({ loopIn: clip.start, loopOut: clip.end, loop: true })}>
          loop this clip
        </button>
      </div>
      <div className="grid2">
        <Field label="Enabled">
          <Toggle checked={clip.enabled} onChange={(v) => A.setEnabled([clip.id], v)} label={clip.enabled ? 'rendered' : 'skipped'} />
        </Field>
        <Field label="Row" help="higher rows draw on top">
          <Select
            value={clip.track}
            options={[
              ...compatible.map((r) => ({ value: r.id, label: r.name })),
              ...(multi ? [{ value: NEW_ROW, label: `New ${def.label} row on top` }] : []),
            ]}
            onChange={(v) => (v === NEW_ROW ? A.moveToNewRow([clip.id], def.id) : A.setClipTrack(clip.id, v))}
            disabled={compatible.length < 2 && !multi}
            ariaLabel="Row"
          />
        </Field>
      </div>
      {clip.fx === 'media' && <MediaClipPanel clip={clip} />}
      <AnimationSection c={clip} spec={spec} />
      <PushFraming clip={clip} />
      <PositionSection clip={clip} spec={spec} />
      {effectParams.length > 0 && <h4 className="form-sub">Effect</h4>}
      {effectParams.map((p) => (
        <ParamField key={p.key} clip={clip} spec={p} />
      ))}
      <ExtraParams clip={clip} spec={spec} />
      <div className="row insp-actions">
        <button className="btn btn-small" onClick={A.splitAtPlayhead}>
          Split at playhead
        </button>
        <button className="btn btn-small" onClick={A.duplicateSelected}>
          Duplicate
        </button>
        <button className="btn btn-small btn-danger" onClick={A.deleteSelected}>
          <Trash2 size={12} /> Delete
        </button>
      </div>
    </div>
  );
}

export function Inspector({ embedded = false }: { embedded?: boolean }) {
  const clip = useSingleSelection();
  const piece = useEditor((s) => (s.selection.length === 1 && s.selection[0].startsWith('piece:') ? Number(s.selection[0].slice(6)) : null));
  const ids = useEditor((s) => s.selection);
  const body = piece !== null ? (
    <PieceInspector index={piece} />
  ) : clip ? (
    <SingleClip clip={clip} />
  ) : ids.length > 1 ? (
    <MultiInspector ids={ids} />
  ) : (
    <div className="empty-state">
      <EmptySelect />
      <div>Select a clip on the timeline to edit it.</div>
      <div className="muted small">Drag effects from the library onto a lane, or double-click one to add it at the playhead.</div>
    </div>
  );
  if (embedded) return body;
  return (
    <aside className="panel inspector">
      <div className="panel-title">Inspector</div>
      <div className="panel-body">{body}</div>
    </aside>
  );
}
