import { describe, expect, it } from 'vitest';
import type { Asset, Clip, Plan, Word } from '../src/api/types';
import { binCount, deriveBin, fileKindOf, fileRefs, filterBin, fmtSec, normPath, usageLine } from '../src/model/bin';
import { catalog, clip, plan } from './helpers';

const BIDFLOW = 'C:/Users/Jonathan Paredes/Documents/OpusVideos/engine-film/out/BidFlow engine - en (vertical).mp4';
const SOURCE = 'C:/Users/Jonathan Paredes/videos/laura_02.mp4';
const asset = (name: string, extra: Partial<Asset> = {}): Asset => ({ name, path: `C:/proj/laura_02.studio/assets/${name}`, ...extra });

const sample = (): Plan => ({
  version: 2,
  music: { file: 'C:/music/beat one.mp3' },
  effects: [
    clip('hook', 'text', 0.05, 3.5, { fx: 'text', _label: 'Hook', text: 'More bid invites|than one estimator can handle' }),
    clip('cap1', 'captions', 3.6, 5, { fx: 'captions' }),
    clip('cut1', 'overlay', 10.7, 13.1, { fx: 'cutaway', _label: 'BidFlow reads the email', images: `${BIDFLOW}@9.0` }),
    clip('cut2', 'overlay', 14.5, 17.8, { fx: 'cutaway', images: `${BIDFLOW}@24.0` }),
    clip('cut3', 'overlay', 29.15, 30.4, { fx: 'cutaway', images: `${BIDFLOW}@76.0` }),
    clip('refs', 'overlay', 20, 24, { fx: 'refs', images: `@7.6|${BIDFLOW}@3|C:/shots/login.png|C:/shots/folder` }),
    clip('tr1', 'transitions', 3.4, 3.8, { fx: 'zoom-in' }),
    clip('g1', 'grade', 0, 30, { fx: 'film-look' }),
    clip('cam', 'camera', 0, 3.5, { fx: 'lean-in' }),
    clip('m1', 'video-2', 5, 8, { fx: 'media', src: 'C:/proj/laura_02.studio/assets/second.mp4' }),
    clip('m2', 'video-2', 9, 10, { fx: 'media', src: 'C:/proj/laura_02.studio/assets/pic.png' }),
    clip('m3', 'video-2', 11, 12, { fx: 'media', src: 'C:/proj/laura_02.studio/assets/whoosh.wav' }),
  ] as Clip[],
});
const assets: Asset[] = [
  asset('second.mp4', { media: { state: 'ready', kind: 'video', duration: 12 } }),
  asset('pic.png'),
  asset('whoosh.wav'),
  asset('spare.mov'),
  asset('tune.mp3'),
  asset('look.cube'),
];
const words: Word[] = [
  { w: 'Hello', s: 3.7, e: 3.9 },
  { w: 'there', s: 4, e: 4.2 },
  { w: 'later', s: 9, e: 9.2 },
];

describe('file references', () => {
  it('parses @t, clip@t, paths and lists', () => {
    expect(fileRefs('@7.6|a/b.mp4@3|C:/x/y.png|C:/x/folder')).toEqual([
      { path: null, at: 7.6 },
      { path: 'a/b.mp4', at: 3 },
      { path: 'C:/x/y.png', at: null },
      { path: 'C:/x/folder', at: null },
    ]);
    expect(fileRefs('')).toEqual([]);
    // a media clip's src is one path as it is
    expect(fileRefs('C:/a|b/c@2.mp4', true)).toEqual([{ path: 'C:/a|b/c@2.mp4', at: null }]);
  });
  it('kinds and spellings', () => {
    expect(['a.MP4', 'b.png', 'c.wav', 'd.cube', 'e', 'f.xyz'].map(fileKindOf)).toEqual(['video', 'image', 'audio', 'lut', 'folder', 'other']);
    expect(normPath('C:\\Users\\Me\\A.MP4/')).toBe('c:/users/me/a.mp4');
  });
});

