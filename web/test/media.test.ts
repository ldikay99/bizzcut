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

  it('mixed lists keep their order and format (engine media_items)', () => {
    const v = '@3.25|C:/Users/me/x.studio/assets/screenshot-1.png|D:/clips/b-roll.mp4@12|logo@2x.png|D:/clips/plain.mov';
    const items = parseMedia(v);
    expect(items.map((i) => i.kind)).toEqual(['frame', 'path', 'clip', 'path', 'path']);
    expect(items[3]).toMatchObject({ path: 'logo@2x.png' });
    expect(serializeMedia(items)).toBe(v);
    // reorder + remove round-trip
    expect(serializeMedia([items[2], items[0]])).toBe('D:/clips/b-roll.mp4@12|@3.25');
    expect(serializeMedia([{ kind: 'frame', t: 1.23456, raw: '' }])).toBe('@1.235');
  });

  it('line lists', () => {
    expect(splitLines('a|b||c')).toEqual(['a', 'b', '', 'c']);
    expect(splitLines('')).toEqual([]);
    expect(joinLines(['x', 'y|z'])).toBe('x|y/z');
  });
});
