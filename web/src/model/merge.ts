// Three-way merge of an external plan change (AI edit via file/MCP/CLI) with unsaved local edits.
// base = last plan both sides agreed on (our last save / last server state), local = editor, remote = incoming.
// Per clip and per field: a side that changed wins over a side that did not; on a real conflict the remote
// value wins (the external writer acted last), local-only additions/deletions are kept.
import type { Clip, Plan } from '../api/types';
import { canonical } from './plan';

function eq(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function mergeObject<T extends Record<string, unknown>>(base: T | undefined, local: T, remote: T): T {
  const keys = new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base ?? {})]);
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const b = base?.[k];
    const l = local[k];
    const r = remote[k];
    let v: unknown;
    if (eq(l, r)) v = r;
    else if (eq(l, b)) v = r; // only remote changed
    else if (eq(r, b)) v = l; // only local changed
    else v = r; // both changed: remote wins
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export interface MergeResult {
  plan: Plan;
  /** true when the result differs from remote (local edits survived and still need saving) */
  keptLocal: boolean;
  conflicts: number;
}

export function mergePlans(base: Plan, local: Plan, remote: Plan): MergeResult {
  if (eq(local, base)) return { plan: remote, keptLocal: false, conflicts: 0 };
  const bMap = new Map(base.effects.map((c) => [c.id, c]));
  const lMap = new Map(local.effects.map((c) => [c.id, c]));
  let conflicts = 0;
  const effects: Clip[] = [];
  const emitted = new Set<string>();
  // remote order first, then local-only additions in local order
  for (const r of remote.effects) {
    const b = bMap.get(r.id);
    const l = lMap.get(r.id);
    if (!l) {
      // deleted locally: keep deleted unless remote changed it since base (or it is new remotely)
      if (b && eq(b, r)) continue;
      effects.push(r);
    } else if (eq(l, r)) effects.push(r);
    else {
      if (b && !eq(l, b) && !eq(r, b)) conflicts++;
      effects.push(mergeObject(b as Record<string, unknown> | undefined, l as Record<string, unknown>, r as Record<string, unknown>) as Clip);
    }
    emitted.add(r.id);
  }
  for (const l of local.effects) {
    if (emitted.has(l.id)) continue;
    const b = bMap.get(l.id);
    if (!b) effects.push(l); // added locally
    else if (!eq(l, b)) {
      conflicts++; // edited locally, deleted remotely: keep the local edit
      effects.push(l);
    }
    // else: unchanged locally, deleted remotely -> gone
  }
  const { effects: _b, ...bRest } = base;
  const { effects: _l, ...lRest } = local;
  const { effects: _r, ...rRest } = remote;
  void _b;
  void _l;
  void _r;
  const settings = mergeObject(bRest as Record<string, unknown>, lRest as Record<string, unknown>, rRest as Record<string, unknown>);
  const plan = { ...settings, effects } as Plan;
  return { plan, keptLocal: !eq(plan, remote), conflicts };
}
