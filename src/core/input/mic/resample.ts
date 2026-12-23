/** Input samples on each side of an output sample. */
const HALF = 24;
/** Positions between two input samples the filter is tabulated at. */
const STEPS = 256;

/**
 * Converts a stream of audio blocks to another sample rate (windowed-sinc interpolation), so the
 * analysis always runs at one rate whatever the microphone delivers: 16 kHz over Bluetooth, 44.1,
 * 96 or 192 kHz.
 */
export class Resampler {
  private readonly step: number;
  private readonly half: number;
  private readonly table: Float32Array;
  private buf = new Float32Array(0);
  /** Position of the next output sample in `buf`. */
  private pos: number;

  constructor(
    readonly from: number,
    readonly to: number,
  ) {
    this.step = from / to;
    // Going down, the filter must also remove what the lower rate can't carry, so it gets longer.
    this.half = Math.ceil(HALF * Math.max(1, this.step));
    this.pos = this.half;
    this.buf = new Float32Array(this.half);
    const cut = 0.94 * Math.min(1, to / from);
    this.table = new Float32Array((this.half * STEPS + 1) | 0);
    for (let i = 0; i < this.table.length; i++) {
      const x = i / STEPS;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * cut * x) / (Math.PI * cut * x);
      this.table[i] = cut * sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / this.half));
    }
  }

  /** Converted samples, and how long before the end of `x` the last of them lies (s). */
  push(x: Float32Array): { samples: Float32Array; behind: number } {
    const buf = new Float32Array(this.buf.length + x.length);
    buf.set(this.buf);
    buf.set(x, this.buf.length);
    const n = Math.max(0, Math.floor((buf.length - 1 - this.half - this.pos) / this.step) + 1);
    const samples = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const p = this.pos + k * this.step;
      const first = Math.ceil(p - this.half);
      const last = Math.min(buf.length - 1, Math.floor(p + this.half));
      let s = 0;
      for (let i = Math.max(0, first); i <= last; i++) {
        const d = Math.abs(p - i) * STEPS;
        const j = Math.min(this.table.length - 2, d | 0);
        s += buf[i] * (this.table[j] + (this.table[j + 1] - this.table[j]) * (d - j));
      }
      samples[k] = s;
    }
    const next = this.pos + n * this.step;
    const drop = Math.max(0, Math.floor(next) - this.half);
    this.buf = buf.slice(drop);
    this.pos = next - drop;
    return { samples, behind: (buf.length - 1 - (next - this.step)) / this.from };
  }
}
