import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { MusicSettings, MusicTrack } from '../../api/types';
import { updateSettings } from '../../state/actions';
import { usePlan } from '../../state/store';
import { Field, NumberControl, SelectControl, Toggle } from '../fields/Controls';
import { Select } from '../fields/Select';

const LOOKS = ['creator', 'cinematic', 'natural', 'none'];
const LOUDNESS = ['loud', 'social', 'reference'];
const EQ = ['none', 'voice', 'warm', 'bright', 'broadcast'];

/** Plan-level settings: look, loudness, music bed, sound design and voice filters (`audio` block). */
export function AudioPanel() {
  const plan = usePlan();
  const [music, setMusic] = useState<MusicTrack[]>([]);
  useEffect(() => {
    api().listMusic().then(setMusic).catch(() => setMusic([]));
  }, []);
  const m: MusicSettings = (plan.music as MusicSettings | null | undefined) ?? {};
  const audio = (plan.audio ?? {}) as Record<string, unknown>;
  const custom = typeof plan.loudness === 'number' || (typeof plan.loudness === 'string' && !LOUDNESS.includes(plan.loudness) && plan.loudness !== '');
  const setMusicKey = (k: string, v: unknown, coalesce?: string) => {
    const next: Record<string, unknown> = { ...m, [k]: v };
    if (v === null || v === undefined || v === '') delete next[k];
    updateSettings({ music: Object.keys(next).length ? (next as MusicSettings) : undefined }, 'Music', coalesce);
  };
  const setAudio = (k: string, v: unknown, coalesce?: string) => {
    const next: Record<string, unknown> = { ...audio, [k]: v };
    if (v === null || v === undefined) delete next[k];
    updateSettings({ audio: Object.keys(next).length ? next : undefined }, 'Voice filters', coalesce);
  };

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
      <Field label="Track" help={m.file && !music.some((x) => x.file === m.file) ? m.file : undefined}>
        <div className="col">
          <Select
            ariaLabel="Music track"
            value={music.some((x) => x.file === m.file) ? m.file! : m.file ? '__custom' : ''}
            options={[
              { value: '', label: 'no music' },
              ...music.map((x) => ({
                value: x.file,
                label: x.name ?? x.file,
                hint: [x.bpm ? `${x.bpm} bpm` : '', x.score !== undefined ? `fit ${Math.round(x.score * 100)}` : ''].filter(Boolean).join(' · '),
              })),
              ...(m.file && !music.some((x) => x.file === m.file) ? [{ value: '__custom', label: m.file.split(/[\/]/).pop() ?? m.file }] : []),
            ]}
            onChange={(v) => {
              if (v === '__custom') return;
              if (!v) updateSettings({ music: undefined }, 'Remove music');
              else setMusicKey('file', v);
            }}
          />
          <input
            className="input small"
            placeholder="or a path to a track"
            defaultValue={m.file && !music.some((x) => x.file === m.file) ? m.file : ''}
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
          <Field label="Under voice (dB)" help="how far the music sits under the voice">
            <NumberControl value={m.under_voice} placeholder={9} min={0} max={24} step={0.5} onChange={(v) => setMusicKey('under_voice', v, 'music.under')} />
          </Field>
          <Field label="Ducking (dB)">
            <NumberControl value={m.duck} placeholder={4} min={0} max={12} step={0.5} onChange={(v) => setMusicKey('duck', v, 'music.duck')} />
          </Field>
          <Field label="Voice carve (dB)" help="EQ dip in the music where the voice lives">
            <NumberControl value={m.carve} placeholder={4} min={0} max={12} step={0.5} onChange={(v) => setMusicKey('carve', v, 'music.carve')} />
          </Field>
        </>
      )}

      <h3 className="form-title">Sound design</h3>
      <Field label="Automatic SFX" help="whooshes and hits on transitions and pop-ups">
        <Toggle checked={plan.sfx !== false} onChange={(v) => updateSettings({ sfx: v }, v ? 'SFX on' : 'SFX off')} />
      </Field>
      <Field label="SFX level (dB)">
        <NumberControl value={audio.sfx_db} placeholder={0} min={-24} max={6} step={0.5} onChange={(v) => setAudio('sfx_db', v, 'audio.sfx')} />
      </Field>
      <Field label="Music level (dB)">
        <NumberControl value={audio.music_db} placeholder={0} min={-24} max={6} step={0.5} onChange={(v) => setAudio('music_db', v, 'audio.music')} />
      </Field>

      <h3 className="form-title">Voice</h3>
      <Field label="Denoise">
        <NumberControl value={audio.denoise} placeholder={0.5} min={0} max={1} step={0.05} onChange={(v) => setAudio('denoise', v, 'audio.denoise')} />
      </Field>
      <Field label="De-reverb">
        <NumberControl value={audio.dereverb} placeholder={0} min={0} max={1} step={0.05} onChange={(v) => setAudio('dereverb', v, 'audio.dereverb')} />
      </Field>
      <Field label="EQ preset">
        <SelectControl value={audio.eq} options={EQ} placeholder="voice" onChange={(v) => setAudio('eq', v)} />
      </Field>
      <Field label="De-ess">
        <NumberControl value={audio.deess} placeholder={0.3} min={0} max={1} step={0.05} onChange={(v) => setAudio('deess', v, 'audio.deess')} />
      </Field>
      <Field label="Compression">
        <NumberControl value={audio.compress} placeholder={0.5} min={0} max={1} step={0.05} onChange={(v) => setAudio('compress', v, 'audio.compress')} />
      </Field>
    </div>
  );
}
