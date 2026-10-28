import { describe, expect, it } from 'vitest';
import { thumbPhrase } from '../src/preview/thumbs';

describe('thumbPhrase (title cards in the Styles panel)', () => {
  it('keeps the whole first line, balanced on two lines', () => {
    expect(thumbPhrase('More bid invites|than one estimator can handle')).toBe('More bid|invites');
  });
  it('keeps short titles on one line', () => {
    expect(thumbPhrase('Big idea')).toBe('Big idea');
  });
  it('cuts long lines to a short phrase at a word boundary', () => {
    const p = thumbPhrase('Every estimator on the team gets more bids out the door');
    expect(p.replace('|', ' ').length).toBeLessThanOrEqual(24);
    expect('Every estimator on the team gets more bids out the door'.startsWith(p.replace('|', ' '))).toBe(true);
    expect(p.split('|')).toHaveLength(2);
  });
  it('skips empty lines and keeps a single long word', () => {
    expect(thumbPhrase('| |Supercalifragilisticexpialidocious')).toBe('Supercalifragilisticexpialidocious');
  });
});
