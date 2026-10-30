import { describe, expect, it } from 'vitest';
import { Slots } from '../src/lib/slots';

/** a task that finishes when told to */
function gate() {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('Slots', () => {
  it('runs at most `size` at once, the "now" lane before the "later" one, and promotes a waiting background task', async () => {
    const s = new Slots(2);
    const order: string[] = [];
    const gates = new Map<string, ReturnType<typeof gate>>();
    const start = (key: string, lane: 'now' | 'later') => {
      const g = gate();
      gates.set(key, g);
      return s.run(key, lane, async () => {
        order.push(key);
        await g.p;
        return key;
      });
    };
    const all = [start('a', 'later'), start('b', 'later'), start('c', 'later'), start('d', 'later'), start('e', 'now')];
    await tick();
    expect(order).toEqual(['a', 'b']);
    expect(s.counts).toEqual({ active: 2, now: 1, later: 2 });
    s.promote('d');
    gates.get('a')!.open();
    await tick();
    gates.get('b')!.open();
    await tick();
    // e and d went ahead of c
    expect(order).toEqual(['a', 'b', 'e', 'd']);
    gates.get('e')!.open();
    await tick();
    expect(order).toEqual(['a', 'b', 'e', 'd', 'c']);
    gates.get('d')!.open();
    gates.get('c')!.open();
    expect(await Promise.all(all)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(s.counts).toEqual({ active: 0, now: 0, later: 0 });
  });

  it('frees the slot when the task fails', async () => {
    const s = new Slots(1);
    await expect(s.run('x', 'now', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(await s.run('y', 'now', async () => 1)).toBe(1);
    expect(s.counts.active).toBe(0);
  });
});
