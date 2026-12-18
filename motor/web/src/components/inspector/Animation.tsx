// Inspector: clip animation (opacity, fades, keyframe diamonds) and the base-media piece panel.
import { useEffect, useState } from 'react';
import { Diamond, Link2, Link2Off, Scissors, Trash2 } from 'lucide-react';
import type { Clip, EffectSpec } from '../../api/types';
import { layoutEdl } from '../../model/edl';
import { getKeys, keyValue, setKey } from '../../model/keyframes';
import { clipName } from '../../model/plan';
import { formatTime, frameAt, r4 } from '../../model/time';
import { commitPlan, sealHistory, updateClipParams, updateSettings } from '../../state/actions';
import type { Framing } from '../../model/stageXf';
import { NO_FRAMING, clampFraming, framingOf, normFraming } from '../../model/stageXf';
import { deleteSelectedPieces, placePieceFrom, setPieceAudioFrom, sourceDuration, splitPieceAtPlayhead } from '../../state/pieces';
import { api } from '../../api';
import { RangeFields } from './RangeFields';
import { playback } from '../../state/playback';
import { getDoc, useEditor } from '../../state/store';
import { toggleKeyAtPlayhead } from '../timeline/KeyframeLanes';
import { Field, NumberControl, Toggle } from '../fields/Controls';

/** clip-local time of the playhead (updates while paused / scrubbing; not every frame while playing) */
export function useClipTime(c: Clip): number {
  const fps = useEditor((s) => s.fps);
  const [lt, setLt] = useState(() => playback.time - c.start);
  useEffect(() => {
    let last = -1;
    return playback.onTime((t) => {
      if (playback.playing) return;
      const f = frameAt(t, fps);
      if (f === last) return;
      last = f;
      setLt(r4(t - c.start));
    });
  }, [c.start, fps]);
  return lt;
}

/** the diamond next to an animatable field: filled = a key at the playhead, outlined = keys elsewhere */
export function KeyDiamond({ c, prop, label, base }: { c: Clip; prop: string; label: string; base: number }) {
  const lt = useClipTime(c);
  const keys = getKeys(c, prop);
  const here = keys.some((k) => Math.abs(k[0] - lt) < 1e-3);
  const name = clipName(c, useEditor.getState().catalog.get(c.fx));
  return (
    <button
      className={`key-diamond ${here ? 'here' : keys.length ? 'has' : ''}`}
      title={here ? `Remove the ${label} key at the playhead` : keys.length ? `${keys.length} ${label} key(s): add one at the playhead` : `Animate ${label}: add a key at the playhead`}
      onClick={() => toggleKeyAtPlayhead(c, { prop, base, label }, name)}
    >
      <Diamond size={12} />
    </button>
  );
}

/**
 * Value of an animatable number: with keys, the field shows the value at the playhead and editing it sets a key
 * there (After Effects style); without keys it is the plain param.
 */
export function useAnimated(c: Clip, prop: string, base: number, label: string) {
  const lt = useClipTime(c);
  const keys = getKeys(c, prop);
  const inside = lt >= 0 && lt <= c.end - c.start;
  const value = keys.length ? Number(keyValue(keys, Math.max(0, Math.min(c.end - c.start, lt)))) : base;
  const name = clipName(c, useEditor.getState().catalog.get(c.fx));
  const set = (v: number | null, coalesceKey: string) => {
    if (keys.length && inside && v !== null) {
      commitPlan((p) => ({ ...p, effects: p.effects.map((x) => (x.id === c.id ? setKey(x, prop, lt, v) : x)) }), `Changed the ${label} key on ${name} at ${(c.start + lt).toFixed(2)} s`, { coalesce: coalesceKey });
      return true;
    }
    return false;
  };
  return { keyed: keys.length > 0, value, set };
}

