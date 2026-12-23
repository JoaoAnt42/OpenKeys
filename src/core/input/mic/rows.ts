import { clamp } from '../../music';
import { LOG_BIN_COUNT } from './spectrum';

/** Per-bin noise floor by minimum statistics over ~6 s, so steady hums are never "notes". */
export class NoiseFloor {
  readonly levels = new Float32Array(LOG_BIN_COUNT).fill(-100);
  private block = new Float32Array(LOG_BIN_COUNT);
  private blocks: Float32Array[] = [];
  private count = 0;

  update(db: Float32Array): void {
    for (let i = 0; i < LOG_BIN_COUNT; i++) this.block[i] = this.count === 0 ? db[i] : Math.min(this.block[i], db[i]);
    if (++this.count < 20) return;
    this.count = 0;
    this.blocks.push(this.block.slice());
    if (this.blocks.length > 28) this.blocks.shift();
    for (let i = 0; i < LOG_BIN_COUNT; i++) {
      let m = Infinity;
      for (const b of this.blocks) if (b[i] < m) m = b[i];
      this.levels[i] = Math.max(-110, m + 2);
    }
  }
}

/**
 * A spectrum as the key model wants it: cut off just above the noise floor, in half decibels above
 * -120 dB (0-255). `move` shifts it by that many bins, for an instrument that is not at A = 440.
 */
export function modelRow(db: Float32Array, floor: Float32Array, move = 0): Float32Array {
  const row = new Float32Array(LOG_BIN_COUNT);
  const level = (b: number) => Math.max(db[b], floor[b] + 4);
  for (let b = 0; b < LOG_BIN_COUNT; b++) {
    let v = level(b);
    if (move) {
      const at = clamp(b + move, 0, LOG_BIN_COUNT - 1);
      const i = Math.min(LOG_BIN_COUNT - 2, Math.floor(at));
      v = level(i) + (level(i + 1) - level(i)) * (at - i);
    }
    row[b] = clamp((v + 120) * 2, 0, 255);
  }
  return row;
}
