// File-kind icons drawn in the brand line style (1.6 px rounded strokes, one yellow accent).
import type { AssetKind } from '../lib/uploads';

const S = { stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
const A = '#FFD60A';

export function FileKindIcon({ kind, size = 28 }: { kind: AssetKind; size?: number }) {
  return (
    <svg className="file-icon" width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      {kind === 'video' && (
        <>
          <rect {...S} x="9" y="3" width="14" height="26" rx="3.5" />
          <path d="M14 11.5v9l7-4.5z" fill={A} />
        </>
      )}
      {kind === 'image' && (
        <>
          <rect {...S} x="4" y="6" width="24" height="20" rx="3" />
          <path {...S} d="M4 22l7-7 5 5 4-4 8 8" />
          <circle cx="21" cy="12" r="2.4" fill={A} />
        </>
      )}
      {kind === 'audio' && (
        <>
          <path {...S} d="M6 13v6M10.5 9v14M15 5v22M19.5 10v12M24 14v4" />
          <path d="M15 5v22" stroke={A} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {kind === 'lut' && (
        <>
          <path {...S} d="M16 4l10 5.5v13L16 28 6 22.5v-13z" />
          <path {...S} d="M6 9.5L16 15l10-5.5M16 15v13" />
          <path d="M16 4l10 5.5L16 15 6 9.5z" fill={A} fillOpacity="0.35" />
        </>
      )}
      {kind === 'other' && (
        <>
          <path {...S} d="M8 3h11l6 6v20H8z" />
          <path {...S} d="M19 3v6h6" />
          <path d="M12 18h9" stroke={A} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
