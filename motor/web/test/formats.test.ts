import { describe, expect, it } from 'vitest';
import { acceptAttr, isProjectSource } from '../src/lib/formats';
import { assetKind, isVideo } from '../src/lib/uploads';

describe('the file picker and the drop filter accept every format', () => {
  it('any video container, GIF and audio start a project - whatever type the browser reports', () => {
    for (const [name, type] of [
      ['clip.MTS', 'video/vnd.dlna.mpeg-tts'], ['clip.m2ts', ''], ['clip.mkv', ''], ['clip.wmv', 'video/x-ms-wmv'], ['clip.3gp', 'video/3gpp'],
      ['clip.flv', ''], ['clip.ts', 'video/mp2t'], ['anim.gif', 'image/gif'], ['IMG_1234.MOV', 'video/quicktime'], ['voice.mp3', 'audio/mpeg'],
      ['memo.m4a', 'audio/x-m4a'], ['take.wav', ''], ['take.opus', ''], ['take.flac', 'audio/flac'],
    ]) expect(isVideo({ name, type }), name).toBe(true);
    for (const name of ['notes.txt', 'photo.jpg', 'grade.cube', 'font.ttf']) expect(isVideo({ name, type: '' }), name).toBe(false);
    expect(isProjectSource({ name: 'no-extension', type: 'video/mp4' })).toBe(true);
  });

  it('the input accept list names the extensions (Windows dialogs filter by extension)', () => {
    const a = acceptAttr('project').split(',');
    for (const e of ['video/*', 'audio/*', '.mts', '.m2ts', '.mkv', '.gif', '.mp3', '.opus']) expect(a, e).toContain(e);
  });

  it('asset kinds come from the extension first', () => {
    expect(assetKind({ name: 'a.mts', type: '' })).toBe('video');
    expect(assetKind({ name: 'a.gif', type: 'image/gif' })).toBe('image');
    expect(assetKind({ name: 'a.opus', type: '' })).toBe('audio');
    expect(assetKind({ name: 'a.cube', type: '' })).toBe('lut');
  });
});
