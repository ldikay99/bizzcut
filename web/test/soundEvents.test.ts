import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Plan } from '../src/api/types';
import { moment, numKey, sameEvents, soundEvents, soundKey, type SoundEvent } from '../src/preview/audio/events';

// written by the engine: tools/sound_events_fixture.py (every mapping, overrides, rows, beds, placements, risers,
// and the scratch copies of real projects reduced to their sound keys)
const FIXTURE = JSON.parse(readFileSync(path.join(__dirname, 'fixtures', 'sound_events.json'), 'utf8')) as { name: string; plan: Plan; events: SoundEvent[] }[];

describe('sound design events (port of studio/sfx.py events + render.sound_parts)', () => {
  for (const f of FIXTURE) {
    it(`matches the engine: ${f.name}`, () => {
      const got = soundEvents(f.plan);
      expect(got.map((e) => [e[1], soundKey(e[1], e[2])])).toEqual(f.events.map((e) => [e[1], soundKey(e[1], e[2])]));
      got.forEach((e, i) => {
        expect(e[0]).toBeCloseTo(f.events[i]![0], 6);
        expect(e[3]).toBeCloseTo(f.events[i]![3], 6);
        expect(e[2].seed ?? null).toEqual(f.events[i]![2].seed ?? null);
      });
      expect(sameEvents(got, f.events)).toBe(true);
    });
  }

  it('covers every engine mapping in the fixture', () => {
    const names = new Set(FIXTURE.flatMap((f) => f.events.map((e) => e[1])));
    for (const s of ['whoosh', 'zoom_in', 'zoom_through', 'spin_zoom', 'zoom_out', 'crash_zoom', 'swish', 'thump', 'riser', 'impact', 'pop', 'ding', 'bubble', 'sweep', 'tick', 'sub_drop', 'swoosh_up', 'reverse_cymbal', 'glitch', 'shutter', 'notify', 'typing'])
      expect(names.has(s), s).toBe(true);
  });

  it('formats numbers and sound keys like the engine (studio/soundtrack.py sound_key)', () => {
    expect(numKey(900)).toBe('900');
    expect(numKey(0.42)).toBe('0.42');
    expect(numKey(-0.00001)).toBe('0');
    expect(soundKey('pop', { f0: 900, f1: 320, seed: 2 })).toBe('pop|f0=900|f1=320');
    expect(soundKey('whoosh', { pan: [-0.7, 0.7], dur: 0.4 })).toBe('whoosh|dur=0.4|pan=-0.7,0.7');
  });

  it('places swells on their key moment', () => {
    expect(moment('zoom_in')).toBeCloseTo(0.6 * 0.78, 9);
    expect(moment('whoosh', { dur: 0.6 })).toBeCloseTo(0.36, 9);
    expect(moment('pop')).toBe(0);
  });

  it('moving a clip moves its sound, a picture-only edit does not', () => {
    const plan: Plan = { version: 2, effects: [{ id: 'a', fx: 'whip', start: 4, end: 4.3, at: 4.15, track: 'transitions' } as never, { id: 'b', fx: 'text', start: 1, end: 2, track: 'text', text: 'x' } as never] };
    const a = soundEvents(plan);
    const moved = soundEvents({ ...plan, effects: [{ ...plan.effects[0]!, start: 5, end: 5.3, at: 5.15 } as never, plan.effects[1]!] });
    const recoloured = soundEvents({ ...plan, effects: [plan.effects[0]!, { ...plan.effects[1]!, color: '#f00' } as never] });
    expect(sameEvents(a, moved)).toBe(false);
    expect(moved[0]![0] - a[0]![0]).toBeCloseTo(1, 9);
    expect(sameEvents(a, recoloured)).toBe(true);
  });
});
