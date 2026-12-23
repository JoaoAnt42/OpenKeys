import { describe, expect, it } from 'vitest';
import { StrikeListener, computeSound, type Strike } from '../../src/core/calibration/strikes';
import { packFrames, unpackFrames } from '../../src/core/input/mic/frames';
import { PianoDetector } from '../../src/core/input/mic/piano';
import { analyze, transcribe } from '../audio/pipeline';
import { ROOM_SOUNDS, mix, room } from '../audio/noises';
import { renderSalamander, ffmpegAvailable } from '../audio/salamander';
import { SR, gain, synthPiano } from '../audio/synth';

const fiveTimes = (midi: number) => Array.from({ length: 5 }, (_, i) => ({ midi, start: 0.6 + i * 0.9, dur: 0.7, velocity: 0.6 }));
const listen = (audio: Float32Array): Strike[] => {
  const l = new StrikeListener();
  return analyze(audio, { spectrumEvery: 2 }).flatMap((f) => l.push(f) ?? []);
};
/** The same recording played faster or slower: an instrument tuned `cents` away from A = 440. */
function retune(x: Float32Array, cents: number): Float32Array {
  const r = Math.pow(2, cents / 1200);
  return Float32Array.from({ length: Math.floor(x.length / r) - 1 }, (_, i) => {
    const p = i * r;
    const k = Math.floor(p);
    return x[k] + (x[k + 1] - x[k]) * (p - k);
  });
}
const played = (midi: number, cents = 0) => {
  const x = retune(gain(synthPiano(fiveTimes(midi), 5.4), -14), cents);
  return mix(x, room(x.length, -66));
};

describe('sound check', () => {
  it('measures tuning, level and transpose from five middle Cs', () => {
    const c = computeSound(listen(played(60)));
    expect(c.ok).toBe(true);
    expect(c.shiftSemitones).toBe(0);
    expect(Math.abs(c.tuningCents)).toBeLessThanOrEqual(3);
    expect(c.snrDb).toBeGreaterThan(20);
    const sharp = computeSound(listen(played(60, 38)));
    expect(sharp.shiftSemitones).toBe(0);
    expect(Math.abs(sharp.tuningCents - 38)).toBeLessThanOrEqual(3);
    expect(computeSound(listen(played(62))).shiftSemitones).toBe(2);
  });

  it.runIf(ffmpegAvailable())('reads the tuning of real strings, whose overtones are sharp', () => {
    const c = computeSound(listen(gain(renderSalamander(fiveTimes(60), 5.4)!, -12)));
    expect(c.ok).toBe(true);
    expect(Math.abs(c.tuningCents)).toBeLessThanOrEqual(3);
  });

  it('never calibrates on room sounds', () => {
    for (const [name, make] of Object.entries(ROOM_SOUNDS)) {
      const x = make(15);
      expect(computeSound(listen(room(x.length, -66, [{ x, peakDb: -20 }]))).ok, name).toBe(false);
    }
  });

  it('ignores a stray sound between the notes', () => {
    const good: Strike = { midi: 60.02, levelDb: -20, snrDb: 40 };
    const r = computeSound([good, good, { midi: 47.3, levelDb: -45, snrDb: 12 }, good, good, good]);
    expect(r).toMatchObject({ ok: true, shiftSemitones: 0, tuningCents: 2, levelDb: -20 });
    expect(computeSound([good, good]).ok).toBe(false);
  });

  it('applies what it measured: a detuned or transposed keyboard is heard as the keys pressed', () => {
    const scale = [60, 62, 64, 65, 67, 69, 71, 72].map((midi, i) => ({ midi, start: 0.5 + i * 0.5, dur: 0.4, velocity: 0.6 }));
    const heard = (audio: Float32Array, opts = {}) => transcribe(audio, {}, opts).events.filter((e) => e.kind === 'noteOn').map((e) => e.midi);
    const keys = scale.map((n) => n.midi);
    expect(heard(retune(synthPiano(scale, 5), 38), { a4: 440 * Math.pow(2, 38 / 1200) })).toEqual(keys);
    expect(heard(synthPiano(scale.map((n) => ({ ...n, midi: n.midi + 3 })), 5), { shift: 3 })).toEqual(keys);
  });

  it('drops sounds far below the calibrated playing level', () => {
    const tv = gain(synthPiano(fiveTimes(64), 5.4), -46);
    const count = (minNoteDb: number | null) => transcribe(mix(tv, room(tv.length, -80)), {}, { minNoteDb }).events.filter((e) => e.kind === 'noteOn').length;
    expect(count(null)).toBe(5);
    expect(count(-45)).toBe(0);
  });
});

describe('worklet frames', () => {
  it('survive the trip to the main thread with the same notes', () => {
    const frames = analyze(played(60), { spectrumEvery: 2 });
    const direct = new PianoDetector();
    const posted = new PianoDetector();
    const a = frames.flatMap((f) => direct.push(f));
    const b = frames.flatMap((_, i) => (i % 2 ? [] : unpackFrames(structuredClone(packFrames(frames.slice(i, i + 2)))).flatMap((f) => posted.push(f))));
    expect(a.filter((e) => e.kind === 'noteOn').length).toBe(5);
    expect(b.map((e) => `${e.kind}${e.midi}`)).toEqual(a.map((e) => `${e.kind}${e.midi}`));
  });

  it('works at 44.1 kHz', () => {
    // The same samples played back slower: everything 147 cents lower, so A4 = 404 Hz.
    const events = transcribe(played(60), { sampleRate: 44100 }, { a4: (440 * 44100) / SR }).events.filter((e) => e.kind === 'noteOn');
    expect(events.map((e) => e.midi)).toEqual([60, 60, 60, 60, 60]);
  });
});
