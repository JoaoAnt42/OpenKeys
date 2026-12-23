import { LOG_BIN_COUNT } from './spectrum';

/**
 * A small neural network that hears which piano keys were just struck. For every key it looks at the
 * places in the spectrum where that key's partials (and those of its rivals an octave or a twelfth
 * away) would be, now and at moments up to a quarter second back, and answers two questions: was
 * this key struck about 80 ms ago, and was it struck about 160 ms ago (slower, but surer).
 *
 * It is trained in `tools/mic-model` on rendered performances only: Salamander piano samples and
 * synthetic tones, in random rooms, at random distances and levels, with random noise. The wiring
 * below must match `tools/mic-model/train.c`.
 */

/** Spectrum frames the network looks at, counted back from the newest (one frame = 512 samples at 48 kHz). */
const CONTEXT = [0, 2, 4, 6, 8, 10, 13, 17, 21];
/** Frames of history needed. */
export const MODEL_HISTORY = CONTEXT[CONTEXT.length - 1] + 1;
export const MODEL_KEYS = 88;
export const MODEL_LOWEST = 21;
/** Bins (1/3 semitone) from a key's fundamental to its partials 1-12, and to those of keys it is confused with. */
const PLACES = [-72, -57, -36, -21, -3, 0, 3, 15, 21, 33, 36, 39, 48, 57, 72, 84, 93, 101, 108, 114, 120, 129];
/** Keys (semitones away) whose own evidence is weighed against this one's. */
const RIVALS = [-24, -19, -12, -7, -2, -1, 0, 1, 2, 7, 12, 19, 24];
const KERNEL1 = 5;
const KERNEL2 = 3;
const REGISTER = 4;
const ANSWERS = 2;

const present = new Int32Array(1024);
const gathered = new Float32Array(1024);

/** dst += gathered[0..n) * weights, skipping zeros (half the activations are) and taking four inputs at a time. */
function accumulate(n: number, w: Float32Array, dst: Float32Array, to: number, width: number): void {
  let c = 0;
  for (let i = 0; i < n; i++) if (gathered[i] !== 0) present[c++] = i;
  let q = 0;
  for (; q + 3 < c; q += 4) {
    const a = present[q];
    const b = present[q + 1];
    const d = present[q + 2];
    const e = present[q + 3];
    const xa = gathered[a];
    const xb = gathered[b];
    const xd = gathered[d];
    const xe = gathered[e];
    const pa = a * width;
    const pb = b * width;
    const pd = d * width;
    const pe = e * width;
    for (let j = 0; j < width; j++) dst[to + j] += xa * w[pa + j] + xb * w[pb + j] + xd * w[pd + j] + xe * w[pe + j];
  }
  for (; q < c; q++) {
    const x = gathered[present[q]];
    const p = present[q] * width;
    for (let j = 0; j < width; j++) dst[to + j] += x * w[p + j];
  }
}

/** Copies `n` values of one row (zeros where the row is off the edge) into `gathered`. */
function gather(src: Float32Array, row: number, rows: number, n: number, at: number): void {
  if (row < 0 || row >= rows) for (let j = 0; j < n; j++) gathered[at + j] = 0;
  else for (let j = 0, o = row * n; j < n; j++) gathered[at + j] = src[o + j];
}

function start(dst: Float32Array, to: number, bias: Float32Array): void {
  for (let j = 0; j < bias.length; j++) dst[to + j] = bias[j];
}

function relu(x: Float32Array, from: number, n: number): void {
  for (let i = from; i < from + n; i++) if (x[i] < 0) x[i] = 0;
}

/** Layer sizes and weights, as written by the trainer: 8 integers, then the float32 weights. */
export type ModelData = { sizes: Int32Array; weights: Float32Array };

/** Unpacks `keymodel.weights.ts`: 8 int32 sizes, then per tensor a float32 scale and int16 values. */
export function unpackModel(base64: string): ModelData {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const sizes = Int32Array.from({ length: 8 }, (_, i) => view.getInt32(i * 4, true));
  const counts = tensorSizes(sizes);
  const weights = new Float32Array(counts.reduce((a, b) => a + b, 0));
  let at = 32;
  let o = 0;
  for (const n of counts) {
    const scale = view.getFloat32(at, true);
    at += 4;
    for (let i = 0; i < n; i++, at += 2) weights[o++] = view.getInt16(at, true) * scale;
  }
  return { sizes, weights };
}

function tensorSizes(s: Int32Array): number[] {
  const [, c1, c2, hidden, summary, last, rivals, context] = s;
  if (rivals !== RIVALS.length || context !== CONTEXT.length) throw new Error('The key model does not fit this version of the app.');
  const perKey = PLACES.length * c2 + REGISTER;
  return [KERNEL1 * context * c1, c1, KERNEL2 * c1 * c2, c2, perKey * hidden, hidden, hidden * summary, summary, (rivals * summary + hidden) * last, last, last * ANSWERS, ANSWERS];
}