describe('deriveBin', () => {
  const bin = deriveBin({ plan: sample(), catalog, assets, source: SOURCE, words });

  it('lists the main video first, with the frames of it used by clips', () => {
    expect(bin.video[0].main).toBe(true);
    expect(bin.video[0].name).toBe('laura_02.mp4');
    expect(bin.video[0].uses.map((u) => [u.clipId, u.ats])).toEqual([['refs', [7.6]]]);
    expect(usageLine(bin.video[0])).toContain('1 frame used in 1 clip');
  });

  it('groups a file outside the project used by several clips, with its @t', () => {
    const f = bin.video.find((x) => x.path === BIDFLOW)!;
    expect(f).toBeTruthy();
    expect(f.external).toBe(true);
    expect(f.name).toBe('BidFlow engine - en (vertical).mp4');
    expect(f.uses.map((u) => u.clipId)).toEqual(['cut1', 'cut2', 'refs', 'cut3']);
    expect(f.uses.find((u) => u.clipId === 'cut1')!.ats).toEqual([9]);
    expect(f.uses.find((u) => u.clipId === 'refs')!.ats).toEqual([3]);
    expect(usageLine(f)).toBe('used in 4 clips: 10.7 s, 14.5 s, 20.0 s, 29.2 s');
    expect(f.unused).toBe(false);
  });

  it('puts media clips and uploaded assets in video / image / audio, unused ones marked', () => {
    const second = bin.video.find((x) => x.name === 'second.mp4')!;
    expect(second.asset).toBeTruthy();
    expect(second.external).toBe(false);
    expect(second.uses.map((u) => u.clipId)).toEqual(['m1']);
    const spare = bin.video.find((x) => x.name === 'spare.mov')!;
    expect(spare.unused).toBe(true);
    expect(usageLine(spare)).toBe('unused');
    expect(bin.image.map((x) => x.name).sort()).toEqual(['login.png', 'pic.png']);
    expect(bin.audio.map((x) => x.name).sort()).toEqual(['beat one.mp3', 'tune.mp3', 'whoosh.wav']);
    expect(bin.audio.find((x) => x.name === 'tune.mp3')!.unused).toBe(true);
    expect(bin.audio.find((x) => x.name === 'whoosh.wav')!.uses[0].clipId).toBe('m3');
    // used files come before the unused ones
    expect(bin.video.map((x) => x.name).slice(-1)).toEqual(['spare.mov']);
  });

  it('shows the music (and when it is muted) and keeps folders / luts apart', () => {
    const music = bin.audio.find((x) => x.name === 'beat one.mp3')!;
    expect(music.uses[0]).toMatchObject({ clipId: null, role: 'music' });
    expect(usageLine(music)).toBe('music');
    const muted = deriveBin({ plan: { ...sample(), tracks: { music: { mute: true } } }, catalog, assets, source: SOURCE });
    expect(usageLine(muted.audio.find((x) => x.name === 'beat one.mp3')!)).toBe('music (muted)');
    expect(bin.other.map((x) => [x.name, x.kind]).sort()).toEqual([
      ['folder', 'folder'],
      ['look.cube', 'lut'],
    ]);
  });

  it('lists text with its words, captions from the spoken words', () => {
    expect(bin.text.map((c) => c.id)).toEqual(['hook', 'cap1']);
    expect(bin.text[0].text).toBe('More bid invites / than one estimator can handle');
    expect(bin.text[0].label).toBe('Hook');
    expect(bin.text[1].text).toBe('Hello there');
  });

  it('lists effects by row, transitions and grade', () => {
    expect(bin.effects.map((c) => c.id)).toEqual(['cam', 'cut1', 'cut2', 'refs', 'cut3']);
    expect(bin.effects[0].rowName).toBe('Camera');
    expect(bin.transitions.map((c) => c.id)).toEqual(['tr1']);
    expect(bin.grade.map((c) => c.id)).toEqual(['g1']);
    // media clips are files, not effects
    expect(bin.effects.some((c) => c.fx === 'media')).toBe(false);
  });

  it('works without a catalog, with relative asset paths and disabled clips', () => {
    const p = plan(
      clip('a', 'video-2', 1, 2, { fx: 'media', src: 'assets/second.mp4' }),
      clip('b', 'overlay', 3, 4, { fx: 'cutaway', images: 'assets/pic.png', enabled: false }),
      clip('c', 'overlay', 5, 6, { fx: 'bg-replace', source: 'D:\\clips\\Back.MOV@2', mode: 'video' }),
      clip('d', 'text', 7, 8, { fx: 'custom-title', text: 'a|b', bg: 'box' }),
    );
    const b = deriveBin({ plan: p, assets, source: SOURCE });
    const second = b.video.find((x) => x.name === 'second.mp4')!;
    expect(second.uses.map((u) => u.clipId)).toEqual(['a']);
    expect(b.image.find((x) => x.name === 'pic.png')!.uses[0].enabled).toBe(false);
    expect(b.video.find((x) => x.name === 'Back.MOV')!.uses[0].ats).toEqual([2]);
    expect(b.text[0].text).toBe('a / b');
  });

  it('the same file spelled two ways is one entry', () => {
    const p = plan(clip('a', 'overlay', 1, 2, { fx: 'cutaway', images: 'c:\\Clips\\X.mp4@1' }), clip('b', 'overlay', 3, 4, { fx: 'cutaway', images: 'C:/clips/x.mp4@2' }));
    const b = deriveBin({ plan: p, catalog, source: SOURCE });
    expect(b.video.filter((x) => !x.main)).toHaveLength(1);
    expect(b.video[1].uses).toHaveLength(2);
  });

  it('the source file used as a clip file is the main video', () => {
    const p = plan(clip('a', 'overlay', 1, 2, { fx: 'cutaway', images: `${SOURCE.replace('videos', 'VIDEOS')}@5` }));
    const b = deriveBin({ plan: p, catalog, source: SOURCE });
    expect(b.video).toHaveLength(1);
    expect(b.video[0].uses[0].ats).toEqual([5]);
  });

  it('an empty plan has just the main video', () => {
    expect(binCount(deriveBin({ plan: plan(), catalog, source: SOURCE }))).toBe(1);
    expect(binCount(deriveBin({ plan: plan(), catalog }))).toBe(0);
  });
});

