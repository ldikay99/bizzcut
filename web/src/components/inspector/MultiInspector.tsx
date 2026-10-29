// Inspector for several selected items (effect clips and / or Video pieces): a summary, the settings the clips
// share when they are all the same effect (one edit changes every clip, one undo step), and bulk actions.
import { Copy, Eye, Scissors, Trash2 } from 'lucide-react';
import type { Clip, EffectSpec, ParamSpec, ParamValue } from '../../api/types';
import { formatTime } from '../../model/time';
import { applyPreset } from '../../model/presets';
import { layoutEdl } from '../../model/edl';
import * as ops from '../../model/ops';
import * as A from '../../state/actions';
import { updateClipsParams } from '../../state/selection';
import { isPieceId, pieceIndex } from '../../state/pieces';
import { useDoc, useEditor } from '../../state/store';
import { ColorControl, Field, NumberControl, SelectControl, Toggle } from '../fields/Controls';
import { Select } from '../fields/Select';
import { FONT_FIELD_HELP, FontPicker } from '../fields/FontPicker';
import { numberView, pxHelp } from '../../model/units';

const MIXED = 'mixed';

function shared(clips: Clip[], key: string): { value: unknown; mixed: boolean } {
  const vals = clips.map((c) => c[key]);
  const first = vals[0];
  const mixed = vals.some((v) => String(v ?? '') !== String(first ?? ''));
  return { value: mixed ? undefined : first, mixed };
}

/** one shared setting: changing it writes the value into every selected clip */
function CommonField({ clips, spec }: { clips: Clip[]; spec: ParamSpec }) {
  const ids = clips.map((c) => c.id);
  const { value, mixed } = shared(clips, spec.key);
  const label = spec.label ?? spec.key;
  const set = (v: ParamValue | null, coalesce = true) =>
    updateClipsParams(ids, { [spec.key]: v === null || v === '' ? undefined : v }, `Changed ${label} on ${clips.length} clips`, coalesce ? `multi:${spec.key}:${ids.join(',')}` : undefined);
  const help = mixed ? 'different on the selected clips: a new value sets all of them' : spec.help;
  const def = spec.default;
  switch (spec.type) {
    case 'int':
    case 'float': {
      // sizes in fractions of the frame width: whole px at 1080 wide
      const view = numberView(spec);
      const n = value === undefined || value === null || value === '' ? null : Number(value);
      const d = typeof def === 'number' ? def : def != null && def !== '' ? Number(def) : null;
      return (
        <Field label={view.px ? `${label} (px)` : label} help={view.px && !mixed ? pxHelp(spec.help) : help}>
          <NumberControl
            value={view.px && n !== null && Number.isFinite(n) ? view.show(n) : value}
            placeholder={d !== null && Number.isFinite(d) ? view.show(d) : null}
            min={view.min}
            max={view.max}
            step={view.step}
            int={view.int}
            onChange={(x) => set(x === null ? null : view.store(x))}
          />
        </Field>
      );
    }
    case 'color':
      return (
        <Field label={label} help={help}>
          <ColorControl value={value} placeholder={def ? String(def) : null} onChange={(c) => set(c)} />
        </Field>
      );
    case 'enum':
      return (
        <Field label={label} help={help}>
          <SelectControl value={value} options={spec.options ?? []} placeholder={mixed ? MIXED : def ? String(def) : null} onChange={(s) => set(s, false)} />
        </Field>
      );
    case 'font':
      return (
        <Field label={label} help={mixed ? help : FONT_FIELD_HELP}>
          <FontPicker value={value} mixed={mixed} options={spec.options ?? []} defaultValue={def} onChange={(s) => set(s, false)} />
        </Field>
      );
    case 'bool': {
      const on = value === undefined ? !mixed && !!def : !['', '0', 'false', 'no', 'off'].includes(String(value).toLowerCase());
      return (
        <Field label={label} help={help}>
          <Toggle checked={on} onChange={(b) => set(b ? '1' : '0', false)} label={mixed ? MIXED : on ? 'on' : 'off'} />
        </Field>
      );
    }
    case 'text':
      if (spec.multiline) return null;
      return (
        <Field label={label} help={help}>
          <input
            className="input"
            value={value === undefined || value === null ? '' : String(value)}
            placeholder={mixed ? MIXED : def ? String(def) : ''}
            onChange={(e) => set(e.target.value)}
            onBlur={A.sealHistory}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </Field>
      );
    default:
      // times, media lists, comments and words belong to each clip
      return null;
  }
}

