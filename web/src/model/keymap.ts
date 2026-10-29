// Keyboard map of the editor (Premiere-style): a pure key -> command resolver, so the dispatch is testable without a
// browser. useShortcuts runs the commands; the shortcuts popover lists SHORTCUT_GROUPS.

export type ToolId = 'select' | 'razor' | 'forward' | 'ripple' | 'roll' | 'slip' | 'hand' | 'zoom';

export type Command =
  // tools
  | { tool: ToolId; allRows?: boolean }
  // history / clipboard / selection
  | 'undo' | 'redo' | 'copy' | 'cut' | 'paste' | 'duplicate' | 'selectAll' | 'deselect' | 'save'
  // editing
  | 'split' | 'lift' | 'rippleDelete' | 'rippleTrimPrev' | 'rippleTrimNext' | 'toggleEnabled'
  | { nudge: number }
  // playback / navigation
  | 'playPause' | 'shuttleBack' | 'shuttleStop' | 'shuttleFwd' | { frames: number }
  | 'home' | 'end' | 'prevEdit' | 'nextEdit' | 'markIn' | 'markOut' | 'goIn' | 'goOut' | 'markClip' | 'clearInOut'
  | 'toggleLoop'
  // view / player
  | 'zoomIn' | 'zoomOut' | 'zoomFit' | 'holdOriginal' | 'fullscreen' | 'mute' | 'toggleSnap' | 'addMenu' | 'escape';

export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

export interface TargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  type?: string;
}

/** Keys typed into a field never reach the editor's shortcuts. */
export function isTypingTarget(el: TargetLike | null | undefined): boolean {
  if (!el) return false;
  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA' || el.isContentEditable) return true;
  if (tag === 'SELECT') return true;
  if (tag === 'INPUT') return !['checkbox', 'radio', 'range', 'button', 'color', 'submit', 'reset'].includes((el.type ?? 'text').toLowerCase());
  return false;
}

const BACKSLASH = String.fromCharCode(92);

const TOOL_KEYS: Record<string, ToolId> = { v: 'select', c: 'razor', a: 'forward', b: 'ripple', n: 'roll', y: 'slip', h: 'hand', z: 'zoom' };

/** The command a key press runs, or null (the key is left to the browser). `fps` turns Alt+arrows into one frame. */
export function resolveKey(e: KeyLike, fps = 30): Command | null {
  const ctrl = !!(e.ctrlKey || e.metaKey);
  const shift = !!e.shiftKey;
  const alt = !!e.altKey;
  const k = e.key;
  const lower = k.length === 1 ? k.toLowerCase() : k;
  if (ctrl) {
    if (lower === 'z') return shift ? 'redo' : 'undo';
    if (lower === 'y') return 'redo';
    if (lower === 'c') return 'copy';
    if (lower === 'x') return shift ? 'clearInOut' : 'cut';
    if (lower === 'v') return 'paste';
    if (lower === 'd') return 'duplicate';
    if (lower === 'a') return shift ? 'deselect' : 'selectAll';
    if (lower === 'k' || lower === 'b') return 'split';
    if (lower === 's') return 'save';
    if (lower === 'i') return 'addMenu';
    return null;
  }
  if (k === ' ') return 'playPause';
  if (k === 'ArrowLeft' || k === 'ArrowRight') {
    const dir = k === 'ArrowLeft' ? -1 : 1;
    if (alt) return { nudge: (dir * (shift ? 10 : 1)) / fps };
    return { frames: dir * (shift ? 10 : 1) };
  }
  if (k === 'ArrowUp' && !alt) return 'prevEdit';
  if (k === 'ArrowDown' && !alt) return 'nextEdit';
  if (k === 'Home') return 'home';
  if (k === 'End') return 'end';
  if (k === 'Delete' || k === 'Backspace') return shift ? 'rippleDelete' : 'lift';
  if (k === 'Escape') return 'escape';
  if (k === 'Insert') return 'addMenu';
  if (k === BACKSLASH) return 'holdOriginal';
  if (k === '+' || k === '=') return 'zoomIn';
  if (k === '-' || k === '_') return 'zoomOut';
  if (alt) return null;
  if (lower === 'a' && shift) return { tool: 'forward', allRows: true };
  if (!shift && TOOL_KEYS[lower]) return { tool: TOOL_KEYS[lower] };
  switch (lower) {
    case 'j':
      return 'shuttleBack';
    case 'k':
      return 'shuttleStop';
    case 'l':
      return 'shuttleFwd';
    case 'i':
      return shift ? 'goIn' : 'markIn';
    case 'o':
      return shift ? 'goOut' : 'markOut';
    case 'x':
      return shift ? null : 'markClip';
    case 'q':
      return 'rippleTrimPrev';
    case 'w':
      return 'rippleTrimNext';
    case 's':
      return shift ? 'toggleSnap' : 'split';
    case 'e':
      return 'toggleEnabled';
    case 'r':
      return 'toggleLoop';
    case 'f':
      return 'fullscreen';
    case 'm':
      return 'mute';
  }
  return null;
}

