import { describe, expect, it } from 'vitest';
import type { FollowerFeedback } from '../src/core/follow/types';
import { feedbackText } from '../src/ui/practice/feedbackCopy';
import { piece } from './synth';

describe('live feedback about holding and pressing', () => {
  it('names the note held badly and says an early or late timing is about the press', () => {
    const cMajor = piece([[0, 2, 60]]);
    const fMajor = { ...cMajor, keySignatures: [{ beat: 0, fifths: -1, mode: 'major' as const }] };
    const text = (fb: FollowerFeedback, score = cMajor) => feedbackText(fb, score, 0);
    const hit = { type: 'hit', noteId: 'n0', midi: 60, time: 1 } as const;

    expect({
      short: text({ type: 'hold', noteId: 'n0', midi: 60, verdict: 'short', time: 1 }),
      long: text({ type: 'hold', noteId: 'n0', midi: 70, verdict: 'long', time: 1 }, fMajor),
      early: text({ ...hit, verdict: 'early' }),
      late: text({ ...hit, verdict: 'late' }),
    }).toEqual({
      short: 'Hold C4 longer',
      long: 'Let go of B♭4 sooner',
      early: 'Pressed a touch early: wait for the beat',
      late: 'Pressed a little late: look ahead',
    });
  });
});
