import { describe, expect, it } from 'vitest';
import { insertTemplate, templateClips } from '../src/model/ops';
import { templates } from '../src/mock/fixtures/catalog';
import type { Template } from '../src/api/types';
import { catalog, clip, ctx, plan } from './helpers';

const tpl = (name: string): Template => templates.find((t) => t.name === name)!;

describe('templates', () => {
  it('offsets every clip and its time params by the insertion time', () => {
    const clips = templateClips(tpl('tip-list'), 20, catalog);
    expect(clips.map((c) => [c.fx, c.start, c.end])).toEqual([
      ['spotlight', 20, 21],
      ['todo', 21.05, 28.5],
      ['tap', 28, 29],
    ]);
    expect(clips[1].ticks).toBe('22|24.5|27');
    expect(clips[2].at).toBe(28.4);
    expect(clips[1].track).toBe('overlay');
    expect(clips[0]._label).toBe('Tip with checklist');
    expect('label' in clips[0]).toBe(false);
  });

  it('inserts with fresh ids and the catalog lane', () => {
    const r = insertTemplate(plan(), tpl('kinetic-beat'), 9.3, ctx);
    expect(r.ids).toHaveLength(2);
    const [k, f] = r.ids.map((id) => r.plan.effects.find((c) => c.id === id)!);
    expect(k).toMatchObject({ fx: 'kinetic', track: 'text', start: 9.3, end: 11.5, times: '9.4|10.6' });
    expect(f).toMatchObject({ fx: 'flash', track: 'transitions', at: 11.5 });
  });

  it('clips past the end are dropped / truncated', () => {
    const r = insertTemplate(plan(), tpl('tip-list'), 55, ctx);
    const ends = r.plan.effects.map((c) => c.end);
    expect(Math.max(...ends)).toBeLessThanOrEqual(60);
    const r2 = insertTemplate(plan(), tpl('tip-list'), 59.5, ctx);
    expect(r2.skipped).toBe(2);
  });

  it('a busy row sends the clip to a new row instead of overlapping', () => {
    const r = insertTemplate(plan(clip('cap', 'captions', 9, 11)), tpl('punch-caption'), 10, ctx);
    const caps = r.plan.effects.filter((c) => c.track.startsWith('captions'));
    expect(caps).toHaveLength(2);
    expect(caps.find((c) => c.id !== 'cap')!.track).toBe('captions-2');
    expect(r.plan.effects.filter((c) => c.track === 'captions')).toHaveLength(1);
  });
});
