import { describe, expect, it } from 'vitest';
import { fitKeyRange, MIN_WHITE_KEY_PX } from '../../src/core/score/keyRange';
import { isBlackKey } from '../../src/core/music';

const FULL = { low: 36, high: 96 };
const keyPx = (r: { low: number; high: number }, width: number) => {
  let whites = 0;
  for (let m = r.low; m <= r.high; m++) if (!isBlackKey(m)) whites++;
  return width / whites;
};

describe('keys shown for the screen width', () => {
  it('shows the whole keyboard when its keys are wide enough', () => {
    expect(fitKeyRange(FULL, 1280, [60, 67])).toEqual(FULL);
    expect(fitKeyRange(FULL, 844, [60, 67])).toEqual(FULL);
  });

  it('shows whole octaves around the piece on a phone, with usable keys', () => {
    const r = fitKeyRange(FULL, 390, [60, 62, 67]);
    expect(r.low % 12).toBe(0);
    expect(r.high % 12).toBe(11);
    expect(r.low).toBeLessThanOrEqual(60);
    expect(r.high).toBeGreaterThanOrEqual(67);
    expect(keyPx(r, 390)).toBeGreaterThanOrEqual(MIN_WHITE_KEY_PX);
  });

  it('falls back to the practised hand when both hands are too wide', () => {
    const r = fitKeyRange(FULL, 390, [36, 43, 72, 84], [72, 84]);
    expect(r.low).toBeGreaterThanOrEqual(60);
    expect(r.high).toBeGreaterThanOrEqual(84);
  });

  it('never hides a note of the practised hand, however wide', () => {
    const r = fitKeyRange(FULL, 390, [36, 96], [36, 96]);
    expect(r.low).toBeLessThanOrEqual(36);
    expect(r.high).toBeGreaterThanOrEqual(96);
  });

  it('keeps the full range without notes or before the width is known', () => {
    expect(fitKeyRange(FULL, 390, [])).toEqual(FULL);
    expect(fitKeyRange(FULL, 0, [60])).toEqual(FULL);
  });
});
