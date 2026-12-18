// Each editor tab works on its own version: its calls name it (X-Reel-Version), events of other versions do not
// touch its plan, and the server's list is shown with this tab's version as the current one.
import { afterEach, describe, expect, it } from 'vitest';
import { asVersionList } from '../src/api/http';
import { setTabVersion, tabVersion, versionHeader } from '../src/api/tabVersion';
import { eventIsForVersion, forTab } from '../src/state/sync';

afterEach(() => setTabVersion(null, null));

describe('the tab version', () => {
  it('goes with the calls about its project only', () => {
    expect(versionHeader('/api/projects/laura_02/plan')).toEqual({});
    setTabVersion('laura_02', 'b');
    expect(tabVersion('laura_02')).toBe('b');
    expect(tabVersion('other')).toBeNull();
    expect(versionHeader('/api/projects/laura_02/plan')).toEqual({ 'X-Reel-Version': 'b' });
    expect(versionHeader('http://host:5341/api/projects/laura_02')).toEqual({ 'X-Reel-Version': 'b' });
    expect(versionHeader('/api/projects/laura_02?x=1')).toEqual({ 'X-Reel-Version': 'b' });
    expect(versionHeader('/api/projects/laura_02/soundtrack')).toEqual({ 'X-Reel-Version': 'b' });
    // another project, or one whose id only starts the same
    expect(versionHeader('/api/projects/laura_020/plan')).toEqual({});
    expect(versionHeader('/api/projects/other/plan')).toEqual({});
    expect(versionHeader('/api/catalog')).toEqual({});
    setTabVersion('laura_02', null);
    expect(versionHeader('/api/projects/laura_02/plan')).toEqual({});
  });
});

describe('versions as the tab sees them', () => {
  const server = asVersionList({ active: 'a', default: 'a', versions: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }] }, true)!;

  it('the server list keeps the default; the tab shows its own version as current', () => {
    expect(server).toMatchObject({ active: 'a', default: 'a' });
    expect(forTab(server, 'c')).toMatchObject({ active: 'c', default: 'a' });
    // an older server (no default field): its active one is the default
    expect(asVersionList({ active: 'b', items: [{ id: 'a' }, { id: 'b' }] }, true)).toMatchObject({ active: 'b', default: 'b' });
    // a version that is gone: the default
    expect(forTab(server, 'z')).toMatchObject({ active: 'a', default: 'a' });
    expect(forTab(null, 'a')).toBeNull();
  });

  it('only events of the tab version change its plan', () => {
    expect(eventIsForVersion({ version: 'b' }, 'b')).toBe(true);
    expect(eventIsForVersion({ version: 'a' }, 'b')).toBe(false);
    // older servers send no version (a single shared one)
    expect(eventIsForVersion({}, 'b')).toBe(true);
    expect(eventIsForVersion({ version: 'a' }, null)).toBe(true);
  });
});
