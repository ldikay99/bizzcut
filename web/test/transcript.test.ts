import { describe, expect, it } from 'vitest';
import { grownTranscript } from '../src/state/sync';

describe('a transcript that fills in while the project is edited', () => {
  const w = (t: string, s: number) => ({ w: t, s, e: s + 0.4 });
  const old = [w('hola', 0), w('a', 1)];
  const remote = [w('hola', 0), w('a', 1), w('todos', 2), w('hoy', 3)];

  it('snapshots that still had the server words take the longer list', () => {
    expect(grownTranscript(old, old, remote)).toBe(remote);
    expect(grownTranscript([...old], old, remote)).toBe(remote);
  });

  it('words the user corrected stay; only the newer words are added after them', () => {
    const fixed = [w('Hola', 0), w('a', 1)];
    expect(grownTranscript(fixed, old, remote).map((x) => x.w)).toEqual(['Hola', 'a', 'todos', 'hoy']);
    const nothingNew = [w('Hola', 0), w('a', 1), w('todos', 2), w('hoy', 3)];
    expect(grownTranscript(nothingNew, old, remote)).toBe(nothingNew);
  });
});
