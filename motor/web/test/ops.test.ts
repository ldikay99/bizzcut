import { describe, expect, it } from 'vitest';
import {
  addClip, applyClips, copyClips, deleteClips, duplicateClips, fitInLane, freeGaps, moveClips, pasteClips, setEnabled, splitClips, trimClip,
} from '../src/model/ops';
import { clip, ctx, get, plan } from './helpers';

describe('trim', () => {
  const p = plan(clip('a', 'camera', 2, 4), clip('b', 'camera', 6, 8), clip('o', 'overlay', 0, 3));

  it('moves one edge, quantised to frames', () => {
    const q = trimClip(p, 'a', 'end', 4.51, ctx);
    expect(get(q, 'a')).toMatchObject({ start: 2, end: 4.5 });
    const q2 = trimClip(p, 'a', 'start', 1.03, ctx);
    expect(get(q2, 'a').start).toBe(1.0333);
  });

  it('keeps at least one frame', () => {
    const q = trimClip(p, 'a', 'end', 1, ctx);
    expect(get(q, 'a').end).toBeCloseTo(2 + 1 / 30, 3);
    const q2 = trimClip(p, 'a', 'start', 9, ctx);
    expect(get(q2, 'a').start).toBeCloseTo(4 - 1 / 30, 3);
  });

  it('stops at neighbours in exclusive lanes', () => {
    expect(get(trimClip(p, 'a', 'end', 7, ctx), 'a').end).toBe(6);
    expect(get(trimClip(p, 'b', 'start', 3, ctx), 'b').start).toBe(4);
  });

  it('allows overlap in stacking lanes and clamps to the timeline', () => {
    const q = trimClip(p, 'o', 'end', 70, ctx);
    expect(get(q, 'o').end).toBe(60);
    expect(get(trimClip(p, 'o', 'start', -3, ctx), 'o').start).toBe(0);
  });

  it('returns the same plan when nothing changes', () => {
    expect(trimClip(p, 'a', 'end', 4, ctx)).toBe(p);
  });
});

describe('move + collisions', () => {
  const p = plan(
    clip('a', 'camera', 2, 4),
    clip('b', 'camera', 6, 8),
    clip('c', 'camera', 8.5, 9.5),
    clip('o', 'overlay', 1, 3),
    clip('t', 'text', 1, 2, { fx: 'kinetic' }),
  );

  it('gaps', () => {
    expect(freeGaps([clip('x', 'camera', 2, 4), clip('y', 'camera', 3, 5)], 0, 10)).toEqual([[0, 2], [5, 10]]);
    expect(fitInLane([clip('x', 'camera', 2, 4)], 3, 1, 0, 10)).toBe(4);
    expect(fitInLane([clip('x', 'camera', 2, 4)], 2.2, 1, 0, 10)).toBe(1);
    expect(fitInLane([clip('x', 'camera', 0, 10)], 2, 1, 0, 10)).toBeNull();
  });

  it('moves freely in stacking lanes (overlap allowed)', () => {
    const r = moveClips(p, ['o'], 0.5, ctx);
    expect(get(r.plan, 'o')).toMatchObject({ start: 1.5, end: 3.5 });
    expect(get(r.plan, 'a')).toBe(get(p, 'a')); // untouched clips keep identity
  });

  it('a single clip jumps to the nearest gap that fits in exclusive lanes', () => {
    // a [2,4] moved +3.5 -> [5.5,7.5] collides with b [6,8] -> nearest fit is [4,6]
    const r = moveClips(p, ['a'], 3.5, ctx);
    expect(get(r.plan, 'a')).toMatchObject({ start: 4, end: 6 });
    // gap between b and c is 0.5 s: a (2 s) cannot sit there -> after c
    const r2 = moveClips(p, ['a'], 6.2, ctx);
    expect(get(r2.plan, 'a')).toMatchObject({ start: 9.5, end: 11.5 });
  });

  it('a group is stopped against neighbours', () => {
    const r = moveClips(p, ['b', 'c'], -3, ctx);
    expect(r.delta).toBe(-2);
    expect(get(r.plan, 'b')).toMatchObject({ start: 4, end: 6 });
    expect(get(r.plan, 'c')).toMatchObject({ start: 6.5, end: 7.5 });
  });

  it('stays inside the timeline', () => {
    expect(get(moveClips(p, ['o'], -5, ctx).plan, 'o').start).toBe(0);
    expect(get(moveClips(p, ['o'], 100, ctx).plan, 'o').end).toBe(60);
  });

  it('moves across compatible lanes only', () => {
    const r = moveClips(p, ['o'], 0, ctx, { targetTrack: 'text' });
    expect(get(r.plan, 'o').track).toBe('text');
    const r2 = moveClips(p, ['o'], 0, ctx, { targetTrack: 'camera' });
    expect(get(r2.plan, 'o').track).toBe('overlay');
  });

  it('cross-lane move into a full exclusive lane keeps the lane', () => {
    const q = plan(clip('cap', 'captions', 0, 60), clip('t', 'text', 1, 2, { fx: 'kinetic' }));
    const r = moveClips(q, ['t'], 0, ctx, { targetTrack: 'captions' });
    expect(get(r.plan, 't').track).toBe('text');
  });

  it('shifts absolute time params with the clip', () => {
    const q = plan(
      clip('w', 'transitions', 6.69, 6.91, { fx: 'whip', at: '6.80' }),
      clip('k', 'text', 9.3, 11.5, { fx: 'kinetic', times: '9.39|10.63' }),
    );
    const r = moveClips(q, ['w', 'k'], 1, ctx);
    expect(get(r.plan, 'w').at).toBe('7.8');
    expect(get(r.plan, 'k').times).toBe('10.39|11.63');
  });
});

