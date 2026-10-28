import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, createHistory, current, jumpTo, push, redo, seal, undo } from '../src/model/history';

describe('history', () => {
  it('push / undo / redo', () => {
    let h = createHistory('a', 'Open', 0);
    h = push(h, 'b', 'B', { now: 1 });
    h = push(h, 'c', 'C', { now: 2 });
    expect(current(h)).toBe('c');
    h = undo(h);
    expect(current(h)).toBe('b');
    h = undo(h);
    expect(current(h)).toBe('a');
    expect(canUndo(h)).toBe(false);
    h = redo(h);
    expect(current(h)).toBe('b');
    expect(canRedo(h)).toBe(true);
  });

  it('a new edit after undo drops the redo branch', () => {
    let h = createHistory('a', 'Open', 0);
    h = push(h, 'b', 'B', { now: 1 });
    h = undo(h);
    h = push(h, 'x', 'X', { now: 2 });
    expect(h.entries.map((e) => e.doc)).toEqual(['a', 'x']);
    expect(canRedo(h)).toBe(false);
  });

  it('coalesces a drag into one entry and keeps the state before it', () => {
    let h = createHistory('p0', 'Open', 0);
    for (let i = 1; i <= 20; i++) h = push(h, `p${i}`, 'Move clip', { coalesce: 'drag-1', now: i * 16 });
    expect(h.entries).toHaveLength(2);
    expect(current(h)).toBe('p20');
    h = undo(h);
    expect(current(h)).toBe('p0');
  });

  it('coalescing stops at seal (end of gesture), at another key, or after the time window', () => {
    let h = createHistory('a', 'Open', 0);
    h = push(h, 'b', 'Slider', { coalesce: 'k', now: 10 });
    h = push(h, 'c', 'Slider', { coalesce: 'k', now: 20 });
    h = seal(h);
    h = push(h, 'd', 'Slider', { coalesce: 'k', now: 30 });
    expect(h.entries.map((e) => e.doc)).toEqual(['a', 'c', 'd']);
    h = push(h, 'e', 'Other', { coalesce: 'j', now: 40 });
    expect(h.entries).toHaveLength(4);
    h = push(h, 'f', 'Other', { coalesce: 'j', now: 40 + 5000 });
    expect(h.entries).toHaveLength(5);
  });

  it('never coalesces into the initial entry and ignores no-op pushes', () => {
    let h = createHistory('a', 'Open', 0);
    h = push(h, 'a', 'noop', { now: 1 });
    expect(h.entries).toHaveLength(1);
    h = push(h, 'b', 'x', { coalesce: 'k', now: 2 });
    expect(h.entries).toHaveLength(2);
  });

  it('undo does not let a later push coalesce into a past entry', () => {
    let h = createHistory('a', 'Open', 0);
    h = push(h, 'b', 'drag', { coalesce: 'k', now: 1 });
    h = push(h, 'c', 'drag2', { coalesce: 'k2', now: 2 });
    h = undo(h);
    h = push(h, 'd', 'drag', { coalesce: 'k', now: 3 });
    expect(h.entries.map((e) => e.doc)).toEqual(['a', 'b', 'd']);
  });

  it('caps the number of entries', () => {
    let h = createHistory(0, 'Open', 0);
    for (let i = 1; i <= 50; i++) h = push(h, i, `e${i}`, { now: i, limit: 10 });
    expect(h.entries).toHaveLength(10);
    expect(current(h)).toBe(50);
    expect(h.index).toBe(9);
  });

  it('jumpTo', () => {
    let h = createHistory('a', 'Open', 0);
    h = push(h, 'b', 'B', { now: 1 });
    h = push(h, 'c', 'C', { now: 2 });
    h = jumpTo(h, 0);
    expect(current(h)).toBe('a');
    h = jumpTo(h, 2);
    expect(current(h)).toBe('c');
  });
});
