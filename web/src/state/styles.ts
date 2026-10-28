// Styles panel commands: apply a style preset to a clip, or swap its effect for another one. Both go through the
// normal history (undoable, saved with a readable summary).
import type { StylePreset } from '../api/types';
import { clipName } from '../model/plan';
import * as ops from '../model/ops';
import { applyPreset, styleLabel, swapEffect } from '../model/presets';
import { isLocked } from '../model/trackState';
import { rowForKind, rowOrder } from '../model/rows';
import { kindOf } from '../model/tracks';
import { commitPlan } from './actions';
import { getDoc, useEditor } from './store';

/** Apply `preset` to the clip; returns false when it changes nothing (already that look) or the clip is gone. */
export function applyStylePreset(clipId: string, preset: StylePreset): boolean {
  const s = useEditor.getState();
  const clip = getDoc().plan.effects.find((c) => c.id === clipId);
  if (!clip) return false;
  const spec = s.catalog.get(clip.fx);
  const next = applyPreset(clip, preset, spec);
  if (next === clip) return false;
  commitPlan((p) => ops.replaceClip(p, next), styleLabel(clipName(clip, spec), preset.label));
  return true;
}

/** Turn the clip into effect `fx` (same id, timing and content), optionally with one of its presets. */
export function swapClipEffect(clipId: string, fx: string, preset?: StylePreset): boolean {
  const s = useEditor.getState();
  const clip = getDoc().plan.effects.find((c) => c.id === clipId);
  const to = s.catalog.get(fx);
  if (!clip || !to) return false;
  const from = s.catalog.get(clip.fx);
  if (clip.fx === fx) return preset ? applyStylePreset(clipId, preset) : false;
  let next = swapEffect(clip, from, to, preset);
  // a title that becomes an overlay (or back) moves to a row of that kind about as high as its row (free there if
  // one is), unless that row is locked
  const plan = getDoc().plan;
  if (next.track !== clip.track) {
    const row = rowForKind(plan, kindOf(next.track) ?? to.track, clip.start, clip.end, rowOrder(plan, clip.track), new Set([clip.id]));
    next = { ...next, track: isLocked(plan, row) ? clip.track : row };
  }
  const name = clipName(clip, from);
  commitPlan((p) => ops.replaceClip(p, next), styleLabel(name, preset ? `${to.label} / ${preset.label}` : to.label));
  return true;
}
