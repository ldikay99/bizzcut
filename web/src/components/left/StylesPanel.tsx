// Styles: every look available for the selected clip as live looping thumbnails drawn with the clip's own text:
// its catalog presets (Looks, Animations, Styles, Colours, Fonts...) and every effect of its lane it can be swapped
// to in place (transitions, camera moves, grade looks, titles, overlays). One click applies it (undoable, in History).
import { useEffect, useMemo } from 'react';
import type { Clip, EffectSpec } from '../../api/types';
import { EmptySelect } from '../../brand/Illustrations';
import { clipName, defaultParams } from '../../model/plan';
import { applyPreset, groupPresets, isTransition, presetMatches, presetsOf, swapEffect, swapGroups, swapTitle } from '../../model/presets';
import { trackDef } from '../../model/tracks';
import { useEditor, useSingleSelection, useWords } from '../../state/store';
import { applyStylePreset, swapClipEffect } from '../../state/styles';
import type { GridSection } from './ThumbGrid';
import { ThumbGrid } from './ThumbGrid';
import { prefetchLoops } from './fxLoops';
import { useThumbScene } from './thumbScene';
import './styles-panel.css';

/** lanes whose thumbnails play on the project's frames (the rest on the transparency grid) */
const SCENE_LANES = new Set(['transitions', 'camera', 'grade']);

function useSections(clip: Clip | null, sceneAspect: number): { sections: GridSection[]; spec: EffectSpec | undefined } {
  const catalog = useEditor((s) => s.catalog);
  const effects = useEditor((s) => s.effects);
  return useMemo(() => {
    if (!clip) return { sections: [], spec: undefined };
    const spec = catalog.get(clip.fx);
    const aspect = SCENE_LANES.has(trackDef(clip.track).id) || isTransition(spec) ? sceneAspect : 1.25;
    const presets: GridSection[] = groupPresets(presetsOf(spec)).map((g) => ({
      id: g.group,
      title: g.group,
      aspect,
      items: g.items.map((p) => ({
        key: `${clip.fx}:${p.id}`,
        label: p.label,
        styled: applyPreset(clip, p, spec),
        spec,
        loopKey: `${clip.fx}__${p.id}`,
        selected: presetMatches(clip, p, spec),
        title: `${p.label}: click to apply`,
        onClick: () => applyStylePreset(clip.id, p),
      })),
    }));
    // one section per lane (titles and overlays can turn into each other); ids by lane so a swap keeps them in place
    const groups = swapGroups(clip, effects);
    const swap: GridSection[] =
      groups.reduce((n, g) => n + g.items.length, 0) > 1
        ? groups.map((g) => ({
            id: `swap:${g.lane}`,
            title: swapTitle(g.lane, trackDef(clip.track).id),
            aspect,
            items: g.items.map((to) => ({
              key: `fx:${to.name}`,
              label: to.label,
              styled: to.name === clip.fx ? clip : swapEffect(clip, spec, to),
              spec: to,
              loopKey: to.name,
              selected: to.name === clip.fx,
              title: to.name === clip.fx ? `${to.label} (current)` : `Replace with ${to.label}: same timing, same clip`,
              onClick: () => swapClipEffect(clip.id, to.name),
            })),
          }))
        : [];
    // swapping is the main choice for transitions, camera moves and looks; titles and overlays lead with their styles
    const swapFirst = SCENE_LANES.has(trackDef(clip.track).id) || !presets.length;
    return { sections: swapFirst ? [...swap, ...presets] : [...presets, ...swap], spec };
  }, [clip, catalog, effects, sceneAspect]);
}

/** the selected clip's looks, a thumbnail per variation */
export function StylesPanel() {
  const clip = useSingleSelection();
  const many = useEditor((s) => s.selection.length > 1);
  const sceneAspect = useThumbScene();
  const effects = useEditor((s) => s.effects);
  const projectId = useEditor((s) => s.projectId);
  useEffect(() => prefetchLoops(effects, defaultParams, projectId), [effects, projectId]);
  const { sections, spec } = useSections(clip, sceneAspect);
  const words = useWords();
  const opts = useMemo(() => ({ overlayBg: 'checker' as const, sceneAspect }), [sceneAspect]);

  if (!clip) {
    return (
      <div className="styles-panel">
        <div className="empty-state">
          <EmptySelect />
          <div>{many ? 'Select one clip to see its looks.' : 'Select a clip on the timeline to see every look for it.'}</div>
          <div className="muted small">Titles, captions, stickers, callouts, transitions, camera moves and looks each show their variations here, live, with the clip’s own words.</div>
        </div>
      </div>
    );
  }
  const name = clipName(clip, spec);
  const color = trackDef(clip.track).color;
  return (
    <div className="styles-panel">
      <div className="styles-head">
        <div className="styles-title">
          <span className="dot" style={{ background: color }} />
          <span className="styles-name" title={name}>
            {name}
          </span>
          <span className="muted small styles-fx">{spec?.label ?? clip.fx}</span>
        </div>
      </div>
      <ThumbGrid
        sections={sections}
        words={words}
        opts={opts}
        minCard={SCENE_LANES.has(trackDef(clip.track).id) ? 60 : 88}
        resetKey={clip.id}
        empty={
          <div className="empty-state">
            <EmptySelect />
            <div>No variations for {spec?.label ?? clip.fx} yet.</div>
            <div className="muted small">Its params are in the Inspector.</div>
          </div>
        }
      />
    </div>
  );
}
