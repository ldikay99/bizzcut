import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { BrandMark } from '../brand/Brand';
import { probe, useConnection } from '../state/connection';

function useCountdown(at: number | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!at) return;
    const t = window.setInterval(() => tick((x) => x + 1), 500);
    return () => window.clearInterval(t);
  }, [at]);
  return at ? Math.max(0, Math.ceil((at - Date.now()) / 1000)) : 0;
}

/** Non-blocking banner while the API is unreachable (edits keep working and are saved when it is back). */
export function ConnectionBanner() {
  const online = useConnection((s) => s.online);
  const next = useConnection((s) => s.nextRetry);
  const secs = useCountdown(online ? null : next);
  // a blip (one failed request the first probe answers) does not flash a banner: show it after 1.5 s offline
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (online) {
      setShown(false);
      return;
    }
    const t = window.setTimeout(() => setShown(true), 1500);
    return () => window.clearTimeout(t);
  }, [online]);
  if (online || !shown) return null;
  return (
    <div className="conn-banner" role="status" aria-live="polite">
      <WifiOff size={14} />
      <span>
        Reconnecting to the server{secs ? ` · retrying in ${secs} s` : '…'}
      </span>
      <span className="muted small">Your edits are kept and saved when it is back.</span>
      <button className="btn btn-small" onClick={() => void probe()}>
        <RefreshCw size={12} /> Retry now
      </button>
    </div>
  );
}

/** Full screen state when a page could not load because the API is down. */
export function ReconnectingScreen({ what }: { what: string }) {
  const next = useConnection((s) => s.nextRetry);
  const secs = useCountdown(next);
  return (
    <div className="boot" role="status">
      <div className="boot-inner">
        <span className="boot-mark">
          <BrandMark size={44} />
        </span>
        <div className="reconnect-title">Reconnecting…</div>
        <div className="muted small">
          The server is not answering. {what} as soon as it is back{secs ? ` (next try in ${secs} s)` : ''}.
        </div>
        <button className="btn btn-small" onClick={() => void probe()}>
          {secs ? <RefreshCw size={12} /> : <Loader2 size={12} className="spin" />} Retry now
        </button>
      </div>
    </div>
  );
}
