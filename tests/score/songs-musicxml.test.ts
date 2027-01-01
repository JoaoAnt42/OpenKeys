// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS } from '../../src/core/content/songs';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { scoreHasDynamics } from '../../src/core/judge/dynamics';
import { validateScore } from '../../src/core/score/validate';
import { estimateDifficulty } from '../../src/core/score/difficulty';
import { handEnd, lastBar } from '../helpers';

describe('bundled MusicXML full versions', () => {
  for (const song of BUILT_IN_SONGS.filter((s) => s.fullMusicXml)) {
    it(`${song.id} (full) imports cleanly into two hands on an 88-key piano`, () => {
      expect(song.fullLicense).toBeTruthy();
      expect(builtInVariants(song)).toEqual(song.easy ? ['R', 'easy', 'full'] : ['full']);
      const s = builtInScore(song, 'full');
      expect(s.id).toBe(`builtin-${song.id}-full`);
      expect(s.title).toBe(song.title);
      expect(s.license).toBe(song.fullLicense);
      expect(s.musicxml).toBe(song.fullMusicXml);
      expect(validateScore(s).filter((i) => i.level === 'error')).toEqual([]);
      expect(s.notes.some((n) => n.hand === 'L')).toBe(true);
      expect(s.notes.some((n) => n.hand === 'R')).toBe(true);
      for (const n of s.notes) {
        expect(n.midi).toBeGreaterThanOrEqual(21);
        expect(n.midi).toBeLessThanOrEqual(108);
      }
      if (song.id === 'clementiSonatina') expect(lastBar(s, 'L')).toBe(lastBar(s, 'R'));
      else expect(handEnd(s, 'L')).toBeCloseTo(handEnd(s, 'R'), 2);
      const d = estimateDifficulty(s).level;
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(10);
    });
  }

  it('Für Elise is the whole Mutopia edition, with each played bar where saved progress expects it', () => {
    const s = builtInScore(BUILT_IN_SONGS.find((x) => x.id === 'furElise')!, 'full');
    const main = s.notes.filter((n) => !n.grace);
    const right = main.filter((n) => n.hand === 'R');
    const pitches = (notes: typeof main) => notes.map((n) => n.midi);
    const chord = (notes: typeof main) => pitches(notes).sort((a, b) => a - b);
    const playedBar = (bar: number) => chord(main.filter((n) => n.measure === bar));
    const barStart = (bar: number) => chord(main.filter((n) => n.startBeat === s.measures[bar].startBeat));

    expect(s.measures.length).toBe(127);
    expect([right.length, main.length - right.length]).toEqual([602, 436]);

    expect([8, 17, 31, 45].map(playedBar)).toEqual([
      [45, 52, 57, 69],
      [45, 52, 57, 69, 71, 72, 74],
      [45, 52, 57, 69, 71, 72, 74],
      [45, 52, 55, 57, 57, 58, 58, 60, 60, 60, 64, 64, 65, 67, 69, 72, 72, 72],
    ]);

    const turn = [72, 79, 67, 79, 69, 79, 71, 79, 72, 79, 74, 79, 76, 79, 84, 83, 81, 79, 77, 76, 74, 79, 77, 74];
    const passage = right.filter((n) => n.measure >= 53 && n.measure <= 57);
    expect(pitches(passage)).toEqual([...turn, ...turn, 76, 77, 76, 75, 76, 71, 76, 75, 76, 71, 76, 75]);
    expect(new Set(passage.map((n) => n.durationBeats))).toEqual(new Set([1 / 8]));

    const run = right.filter((n) => n.measure >= 100 && n.measure <= 102);
    const top = run.findIndex((n) => n.midi === 100);
    expect(pitches(run.slice(0, top + 1))).toEqual([57, 60, 64, 69, 72, 76, 74, 72, 71, 69, 72, 76, 81, 84, 88, 86, 84, 83, 81, 84, 88, 93, 96, 100]);
    expect(Math.max(...pitches(main))).toBe(100);

    expect(main.filter((n) => n.finger)).toEqual([]);
    expect(scoreHasDynamics(s)).toBe(true);
    expect([0, 9, 63, 99, 108, 126].map(barStart)).toEqual([[76], [76], [40, 71], [52, 56, 64, 71], [45, 72], [33, 45, 69]]);
  });

  it('Gymnopédie No. 1 has all 78 bars, fingered and pedalled, with the chords in the left hand', () => {
    const s = builtInScore(BUILT_IN_SONGS.find((x) => x.id === 'gymnopedie')!, 'full');
    expect(s.measures.length).toBe(78);
    expect(s.notes.filter((n) => n.finger).length).toBeGreaterThan(300);
    expect(s.pedal?.length).toBeGreaterThan(100);
    // Bar 1: low G and the B–D–F♯ chord are both left hand; the melody enters in bar 5.
    const bar1 = s.notes.filter((n) => n.startBeat < 3).map((n) => [n.midi, n.hand]);
    expect(bar1).toEqual(expect.arrayContaining([[43, 'L'], [59, 'L'], [62, 'L'], [66, 'L']]));
    expect(bar1.every(([, h]) => h === 'L')).toBe(true);
    expect(s.notes.find((n) => n.hand === 'R')?.midi).toBe(78);
  });
});
