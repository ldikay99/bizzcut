// Swaps made by editing clients follow the editor's rules (web/test/swap.test.ts, docs/CONTRACT.md): content moves by
// meaning, false friends never carry, unusable content waits in `_kept`, samples / style / leftovers are dropped,
// titles and overlays trade lanes unless the user placed the clip elsewhere or the lane is locked.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KEPT_KEY, swapEffect } from '../src/services/fxcheck.js';
import type { Clip, EffectSpec, ParamSpec } from '../src/types.js';
import { session } from './ai-helpers.js';

const ml = (key: string, def = '', help = 'lines separated by |'): ParamSpec => ({ key, type: 'text', default: def, multiline: true, help });
const images: ParamSpec = { key: 'images', type: 'media', default: '' };
const fx = (name: string, track: 'overlay' | 'text', params: ParamSpec[]): EffectSpec => ({ name, label: name, category: track === 'text' ? 'text' : 'motion', track, desc: '', default_duration: 3, params });

const orbit = fx('orbit', 'overlay', [{ key: 'count', type: 'int', default: 6 }, { key: 'size', type: 'float', default: 0.2 }, images]);
const carousel = fx('carousel-spin', 'overlay', [{ key: 'size', type: 'float', default: 0.3 }, { key: 'turns', type: 'float', default: 1 }, images]);
const timeline = fx('timeline', 'overlay', [{ key: 'look', type: 'enum', default: 'dark', options: ['dark', 'light'] }, { key: 'tc', type: 'text', default: 'REC' }, { key: 'text', type: 'text', default: 'AUTO-EDIT' }]);
const grid = fx('place-in-grid', 'overlay', [ml('views', '2.4M|847K'), images]);
const refs = fx('refs', 'overlay', [ml('labels'), { key: 'accent', type: 'color', default: '#FFD60A' }, { key: 'mode', type: 'enum', default: 'cards', options: ['cards', 'panel'] }, ml('title'), images]);
const todo = fx('todo', 'overlay', [ml('text', 'record the clip|cut the dead air|post it'), { key: 'ticks', type: 'time', default: '' }, ml('title', 'TO DO')]);
const checklist = fx('checklist', 'overlay', [ml('text', 'Found your face::every frame', 'text::meta, separated by |'), ml('title', 'Editing your clip')]);
const messages = fx('messages', 'overlay', [ml('text', 'how did you edit this??'), ml('title', 'Messages'), { key: 'y', type: 'float', default: 0.5 }]);
const comment = fx('comment-box', 'overlay', [{ key: 'text', type: 'text', default: 'EFFECTS' }, { key: 'handle', type: 'text', default: 'yourhandle' }]);
const spotlight = fx('spotlight', 'text', [ml('text'), { key: 'color', type: 'color', default: '#FFFFFF' }]);
const kinetic = fx('kinetic', 'text', [ml('text', 'BIG|IDEA'), { key: 'times', type: 'time', default: '', multiple: true }, { key: 'font', type: 'enum', default: 'anton', options: ['anton'] }]);

const IMG = '@7.6|@12.4|@17.6|@22.4';
const base = (extra: Partial<Clip>): Clip => ({ id: 'c_1', track: 'overlay', fx: 'orbit', start: 3, end: 4.9, enabled: true, ...extra }) as Clip;
const kept = (c: Clip) => (typeof c[KEPT_KEY] === 'string' ? JSON.parse(c[KEPT_KEY] as string) : undefined);

