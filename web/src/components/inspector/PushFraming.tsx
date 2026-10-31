// Inspector section of push / split layouts (refs mode=push, split-headline, broll-split, split-screen, media split
// layouts): how the video sits in the space the layout leaves it. The framing is automatic (the person framed in the
// area, model/pushFrame.ts); Footage X / Y / zoom below adjust it, the stage drags it. A notice says when the face is
// cut, too low or under the panel on the frame shown (what the live preview drew), with the fix.
import { useEffect, useState } from 'react';
import type { Clip } from '../../api/types';
import type { PushDrawn } from '../../preview/api';
import { stageBus } from '../../preview/stageBus';
import { PROBLEM_TEXT, PUSH_FX } from '../../model/pushFrame';
import { resetFramingPatch, resetRefPatch } from '../../model/stagePush';
import { paramsAt } from '../../preview/anim';
import { playback } from '../../state/playback';
import * as A from '../../state/actions';

function usePushDrawn(id: string): PushDrawn | null {
  const [v, setV] = useState<PushDrawn | null>(() => stageBus.drawn?.push?.get(id) ?? null);
  useEffect(() => {
    const read = () => {
      const next = stageBus.drawn?.push?.get(id) ?? null;
      setV((cur) => (cur?.problem?.issue === next?.problem?.issue && !!cur === !!next ? cur : next));
    };
    read();
    return stageBus.onDrawn(read);
  }, [id]);
  return v;
}

const FIX: Record<string, string> = {
  cut: 'raise it with a negative Footage Y, zoom out a little (Footage zoom below 1) or make the panel smaller',
  low: 'raise it with a negative Footage Y or make the panel smaller',
  hidden: 'lower it with a positive Footage Y or make the panel smaller',
};

export function PushFraming({ clip }: { clip: Clip }) {
  const drawn = usePushDrawn(clip.id);
  if (!PUSH_FX.has(clip.fx)) return null;
  const o = paramsAt(clip, playback.time - clip.start);
  const custom = ['frame_x', 'frame_y', 'frame_zoom'].some((k) => o[k] !== undefined && o[k] !== null && o[k] !== '') || (clip.fx === 'split-screen' && o.zoom !== undefined);
  const p = drawn?.problem ?? null;
  const refMoved = clip.fx === 'split-screen' && ['ref_x', 'ref_y', 'ref_zoom'].some((k) => o[k] !== undefined && o[k] !== null && o[k] !== '');
  return (
    <div className="push-framing">
      <h4 className="form-sub">Video in the layout</h4>
      {p ? (
        <div className="warn small" role="status">
          On this frame {PROBLEM_TEXT[p.issue]}: {FIX[p.issue]}.
        </div>
      ) : (
        <div className="muted small">
          {drawn ? 'The face is framed in the space left. ' : ''}
          {clip.fx === 'media'
            ? 'Footage X / Y / zoom adjust the main video in the other half.'
            : clip.fx === 'split-screen'
              ? 'Drag the video or the reference on the picture to move it, the corners of the pane you pressed to zoom it, the handle on the divider to resize the panel.'
              : 'Drag the video on the picture to move it, its corners to zoom, the handle on the divider to resize the panel.'}
        </div>
      )}
      <div className="row">
        <button className="btn btn-small" disabled={!custom} onClick={() => A.updateClipParams(clip.id, resetFramingPatch(clip.fx, o), 'Reset the video framing')}>
          Reset to automatic framing
        </button>
        {clip.fx === 'split-screen' && (
          <button className="btn btn-small" disabled={!refMoved} onClick={() => A.updateClipParams(clip.id, resetRefPatch(), 'Reset the reference')}>
            Reset the reference
          </button>
        )}
      </div>
    </div>
  );
}
