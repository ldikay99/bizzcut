import { beforeEach, describe, expect, it } from 'vitest';
import type { Clip, EffectSpec, StylePreset } from '../src/api/types';
import { applyPreset, groupPresets, presetMatches, presetsOf, sameValue, styleLabel, swapEffect, swapTargets } from '../src/model/presets';
import { createHistory } from '../src/model/history';
import { applyStylePreset, swapClipEffect } from '../src/state/styles';
import { undo } from '../src/state/actions';
import { getDoc, useEditor } from '../src/state/store';

const text: EffectSpec = {
  name: 'text', label: 'Animated Text', category: 'text', track: 'text',
  params: [
    { key: 'text', type: 'text', default: 'Your title here' },
    { key: 'anim', type: 'enum', default: 'pop', options: ['pop', 'fade', 'none'] },
    { key: 'out', type: 'enum', default: 'fade', options: ['fade', 'pop', 'none'] },
    { key: 'color', type: 'color', default: '#FFFFFF' },
    { key: 'accent', type: 'color', default: '#FFD60A' },
    { key: 'size', type: 'float', default: 0.095 },
    { key: 'upper', type: 'bool', default: false },
    { key: 'times', type: 'time', default: '' },
  ],
  presets: [
    { id: 'looks-pop-sunset', label: 'Pop / Sunset', group: 'Looks', params: { anim: 'pop', out: 'pop', accent: '#FF7A3D' } },
    { id: 'animations-fade', label: 'Fade', group: 'Animations', params: { anim: 'fade', out: 'fade' } },
    { id: 'colours-classic', label: 'Classic', group: 'Colours', params: { color: '#FFFFFF', accent: '#FFD60A' } },
    { id: 'styles-caps', label: 'Caps', group: 'Styles', params: { upper: '1' } },
  ],
};
const whip: EffectSpec = {
  name: 'whip', label: 'Whip Pan', category: 'transition', track: 'transitions',
  params: [{ key: 'at', type: 'time', default: null }, { key: 'dir', type: 'enum', default: 'left', options: ['left', 'right'] }, { key: 'strength', type: 'float', default: 1 }],
};
const dissolve: EffectSpec = { name: 'dissolve', label: 'Dissolve', category: 'transition', track: 'transitions', params: [{ key: 'at', type: 'time', default: null }] };
const dip: EffectSpec = {
  name: 'dip', label: 'Dip to Colour', category: 'transition', track: 'transitions',
  params: [{ key: 'at', type: 'time', default: null }, { key: 'color', type: 'color', default: '#000000' }],
  presets: [{ id: 'colours-white', label: 'White', group: 'Colours', params: { color: '#FFFFFF' } }],
};

const hook: Clip = {
  id: 'c_hook', track: 'text', fx: 'text', start: 1.2, end: 3.4, enabled: true, _label: 'Hook', text: 'Stop scrolling|watch this',
  anim: 'fade', accent: '#38BDF8', times: '1.4|1.9', keyframes: { accent: [[0, '#000000', 'hold']], opacity: [[0, 0, 'out'], [0.3, 1, 'linear']] },
};
const P = (id: string) => presetsOf(text).find((p) => p.id === id)!;

describe('preset parsing and grouping', () => {
  it('keeps valid presets, drops reserved keys and broken entries', () => {
    const spec = { ...text, presets: [...text.presets!, { id: 'bad', label: 'x', group: 'Styles', params: { start: 3, _label: 'x' } }, { nope: 1 }] } as unknown as EffectSpec;
    const list = presetsOf(spec);
    expect(list.map((p) => p.id)).toEqual(['looks-pop-sunset', 'animations-fade', 'colours-classic', 'styles-caps']);
    expect(presetsOf(undefined)).toEqual([]);
  });

  it('orders sections: Looks, Animations, Styles, Colours', () => {
    expect(groupPresets(presetsOf(text)).map((g) => g.group)).toEqual(['Looks', 'Animations', 'Styles', 'Colours']);
  });
});

describe('applyPreset', () => {
  it('changes only the preset keys and keeps id, timing, lane and text', () => {
    const c = applyPreset(hook, P('looks-pop-sunset'), text);
    expect(c).toMatchObject({ id: 'c_hook', start: 1.2, end: 3.4, track: 'text', text: 'Stop scrolling|watch this', times: '1.4|1.9', _label: 'Hook' });
    expect(c).toMatchObject({ anim: 'pop', out: 'pop', accent: '#FF7A3D' });
  });

  it('drops keyframe tracks of the keys it sets, keeps the others', () => {
    const c = applyPreset(hook, P('looks-pop-sunset'), text);
    expect(c.keyframes).toEqual({ opacity: hook.keyframes!.opacity });
    const plain: Clip = { ...hook, keyframes: { accent: [[0, '#000000']] } };
    expect(applyPreset(plain, P('colours-classic'), text).keyframes).toBeUndefined();
  });

  it('null removes the key; content params are never set', () => {
    const reset: StylePreset = { id: 'r', label: 'Original', group: 'Colours', params: { accent: null, text: 'HACKED', times: '9' } };
    const c = applyPreset(hook, reset, text);
    expect('accent' in c).toBe(false);
    expect(c.text).toBe(hook.text);
    expect(c.times).toBe(hook.times);
  });

  it('returns the same clip when nothing changes', () => {
    const c = applyPreset(hook, P('looks-pop-sunset'), text);
    expect(applyPreset(c, P('looks-pop-sunset'), text)).toBe(c);
  });
});

