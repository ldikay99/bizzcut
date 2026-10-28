// Styles panel commands: apply a style preset to a clip, or swap its effect for another one. Both go through the
// normal history (undoable, saved with a readable summary).
import type { StylePreset } from '../api/types';
import { clipName } from '../model/plan';
import * as ops from '../model/ops';
import { applyPreset, styleLabel, swapEffect } from '../model/presets';
import { isLocked } from '../model/trackState';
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
  // a title that becomes an overlay (or back) moves to that lane, unless the lane is locked
  if (next.track !== clip.track && isLocked(getDoc().plan, next.track)) next = { ...next, track: clip.track };
  const name = clipName(clip, from);
  commitPlan((p) => ops.replaceClip(p, next), styleLabel(name, preset ? `${to.label} / ${preset.label}` : to.label));
  return true;
}
