import { useEffect } from 'react';
import * as A from '../state/actions';
import { playback } from '../state/playback';
import { useEditor } from '../state/store';
import { flushSave } from '../state/sync';
import { copySelectedKeyRow, deleteSelectedKey, keySel, pasteKeysAtPlayhead } from '../components/timeline/KeyframeLanes';
import { OPEN_ADD_MENU } from '../components/timeline/AddMenu';
import { toggleFullscreen, toggleMute, usePlayerUi } from '../components/player/playerUi';

const BACKSLASH = String.fromCharCode(92);

export const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / pause'],
  ['J / K / L', 'Reverse / stop / forward (repeat for faster)'],
  ['← / →', 'Previous / next frame'],
  ['Shift + ← / →', 'Back / forward 1 s'],
  ['Alt + ← / →', 'Nudge selected clips one frame'],
  ['Home / End', 'Start / end'],
  ['I / O', 'Loop in / out at playhead'],
  [`${BACKSLASH} (hold)`, 'Show the original (before) while held'],
  ['F', 'Player fullscreen (Esc exits)'],
  ['M', 'Mute / unmute (volume slider next to the speaker icon)'],
  ['R', 'Loop on / off'],
  ['S or Ctrl + B', 'Split at playhead'],
  ['E', 'Enable / disable selected'],
  ['Delete', 'Delete selected (a clip, a Video piece with ripple, or a keyframe)'],
  ['A', 'Add menu: text, sticker, B-roll, transition, filter, template'],
  ['Alt + click a Voice piece', 'Unlink the voice from the picture, then drag to fix sync'],
  ['Ctrl + C / X / V', 'Copy / cut / paste at playhead'],
  ['Ctrl + D', 'Duplicate'],
  ['Ctrl + A', 'Select all'],
  ['Ctrl + Z', 'Undo'],
  ['Ctrl + Y / Ctrl + Shift + Z', 'Redo'],
  ['F2 / Enter (row header focused)', 'Rename the row'],
  ['Alt + ↑ / ↓ (row header focused)', 'Move the row up / down (higher rows draw on top)'],
  ['Delete (row header focused)', 'Delete an added row (asks when it has clips)'],
  ['N', 'Snapping on / off'],
  ['+ / -', 'Zoom timeline'],
  ['Esc', 'Clear selection'],
];

function typing(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || el.isContentEditable) return true;
  if (tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return !['checkbox', 'radio', 'range', 'button', 'color'].includes(type);
  }
  return false;
}

export function useShortcuts(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typing(e)) return;
      if (useEditor.getState().exportOpen) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key;
      const lower = k.length === 1 ? k.toLowerCase() : k;
      let handled = true;
      if (ctrl) {
        if (lower === 'z' && !e.shiftKey) A.undo();
        else if (lower === 'y' || (lower === 'z' && e.shiftKey)) A.redo();
        else if (lower === 'c') {
          if (!copySelectedKeyRow()) A.copySelected();
        }
        else if (lower === 'x') A.copySelected(true);
        else if (lower === 'v') {
          const one = useEditor.getState().selection;
          if (!(keySel.cur && one.length === 1 && pasteKeysAtPlayhead(one[0]))) void A.paste();
        }
        else if (lower === 'd') A.duplicateSelected();
        else if (lower === 'a') A.selectAll();
        else if (lower === 'b') A.splitAtPlayhead();
        else if (lower === 's') void flushSave();
        else handled = false;
      } else if (k === ' ') playback.toggle();
      else if (lower === 'j') playback.shuttle(-1);
      else if (lower === 'k') playback.shuttle(0);
      else if (lower === 'l') playback.shuttle(1);
      else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const dir = k === 'ArrowLeft' ? -1 : 1;
        if (e.altKey) A.nudgeSelected(dir / useEditor.getState().fps);
        else if (e.shiftKey) {
          playback.pause();
          playback.seek(playback.time + dir);
        } else playback.stepFrames(dir);
      } else if (k === 'Home') {
        playback.pause();
        playback.seek(0);
      } else if (k === 'End') {
        playback.pause();
        playback.seek(playback.duration);
      } else if (lower === 'i') playback.setLoop({ loopIn: playback.time, loop: true });
      else if (lower === 'o') playback.setLoop({ loopOut: playback.time, loop: true });
      else if (lower === 'r') playback.setLoop({ loop: !playback.st.loop });
      else if (lower === 'f') toggleFullscreen();
      else if (lower === 'm') toggleMute();
      else if (k === BACKSLASH) {
        if (!e.repeat) usePlayerUi.getState().set({ hold: true });
      }
      else if (lower === 's') A.splitAtPlayhead();
      else if (lower === 'e') A.toggleEnabledSelected();
      else if (k === 'Delete' || k === 'Backspace') {
        if (!deleteSelectedKey()) A.deleteSelected();
      } else if (lower === 'a') window.dispatchEvent(new Event(OPEN_ADD_MENU));
      else if (lower === 'n') useEditor.setState((s) => ({ snapping: !s.snapping }));
      else if (k === '+' || k === '=') A.setZoom(useEditor.getState().pxPerSec * 1.25);
      else if (k === '-' || k === '_') A.setZoom(useEditor.getState().pxPerSec / 1.25);
      else if (k === 'Escape') A.clearSelection();
      else handled = false;
      if (handled) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    const onUp = (e: KeyboardEvent) => {
      if (e.key === BACKSLASH) usePlayerUi.getState().set({ hold: false });
      A.sealHistory();
    };
    // releasing the key outside the window must not leave the original stuck on
    const onBlur = () => usePlayerUi.getState().set({ hold: false });
    window.addEventListener('blur', onBlur);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [enabled]);
}
