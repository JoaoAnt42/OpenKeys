import type { Score, ScoreNote } from '../types';
import { trackBeats } from './beats';
import { inBars, loudness, notesToScore, type TimedNote } from './fromNotes';
import { ImportError } from './musicxml';

const OVERTONES = [12, 19, 24, 28, 31];
const OVERTONE_WINDOW_SEC = 0.06;
const RING_WINDOW_SEC = 0.35;

/** Drops what a transcription hears but nobody played: overtones and notes still ringing. */
export function cleanNotes(notes: TimedNote[]): TimedNote[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const previous = new Map<number, TimedNote>();
  let near = 0;
  return sorted.filter((n) => {
    const before = previous.get(n.midi);
    if (before && n.start - before.start < RING_WINDOW_SEC && loudness(n) < 0.9 * loudness(before)) return false;
    while (sorted[near].start < n.start - OVERTONE_WINDOW_SEC) near++;
    for (let i = near; i < sorted.length && sorted[i].start <= n.start + OVERTONE_WINDOW_SEC; i++) {
      if (OVERTONES.includes(n.midi - sorted[i].midi) && loudness(n) < 0.7 * loudness(sorted[i])) return false;
    }
    previous.set(n.midi, n);
    return true;
  });
}

export function recordingToScore(notes: TimedNote[], opts: { title: string; splitPoint?: number }): Score {
  const cleaned = cleanNotes(notes);
  if (cleaned.length === 0) throw new ImportError('No notes found in the recording.');
  const score = notesToScore(cleaned, { ...opts, beats: trackBeats(cleaned), tags: ['recording'] });
  return { ...score, notes: onePerKeyAndBeat(score.notes) };
}

/** Two quick strikes of a key can round to the same 16th, and nobody can play both. */
function onePerKeyAndBeat(notes: ScoreNote[]): ScoreNote[] {
  const kept = new Map<string, ScoreNote>();
  for (const n of notes) {
    const key = `${n.midi}:${n.startBeat}`;
    const same = kept.get(key);
    kept.set(key, same ? { ...same, durationBeats: Math.max(same.durationBeats, n.durationBeats) } : n);
  }
  return [...kept.values()];
}

export function withBeatsPerBar(score: Score, beats: 2 | 3 | 4): Score {
  return { ...score, ...inBars(score.notes, { beat: 0, numerator: beats, denominator: 4 }) };
}
