import { describe, expect, it } from 'vitest';
import { summarizeTake, type TakeMeta } from '../../src/core/judge/scoring';
import type { HoldVerdict, NoteResult, TimingVerdict } from '../../src/core/judge/types';
import { piece, type Written } from '../synth';

const SCORE = piece(Array.from({ length: 10 }, (_, i): Written => [i * 2, 2, 60 + i]));
const META: TakeMeta = { scoreId: SCORE.id, mode: 'playalong', hands: 'R', tempoFactor: 1, source: 'midi', startedAt: 0, durationSec: 10, timingJudged: true };
const MIXED: (HoldVerdict | undefined)[] = ['long', 'ok', 'short', 'ok', 'short', 'ok', 'long', undefined, 'long', undefined];

function take(holds: readonly (HoldVerdict | undefined)[], verdicts: readonly TimingVerdict[] = []) {
  const results = SCORE.notes.map((n, i): NoteResult => ({
    noteId: n.id,
    midi: n.midi,
    hand: n.hand,
    measure: n.measure,
    startBeat: n.startBeat,
    verdict: verdicts[i] ?? 'perfect',
    offsetMs: 0,
    confidence: 1,
    ...(holds[i] && { hold: holds[i] }),
  }));
  return summarizeTake(SCORE, results, [], META);
}

describe('hold figure in the take result', () => {
  it('is the share of judged long notes held well, and null when none was judged', () => {
    const mixed = take(MIXED);
    expect(mixed.hold).toBe(3 / 8);
    expect(mixed.notes.filter((r) => r.hold === 'short')).toHaveLength(2);
    expect(mixed.notes.filter((r) => r.hold === 'long')).toHaveLength(3);
    expect(take(MIXED.map((h) => h && 'short')).hold).toBe(0);
    expect(take([]).hold).toBeNull();
  });

  it('gives the hold tip for notes let go early, not for notes held too long', () => {
    expect(take(MIXED).coaching).toContain('Hold the long notes for their full value (bars 2–3).');
    expect(take(MIXED.map((h) => h && (h === 'short' ? 'long' : h))).coaching.join(' ')).not.toContain('Hold the long notes');
  });

  it('leaves stars, accuracy and timing alone', () => {
    const verdicts: TimingVerdict[] = ['late', 'good', 'wrong'];
    const good = take(MIXED.map((h) => h && 'ok'), verdicts);
    const bad = take(MIXED.map((h, i) => h && (i % 2 ? 'long' : 'short')), verdicts);
    expect([good.hold, bad.hold]).toEqual([1, 0]);
    expect({ stars: bad.stars, accuracy: bad.accuracy, timing: bad.timing }).toEqual({ stars: good.stars, accuracy: good.accuracy, timing: good.timing });
  });
});
