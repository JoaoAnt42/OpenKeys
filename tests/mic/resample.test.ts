import { describe, expect, it } from 'vitest';
import { Resampler } from '../../src/core/input/mic/resample';

const tone = (rate: number, f: number, sec: number) => Float32Array.from({ length: Math.floor(rate * sec) }, (_, i) => Math.sin((2 * Math.PI * f * i) / rate));

describe('resampler', () => {
  for (const rate of [16000, 24000, 44100, 96000, 192000]) {
    it(`${rate} Hz to 48 kHz keeps pitch, level and time`, () => {
      const r = new Resampler(rate, 48000);
      const x = tone(rate, 1000, 1);
      const out: number[] = [];
      for (let i = 0; i < x.length; i += 128) out.push(...r.push(x.subarray(i, i + 128)).samples);
      expect(Math.abs(out.length - 48000)).toBeLessThan(200);
      // Same tone, whatever the delay: compare with the best-fitting sine.
      let s = 0;
      let c = 0;
      const [from, to] = [12000, 36000];
      for (let i = from; i < to; i++) {
        s += out[i] * Math.sin((2 * Math.PI * 1000 * i) / 48000);
        c += out[i] * Math.cos((2 * Math.PI * 1000 * i) / 48000);
      }
      const level = (2 * Math.hypot(s, c)) / (to - from);
      expect(level).toBeGreaterThan(0.97);
      expect(level).toBeLessThan(1.03);
    });
  }

  it('does not fold sounds above the new limit back into the piano range', () => {
    const r = new Resampler(96000, 48000);
    const out = r.push(tone(96000, 30000, 0.5)).samples;
    const peak = out.slice(2000, 20000).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeLessThan(0.02);
  });
});