function StyleAll({ clips, spec }: { clips: Clip[]; spec: EffectSpec }) {
  const presets = spec.presets ?? [];
  if (!presets.length) return null;
  const ids = new Set(clips.map((c) => c.id));
  return (
    <Field label="Style" help={`apply one of the ${spec.label} styles to the ${clips.length} clips`}>
      <Select
        value=""
        ariaLabel="Style for every selected clip"
        options={[{ value: '', label: 'Choose a style…' }, ...presets.map((p) => ({ value: p.id, label: `${p.group ? `${p.group}: ` : ''}${p.label}` }))]}
        onChange={(v) => {
          const preset = presets.find((p) => p.id === v);
          if (!preset) return;
          A.commitPlan(
            (plan) => plan.effects.reduce((acc, c) => (ids.has(c.id) ? ops.replaceClip(acc, applyPreset(c, preset, spec)) : acc), plan),
            `Style ${preset.label} on ${clips.length} ${spec.label} clips`,
          );
        }}
      />
    </Field>
  );
}

export function MultiInspector({ ids }: { ids: string[] }) {
  const doc = useDoc();
  const catalog = useEditor((s) => s.catalog);
  const fps = useEditor((s) => s.fps);
  const clips = doc.plan.effects.filter((c) => ids.includes(c.id));
  const pieceIdx = ids.filter(isPieceId).map(pieceIndex);
  const pieces = doc.edl ? layoutEdl(doc.edl, fps).filter((p) => pieceIdx.includes(p.index)) : [];
  const starts = [...clips.map((c) => c.start), ...pieces.map((p) => p.outStart)];
  const ends = [...clips.map((c) => c.end), ...pieces.map((p) => p.outEnd)];
  const allOn = clips.every((c) => c.enabled);
  const byFx = new Map<string, number>();
  for (const c of clips) byFx.set(c.fx, (byFx.get(c.fx) ?? 0) + 1);
  const oneFx = byFx.size === 1 && clips.length > 1 ? catalog.get(clips[0].fx) : undefined;
  const what = [clips.length ? `${clips.length} clip${clips.length === 1 ? '' : 's'}` : '', pieces.length ? `${pieces.length} video piece${pieces.length === 1 ? '' : 's'}` : '']
    .filter(Boolean)
    .join(' and ');
  const commonParams = oneFx?.params.filter((p) => ['int', 'float', 'color', 'enum', 'font', 'bool', 'text'].includes(p.type) && !(p.type === 'text' && p.multiline)) ?? [];
  return (
    <div className="form inspector-form">
      <h3 className="form-title">{what} selected</h3>
      {starts.length > 0 && (
        <div className="muted small">
          {formatTime(Math.min(...starts))} – {formatTime(Math.max(...ends))}
          {pieces.length > 0 && ` · footage ${pieces.reduce((a, p) => a + p.outEnd - p.outStart, 0).toFixed(2)} s`}
        </div>
      )}
      {byFx.size > 0 && (
        <ul className="multi-list small">
          {[...byFx.entries()].map(([fx, n]) => (
            <li key={fx}>
              {catalog.get(fx)?.label ?? fx} <span className="muted">×{n}</span>
            </li>
          ))}
        </ul>
      )}
      {clips.length > 0 && (
        <Field label="Enabled">
          <Toggle checked={allOn} onChange={(v) => A.setEnabled(clips.map((c) => c.id), v)} label={allOn ? 'all rendered' : 'some skipped'} />
        </Field>
      )}
      {oneFx && (
        <div className="multi-common">
          <h4 className="form-sub">{oneFx.label}: shared settings</h4>
          <StyleAll clips={clips} spec={oneFx} />
          {commonParams.map((p) => (
            <CommonField key={p.key} clips={clips} spec={p} />
          ))}
        </div>
      )}
      {byFx.size > 1 && <div className="muted small">Different effects: select clips of one effect to edit their settings together.</div>}
      <div className="row insp-actions multi-count">
        <button className="btn btn-small" onClick={A.splitAtPlayhead} title="Split the selection at the playhead (S / Ctrl+K)">
          <Scissors size={12} /> Split
        </button>
        {clips.length > 0 && (
          <>
            <button className="btn btn-small" onClick={A.toggleEnabledSelected} title="Enable / disable (E)">
              <Eye size={12} /> {allOn ? 'Disable' : 'Enable'}
            </button>
            <button className="btn btn-small" onClick={A.duplicateSelected} title="Duplicate (Ctrl+D)">
              <Copy size={12} /> Duplicate
            </button>
            <button className="btn btn-small" onClick={() => A.copySelected()} title="Copy (Ctrl+C)">
              Copy
            </button>
          </>
        )}
        <button className="btn btn-small btn-danger" onClick={A.deleteSelected} title="Delete: clips leave their gap, pieces close up (Del)">
          <Trash2 size={12} /> Delete
        </button>
        <button className="btn btn-small btn-danger" onClick={A.rippleDeleteSelected} title="Ripple delete: the later clips of each row close up (Shift+Del)">
          Ripple delete
        </button>
      </div>
    </div>
  );
}
