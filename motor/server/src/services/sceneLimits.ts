/** Calls per hour per actor of the scene tools; REEL_SCENE_LIMITS="build_scene=30,scene_brief=60,..." overrides. */
export const DEFAULT_SCENE_LIMITS: Record<string, number> = { build_scene: 30, scene_brief: 60, lint_scene: 60, get_scene_guide: 120, list_scene_templates: 120, search_ideas: 60, get_recipe: 90, list_recipes: 60, list_ideas: 120, get_idea: 90, analyze_reference: 30, reference_frames: 120, list_emojis: 120, search_emojis: 120 };

export function parseSceneLimits(value: string | undefined): Record<string, number> {
  const out = { ...DEFAULT_SCENE_LIMITS };
  for (const part of (value ?? '').split(',')) {
    const [k, v] = part.split('=').map((s) => s.trim());
    if (k && k in out && v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0) out[k] = Math.floor(Number(v));
  }
  return out;
}
