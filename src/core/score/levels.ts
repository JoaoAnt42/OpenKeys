import type { Level, Score } from '../types';

export function deriveLevels(_score: Score): Score[] {
  return [];
}

export function levelId(_baseId: string, _level: Level): string {
  return '';
}

export function parseLevelId(_id: string): { baseId: string; level: Level } | null {
  return null;
}
