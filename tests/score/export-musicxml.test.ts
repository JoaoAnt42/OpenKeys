// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Score } from '../../src/core/types';
import { BUILT_IN_SONGS } from '../../src/core/content/songs';
import { builtInScore } from '../../src/core/progress/library';
import { exportMusicXml } from '../../src/core/score/export-musicxml';
import { parseMusicXml } from '../../src/core/score/musicxml';
import { deriveLevels } from '../../src/core/score/levels';
import { piece, type Written } from '../synth';

const round = (beats: number) => Math.round(beats * 1e4) / 1e4;

const written = (score: Score) =>
  score.notes
    .map((n) => [round(n.startBeat), round(n.durationBeats), n.midi, n.hand] as const)
    .sort((a, b) => a[0] - b[0] || a[2] - b[2]);

const inMeasures = (score: Score) =>
  score.notes
    .map((n) => [n.measure, round(n.startBeat - score.measures[n.measure].startBeat), n.midi] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

const FAST: Written[] = [
  [0, 1 / 8, 72], [1 / 8, 1 / 8, 74], [1 / 4, 1 / 8, 76], [3 / 8, 1 / 8, 77],
  [1 / 2, 1 / 6, 79], [2 / 3, 1 / 6, 81], [5 / 6, 1 / 6, 83],
  [1, 1 / 8, 84],
];

describe('sheet of a score with fast notes', () => {
  it('keeps 32nd notes and 16th-note triplets of a MusicXML score, also across a barline', () => {
    const score: Score = {
      ...piece(
        [
          ...FAST,
          [1.25, 0.25, 83],
          [3.875, 0.25, 79], [4.125, 1 / 8, 77], [4.25, 1 / 4, 76],
          [7 + 5 / 6, 1 / 3, 74], [8 + 1 / 6, 1 / 6, 72], [8 + 1 / 3, 1 / 6, 71], [8.5, 0.5, 72],
        ],
        [[0, 1, 48], [2, 1 / 8, 48], [2.125, 1 / 8, 50], [4, 1, 43]],
      ),
      source: 'musicxml',
    };

    expect(written(parseMusicXml(exportMusicXml(score)))).toEqual(written(score));
  });

  it('draws level 2 of Für Elise one note at a time', () => {
    const song = builtInScore(BUILT_IN_SONGS.find((x) => x.id === 'furElise')!, 'full');
    const two = deriveLevels(song).find((l) => l.level === 2)!;
    expect(new Set(two.notes.map((n) => n.startBeat)).size).toBe(two.notes.length);

    const sheet = parseMusicXml(exportMusicXml(two));

    expect(inMeasures(sheet)).toEqual(inMeasures(two));
  });

  it('still snaps every other source to 16ths and triplet eighths', () => {
    for (const source of ['midi', 'abc', 'json'] as const) {
      const sheet = parseMusicXml(exportMusicXml({ ...piece(FAST), source }));

      expect(written(sheet).map(([beat, length, midi]) => [beat, length, midi]), source).toEqual(
        [
          [0, 1 / 4, 72],
          [1 / 4, 1 / 12, 74], [1 / 4, 1 / 12, 76],
          [1 / 3, 1 / 6, 77],
          [1 / 2, 1 / 6, 79],
          [2 / 3, 1 / 12, 81],
          [3 / 4, 1 / 4, 83],
          [1, 1 / 4, 84],
        ].map(([beat, length, midi]) => [round(beat), round(length), midi]),
      );
    }
  });
});