export interface ToolDef {
  id: ToolId;
  key: string;
  label: string;
  help: string;
}

/** The tools of the timeline toolbar (rate stretch is not offered: the engine has no clip speed). */
export const TOOLS: ToolDef[] = [
  { id: 'select', key: 'V', label: 'Selection tool', help: 'click, Ctrl+click, Shift+click a range, drag on empty space to box-select; drag to move, edges to trim' },
  { id: 'razor', key: 'C', label: 'Razor tool', help: 'click a clip or a Video piece to cut it at the mouse (snaps to the playhead, words and cuts); Shift+click cuts every row there' },
  { id: 'forward', key: 'A', label: 'Track select forward', help: 'click a row to select everything on it from there to the end; Shift+A or Shift+click: every row' },
  { id: 'ripple', key: 'B', label: 'Ripple edit tool', help: 'drag an edge: the clips after it on the row follow (on the footage, the pieces and clips after it)' },
  { id: 'roll', key: 'N', label: 'Rolling edit tool', help: 'drag the edit between two touching clips or Video pieces: one gets longer, the other shorter, nothing else moves' },
  { id: 'slip', key: 'Y', label: 'Slip tool', help: 'drag a Video piece to show an earlier or later part of the source in the same slot' },
  { id: 'hand', key: 'H', label: 'Hand tool', help: 'drag to pan the timeline' },
  { id: 'zoom', key: 'Z', label: 'Zoom tool', help: 'click to zoom in there, Alt+click to zoom out' },
];

export const SHORTCUT_GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Tools',
    items: [
      ['V', 'Selection tool'],
      ['C', 'Razor: click to cut at the mouse (Shift+click: every row)'],
      ['A / Shift + A', 'Track select forward: this row / every row'],
      ['B', 'Ripple edit (later clips on the row follow the edge)'],
      ['N', 'Rolling edit (between two touching clips or pieces)'],
      ['Y', 'Slip a Video piece (same slot, another part of the source)'],
      ['H', 'Hand: drag to pan'],
      ['Z', 'Zoom: click in, Alt + click out'],
    ],
  },
  {
    title: 'Playback',
    items: [
      ['Space', 'Play / pause'],
      ['J / K / L', 'Reverse / stop / forward (repeat for faster)'],
      ['← / →', 'Previous / next frame'],
      ['Shift + ← / →', 'Back / forward 10 frames'],
      ['↑ / ↓', 'Previous / next edit point'],
      ['Home / End', 'Start / end'],
      ['I / O', 'Mark in / out at the playhead (the loop range)'],
      ['Shift + I / O', 'Go to in / out'],
      ['X', 'Mark the selected clip (or the piece under the playhead) as in / out'],
      ['Ctrl + Shift + X', 'Clear in / out'],
      ['R', 'Loop on / off'],
      ['M', 'Mute / unmute'],
      ['F', 'Player fullscreen (Esc exits)'],
      [`${BACKSLASH} (hold)`, 'Show the original (before) while held'],
    ],
  },
  {
    title: 'Editing',
    items: [
      ['S / Ctrl + K / Ctrl + B', 'Split the selection (or everything under the playhead) at the playhead'],
      ['Delete / Backspace', 'Lift: remove the selected clips or Video pieces and leave the gap (nothing else moves); on a selected gap: close it'],
      ['Shift + Delete', 'Ripple delete: remove and pull the later clips of the row in (Video pieces: the pieces after close up)'],
      ['Q / W', 'Ripple trim the start / end of the piece under the playhead to the playhead (selected clips: trim to it)'],
      ['E', 'Enable / disable selected'],
      ['Alt + ← / →', 'Nudge selected clips one frame (Shift: 10)'],
      ['Alt + drag', 'Duplicate while dragging'],
      ['Alt + click a Voice piece', 'Unlink the voice from the picture, then drag to fix sync'],
      ['Ctrl + C / X / V', 'Copy / cut / paste at the playhead'],
      ['Ctrl + D', 'Duplicate'],
      ['Ctrl + Z', 'Undo'],
      ['Ctrl + Shift + Z / Ctrl + Y', 'Redo'],
      ['Ctrl + I / Insert', 'Add menu: text, sticker, B-roll, transition, filter, template'],
    ],
  },
  {
    title: 'Selection',
    items: [
      ['Click / Ctrl + click', 'Select / add or remove one'],
      ['Shift + click', 'Select the range on that row (Video pieces too)'],
      ['Drag on empty space', 'Box-select across rows and pieces'],
      ['Ctrl + A', 'Select every clip'],
      ['Ctrl + Shift + A / Esc', 'Deselect'],
    ],
  },
  {
    title: 'Timeline',
    items: [
      ['= / -', 'Zoom in / out'],
      [`${BACKSLASH} (tap)`, 'Zoom to fit'],
      ['Shift + S', 'Snapping on / off'],
      ['F2 / Enter (row header focused)', 'Rename the row'],
      ['Alt + ↑ / ↓ (row header focused)', 'Move the row up / down (higher rows draw on top)'],
      ['Delete (row header focused)', 'Delete an added row (asks when it has clips)'],
    ],
  },
];
