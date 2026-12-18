// Rows of the timeline (CONTRACT "Rows"): every clip sits on a row, a plan may have several rows of a kind. Rows,
// their names and stacking order live in plan.tracks next to the lane switches:
//   {"overlay": {"hidden": true}, "overlay-2": {"kind": "overlay", "name": "Overlay 2", "order": 1}}
// Original rows (id = kind) always exist; added rows are `<kind>-<n>`. Inside a group a higher `order` is shown
// higher and draws on top; equal orders share one layer (clips mix in plan order - older plans, all at 0).
// Same rules as render.py load_plan and the server (server/src/services/rows.ts).
import type { Clip, Plan, TrackEntry, TrackId, TrackKind } from '../api/types';
import { BASE_KINDS, TRACKS, TRACK_BY_ID, kindOf, rowNumber } from './tracks';

export interface Row {
  id: TrackId;
  kind: TrackKind;
  name: string;
  order: number;
  /** an original row: it can be renamed, hidden and reordered, not deleted */
  base: boolean;
  group: string;
}

/** groups top to bottom in the timeline (the footage lanes sit between video and audio) */
export const GROUPS = ['camera', 'layers', 'transitions', 'grade', 'video', 'audio'] as const;
export type Group = (typeof GROUPS)[number];

const KIND_INDEX = new Map(TRACKS.map((t, i) => [t.id, i]));

export function defaultRowName(kind: TrackKind, n: number): string {
  if (kind === 'video') return `V${n}`;
  if (kind === 'audio') return n === 1 ? 'Audio clips' : `A${n}`;
  return n === 1 ? TRACK_BY_ID[kind].label : `${TRACK_BY_ID[kind].label} ${n}`;
}

function entriesOf(plan: Plan): Record<string, TrackEntry> {
  const t = plan.tracks;
  return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
}

function orderOf(e: TrackEntry | undefined): number {
  const n = Number(e?.order);
  return e && e.order !== undefined && e.order !== null && Number.isFinite(n) ? n : 0;
}

const cache = new WeakMap<object, { tracks: unknown; effects: Clip[]; rows: Row[] }>();

/** Every row of the plan in display order (groups top to bottom, inside a group the topmost row first). */
export function planRows(plan: Plan): Row[] {
  const hit = cache.get(plan);
  if (hit && hit.tracks === plan.tracks && hit.effects === plan.effects) return hit.rows;
  const entries = entriesOf(plan);
  const ids = new Set<string>(BASE_KINDS);
  for (const k of Object.keys(entries)) if (kindOf(k)) ids.add(k);
  for (const c of plan.effects) if (kindOf(c.track)) ids.add(c.track);
  const rows: Row[] = [...ids].map((id) => {
    const kind = kindOf(id)!;
    const e = entries[id];
    const name = typeof e?.name === 'string' && e.name.trim() ? e.name.trim() : defaultRowName(kind, rowNumber(id));
    return { id, kind, name, order: orderOf(e), base: id === kind, group: TRACK_BY_ID[kind].group };
  });
  rows.sort(
    (a, b) =>
      GROUPS.indexOf(a.group as Group) - GROUPS.indexOf(b.group as Group) ||
      b.order - a.order ||
      KIND_INDEX.get(a.kind)! - KIND_INDEX.get(b.kind)! ||
      rowNumber(a.id) - rowNumber(b.id),
  );
  cache.set(plan, { tracks: plan.tracks, effects: plan.effects, rows });
  return rows;
}

export function rowById(plan: Plan, id: TrackId): Row | undefined {
  return planRows(plan).find((r) => r.id === id);
}

/** Rows of a group in display order. */
export function groupRows(plan: Plan, group: string): Row[] {
  return planRows(plan).filter((r) => r.group === group);
}

/** The stacking order of a row (render order inside its group: higher draws on top). */
export function rowOrder(plan: Plan, id: TrackId): number {
  return orderOf(entriesOf(plan)[id]);
}

/** The row a clip of `kind` goes to by default: the original row; video clips go to the lowest video row. */
export function defaultRow(plan: Plan, kind: TrackKind): TrackId {
  if (kind !== 'video') return kind;
  const rows = groupRows(plan, 'video');
  return rows.length ? rows[rows.length - 1].id : 'video-2';
}

/** `track` as written by a person or the AI -> a row id ("video" means the lowest video row). */
export function resolveTrack(plan: Plan, track: unknown): TrackId | null {
  if (track === 'video') return defaultRow(plan, 'video');
  return kindOf(track) ? (track as TrackId) : null;
}

function withEntries(plan: Plan, entries: Record<string, TrackEntry>): Plan {
  const next: Plan = { ...plan };
  if (Object.keys(entries).length) next.tracks = entries;
  else delete next.tracks;
  return next;
}

/** A new row id of a kind: the lowest free number from 2 (`overlay-2`, then `overlay-3`). */
export function nextRowId(plan: Plan, kind: TrackKind): TrackId {
  const taken = new Set([...planRows(plan).map((r) => r.id), ...Object.keys(entriesOf(plan))]);
  let n = 2;
  while (taken.has(`${kind}-${n}`)) n++;
  return `${kind}-${n}`;
}

/** Add an empty row of a kind on top of its group (or at the bottom). */
export function addRow(plan: Plan, kind: TrackKind, opts: { name?: string; position?: 'top' | 'bottom'; id?: TrackId } = {}): { plan: Plan; id: TrackId } {
  const id = opts.id ?? nextRowId(plan, kind);
  const rows = groupRows(plan, TRACK_BY_ID[kind].group);
  const orders = rows.map((r) => r.order);
  const order = !orders.length ? 0 : opts.position === 'bottom' ? Math.min(...orders) - 1 : Math.max(...orders) + 1;
  const entry: TrackEntry = { kind, name: opts.name?.trim() || defaultRowName(kind, rowNumber(id)), order };
  return { plan: withEntries(plan, { ...entriesOf(plan), [id]: entry }), id };
}

