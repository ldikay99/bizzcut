import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { planPaths } from '../src/http/preview.js';

describe('files a plan references (preview/file allow-list)', () => {
  it('media lists, clips at a time, and photos inside JSON comments', () => {
    const shot = path.resolve('/pics/shot.png');
    const face = path.resolve('/pics/ana.jpg');
    const plan = {
      effects: [
        { id: 'a', fx: 'orbit', start: 0, end: 2, images: `@3|${path.resolve('/clips/b.mp4')}@2|${path.resolve('/pics/one.png')}` },
        { id: 'b', fx: 'messages', start: 0, end: 2, comments: JSON.stringify([{ name: 'Ana', text: 'hi', avatar: face }, { image: shot }, { image: '@4' }]) },
        { id: 'c', fx: 'comment-box', start: 0, end: 2, comments: '[broken', _label: '/not/a/param' },
      ],
    };
    const got = planPaths(plan);
    expect(got).toContain(path.resolve('/clips/b.mp4'));
    expect(got).toContain(path.resolve('/pics/one.png'));
    expect(got).toContain(shot);
    expect(got).toContain(face);
    expect(got).not.toContain(path.resolve('/not/a/param'));
    expect(planPaths(null)).toEqual([]);
  });
});
