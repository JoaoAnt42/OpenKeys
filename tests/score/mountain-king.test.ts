// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { parseMusicXml } from '../../src/core/score/musicxml';
import { writtenTies } from '../helpers';

const scores = import.meta.glob<string>('../../src/core/content/scores/*.musicxml', { query: '?raw', import: 'default', eager: true });

it('AC7 Mountain King has all 88 bars of its edition and speeds up in steps from start to end', () => {
  const xml = scores['../../src/core/content/scores/mountain-king-full.musicxml'];
  expect(xml).toBeDefined();
  const s = parseMusicXml(xml);
  const main = s.notes.filter((n) => !n.grace);
  const at = (beat: number) => [beat, main.filter((n) => n.startBeat === beat).map((n) => n.midi).sort((a, b) => a - b)];

  expect(s.measures.map((m) => m.lengthBeats)).toEqual(Array(88).fill(4));
  expect(s.keySignatures).toEqual([{ beat: 0, fifths: 2, mode: 'minor' }]);
  expect(at(main[0].startBeat)).toEqual([0, [54, 66]]);
  expect(at(main[main.length - 1].startBeat)).toEqual([349, [47, 50, 54, 59, 86, 95]]);

  const bpms = s.tempoMap.map((t) => t.bpm);
  expect(bpms[0]).toBe(138);
  expect(bpms).toEqual([...bpms].sort((a, b) => a - b));
  expect(bpms.length).toBeGreaterThanOrEqual(5);
  expect(s.tempoMap.filter((t) => t.beat <= s.measures[49].startBeat).at(-1)!.bpm).toBeGreaterThanOrEqual(154);
  expect(bpms.at(-1)).toBeGreaterThan(154);

  expect(new Set(s.notes.map((n) => n.hand))).toEqual(new Set(['R', 'L']));
  const ties = writtenTies(xml);
  expect([ties.starts, s.notes.length]).toEqual([ties.stops, ties.notes - ties.stops]);
});