describe('speed', () => {
  it('a plan of 3000 clips with 600 file references derives in well under a second', () => {
    const clips: Clip[] = [];
    for (let i = 0; i < 3000; i++) {
      const t = i * 0.5;
      clips.push(
        i % 5 === 0
          ? clip(`c${i}`, 'overlay', t, t + 1, { fx: 'refs', images: `D:/shots/file${(i / 5) % 40}.mp4@${i % 90}|@${i % 30}|D:/shots/img${(i / 5) % 20}.png` })
          : clip(`c${i}`, i % 2 ? 'text' : 'captions', t, t + 1, { fx: i % 2 ? 'text' : 'captions', text: `line ${i}` }),
      );
    }
    const words: Word[] = Array.from({ length: 20000 }, (_, i) => ({ w: `w${i}`, s: i * 0.07, e: i * 0.07 + 0.05 }));
    const t0 = performance.now();
    const b = deriveBin({ plan: plan(...clips), catalog, source: SOURCE, words });
    const ms = performance.now() - t0;
    expect(b.video.length).toBe(41);
    expect(b.image.length).toBe(20);
    expect(b.text.length).toBe(2400);
    expect(ms).toBeLessThan(1500);
    console.log(`deriveBin: ${clips.length} clips, ${words.length} words -> ${binCount(b)} entries in ${ms.toFixed(0)} ms`);
  });
});

describe('filterBin / format', () => {
  const bin = deriveBin({ plan: sample(), catalog, assets, source: SOURCE, words });
  it('searches names, texts, effects and rows', () => {
    expect(filterBin(bin, 'bidflow').video.map((x) => x.name)).toEqual(['BidFlow engine - en (vertical).mp4']);
    expect(filterBin(bin, 'bidflow').effects.length).toBeGreaterThan(0);
    expect(filterBin(bin, 'estimator').text.map((c) => c.id)).toEqual(['hook']);
    expect(filterBin(bin, 'unused').video.map((x) => x.name)).toEqual(['spare.mov']);
    expect(filterBin(bin, '  ')).toBe(bin);
    expect(binCount(filterBin(bin, 'zzzz'))).toBe(0);
  });
  it('formats seconds', () => {
    expect(fmtSec(10.66)).toBe('10.7 s');
    expect(fmtSec(75.25)).toBe('1:15.3');
  });
});
