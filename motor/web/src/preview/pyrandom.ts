// Python's random.Random (MT19937, init_by_array seeding) so hand-drawn strokes wobble exactly like the engine's, and
// numpy's default_rng (SeedSequence -> PCG64) for the effects that draw their noise with numpy.

export class PyRandom {
  private mt = new Uint32Array(624);
  private mti = 625;

  constructor(seed: number) {
    // random.seed(int): key = 32-bit words of abs(seed), least significant first ([0] for 0)
    let s = Math.abs(Math.trunc(seed));
    const key: number[] = [];
    if (s === 0) key.push(0);
    while (s > 0) {
      key.push(s % 0x100000000);
      s = Math.floor(s / 0x100000000);
    }
    this.initByArray(key);
  }

  private initGenrand(s: number) {
    const mt = this.mt;
    mt[0] = s >>> 0;
    for (let i = 1; i < 624; i++) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = (Math.imul(1812433253, p) + i) >>> 0;
    }
    this.mti = 624;
  }

  private initByArray(key: number[]) {
    const mt = this.mt;
    this.initGenrand(19650218);
    let i = 1;
    let j = 0;
    let k = Math.max(624, key.length);
    for (; k; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1664525)) + key[j] + j) >>> 0;
      i++;
      j++;
      if (i >= 624) {
        mt[0] = mt[623];
        i = 1;
      }
      if (j >= key.length) j = 0;
    }
    for (k = 623; k; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1566083941)) - i) >>> 0;
      i++;
      if (i >= 624) {
        mt[0] = mt[623];
        i = 1;
      }
    }
    mt[0] = 0x80000000;
  }

  private genrand(): number {
    const mt = this.mt;
    if (this.mti >= 624) {
      let kk = 0;
      const mag = (y: number) => (y & 1 ? 0x9908b0df : 0);
      for (; kk < 624 - 397; kk++) {
        const y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
        mt[kk] = mt[kk + 397] ^ (y >>> 1) ^ mag(y);
      }
      for (; kk < 623; kk++) {
        const y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
        mt[kk] = mt[kk + (397 - 624)] ^ (y >>> 1) ^ mag(y);
      }
      const y = (mt[623] & 0x80000000) | (mt[0] & 0x7fffffff);
      mt[623] = mt[396] ^ (y >>> 1) ^ mag(y);
      this.mti = 0;
    }
    let y = mt[this.mti++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  /** random.random(): 53-bit float in [0, 1) */
  random(): number {
    const a = this.genrand() >>> 5;
    const b = this.genrand() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }

  uniform(a: number, b: number): number {
    return a + (b - a) * this.random();
  }
}

const mul32 = (a: number, b: number) => Math.imul(a, b) >>> 0;
const M64 = (1n << 64n) - 1n;
const M128 = (1n << 128n) - 1n;
const MULT = 0x2360ed051fc65da44385df649fccf645n;

/**
 * numpy.random.default_rng(seed) for an int seed below 2**32: SeedSequence -> PCG64 (XSL-RR), bit-exact.
 * random() / uniform(a, b) are Generator.random() / Generator.uniform(a, b) (one 53-bit double per value, so
 * rng.uniform(a, b, n) is n calls in order).
 */
export class NpRandom {
  private s: bigint;
  private inc: bigint;

  constructor(seed: number) {
    let hc = 0x43b0d7e5;
    const hashmix = (v: number) => {
      v = (v ^ hc) >>> 0;
      hc = mul32(hc, 0x931e8875);
      v = mul32(v, hc);
      return (v ^ (v >>> 16)) >>> 0;
    };
    const mix = (x: number, y: number) => {
      const r = (mul32(0xca01f9dd, x) - mul32(0x4973f715, y)) >>> 0;
      return (r ^ (r >>> 16)) >>> 0;
    };
    const pool = [0, 1, 2, 3].map((i) => hashmix(i === 0 ? Math.trunc(seed) >>> 0 : 0));
    for (let s = 0; s < 4; s++) for (let d = 0; d < 4; d++) if (s !== d) pool[d] = mix(pool[d], hashmix(pool[s]));
    let hb = 0x8b51f9dd;
    const w: number[] = [];
    for (let i = 0; i < 8; i++) {
      let v = (pool[i % 4] ^ hb) >>> 0;
      hb = mul32(hb, 0x58f38ded);
      v = mul32(v, hb);
      w.push((v ^ (v >>> 16)) >>> 0);
    }
    const u64 = (k: number) => (BigInt(w[2 * k + 1]) << 32n) | BigInt(w[2 * k]);
    this.inc = ((((u64(2) << 64n) | u64(3)) << 1n) | 1n) & M128;
    let s = this.inc;
    s = (s + ((u64(0) << 64n) | u64(1))) & M128;
    this.s = (s * MULT + this.inc) & M128;
  }

  /** next raw 64-bit output */
  private next(): bigint {
    const s = (this.s = (this.s * MULT + this.inc) & M128);
    const rot = s >> 122n;
    const x = ((s >> 64n) ^ s) & M64;
    return ((x >> rot) | (x << ((64n - rot) & 63n))) & M64;
  }

  /** Generator.random(): a 53-bit double in [0, 1) */
  random(): number {
    return Number(this.next() >> 11n) / 9007199254740992;
  }

  private u32: number | null = null;

  /** Generator.random(dtype=float32): next_float = (next_uint32 >> 8) / 2**24, two values per 64-bit output (low half first) */
  random32(): number {
    let v: number;
    if (this.u32 !== null) {
      v = this.u32;
      this.u32 = null;
    } else {
      const n = this.next();
      this.u32 = Number(n >> 32n);
      v = Number(n & 0xffffffffn);
    }
    return (v >>> 8) / 16777216;
  }

  /** Generator.uniform(a, b) */
  uniform(a: number, b: number): number {
    return a + (b - a) * this.random();
  }
}
