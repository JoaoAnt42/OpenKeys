import { Midi } from '@tonejs/midi';
import type { Score, TimeSignature } from '../types';
import { median } from '../music';
import { buildMeasures, measureAtBeat, TempoMap } from './tempo';
import { assignHandsBySplit } from './hands';
import { makeId } from './ids';

export interface TimedNote {
  midi: number;
  /** seconds */
  start: number;
  duration: number;
  velocity?: number;
}

export const loudness = (n: TimedNote) => n.velocity ?? 0.7;

/**
 * Turns played/transcribed notes into a Score: estimates the tempo from inter-onset intervals
 * (or uses `bpm`), quantises to a 16th grid, and splits hands at middle C. With `beats` (beat times
 * in seconds) notes are placed between those instead, and the tempo follows them.
 */
export function notesToScore(
  notes: TimedNote[],
  opts: { title?: string; bpm?: number; splitPoint?: number; beats?: number[]; tags?: string[] } = {},
): Score {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const t0 = sorted[0]?.start ?? 0;
  const grid =
    opts.beats && opts.beats.length > 1
      ? trackedGrid(opts.beats, t0)
      : steadyGrid(opts.bpm ?? estimateBpm(sorted.map((n) => n.start)), t0);
  const raw = sorted.map((n) => ({
    midi: n.midi,
    startBeat: quantise(grid.position(n.start)) - grid.origin,
    durationBeats: Math.max(0.25, quantise(grid.length(n))),
    hand: 'unknown' as const as 'L' | 'R' | 'unknown',
    velocity: n.velocity,
  }));
  assignHandsBySplit(raw, opts.splitPoint ?? 60);
  return {
    id: makeId('take'),
    title: opts.title ?? 'My recording',
    source: 'json',
    tempoMap: grid.tempoMap,
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    ...inBars(raw.map((n, i) => ({ ...n, id: `n${i}` })), { beat: 0, numerator: 4, denominator: 4 }),
    tags: opts.tags,
  };
}

/** Lays notes out in bars of one time signature. */
export function inBars<T extends { startBeat: number; durationBeats: number }>(notes: T[], timeSignature: TimeSignature) {
  const timeSignatures = [timeSignature];
  const measures = buildMeasures(timeSignatures, notes.reduce((end, n) => Math.max(end, n.startBeat + n.durationBeats), 1));
  return { timeSignatures, measures, notes: notes.map((n) => ({ ...n, measure: measureAtBeat({ measures }, n.startBeat + 1e-6) })) };
}

const quantise = (beat: number) => Math.round(beat * 4) / 4;

function steadyGrid(bpm: number, t0: number) {
  const spb = 60 / bpm;
  return {
    origin: 0,
    position: (sec: number) => (sec - t0) / spb,
    length: (n: TimedNote) => n.duration / spb,
    tempoMap: [{ beat: 0, bpm: Math.round(bpm) }],
  };
}

function trackedGrid(beats: number[], t0: number) {
  const gaps = beats.slice(1).map((b, i) => b - beats[i]);
  const played = (from: number) => gaps.slice(from).map((gap, beat) => ({ beat, bpm: 60 / gap }));
  const tempo = new TempoMap(played(0));
  const position = (sec: number) => tempo.secToBeat(sec - beats[0]);
  const origin = Math.floor(quantise(position(t0)));
  const tempoMap = played(origin);
  tempoMap[0].bpm = Math.round(60 / median(gaps));
  return {
    origin,
    position,
    length: (n: TimedNote) => position(n.start + n.duration) - position(n.start),
    tempoMap,
  };
}

/** Rough tempo: the most common inter-onset interval folded into 60-140 bpm. */
export function estimateBpm(onsets: number[]): number {
  const iois: number[] = [];
  for (let i = 1; i < onsets.length; i++) {
    const d = onsets[i] - onsets[i - 1];
    if (d > 0.08 && d < 2) iois.push(d);
  }
  if (iois.length < 3) return 90;
  // Histogram of candidate beat lengths.
  const scores = new Map<number, number>();
  for (let bpm = 60; bpm <= 140; bpm += 2) {
    const beat = 60 / bpm;
    let s = 0;
    for (const d of iois) {
      const r = d / beat;
      const nearest = [0.5, 1, 1.5, 2, 3, 4].reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a));
      s += Math.exp(-((r - nearest) ** 2) / 0.01);
    }
    scores.set(bpm, s);
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export function notesToMidiFile(notes: TimedNote[], title = 'OpenKeys recording'): Uint8Array {
  const m = new Midi();
  m.header.setTempo(120);
  m.header.name = title;
  const t = m.addTrack();
  t.name = 'Piano';
  const t0 = Math.min(...notes.map((n) => n.start), 0);
  for (const n of notes) t.addNote({ midi: n.midi, time: n.start - t0, duration: Math.max(0.05, n.duration), velocity: n.velocity ?? 0.7 });
  return m.toArray();
}
