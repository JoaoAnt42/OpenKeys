import type { Score } from '../types';

export interface Phrase {
  text: string;
  startBeat: number;
  endBeat: number;
}

export function phrasesOf(_score: Score): Phrase[] {
  return [];
}

export function speechRate(_text: string, _seconds: number): number {
  return 1;
}
