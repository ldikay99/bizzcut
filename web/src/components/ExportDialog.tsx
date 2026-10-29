import { useEffect, useState } from 'react';
import { Download, ExternalLink, Film, Loader2, Music, X } from 'lucide-react';
import { api } from '../api';
import type { ExportOptions, ExportPreset } from '../api/types';
import { isActive, jobFraction, jobLabel, jobResultUrl } from '../lib/jobs';
import { cancelJob, trackJob } from '../state/actions';
import { flushSave } from '../state/sync';
import { activeVersionName, toast, useEditor } from '../state/store';
import { Select } from './fields/Select';
import { baseName, downloadHref } from '../lib/uploads';

const CODECS: ExportOptions['codec'][] = ['h264', 'hevc', 'prores', 'vp9', 'av1'];
const REFRAME: ExportOptions['reframe'][] = ['fit', 'fill-blur', 'face-crop'];

function presetSize(p: ExportPreset) {
  if (p.width && p.height) return `${p.width}×${p.height}`;
  return p.kind === 'audio' ? 'audio' : '';
}

export default function ExportDialog() {
  const id = useEditor((s) => s.projectId)!;
  const jobs = useEditor((s) => s.jobs);
  const versionName = useEditor(activeVersionName);
  const [presets, setPresets] = useState<ExportPreset[] | null>(null);
  const [mode, setMode] = useState<'preset' | 'custom'>('preset');
  const [preset, setPreset] = useState('reels-1080');
  const [opts, setOpts] = useState<ExportOptions>({ width: 1080, height: 1920, fps: 30, codec: 'h264', quality: 18, reframe: 'fit', audio_codec: 'aac', audio_bitrate: '256k', loudness: -10 });
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => useEditor.setState({ exportOpen: false });

  useEffect(() => {
    api()
      .exportPresets()
      .then((p) => {
        setPresets(p);
        if (p.length && !p.some((x) => x.id === preset)) setPreset(p[0].id);
      })
      .catch(() => setPresets([]));
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const job = jobId ? jobs[jobId] : null;
  const url = job && job.state === 'done' ? jobResultUrl(job, (f) => api().mediaUrl(id, f)) : null;
  const out = job?.result && typeof (job.result as Record<string, unknown>).out === 'string' ? String((job.result as Record<string, unknown>).out) : null;

  const start = async (kind: 'export' | 'final') => {
    setBusy(true);
    try {
      await flushSave();
      const j =
        kind === 'final'
          ? await api().render(id)
          : await api().exportProject(id, mode === 'preset' ? { preset } : { options: opts });
      trackJob(j);
      setJobId(j.id);
    } catch (e) {
      toast(`Export failed: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const num = (k: keyof ExportOptions) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setOpts({ ...opts, [k]: e.target.value === '' ? undefined : Number(e.target.value) });

  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Export">
        <header className="modal-head">
          <h2>
            Export{versionName ? <span className="muted"> · {versionName}</span> : null}
          </h2>
          <button className="icon-btn" onClick={close} title="Close (Esc)">
            <X size={16} />
          </button>
        </header>
        <div className="seg">
          <button className={mode === 'preset' ? 'active' : ''} onClick={() => setMode('preset')}>
            Presets
          </button>
          <button className={mode === 'custom' ? 'active' : ''} onClick={() => setMode('custom')}>
            Custom
          </button>
        </div>
        {mode === 'preset' ? (
          <div className="preset-grid">
            {!presets && <div className="muted">Loading presets…</div>}
            {presets?.map((p) => (
              <button key={p.id} className={`preset ${preset === p.id ? 'active' : ''}`} onClick={() => setPreset(p.id)}>
                <div className="row between">
                  <b>{p.label ?? p.id}</b>
                  {p.kind === 'audio' || p.id.startsWith('audio') ? <Music size={14} /> : <Film size={14} />}
                </div>
                <div className="muted small">{p.desc ?? ''}</div>
                <div className="mono small">{presetSize(p)}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="form custom-export">
            <div className="grid3">
              <label>
                Width
                <input className="input" type="number" value={opts.width ?? ''} onChange={num('width')} />
              </label>
              <label>
                Height
                <input className="input" type="number" value={opts.height ?? ''} onChange={num('height')} />
              </label>
              <label>
                FPS
                <input className="input" type="number" value={opts.fps ?? ''} onChange={num('fps')} />
              </label>
              <label>
                Codec
                <Select value={String(opts.codec ?? '')} options={CODECS as string[]} onChange={(v) => setOpts({ ...opts, codec: v as ExportOptions['codec'] })} />
              </label>
              <label title="CRF (lower = better) or a bitrate like 20M">
                Quality
                <input className="input" value={opts.quality ?? ''} onChange={(e) => setOpts({ ...opts, quality: /^\d+$/.test(e.target.value) ? Number(e.target.value) : e.target.value })} />
              </label>
              <label>
                Reframe
                <Select value={String(opts.reframe ?? '')} options={REFRAME as string[]} onChange={(v) => setOpts({ ...opts, reframe: v as ExportOptions['reframe'] })} />
              </label>
              <label>
                Audio codec
                <Select value={String(opts.audio_codec ?? '')} options={['aac', 'pcm', 'mp3', 'opus']} onChange={(v) => setOpts({ ...opts, audio_codec: v })} />
              </label>
              <label>
                Audio bitrate
                <input className="input" value={opts.audio_bitrate ?? ''} onChange={(e) => setOpts({ ...opts, audio_bitrate: e.target.value })} />
              </label>
              <label>
                Loudness (LUFS)
                <input className="input" type="number" value={opts.loudness ?? ''} onChange={num('loudness')} />
              </label>
            </div>
            <div className="row wrap">
              {[
                ['9:16 1080', 1080, 1920],
                ['16:9 1080', 1920, 1080],
                ['1:1 1080', 1080, 1080],
                ['9:16 4K', 2160, 3840],
              ].map(([l, w, h]) => (
                <button key={String(l)} className="btn btn-small" onClick={() => setOpts({ ...opts, width: Number(w), height: Number(h) })}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}
        {job && (
          <div className="export-job">
            <div className="row between">
              <span>{jobLabel(job)}</span>
              {isActive(job) && (
                <button className="btn btn-small" onClick={() => void cancelJob(job.id)}>
                  Cancel
                </button>
              )}
            </div>
            <div className="progress">
              <div className={`progress-bar ${job.state === 'error' ? 'bad' : ''}`} style={{ width: `${jobFraction(job) * 100}%` }} />
            </div>
            {job.error && <div className="error small">{job.error}</div>}
            {job.state === 'done' && (
              <div className="row wrap">
                {out && <span className="mono small ellipsis grow">{baseName(out)}</span>}
                {url && (
                  <>
                    <a className="btn btn-small" href={url} target="_blank" rel="noreferrer">
                      <ExternalLink size={13} /> Open
                    </a>
                    <a className="btn btn-small btn-primary" href={downloadHref(url)} download={out ? baseName(out) : true}>
                      <Download size={13} /> Download
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        )}
        <footer className="modal-foot">
          <button className="btn btn-ghost" onClick={() => void start('final')} disabled={busy} title="The single final deliverable next to the source video">
            Final render
          </button>
          <div className="grow" />
          <button className="btn" onClick={close}>
            Close
          </button>
          <button className="btn btn-primary" onClick={() => void start('export')} disabled={busy || (job !== null && isActive(job))}>
            {busy || (job && isActive(job)) ? <Loader2 size={14} className="spin" /> : <Download size={14} />} Export
          </button>
        </footer>
      </div>
    </div>
  );
}
