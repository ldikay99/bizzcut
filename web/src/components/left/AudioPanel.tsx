// Plan-level settings with the engine's keys (docs/CONTRACT.md section 1): look, loudness, music bed
// (`music`), sound design (`sfx`) and voice processing (`audio`).
import { useEffect, useState } from 'react';
import { Crosshair, Plus, X } from 'lucide-react';
import { api } from '../../api';
import type { MusicSettings, MusicTrack } from '../../api/types';
import { r4 } from '../../model/time';
import { sealHistory, updateSettings } from '../../state/actions';
import { playback } from '../../state/playback';
import { usePlan } from '../../state/store';
import { Field, NumberControl, SelectControl, TimeControl, Toggle } from '../fields/Controls';
import { Select } from '../fields/Select';
import { AssetDrop } from '../upload/AssetDrop';
import { baseName } from '../../lib/uploads';

const LOOKS = ['creator', 'cinematic', 'natural', 'none'];
const LOUDNESS = ['loud', 'social', 'reference'];
const PRESETS = ['broadcast', 'natural', 'warm', 'bright', 'flat'];

type Drop = [number, number];

function asNumbers(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  return v.map(Number).filter(Number.isFinite);
}

function asDrops(v: unknown): Drop[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((d): d is unknown[] => Array.isArray(d) && d.length >= 2)
    .map((d) => [Number(d[0]), Number(d[1])] as Drop)
    .filter((d) => d.every(Number.isFinite));
}

/** Music hit points: list of edit times; unset = automatic (the first flash transition). */
function HitsEditor({ value, onChange }: { value: number[] | null; onChange(v: number[] | null): void }) {
  if (value === null)
    return (
      <div className="row">
        <span className="muted small grow">automatic (from flash transitions)</span>
        <button className="btn btn-small" onClick={() => onChange([r4(playback.time)])}>
          <Crosshair size={12} /> Set at playhead
        </button>
      </div>
    );
  return (
    <div className="lines">
      {value.map((t, i) => (
        <div key={i} className="line-row">
          <div className="grow">
            <TimeControl
              value={t}
              allowEmpty={false}
              onChange={(x) => {
                if (x === null) return;
                const next = value.slice();
                next[i] = x;
                onChange(next.sort((a, b) => a - b));
              }}
            />
          </div>
          <button className="icon-btn" title="Remove" onClick={() => onChange(value.filter((_, k) => k !== i))}>
            <X size={12} />
          </button>
        </div>
      ))}
      <div className="row">
        <button className="btn btn-small" onClick={() => onChange([...value, r4(playback.time)].sort((a, b) => a - b))}>
          <Plus size={12} /> Hit at playhead
        </button>
        <button className="link small" onClick={() => onChange(null)}>
          automatic
        </button>
      </div>
    </div>
  );
}

/** Drops: the music cuts out at t0 and slams back in on the beat at t1. */
function DropsEditor({ value, onChange }: { value: Drop[] | null; onChange(v: Drop[] | null): void }) {
  if (value === null)
    return (
      <div className="row">
        <span className="muted small grow">automatic (before the main hit)</span>
        <button className="btn btn-small" onClick={() => onChange([[r4(Math.max(0, playback.time - 0.55)), r4(playback.time)]])}>
          <Plus size={12} /> Drop here
        </button>
      </div>
    );
  return (
    <div className="lines">
      {value.map(([a, b], i) => (
        <div key={i} className="drop-row">
          <TimeControl value={a} allowEmpty={false} onChange={(x) => x !== null && onChange(value.map((d, k) => (k === i ? [x, Math.max(x, d[1])] : d)))} />
          <span className="muted small">to</span>
          <TimeControl value={b} allowEmpty={false} onChange={(x) => x !== null && onChange(value.map((d, k) => (k === i ? [Math.min(d[0], x), x] : d)))} />
          <button className="icon-btn" title="Remove" onClick={() => onChange(value.filter((_, k) => k !== i))}>
            <X size={12} />
          </button>
        </div>
      ))}
      <div className="row">
        <button className="btn btn-small" onClick={() => onChange([...value, [r4(Math.max(0, playback.time - 0.55)), r4(playback.time)]])}>
          <Plus size={12} /> Drop ending at playhead
        </button>
        <button className="link small" onClick={() => onChange(null)}>
          automatic
        </button>
      </div>
    </div>
  );
}

