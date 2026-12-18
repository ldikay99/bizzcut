// Undo/redo as a list of document snapshots. Snapshots share unchanged clips (structural sharing), so
// hundreds of entries stay cheap. Continuous gestures (drags, slider moves, typing) coalesce into one entry.

export type EntrySource = 'user' | 'external' | 'init';

export interface HistoryEntry<D> {
  label: string;
  doc: D;
  at: number;
  source: EntrySource;
  /** while set, a following push with the same key replaces this entry instead of adding one */
  coalesce?: string;
}

export interface History<D> {
  entries: HistoryEntry<D>[];
  index: number;
}

export const HISTORY_LIMIT = 300;
/** pushes with the same coalesce key closer than this merge (typing, wheel, slider) */
export const COALESCE_WINDOW_MS = 1500;

export function createHistory<D>(doc: D, label = 'Open project', now = Date.now()): History<D> {
  return { entries: [{ label, doc, at: now, source: 'init' }], index: 0 };
}

export function current<D>(h: History<D>): D {
  return h.entries[h.index].doc;
}

export interface PushOptions {
  coalesce?: string;
  source?: EntrySource;
  now?: number;
  limit?: number;
  window?: number;
}

export function push<D>(h: History<D>, doc: D, label: string, opts: PushOptions = {}): History<D> {
  const now = opts.now ?? Date.now();
  const cur = h.entries[h.index];
  if (doc === cur.doc) return h;
  const atTip = h.index === h.entries.length - 1;
  if (
    opts.coalesce &&
    atTip &&
    h.index > 0 &&
    cur.coalesce === opts.coalesce &&
    now - cur.at <= (opts.window ?? COALESCE_WINDOW_MS)
  ) {
    const entries = h.entries.slice();
    // the label follows the gesture ("Moved Title to 1.20 s" says where it ended)
    entries[h.index] = { ...cur, doc, at: now, label };
    return { entries, index: h.index };
  }
  const entries = h.entries.slice(0, h.index + 1);
  entries.push({ label, doc, at: now, source: opts.source ?? 'user', coalesce: opts.coalesce });
  const limit = opts.limit ?? HISTORY_LIMIT;
  const drop = Math.max(0, entries.length - limit);
  return { entries: drop ? entries.slice(drop) : entries, index: entries.length - 1 - drop };
}

/** End a gesture: the next push starts a new entry even with the same coalesce key. */
export function seal<D>(h: History<D>): History<D> {
  const cur = h.entries[h.index];
  if (!cur.coalesce) return h;
  const entries = h.entries.slice();
  entries[h.index] = { ...cur, coalesce: undefined };
  return { entries, index: h.index };
}

export function canUndo<D>(h: History<D>): boolean {
  return h.index > 0;
}

export function canRedo<D>(h: History<D>): boolean {
  return h.index < h.entries.length - 1;
}

export function undo<D>(h: History<D>): History<D> {
  return canUndo(h) ? seal({ entries: h.entries, index: h.index - 1 }) : h;
}

export function redo<D>(h: History<D>): History<D> {
  return canRedo(h) ? seal({ entries: h.entries, index: h.index + 1 }) : h;
}

export function jumpTo<D>(h: History<D>, index: number): History<D> {
  if (index < 0 || index >= h.entries.length || index === h.index) return h;
  return seal({ entries: h.entries, index });
}
