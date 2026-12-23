import type { TimeSignature } from '../types';

/**
 * The number to show during a count-in, or null when it is over. Counts the same pulses the
 * metronome clicks: dotted quarters in compound time, otherwise the time signature's beat.
 */
export function countInNumber(beatsLeft: number, countInBeats: number, ts: Pick<TimeSignature, 'numerator' | 'denominator'>): number | null {
  if (countInBeats <= 0 || beatsLeft <= 1e-3) return null;
  const compound = ts.denominator === 8 && ts.numerator % 3 === 0 && ts.numerator > 3;
  const pulse = compound ? 1.5 : 4 / ts.denominator;
  const perBar = Math.max(1, Math.round((ts.numerator * 4) / ts.denominator / pulse));
  // The view leads the first click by a moment; hold "1" until it sounds.
  const done = Math.max(0, countInBeats - beatsLeft);
  return (Math.floor(done / pulse + 1e-3) % perBar) + 1;
}
