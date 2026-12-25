import type { Score } from '../types';
import { trackBeats } from './beats';
import { notesToScore, type TimedNote } from './fromNotes';
import { ImportError } from './musicxml';
import { buildMeasures, measureAtBeat } from './tempo';

const OVERTONES = [12, 19, 24, 28, 31];
const OVERTONE_WINDOW_SEC = 0.06;
const RING_WINDOW_SEC = 0.35;

const loudness = (n: TimedNote) => n.velocity ?? 0.7;

/** Drops what a transcription hears but nobody played: overtones and notes still ringing. */
export function cleanNotes(notes: TimedNote[]): TimedNote[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const previous = new Map<number, TimedNote>();
  let near = 0;
  return sorted.filter((n) => {
    const before = previous.get(n.midi);
    previous.set(n.midi, n);
    if (before && n.start - before.start < RING_WINDOW_SEC && loudness(n) < 0.9 * loudness(before)) return false;
    while (sorted[near].start < n.start - OVERTONE_WINDOW_SEC) near++;
    for (let i = near; i < sorted.length && sorted[i].start <= n.start + OVERTONE_WINDOW_SEC; i++) {
      if (OVERTONES.includes(n.midi - sorted[i].midi) && loudness(n) < 0.7 * loudness(sorted[i])) return false;
    }
    return true;
  });
}

export function recordingToScore(notes: TimedNote[], opts: { title: string; splitPoint?: number }): Score {
  const cleaned = cleanNotes(notes);
  if (cleaned.length === 0) throw new ImportError('No notes found in the recording.');
  return notesToScore(cleaned, { ...opts, beats: trackBeats(cleaned), tags: ['recording'] });
}

export function withBeatsPerBar(score: Score, beats: 2 | 3 | 4): Score {
  const timeSignatures = [{ beat: 0, numerator: beats, denominator: 4 }];
  const end = Math.max(1, ...score.notes.map((n) => n.startBeat + n.durationBeats));
  const measures = buildMeasures(timeSignatures, end);
  const notes = score.notes.map((n) => ({ ...n, measure: measureAtBeat({ measures }, n.startBeat + 1e-6) }));
  return { ...score, timeSignatures, measures, notes };
}
