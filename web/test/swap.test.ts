// Swapping a clip's effect from the Styles panel: what carries over, what is kept aside, which lane it lands in,
// the order of the swap cards and the history entries.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Clip, EffectSpec, ParamSpec } from '../src/api/types';
import { createHistory } from '../src/model/history';
import { KEPT_KEY, swapEffect, swapGroups, swapTargets, swapTitle } from '../src/model/presets';
import { redo, undo } from '../src/state/actions';
import { getDoc, useEditor } from '../src/state/store';
import { swapClipEffect } from '../src/state/styles';

const ml = (key: string, def = '', help = 'lines separated by |'): ParamSpec => ({ key, type: 'text', default: def, multiline: true, help });
const images: ParamSpec = { key: 'images', type: 'media', default: '' };
const fx = (name: string, label: string, track: 'overlay' | 'text', params: ParamSpec[]): EffectSpec => ({ name, label, category: track === 'text' ? 'text' : 'motion', track, params });

// params as in the engine catalog (content params plus a style param or two)
const orbit = fx('orbit', 'Orbit', 'overlay', [{ key: 'count', type: 'int', default: 6 }, { key: 'size', type: 'float', default: 0.2 }, images]);
const carousel = fx('carousel-spin', 'Carousel Spin', 'overlay', [{ key: 'size', type: 'float', default: 0.3 }, { key: 'turns', type: 'float', default: 1 }, images]);
const timeline = fx('timeline', 'Timeline', 'overlay', [{ key: 'look', type: 'enum', default: 'dark', options: ['dark', 'light'] }, { key: 'tc', type: 'text', default: 'REC' }, { key: 'text', type: 'text', default: 'AUTO-EDIT' }, { key: 'sub', type: 'text', default: 'timeline by Studio' }]);
const grid = fx('place-in-grid', 'Place in Grid', 'overlay', [ml('views', '2.4M|847K'), images]);
const refs = fx('refs', 'References', 'overlay', [ml('labels'), { key: 'accent', type: 'color', default: '#FFD60A' }, { key: 'mode', type: 'enum', default: 'cards', options: ['cards', 'panel'] }, ml('title'), images]);
const todo = fx('todo', 'To-Do', 'overlay', [ml('text', 'record the clip|cut the dead air|post it'), { key: 'ticks', type: 'time', default: '' }, ml('title', 'TO DO')]);
const checklist = fx('checklist', 'Checklist', 'overlay', [ml('text', 'Found your face::every frame', 'text::meta, separated by |'), ml('title', 'Editing your clip')]);
const messages = fx('messages', 'Messages', 'overlay', [ml('text', 'how did you edit this??'), ml('title', 'Messages'), { key: 'y', type: 'float', default: 0.5 }]);
const comment = fx('comment-box', 'Comment Box', 'overlay', [{ key: 'text', type: 'text', default: 'EFFECTS' }, { key: 'handle', type: 'text', default: 'yourhandle' }]);
const spotlight = fx('spotlight', 'Spotlight', 'text', [ml('text'), { key: 'color', type: 'color', default: '#FFFFFF' }]);
const kinetic = fx('kinetic', 'Kinetic Text', 'text', [ml('text', 'BIG|IDEA'), { key: 'times', type: 'time', default: '', multiple: true }, { key: 'font', type: 'enum', default: 'anton', options: ['anton'] }]);
const whip: EffectSpec = { name: 'whip', label: 'Whip Pan', category: 'transition', track: 'transitions', params: [{ key: 'at', type: 'time', default: null }] };
const all = [orbit, carousel, kinetic, timeline, grid, refs, todo, checklist, messages, comment, spotlight, whip];

const IMG = '@7.6|@12.4|@17.6|@22.4';
const base = (extra: Partial<Clip>): Clip => ({ id: 'c_1', track: 'overlay', fx: 'orbit', start: 3, end: 4.9, enabled: true, ...extra }) as Clip;
const kept = (c: Clip) => (typeof c[KEPT_KEY] === 'string' ? JSON.parse(c[KEPT_KEY] as string) : undefined);

