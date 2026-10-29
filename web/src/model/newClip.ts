// Params a clip gets when the editor adds it (not the engine defaults, which keep old projects as they were).
import type { Clip, EffectSpec } from '../api/types';

/**
 * Text-like effects with a `fit` param (shrink | wrap): a new clip wraps long lines instead of shrinking the whole text,
 * so a big size stays big. A value already set (a template, a drop with params) is kept.
 */
export function withNewClipDefaults(clip: Clip, spec: EffectSpec | undefined): Clip {
  const fit = spec?.params.find((p) => p.key === 'fit');
  const unset = clip.fit === undefined || clip.fit === null || clip.fit === '';
  if (fit && fit.options?.includes('wrap') && unset) return { ...clip, fit: 'wrap' };
  return clip;
}
