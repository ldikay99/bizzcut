// Small, non-blocking state of the live soundtrack on the player: shown only while a newer stem is being made (the
// previous one keeps playing) or when it could not be made (the export still has the sound).
import { AudioLines, Loader2 } from 'lucide-react';
import { useSoundtrackUi } from './controller';

export function SoundtrackBadge() {
  const state = useSoundtrackUi((s) => s.state);
  const live = useSoundtrackUi((s) => s.live);
  const error = useSoundtrackUi((s) => s.error);
  if (state === 'building')
    return (
      <span className="badge badge-soft soundtrack-badge" role="status" title={live ? 'Sound effects already play at their new place; the full soundtrack (music, levels) is being refreshed' : 'The soundtrack is being refreshed; the previous one keeps playing'}>
        <Loader2 size={11} className="spin" /> updating sound
      </span>
    );
  if (state === 'error')
    return (
      <span className="badge badge-soft badge-warn soundtrack-badge" title={`Music and sound effects could not be prepared for the player (${error ?? 'error'}); the export still has them`}>
        <AudioLines size={11} /> sound: export only
      </span>
    );
  return null;
}
