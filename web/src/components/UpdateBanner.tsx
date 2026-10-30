import { RefreshCw } from 'lucide-react';
import { useNewBuild } from '../lib/appVersion';

/** Says a new version of the editor was deployed and reloads into it (edits are saved: sync.ts flushes on pagehide). */
export function UpdateBanner() {
  if (!useNewBuild()) return null;
  return (
    <div className="conn-banner update-banner" role="status" aria-live="polite">
      <RefreshCw size={14} />
      <span>A new version of the editor is ready.</span>
      <button className="btn btn-small btn-primary" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
