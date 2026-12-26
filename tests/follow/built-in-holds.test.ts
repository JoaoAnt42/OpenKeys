// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BUILT_IN_SONGS } from '../../src/core/content/songs';
import type { FollowerFeedback } from '../../src/core/follow/types';
import type { TakeResult } from '../../src/core/judge/types';
import { builtInScore } from '../../src/core/progress/library';
import { tiedLengthBeats } from '../../src/core/score/events';
import { TempoMap } from '../../src/core/score/tempo';
import type { NoteEvent, Score } from '../../src/core/types';
import { sessionHarness } from './harness';

const SONGS = [
  { id: 'gymnopedie', variant: 'easy' },
  { id: 'gymnopedie', variant: 'full' },
  { id: 'ode', variant: 'full' },
] as const;

const RELEASE_GAP = 0.01;

function asWritten(score: Score, timeAt: (beat: number) => number): NoteEvent[] {
  const strikes = new Map<string, { midi: number; start: number; end: number }>();
  for (const n of score.notes.filter((x) => !x.tiedFromPrevious)) {
    const id = `${n.midi}@${n.startBeat}`;
    const end = n.startBeat + tiedLengthBeats(score.notes, n);
    strikes.set(id, { midi: n.midi, start: n.startBeat, end: Math.max(end, strikes.get(id)?.end ?? end) });
  }
  const inOrder = [...strikes.values()].sort((a, b) => a.start - b.start);
  return inOrder
    .flatMap((strike, i) => {
      const again = inOrder.slice(i + 1).find((other) => other.midi === strike.midi);
      const common = { midi: strike.midi, confidence: 1, source: 'midi' as const };
      return [
        { kind: 'noteOn' as const, time: timeAt(strike.start), velocity: 0.6, ...common },
        { kind: 'noteOff' as const, time: timeAt(Math.min(strike.end, again?.start ?? Infinity)) - RELEASE_GAP, velocity: 0, ...common },
      ];
    })
    .sort((a, b) => a.time - b.time);
}

async function playThrough(mode: 'playalong' | 'wait', score: Score) {
  const h = sessionHarness(score, { mode, hands: 'both' });
  const marks: Extract<FollowerFeedback, { type: 'hold' }>[] = [];
  let wrongs = 0;
  let finished: TakeResult | null = null;
  h.s.feedback.on((fb) => {
    if (fb.type === 'hold') marks.push(fb);
    if (fb.type === 'wrong') wrongs++;
  });
  h.s.finished.on((r) => (finished = r));
  h.s.start();
  const tm = new TempoMap(score.tempoMap);
  const first = h.now() + 1;
  const events = asWritten(score, mode === 'playalong' ? (b) => h.player.timeline.timeAt(b) : (b) => first + tm.durationSec(0, b));
  for (const e of events) {
    h.runTo(e.time);
    h.bus.push(e);
  }
  h.runTo(events[events.length - 1].time + 3);
  await Promise.resolve();
  const notes = (finished as TakeResult | null)?.notes ?? [];
  const beatOf = (noteId: string) => score.notes.find((n) => n.id === noteId)!.startBeat;
  return {
    finished: finished !== null,
    wrongs,
    marks: marks.map((m) => `${m.verdict} ${m.midi} at beat ${beatOf(m.noteId)}`),
    notHeldWell: notes.filter((n) => n.hold && n.hold !== 'ok').map((n) => `${n.hold} ${n.midi} at beat ${n.startBeat}`),
    judged: notes.some((n) => n.hold),
  };
}

describe.each(['playalong', 'wait'] as const)('built-in songs played as written in %s', (mode) => {
  it.each(SONGS)('$id ($variant) gets no hold marks', async ({ id, variant }) => {
    const score = builtInScore(BUILT_IN_SONGS.find((s) => s.id === id)!, variant);

    expect(await playThrough(mode, score)).toEqual({ finished: true, wrongs: 0, marks: [], notHeldWell: [], judged: true });
  });
});
