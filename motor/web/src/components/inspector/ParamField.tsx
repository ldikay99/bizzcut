import { memo, useState } from 'react';
import { ArrowDown, ArrowUp, Crosshair, Plus, X } from 'lucide-react';
import type { Clip, ParamSpec, ParamValue } from '../../api/types';
import { joinLines, splitLines } from '../../model/media';
import { r4 } from '../../model/time';
import { sealHistory, updateClipParams, wordsPath } from '../../state/actions';
import { playback } from '../../state/playback';
import { ColorControl, Field, NumberControl, SelectControl, TimeControl, Toggle } from '../fields/Controls';
import { Select } from '../fields/Select';
import { FONT_FIELD_HELP, FontPicker } from '../fields/FontPicker';
import { numberView, pxHelp } from '../../model/units';
import { CommentsEditor } from './CommentsEditor';
import { MediaListEditor } from './MediaList';
import { clipName } from '../../model/plan';
import { KeyDiamond, useAnimated } from './Animation';
import { useEditor } from '../../state/store';
import { AssetDrop } from '../upload/AssetDrop';
import { EmojiThumb, useEmojiCatalog } from '../left/EmojiLibrary';

/** text params that name a file: assets can be dropped on them */
const ASSET_KEYS = new Set(['source', 'file', 'lut', 'image', 'video', 'music', 'bg', 'broll', 'logo', 'audio']);

function isTruthy(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  const s = String(v).trim().toLowerCase();
  return !(s === '' || s === '0' || s === 'false' || s === 'no' || s === 'off');
}

interface Props {
  clip: Clip;
  spec: ParamSpec;
  /** the params a typed number writes (default: the param alone); the Position section switches layouts with it */
  write?: (key: string, value: number | null) => Record<string, ParamValue | undefined>;
}

/** Lines of a "|" text param, one input per line. */
function LinesEditor({ value, placeholder, onChange }: { value: unknown; placeholder: string; onChange(v: string | null): void }) {
  const lines = splitLines(value);
  const ph = splitLines(placeholder);
  const [raw, setRaw] = useState(false);
  const set = (next: string[]) => onChange(next.length ? joinLines(next) : null);
  if (raw)
    return (
      <div className="col">
        <textarea
          className="input mono"
          rows={4}
          defaultValue={lines.join('\n')}
          placeholder={ph.join('\n')}
          onBlur={(e) => {
            const next = e.target.value.split('\n');
            while (next.length && next[next.length - 1] === '') next.pop();
            set(next);
            sealHistory();
          }}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <button className="link small" onClick={() => setRaw(false)}>
          line by line
        </button>
      </div>
    );
  return (
    <div className="lines">
      {lines.map((l, i) => (
        <div key={i} className="line-row">
          <span className="line-n muted mono">{i + 1}</span>
          <input
            className="input grow"
            value={l}
            onChange={(e) => {
              const next = lines.slice();
              next[i] = e.target.value;
              set(next);
            }}
            onBlur={sealHistory}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                const next = lines.slice();
                next.splice(i + 1, 0, '');
                set(next);
                sealHistory();
                requestAnimationFrame(() => {
                  const inputs = (e.target as HTMLElement).closest('.lines')?.querySelectorAll<HTMLInputElement>('.line-row input');
                  inputs?.[i + 1]?.focus();
                });
              } else if (e.key === 'Backspace' && l === '' && lines.length > 0) {
                e.preventDefault();
                const next = lines.slice();
                next.splice(i, 1);
                set(next);
                sealHistory();
              }
            }}
          />
          <button className="icon-btn" title="Up" disabled={i === 0} onClick={() => {
            const next = lines.slice();
            [next[i - 1], next[i]] = [next[i], next[i - 1]];
            set(next);
          }}>
            <ArrowUp size={12} />
          </button>
          <button className="icon-btn" title="Down" disabled={i === lines.length - 1} onClick={() => {
            const next = lines.slice();
            [next[i + 1], next[i]] = [next[i], next[i + 1]];
            set(next);
          }}>
            <ArrowDown size={12} />
          </button>
          <button className="icon-btn" title="Remove line" onClick={() => set(lines.filter((_, k) => k !== i))}>
            <X size={12} />
          </button>
        </div>
      ))}
      {!lines.length && ph.length > 0 && <div className="muted small">default: {ph.join(' | ')}</div>}
      <div className="row">
        <button className="btn btn-small" onClick={() => set([...lines, ''])}>
          <Plus size={12} /> Line
        </button>
        <button className="link small" onClick={() => setRaw(true)}>
          edit as text
        </button>
        {lines.length > 0 && (
          <button className="link small" onClick={() => onChange(null)}>
            reset
          </button>
        )}
      </div>
    </div>
  );
}

function times(v: unknown): (number | null)[] {
  return splitLines(v).map((s) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Number(s)));
}