export function AnimationSection({ c, spec }: { c: Clip; spec: EffectSpec | undefined }) {
  void spec;
  const dur = c.end - c.start;
  const name = clipName(c, useEditor.getState().catalog.get(c.fx));
  const opacity = Number(c.opacity ?? 1);
  const anim = useAnimated(c, 'opacity', opacity, 'Opacity');
  return (
    <>
      <h4 className="form-sub">Animation</h4>
      <Field label="Opacity" help={anim.keyed ? 'animated: editing sets the key at the playhead' : 'mix of the effect over the picture'}>
        <div className="row">
          <div className="grow">
            <NumberControl
              value={anim.keyed ? r4(anim.value) : c.opacity}
              placeholder={1}
              min={0}
              max={1}
              step={0.01}
              onChange={(v) => {
                if (anim.set(v, `opacity:${c.id}`)) return;
                updateClipParams(c.id, { opacity: v === null || v >= 1 ? undefined : v }, `Changed Opacity on ${name}`, `opacity:${c.id}`);
              }}
            />
          </div>
          <KeyDiamond c={c} prop="opacity" label="Opacity" base={opacity} />
        </div>
      </Field>
      <div className="grid2">
        <Field label="Fade in (s)">
          <NumberControl value={c.fade_in} placeholder={0} min={0} max={Math.max(0.1, dur)} step={0.05} onChange={(v) => updateClipParams(c.id, { fade_in: v || undefined }, `Set the fade in of ${name}`, `fadein:${c.id}`)} />
        </Field>
        <Field label="Fade out (s)">
          <NumberControl value={c.fade_out} placeholder={0} min={0} max={Math.max(0.1, dur)} step={0.05} onChange={(v) => updateClipParams(c.id, { fade_out: v || undefined }, `Set the fade out of ${name}`, `fadeout:${c.id}`)} />
        </Field>
      </div>
    </>
  );
}

/** plan.framing: the whole video moved / scaled (also by dragging it on the player) */
function FramingSection() {
  const raw = useEditor((s) => s.history.entries[s.history.index].doc.plan.framing);
  const f = framingOf({ framing: raw }) ?? NO_FRAMING;
  const set = (patch: Partial<Framing>, label: string, key: string) => {
    const next = normFraming(clampFraming({ ...f, ...patch }));
    updateSettings({ framing: next ? { zoom: r4(next.zoom), x: r4(next.x), y: r4(next.y) } : undefined }, label, key);
  };
  const room = f.zoom >= 1 ? (f.zoom - 1) / 2 : 0.5;
  return (
    <>
      <h4 className="form-sub">Framing</h4>
      <div className="muted small">The whole video: drag it on the player to move it, corner handles to zoom. Zoomed in, the frame always stays covered.</div>
      <Field label="Zoom">
        <NumberControl value={f.zoom === 1 ? null : r4(f.zoom)} placeholder={1} min={0.2} max={4} step={0.01} onChange={(v) => set({ zoom: v ?? 1 }, `Zoomed the video to ${Math.round((v ?? 1) * 100)}%`, 'framing:zoom')} />
      </Field>
      <div className="grid2">
        <Field label="Move X">
          <NumberControl value={f.x || null} placeholder={0} min={-Math.max(room, 0.001)} max={Math.max(room, 0.001)} step={0.005} onChange={(v) => set({ x: v ?? 0 }, 'Moved the video', 'framing:x')} />
        </Field>
        <Field label="Move Y">
          <NumberControl value={f.y || null} placeholder={0} min={-Math.max(room, 0.001)} max={Math.max(room, 0.001)} step={0.005} onChange={(v) => set({ y: v ?? 0 }, 'Moved the video', 'framing:y')} />
        </Field>
      </div>
      {raw !== undefined && (
        <button
          className="btn btn-small"
          onClick={() => {
            updateSettings({ framing: undefined }, 'Reset the framing of the video');
            sealHistory();
          }}
        >
          Reset framing
        </button>
      )}
    </>
  );
}

