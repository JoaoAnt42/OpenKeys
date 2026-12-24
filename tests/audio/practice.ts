import type { NoteEvent, Score, ScoreNote } from '../../src/core/types';
import { MicAnalyzer, defaultAnalyzerConfig } from '../../src/core/input/mic/analyzer';
import { PianoDetector } from '../../src/core/input/mic/piano';
import { DEFAULT_DETECTOR_PARAMS } from '../../src/core/input/mic/params';
import { WaitFollower } from '../../src/core/follow/wait';
import { buildMoments, buildScoreEvents } from '../../src/core/score/events';
import { SR, quanta, type RenderNote } from './synth';

export interface WaitRun {
  hits: { time: number; midi: number }[];
  wrongs: { time: number; midi: number }[];
  /** Events recognised while they were being played, of `total`. */
  recognised: number;
  total: number;
}

/** When a scripted performance plays each event, so one missed event doesn't hide the rest. */
export interface Pace {
  start: number;
  gap: number;
}

/** The end of the time an event has to be recognised in: just after the next one is played. */
type Deadline = (index: number) => number;

/** Wait mode on microphone audio, wired as the practice screen does it. */
export function waitOnMic(notes: readonly ScoreNote[], audio: Float32Array, pace?: Pace | Deadline): WaitRun {
  const deadline = typeof pace === 'function' ? pace : pace && ((i: number) => pace.start + (i + 1) * pace.gap - 0.05);
  const struck = new Map<number, number>();
  const follower = new WaitFollower(notes, {
    chordWindow: 0.12,
    minConfidence: DEFAULT_DETECTOR_PARAMS.confidenceThreshold,
    loop: false,
    isHeld: (m, now) => now - (struck.get(m) ?? -Infinity) < 1.2,
  });
  const analyzer = new MicAnalyzer({ ...defaultAnalyzerConfig(SR), spectrumEvery: 2 });
  const detector = new PianoDetector({ expected: (t) => follower.expectedNear(t) });
  const run: WaitRun = { hits: [], wrongs: [], recognised: 0, total: follower.moments.length };
  let missed = 0;
  const hear = (e: NoteEvent) => {
    if (e.kind === 'noteOn') struck.set(e.midi, e.time);
    else struck.delete(e.midi);
    for (const x of follower.onNote(e)) {
      if (x.type === 'hit') run.hits.push({ time: x.time, midi: x.midi });
      if (x.type === 'wrong') run.wrongs.push({ time: x.time, midi: x.midi });
    }
  };
  for (const q of quanta(audio)) {
    for (const f of analyzer.push(q.block, q.endTime)) {
      if (deadline && follower.current && f.time > deadline(follower.index)) {
        missed++;
        follower.skip(f.time);
      }
      detector.push(f).forEach(hear);
    }
  }
  run.recognised = follower.index - missed;
  return run;
}

/** The first `count` events of a piece, played correctly at a steady pace. */
export function playEvents(score: Score, hands: 'R' | 'both', count: number, pace: Pace): { notes: ScoreNote[]; performance: RenderNote[]; total: number } {
  const all = score.notes.filter((n) => hands === 'both' || n.hand === 'R');
  const events = buildMoments(buildScoreEvents(all)).slice(0, count);
  const ids = new Set(events.flatMap((e) => e.notes.map((n) => n.id)));
  const performance = events.flatMap((e, i) => e.notes.map((n, k) => ({ midi: n.midi, start: pace.start + i * pace.gap + k * 0.008, dur: pace.gap * 0.8, velocity: 0.6 })));
  return { notes: all.filter((n) => ids.has(n.id)), performance, total: pace.start + events.length * pace.gap + 1 };
}
