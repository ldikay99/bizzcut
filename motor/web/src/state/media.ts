// The project's files as the live preview and the timeline see them (preview/mediaSources.ts): the assets list and the
// server's asset events (probe, proxy progress, waveform, filmstrip) keep it current.
import { api } from '../api';
import type { Asset, AssetMedia } from '../api/types';
import { setServedMedia } from '../preview/mediaSources';
import { useEditor } from './store';

const abs = (id: string, u: string | null | undefined) => (u ? api().mediaUrl(id, u) : null);

/** what the server prepared for a file, in the registry's terms */
export function servedOf(id: string, m: AssetMedia) {
  const ready = m.state !== 'pending' && m.state !== 'failed';
  return {
    url: ready ? abs(id, m.play) : null,
    kind: m.kind,
    w: m.w ?? null,
    h: m.h ?? null,
    duration: m.duration ?? null,
    alpha: !!m.alpha,
    has_audio: !!m.has_audio,
    progress: m.progress,
    strip: m.strip ? { ...m.strip, url: abs(id, m.strip.url)! } : null,
    peaks: abs(id, m.peaks),
  };
}

export function feedMedia(id: string, assets: Asset[]) {
  for (const a of assets) if (a.media) setServedMedia(a.path, servedOf(id, a.media));
  // the project's own main video can be a media clip too (the main camera in a corner over another recording)
  const p = useEditor.getState().project;
  const src = p?.source;
  const url = p?.media?.source;
  if (src && url) {
    const pr = (p?.analysis as { probe?: { w?: number; h?: number; dur?: number } } | null | undefined)?.probe;
    setServedMedia(src, { url: api().mediaUrl(id, url), kind: 'video', w: pr?.w ?? null, h: pr?.h ?? null, duration: pr?.dur ?? null, has_audio: true });
  }
}

/** {type: "assets", id, name, path, media}: one file got more of its media ready */
export function applyAssetEvent(id: string, e: { path?: unknown; name?: unknown; media?: unknown }) {
  if (typeof e.path !== 'string' || !e.media || typeof e.media !== 'object') return;
  const media = e.media as AssetMedia;
  const path = e.path;
  setServedMedia(path, servedOf(id, media));
  useEditor.setState((s) => {
    const known = s.assets.find((a) => a.path.toLowerCase() === path.toLowerCase());
    if (known) return { assets: s.assets.map((a) => (a === known ? { ...a, media } : a)) };
    return { assets: [...s.assets, { name: String(e.name ?? path.split('/').pop()), path, media, kind: media.kind }] };
  });
}
