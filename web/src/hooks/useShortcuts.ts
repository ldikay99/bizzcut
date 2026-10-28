import { useEffect } from 'react';
import * as A from '../state/actions';
import { playback } from '../state/playback';
import { useEditor } from '../state/store';
import { flushSave } from '../state/sync';
import { copySelectedKeyRow, deleteSelectedKey, keySel, pasteKeysAtPlayhead } from '../components/timeline/KeyframeLanes';
import { OPEN_ADD_MENU } from '../components/timeline/AddMenu';
import { toggleFullscreen, toggleMute, usePlayerUi } from '../components/player/playerUi';
import type { Command } from '../model/keymap';
import { SHORTCUT_GROUPS, isTypingTarget, resolveKey } from '../model/keymap';
import { deselect } from '../state/selection';
import { goToEdit, markClip, rippleTrimToPlayhead, setTool, splitAtPlayheadAll, toolAvailable } from '../state/tools';

/** flat list (older callers); the popover shows SHORTCUT_GROUPS */
export const SHORTCUTS: [string, string][] = SHORTCUT_GROUPS.flatMap((g) => g.items);
export { SHORTCUT_GROUPS };

/** fired by "\" tapped (not held): the timeline zooms to fit */
export const ZOOM_FIT = 'reel:zoom-fit';
/** a "\" held longer than this shows the original; a shorter tap zooms to fit */
const TAP_MS = 260;

/** Run one command; false when it does not apply (the key then keeps its browser meaning). */
export function runCommand(cmd: Command, repeat = false): boolean {
  if (typeof cmd === 'object') {
    if ('tool' in cmd) {
      if (!toolAvailable(cmd.tool)) return false;
      setTool(cmd.tool, cmd.allRows);
    } else if ('nudge' in cmd) A.nudgeSelected(cmd.nudge);
    else if ('frames' in cmd) {
      playback.pause();
      playback.stepFrames(cmd.frames);
    }
    return true;
  }
  const s = useEditor.getState();
  switch (cmd) {
    case 'undo':
      A.undo();
      break;
    case 'redo':
      A.redo();
      break;
    case 'copy':
      if (!copySelectedKeyRow()) A.copySelected();
      break;
    case 'cut':
      A.copySelected(true);
      break;
    case 'paste': {
      const one = s.selection;
      if (!(keySel.cur && one.length === 1 && pasteKeysAtPlayhead(one[0]))) void A.paste();
      break;
    }
    case 'duplicate':
      A.duplicateSelected();
      break;
    case 'selectAll':
      A.selectAll();
      break;
    case 'deselect':
    case 'escape':
      deselect();
      break;
    case 'save':
      void flushSave();
      break;
    case 'split':
      splitAtPlayheadAll();
      break;
    case 'lift':
      if (!deleteSelectedKey()) A.deleteSelected();
      break;
    case 'rippleDelete':
      A.rippleDeleteSelected();
      break;
    case 'rippleTrimPrev':
      rippleTrimToPlayhead('start');
      break;
    case 'rippleTrimNext':
      rippleTrimToPlayhead('end');
      break;
    case 'toggleEnabled':
      A.toggleEnabledSelected();
      break;
    case 'playPause':
      playback.toggle();
      break;
    case 'shuttleBack':
      playback.shuttle(-1);
      break;
    case 'shuttleStop':
      playback.shuttle(0);
      break;
    case 'shuttleFwd':
      playback.shuttle(1);
      break;
    case 'home':
      playback.pause();
      playback.seek(0);
      break;
    case 'end':
      playback.pause();
      playback.seek(playback.duration);
      break;
    case 'prevEdit':
      goToEdit(-1);
      break;
    case 'nextEdit':
      goToEdit(1);
      break;
    case 'markIn':
      playback.setLoop({ loopIn: playback.time, loop: true });
      break;
    case 'markOut':
      playback.setLoop({ loopOut: playback.time, loop: true });
      break;
    case 'goIn':
      playback.pause();
      playback.seek(playback.st.loopIn);
      break;
    case 'goOut':
      playback.pause();
      playback.seek(playback.st.loopOut);
      break;
    case 'markClip':
      markClip();
      break;
    case 'clearInOut':
      playback.setLoop({ loopIn: 0, loopOut: playback.duration, loop: false });
      break;
    case 'toggleLoop':
      playback.setLoop({ loop: !playback.st.loop });
      break;
    case 'zoomIn':
      A.setZoom(s.pxPerSec * 1.25);
      break;
    case 'zoomOut':
      A.setZoom(s.pxPerSec / 1.25);
      break;
    case 'zoomFit':
      window.dispatchEvent(new Event(ZOOM_FIT));
      break;
    case 'holdOriginal':
      if (!repeat) {
        holdStart = performance.now();
        holdTimer = window.setTimeout(() => usePlayerUi.getState().set({ hold: true }), TAP_MS);
      }
      break;
    case 'fullscreen':
      toggleFullscreen();
      break;
    case 'mute':
      toggleMute();
      break;
    case 'toggleSnap':
      useEditor.setState((st) => ({ snapping: !st.snapping }));
      break;
    case 'addMenu':
      window.dispatchEvent(new Event(OPEN_ADD_MENU));
      break;
  }
  return true;
}

let holdStart = 0;
let holdTimer: number | undefined;

/** "\" released: a short tap zooms to fit, a hold showed the original until now. */
function releaseHold() {
  window.clearTimeout(holdTimer);
  const held = usePlayerUi.getState().hold;
  usePlayerUi.getState().set({ hold: false });
  if (!held && holdStart && performance.now() - holdStart < TAP_MS + 40) window.dispatchEvent(new Event(ZOOM_FIT));
  holdStart = 0;
}

/** The keydown handler (exported for tests): ignores keys typed into fields and keys while the export dialog is up. */
export function onShortcutKey(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || isTypingTarget(e.target as HTMLElement | null)) return false;
  if (useEditor.getState().exportOpen) return false;
  const cmd = resolveKey(e, useEditor.getState().fps);
  if (!cmd) return false;
  const handled = runCommand(cmd, e.repeat);
  if (handled) e.preventDefault();
  return handled;
}

export function useShortcuts(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const BACKSLASH = String.fromCharCode(92);
    const onKey = (e: KeyboardEvent) => void onShortcutKey(e);
    window.addEventListener('keydown', onKey);
    const onUp = (e: KeyboardEvent) => {
      if (e.key === BACKSLASH) releaseHold();
      A.sealHistory();
    };
    // releasing the key outside the window must not leave the original stuck on
    const onBlur = () => {
      window.clearTimeout(holdTimer);
      holdStart = 0;
      usePlayerUi.getState().set({ hold: false });
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [enabled]);
}