/** A Video / Voice piece (one kept segment of the source). */
export function PieceInspector({ index }: { index: number }) {
  const edl = useEditor((s) => s.history.entries[s.history.index].doc.edl);
  const fps = useEditor((s) => s.fps);
  const unlinkedManual = useEditor((s) => s.unlinkedPieces);
  const projectId = useEditor((s) => s.projectId);
  const sourcePath = useEditor((s) => s.project?.media?.source ?? null);
  if (!edl || !edl.segments[index]) return <div className="muted pad">This piece no longer exists.</div>;
  const p = layoutEdl(edl, fps)[index];
  const unlinked = unlinkedManual.includes(index) || !!p.audioOffset;
  const set = (patch: { audio_offset?: number; gain_db?: number; mute_audio?: boolean }, label: string, key?: string) => setPieceAudioFrom(getDoc(), index, patch, label, key);
  return (
    <div className="form inspector-form">
      <div className="insp-head" style={{ '--c': '#8b93a7' } as React.CSSProperties}>
        <div className="insp-title">Video piece {index + 1}</div>
        <div className="muted small">A part of the original video placed on the timeline. Trimming it leaves a gap (nothing else moves); the ripple tool (B) and Shift+Delete close up.</div>
      </div>
      <RangeFields
        id={`piece:${index}`}
        start={p.outStart}
        end={p.outEnd}
        inn={p.srcStart}
        out={p.srcEnd}
        fps={fps}
        fileUrl={projectId && sourcePath ? api().mediaUrl(projectId, sourcePath) : null}
        fileDuration={sourceDuration() < 1e9 ? sourceDuration() : null}
        fileNote={p.gapBefore ? `${p.gapBefore.toFixed(2)} s gap before it` : undefined}
        onChange={(w, label, key) => {
          // the timeline end of a piece is its file out (the length is the same on both)
          const want = w.end !== undefined ? { out: p.srcStart + (w.end - p.outStart) } : w;
          placePieceFrom(getDoc(), index, want, `Video piece ${index + 1}: ${label.charAt(0).toLowerCase()}${label.slice(1)}`, key);
        }}
      />
      <div className="kv">
        <span>Length</span>
        <span className="mono">{(p.outEnd - p.outStart).toFixed(2)} s ({formatTime(p.outStart)} - {formatTime(p.outEnd)})</span>
      </div>
      <FramingSection />
      <h4 className="form-sub">Voice</h4>
      <Field label="Linked to the picture">
        <div className="row">
          <Toggle
            checked={!unlinked}
            label={unlinked ? 'unlinked' : 'linked'}
            onChange={(linked) => {
              if (linked) {
                useEditor.setState((s) => ({ unlinkedPieces: s.unlinkedPieces.filter((i) => i !== index) }));
                if (p.audioOffset) set({ audio_offset: 0 }, `Linked the voice of piece ${index + 1} back`);
              } else useEditor.setState((s) => ({ unlinkedPieces: [...s.unlinkedPieces, index] }));
            }}
          />
          {unlinked ? <Link2Off size={14} className="muted" /> : <Link2 size={14} className="muted" />}
        </div>
      </Field>
      {unlinked && (
        <Field label="Voice offset (s)" help="+ plays the voice later. Or drag the Voice piece on the timeline.">
          <NumberControl value={p.audioOffset} placeholder={0} min={-2} max={2} step={0.01} onChange={(v) => set({ audio_offset: v ?? 0 }, `Set the voice offset of piece ${index + 1} to ${(v ?? 0).toFixed(2)} s`, `aoff:${index}`)} />
        </Field>
      )}
      <Field label="Voice gain (dB)">
        <NumberControl value={p.gainDb || null} placeholder={0} min={-24} max={12} step={0.5} onChange={(v) => set({ gain_db: v ?? 0 }, `Set the voice gain of piece ${index + 1} to ${(v ?? 0).toFixed(1)} dB`, `again:${index}`)} />
      </Field>
      <Field label="Mute this voice">
        <Toggle checked={p.muteAudio} onChange={(m) => set({ mute_audio: m }, `${m ? 'Muted' : 'Unmuted'} the voice of piece ${index + 1}`)} />
      </Field>
      <div className="row insp-actions">
        <button className="btn btn-small" onClick={() => splitPieceAtPlayhead()} title="S">
          <Scissors size={12} /> Split at playhead
        </button>
        <button className="btn btn-small btn-danger" onClick={() => deleteSelectedPieces(false)} title="Delete: lift, a gap stays and nothing moves">
          <Trash2 size={12} /> Lift
        </button>
        <button className="btn btn-small btn-danger" onClick={() => deleteSelectedPieces(true)} title="Shift+Delete: ripple delete, the pieces and clips after close up">
          <Trash2 size={12} /> Ripple delete
        </button>
      </div>
    </div>
  );
}
