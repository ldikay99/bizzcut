import { describe, expect, it } from 'vitest';
import type { Plan } from '../src/api/types';
import { soundEvents } from '../src/preview/audio/events';
import { bedDb, bedGains, ByteLru, chunkAt, chunkStarts, ctxTimeOf, curveAt, curvePoints, driftOf, editTimeOf, effectStarts, type StemChunk } from '../src/preview/audio/sync';

const SR = 48000;
const chunks: StemChunk[] = [0, 1, 2, 3].map((i) => ({ file: `c_00${i}.flac`, start: i * 10, frames: i < 3 ? 10 * SR : 4.5 * SR }));

describe('soundtrack sync maths', () => {
  it('maps edit time to the context clock and back, at any rate', () => {
    const a = { ctx: 100, t: 12, rate: 2 };
    expect(ctxTimeOf(14, a)).toBe(101);
    expect(editTimeOf(101, a)).toBe(14);
    expect(driftOf(a, 101, 13.95)).toBeCloseTo(0.05, 9);
  });

  it('finds the chunk under the playhead (and none past the end)', () => {
    expect(chunkAt(chunks, SR, 0)).toBe(0);
    expect(chunkAt(chunks, SR, 9.9999)).toBe(0);
    expect(chunkAt(chunks, SR, 10)).toBe(1);
    expect(chunkAt(chunks, SR, 34.4)).toBe(3);
    expect(chunkAt(chunks, SR, 34.6)).toBe(-1);
    expect(chunkAt(chunks, SR, -1)).toBe(-1);
    expect(chunkAt([], SR, 1)).toBe(-1);
  });

  it('starts the playhead chunk at its offset and the next ones gapless, exactly where the previous ends', () => {
    const a = { ctx: 5, t: 7.5, rate: 1 };
    const s = chunkStarts(chunks, SR, a, 7.5, 21);
    expect(s.map((x) => x.index)).toEqual([0, 1, 2]);
    expect(s[0]).toEqual({ index: 0, when: 5, offset: 7.5 });
    // chunk 0 plays 2.5 s from offset 7.5: chunk 1 must start at 5 + 2.5 on the context clock
    expect(s[1]!.when).toBeCloseTo(7.5, 12);
    expect(s[1]!.offset).toBe(0);
    expect(s[2]!.when - s[1]!.when).toBeCloseTo(10, 12);
    // at 2x the context runs through them twice as fast
    const f = chunkStarts(chunks, SR, { ctx: 0, t: 0, rate: 2 }, 0, 25);
    expect(f.map((x) => x.when)).toEqual([0, 5, 10]);
    // a loop back to the start begins again at chunk 0
    expect(chunkStarts(chunks, SR, { ctx: 50, t: 0, rate: 1 }, 0, 2)[0]).toEqual({ index: 0, when: 50, offset: 0 });
  });

  it('starts sound effects that are due, and the tail of one already sounding', () => {
    const ev = soundEvents({ version: 2, effects: [{ id: 'a', fx: 'flash', start: 3, end: 3.4, at: 3.2, track: 'transitions' } as never] });
    // riser at 2.4 (0.8 s), impact at 3.2
    const a = { ctx: 10, t: 2.6, rate: 1 };
    const s = effectStarts(ev, (e) => (e[1] === 'riser' ? 0.8 : 1.4), a, 2.6, 4);
    expect(s.map((x) => x.event[1])).toEqual(['riser', 'impact']);
    expect(s[0]!.offset).toBeCloseTo(0.2, 9);
    expect(s[0]!.when).toBe(10);
    expect(s[1]!.when).toBeCloseTo(10.6, 9);
    expect(effectStarts(ev, () => 0.5, a, 4, 6)).toEqual([]);
  });

  it('turns the voice gain curve into ramp points at the window centres', () => {
    const curve = [0, -6, 6, 0];
    const p = curvePoints(curve, 100, { ctx: 1, t: 0, rate: 1 }, 0, 0.04);
    expect(p.map((x) => x[0])).toEqual([1.005, 1.015, 1.025, 1.035]);
    expect(p[1]![1]).toBeCloseTo(10 ** (-6 / 20), 9);
    expect(curveAt(curve, 100, 0.01)).toBeCloseTo(-3, 9);
    expect(curveAt(curve, 100, 0)).toBe(0);
    expect(curveAt(curve, 100, 9)).toBe(0);
    expect(curveAt([], 100, 1)).toBe(0);
  });
});

