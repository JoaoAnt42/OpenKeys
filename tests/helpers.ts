import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { measureAtBeat } from '../src/core/score/tempo';
import type { Hand, Score } from '../src/core/types';

export function fixturePath(rel: string): string {
  return join(process.cwd(), 'tests', 'fixtures', rel);
}

export function readFixture(rel: string): string {
  return readFileSync(fixturePath(rel), 'utf8');
}

export function readFixtureBytes(rel: string): Uint8Array {
  return new Uint8Array(readFileSync(fixturePath(rel)));
}

export function handEnd(score: Score, hand: Hand): number {
  return Math.max(...score.notes.filter((n) => n.hand === hand).map((n) => n.startBeat + n.durationBeats));
}

export function lastBar(score: Score, hand: Hand): number {
  return measureAtBeat(score, handEnd(score, hand) - 0.01);
}

export function writtenTies(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const notes = Array.from(doc.querySelectorAll('note')).filter((n) => n.querySelector('pitch'));
  const tied = (type: 'start' | 'stop') => notes.filter((n) => n.querySelector(`tie[type="${type}"], tied[type="${type}"]`)).length;
  return { notes: notes.length, starts: tied('start'), stops: tied('stop') };
}

export const reviewRow = (scoreId: string) => ({
  id: `${scoreId}:0-0`,
  scoreId,
  scoreTitle: 'Song',
  startMeasure: 0,
  endMeasure: 0,
  tempoFactor: 0.7,
  easiness: 2.5,
  interval: 0,
  repetitions: 0,
  due: 2000,
  createdAt: 1000,
});