export function renameRow(plan: Plan, id: TrackId, name: string): Plan {
  const kind = kindOf(id);
  if (!kind) return plan;
  const all = { ...entriesOf(plan) };
  const cur: TrackEntry = { ...(all[id] ?? {}) };
  const n = name.trim().slice(0, 40);
  if (n && n !== defaultRowName(kind, rowNumber(id))) cur.name = n;
  else if (id === kind) delete cur.name;
  else cur.name = defaultRowName(kind, rowNumber(id));
  if (Object.keys(cur).length) all[id] = cur;
  else delete all[id];
  return withEntries(plan, all);
}

/** Delete an added row and every clip on it (original rows stay: returns the plan unchanged). */
export function deleteRow(plan: Plan, id: TrackId): Plan {
  if (kindOf(id) === id || !kindOf(id)) return plan;
  const all = { ...entriesOf(plan) };
  delete all[id];
  const next = withEntries(plan, all);
  const effects = plan.effects.filter((c) => c.track !== id);
  return effects.length === plan.effects.length ? next : { ...next, effects };
}

/** Move a row to position `to` of its group (0 = top). The group is renumbered: every row gets its own order. */
export function moveRow(plan: Plan, id: TrackId, to: number): Plan {
  const kind = kindOf(id);
  if (!kind) return plan;
  const rows = groupRows(plan, TRACK_BY_ID[kind].group);
  const from = rows.findIndex((r) => r.id === id);
  if (from < 0) return plan;
  const dest = Math.max(0, Math.min(rows.length - 1, to));
  const list = rows.slice();
  const [r] = list.splice(from, 1);
  list.splice(dest, 0, r);
  const distinct = new Set(rows.map((x) => x.order)).size === rows.length;
  if (dest === from && distinct) return plan;
  const all = { ...entriesOf(plan) };
  list.forEach((x, i) => {
    const order = list.length - 1 - i;
    all[x.id] = { ...(all[x.id] ?? {}), ...(x.base ? {} : { kind: x.kind }), order };
  });
  return withEntries(plan, all);
}

/** Clips of a row overlapping [start, end) (excluding some ids). */
export function rowBusy(plan: Plan, id: TrackId, start: number, end: number, exclude?: Set<string>): boolean {
  return plan.effects.some((c) => c.track === id && !exclude?.has(c.id) && c.start < end - 1e-6 && c.end > start + 1e-6);
}

/**
 * The row a new clip on `want` goes to when `want` is busy at [start, end): the nearest row of the same kind above
 * it that is free, else a new row of that kind on top of the group (`created`). Rows of kinds that cannot be added
 * (transitions) give `want` back: the caller fits the clip in time instead.
 */
export function roomyRow(plan: Plan, want: TrackId, start: number, end: number, exclude?: Set<string>): { plan: Plan; id: TrackId; created: boolean } {
  const kind = kindOf(want);
  if (!kind || !rowBusy(plan, want, start, end, exclude)) return { plan, id: want, created: false };
  if (!TRACK_BY_ID[kind].multi) return { plan, id: want, created: false };
  const rows = groupRows(plan, TRACK_BY_ID[kind].group);
  const at = rows.findIndex((r) => r.id === want);
  for (let i = at - 1; i >= 0; i--) {
    if (rows[i].kind === kind && !rowBusy(plan, rows[i].id, start, end, exclude)) return { plan, id: rows[i].id, created: false };
  }
  const r = addRow(plan, kind);
  return { plan: r.plan, id: r.id, created: true };
}

/**
 * A row of `kind` for a clip that changes kind (a title swapped into an overlay): the free row at [start, end) whose
 * stacking order is nearest `near` (so the clip stays about as high as it was), else the nearest one.
 */
export function rowForKind(plan: Plan, kind: TrackKind, start: number, end: number, near: number, exclude?: Set<string>): TrackId {
  const rows = planRows(plan).filter((r) => r.kind === kind);
  if (!rows.length) return defaultRow(plan, kind);
  const by = (list: Row[]) => list.slice().sort((a, b) => Math.abs(a.order - near) - Math.abs(b.order - near) || (a.base ? -1 : b.base ? 1 : 0))[0];
  const free = rows.filter((r) => !rowBusy(plan, r.id, start, end, exclude));
  return (free.length ? by(free) : by(rows)).id;
}

/**
 * Plan rows in the form written to disk: a list `[{id, kind, name, order, ...}]` (accepted from people and the AI)
 * becomes the map; `kind` is dropped when it does not match the id (the id decides).
 */
export function normalizeTracks(raw: unknown): Record<string, TrackEntry> | undefined {
  if (Array.isArray(raw)) {
    const out: Record<string, TrackEntry> = {};
    raw.forEach((x, i) => {
      if (!x || typeof x !== 'object') return;
      const { id, ...rest } = x as Record<string, unknown>;
      if (typeof id !== 'string' || !id) return;
      out[id] = { ...(rest as TrackEntry), ...(rest.order === undefined && kindOf(id) ? { order: raw.length - 1 - i } : {}) };
    });
    return normalizeTracks(out);
  }
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, TrackEntry> = {};
  for (const [id, e] of Object.entries(raw as Record<string, unknown>)) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) continue;
    const entry = { ...(e as TrackEntry) };
    const kind = kindOf(id);
    if (entry.kind !== undefined && entry.kind !== kind) delete entry.kind;
    out[id] = entry;
  }
  return out;
}
