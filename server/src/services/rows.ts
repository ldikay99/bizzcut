// Rows of the timeline (docs/CONTRACT.md "Rows"): every clip sits on a row, a plan may have several rows of a kind.
// Rows live in plan.tracks next to the lane switches: {"overlay-2": {"kind": "overlay", "name": "Overlay 2", "order": 1}}.
// Original rows (id = kind) always exist; added rows are `<kind>-<n>`; the id decides the kind. Inside a group a higher
// `order` is shown higher and draws on top; equal orders share one layer (plan order). Same rules as the editor
// (web/src/model/rows.ts) and the engine (studio/render.py load_plan).
import type { Plan } from '../types.js';

export type RowKind = 'camera' | 'overlay' | 'text' | 'captions' | 'transitions' | 'grade' | 'audio' | 'video';

export interface RowEntry {
  kind?: RowKind;
  name?: string;
  order?: number;
  mute?: boolean;
  solo?: boolean;
  lock?: boolean;
  hidden?: boolean;
  gain_db?: number;
  [k: string]: unknown;
}

export interface Row {
  id: string;
  kind: RowKind;
  name: string;
  order: number;
  base: boolean;
  group: string;
}

interface KindDef {
  label: string;
  group: string;
  /** rows of this kind can be added (a cut has one transition: one transitions row) */
  multi: boolean;
}

export const KINDS: Record<RowKind, KindDef> = {
  camera: { label: 'Camera', group: 'camera', multi: true },
  overlay: { label: 'Overlay', group: 'layers', multi: true },
  text: { label: 'Text', group: 'layers', multi: true },
  captions: { label: 'Captions', group: 'layers', multi: true },
  transitions: { label: 'Transitions', group: 'transitions', multi: false },
  grade: { label: 'Grade', group: 'grade', multi: true },
  video: { label: 'Video', group: 'video', multi: true },
  audio: { label: 'Audio', group: 'audio', multi: true },
};
export const ROW_KINDS = Object.keys(KINDS) as RowKind[];
/** kinds with an original row (video rows are all added: V1 is the footage) */
export const BASE_KINDS: RowKind[] = ['camera', 'overlay', 'text', 'captions', 'transitions', 'grade', 'audio'];
/** the audio beds: plan.tracks entries that are lane switches, not rows */
export const BEDS = ['voice', 'music', 'sfx'];
/** groups top to bottom in the editor's timeline */
export const GROUPS = ['camera', 'layers', 'transitions', 'grade', 'video', 'audio'];

const ROW_RE = /^(camera|overlay|text|captions|transitions|grade|audio|video)(?:-([1-9]\d{0,3}))?$/;

export const isKind = (x: unknown): x is RowKind => typeof x === 'string' && x in KINDS;

/** The kind of a row id, or null when it is not a row (`voice`, junk, `video` alone = the footage). */
export function kindOf(row: unknown): RowKind | null {
  if (typeof row !== 'string') return null;
  const m = ROW_RE.exec(row);
  if (!m) return null;
  const kind = m[1] as RowKind;
  if (m[2] === undefined) return kind === 'video' ? null : kind;
  return Number(m[2]) >= 2 ? kind : null;
}

export const rowNumber = (row: string) => Number(ROW_RE.exec(row)?.[2] ?? 1);

export function defaultRowName(kind: RowKind, n: number): string {
  if (kind === 'video') return `V${n}`;
  if (kind === 'audio') return n === 1 ? 'Audio clips' : `A${n}`;
  return n === 1 ? KINDS[kind].label : `${KINDS[kind].label} ${n}`;
}

export function entriesOf(plan: Plan): Record<string, RowEntry> {
  const t = plan.tracks;
  return t && typeof t === 'object' && !Array.isArray(t) ? (t as Record<string, RowEntry>) : {};
}

function orderOf(e: RowEntry | undefined): number {
  const n = Number(e?.order);
  return e && e.order !== undefined && e.order !== null && Number.isFinite(n) ? n : 0;
}

