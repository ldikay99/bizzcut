// Reel Studio brand marks, rendered inline (sources: public/brand/*.svg).
// Isotype: a yellow tile holding a vertical reel frame with a play mark and a caption line.

export const BRAND = { yellow: '#FFD60A', ink: '#141418', paper: '#F4F4F7' };

/** Isotype (symbol). `muted` = monochrome outline-ish version for empty states. */
export function BrandMark({ size = 28, muted = false, title }: { size?: number; muted?: boolean; title?: string }) {
  const tile = muted ? 'rgba(255,255,255,0.08)' : BRAND.yellow;
  const frame = muted ? 'rgba(255,255,255,0.18)' : BRAND.ink;
  const mark = muted ? 'rgba(255,255,255,0.45)' : BRAND.yellow;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect width="64" height="64" rx="14" fill={tile} />
      <rect x="18" y="7" width="28" height="50" rx="7" fill={frame} />
      <path d="M27.5 19.5v16.5L41 27.75z" fill={mark} />
      <rect x="24" y="42.5" width="16" height="4" rx="2" fill={mark} />
    </svg>
  );
}

/** Logotype (wordmark): set in the UI font so it stays crisp at any size. */
export function Wordmark({ size = 15 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      <span className="wordmark-a">Reel</span>
      <span className="wordmark-b">Studio</span>
    </span>
  );
}

/** Imagotype: symbol + wordmark. */
export function Imagotype({ size = 26, text = 15 }: { size?: number; text?: number }) {
  return (
    <span className="imagotype" aria-label="Reel Studio">
      <BrandMark size={size} />
      <Wordmark size={text} />
    </span>
  );
}
