// The project's own frames for scene thumbnails (Effects library, camera moves, grade looks, transitions): two
// frames of the cut (A around 30 %, B around 65 % of the edit) and the tracked face on each, loaded once per cut.
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { loadMeta } from '../../preview/media';
import type { Face, ThumbScene } from '../../preview/thumbs';
import { thumbs } from '../../preview/thumbs';
import { useEditor } from '../../state/store';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

let cache: { key: string; frames: Promise<ImageBitmap[] | null>; faces: Promise<[Face, Face] | null>; scene?: ThumbScene } | null = null;
const TA = 0.3;
const TB = 0.66;
const DEFAULT_FACE: Face = [0.5, 0.4, 0.2];

async function grab(url: string, times: number[]): Promise<ImageBitmap[]> {
  const v = document.createElement('video');
  v.muted = true;
  v.preload = 'auto';
  v.crossOrigin = 'anonymous';
  v.playsInline = true;
  v.src = url;
  await new Promise<void>((res, rej) => {
    v.onloadeddata = () => res();
    v.onerror = () => rej(new Error('cut video'));
  });
  const out: ImageBitmap[] = [];
  for (const t of times) {
    await new Promise<void>((res) => {
      v.onseeked = () => res();
      v.currentTime = Math.max(0, Math.min(t, (v.duration || t) - 0.05));
    });
    const scale = Math.min(1, 540 / Math.max(1, v.videoWidth));
    out.push(await createImageBitmap(v, { resizeWidth: Math.round(v.videoWidth * scale), resizeHeight: Math.round(v.videoHeight * scale), resizeQuality: 'high' }));
  }
  v.removeAttribute('src');
  v.load();
  return out;
}

/** faces of frames A and B from the preview meta (slow the first time: it is computed by the server) */
async function faces(projectId: string, duration: number): Promise<[Face, Face] | null> {
  const meta = await loadMeta(BASE, projectId, 'creator');
  const at = (t: number): Face => {
    const i = Math.max(0, Math.min(meta.n - 1, Math.round(t * meta.fps)));
    const k = i * 3;
    return meta.hasFace[i] ? [meta.face[k], meta.face[k + 1], Math.max(0.05, meta.face[k + 2])] : DEFAULT_FACE;
  };
  return meta.n ? [at(duration * TA), at(duration * TB)] : null;
}

/** loads the project's scene into the thumbnail renderer; returns H / W of the project's frames */
export function useThumbScene(): number {
  const projectId = useEditor((s) => s.projectId);
  const cut = useEditor((s) => (s.project?.media as { cut?: string | null } | undefined)?.cut ?? null);
  const duration = useEditor((s) => s.duration);
  const [aspect, setAspect] = useState(16 / 9);
  useEffect(() => {
    if (!projectId || !cut || !duration) return;
    const url = api().mediaUrl(projectId, cut);
    if (!url) return;
    const key = `${projectId}|${url}`;
    if (cache?.key !== key) {
      cache = { key, frames: grab(url, [duration * TA, duration * TB]).catch(() => null), faces: faces(projectId, duration).catch(() => null) };
    }
    const c = cache;
    let live = true;
    // the frames first (fast), the tracked faces when the meta arrives
    void c.frames.then((fr) => {
      if (!live || !fr) return;
      if (fr[0].width) setAspect(fr[0].height / fr[0].width);
      c.scene ??= { a: fr[0], b: fr[1], faceA: DEFAULT_FACE, faceB: DEFAULT_FACE };
      thumbs().setScene(c.scene);
      void c.faces.then((f) => {
        if (!f || c.scene?.faceA === f[0]) return;
        c.scene = { a: fr[0], b: fr[1], faceA: f[0], faceB: f[1] };
        if (live) thumbs().setScene(c.scene);
      });
    });
    return () => {
      live = false;
    };
  }, [projectId, cut, duration]);
  return aspect;
}
