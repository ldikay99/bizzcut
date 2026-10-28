import { describe, expect, it } from 'vitest';
import fixture from '../src/mock/fixtures/plan.json';
import { canonical, clipName, clipParams, normalizePlan, samePlan, serializePlan, shiftTimeValue } from '../src/model/plan';
import { mergePlans } from '../src/model/merge';
import { buildRangeIndex, layoutLanes, packRows, queryRange } from '../src/model/layout';
import { catalog, clip, get, plan } from './helpers';

describe('normalizePlan', () => {
  it('fills ids, lanes and enabled from the real fixture deterministically', () => {
    const a = normalizePlan(fixture, catalog);
    const b = normalizePlan(fixture, catalog);
    expect(a.version).toBe(2);
    expect(a.effects).toHaveLength(fixture.effects.length);
    expect(a.effects.map((c) => c.id)).toEqual(b.effects.map((c) => c.id));
    expect(new Set(a.effects.map((c) => c.id)).size).toBe(a.effects.length);
    const tracks = Object.fromEntries(a.effects.map((c) => [c.fx, c.track]));
    expect(tracks).toMatchObject({ 'lean-in': 'camera', whip: 'transitions', captions: 'captions', kinetic: 'text', orbit: 'overlay' });
    expect(a.effects.every((c) => c.enabled)).toBe(true);
    expect(a.music).toMatchObject({ under_voice: 9 });
    expect(a.effects[0].zoom).toBe('1.3');
  });

  it('round-trips through serialize, tolerant to number/string params', () => {
    const a = normalizePlan(fixture, catalog);
    const s = serializePlan(a);
    expect(samePlan(normalizePlan(s, catalog), a)).toBe(true);
    expect(canonical({ x: '1.30' })).toBe(canonical({ x: 1.3 }));
    expect(Object.keys(s.effects[0]).slice(0, 6)).toEqual(['id', 'track', 'fx', 'start', 'end', 'enabled']);
  });

  it('_label is the UI name, UI keys are not params, `label` is an ordinary param', () => {
    const p = normalizePlan({ effects: [{ fx: 'profile-wall', start: 0, end: 2, _label: 'Views', _color: '#f00', label: 'views', count: '9' }] }, catalog);
    const c = p.effects[0];
    expect(clipName(c, catalog.get('profile-wall'))).toBe('Views');
    expect(clipParams(c)).toEqual({ label: 'views', count: '9' });
    expect(Object.keys(serializePlan(p).effects[0])).toEqual(['id', 'track', 'fx', 'start', 'end', 'enabled', '_label', '_color', 'label', 'count']);
    const unnamed = normalizePlan({ effects: [{ fx: 'orbit', start: 0, end: 1, _label: '' }] }, catalog);
    expect(clipName(unnamed.effects[0], catalog.get('orbit'))).toBe('Orbit');
    expect('_label' in serializePlan(unnamed).effects[0]).toBe(false);
  });

  it('shifts time values', () => {
    expect(shiftTimeValue('35.70', 1)).toBe('36.7');
    expect(shiftTimeValue(2, -1)).toBe(1);
    expect(shiftTimeValue('1|x|3', 1)).toBe('2|x|4');
    expect(shiftTimeValue(null, 1)).toBeNull();
  });
});

describe('merge external changes', () => {
  const base = plan(clip('a', 'overlay', 0, 3), clip('b', 'camera', 5, 6), clip('c', 'text', 8, 9, { fx: 'kinetic', text: 'HI' }));

  it('takes remote when there are no local edits', () => {
    const remote = plan(clip('a', 'overlay', 1, 3));
    const r = mergePlans(base, base, remote);
    expect(r.plan).toBe(remote);
    expect(r.keptLocal).toBe(false);
  });

  it('keeps local edits to other clips and fields', () => {
    const local = { ...base, effects: base.effects.map((c) => (c.id === 'a' ? { ...c, start: 0.5 } : c)) };
    const remote = {
      ...base,
      grade: 'cinematic',
      effects: [...base.effects.map((c) => (c.id === 'c' ? { ...c, text: 'HELLO' } : c)), clip('d', 'overlay', 20, 21)],
    };
    const r = mergePlans(base, local, remote);
    expect(get(r.plan, 'a').start).toBe(0.5);
    expect(get(r.plan, 'c').text).toBe('HELLO');
    expect(get(r.plan, 'd')).toBeTruthy();
    expect(r.plan.grade).toBe('cinematic');
    expect(r.keptLocal).toBe(true);
    expect(r.conflicts).toBe(0);
  });

  it('field-level: both edit the same clip, different fields -> both survive; same field -> remote wins', () => {
    const local = { ...base, effects: base.effects.map((c) => (c.id === 'c' ? { ...c, start: 7, text: 'MINE' } : c)) };
    const remote = { ...base, effects: base.effects.map((c) => (c.id === 'c' ? { ...c, end: 10, text: 'THEIRS' } : c)) };
    const r = mergePlans(base, local, remote);
    expect(get(r.plan, 'c')).toMatchObject({ start: 7, end: 10, text: 'THEIRS' });
    expect(r.conflicts).toBe(1);
  });

  it('local deletions and additions survive; remote deletions of untouched clips apply', () => {
    const local = { ...base, effects: [base.effects[0], base.effects[2], clip('n', 'overlay', 30, 31)] }; // deleted b, added n
    const remote = { ...base, effects: [base.effects[1], base.effects[2]] }; // deleted a
    const r = mergePlans(base, local, remote);
    expect(r.plan.effects.map((c) => c.id).sort()).toEqual(['c', 'n']);
  });
});

describe('lane layout', () => {
  it('stacks overlapping clips into rows', () => {
    const { rows, rowCount } = packRows([clip('a', 'overlay', 0, 3), clip('b', 'overlay', 1, 2), clip('c', 'overlay', 3, 4), clip('d', 'overlay', 1.5, 5)]);
    expect(rowCount).toBe(3);
    expect(rows.get('a')).toBe(0);
    expect(rows.get('b')).toBe(1);
    expect(rows.get('c')).toBe(0);
    expect(rows.get('d')).toBe(2);
  });

  it('groups by track', () => {
    const lanes = layoutLanes(normalizePlan(fixture, catalog).effects);
    expect(lanes.find((l) => l.track === 'transitions')!.clips).toHaveLength(5);
  });

  it('range queries over hundreds of clips', () => {
    const clips = Array.from({ length: 2000 }, (_, i) => clip(`c${i}`, 'overlay', i * 0.9, i * 0.9 + (i % 7 === 0 ? 30 : 1.5)));
    const ix = buildRangeIndex(clips);
    const got = queryRange(ix, 100, 110).map((c) => c.id).sort();
    const want = clips.filter((c) => c.end > 100 && c.start < 110).map((c) => c.id).sort();
    expect(got).toEqual(want);
  });
});
