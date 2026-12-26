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