export function AudioPanel() {
  const plan = usePlan();
  const [music, setMusic] = useState<MusicTrack[]>([]);
  useEffect(() => {
    api().listMusic().then(setMusic).catch(() => setMusic([]));
  }, []);
  const m: MusicSettings = (plan.music as MusicSettings | null | undefined) ?? {};
  const audio = (plan.audio ?? {}) as Record<string, unknown>;
  const custom = typeof plan.loudness === 'number' || (typeof plan.loudness === 'string' && plan.loudness !== '' && !LOUDNESS.includes(plan.loudness));
  const known = music.some((x) => x.file === m.file);

  const setMusicKey = (k: string, v: unknown, coalesce?: string) => {
    const next: Record<string, unknown> = { ...m, [k]: v };
    if (v === null || v === undefined || v === '') delete next[k];
    updateSettings({ music: next.file ? (next as MusicSettings) : undefined }, 'Music', coalesce);
  };
  const setAudio = (k: string, v: unknown, coalesce?: string) => {
    const next: Record<string, unknown> = { ...audio, [k]: v };
    if (v === null || v === undefined) delete next[k];
    updateSettings({ audio: Object.keys(next).length ? next : undefined }, 'Voice', coalesce);
  };
  const num = (k: string, label: string, def: number | null, min: number, max: number, step: number, help?: string) => (
    <Field label={label} help={help}>
      <NumberControl value={audio[k]} placeholder={def} min={min} max={max} step={step} onChange={(v) => setAudio(k, v, `audio.${k}`)} />
    </Field>
  );

  return (
    <div className="form">
      <h3 className="form-title">Look</h3>
      <Field label="Colour grade" help="whole-reel look; grade-lane clips stack on top">
        <SelectControl value={plan.grade} options={LOOKS} placeholder="creator" onChange={(v) => updateSettings({ grade: v ?? undefined }, 'Grade')} />
      </Field>

      <h3 className="form-title">Loudness</h3>
      <Field label="Target">
        <Select
          ariaLabel="Loudness target"
          value={custom ? 'custom' : (plan.loudness as string) ?? ''}
          options={[
            { value: '', label: 'default (loud)' },
            { value: 'loud', label: 'loud (-10 LUFS)' },
            { value: 'social', label: 'social (-12 LUFS)' },
            { value: 'reference', label: 'reference (-14 LUFS)' },
            { value: 'custom', label: 'custom LUFS…' },
          ]}
          onChange={(v) => updateSettings({ loudness: v === 'custom' ? -14 : v || undefined }, 'Loudness')}
        />
      </Field>
      {custom && (
        <Field label="LUFS">
          <NumberControl value={plan.loudness} min={-24} max={-6} step={0.5} onChange={(v) => updateSettings({ loudness: v ?? undefined }, 'Loudness', 'loudness')} />
        </Field>
      )}
      <Field label="True-peak ceiling (dB)">
        <NumberControl value={plan.ceiling} placeholder={-1} min={-3} max={0} step={0.1} onChange={(v) => updateSettings({ ceiling: v ?? undefined }, 'Ceiling', 'ceiling')} />
      </Field>

      <h3 className="form-title">Music</h3>
      <Field label="Track" help={m.file && !known ? baseName(m.file) : undefined}>
        <div className="col">
          <AssetDrop label="Drop a track to use it" onAssets={(as) => as[0] && setMusicKey('file', as[0].path)}>
          <Select
            ariaLabel="Music track"
            value={known ? m.file! : m.file ? '__custom' : ''}
            options={[
              { value: '', label: 'no music' },
              ...music.map((x) => ({
                value: x.file,
                label: x.name ?? x.file.split(/[\\/]/).pop() ?? x.file,
                hint: [x.bpm ? `${x.bpm} bpm` : '', x.score !== undefined ? `fit ${Math.round(x.score * 100)}` : ''].filter(Boolean).join(' · '),
              })),
              ...(m.file && !known ? [{ value: '__custom', label: m.file.split(/[\\/]/).pop() ?? m.file }] : []),
            ]}
            onChange={(v) => {
              if (v === '__custom') return;
              if (!v) updateSettings({ music: undefined }, 'Remove music');
              else setMusicKey('file', v);
            }}
          />
          </AssetDrop>
          <input
            className="input small"
            placeholder="or a track path on the server"
            defaultValue=""
            key={m.file ?? ''}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== m.file) setMusicKey('file', v);
            }}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>
      </Field>
      {m.file && (
        <>
          <Field label="Under the voice (LU)" help="how far the music sits under the voice">
            <NumberControl value={m.under_voice} placeholder={9} min={0} max={24} step={0.5} onChange={(v) => setMusicKey('under_voice', v, 'music.under')} />
          </Field>
          <Field label="Ducking (dB)" help="extra dip while words are spoken">
            <NumberControl value={m.duck} placeholder={4} min={0} max={12} step={0.5} onChange={(v) => setMusicKey('duck', v, 'music.duck')} />
          </Field>
          <Field label="Voice carve (dB)" help="EQ dip in the music where the voice lives">
            <NumberControl value={m.carve} placeholder={4} min={0} max={12} step={0.5} onChange={(v) => setMusicKey('carve', v, 'music.carve')} />
          </Field>
          <Field label="Hits" help="a downbeat lands on the first hit (the main reveal)">
            <HitsEditor
              value={asNumbers(m.hits)}
              onChange={(v) => {
                setMusicKey('hits', v);
                sealHistory();
              }}
            />
          </Field>
          <Field label="Drops" help="music cuts out, then slams back in on the beat">
            <DropsEditor
              value={asDrops(m.drops)}
              onChange={(v) => {
                setMusicKey('drops', v);
                sealHistory();
              }}
            />
          </Field>
          <Field label="Ending">
            <SelectControl value={m.ending} options={['fade', 'cut']} placeholder="fade" onChange={(v) => setMusicKey('ending', v)} />
          </Field>
        </>
      )}

      <h3 className="form-title">Sound design</h3>
      <Field label="Automatic SFX" help="whooshes and hits on transitions and pop-ups">
        <Toggle checked={plan.sfx !== false} onChange={(v) => updateSettings({ sfx: v }, v ? 'SFX on' : 'SFX off')} />
      </Field>

      <h3 className="form-title">Voice</h3>
      <Field label="Tone preset">
        <SelectControl value={audio.voice_preset} options={PRESETS} placeholder="broadcast" onChange={(v) => setAudio('voice_preset', v)} />
      </Field>
      {num('denoise', 'Denoise', 0.8, 0, 1, 0.05, '0 off · 0.5 natural · 0.8 strong · 1 studio')}
      {num('dereverb', 'De-reverb', 0, 0, 1, 0.05, 'extra room-tail suppression')}
      {num('deess', 'De-ess', 0.5, 0, 1, 0.05)}
      {num('deplosive', 'De-plosive', 0.5, 0, 1, 0.05)}
      {num('mud', 'Mud cut', 0.5, 0, 1, 0.05, 'dynamic low-mid cut')}
      {num('compress', 'Compression', 0.5, 0, 1, 0.05, 'leveler + compressor')}
      {num('pauses', 'Quieter pauses (dB)', null, 0, 20, 0.5, 'room noise between words lowered by; empty = automatic')}
      {num('hpf', 'High-pass (Hz)', null, 20, 200, 5, 'empty = the preset value')}
      <Field label="De-click" help="for damaged recordings only (slower)">
        <Toggle checked={audio.declick === true || audio.declick === '1' || audio.declick === 1} onChange={(v) => setAudio('declick', v ? true : undefined)} />
      </Field>
      {num('voice_lufs', 'Voice stem loudness (LUFS)', -14, -24, -8, 0.5)}
      {num('voice_ceiling', 'Voice stem ceiling (dBTP)', -1.5, -6, 0, 0.1)}
    </div>
  );
}