function TimesEditor({ value, onChange, hint }: { value: unknown; onChange(v: string | null): void; hint?: string[] }) {
  const list = times(value);
  const set = (next: (number | null)[]) => onChange(next.length ? next.map((t) => (t === null ? '' : String(r4(t)))).join('|') : null);
  return (
    <div className="lines">
      {list.map((t, i) => (
        <div key={i} className="line-row">
          <span className="line-n muted mono" title={hint?.[i]}>
            {i + 1}
          </span>
          <div className="grow">
            <TimeControl
              value={t}
              onChange={(v) => {
                const next = list.slice();
                next[i] = v;
                set(next);
              }}
            />
          </div>
          <button className="icon-btn" title="Remove" onClick={() => set(list.filter((_, k) => k !== i))}>
            <X size={12} />
          </button>
        </div>
      ))}
      <div className="row">
        <button className="btn btn-small" onClick={() => set([...list, r4(playback.time)])}>
          <Crosshair size={12} /> Add at playhead
        </button>
        {hint && hint.length > list.length && <span className="muted small">{hint.length} lines</span>}
      </div>
    </div>
  );
}

function WordsEditor({ value, onChange }: { value: unknown; onChange(v: string | null): void }) {
  const project = wordsPath();
  const v = typeof value === 'string' ? value : '';
  const [custom, setCustom] = useState(!!v && v !== project);
  const isProject = !custom;
  return (
    <div className="col">
      <Select
        value={isProject ? 'project' : 'custom'}
        options={[
          { value: 'project', label: "This project's transcript" },
          { value: 'custom', label: 'Other words file…' },
        ]}
        onChange={(x) => {
          setCustom(x === 'custom');
          if (x === 'project') onChange(project);
        }}
        ariaLabel="Words source"
      />
      {!isProject && (
        <input
          className="input small mono"
          defaultValue={v}
          onBlur={(e) => {
            onChange(e.target.value.trim() || project);
            sealHistory();
          }}
          onKeyDown={(e) => e.stopPropagation()}
        />
      )}
      {!v && <div className="field-help">not set: will be saved as {project.split(/[\\/]/).pop()}</div>}
    </div>
  );
}

/** a numeric param, animatable: the diamond adds keys; with keys the field edits the value at the playhead */
function AnimatedNumberField({ clip, spec, id, label, onPlain }: { clip: Clip; spec: ParamSpec; id: string; label: string; onPlain(n: number | null): void }) {
  const def = spec.default;
  const raw = clip[spec.key];
  const baseNum = Number(raw ?? def ?? 0);
  const base = Number.isFinite(baseNum) ? baseNum : 0;
  const anim = useAnimated(clip, spec.key, base, label);
  // sizes in fractions of the frame width are edited as whole px at 1080 wide
  const view = numberView(spec);
  const rawNum = raw === undefined || raw === null || raw === '' ? null : Number(raw);
  const defNum = typeof def === 'number' ? def : def != null && def !== '' ? Number(def) : null;
  const shownRaw = view.px && rawNum !== null && Number.isFinite(rawNum) ? view.show(rawNum) : raw;
  const help = anim.keyed ? 'animated: editing sets the key at the playhead' : view.px ? pxHelp(spec.help) : spec.help;
  return (
    <Field label={view.px ? `${label} (px)` : label} help={help} htmlFor={id}>
      <div className="row">
        <div className="grow">
          <NumberControl
            id={id}
            value={anim.keyed ? (view.px ? view.show(anim.value) : Math.round(anim.value * 1000) / 1000) : shownRaw}
            placeholder={defNum !== null && Number.isFinite(defNum) ? view.show(defNum) : null}
            min={view.min}
            max={view.max}
            step={view.step}
            int={view.int}
            onChange={(n) => {
              const v = n === null ? null : view.store(n);
              if (!anim.set(v, `param:${clip.id}:${spec.key}`)) onPlain(v);
            }}
          />
        </div>
        <KeyDiamond c={clip} prop={spec.key} label={label} base={base} />
      </div>
    </Field>
  );
}