describe('presetMatches', () => {
  it('reads defaults for missing keys and compares like the engine', () => {
    const bare: Clip = { id: 'x', track: 'text', fx: 'text', start: 0, end: 2, enabled: true };
    expect(presetMatches(bare, P('colours-classic'), text)).toBe(true);
    expect(presetMatches(bare, P('animations-fade'), text)).toBe(false);
    expect(presetMatches({ ...bare, accent: '#ffd60a' }, P('colours-classic'), text)).toBe(true);
    expect(presetMatches({ ...bare, upper: true }, P('styles-caps'), text)).toBe(true);
    expect(sameValue('0.5', 0.5, 'float')).toBe(true);
    expect(sameValue('', null)).toBe(true);
  });
});

describe('swapEffect', () => {
  const t: Clip = { id: 'c_t', track: 'transitions', fx: 'whip', start: 4.8, end: 5.1, enabled: true, at: '4.95', dir: 'right', strength: 1.6, _label: 'Cut 2', sfx: 'off', opacity: 0.8 };

  it('keeps id, timing, the cut time, name and generic keys; drops old style params', () => {
    const c = swapEffect(t, whip, dissolve);
    expect(c).toEqual({ id: 'c_t', track: 'transitions', fx: 'dissolve', start: 4.8, end: 5.1, enabled: true, at: '4.95', _label: 'Cut 2', sfx: 'off', opacity: 0.8 });
  });

  it('applies a preset of the new effect', () => {
    expect(swapEffect(t, whip, dip, dip.presets![0])).toMatchObject({ fx: 'dip', color: '#FFFFFF', at: '4.95' });
  });

  it('lists the effects of the same lane in catalog order (the cards never move on a swap)', () => {
    const other: EffectSpec = { ...text, name: 'speed-ramp', category: 'transition', track: 'camera' };
    expect(swapTargets(t, [dissolve, text, whip, other, dip]).map((e) => e.name)).toEqual(['dissolve', 'whip', 'dip']);
    expect(swapTargets(hook, [dissolve, text, whip]).map((e) => e.name)).toEqual(['text']);
  });

  it('keeps the words when a title becomes another title effect', () => {
    const kinetic: EffectSpec = { name: 'kinetic', label: 'Kinetic Text', category: 'text', track: 'text', params: [{ key: 'text', type: 'text', default: 'BIG|IDEA' }, { key: 'font', type: 'enum', default: 'anton', options: ['anton'] }] };
    const c = swapEffect(hook, text, kinetic);
    expect(c).toMatchObject({ fx: 'kinetic', text: hook.text, _label: 'Hook', start: 1.2, end: 3.4 });
    expect('anim' in c).toBe(false);
    expect(c.keyframes).toEqual({ opacity: hook.keyframes!.opacity });
  });
});

describe('store actions', () => {
  beforeEach(() => {
    const doc = { plan: { version: 2, effects: [hook, { id: 'c_t', track: 'transitions', fx: 'whip', start: 4.8, end: 5.1, enabled: true, at: '4.95' } as Clip] }, words: [], edl: null };
    useEditor.setState({ catalog: new Map([text, whip, dissolve, dip].map((e) => [e.name, e])), history: createHistory(doc), selection: ['c_hook'] });
  });

  it('applies a preset as one undoable history entry with a readable label', () => {
    expect(applyStylePreset('c_hook', P('looks-pop-sunset'))).toBe(true);
    const s = useEditor.getState();
    expect(s.history.entries[s.history.index].label).toBe('Changed style of Hook to Pop / Sunset');
    expect(getDoc().plan.effects[0]).toMatchObject({ anim: 'pop', text: 'Stop scrolling|watch this', start: 1.2 });
    expect(applyStylePreset('c_hook', P('looks-pop-sunset'))).toBe(false);
    undo();
    expect(getDoc().plan.effects[0].anim).toBe('fade');
  });

  it('swaps a transition and keeps the selection', () => {
    expect(swapClipEffect('c_t', 'dissolve')).toBe(true);
    const s = useEditor.getState();
    expect(getDoc().plan.effects[1]).toMatchObject({ fx: 'dissolve', at: '4.95', id: 'c_t' });
    expect(s.history.entries[s.history.index].label).toBe(styleLabel('Whip Pan', 'Dissolve'));
  });
});
