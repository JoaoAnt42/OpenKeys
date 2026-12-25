import type { Score } from '../types';
import { notesToScore, type TimedNote } from './fromNotes';

export function cleanNotes(_notes: TimedNote[]): TimedNote[] {
  return [];
}

export function recordingToScore(_notes: TimedNote[], opts: { title: string; splitPoint?: number }): Score {
  return notesToScore([], { title: opts.title });
}

export function withBeatsPerBar(score: Score, _beats: 2 | 3 | 4): Score {
  return score;
}
