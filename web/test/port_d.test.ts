import { describe, expect, it } from 'vitest';
import '../src/preview/fx';
import { EFFECTS } from '../src/preview/frame';

// group D of the live ports: card effects drawn by the compositor instead of engine stills
const GROUP_D = ['orbit', 'carousel-spin', 'lineup', 'phone-fan', 'shortcut-rain', 'broll-split', 'scribble', 'check-pills', 'profile-wall'];

describe('live ports: card effects', () => {
  it('registers every ported card effect', () => {
    for (const n of GROUP_D) expect(EFFECTS.has(n), n).toBe(true);
  });
  it('draws frames of the cut, grabs and media files; folders stay with the engine', () => {
    const orbit = EFFECTS.get('orbit')!;
    expect(orbit.supports!({})).toBe(true);
    expect(orbit.supports!({ images: '@7.6|@12.4|clip.mp4@2|photo.png' })).toBe(true);
    expect(orbit.supports!({ images: 'C:/some/folder' })).toBe(false);
  });
});
