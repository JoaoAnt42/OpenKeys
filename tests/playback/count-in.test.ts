import { describe, expect, it } from 'vitest';
import { countInNumber } from '../../src/core/playback/countIn';

const at = (lefts: number[], beats: number, numerator: number, denominator: number) => lefts.map((l) => countInNumber(l, beats, { numerator, denominator }));

describe('on-screen count-in', () => {
  it('counts 1 to 4 in 4/4 and disappears when the music starts', () => {
    expect(at([4, 3.5, 3, 2, 1, 0.1, 0, -1], 4, 4, 4)).toEqual([1, 1, 2, 3, 4, 4, null, null]);
  });
  it('shows 1 in the moment before the first click', () => {
    expect(at([4.3], 4, 4, 4)).toEqual([1]);
  });
  it('starts again at 1 in the second bar', () => {
    expect(at([6, 4, 3, 1], 6, 3, 4)).toEqual([1, 3, 1, 3]);
  });
  it('counts dotted beats in 6/8, like the metronome', () => {
    expect(at([3, 1.6, 1.5, 0.2], 3, 6, 8)).toEqual([1, 1, 2, 2]);
  });
  it('shows nothing without a count-in', () => {
    expect(at([2], 0, 4, 4)).toEqual([null]);
  });
});
