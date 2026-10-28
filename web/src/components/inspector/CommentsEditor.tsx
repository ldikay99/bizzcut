// People's comments of comment-box / messages (`comments` param): each one as it was written - name, handle, photo
// (uploaded, pasted, a frame of the video, or their initials) and text - or a screenshot of the real comment shown as
// the card. Pasting several lines adds one comment per line ("Name: text" gives the author); pasting an image adds
// it as a screenshot. Every change is one undo step and redraws the live preview at once.
import { useRef, useState } from 'react';
import { ClipboardPaste, Crosshair, ImagePlus, Loader2, MessageSquarePlus, Type, X } from 'lucide-react';
import type { Clip, ParamSpec } from '../../api/types';
import { uploadAssets } from '../../lib/uploads';
import type { CommentItem } from '../../model/comments';
import { avatarColour, emptyComment, initials, parsePastedComments, readComments, serializeComments } from '../../model/comments';
import { parseMedia } from '../../model/media';
import { r4 } from '../../model/time';
import { sealHistory, updateClipParams } from '../../state/actions';
import { playback } from '../../state/playback';
import { toast, useEditor } from '../../state/store';
import { useMediaUrl } from '../player/useMediaUrl';
import { pickFiles } from '../upload/files';
import { MediaThumb } from './MediaList';

const IMAGE_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;

