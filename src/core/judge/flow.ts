import type { ScoreNote } from '../types';
import { mean } from '../music';
import { buildMoments, buildScoreEvents } from '../score/events';
import type { NoteResult } from './types';
import { classifyOffset, HIT_VERDICTS, TIMING_WEIGHT, type TimingWindows } from './windows';

const HESITATION_SHARE = 0.25;
const MIN_PACE_TRANSITIONS = 3;
const FIT_REACH = 4;
const MIN_FIT_NEIGHBOURS = 3;
/** Past this, small slips of the notes around it would add up to a false early or late. */
const MAX_FIT_GAIN = 2;

export interface Flow {
  rhythm: number | null;
  transitions: number | null;
  hesitations: number;
  /** Typical played gap / written gap at 100% tempo. */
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
  index: number;
  hits: { note: ScoreNote; result: NoteResult }[];
  written: number;
  time: number;
  pass?: number;
  good: number;
  replayed: boolean;
  stalled: boolean;
}

interface Gap {
  to: Moment;
  played: number;
  written: number;
  room: number;
  /** Nothing unplayed or wrong in between. */
  direct: boolean;
}

export function judgeFlow(notes: readonly ScoreNote[], results: readonly NoteResult[], opts: FlowOptions): Flow {
  const moments = playedMoments(notes, results, opts);
  const gaps = gapsBetween(moments);
  const direct = gaps.filter((g) => g.direct);
  const pace = typicalPace(direct.length >= MIN_PACE_TRANSITIONS ? direct : gaps);
  const takePace = opts.mode === 'playalong' || opts.mode === 'loop' ? 1 / opts.tempoFactor : pace;

  let hesitations = 0;
  if (takePace !== null) {
    for (const g of gaps) {
      const paced = g.written * takePace;
      if (g.played - paced <= Math.max(HESITATION_SHARE * paced, g.room)) continue;
      g.to.stalled = true;
      if (g.direct) hesitations++;
    }
  }

  const weights = rhythmWeights(moments, results, opts);
  return {
    rhythm: weights.length ? mean(weights) : null,
    transitions: takePace === null || !direct.length ? null : 1 - hesitations / direct.length,
    hesitations,
    pace,
  };
}

function playedMoments(notes: readonly ScoreNote[], results: readonly NoteResult[], opts: FlowOptions): Moment[] {
  const byId = new Map(results.map((r) => [r.noteId, r]));
  return buildMoments(buildScoreEvents(notes))
    .filter((m) => !m.notes.some((n) => n.grace))
    .map((m, index) => {
      const played = m.notes.flatMap((note) => {
        const result = byId.get(note.id);
        return result ? [{ note, result }] : [];
      });
      const hits = played.filter((p) => HIT_VERDICTS.has(p.result.verdict) && p.result.playedTime !== undefined).sort((a, b) => a.result.playedTime! - b.result.playedTime!);
      return {
        index,
        hits,
        written: opts.secAt(m.startBeat),
        time: hits[0]?.result.playedTime ?? Infinity,
        pass: hits[0]?.result.pass,
        good: Math.max(...m.notes.map((n) => opts.windows(n).good)),
        replayed: opts.mode === 'wait' && played.some((p) => p.result.hold === 'short'),
        stalled: false,
      };
    })
    .filter((m) => m.hits.length);
}

function gapsBetween(moments: readonly Moment[]): Gap[] {
  return moments.slice(1).flatMap((to, i) => {
    const from = moments[i];
    if (from.replayed || from.pass !== to.pass) return [];
    return [{ to, played: to.time - from.time, written: to.written - from.written, room: from.good + to.good, direct: to.index === from.index + 1 }];
  });
}

/** Weighted by length, so hands written a few ms apart don't decide the pace. */
function typicalPace(gaps: readonly Gap[]): number | null {
  if (gaps.length < MIN_PACE_TRANSITIONS) return null;
  const sorted = [...gaps].sort((a, b) => a.played / a.written - b.played / b.written);
  const half = gaps.reduce((sum, g) => sum + g.written, 0) / 2;
  let seen = 0;
  const middle = sorted.find((g) => (seen += g.written) >= half)!;
  return middle.played / middle.written;
}

function rhythmWeights(moments: readonly Moment[], results: readonly NoteResult[], opts: FlowOptions): number[] {
  if (opts.mode === 'wait') return [];
  if (opts.mode === 'followme') return followedWeights(moments, opts);
  return results.filter((r) => HIT_VERDICTS.has(r.verdict)).map((r) => rhythmWeight(r.verdict));
}

/** Follow me has no beat to compare with, so each note is timed against a line through the notes around it. */
function followedWeights(moments: readonly Moment[], opts: FlowOptions): number[] {
  return moments.flatMap((moment, i) => {
    const near: Moment[] = [];
    for (let j = i - 1; j >= Math.max(0, i - FIT_REACH) && !moments[j + 1].stalled; j--) near.push(moments[j]);
    for (let j = i + 1; j <= Math.min(moments.length - 1, i + FIT_REACH) && !moments[j].stalled; j++) near.push(moments[j]);
    if (near.length < MIN_FIT_NEIGHBOURS) return [];
    const centre = mean(near.map((m) => m.written));
    const spread = near.reduce((sum, m) => sum + (m.written - centre) ** 2, 0);
    const shares = near.map((m) => 1 / near.length + ((moment.written - centre) * (m.written - centre)) / spread);
    if (shares.reduce((sum, share) => sum + Math.abs(share), 0) > MAX_FIT_GAIN + 1e-6) return [];
    const due = near.reduce((sum, m, k) => sum + shares[k] * m.time, 0);
    return moment.hits.map(({ note, result }) => rhythmWeight(classifyOffset(result.playedTime! - due, opts.windows(note))));
  });
}

function rhythmWeight(verdict: NoteResult['verdict']): number {
  return Math.min(1, TIMING_WEIGHT[verdict] / TIMING_WEIGHT.good);
}
