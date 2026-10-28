import { useEffect, useState } from 'react';
import { Camera, Copy, ExternalLink, Plus } from 'lucide-react';
import { api } from '../../api';
import { thumbnail } from '../../lib/thumbnails';
import { parseMedia, serializeMedia } from '../../model/media';
import { clipName } from '../../model/plan';
import { formatTime, r4 } from '../../model/time';
import { updateClipParams } from '../../state/actions';
import { playback } from '../../state/playback';
import { toast, useEditor, usePlan, useSingleSelection } from '../../state/store';
import { useMediaUrl } from '../player/useMediaUrl';
import { AssetsSection } from './AssetsSection';
import { baseName } from '../../lib/uploads';

function Thumb({ src, t }: { src: string | null; t: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    thumbnail(src, t, 120).then((u) => on && setUrl(u));
    return () => {
      on = false;
    };
  }, [src, t]);
  return url ? <img className="thumb" src={url} alt={`frame at ${formatTime(t)}`} /> : <div className="thumb thumb-empty" />;
}

export function MediaPanel() {
  const project = useEditor((s) => s.project);
  const id = useEditor((s) => s.projectId);
  const plan = usePlan();
  const clip = useSingleSelection();
  const catalog = useEditor((s) => s.catalog);
  const { cutUrl } = useMediaUrl();
  const [frames, setFrames] = useState<number[]>([]);

  // frames already referenced by clips ("@t")
  const used = Array.from(
    new Set(
      plan.effects.flatMap((c) =>
        Object.values(c)
          .filter((v) => typeof v === 'string' && v.includes('@'))
          .flatMap((v) => parseMedia(v).filter((m) => m.kind === 'frame').map((m) => (m.kind === 'frame' ? m.t : 0))),
      ),
    ),
  ).sort((a, b) => a - b);
  const all = Array.from(new Set([...frames, ...used])).sort((a, b) => a - b);
  const mediaKey = clip ? catalog.get(clip.fx)?.params.find((p) => p.type === 'media')?.key : undefined;

  const a = (project?.analysis ?? {}) as Record<string, unknown>;
  const probe = (a.probe ?? {}) as Record<string, unknown>;
  const files = Object.entries(project?.media ?? {}).filter(([, v]) => typeof v === 'string' && v) as [string, string][];

  return (
    <div className="form">
      <AssetsSection />
      <h3 className="form-title">Source</h3>
      <div className="kv">
        <span>Video</span>
        <span className="ellipsis">{project?.source ? baseName(project.source) : '-'}</span>
        {probe.w ? (
          <>
            <span>Size</span>
            <span>
              {String(probe.w)}×{String(probe.h)} · {String(probe.fps ?? 30)} fps
            </span>
          </>
        ) : null}
        {a.language ? (
          <>
            <span>Language</span>
            <span>{String(a.language)}</span>
          </>
        ) : null}
        {project?.edl?.segments ? (
          <>
            <span>Kept segments</span>
            <span>{project.edl.segments.length}</span>
          </>
        ) : null}
        {project?.timeline?.cuts ? (
          <>
            <span>Cuts</span>
            <span>{project.timeline.cuts.length}</span>
          </>
        ) : null}
      </div>

      <h3 className="form-title">Files</h3>
      <ul className="file-list">
        {files.map(([k, f]) => {
          const url = id ? api().mediaUrl(id, f) : null;
          return (
            <li key={k} className="row between">
              <span>
                <b>{k}</b> <span className="muted small">{f.split('?')[0].split('/').pop()}</span>
              </span>
              {url && (
                <a className="icon-btn" href={url} target="_blank" rel="noreferrer" title="Open">
                  <ExternalLink size={14} />
                </a>
              )}
            </li>
          );
        })}
        {!files.length && <li className="muted small">No media yet.</li>}
      </ul>

      <h3 className="form-title row between">
        Frames of this video
        <button className="btn btn-small" onClick={() => setFrames((f) => [...f, r4(playback.time)])} title="Grab the frame at the playhead">
          <Camera size={14} /> Grab @playhead
        </button>
      </h3>
      <p className="muted small">
        Reference frames as <code>@t</code> in media params (cards, refs, orbit…).{' '}
        {mediaKey ? 'Click + to add one to the selected clip.' : 'Select a clip with images to add frames to it.'}
      </p>
      <div className="frame-grid">
        {all.map((t) => (
          <div key={t} className="frame-cell">
            <button className="frame-thumb" onClick={() => playback.seek(t)} title="Go to frame">
              <Thumb src={cutUrl} t={t} />
              <span className="mono small">@{t}</span>
            </button>
            <div className="row">
              <button
                className="icon-btn"
                title="Copy @t"
                onClick={() => {
                  void navigator.clipboard?.writeText(`@${t}`);
                  toast(`Copied @${t}`);
                }}
              >
                <Copy size={13} />
              </button>
              {clip && mediaKey && (
                <button
                  className="icon-btn"
                  title={`Add to ${clipName(clip, catalog.get(clip.fx))}`}
                  onClick={() => {
                    const items = parseMedia(clip[mediaKey]);
                    items.push({ kind: 'frame', t, raw: `@${t}` });
                    updateClipParams(clip.id, { [mediaKey]: serializeMedia(items) }, 'Add frame');
                  }}
                >
                  <Plus size={13} />
                </button>
              )}
            </div>
          </div>
        ))}
        {!all.length && <div className="muted small">No frames yet.</div>}
      </div>
    </div>
  );
}
