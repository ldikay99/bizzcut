// Poster of a project: the version's thumbnail at its own aspect over a blurred fill of itself (vertical and
// horizontal sources both look right in the same card), and on hover a scrub through a strip of frames - one
// small JPEG fetched on the first hover, never a video. Resting on the poster plays the strip as a short loop
// (not with reduced motion).
import { memo, useEffect, useRef, useState } from 'react';
import { frameAt, SHEET_FRAMES } from '../../lib/dashboard';
import { thumbnail } from '../../lib/thumbnails';

/** card tiles are 4:5 (see .poster in home.css) */
const TILE = 4 / 5;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const sheets = new Map<string, Promise<boolean>>();

function loadSheet(url: string): Promise<boolean> {
  let p = sheets.get(url);
  if (!p) {
    p = new Promise<boolean>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    });
    sheets.set(url, p);
  }
  return p;
}

export const Poster = memo(function Poster({
  src,
  grab,
  sheet,
  ratio,
  scrub = true,
  eager = false,
  className = '',
  children,
}: {
  /** poster image url */
  src: string | null;
  /** no poster url (older server): grab a frame of this video in the browser */
  grab?: string | null;
  /** strip of SHEET_FRAMES frames side by side */
  sheet?: string | null;
  /** width / height of the video when known (else read from the image) */
  ratio?: number | null;
  scrub?: boolean;
  eager?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const [url, setUrl] = useState<string | null>(src);
  const [ar, setAr] = useState<number | null>(ratio ?? null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [frame, setFrame] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const idle = useRef<number | undefined>(undefined);
  const loop = useRef<number | undefined>(undefined);
  const hovering = useRef(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
    if (src) return setUrl(src);
    setUrl(null);
    if (!grab) return;
    let on = true;
    thumbnail(grab, 1, 320).then((u) => on && (u ? setUrl(u) : setFailed(true)));
    return () => {
      on = false;
    };
  }, [src, grab]);
  useEffect(() => {
    if (ratio) setAr(ratio);
  }, [ratio]);
  useEffect(() => setReady(false), [sheet]);
  useEffect(() => () => stop(), []);

  const stop = () => {
    window.clearTimeout(idle.current);
    window.clearInterval(loop.current);
    loop.current = undefined;
  };
  // still for a moment on the poster: play the strip as a loop
  const arm = () => {
    stop();
    if (reducedMotion()) return;
    idle.current = window.setTimeout(() => {
      loop.current = window.setInterval(() => setFrame((f) => ((f ?? 0) + 1) % SHEET_FRAMES), 420);
    }, 650);
  };

  const canScrub = scrub && !!sheet;
  const enter = (e: React.PointerEvent) => {
    if (!canScrub || e.pointerType === 'touch') return;
    hovering.current = true;
    void loadSheet(sheet!).then((ok) => {
      if (!ok || !hovering.current) return;
      setReady(true);
      arm();
    });
    move(e);
  };
  const move = (e: React.PointerEvent) => {
    if (!canScrub || e.pointerType === 'touch' || !hovering.current) return;
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setFrame(frameAt(e.clientX - r.left, r.width));
    if (loop.current !== undefined || idle.current !== undefined) arm();
  };
  const leave = () => {
    hovering.current = false;
    stop();
    idle.current = undefined;
    setFrame(null);
  };

  const fit = ar ? (ar < TILE ? 'tall' : 'wide') : 'tall';
  const showSheet = ready && frame !== null && !!sheet;
  const has = !!url && !failed;
  return (
    <div
      ref={box}
      className={`poster fit-${fit} ${loaded || !has ? 'loaded' : ''} ${className}`}
      style={{ '--ar': ar ?? 9 / 16 } as React.CSSProperties}
      onPointerEnter={enter}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      {has && <img className="poster-bg" src={url!} alt="" aria-hidden draggable={false} loading={eager ? 'eager' : 'lazy'} decoding="async" />}
      <div className="poster-frame">
        {has ? (
          <img
            className="poster-img"
            src={url!}
            alt=""
            draggable={false}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={(e) => {
              const i = e.currentTarget;
              if (!ratio && i.naturalWidth && i.naturalHeight) setAr(i.naturalWidth / i.naturalHeight);
              setLoaded(true);
            }}
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="poster-empty" aria-hidden>
            <svg viewBox="0 0 48 48" width="34" height="34">
              <rect x="13" y="5" width="22" height="38" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M21 18v12l9-6z" fill="currentColor" />
            </svg>
          </div>
        )}
        {showSheet && (
          <div
            className="poster-sheet"
            aria-hidden
            style={{ backgroundImage: `url("${sheet}")`, backgroundSize: `${SHEET_FRAMES * 100}% 100%`, backgroundPositionX: `${(frame! / (SHEET_FRAMES - 1)) * 100}%` }}
          />
        )}
      </div>
      {showSheet && (
        <div className="poster-scrub" aria-hidden>
          <span style={{ width: `${((frame! + 1) / SHEET_FRAMES) * 100}%` }} />
        </div>
      )}
      {children}
    </div>
  );
});
