import { describe, expect, it } from 'vitest';
import { isNewBuild, mainScript } from '../src/lib/appVersion';

describe('new build check', () => {
  it('reads the main script of the served page', () => {
    expect(mainScript('<script type="module" crossorigin src="/assets/index-BTw25lel.js"></script>')).toBe('assets/index-BTw25lel.js');
    expect(mainScript('<script type="module" src="/src/main.tsx"></script>')).toBeNull();
  });
  it('offers a reload only when both builds are known and differ', () => {
    expect(isNewBuild('assets/index-a.js', 'assets/index-b.js')).toBe(true);
    expect(isNewBuild('assets/index-a.js', 'assets/index-a.js')).toBe(false);
    expect(isNewBuild('assets/index-a.js', null)).toBe(false);
    expect(isNewBuild(null, 'assets/index-b.js')).toBe(false);
  });
});
