import { describe, expect, it } from 'vitest';
import { GapFinder } from '../../src/core/input/mic/gaps';
import { transcribe } from '../audio/pipeline';
import { PLACES, SCENES, record } from '../audio/stage';
import { SR, rng, synthPiano } from '../audio/synth';

/** What a browser does when it can't keep up: 10 ms of silence instead of the sound. */
function withGap(x: Float32Array, at: number): Float32Array {
  const y = x.slice();
  const i = Math.floor((at * SR) / 480) * 480;
  return y.fill(0, i, i + 480);
}

function find(x: Float32Array): number[] {
  const g = new GapFinder();
  const out: number[] = [];
  for (let i = 0; i + 128 <= x.length; i += 128) {
    const back = g.push(x.subarray(i, i + 128));
    if (back >= 0) out.push((i + 127 - back) / SR);
  }
  return out;
}

const KEYS = [60, 62, 64, 65, 67];
const hiss = rng(4);
const melody = synthPiano(KEYS.map((midi, i) => ({ midi, start: 0.4 + 0.6 * i, dur: 0.55, velocity: 0.6 })), 3.8).map((v) => 0.3 * v + 0.0003 * (hiss() * 2 - 1));

describe('lost sound', () => {
  it('is found where it is', () => {
    const found = find(withGap(melody, 1.31));
    expect(found.length).toBeGreaterThan(0);
    for (const t of found) expect(Math.abs(t - 1.315)).toBeLessThan(0.01);
  });

  it('is not found in playing that is whole', () => {
    expect(find(melody)).toEqual([]);
    const s = SCENES['short detached notes']();
    expect(find(record(s.notes, s.total, PLACES['next to the keyboard']))).toEqual([]);
    // Over a cable there is no hiss: the silence between two notes is exact, and no gap.
    expect(find(synthPiano(s.notes, s.total))).toEqual([]);
  });

  it('does not play a ringing note again', () => {
    let extra = 0;
    let takes = 0;
    for (let at = 0.67; at < 3; at += 0.12) {
      const heard = transcribe(withGap(melody, at)).events.filter((e) => e.kind === 'noteOn').map((e) => e.midi);
      for (const k of KEYS) expect(heard).toContain(k);
      extra += heard.length - KEYS.length;
      takes++;
    }
    expect(extra / takes).toBeLessThanOrEqual(0.05);
  }, 120_000);

  it('does not play a ringing note again when the browser catches up by skipping sound', () => {
    let extra = 0;
    let takes = 0;
    for (let at = 0.67; at < 3; at += 0.17) {
      // 20 ms of silence first; 0.3 s later 20 ms are missing.
      const i = Math.floor((at * SR) / 480) * 480;
      const x = new Float32Array(melody.length);
      x.set(melody.subarray(0, i));
      x.set(melody.subarray(i, i + 0.3 * SR), i + 960);
      x.set(melody.subarray(i + 0.3 * SR + 960), i + 0.3 * SR + 960);
      const heard = transcribe(x).events.filter((e) => e.kind === 'noteOn').map((e) => e.midi);
      for (const k of KEYS) expect(heard).toContain(k);
      extra += heard.length - KEYS.length;
      takes++;
    }
    expect(extra / takes).toBeLessThanOrEqual(0.1);
  }, 120_000);
});
