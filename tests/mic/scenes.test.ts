import { describe, expect, it } from 'vitest';
import { ffmpegAvailable } from '../audio/salamander';
import { PLACES, SCENES, play, record } from '../audio/stage';

/**
 * The way learners really play, from where they really sit. "First try" is what matters most in a
 * lesson: did the score move on, or did the learner have to play the note again?
 */
const HARDEST = ['notes joined together (legato)', 'the same key again and again', 'three and four note chords', 'a tune over a held chord'];

describe.runIf(ffmpegAvailable())('playing heard at the first try', () => {
  for (const name of HARDEST) {
    it(`${name}, a metre away and across the room`, () => {
      const scene = SCENES[name]();
      for (const place of ['a metre away', 'across the room'] as const) {
        const r = play(scene, record(scene.notes, scene.total, PLACES[place]));
        expect.soft(r.firstTry, `${place}: first try`).toBeGreaterThanOrEqual(0.95);
        expect.soft(r.falseWrong, `${place}: false wrong notes`).toBeLessThanOrEqual(0.05);
        expect.soft(r.precision, `${place}: precision`).toBeGreaterThanOrEqual(0.9);
      }
    }, 240_000);
  }
});