/** Every row in display order (groups top to bottom; inside a group the topmost row first). */
export function planRows(plan: Plan): Row[] {
  const entries = entriesOf(plan);
  const ids = new Set<string>(BASE_KINDS);
  for (const k of Object.keys(entries)) if (kindOf(k)) ids.add(k);
  for (const c of plan.effects ?? []) if (kindOf(c.track)) ids.add(String(c.track));
  const idx = new Map(ROW_KINDS.map((k, i) => [k, i]));
  return [...ids]
    .map((id) => {
      const kind = kindOf(id)!;
      const e = entries[id];
      const name = typeof e?.name === 'string' && e.name.trim() ? e.name.trim() : defaultRowName(kind, rowNumber(id));
      return { id, kind, name, order: orderOf(e), base: id === kind, group: KINDS[kind].group };
    })
    .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || b.order - a.order || idx.get(a.kind)! - idx.get(b.kind)! || rowNumber(a.id) - rowNumber(b.id));
}

export function rowById(plan: Plan, id: string): Row | undefined {
  return planRows(plan).find((r) => r.id === id);
}

export const groupRows = (plan: Plan, group: string) => planRows(plan).filter((r) => r.group === group);

export const rowOrder = (plan: Plan, id: string) => orderOf(entriesOf(plan)[id]);

/** The row a clip of `kind` goes to by default: the original row; video clips go to the lowest video row. */
export function defaultRow(plan: Plan, kind: RowKind): string {
  if (kind !== 'video') return kind;
  const rows = groupRows(plan, 'video');
  return rows.length ? rows[rows.length - 1]!.id : 'video-2';
}

/** `track` as written -> a row id ("video" = the lowest video row), or null when it is not a row. */
export function resolveTrack(plan: Plan, track: unknown): string | null {
  if (track === 'video') return defaultRow(plan, 'video');
  return kindOf(track) ? (track as string) : null;
}

function withEntries(plan: Plan, entries: Record<string, RowEntry>): Plan {
  const next: Plan = { ...plan };
  if (Object.keys(entries).length) next.tracks = entries;
  else delete next.tracks;
  return next;
}

export function nextRowId(plan: Plan, kind: RowKind): string {
  const taken = new Set([...planRows(plan).map((r) => r.id), ...Object.keys(entriesOf(plan))]);
  let n = 2;
  while (taken.has(`${kind}-${n}`)) n++;
  return `${kind}-${n}`;
}

/** Add an empty row on top of its group (or at the bottom). */
export function addRow(plan: Plan, kind: RowKind, opts: { name?: string; position?: 'top' | 'bottom' } = {}): { plan: Plan; id: string } {
  const id = nextRowId(plan, kind);
  const orders = groupRows(plan, KINDS[kind].group).map((r) => r.order);
  const order = !orders.length ? 0 : opts.position === 'bottom' ? Math.min(...orders) - 1 : Math.max(...orders) + 1;
  const entry: RowEntry = { kind, name: opts.name?.trim().slice(0, 40) || defaultRowName(kind, rowNumber(id)), order };
  return { plan: withEntries(plan, { ...entriesOf(plan), [id]: entry }), id };
}

export function renameRow(plan: Plan, id: string, name: string): Plan {
  const kind = kindOf(id);
  if (!kind) return plan;
  const all = { ...entriesOf(plan) };
  const cur: RowEntry = { ...(all[id] ?? {}) };
  const n = name.trim().slice(0, 40);
  if (n && n !== defaultRowName(kind, rowNumber(id))) cur.name = n;
  else if (id === kind) delete cur.name;
  else cur.name = defaultRowName(kind, rowNumber(id));
  if (Object.keys(cur).length) all[id] = cur;
  else delete all[id];
  return withEntries(plan, all);
}

/** Lane switches of a row: false / 0 values are dropped (as the editor writes them). */
export function setRowFlags(plan: Plan, id: string, patch: Partial<Pick<RowEntry, 'mute' | 'solo' | 'lock' | 'hidden' | 'gain_db'>>): Plan {
  const all = { ...entriesOf(plan) };
  const cur: RowEntry = { ...(all[id] ?? {}), ...patch };
  for (const k of ['mute', 'solo', 'lock', 'hidden', 'gain_db'] as const) if (cur[k] === false || cur[k] === undefined || (k === 'gain_db' && !cur[k])) delete cur[k];
  if (Object.keys(cur).length) all[id] = cur;
  else delete all[id];
  return withEntries(plan, all);
}