describe('swapEffect content', () => {
  it('carries the images on, keeps them aside through an effect without images, and brings them back', () => {
    const a = swapEffect(base({ images: IMG, count: 4 }), orbit, carousel);
    expect(a).toEqual({ id: 'c_1', track: 'overlay', fx: 'carousel-spin', start: 3, end: 4.9, enabled: true, images: IMG });
    const b = swapEffect(a, carousel, timeline);
    expect('images' in b).toBe(false);
    expect(kept(b)).toEqual({ 'images/media': IMG });
    const c = swapEffect(b, timeline, grid);
    expect(c.images).toBe(IMG);
    expect(KEPT_KEY in c).toBe(false);
  });

  it('References -> Carousel Spin -> References keeps labels and title', () => {
    const r = base({ fx: 'refs', labels: 'Permit|Quote', title: 'Sources', images: IMG, accent: '#FF0000', mode: 'panel', bogus: 'x' });
    const c = swapEffect(r, refs, carousel);
    expect(c).toMatchObject({ fx: 'carousel-spin', images: IMG });
    for (const k of ['labels', 'title', 'accent', 'mode', 'bogus']) expect(k in c).toBe(false);
    const back = swapEffect(c, carousel, refs);
    expect(back).toMatchObject({ fx: 'refs', images: IMG, labels: 'Permit|Quote', title: 'Sources' });
    expect('accent' in back || 'mode' in back || KEPT_KEY in back).toBe(false);
  });

  it('drops sample content so the new effect shows its own sample', () => {
    const t = swapEffect(base({ fx: 'todo', text: 'record the clip|cut the dead air|post it', title: 'My tip' }), todo, checklist);
    expect('text' in t).toBe(false);
    expect(t.title).toBe('My tip');
    expect(KEPT_KEY in t).toBe(false);
  });

  it('reads checklist rows as plain items in a to-do', () => {
    const t = swapEffect(base({ fx: 'checklist', text: 'Decide early::week 1|Order long-lead items::week 2' }), checklist, todo);
    expect(t.text).toBe('Decide early|Order long-lead items');
  });

  it('never gives a param of another meaning (an app name is not a title) and restores it on the way back', () => {
    const m = base({ fx: 'messages', title: 'Jobsite chat', text: 'Architect: revised layout|Super: framed', y: '0.97' });
    const t = swapEffect(m, messages, todo);
    expect(t).toMatchObject({ fx: 'todo', text: 'Architect: revised layout|Super: framed' });
    expect('title' in t || 'y' in t).toBe(false);
    expect(swapEffect(t, todo, messages)).toMatchObject({ title: 'Jobsite chat', text: m.text });
  });

  it('keeps the name, generic keys and opacity keys; the thumbnail of a swap target is what the swap makes', () => {
    const c = base({ _label: 'Hook', opacity: 0.8, fade_in: 0.2, keyframes: { opacity: [[0, 0], [0.3, 1]], size: [[0, 0.1]] }, images: IMG });
    expect(swapEffect(c, orbit, carousel)).toEqual({ ...base({}), fx: 'carousel-spin', _label: 'Hook', opacity: 0.8, fade_in: 0.2, keyframes: { opacity: [[0, 0], [0.3, 1]] }, images: IMG });
  });
});

