// The live mix's ceiling: a look-ahead brick-wall limiter in an AudioWorklet (audio thread), the same design as the
// engine's (studio/voice_dsp.py limiter_gain): the reduction each sample needs is held over a +-L window, released at
// a constant dB rate and smoothed by a +-L box, so the gain is down BEFORE every peak (no overshoot) and moves
// smoothly. Delay 2L (4 ms) for the whole mix (voice and stem alike). Ceiling -1.2 dBFS sample peak: never above 0 dB.
// Where AudioWorklet is missing (an http:// page that is not localhost) a DynamicsCompressorNode stands in.

export const LIMITER_CEILING_DB = -1.2;

/** One block of the limiter in plain JS (the worklet runs exactly this; exported for the unit test). */
export class LimiterCore {
  // `declare`d fields, all set in the constructor: a class field compiled for an older browser becomes a call to a
  // bundler helper, and the worklet (which runs this class's own source, see workletSource) has no such helper
  declare private L: number;
  declare private rate: number;
  declare private ceil: number;
  declare private n: number;
  /** delay lines: input samples (2L) and held reductions (2L+1 for the box) */
  declare private dl: Float32Array;
  declare private dr: Float32Array;
  declare private held: Float64Array;
  declare private needs: Float64Array;
  declare private dq: Int32Array;
  declare private dqHead: number;
  declare private dqTail: number;
  declare private prevHeld: number;
  declare private boxSum: number;

  constructor(sr: number, ceilingDb = LIMITER_CEILING_DB, lookaheadMs = 2, releaseDbS = 40) {
    this.L = Math.max(1, Math.round((lookaheadMs * sr) / 1000));
    this.rate = releaseDbS / sr;
    this.ceil = ceilingDb;
    this.n = 0;
    const D = 2 * this.L;
    this.dl = new Float32Array(D);
    this.dr = new Float32Array(D);
    this.held = new Float64Array(D + 1);
    this.needs = new Float64Array(2 * this.L + 1);
    this.dq = new Int32Array(4 * this.L + 4);
    this.dqHead = 0;
    this.dqTail = 0;
    this.prevHeld = 0;
    this.boxSum = 0;
  }

  /** latency in samples */
  get delay(): number {
    return 2 * this.L;
  }

  process(inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array): number {
    const L = this.L;
    const W = 2 * L + 1;
    let maxGr = 0;
    for (let i = 0; i < inL.length; i++) {
      const l = inL[i]!;
      const r = inR[i]!;
      const n = this.n++;
      const pk = Math.max(Math.abs(l), Math.abs(r));
      const need = pk > 0 ? Math.max(0, 20 * Math.log10(pk) - this.ceil) : 0;
      // sliding max of the need over the last 2L+1 samples (monotonic deque of sample numbers)
      this.needs[n % W] = need;
      const cap = this.dq.length;
      while (this.dqTail !== this.dqHead && this.needs[this.dq[(this.dqTail - 1 + cap) % cap]! % W]! <= need) this.dqTail = (this.dqTail - 1 + cap) % cap;
      this.dq[this.dqTail] = n;
      this.dqTail = (this.dqTail + 1) % cap;
      while (this.dq[this.dqHead]! <= n - W) this.dqHead = (this.dqHead + 1) % cap;
      // held reduction at the window centre, released at a constant dB rate
      let a = this.needs[this.dq[this.dqHead]! % W]!;
      a = Math.max(a, this.prevHeld - this.rate);
      this.prevHeld = a;
      // box mean of the held curve over the last 2L+1 -> the reduction of the sample 2L back
      const slot = n % W;
      this.boxSum += a - this.held[slot]!;
      this.held[slot] = a;
      const gr = Math.max(0, this.boxSum / W);
      if (gr > maxGr) maxGr = gr;
      const g = gr > 0 ? 10 ** (-gr / 20) : 1;
      const di = n % (2 * L);
      const ol = this.dl[di]!;
      const or = this.dr[di]!;
      this.dl[di] = l;
      this.dr[di] = r;
      outL[i] = ol * g;
      outR[i] = or * g;
    }
    return maxGr;
  }
}

/** The worklet's source: LimiterCore + a processor around it (loaded from a Blob, no extra build step). It runs in the
 * worklet's own scope, so the class must not use anything of the bundle (test/limiter.test.ts builds it as the
 * production bundle does and runs it there). */
export function workletSource(): string {
  return `${LimiterCore.toString().replace(/^class\s*[\w$]*/, 'class LimiterCore')}
const LIMITER_CEILING_DB = ${LIMITER_CEILING_DB};
class RsLimiter extends AudioWorkletProcessor {
  constructor() { super(); this.core = new LimiterCore(sampleRate, LIMITER_CEILING_DB); this.z = new Float32Array(128); }
  process(inputs, outputs) {
    const i = inputs[0], o = outputs[0];
    const n = o[0].length;
    if (this.z.length < n) this.z = new Float32Array(n);
    const l = i && i[0] ? i[0] : this.z, r = i && i[1] ? i[1] : l;
    this.core.process(l, r, o[0], o[1] || o[0]);
    return true;
  }
}
registerProcessor('rs-limiter', RsLimiter);`;
}

/** The limiter node for a context: the worklet when available, else a fast compressor. */
export async function createLimiter(ctx: AudioContext): Promise<AudioNode> {
  if (ctx.audioWorklet) {
    try {
      const url = URL.createObjectURL(new Blob([workletSource()], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      return new AudioWorkletNode(ctx, 'rs-limiter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
    } catch {
      /* fall through */
    }
  }
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = LIMITER_CEILING_DB - 0.5;
  c.knee.value = 0;
  c.ratio.value = 20;
  c.attack.value = 0.001;
  c.release.value = 0.08;
  return c;
}
