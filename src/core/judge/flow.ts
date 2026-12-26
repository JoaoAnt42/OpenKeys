import type { ScoreNote } from '../types';
import { median } from '../music';
import { buildMoments, buildScoreEvents } from '../score/events';
import { regressionSlope } from './dynamics';
import type { NoteResult } from './types';
import { classifyOffset, HIT_VERDICTS, TIMING_WEIGHT, type TimingWindows } from './windows';

const HESITATION_SHARE = 0.25;
const MIN_PACE_TRANSITIONS = 3;
const FIT_REACH = 4;
const MIN_FIT_NEIGHBOURS = 3;

export interface Flow {
  rhythm: number | null;
  transitions: number | null;
  hesitations: number;
  /** Median of played gap / written gap at 100% tempo. */
  pace: number | null;
}

export interface FlowOptions {
  mode: string;
  /** Written time at 100% tempo. */
  secAt: (beat: number) => number;
  windows: (n: ScoreNote) => TimingWindows;
  tempoFactor: number;
}

interface Moment {
  hits: { note: ScoreNote; result: NoteResult }[];
  written: number;
  time: number;
  good: number;
  replayed: boolean;
  stalled: boolean;
}

export function judgeFlow(notes: readonly ScoreNote[], results: readonly NoteResult[], opts: FlowOptions): Flow {
  const moments = playedMoments(notes, results, opts);
  const gaps: { to: Moment; played: number; written: number; room: number }[] = [];
  for (let i = 1; i < moments.length; i++) {
    const from = moments[i - 1];
    const to = moments[i];
    if (from.replayed || from.time === Infinity || to.time === Infinity) continue;
    gaps.push({ to, played: to.time - from.time, written: to.written - from.written, room: from.good + to.good });
  }
  const pace = gaps.length >= MIN_PACE_TRANSITIONS ? median(gaps.map((g) => g.played / g.written)) : null;
  const atTempo = opts.mode === 'playalong' || opts.mode === 'loop';
  const takePace = atTempo ? 1 / opts.tempoFactor : pace;

  let hesitations = 0;
  if (takePace !== null) {
    for (const g of gaps) {
      const paced = g.written * takePace;
      if (g.played - paced <= Math.max(HESITATION_SHARE * paced, g.room)) continue;
      g.to.stalled = true;
      hesitations++;
    }
  }

  return {
    rhythm: opts.mode === 'wait' ? null : mean(opts.mode === 'followme' ? followedWeights(moments, opts) : results.filter((r) => HIT_VERDICTS.has(r.verdict)).map((r) => rhythmWeight(r.verdict))),
    transitions: takePace === null || !gaps.length ? null : 1 - hesitations / gaps.length,
    hesitations,
    pace,
  };
}

function playedMoments(notes: readonly ScoreNote[], results: readonly NoteResult[], opts: FlowOptions): Moment[] {
  const byId = new Map(results.map((r) => [r.noteId, r]));
  return buildMoments(buildScoreEvents(notes))
    .filter((m) => !m.notes.some((n) => n.grace))
    .map((m) => {
      const played = m.notes.flatMap((note) => {
        const result = byId.get(note.id);
        return result ? [{ note, result }] : [];
      });
      const hits = played.filter((p) => HIT_VERDICTS.has(p.result.verdict) && p.result.playedTime !== undefined);
      return {
        hits,
        written: opts.secAt(m.startBeat),
        time: Math.min(...hits.map((p) => p.result.playedTime!)),
        good: Math.max(...m.notes.map((n) => opts.windows(n).good)),
        replayed: opts.mode === 'wait' && played.some((p) => p.result.hold === 'short'),
        stalled: false,
      };
    });
}

/** Follow me has no beat to compare with, so each note is timed against the pace of the notes around it. */
function followedWeights(moments: readonly Moment[], opts: FlowOptions): number[] {
  const timed = moments.filter((m) => m.time !== Infinity);
  const weights: number[] = [];
  for (let i = 0; i < timed.length; i++) {
    const near: Moment[] = [];
    for (let j = i - 1; j >= Math.max(0, i - FIT_REACH) && !timed[j + 1].stalled; j--) near.push(timed[j]);
    for (let j = i + 1; j <= Math.min(timed.length - 1, i + FIT_REACH) && !timed[j].stalled; j++) near.push(timed[j]);
    if (near.length < MIN_FIT_NEIGHBOURS) continue;
    const xs = near.map((m) => m.written);
    const ys = near.map((m) => m.time);
    const due = mean(ys)! + regressionSlope(xs, ys) * (timed[i].written - mean(xs)!);
    for (const { note, result } of timed[i].hits) weights.push(rhythmWeight(classifyOffset(result.playedTime! - due, opts.windows(note))));
  }
  return weights;
}

function rhythmWeight(verdict: NoteResult['verdict']): number {
  return Math.min(1, TIMING_WEIGHT[verdict] / TIMING_WEIGHT.good);
}

function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
}
