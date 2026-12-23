import { isBlackKey } from '../music';

export interface KeyRange {
  low: number;
  high: number;
}

/** Narrowest white key (px) a finger or an eye can still pick out. */
export const MIN_WHITE_KEY_PX = 22;

function whiteKeys({ low, high }: KeyRange): number {
  let n = 0;
  for (let m = low; m <= high; m++) if (!isBlackKey(m)) n++;
  return n;
}

/** Whole octaves (C to B) around the notes. */
function octavesAround(midis: readonly number[]): KeyRange {
  return { low: Math.floor(Math.min(...midis) / 12) * 12, high: Math.floor(Math.max(...midis) / 12) * 12 + 11 };
}

/**
 * The keys to show on a screen `width` px wide. The full range when its keys are wide enough;
 * otherwise (phones) the octaves around `needed`, falling back to `focus` (the practised hand),
 * then widened by octaves for as long as the keys stay usable.
 */
export function fitKeyRange(full: KeyRange, width: number, needed: readonly number[], focus: readonly number[] = needed): KeyRange {
  const fits = (r: KeyRange) => width / whiteKeys(r) >= MIN_WHITE_KEY_PX;
  if (width <= 0 || needed.length === 0 || fits(full)) return full;
  let r = octavesAround(needed);
  if (!fits(r) && focus.length > 0) r = octavesAround(focus);
  for (;;) {
    const up = { low: r.low, high: r.high + 12 };
    const down = { low: r.low - 12, high: r.high };
    if (up.high <= full.high && fits(up)) r = up;
    else if (down.low >= full.low && fits(down)) r = down;
    else return r;
  }
}
