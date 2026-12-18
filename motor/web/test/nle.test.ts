import { describe, expect, it } from 'vitest';
import type { Edl, Plan } from '../src/api/types';
import { deletePieces, edlDuration, layoutEdl, movePiece, rippleThrough, setPieceAudio, splitPiece, timeMap, trimPiece } from '../src/model/edl';
import { clipOpacity, copyKeys, getKeys, keyValue, moveKey, pasteKeys, rebaseKeys, removeKey, setEase, setKey } from '../src/model/keyframes';
import { setTrackFlags, trackStates } from '../src/model/trackState';
import { trimClip, splitClips } from '../src/model/ops';
import { catalog, clip, ctx, get, plan } from './helpers';

describe('keyframes (mirror the engine)', () => {
  const c = clip('k', 'overlay', 2, 6);

  it('interpolates with the ease of the segment that leaves a key', () => {
    let x = setKey(c, 'size', 0, 0);
    x = setKey(x, 'size', 2, 1, 'linear');
    expect(keyValue(getKeys(x, 'size'), 1)).toBeCloseTo(0.5);
    x = setEase(x, 'size', 0, 'in');
    expect(keyValue(getKeys(x, 'size'), 1)).toBeCloseTo(0.25);
    x = setEase(x, 'size', 0, 'out');
    expect(keyValue(getKeys(x, 'size'), 1)).toBeCloseTo(0.75);
    x = setEase(x, 'size', 0, 'hold');
    expect(keyValue(getKeys(x, 'size'), 1.9)).toBe(0);
    expect(keyValue(getKeys(x, 'size'), 5)).toBe(1); // after the last key
    expect(keyValue(getKeys(x, 'size'), -1)).toBe(0); // before the first
  });

  it('text values switch at keys', () => {
    const x = setKey(setKey(c, 'text', 0, 'ONE'), 'text', 1, 'TWO');
    expect(keyValue(getKeys(x, 'text'), 0.5)).toBe('ONE');
    expect(keyValue(getKeys(x, 'text'), 1.2)).toBe('TWO');
  });

  it('set replaces the key at the same time; move / remove; empty keyframes disappear', () => {
    let x = setKey(c, 'opacity', 1, 0.2, 'inout');
    x = setKey(x, 'opacity', 1, 0.7);
    expect(getKeys(x, 'opacity')).toEqual([[1, 0.7, 'inout']]);
    x = moveKey(x, 'opacity', 1, 1.5);
    expect(getKeys(x, 'opacity')[0][0]).toBe(1.5);
    x = removeKey(x, 'opacity', 1.5);
    expect('keyframes' in x).toBe(false);
  });

  it('copy / paste keeps spacing', () => {
    const x = setKey(setKey(c, 'size', 0.5, 1), 'size', 1.5, 2);
    const y = pasteKeys(clip('o', 'overlay', 0, 9), copyKeys(x, ['size']), 3);
    expect(getKeys(y, 'size').map((k) => k[0])).toEqual([3, 4]);
  });

  it('opacity x fades', () => {
    const x = { ...c, opacity: 0.8, fade_in: 1, fade_out: 1 };
    expect(clipOpacity(x, 0.5)).toBeCloseTo(0.4);
    expect(clipOpacity(x, 2)).toBeCloseTo(0.8);
    expect(clipOpacity(x, 3.75)).toBeCloseTo(0.2);
  });

  it('trimming the start keeps keys where they were in absolute time', () => {
    const x = setKey(setKey(c, 'size', 0, 0), 'size', 2, 1); // keys at absolute 2 s and 4 s
    const t = trimClip(plan(x), 'k', 'start', 3, ctx); // start 2 -> 3
    const keys = getKeys(get(t, 'k'), 'size');
    expect(keys[0][0]).toBe(0);
    expect(keys[0][1]).toBeCloseTo(0.5); // the value the curve had at 3 s
    expect(keys[1][0]).toBe(1); // still at absolute 4 s
    const r = rebaseKeys(x, 0);
    expect(r).toBe(x);
  });

  it('split: the right part starts with the curve value at the cut', () => {
    const x = setKey(setKey(c, 'size', 0, 0), 'size', 4, 1);
    const s = splitClips(plan(x), ['k'], 4, ctx);
    const right = get(s.plan, s.ids[0]);
    expect(getKeys(right, 'size')[0]).toEqual([0, 0.5, 'linear']);
  });
});