describe('swap lanes and cards', () => {
  it('a title in the Text lane that becomes an overlay moves to the Overlay lane, and back', () => {
    const s = base({ id: 'c_s', track: 'text', fx: 'spotlight', text: 'MY TIP' });
    const o = swapEffect(s, spotlight, comment);
    expect(o).toMatchObject({ track: 'overlay', fx: 'comment-box', text: 'MY TIP' });
    expect(swapEffect(o, comment, kinetic)).toMatchObject({ track: 'text', fx: 'kinetic', text: 'MY TIP' });
  });

  it('a clip placed in the other lane on purpose stays there', () => {
    const k = base({ track: 'overlay', fx: 'kinetic', text: 'A|B' });
    expect(swapEffect(k, kinetic, spotlight).track).toBe('overlay');
  });

  it('lists both lanes for titles and overlays, in catalog order whatever the current effect', () => {
    const groups = swapGroups(base({}), all);
    expect(groups.map((g) => g.lane)).toEqual(['overlay', 'text']);
    expect(groups[1].items.map((e) => e.name)).toEqual(['kinetic', 'spotlight']);
    const order = swapTargets(base({}), all).map((e) => e.name);
    expect(swapTargets(base({ fx: 'timeline' }), all).map((e) => e.name)).toEqual(order);
    expect(swapTargets(base({ fx: 'spotlight', track: 'text' }), all).map((e) => e.name)).toEqual(order);
    // a title sitting in the Overlay lane keeps its card among the titles; one in a lane of its own is still listed
    expect(swapGroups(base({ fx: 'kinetic' }), [orbit, kinetic, spotlight]).map((g) => [g.lane, g.items.map((e) => e.name)])).toEqual([
      ['overlay', ['orbit']],
      ['text', ['kinetic', 'spotlight']],
    ]);
    expect(swapTargets(base({ track: 'camera', fx: 'kinetic' }), [orbit, kinetic, { ...whip, name: 'lean-in', track: 'camera' }]).map((e) => e.name)).toEqual(['kinetic', 'lean-in']);
    expect(swapTargets(base({ track: 'transitions', fx: 'whip' }), all).map((e) => e.name)).toEqual(['whip']);
    expect(swapTitle('text', 'overlay')).toBe('Turn into a title');
    expect(swapTitle('overlay')).toBe('Swap effect');
  });
});

describe('swapClipEffect (store)', () => {
  const clipA = base({ images: IMG });
  const other: Clip = { id: 'c_2', track: 'text', fx: 'kinetic', start: 9, end: 11, enabled: true, text: 'EVERY DAY|COSTS MONEY', times: '9.3|10.6' };
  beforeEach(() => {
    useEditor.setState({ catalog: new Map(all.map((e) => [e.name, e])), effects: all, history: createHistory({ plan: { version: 2, effects: [clipA, other] }, words: [], edl: null }), selection: ['c_1'] });
  });

  it('rapid swaps: one entry each, selection kept, undo walks back exactly, redo forward', () => {
    expect(swapClipEffect('c_1', 'carousel-spin')).toBe(true);
    expect(swapClipEffect('c_1', 'timeline')).toBe(true);
    expect(swapClipEffect('c_1', 'place-in-grid')).toBe(true);
    const s = useEditor.getState();
    expect(s.selection).toEqual(['c_1']);
    expect(s.history.entries.slice(1).map((e) => e.label)).toEqual([
      'Changed style of Orbit to Carousel Spin',
      'Changed style of Carousel Spin to Timeline',
      'Changed style of Timeline to Place in Grid',
    ]);
    expect(getDoc().plan.effects[0]).toMatchObject({ fx: 'place-in-grid', images: IMG });
    expect(getDoc().plan.effects[1]).toBe(other);
    undo();
    expect(getDoc().plan.effects[0]).toMatchObject({ fx: 'timeline' });
    undo();
    undo();
    expect(getDoc().plan.effects[0]).toBe(clipA);
    expect(useEditor.getState().selection).toEqual(['c_1']);
    redo();
    expect(getDoc().plan.effects[0]).toMatchObject({ fx: 'carousel-spin', images: IMG });
  });

  it('swapping to the current effect changes nothing', () => {
    expect(swapClipEffect('c_1', 'orbit')).toBe(false);
    expect(useEditor.getState().history.entries.length).toBe(1);
  });

  it('a title that becomes an overlay moves lanes, unless that lane is locked', () => {
    expect(swapClipEffect('c_2', 'comment-box')).toBe(true);
    expect(getDoc().plan.effects[1]).toMatchObject({ id: 'c_2', track: 'overlay', fx: 'comment-box' });
    undo();
    useEditor.setState((s) => ({ history: createHistory({ ...s.history.entries[0].doc, plan: { ...s.history.entries[0].doc.plan, tracks: { overlay: { lock: true } } } }) }));
    expect(swapClipEffect('c_2', 'comment-box')).toBe(true);
    expect(getDoc().plan.effects[1]).toMatchObject({ track: 'text', fx: 'comment-box' });
  });
});
