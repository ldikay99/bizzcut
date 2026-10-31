// The player's AI view: samples blend only inside one shot, never across a cut, and points follow the picture move
// the live preview reports (framing, camera moves).
import { describe, expect, it } from 'vitest';
import type { BodyFrames, BodySample } from '../src/api/api';
import { mapperFor, sampleAt } from '../src/components/player/BodyView';
import type { PreviewDrawn } from '../src/preview/api';

const sample = (t: number, x: number): BodySample => ({
  t,
  p: Array.from({ length: 33 }, () => [x, 0.5] as [number, number]),
  h: [],
  r: [{ k: 'face', b: [x - 0.1, 0.3, x + 0.1, 0.5] }],
  z: [],
});

const data = (cuts: number[]): BodyFrames => ({
  step: 0.2,
  skeleton: [[11, 12]],
  hand_bones: [],
  samples: [sample(0.8, 0.2), sample(1.0, 0.4), sample(1.2, 0.8)],
  cuts,
});

describe('AI view samples', () => {
  it('glides between two samples of the same shot', () => {
    const s = sampleAt(data([]), 0.9)!;
    expect(s.p![0]![0]).toBeCloseTo(0.3, 5);
  });
  it('never blends or reuses a sample across a cut', () => {
    // a cut at 1.1: at 1.15 only the 1.2 sample (same shot) may be used, never 1.0
    const s = sampleAt(data([1.1]), 1.15)!;
    expect(s.p![0]![0]).toBeCloseTo(0.8, 5);
    // just before the cut: the 1.0 sample, not a blend toward the next shot
    expect(sampleAt(data([1.1]), 1.05)!.p![0]![0]).toBeCloseTo(0.4, 5);
  });
  it('shows nothing when no sample of the shot is near', () => {
    expect(sampleAt(data([]), 3)).toBeNull();
  });
  it('points follow the picture move of the frame (a 1.5x zoom toward the centre)', () => {
    const W = 1080;
    const H = 1920;
    const z = 1.5;
    const d = { t: 0, frame: 0, W, H, face: [0, 0, 0], boxes: new Map(), framing: null, picture: [z, 0, (1 - z) * W / 2, 0, z, (1 - z) * H / 2] } as PreviewDrawn;
    const map = mapperFor(d);
    expect(map(0.5, 0.5)[0]).toBeCloseTo(0.5, 5);
    expect(map(0.6, 0.5)[0]).toBeCloseTo(0.65, 5);
    expect(mapperFor(null)(0.6, 0.5)[0]).toBeCloseTo(0.6, 5);
  });
});
