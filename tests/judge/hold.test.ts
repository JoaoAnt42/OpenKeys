import { describe, expect, it } from 'vitest';
import { createHoldRules, HoldTracker, type HoldRule } from '../../src/core/judge/hold';
import { TIMING_PRESETS } from '../../src/core/judge/windows';
import type { NoteEvent } from '../../src/core/types';
import { piece, type Written } from '../synth';

const RULE: HoldRule = { written: 2, tolerance: 0.65, shortest: 1.35, endBeat: 4, reachable: true };

const common = { confidence: 1, source: 'midi' as const };
const on = (time: number): NoteEvent => ({ kind: 'noteOn', midi: 60, time, velocity: 0.6, ...common });
const off = (time: number): NoteEvent => ({ kind: 'noteOff', midi: 60, time, velocity: 0, ...common });
const pedal = (time: number, velocity: number): NoteEvent => ({ kind: 'pedal', midi: 64, time, velocity, ...common });
const short = (time: number) => ({ noteId: 'n0', midi: 60, verdict: 'short', time });

function pressed({ pedalDown = false, rule = RULE } = {}): HoldTracker {
  const tracker = new HoldTracker({ pedalDown, judgeLong: true });
  tracker.event(on(10));
  tracker.attach({ noteId: 'n0', midi: 60, time: 10, from: 10, rule, timed: true });
  return tracker;
}

describe('hold tracker with the sustain pedal', () => {
  it('counts a released key as held until the pedal comes up', () => {
    const early = pressed();
    early.event(pedal(10.2, 1));
    expect(early.event(off(10.5))).toEqual([]);
    expect(early.event(pedal(11, 0))).toEqual([short(11)]);
    expect(early.verdictAt(60, 10, RULE)).toBe('short');

    const enough = pressed();
    enough.event(pedal(10.2, 1));
    expect(enough.event(off(10.5))).toEqual([]);
    expect(enough.tick(14)).toEqual([]);
    expect(enough.event(pedal(14, 0))).toEqual([]);
    expect(enough.verdictAt(60, 10, RULE)).toBe('ok');
  });

  it('ends the pedalled sound when the key is pressed again', () => {
    const early = pressed();
    early.event(pedal(10.2, 1));
    early.event(off(10.5));
    expect(early.event(on(11))).toEqual([short(11)]);
    expect(early.verdictAt(60, 10, RULE)).toBe('short');

    const enough = pressed();
    enough.event(pedal(10.2, 1));
    enough.event(off(10.5));
    expect(enough.event(on(11.5))).toEqual([]);
    expect(enough.verdictAt(60, 10, RULE)).toBe('ok');
  });

  it('honours a pedal that was already down at the start', () => {
    const down = pressed({ pedalDown: true });
    expect(down.event(off(10.5))).toEqual([]);
    expect(down.event(pedal(11, 0))).toEqual([short(11)]);

    const up = pressed({ pedalDown: false });
    expect(up.event(off(10.5))).toEqual([short(10.5)]);
  });
});

describe('notes the hand cannot keep holding', () => {
  it('is out of reach only when the same hand plays more than 14 semitones away before the note ends', () => {
    const held: Written = [0, 4, 60];
    const reachable = (right: Written[], left: Written[] = []) =>
      createHoldRules(piece(right, left).notes, TIMING_PRESETS.standard)('n0', 0.5)?.reachable;

    expect({
      fifteenAbove: reachable([held, [1, 1, 75]]),
      fifteenBelow: reachable([held, [1, 1, 45]]),
      fifteenAboveDuringTie: reachable([[0, 2, 60], [2, 2, 60, { tiedFromPrevious: true }], [3, 1, 75]]),
      fourteenAbove: reachable([held, [1, 1, 74]]),
      fourteenBelow: reachable([held, [1, 1, 46]]),
      otherHand: reachable([held], [[1, 1, 36]]),
      afterTheEnd: reachable([held, [4, 1, 75]]),
    }).toEqual({
      fifteenAbove: false,
      fifteenBelow: false,
      fifteenAboveDuringTie: false,
      fourteenAbove: true,
      fourteenBelow: true,
      otherHand: true,
      afterTheEnd: true,
    });
  });

  it('is never marked as let go early', () => {
    const outOfReach = { ...RULE, reachable: false };
    const excused = pressed({ rule: outOfReach });
    expect(excused.event(off(10.5))).toEqual([]);
    expect(excused.verdictAt(60, 10, outOfReach)).toBe('ok');

    const inReach = pressed();
    expect(inReach.event(off(10.5))).toEqual([short(10.5)]);
    expect(inReach.verdictAt(60, 10, RULE)).toBe('short');
  });
});