function Avatar({ it, onPick, onFrame, onClear }: { it: CommentItem; onPick(): void; onFrame(): void; onClear(): void }) {
  const projectId = useEditor((s) => s.projectId);
  const { cutUrl } = useMediaUrl();
  const [open, setOpen] = useState(false);
  const media = it.avatar ? parseMedia(it.avatar)[0] : null;
  const [r, g, b] = avatarColour(it);
  return (
    <div className="cm-av-wrap">
      <button className="cm-av" title="Photo of the person" style={{ background: `rgb(${r}, ${g}, ${b})` }} onClick={() => setOpen((o) => !o)}>
        {media ? <MediaThumb item={media} cutUrl={cutUrl} projectId={projectId} className="cm-av-img" /> : <span>{initials(it.name || it.handle)}</span>}
      </button>
      {open && (
        <div className="cm-av-menu" onMouseLeave={() => setOpen(false)}>
          <button className="btn btn-small btn-ghost" onClick={() => (setOpen(false), onPick())}>
            <ImagePlus size={12} /> Upload photo
          </button>
          <button className="btn btn-small btn-ghost" onClick={() => (setOpen(false), onFrame())}>
            <Crosshair size={12} /> Frame at playhead
          </button>
          {it.avatar && (
            <button className="btn btn-small btn-ghost" onClick={() => (setOpen(false), onClear())}>
              <Type size={12} /> Use initials
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function CommentsEditor({ clip, spec }: { clip: Clip; spec: ParamSpec }) {
  const projectId = useEditor((s) => s.projectId);
  const { cutUrl } = useMediaUrl();
  const label = useEditor((s) => s.catalog.get(clip.fx)?.label ?? clip.fx);
  const list = readComments(clip[spec.key]);
  const [bulk, setBulk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const save = (next: CommentItem[], what: string, coalesce?: string) =>
    updateClipParams(clip.id, { [spec.key]: serializeComments(next) ?? undefined }, `${what} (${label})`, coalesce);
  const patch = (i: number, p: Partial<CommentItem>, what: string, coalesce?: string) => {
    const next = list.slice();
    next[i] = { ...next[i], ...p };
    save(next, what, coalesce);
  };
  const upload = async (files: File[]): Promise<string[]> => {
    if (!projectId || !files.length) return [];
    setBusy(true);
    try {
      return (await uploadAssets(files, projectId)).map((a) => a.path);
    } catch (err) {
      toast(`Upload failed: ${(err as Error).message}`, 'error');
      return [];
    } finally {
      setBusy(false);
    }
  };
  const pickImages = async (multiple: boolean) => {
    const p = await pickFiles('any', multiple);
    const ok = p.files.filter((f) => IMAGE_RE.test(f.name));
    if (ok.length < p.files.length) toast('Pick images (photos or screenshots)', 'error');
    return upload(ok);
  };
  const addScreens = async (paths: string[]) => {
    if (paths.length) save([...list, ...paths.map((image) => ({ ...emptyComment(), image }))], paths.length > 1 ? `Added ${paths.length} screenshots` : 'Added a screenshot');
  };
  const addText = (text: string) => {
    const got = parsePastedComments(text);
    if (got.length) save([...list.filter((x) => x.text || x.image || x.name), ...got], got.length > 1 ? `Added ${got.length} comments` : 'Added a comment');
    return got.length;
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      void upload(files.map((f, k) => new File([f], `comment-${stamp}${k ? `-${k}` : ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }))).then(addScreens);
      return;
    }
    // several lines pasted anywhere in the list (outside a single field): one comment per line
    const text = e.clipboardData.getData('text/plain');
    const inField = (e.target as HTMLElement).closest('input, textarea');
    if (text.includes('\n') && (!inField || (e.target as HTMLElement).closest('.cm-bulk'))) {
      e.preventDefault();
      if (addText(text)) setBulk(null);
    }
  };

  return (
    <div className="cm" ref={root} tabIndex={0} onPaste={onPaste} aria-label={`Comments of ${label}`}>
      {list.map((it, i) => (
        <div
          key={i}
          className={`cm-item ${drag?.over === i && drag.from !== i ? 'drop' : ''}`}
          onDragOver={(e) => {
            if (!drag) return;
            e.preventDefault();
            if (drag.over !== i) setDrag({ ...drag, over: i });
          }}
          onDrop={(e) => {
            if (!drag) return;
            e.preventDefault();
            const next = list.slice();
            const [m] = next.splice(drag.from, 1);
            next.splice(i, 0, m);
            if (drag.from !== i) save(next, 'Reordered comments');
            setDrag(null);
          }}
        >
          <div
            className="cm-grip"
            draggable
            title="Drag to reorder"
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-reel-comment', String(i));
              e.dataTransfer.effectAllowed = 'move';
              const card = (e.target as HTMLElement).closest('.cm-item');
              if (card) e.dataTransfer.setDragImage(card, 12, 12);
              setDrag({ from: i, over: null });
            }}
            onDragEnd={() => setDrag(null)}
          >
            <span className="cm-n mono">{i + 1}</span>
            <svg width="8" height="14" viewBox="0 0 8 14" aria-hidden>
              {[2, 7, 12].map((y) => [2, 6].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.2" fill="currentColor" />))}
            </svg>
          </div>
          {it.image ? (
            <div className="cm-body cm-shot">
              <MediaThumb item={parseMedia(it.image)[0]} cutUrl={cutUrl} projectId={projectId} className="cm-shot-img" />
              <div className="col">
                <span className="small muted">Screenshot of the comment</span>
                <div className="row wrap">
                  <button className="btn btn-small" onClick={() => void pickImages(false).then((p) => p[0] && patch(i, { image: p[0] }, 'Replaced a screenshot'))}>
                    <ImagePlus size={12} /> Replace
                  </button>
                  <button className="btn btn-small btn-ghost" title="Type the comment instead" onClick={() => patch(i, { image: '' }, 'Comment as text')}>
                    <Type size={12} /> Type it instead
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="cm-body">
              <Avatar
                it={it}
                onPick={() => void pickImages(false).then((p) => p[0] && patch(i, { avatar: p[0] }, 'Set a photo'))}
                onFrame={() => patch(i, { avatar: `@${r4(playback.time)}` }, 'Photo from the video')}
                onClear={() => patch(i, { avatar: '' }, 'Initials instead of photo')}
              />
              <div className="cm-fields">
                <div className="cm-who">
                  <input
                    className="input input-small"
                    value={it.name}
                    placeholder="Name"
                    aria-label={`Name ${i + 1}`}
                    onChange={(e) => patch(i, { name: e.target.value }, 'Comment name', `param:${clip.id}:comments:${i}:name`)}
                    onBlur={sealHistory}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                  <input
                    className="input input-small"
                    value={it.handle}
                    placeholder="@handle"
                    aria-label={`Handle ${i + 1}`}
                    onChange={(e) => patch(i, { handle: e.target.value }, 'Comment handle', `param:${clip.id}:comments:${i}:handle`)}
                    onBlur={sealHistory}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                </div>
                <textarea
                  className="input cm-text"
                  rows={Math.min(4, Math.max(1, Math.ceil(it.text.length / 34)))}
                  value={it.text}
                  placeholder="The comment, exactly as they wrote it"
                  aria-label={`Comment ${i + 1}`}
                  onChange={(e) => patch(i, { text: e.target.value.replace(/\r?\n/g, ' ') }, 'Comment text', `param:${clip.id}:comments:${i}:text`)}
                  onBlur={sealHistory}
                  onKeyDown={(e) => e.stopPropagation()}
                />
              </div>
            </div>
          )}
          <button className="icon-btn cm-x" title="Remove" onClick={() => save(list.filter((_, k) => k !== i), 'Removed a comment')}>
            <X size={12} />
          </button>
        </div>
      ))}
      {bulk !== null && (
        <div className="cm-bulk col">
          <textarea
            className="input mono"
            rows={5}
            autoFocus
            value={bulk}
            placeholder={'One comment per line, e.g.\nAna: how did you edit this??\n@luis where can I get it\nso clean'}
            onChange={(e) => setBulk(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <div className="row">
            <button className="btn btn-small btn-primary" disabled={!bulk.trim()} onClick={() => addText(bulk) && setBulk(null)}>
              Add {parsePastedComments(bulk).length || ''} comments
            </button>
            <button className="link small" onClick={() => setBulk(null)}>
              cancel
            </button>
          </div>
        </div>
      )}
      <div className="row wrap cm-actions">
        <button className="btn btn-small" onClick={() => save([...list, emptyComment()], 'Added a comment')}>
          <MessageSquarePlus size={12} /> Comment
        </button>
        <button className="btn btn-small" disabled={busy} onClick={() => void pickImages(true).then(addScreens)}>
          {busy ? <Loader2 size={12} className="spin" /> : <ImagePlus size={12} />} Screenshot
        </button>
        <button className="btn btn-small btn-ghost" onClick={() => setBulk((b) => (b === null ? '' : null))} title="Paste or type several comments, one per line">
          <ClipboardPaste size={12} /> Paste many
        </button>
        {list.length > 0 && (
          <button className="link small" onClick={() => save([], 'Cleared the comments')}>
            clear
          </button>
        )}
      </div>
      {!list.length && <div className="muted small">Empty: the effect plays its own animation. Add the comments people sent you, or paste screenshots of them (Ctrl+V).</div>}
    </div>
  );
}
