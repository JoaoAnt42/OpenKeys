import { describe, expect, it } from 'vitest';
import { transcribe } from '../audio/pipeline';
import { ROOM_SOUNDS, metronome, room } from '../audio/noises';
import { SR } from '../audio/synth';

/** Nobody is playing: whatever the room does, (almost) nothing may come out as a note. */
const SECONDS = 15;
const notesPerMinute = (audio: Float32Array) => (transcribe(audio).events.filter((e) => e.kind === 'noteOn').length * 60) / (audio.length / SR);
const at = (x: Float32Array, peakDb: number) => room(x.length + SR, -66, [{ x, peakDb, at: 1 }]);

describe('room sounds are not notes', () => {
  it('silence and room tone', () => {
    expect(notesPerMinute(new Float32Array(SR * 5))).toBe(0);
    expect(notesPerMinute(room(SR * SECONDS, -50))).toBe(0);
  });

  for (const name of ['typing', 'knocks', 'claps', 'fan']) {
    it(`${name}, quiet to loud`, () => {
      const x = ROOM_SOUNDS[name](SECONDS);
      for (const level of [-45, -30, -15]) expect(notesPerMinute(at(x, level)), `${level} dB`).toBe(0);
    });
  }

  it('talking and creaks: at most the odd one', () => {
    for (const name of ['speech', 'creaks']) {
      const x = ROOM_SOUNDS[name](SECONDS);
      for (const level of [-45, -30, -15]) expect(notesPerMinute(at(x, level)), `${name} ${level} dB`).toBeLessThanOrEqual(12);
    }
  });

  it("the app's own metronome", () => {
    const clicks = metronome(Array.from({ length: 24 }, (_, i) => 0.5 + i * 0.6), SECONDS);
    const clickNear = (t: number) => ((t - 1.5 + 0.015) % 0.6) < 0.075;
    for (const level of [-40, -25, -12]) expect(transcribe(at(clicks, level), {}, { clickNear }).events, `${level} dB`).toEqual([]);
  });
});
