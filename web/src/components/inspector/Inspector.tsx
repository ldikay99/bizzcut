import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { EmptySelect } from '../../brand/Illustrations';
import type { Clip, EffectSpec } from '../../api/types';
import { clipParams } from '../../model/plan';
import { formatTime } from '../../model/time';
import { canMoveToTrack, kindOf, trackDef } from '../../model/tracks';
import { planRows } from '../../model/rows';
import * as A from '../../state/actions';
import { playback } from '../../state/playback';
import { useEditor, usePlan, useSingleSelection } from '../../state/store';
import { Field, TimeControl, Toggle } from '../fields/Controls';
import { ParamField } from './ParamField';
import { MediaClipPanel } from './MediaClipPanel';
import { AnimationSection, PieceInspector } from './Animation';
import { Select } from '../fields/Select';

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

const NEW_ROW = '+new-row';

function SingleClip({ clip }: { clip: Clip }) {
  const spec = useEditor((s) => s.catalog.get(clip.fx));
  const plan = usePlan();
  const def = trackDef(clip.track);
  const compatible = planRows(plan).filter((r) => canMoveToTrack(clip.track, r.id));
  const multi = def.multi && !!kindOf(clip.track);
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
      {spec && spec.params.length > 0 && <h4 className="form-sub">Effect</h4>}
      {spec?.params.map((p) => (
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

function MultiClips({ ids }: { ids: string[] }) {
  const plan = usePlan();
  const clips = plan.effects.filter((c) => ids.includes(c.id));
  const allOn = clips.every((c) => c.enabled);
  const start = Math.min(...clips.map((c) => c.start));
  const end = Math.max(...clips.map((c) => c.end));
  const byFx = new Map<string, number>();
  for (const c of clips) byFx.set(c.fx, (byFx.get(c.fx) ?? 0) + 1);
  return (
    <div className="form">
      <h3 className="form-title">{clips.length} clips selected</h3>
      <div className="muted small">
        {formatTime(start)} – {formatTime(end)}
      </div>
      <ul className="multi-list small">
        {[...byFx.entries()].map(([fx, n]) => (
          <li key={fx}>
            {fx} <span className="muted">×{n}</span>
          </li>
        ))}
      </ul>
      <Field label="Enabled">
        <Toggle checked={allOn} onChange={(v) => A.setEnabled(ids, v)} label={allOn ? 'all rendered' : 'some skipped'} />
      </Field>
      <div className="row">
        <button className="btn btn-small" onClick={A.duplicateSelected}>
          Duplicate
        </button>
        <button className="btn btn-small" onClick={() => A.copySelected()}>
          Copy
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
    <MultiClips ids={ids} />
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