describe('swapEffect (server, same rules as the editor)', () => {
  it('carries images on, keeps them aside through an effect without images, and brings them back', () => {
    const a = swapEffect(base({ images: IMG, count: 4 }), orbit, carousel);
    expect(a).toEqual({ id: 'c_1', track: 'overlay', fx: 'carousel-spin', start: 3, end: 4.9, enabled: true, images: IMG });
    const b = swapEffect(a, carousel, timeline);
    expect('images' in b).toBe(false);
    expect(kept(b)).toEqual({ 'images/media': IMG });
    const c = swapEffect(b, timeline, grid);
    expect(c.images).toBe(IMG);
    expect(KEPT_KEY in c).toBe(false);
  });

  it('References -> Carousel -> References keeps labels and title; style and unknown params are dropped', () => {
    const r = base({ fx: 'refs', labels: 'Permit|Quote', title: 'Sources', images: IMG, accent: '#FF0000', mode: 'panel', bogus: 'x' });
    const c = swapEffect(r, refs, carousel);
    for (const k of ['labels', 'title', 'accent', 'mode', 'bogus']) expect(k in c).toBe(false);
    expect(swapEffect(c, carousel, refs)).toMatchObject({ fx: 'refs', images: IMG, labels: 'Permit|Quote', title: 'Sources' });
  });

  it('drops sample content, reads checklist rows as plain items, never hands a false friend over', () => {
    const t = swapEffect(base({ fx: 'todo', text: 'record the clip|cut the dead air|post it', title: 'My tip' }), todo, checklist);
    expect('text' in t).toBe(false);
    expect(t.title).toBe('My tip');
    expect(swapEffect(base({ fx: 'checklist', text: 'Decide early::week 1|Order::week 2' }), checklist, todo).text).toBe('Decide early|Order');
    const m = base({ fx: 'messages', title: 'Jobsite chat', text: 'Architect: revised|Super: framed', y: '0.97' });
    const to = swapEffect(m, messages, todo);
    expect('title' in to || 'y' in to).toBe(false);
    expect(swapEffect(to, todo, messages)).toMatchObject({ title: 'Jobsite chat', text: m.text });
  });

  it('keeps the name, generic keys and opacity keyframes', () => {
    const c = base({ _label: 'Hook', opacity: 0.8, fade_in: 0.2, keyframes: { opacity: [[0, 0], [0.3, 1]], size: [[0, 0.1]] }, images: IMG });
    expect(swapEffect(c, orbit, carousel)).toEqual({ ...base({}), fx: 'carousel-spin', _label: 'Hook', opacity: 0.8, fade_in: 0.2, keyframes: { opacity: [[0, 0], [0.3, 1]] }, images: IMG });
  });

  it('titles and overlays trade lanes, unless placed elsewhere on purpose or the lane is locked', () => {
    const s = base({ track: 'text', fx: 'spotlight', text: 'MY TIP' });
    const o = swapEffect(s, spotlight, comment);
    expect(o).toMatchObject({ track: 'overlay', fx: 'comment-box', text: 'MY TIP' });
    expect(swapEffect(o, comment, kinetic)).toMatchObject({ track: 'text', fx: 'kinetic', text: 'MY TIP' });
    expect(swapEffect(base({ track: 'overlay', fx: 'kinetic', text: 'A|B' }), kinetic, spotlight).track).toBe('overlay');
    expect(swapEffect(s, spotlight, comment, { effects: [], tracks: { overlay: { lock: true } } }).track).toBe('text');
  });
});

describe('swaps through MCP use the same rules', () => {
  let s: Awaited<ReturnType<typeof session>>;
  beforeAll(async () => {
    s = await session();
  });
  afterAll(() => s.close());

  it('swap_effect and update_clip {fx} carry content by meaning and keep the rest aside', async () => {
    const { call, id } = s;
    const m = (await call('add_clip', { id, fx: 'messages', start: 1, end: 3, params: { text: 'one|two|three', title: 'Jobsite chat', y: 0.7 } })).data.clip;
    const t = (await call('swap_effect', { id, clipId: m.id, fx: 'todo' })).data.clip;
    expect(t).toMatchObject({ fx: 'todo', track: 'overlay', text: 'one|two|three' });
    expect(t.title).toBeUndefined();
    expect(t.y).toBeUndefined();
    expect(JSON.parse(t._kept)).toEqual({ 'messages:title': 'Jobsite chat' });
    const back = (await call('update_clip', { id, clipId: m.id, fx: 'messages' })).data.clip;
    expect(back).toMatchObject({ fx: 'messages', text: 'one|two|three', title: 'Jobsite chat' });
    expect(back._kept).toBeUndefined();
    // a title turned into an overlay moves to the overlay lane
    const k = (await call('add_clip', { id, fx: 'kinetic', start: 5, end: 6.5, params: { text: 'BIG|WIN', font: 'anton' } })).data.clip;
    const c = (await call('swap_effect', { id, clipId: k.id, fx: 'comment-box' })).data;
    expect(c.clip).toMatchObject({ track: 'overlay', fx: 'comment-box', text: 'BIG|WIN' });
    expect(c.clip.font).toBeUndefined();
    // the same effect again changes nothing
    const same = (await call('swap_effect', { id, clipId: k.id, fx: 'comment-box' })).data;
    expect(same.clip).toEqual(c.clip);
  });
});
