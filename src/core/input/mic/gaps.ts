/** This many samples of exactly nothing... */
const ZEROS = 24;
/** ...right after sound that had not faded away: its mean size over about this many samples. */
const SOUND = 1e-4;
const SPAN = 96;

/**
 * Finds places where a computer too busy to keep up lost sound: browsers fill them with exact silence,
 * 10 ms at a time. A microphone always hisses, and over a clean cable a note fades before it is silent.
 */
export class GapFinder {
  private zeros = 0;
  private level = 0;

  /** Feeds samples. Returns how many samples before the end of `x` the last silence of a gap lies, or -1. */
  push(x: Float32Array): number {
    let found = -1;
    for (let i = 0; i < x.length; i++) {
      if (x[i] !== 0) {
        this.zeros = 0;
        this.level += (Math.abs(x[i]) - this.level) / SPAN;
      } else if (++this.zeros >= ZEROS && this.level > SOUND) found = x.length - 1 - i;
    }
    return found;
  }
}
