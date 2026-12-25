// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Hand, Level, Score, ScoreNote } from '../../src/core/types';
import { deriveLevels } from '../../src/core/score/levels';
import { assignHandsBySplit } from '../../src/core/score/hands';
import { estimateDifficulty } from '../../src/core/score/difficulty';
import { exportMusicXml } from '../../src/core/score/export-musicxml';
import { parseMusicXml } from '../../src/core/score/musicxml';
import { buildMeasures, measureAtBeat } from '../../src/core/score/tempo';
import { mapMomentsToSteps, momentAt } from '../../src/ui/practice/sheetmap';
import { readFixture } from '../helpers';
import { chords } from '../synth';

type Written = [startBeat: number, durationBeats: number, midi: number, extra?: Partial<ScoreNote>];
type Struck = [startBeat: number, hand: Hand, midi: number];

function piece(right: Written[], left: Written[] = [], unknown: Written[] = []): Score {
  const written = [
    ...right.map((w) => ({ w, hand: 'R' as Hand })),
    ...left.map((w) => ({ w, hand: 'L' as Hand })),
    ...unknown.map((w) => ({ w, hand: 'unknown' as Hand })),
  ].sort((a, b) => a.w[0] - b.w[0] || a.w[2] - b.w[2]);
  const timeSignatures = [{ beat: 0, numerator: 4, denominator: 4 }];
  const measures = buildMeasures(timeSignatures, Math.max(...written.map(({ w }) => w[0] + w[1])));
  return {
    id: 'midi-song',
    title: 'Song',
    source: 'midi',
    tempoMap: [{ beat: 0, bpm: 120 }],
    timeSignatures,
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures,
    notes: written.map(({ w: [startBeat, durationBeats, midi, extra], hand }, i) => ({
      id: `n${i}`,
      midi,
      startBeat,
      durationBeats,
      hand,
      measure: measureAtBeat({ measures }, startBeat + 1e-6),
      ...extra,
    })),
  };
}

function bigChords(): Score {
  return piece(
    [
      [0, 2, 72],
      [1, 0.5, 64],
      [2, 1, 60], [2, 1, 64], [2, 1, 67], [2, 1, 72], [2, 1, 76],
      [3, 1.5, 74],
      [4, 1, 72],
      [5, 1, 69],
      [6, 1, 67],
      [7, 1, 65],
    ],
    [
      [0, 2, 36], [0, 2, 40], [0, 2, 43], [0, 2, 48],
      [2, 3, 43],
      [4, 2, 41], [4, 2, 48],
      [6, 2, 43],
    ],
  );
}

function repeats(): Score {
  return parseMusicXml(readFixture('scores/repeats-two-hands.musicxml'));
}

const offered = (levels: Score[]) => levels.map((l) => l.level);

function levelOf(levels: Score[], level: Level): Score {
  const found = levels.find((l) => l.level === level);
  expect(found, `level ${level}`).toBeDefined();
  return found!;
}

const struck = (s: Score): Struck[] =>
  s.notes.map((n): Struck => [n.startBeat, n.hand, n.midi]).sort((a, b) => a[0] - b[0] || a[2] - b[2]);

const timed = (s: Score): Written[] =>
  s.notes.map((n): Written => [n.startBeat, n.durationBeats, n.midi]).sort((a, b) => a[0] - b[0] || a[2] - b[2]);

const inHand = (hand: Hand, notes: [number, number][]): Struck[] => notes.map(([beat, midi]) => [beat, hand, midi]);

