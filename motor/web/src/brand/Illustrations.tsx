// Small line illustrations for empty states and onboarding. One style: 1.6 px rounded strokes in the muted
// UI colour, one yellow accent element (the brand colour), 120 x 72 canvas.
const S = { stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
const ACCENT = '#FFD60A';

function Frame({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <svg className="illo" width="120" height="72" viewBox="0 0 120 72" role="img" aria-label={label}>
      {children}
    </svg>
  );
}

/** Timeline lanes with one clip being picked: "select a clip". */
export function EmptySelect() {
  return (
    <Frame label="Select a clip">
      <path {...S} d="M8 20h104M8 38h104M8 56h104" opacity="0.35" />
      <rect {...S} x="14" y="12" width="26" height="14" rx="3" />
      <rect {...S} x="70" y="48" width="34" height="14" rx="3" />
      <rect x="46" y="30" width="30" height="14" rx="3" fill={ACCENT} fillOpacity="0.18" stroke={ACCENT} strokeWidth="1.6" />
      <path {...S} d="M70 40l9 19 3-7 7-3z" fill="#16161a" />
    </Frame>
  );
}

/** Speech bubble turning into words: "no transcript yet". */
export function EmptyTranscript() {
  return (
    <Frame label="No transcript">
      <path {...S} d="M22 12h56a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H46l-12 10v-10h-12a8 8 0 0 1-8-8V20a8 8 0 0 1 8-8z" />
      <path {...S} d="M26 24h18M48 24h22M26 34h10" opacity="0.6" />
      <path d="M40 34h22" stroke={ACCENT} strokeWidth="1.6" strokeLinecap="round" />
      <path {...S} d="M94 30v12M99 26v20M104 32v8" opacity="0.5" />
    </Frame>
  );
}

/** Empty reel frame with a dashed outline: "no video yet". */
export function EmptyMedia() {
  return (
    <Frame label="No video">
      <rect {...S} x="46" y="6" width="28" height="50" rx="6" strokeDasharray="4 4" />
      <path d="M56 24v14l11-7z" fill={ACCENT} />
      <path {...S} d="M30 64h60" opacity="0.4" />
      <path {...S} d="M38 60v8M60 60v8M82 60v8" opacity="0.4" />
    </Frame>
  );
}

/** Folder with a reel peeking out: "no projects". */
export function EmptyProjects() {
  return (
    <Frame label="No projects">
      <rect {...S} x="50" y="6" width="22" height="36" rx="4" />
      <path d="M58 18v11l8-5.5z" fill={ACCENT} />
      <path {...S} d="M28 26h18l6 6h40a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4H28a4 4 0 0 1-4-4V30a4 4 0 0 1 4-4z" fill="#16161a" />
    </Frame>
  );
}

/** Magnifier over a grid of tiles: "nothing matches". */
export function EmptySearch() {
  return (
    <Frame label="Nothing matches">
      <rect {...S} x="22" y="12" width="20" height="14" rx="3" opacity="0.5" />
      <rect {...S} x="48" y="12" width="20" height="14" rx="3" opacity="0.5" />
      <rect {...S} x="22" y="32" width="20" height="14" rx="3" opacity="0.5" />
      <rect {...S} x="48" y="32" width="20" height="14" rx="3" opacity="0.5" />
      <circle cx="80" cy="40" r="12" stroke={ACCENT} strokeWidth="1.6" fill="#16161a" />
      <path {...S} d="M89 49l10 10" />
    </Frame>
  );
}
