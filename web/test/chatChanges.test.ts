import { describe, expect, it } from 'vitest';
import { changeLines } from '../src/components/chat/ChatPanel';

describe('chat change lines', () => {
  it('groups an edit summary by action and effect, with the start times', () => {
    expect(changeLines('removed lean-in; removed lean-in; added callout 2.77-5.27 s; added callout 11.37-13.87 s')).toEqual([
      { verb: 'removed', fx: 'lean-in', times: [], count: 2 },
      { verb: 'added', fx: 'callout', times: [2.77, 11.37], count: 2 },
    ]);
  });
  it('gives up on a summary in another form (shown as written)', () => {
    expect(changeLines('corrected caption words')).toBeNull();
    expect(changeLines('')).toBeNull();
  });
});