describe('levels of an imported piece', () => {
  it('fits level 1 under one hand on 5 keys, moving outside notes by an octave or to the nearest key', () => {
    const tune: Written[] = [
      [0, 1, 60], [1, 0.5, 62], [1.5, 0.5, 64], [2, 1, 65], [3, 1, 67], [4, 1, 64], [5, 1, 62], [6, 2, 60],
      [8, 1, 72], [9, 1, 69], [10, 2, 67], [12, 0.5, 60], [12.5, 0.5, 59], [13, 1, 60],
    ];
    const levels = deriveLevels(piece(tune, [[0, 4, 48], [4, 4, 43], [8, 4, 41], [12, 2, 48]]));

    expect(offered(levels)).toContain(1);
    const one = levelOf(levels, 1);
    expect(timed(one)).toEqual([
      [0, 1, 60], [1, 0.5, 62], [1.5, 0.5, 64], [2, 1, 65], [3, 1, 67], [4, 1, 64], [5, 1, 62], [6, 2, 60],
      [8, 1, 60], [9, 1, 67], [10, 2, 67], [12, 0.5, 60], [12.5, 0.5, 60], [13, 1, 60],
    ]);
    expect(one.notes.map((n) => n.hand)).toEqual(tune.map(() => 'R'));
    expect([...new Set(one.notes.map((n) => n.midi))].sort()).toEqual([60, 62, 64, 65, 67]);
  });

  it('builds up from the melody to one bass note, then 3 notes a hand, then the piece as imported', () => {
    const song = bigChords();
    const before = structuredClone(song);
    const levels = deriveLevels(song);

    expect(levels.map((l) => [l.level, l.id, l.variant])).toEqual([
      [1, 'midi-song~L1', 'Level 1'],
      [2, 'midi-song~L2', 'Level 2'],
      [3, 'midi-song~L3', 'Level 3'],
      [4, 'midi-song~L4', 'Level 4'],
      [5, 'midi-song', 'Level 5'],
    ]);
    const melody: Written[] = [[0, 2, 72], [2, 1, 76], [3, 1, 74], [4, 1, 72], [5, 1, 69], [6, 1, 67], [7, 1, 65]];
    expect(timed(levelOf(levels, 2))).toEqual(melody);
    expect(levelOf(levels, 2).notes.map((n) => n.hand)).toEqual(melody.map(() => 'R'));

    const three = levelOf(levels, 3);
    expect(timed({ ...three, notes: three.notes.filter((n) => n.hand === 'R') })).toEqual(melody);
    expect(timed({ ...three, notes: three.notes.filter((n) => n.hand === 'L') })).toEqual([
      [0, 2, 36], [2, 2, 43], [4, 2, 41], [6, 2, 43],
    ]);

    expect(struck(levelOf(levels, 4))).toEqual([
      [0, 'L', 36], [0, 'L', 43], [0, 'L', 48], [0, 'R', 72],
      [1, 'R', 64],
      [2, 'L', 43], [2, 'R', 60], [2, 'R', 72], [2, 'R', 76],
      [3, 'R', 74],
      [4, 'L', 41], [4, 'L', 48], [4, 'R', 72],
      [5, 'R', 69],
      [6, 'L', 43], [6, 'R', 67],
      [7, 'R', 65],
    ]);

    expect(levelOf(levels, 5).notes).toEqual(before.notes);
    expect(song).toEqual(before);
  });

  it('does not offer a level with the same notes as the one below it', () => {
    const withGrace = deriveLevels(
      piece(
        [[0, 1, 72], [1, 1, 74], [1.875, 0.125, 77, { grace: true }], [2, 1, 76], [3, 1, 77], [4, 1, 79], [5, 1, 81]],
        [[0, 4, 48], [4, 2, 43]],
      ),
    );
    expect(offered(withGrace)).toEqual([1, 2, 3, 5]);

    const fiveKeys = deriveLevels(
      piece(
        [[0, 1, 60], [1, 1, 64], [2, 1, 67], [3, 1, 71], [4, 1, 74], [5, 1, 67], [6, 1, 64], [7, 1, 60]],
        [[0, 4, 48], [4, 4, 43]],
      ),
    );
    expect(offered(fiveKeys)).toEqual([1, 3]);
    expect(struck(levelOf(fiveKeys, 1))).toEqual(
      inHand('R', [[0, 60], [1, 64], [2, 67], [3, 71], [4, 74], [5, 67], [6, 64], [7, 60]]),
    );
    expect(levelOf(fiveKeys, 3).id).toBe('midi-song');
  });

  it('gives a left-hand-only or right-hand-only piece levels 1, 2 and 5 in that hand', () => {
    const notes: Written[] = [
      [0, 1, 64], [0, 1, 67], [0, 1, 72],
      [1, 1, 74],
      [2, 1, 67], [2, 1, 72], [2, 1, 76],
      [3, 1, 77], [4, 1, 79], [5, 1, 81], [6, 1, 72],
    ];
    const down = notes.map(([beat, length, midi]): Written => [beat, length, midi - 24]);
    const cases = [
      { hand: 'R' as const, song: piece(notes), shift: 0 },
      { hand: 'L' as const, song: piece([], down), shift: -24 },
    ];
    for (const { hand, song, shift } of cases) {
      const levels = deriveLevels(song);

      expect(offered(levels), hand).toEqual([1, 2, 5]);
      const line = (pitches: number[]) => inHand(hand, pitches.map((midi, beat) => [beat, midi + shift]));
      expect(struck(levelOf(levels, 1))).toEqual(line([72, 74, 76, 77, 79, 79, 72]));
      expect(struck(levelOf(levels, 2))).toEqual(line([72, 74, 76, 77, 79, 81, 72]));
      expect(struck(levelOf(levels, 5))).toEqual(struck(song));
    }
  });

  it('leaves a short stray note far from the tune out of level 2', () => {
    const levels = deriveLevels(
      piece([
        [0, 1, 72],
        [1, 0.75, 74],
        [1.75, 0.25, 96],
        [2, 1, 76],
        [3, 0.75, 77],
        [3.75, 0.25, 79], [3.75, 0.25, 100],
        [4, 1, 81],
        [5, 0.5, 83],
        [5.5, 0.5, 98],
        [6, 1, 81],
        [7, 1, 79],
        [8, 0.25, 100],
      ]),
    );

    expect(offered(levels)).toContain(2);
    expect(timed(levelOf(levels, 2))).toEqual([
      [0, 1, 72], [1, 0.75, 74], [2, 1, 76], [3, 0.75, 77], [3.75, 0.25, 79], [4, 1, 81],
      [5, 0.5, 83], [5.5, 0.5, 98], [6, 1, 81], [7, 1, 79], [8, 0.25, 100],
    ]);
  });

  it('counts notes played up to 50 ms apart at 120 bpm as one chord', () => {
    const levels = deriveLevels(
      piece(
        [
          [0, 1, 60], [0.04, 0.96, 64], [0.07, 0.93, 67], [0.1, 0.9, 72],
          [1, 1, 74], [2, 1, 76], [3, 1, 77], [4, 1, 79], [5, 1, 81],
        ],
        [[0, 1, 36], [0.04, 0.96, 40], [0.07, 0.93, 43], [0.1, 0.9, 48], [2, 2, 43], [4, 2, 41]],
      ),
    );

    expect(offered(levels)).toEqual([1, 2, 3, 4, 5]);
    expect(struck(levelOf(levels, 2))).toEqual(inHand('R', [[0.1, 72], [1, 74], [2, 76], [3, 77], [4, 79], [5, 81]]));
    expect(struck(levelOf(levels, 4))).toEqual([
      [0, 'L', 36], [0, 'R', 60],
      [0.07, 'L', 43], [0.07, 'R', 67],
      [0.1, 'L', 48], [0.1, 'R', 72],
      [1, 'R', 74],
      [2, 'L', 43], [2, 'R', 76],
      [3, 'R', 77],
      [4, 'L', 41], [4, 'R', 79],
      [5, 'R', 81],
    ]);
  });

  it('draws the sheet of an easier level from its own notes and follows it through a repeat', () => {
    const levels = deriveLevels(repeats());

    expect(offered(levels)).toEqual([1, 3, 4, 5]);
    const three = levelOf(levels, 3);
    const notes: Struck[] = [
      [0, 'L', 43], [0, 'R', 67], [1, 'R', 69],
      [2, 'R', 71],
      [4, 'L', 43], [4, 'R', 67], [5, 'R', 69],
      [6, 'L', 50], [6, 'R', 74], [7, 'R', 66],
      [8, 'L', 43], [8, 'R', 67],
    ];
    expect(struck(three)).toEqual(notes);
    expect(three.musicxml).toBeUndefined();
    expect(three.measures.map((m) => m.sourceIndex)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
    expect(struck(parseMusicXml(exportMusicXml(three)))).toEqual(notes);

    const steps = [
      { measureIndex: 0, relBeat: 0 }, { measureIndex: 0, relBeat: 1 },
      { measureIndex: 1, relBeat: 0 },
      { measureIndex: 2, relBeat: 0 }, { measureIndex: 2, relBeat: 1 },
      { measureIndex: 3, relBeat: 0 }, { measureIndex: 3, relBeat: 1 },
      { measureIndex: 4, relBeat: 0 },
      { measureIndex: 5, relBeat: 0 },
    ];
    const m = mapMomentsToSteps(three, steps);
    expect([0, 1, 2, 4, 5, 6, 7, 8].map((beat) => m.steps[momentAt(m, beat)])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('never rates a level easier than the one below it on the test pieces', () => {
    const pieces = [
      { name: 'big chords', song: bigChords(), levels: [1, 2, 3, 4, 5] },
      { name: 'repeats in two hands', song: repeats(), levels: [1, 3, 4, 5] },
      { name: 'chords', song: chords(), levels: [1, 3, 4] },
    ];
    for (const { name, song, levels } of pieces) {
      const derived = deriveLevels(song);

      expect(offered(derived), name).toEqual(levels);
      const ratings = derived.map((l) => estimateDifficulty(l).level);
      expect(ratings, name).toEqual([...ratings].sort((a, b) => a - b));
    }
  });

  it('keeps every note in one hand when the two hands never sound together', () => {
    const pitches = [64, 62, 60, 55, 57, 60, 65, 67];
    const tune = (length: number): Written[] => pitches.map((midi, beat) => [beat, beat === 7 ? 1 : length, midi]);
    const line = (midis: number[]) => inHand('R', midis.map((midi, beat) => [beat, midi]));
    const easy = line([64, 62, 60, 67, 60, 60, 65, 67]);
    const full = line(pitches);
    const fullWithGrace: Struck[] = [...full.slice(0, 4), [3.875, 'R', 62], ...full.slice(4)];
    const cases = [
      { name: 'plain', written: tune(1), expected: [easy, full], levels: [1, 2] },
      {
        name: 'grace note over the note before it',
        written: [...tune(1), [3.875, 0.125, 62, { grace: true }] as Written],
        expected: [easy, full, fullWithGrace],
        levels: [1, 2, 5],
      },
      { name: 'legato', written: tune(1.25), expected: [easy, full], levels: [1, 2] },
    ];
    for (const { name, written, expected, levels } of cases) {
      const song = piece([], [], written);
      assignHandsBySplit(song.notes);
      expect(song.notes.filter((n) => n.hand === 'L').map((n) => n.midi), name).toEqual([55]);
      const before = structuredClone(song);

      const derived = deriveLevels(song);

      expect(offered(derived), name).toEqual(levels);
      expect(derived.map(struck), name).toEqual(expected);
      expect(derived[derived.length - 1].id, name).toBe(song.id);
      expect(song, name).toEqual(before);
    }
  });
});
