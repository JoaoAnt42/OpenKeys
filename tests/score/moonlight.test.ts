// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { parseMusicXml } from '../../src/core/score/musicxml';
import { writtenTies } from '../helpers';

const scores = import.meta.glob<string>('../../src/core/content/scores/*.musicxml', { query: '?raw', import: 'default', eager: true });

it('AC5 Moonlight has 69 bars, four sharps and the opening and closing notes of its source', () => {
  const xml = scores['../../src/core/content/scores/moonlight-1-full.musicxml'];
  expect(xml).toBeDefined();
  const s = parseMusicXml(xml);
  const pitches = (notes: typeof s.notes) => notes.map((n) => n.midi).sort((a, b) => a - b);
  const right = s.notes.filter((n) => n.hand === 'R');
  const left = s.notes.filter((n) => n.hand === 'L');
  const last = Math.max(...s.notes.map((n) => n.startBeat));

  expect(s.measures.map((m) => m.lengthBeats)).toEqual(Array(69).fill(4));
  expect(s.keySignatures).toEqual([{ beat: 0, fifths: 4, mode: 'minor' }]);
  expect(right.slice(0, 3).map((n) => n.midi)).toEqual([56, 61, 64]);
  expect(pitches(left.filter((n) => n.startBeat === 0))).toEqual([37, 49]);
  expect([last, pitches(s.notes.filter((n) => n.startBeat === last))]).toEqual([272, [37, 44, 49, 52, 56, 61]]);

  expect(new Set(s.notes.map((n) => n.hand))).toEqual(new Set(['R', 'L']));
  const ties = writtenTies(xml);
  expect([ties.starts, s.notes.length]).toEqual([ties.stops, ties.notes - ties.stops]);
});
