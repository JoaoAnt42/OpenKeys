// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { parseMusicXml } from '../../src/core/score/musicxml';
import { songById } from '../../src/core/content/songs';

it('AC6 Clair de Lune has 72 bars in 9/8, changes key and back, and has the opening and closing notes of its source', () => {
  const s = parseMusicXml(songById('clairDeLune')!.fullMusicXml!);
  const onsets = [...new Set(s.notes.map((n) => n.startBeat))];
  const at = (beat: number) => [beat, s.notes.filter((n) => n.startBeat === beat).map((n) => n.midi).sort((a, b) => a - b)];

  expect(s.measures.map((m) => m.lengthBeats)).toEqual(Array(72).fill(4.5));
  expect(s.timeSignatures).toEqual([{ beat: 0, numerator: 9, denominator: 8 }]);
  expect(s.keySignatures.map((k) => [k.beat, k.fifths])).toEqual([[0, -5], [162, 4], [189, -5]]);
  expect(onsets.slice(0, 2).map(at)).toEqual([[0.5, [65, 68]], [1, [77, 80]]]);
  expect(at(onsets[onsets.length - 1])).toEqual([319.5, [61, 68, 73, 77, 80, 85, 89, 92]]);
});
