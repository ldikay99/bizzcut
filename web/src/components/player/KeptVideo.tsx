// The player's main <video>, kept for a little while after the player goes away (the editor was left for the home
// page): opening the project again puts the same element back - loaded, its frames decoded, routed into the live
// soundtrack - instead of a new one that loads the cut from scratch. One element is kept, for KEEP_MS; a different
// URL (another project, a new cut: the server's media URLs change with the file) never reuses it.
import { useLayoutEffect, useRef } from 'react';

export const KEEP_MS = 90_000;

let kept: { src: string; v: HTMLVideoElement; timer: ReturnType<typeof setTimeout> } | null = null;

function release(v: HTMLVideoElement) {
  v.pause();
  v.removeAttribute('src');
  v.load();
}

function dropKept() {
  if (!kept) return;
  clearTimeout(kept.timer);
  release(kept.v);
  kept = null;
}

/** the kept element of `src` (taken out), else null */
export function takeKeptVideo(src: string): HTMLVideoElement | null {
  if (!kept || kept.src !== src || kept.v.error) {
    dropKept();
    return null;
  }
  const v = kept.v;
  clearTimeout(kept.timer);
  kept = null;
  return v;
}

/** keep `v` (playing `src`) for the next player; the one kept before goes */
export function keepVideo(src: string, v: HTMLVideoElement) {
  if (kept?.v !== v) dropKept();
  v.pause();
  kept = { src, v, timer: setTimeout(dropKept, KEEP_MS) };
}

export interface KeptVideoProps {
  src: string;
  className?: string;
  /** called with the element once it is in the page, and with null when it leaves */
  onRef: (v: HTMLVideoElement | null) => void;
  /** also called at once for a kept element that already has its metadata */
  onLoadedMetadata: (v: HTMLVideoElement) => void;
  onError: () => void;
}

export function KeptVideo({ src, className, onRef, onLoadedMetadata, onError }: KeptVideoProps) {
  const host = useRef<HTMLDivElement>(null);
  const cbs = useRef({ onRef, onLoadedMetadata, onError });
  cbs.current = { onRef, onLoadedMetadata, onError };
  useLayoutEffect(() => {
    const box = host.current;
    if (!box) return;
    let v = takeKeptVideo(src);
    const reused = !!v;
    if (!v) {
      v = document.createElement('video');
      // from the network, only what showing and playing needs (the cut's light copy is downloaded whole for this
      // browser at the same time: buffering ahead too fetched the same 18 MB twice on a first visit); a copy already
      // in the browser (blob:) loads everything at once
      v.preload = src.startsWith('blob:') ? 'auto' : 'metadata';
      v.playsInline = true;
      v.crossOrigin = 'anonymous';
      v.src = src;
    }
    const el = v;
    el.className = className ?? '';
    const meta = () => cbs.current.onLoadedMetadata(el);
    const err = () => cbs.current.onError();
    el.addEventListener('loadedmetadata', meta);
    el.addEventListener('error', err);
    box.appendChild(el);
    cbs.current.onRef(el);
    if (reused && el.readyState >= 1) meta();
    return () => {
      el.removeEventListener('loadedmetadata', meta);
      el.removeEventListener('error', err);
      el.remove();
      cbs.current.onRef(null);
      // kept even while it still loads: a remount right away (the player re-rendering its stage) takes it back with its
      // request running (stopping it midway kept the cut out of the browser's HTTP cache, and a reload fetched it again)
      if (!el.error) keepVideo(src, el);
      else release(el);
    };
  }, [src, className]);
  return <div ref={host} className="kept-video" />;
}
