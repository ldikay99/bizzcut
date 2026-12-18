// One cover while a project opens (state/opening.ts): the editor loads underneath, the cover lists what is still being
// prepared and lifts when the first complete frame is drawn. It only appears when that takes longer than a blink, so
// re-opening a project (under a second) never shows it.
import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { finishOpening, OPENING_CAP_MS, useOpening } from '../state/opening';
import { useEditor } from '../state/store';

const SHOW_AFTER_MS = 250;

/** the preview's waits in a few plain steps */
function steps(pending: string[], drawn: boolean) {
  const has = (re: RegExp) => pending.some((p) => re.test(p));
  const video = !drawn || has(/base video|cut frame/i);
  const looks = has(/^(font|words)/i);
  const person = has(/^matte/i);
  const media = has(/^(media|video|image) /i);
  return [
    { label: 'Project', done: true },
    { label: 'Video', done: !video },
    { label: 'Person cut-out', done: !person && !video },
    { label: 'Clips and pictures', done: !media && !video },
    { label: 'Texts and effects', done: !looks && !video },
  ];
}

export function OpeningCover() {
  const done = useOpening((s) => s.done);
  const since = useOpening((s) => s.since);
  const pending = useOpening((s) => s.pending);
  const drawn = useOpening((s) => s.drawn);
  const name = useEditor((s) => s.project?.name);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (done) {
      setVisible(false);
      return;
    }
    const wait = Math.max(0, SHOW_AFTER_MS - (performance.now() - since));
    const show = window.setTimeout(() => setVisible(true), wait);
    // the cap: nothing keeps the editor hidden longer than this
    const cap = window.setTimeout(finishOpening, Math.max(0, OPENING_CAP_MS - (performance.now() - since)));
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(cap);
    };
  }, [done, since]);

  if (done || !visible) return null;
  const list = steps(pending, drawn);
  return (
    <div className="opening-cover" role="status" aria-live="polite">
      <div className="opening-card">
        <div className="opening-title">Opening {name ?? 'the project'}</div>
        <ul className="opening-steps">
          {list.map((s) => (
            <li key={s.label} className={s.done ? 'done' : ''}>
              {s.done ? <Check size={14} /> : <Loader2 size={14} className="spin" />}
              <span>{s.label}</span>
            </li>
          ))}
        </ul>
        <button className="btn btn-ghost btn-small" onClick={finishOpening}>
          Open now
        </button>
      </div>
    </div>
  );
}
