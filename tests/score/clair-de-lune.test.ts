// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { parseMusicXml } from '../../src/core/score/musicxml';
import { writtenTies } from '../helpers';

const scores = import.meta.glob<string>('../../src/core/content/scores/*.musicxml', { query: '?raw', import: 'default', eager: true });

it('AC6 Clair de Lune has 72 bars in 9/8, changes key and back, and has the opening and closing notes of its source', () => {
  const xml = scores['../../src/core/content/scores/clair-de-lune-full.musicxml'];
  expect(xml).toBeDefined();
  const s = parseMusicXml(xml);
  const onsets = [...new Set(s.notes.map((n) => n.startBeat))];
  const at = (beat: number) => [beat, s.notes.filter((n) => n.startBeat === beat).map((n) => n.midi).sort((a, b) => a - b)];

  expect(s.measures.map((m) => m.lengthBeats)).toEqual(Array(72).fill(4.5));
  expect(s.timeSignatures).toEqual([{ beat: 0, numerator: 9, denominator: 8 }]);
  expect(s.keySignatures.map((k) => [k.beat, k.fifths])).toEqual([[0, -5], [162, 4], [189, -5]]);
  expect(onsets.slice(0, 2).map(at)).toEqual([[0.5, [65, 68]], [1, [77, 80]]]);
  expect(at(onsets[onsets.length - 1])).toEqual([319.5, [61, 68, 73, 77, 80, 85, 89, 92]]);

  expect(new Set(s.notes.map((n) => n.hand))).toEqual(new Set(['R', 'L']));
  const ties = writtenTies(xml);
  expect([ties.starts, s.notes.length]).toEqual([ties.stops, ties.notes - ties.stops]);
});
