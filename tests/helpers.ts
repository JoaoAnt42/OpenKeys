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

export function lastBar(score: Score, hand: Hand): number {
  const end = Math.max(...score.notes.filter((n) => n.hand === hand).map((n) => n.startBeat + n.durationBeats));
  return measureAtBeat(score, end - 0.01);
}