/** Delete an added row and its clips (original rows stay: the plan comes back unchanged). */
export function deleteRow(plan: Plan, id: string): Plan {
  if (!kindOf(id) || kindOf(id) === id) return plan;
  const all = { ...entriesOf(plan) };
  delete all[id];
  const next = withEntries(plan, all);
  return { ...next, effects: plan.effects.filter((c) => c.track !== id) };
}

/** Move a row to position `to` of its group (0 = top); the group is renumbered (every row its own order). */
export function moveRow(plan: Plan, id: string, to: number): Plan {
  const kind = kindOf(id);
  if (!kind) return plan;
  const rows = groupRows(plan, KINDS[kind].group);
  const from = rows.findIndex((r) => r.id === id);
  if (from < 0) return plan;
  const dest = Math.max(0, Math.min(rows.length - 1, to));
  const list = rows.slice();
  const [r] = list.splice(from, 1);
  list.splice(dest, 0, r!);
  if (dest === from && new Set(rows.map((x) => x.order)).size === rows.length) return plan;
  const all = { ...entriesOf(plan) };
  list.forEach((x, i) => {
    all[x.id] = { ...(all[x.id] ?? {}), ...(x.base ? {} : { kind: x.kind }), order: list.length - 1 - i };
  });
  return withEntries(plan, all);
}

export function rowBusy(plan: Plan, id: string, start: number, end: number, exclude?: Set<string>): boolean {
  return plan.effects.some((c) => c.track === id && !exclude?.has(c.id) && c.start < end - 1e-6 && c.end > start + 1e-6);
}

/** For a clip that changes kind (swap): the free row of `kind` whose order is nearest `near`, else the nearest one. */
export function rowForKind(plan: Plan, kind: RowKind, start: number, end: number, near: number, exclude?: Set<string>): string {
  const rows = planRows(plan).filter((r) => r.kind === kind);
  if (!rows.length) return defaultRow(plan, kind);
  const by = (list: Row[]) => list.slice().sort((a, b) => Math.abs(a.order - near) - Math.abs(b.order - near) || (a.base ? -1 : b.base ? 1 : 0))[0]!;
  const free = rows.filter((r) => !rowBusy(plan, r.id, start, end, exclude));
  return (free.length ? by(free) : by(rows)).id;
}

/** A list of rows `[{id, ...}]` becomes the map (order from the list: first = top); a `kind` the id contradicts is dropped. */
export function normalizeTracks(raw: unknown): Record<string, RowEntry> | undefined {
  if (Array.isArray(raw)) {
    const out: Record<string, RowEntry> = {};
    raw.forEach((x, i) => {
      if (!x || typeof x !== 'object') return;
      const { id, ...rest } = x as Record<string, unknown>;
      if (typeof id !== 'string' || !id) return;
      out[id] = { ...(rest as RowEntry), ...(rest.order === undefined && kindOf(id) ? { order: raw.length - 1 - i } : {}) };
    });
    return normalizeTracks(out);
  }
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, RowEntry> = {};
  for (const [id, e] of Object.entries(raw as Record<string, unknown>)) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) continue;
    const entry = { ...(e as RowEntry) };
    if (entry.kind !== undefined && entry.kind !== kindOf(id)) delete entry.kind;
    out[id] = entry;
  }
  return out;
}

/** The rows as tools show them: id, kind, name, order, clip count and switches, top to bottom. */
export function rowsView(plan: Plan) {
  const entries = entriesOf(plan);
  return planRows(plan).map((r) => {
    const e = entries[r.id] ?? {};
    const flags = Object.fromEntries((['hidden', 'lock', 'mute', 'solo', 'gain_db'] as const).filter((k) => e[k]).map((k) => [k, e[k]]));
    return { id: r.id, kind: r.kind, name: r.name, group: r.group, order: r.order, original: r.base, clips: plan.effects.filter((c) => c.track === r.id).length, ...flags };
  });
}