describe('beds: mute / volume heard at once, relative to the stem', () => {
  const plan = (tracks: Record<string, unknown>): Plan => ({ version: 2, effects: [], tracks } as never);
  const man = { beds: { voice: 0, music: 0, sfx: -6 }, voice_muted: false, has_music: true };

  it('reads the engine bed rules (mute wins, gain in dB)', () => {
    expect(bedDb(plan({ music: { mute: true, gain_db: 3 } }), 'music')).toBeNull();
    expect(bedDb(plan({ music: { gain_db: -3 } }), 'music')).toBe(-3);
    expect(bedDb(plan({ voice: { mute: 'yes' } }), 'voice')).toBeNull();
    expect(bedDb(plan({}), 'sfx')).toBe(0);
  });

  it('same beds as the stem: unity; changed: the difference; muted: silent', () => {
    expect(bedGains(plan({ sfx: { gain_db: -6 } }), man)).toEqual({ voice: 1, bed: 1, fx: 1 });
    const g = bedGains(plan({ music: { gain_db: -6 }, sfx: { gain_db: 0 }, voice: { mute: true } }), man);
    expect(g.voice).toBe(0);
    expect(g.bed).toBeCloseTo(10 ** (-6 / 20), 9);
    expect(g.fx).toBeCloseTo(10 ** (6 / 20), 9);
    expect(bedGains(plan({ music: { mute: true } }), man).bed).toBe(0);
    // the stem was made with the voice muted: unmuting gives it back at once (unity until the new stem)
    expect(bedGains(plan({}), { ...man, voice_muted: true, beds: { voice: null, music: 0, sfx: 0 } }).voice).toBe(1);
  });

  it('rows: a muted, hidden or not-soloed row loses its sound effects; solo keeps only its rows', () => {
    const effects = [
      { id: 'a', fx: 'whip', start: 1, end: 1.3, at: 1.15, track: 'transitions' },
      { id: 'b', fx: 'kinetic', start: 2, end: 3, times: '2.5', track: 'text' },
      { id: 'c', fx: 'punch-in', start: 4, end: 5, track: 'camera' },
    ] as never[];
    const names = (tracks: Record<string, unknown>) => soundEvents({ version: 2, effects, tracks } as never).map((e) => e[1]);
    expect(names({})).toEqual(['whoosh', 'thump', 'thump']);
    expect(names({ transitions: { mute: true } })).toEqual(['thump', 'thump']);
    expect(names({ camera: { hidden: true } })).toEqual(['whoosh', 'thump']);
    expect(names({ text: { solo: true } })).toEqual(['thump']);
    expect(names({ text: { solo: true }, transitions: { solo: true } })).toEqual(['whoosh', 'thump']);
    expect(names({ sfx: { mute: true } })).toEqual([]);
    expect(soundEvents({ version: 2, effects: [{ ...(effects[0] as object), sfx: 'off' }] } as never)).toEqual([]);
    expect(soundEvents({ version: 2, sfx: false, effects } as never)).toEqual([]);
  });
});

describe('bounded caches', () => {
  it('evicts the least recently used past the byte budget, never what must stay', () => {
    const c = new ByteLru<number>(100);
    c.set('a', 1, 40);
    c.set('b', 2, 40);
    c.get('a');
    c.set('c', 3, 40);
    expect(c.has('a')).toBe(true);
    expect(c.has('b')).toBe(false);
    c.set('d', 4, 40, (k) => k === 'a');
    expect(c.has('a')).toBe(true);
    expect(c.has('c')).toBe(false);
    expect(c.bytes).toBe(80);
  });
});