export const ParamField = memo(function ParamField({ clip, spec, write }: Props) {
  const v = clip[spec.key];
  const label = spec.label ?? spec.key;
  const key = `param:${clip.id}:${spec.key}`;
  const clipLabel = clipName(clip, useEditor.getState().catalog.get(clip.fx));
  const set = (val: ParamValue | null, coalesce = true) =>
    updateClipParams(clip.id, { [spec.key]: val === null || val === '' ? undefined : val }, `Changed ${label} on ${clipLabel}`, coalesce ? key : undefined);
  const def = spec.default;
  const id = `p-${clip.id}-${spec.key}`;

  switch (spec.type) {
    case 'int':
    case 'float':
      return (
        <AnimatedNumberField
          clip={clip}
          spec={spec}
          id={id}
          label={label}
          onPlain={(n) => (write ? updateClipParams(clip.id, write(spec.key, n), `Changed ${label} on ${clipLabel}`, key) : set(n))}
        />
      );
    case 'color':
      return (
        <Field label={label} help={spec.help}>
          <ColorControl value={v} placeholder={def ? String(def) : null} onChange={(c) => set(c)} />
        </Field>
      );
    case 'enum':
      return (
        <Field label={label} help={spec.help} htmlFor={id}>
          <SelectControl id={id} value={v} options={spec.options ?? []} placeholder={def ? String(def) : null} onChange={(s) => set(s, false)} />
        </Field>
      );
    case 'font':
      return (
        <Field label={label} help={FONT_FIELD_HELP} htmlFor={id}>
          <FontPicker id={id} value={v} options={spec.options ?? []} defaultValue={def} onChange={(s) => set(s, false)} />
        </Field>
      );
    case 'bool': {
      const on = v === undefined ? !!def : isTruthy(v);
      return (
        <Field label={label} help={spec.help}>
          <Toggle checked={on} onChange={(b) => set(b ? '1' : '0', false)} label={on ? 'on' : 'off'} />
        </Field>
      );
    }
    case 'time':
      if (spec.multiple) {
        const textLines = typeof clip.text === 'string' ? splitLines(clip.text) : undefined;
        return (
          <Field label={label} help={spec.help}>
            <TimesEditor value={v} onChange={(s) => set(s)} hint={textLines} />
          </Field>
        );
      }
      return (
        <Field label={label} help={spec.help}>
          <TimeControl
            value={v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)}
            onChange={(t) => set(t === null ? null : String(r4(t)), false)}
            placeholder={spec.key === 'at' ? 'middle of clip' : undefined}
          />
        </Field>
      );
    case 'media':
      // pictures get the list editor; files of another kind (a .cube LUT: `accept`) keep a plain path field
      if (!(spec as { accept?: unknown }).accept)
        return (
          <Field label={label} help="frames of this video, photos, screenshots or clips: pick, drop, paste or fill from the video">
            <MediaListEditor clip={clip} spec={spec} />
          </Field>
        );
      return (
        <Field label={label} help={spec.help} htmlFor={id}>
          <AssetDrop onAssets={(as) => as[0] && set(as[0].path, false)} label="Drop a file to use it">
            <input
              id={id}
              className="input"
              value={v === undefined || v === null ? '' : String(v)}
              placeholder={def ? String(def) : ''}
              onChange={(e) => set(e.target.value)}
              onBlur={sealHistory}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </AssetDrop>
        </Field>
      );
    case 'emoji':
      return (
        <Field label={label} help={spec.help} htmlFor={id}>
          <EmojiField id={id} value={v === undefined || v === null || v === '' ? String(def ?? '') : String(v)} style={String(clip.style ?? 'volume')} onChange={(s) => set(s, false)} />
        </Field>
      );
    case 'comments':
      return (
        <Field label={label} help="as people wrote them, or screenshots of them">
          <CommentsEditor clip={clip} spec={spec} />
        </Field>
      );
    case 'words':
      return (
        <Field label={label} help={spec.help}>
          <WordsEditor value={v} onChange={(s) => set(s, false)} />
        </Field>
      );
    case 'text':
    default:
      if (spec.multiline)
        return (
          <Field label={label} help={spec.help}>
            <LinesEditor value={v} placeholder={def ? String(def) : ''} onChange={(s) => set(s)} />
          </Field>
        );
      {
        const input = (
          <input
            id={id}
            className="input"
            value={v === undefined || v === null ? '' : String(v)}
            placeholder={def ? String(def) : ''}
            onChange={(e) => set(e.target.value)}
            onBlur={sealHistory}
            onKeyDown={(e) => e.stopPropagation()}
          />
        );
        return (
          <Field label={label} help={spec.help} htmlFor={id}>
            {ASSET_KEYS.has(spec.key) ? (
              <AssetDrop onAssets={(as) => as[0] && set(as[0].path, false)} label="Drop a file to use it">
                {input}
              </AssetDrop>
            ) : (
              input
            )}
          </Field>
        );
      }
  }
});

/** an emoji of the library: its picture, and the name with suggestions from the library (English keywords) */
function EmojiField({ id, value, style, onChange }: { id: string; value: string; style: string; onChange: (s: string) => void }) {
  const { data } = useEmojiCatalog();
  const [draft, setDraft] = useState<string | null>(null);
  const known = !data || data.items.some((i) => i.name === (draft ?? value));
  return (
    <div className="emoji-field">
      <EmojiThumb name={value} style={style} size={36} />
      <input
        id={id}
        className={`input ${known ? '' : 'invalid'}`}
        list={`${id}-names`}
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value);
          if (data?.items.some((i) => i.name === e.target.value)) {
            onChange(e.target.value);
            setDraft(null);
          }
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => e.stopPropagation()}
        title="a name of the emoji library: type to search (English); the Emojis tab of the library shows them all"
      />
      <datalist id={`${id}-names`}>
        {(data?.items ?? []).map((i) => (
          <option key={i.name} value={i.name}>
            {i.keywords.slice(0, 4).join(', ')}
          </option>
        ))}
      </datalist>
    </div>
  );
}