describe('lane switches (engine rules)', () => {
  it('mute / hide / solo decide visibility; empty entries are dropped', () => {
    let p: Plan = { version: 2, effects: [] };
    p = setTrackFlags(p, 'text', { solo: true });
    let st = trackStates(p);
    expect(st.text.visible).toBe(true);
    expect(st.overlay.visible).toBe(false);
    p = setTrackFlags(p, 'text', { solo: false, hidden: true });
    st = trackStates(p);
    expect(st.overlay.visible).toBe(true);
    expect(st.text.visible).toBe(false);
    p = setTrackFlags(p, 'text', { hidden: false });
    expect(p.tracks).toBeUndefined();
    p = setTrackFlags(p, 'music', { gain_db: -6 });
    expect(trackStates(p).music.gainDb).toBe(-6);
  });
});

describe('EDL pieces', () => {
  const edl: Edl = { fps: 30, segments: [{ start: 0, end: 6.8 }, { start: 7.2333, end: 12 }, { start: 12.5, end: 17.6667 }] };

  it('lays out like the engine (whole frames)', () => {
    const p = layoutEdl(edl);
    expect(p.map((x) => [x.outStart, x.outEnd])).toEqual([
      [0, 6.8],
      [6.8, 11.5667],
      [11.5667, 16.7333],
    ]);
    expect(edlDuration(edl)).toBe(16.7333);
  });

  it('trim, split, delete, move, audio settings', () => {
    expect(trimPiece(edl, 0, 'end', -1, 40).edl.segments[0].end).toBe(5.8);
    expect(trimPiece(edl, 0, 'start', -5, 40).edl.segments[0].start).toBe(0); // clamped to the source
    const sp = splitPiece(edl, 1, 9);
    expect(sp.edl.segments.length).toBe(4);
    expect(sp.lineage).toEqual([0, 1, 1, 2]);
    expect(deletePieces(edl, [1]).lineage).toEqual([0, 2]);
    expect(movePiece(edl, 2, 0).lineage).toEqual([2, 0, 1]);
    const a = setPieceAudio(edl, 0, { audio_offset: 0.12, gain_db: -3, mute_audio: false });
    expect(a.edl.segments[0]).toEqual({ start: 0, end: 6.8, audio_offset: 0.12, gain_db: -3 });
    expect(setPieceAudio(a.edl, 0, { audio_offset: 0, gain_db: 0 }).edl.segments[0]).toEqual({ start: 0, end: 6.8 });
  });

  it('remaps edit time through a trim (later content shifts, removed moments snap to the cut)', () => {
    const ch = trimPiece(edl, 0, 'end', -1, 40); // piece 0 loses its last second
    const m = timeMap(edl, ch);
    expect(m(3).t).toBe(3);
    expect(m(6.3)).toEqual({ t: 5.8, removed: true });
    expect(m(8).t).toBeCloseTo(7, 4);
  });

  it('ripples effects and words; clips on locked lanes stay; effects on deleted footage are kept', () => {
    const p = plan(
      clip('a', 'overlay', 1, 2),
      clip('b', 'text', 8, 9, { fx: 'kinetic', times: '8.2|8.6' }),
      clip('w', 'transitions', 11.46, 11.67, { fx: 'whip', at: '11.5667' }),
      clip('l', 'camera', 8, 9),
      clip('gone', 'overlay', 7.5, 8.5),
    );
    const words = [{ w: 'keep', s: 1, e: 1.3 }, { w: 'cut', s: 7.6, e: 8.0 }, { w: 'later', s: 12, e: 12.4 }];
    const ch = deletePieces(edl, [1]); // remove 6.8 - 11.5667 (4.7667 s)
    const r = rippleThrough(p, words, edl, ch, { catalog, lockedLanes: new Set(['camera']) });
    expect(get(r.plan, 'a')).toMatchObject({ start: 1, end: 2 });
    expect(get(r.plan, 'l')).toMatchObject({ start: 8, end: 9 }); // locked lane
    expect(get(r.plan, 'gone').start).toBe(6.8); // moved to the cut, duration kept
    expect(get(r.plan, 'gone').end).toBe(7.8);
    expect(r.orphaned).toContain('gone');
    expect(r.words.map((w) => w.w)).toEqual(['keep', 'later']);
    expect(r.words[1].s).toBeCloseTo(12 - 4.7667, 3);
    // a transition on the second cut moves with the content after it
    expect(Number(get(r.plan, 'w').at)).toBeCloseTo(6.8, 3);
  });

  it('reorder: content follows its piece', () => {
    const ch = movePiece(edl, 0, 2); // first piece goes last
    const m = timeMap(edl, ch);
    expect(m(1).t).toBeCloseTo(4.7667 + 5.1667 + 1, 3);
    expect(m(7).t).toBeCloseTo(0.2, 3);
  });
});
