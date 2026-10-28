import { describe, expect, it } from 'vitest';
import { joinLines, parseMedia, serializeMedia, splitLines } from '../src/model/media';

describe('media params', () => {
  it('parses frames, clips and paths', () => {
    const items = parseMedia('@7.6|clip.mp4@3|C:/refs/folder|@12');
    expect(items.map((i) => i.kind)).toEqual(['frame', 'clip', 'path', 'frame']);
    expect(items[1]).toMatchObject({ src: 'clip.mp4', t: 3 });
    expect(serializeMedia(items)).toBe('@7.6|clip.mp4@3|C:/refs/folder|@12');
    expect(parseMedia('')).toEqual([]);
  });

  it('line lists', () => {
    expect(splitLines('a|b||c')).toEqual(['a', 'b', '', 'c']);
    expect(splitLines('')).toEqual([]);
    expect(joinLines(['x', 'y|z'])).toBe('x|y/z');
  });
});