describe('split / duplicate / delete / enable / clipboard', () => {
  const p = plan(clip('a', 'overlay', 2, 6), clip('b', 'camera', 6, 8));

  it('splits at the playhead', () => {
    const r = splitClips(p, ['a', 'b'], 3, ctx);
    expect(r.ids).toHaveLength(1);
    expect(get(r.plan, 'a')).toMatchObject({ start: 2, end: 3 });
    expect(get(r.plan, r.ids[0])).toMatchObject({ start: 3, end: 6, fx: 'orbit' });
    expect(splitClips(p, ['a'], 2, ctx).plan).toBe(p); // on an edge: nothing
  });

  it('duplicates with new ids', () => {
    const r = duplicateClips(p, ['a']);
    expect(r.plan.effects).toHaveLength(3);
    expect(r.ids[0]).not.toBe('a');
    expect(get(r.plan, r.ids[0]).start).toBe(2);
  });

  it('deletes and toggles', () => {
    expect(deleteClips(p, ['a']).effects.map((c) => c.id)).toEqual(['b']);
    expect(get(setEnabled(p, ['a'], false), 'a').enabled).toBe(false);
  });

  it('pastes relative to the earliest clip; a busy row sends the clip to a new row', () => {
    const cb = copyClips(p, ['a', 'b'])!;
    expect(cb.origin).toBe(2);
    const r = pasteClips(p, cb, 10, ctx);
    expect(r.ids).toHaveLength(2);
    expect(get(r.plan, r.ids[0])).toMatchObject({ start: 10, end: 14 });
    expect(get(r.plan, r.ids[1])).toMatchObject({ start: 14, end: 16 });
    // pasting b over itself keeps its time and lands on a new camera row on top (like an NLE)
    const r2 = pasteClips(p, copyClips(p, ['b'])!, 6.5, ctx);
    expect(get(r2.plan, r2.ids[0])).toMatchObject({ start: 6.5, end: 8.5, track: 'camera-2' });
    expect(r2.plan.tracks?.['camera-2']).toMatchObject({ kind: 'camera', name: 'Camera 2', order: 1 });
    // transitions have one row: a busy one still finds room in time
    const q = plan(clip('t', 'transitions', 6, 6.3));
    const r3 = pasteClips(q, copyClips(q, ['t'])!, 6.1, ctx);
    expect(get(r3.plan, r3.ids[0])).toMatchObject({ track: 'transitions', start: 6.3 });
  });

  it('adds a clip with the catalog default duration and lane', () => {
    const r = addClip(p, 'whip', 5, ctx);
    expect(get(r.plan, r.id!)).toMatchObject({ track: 'transitions', start: 5, end: 5.22 });
  });
});

describe('gestures vs concurrent external changes', () => {
  it('a drag computed from an old snapshot keeps clips added or changed meanwhile', () => {
    const origin = plan(clip('a', 'overlay', 0, 2), clip('b', 'overlay', 5, 6));
    const moved = moveClips(origin, ['a'], 1, ctx).plan;
    // meanwhile the AI added c and changed b
    const current = plan(clip('a', 'overlay', 0, 2), clip('b', 'overlay', 5, 6, { text: 'AI' }), clip('c', 'text', 9, 10, { fx: 'kinetic' }));
    const out = applyClips(current, moved, ['a']);
    expect(get(out, 'a').start).toBe(1);
    expect(get(out, 'b').text).toBe('AI');
    expect(get(out, 'c')).toBeTruthy();
  });

  it('adds gesture-created clips, does not resurrect deleted ones', () => {
    const origin = plan(clip('a', 'overlay', 0, 2), clip('d', 'overlay', 3, 4));
    const dup = duplicateClips(origin, ['a']);
    const moved = moveClips(dup.plan, dup.ids, 3, ctx).plan;
    const current = plan(clip('a', 'overlay', 0, 2)); // d was deleted meanwhile
    const out = applyClips(current, moved, [...dup.ids, 'd'], dup.ids);
    expect(out.effects.map((c) => c.id)).toEqual(['a', dup.ids[0]]);
  });
});
