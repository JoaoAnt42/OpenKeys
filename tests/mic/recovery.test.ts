import { describe, expect, it } from 'vitest';
import type { AnalysisFrame } from '../../src/core/input/mic/frames';
import { PianoDetector } from '../../src/core/input/mic/piano';
import { computeSound, StrikeListener } from '../../src/core/calibration/strikes';
import { mix, room } from '../audio/noises';
import { analyze } from '../audio/pipeline';
import { renderSalamander } from '../audio/salamander';
import { gain, retune, synthPiano, type RenderNote } from '../audio/synth';

const SCALE = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72];
const line = (keys: number[], gap = 0.5): RenderNote[] => keys.map((midi, i) => ({ midi, start: 0.5 + i * gap, dur: gap * 0.8, velocity: 0.6 }));
const frames = (notes: RenderNote[], total: number, cents = 0, db = -14): AnalysisFrame[] => {
  const x = gain(retune(renderSalamander(notes, total) ?? synthPiano(notes, total), cents), db);
  return analyze(mix(x, room(x.length, -76)), { spectrumEvery: 2 });
};
/** The same frames, later: one microphone session made of several recordings. */
const later = (fs: AnalysisFrame[], by: number) => fs.map((f) => ({ ...f, time: f.time + by, onsetTime: f.onsetTime + by }));
const keysHeard = (d: PianoDetector, fs: AnalysisFrame[]) => fs.flatMap((f) => d.push(f)).filter((e) => e.kind === 'noteOn').map((e) => e.midi);

describe('a microphone session that goes on', () => {
  for (const cents of [-35, -25, -15, 25]) {
    it(`still hears a piano ${cents} cents off after the sound check has run on it`, () => {
      const d = new PianoDetector();
      const check = frames(line(Array(10).fill(60), 0.9), 10, cents);
      keysHeard(d, check);
      const l = new StrikeListener();
      const sound = computeSound(check.flatMap((f) => l.push(f) ?? []));
      expect(sound.ok).toBe(true);
      d.configure({ a4: 440 * Math.pow(2, sound.tuningCents / 1200) });
      expect(keysHeard(d, later(frames(line(SCALE), 9, cents), 10)).length).toBeGreaterThanOrEqual(SCALE.length - 1);
    });
  }

  it('hears the keyboard again after it is turned down a lot', () => {
    const d = new PianoDetector();
    expect(keysHeard(d, frames(line(SCALE), 9)).length).toBeGreaterThanOrEqual(SCALE.length - 1);
    const quiet = keysHeard(d, later(frames(line(SCALE), 9, 0, -44), 9));
    expect(quiet.length).toBeGreaterThanOrEqual(SCALE.length - 5);
    // The last notes are all heard: it recovered for good.
    expect(quiet.slice(-8)).toEqual(SCALE.slice(-8));
  });

  it('says so when the keyboard is far quieter than at the sound check', () => {
    const d = new PianoDetector({ minNoteDb: -30 });
    expect(keysHeard(d, frames(line(SCALE), 9, 0, -44))).toEqual([]);
    expect(d.tooQuiet).toBeGreaterThanOrEqual(5);
  });

  it('an expected key counts even while the app sounds the same pitch', () => {
    const d = new PianoDetector({ expected: () => [{ midi: 60 }], appSounding: () => [60] });
    expect(keysHeard(d, frames(line([60, 60, 60], 0.9), 4))).toEqual([60, 60, 60]);
    const other = new PianoDetector({ appSounding: () => [60] });
    expect(keysHeard(other, frames(line([60, 60, 60], 0.9), 4))).toEqual([]);
  });
});