export class KeyModel {
  /** Per key: probability that it was struck ~80 ms ago, and ~160 ms ago. */
  readonly out = new Float32Array(MODEL_KEYS * ANSWERS);
  private readonly t: Float32Array[] = [];
  private readonly c1: number;
  private readonly c2: number;
  private readonly hidden: number;
  private readonly summary: number;
  private readonly input = new Float32Array(LOG_BIN_COUNT * CONTEXT.length);
  private readonly a1: Float32Array;
  private readonly a2: Float32Array;
  private readonly a3: Float32Array;
  private readonly a4: Float32Array;
  private readonly a5: Float32Array;

  constructor({ sizes, weights }: ModelData) {
    let o = 0;
    for (const n of tensorSizes(sizes)) {
      this.t.push(weights.subarray(o, o + n));
      o += n;
    }
    if (o !== weights.length) throw new Error('The key model is damaged.');
    this.c1 = sizes[1];
    this.c2 = sizes[2];
    this.hidden = sizes[3];
    this.summary = sizes[4];
    this.a1 = new Float32Array(LOG_BIN_COUNT * this.c1);
    this.a2 = new Float32Array(LOG_BIN_COUNT * this.c2);
    this.a3 = new Float32Array(MODEL_KEYS * this.hidden);
    this.a4 = new Float32Array(MODEL_KEYS * this.summary);
    this.a5 = new Float32Array(sizes[5]);
  }

  /** `row(back)`: the log spectrum `back` frames ago, cut off at the noise floor, in half decibels above -120 dB. */
  run(row: (back: number) => Float32Array): Float32Array {
    this.look(row);
    this.findPartials();
    this.weighKeys();
    return this.out;
  }

  /** Levels relative to the loudest thing around: how loud or far away the piano is doesn't matter. */
  private look(row: (back: number) => Float32Array): void {
    const n = CONTEXT.length;
    let ref = 0;
    let mean = 0;
    for (const back of CONTEXT) {
      const r = row(back);
      for (let b = 0; b < LOG_BIN_COUNT; b++) if (r[b] > ref) ref = r[b];
    }
    const now = row(0);
    for (let b = 0; b < LOG_BIN_COUNT; b++) mean += now[b] / LOG_BIN_COUNT;
    ref = Math.max(ref, mean + 50);
    for (let k = 0; k < n; k++) {
      const r = row(CONTEXT[k]);
      for (let b = 0; b < LOG_BIN_COUNT; b++) this.input[b * n + k] = Math.max(0, (r[b] - ref) / 120 + 1);
    }
  }

  /** Two small convolutions along frequency: what happened in and around each bin. */
  private findPartials(): void {
    const { c1, c2, a1, a2, t } = this;
    const n = CONTEXT.length;
    for (let b = 0; b < LOG_BIN_COUNT; b++) {
      start(a1, b * c1, t[1]);
      for (let q = 0; q < KERNEL1; q++) gather(this.input, b + q - (KERNEL1 >> 1), LOG_BIN_COUNT, n, q * n);
      accumulate(KERNEL1 * n, t[0], a1, b * c1, c1);
      relu(a1, b * c1, c1);
    }
    for (let b = 0; b < LOG_BIN_COUNT; b++) {
      start(a2, b * c2, t[3]);
      for (let q = 0; q < KERNEL2; q++) gather(a1, b + q - (KERNEL2 >> 1), LOG_BIN_COUNT, c1, q * c1);
      accumulate(KERNEL2 * c1, t[2], a2, b * c2, c2);
      relu(a2, b * c2, c2);
    }
  }

  private weighKeys(): void {
    const { c2, hidden, summary, a2, a3, a4, a5, t } = this;
    for (let k = 0; k < MODEL_KEYS; k++) {
      const h = k * hidden;
      start(a3, h, t[5]);
      for (let i = 0; i < PLACES.length; i++) gather(a2, 3 * (k + 1) + PLACES[i], LOG_BIN_COUNT, c2, i * c2);
      // Where on the keyboard: bass strings look different from the treble.
      const u = k / (MODEL_KEYS - 1);
      const at = PLACES.length * c2;
      gathered[at] = u;
      gathered[at + 1] = u * u;
      gathered[at + 2] = u < 0.3 ? 1 - u / 0.3 : 0;
      gathered[at + 3] = u > 0.7 ? (u - 0.7) / 0.3 : 0;
      accumulate(at + REGISTER, t[4], a3, h, hidden);
      relu(a3, h, hidden);
      start(a4, k * summary, t[7]);
      gather(a3, k, MODEL_KEYS, hidden, 0);
      accumulate(hidden, t[6], a4, k * summary, summary);
      relu(a4, k * summary, summary);
    }
    const last = a5.length;
    for (let k = 0; k < MODEL_KEYS; k++) {
      start(a5, 0, t[9]);
      for (let i = 0; i < RIVALS.length; i++) gather(a4, k + RIVALS[i], MODEL_KEYS, summary, i * summary);
      gather(a3, k, MODEL_KEYS, hidden, RIVALS.length * summary);
      accumulate(RIVALS.length * summary + hidden, t[8], a5, 0, last);
      relu(a5, 0, last);
      for (let o = 0; o < ANSWERS; o++) {
        let z = t[11][o];
        for (let j = 0; j < last; j++) z += a5[j] * t[10][j * ANSWERS + o];
        this.out[k * ANSWERS + o] = 1 / (1 + Math.exp(-z));
      }
    }
  }
}
