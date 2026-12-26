import { describe, expect, it } from 'vitest';
import { PracticeSession, type SessionConfig } from '../../src/core/session';
import { Player, type TickSource } from '../../src/core/playback/player';
import { RecordingSink } from '../../src/core/playback/sink';
import type { FollowMeFollower } from '../../src/core/follow/followme';
import type { TakeResult } from '../../src/core/judge/types';
import type { InputSource, NoteEvent, Score } from '../../src/core/types';
import { piece, type Written } from '../synth';

class Ticks implements TickSource {
  cbs = new Set<() => void>();
  onTick(cb: () => void) {
    this.cbs.add(cb);
    return () => this.cbs.delete(cb);
  }
  run() {
    for (const cb of [...this.cbs]) cb();
  }
}

const base: SessionConfig = {
  mode: 'playalong',
  hands: 'both',
  tempoFactor: 1,
  range: null,
  loop: false,
  ramp: { enabled: false, start: 0.6, step: 0.05, target: 1 },
  preset: 'standard',
  source: 'midi',
  accompaniment: false,
  appAudioAllowed: true,
  metronome: false,
  subdivision: 1,
  countInBars: 0,
  chordWindow: 0.12,
  confidenceThreshold: 0.55,
};

interface Key {
  time: number;
  kind: 'noteOn' | 'noteOff';
  midi: number;
  abrupt?: boolean;
}

interface Mark {
  noteId: string;
  midi: number;
  verdict: 'short' | 'long';
  time: number;
  at: number;
  down: boolean;
}

const key = (midi: number, from: number, to: number, abrupt?: boolean): Key[] => [
  { time: from, kind: 'noteOn', midi },
  { time: to, kind: 'noteOff', midi, abrupt },
];

function harness(cfg: Partial<SessionConfig>, score: Score) {
  let t = 1;
  const ticks = new Ticks();
  const sink = new RecordingSink();
  const player = new Player(() => t, ticks, sink, sink);
  player.setScore(score);
  const down = new Set<number>();
  const config = { ...base, ...cfg };
  const s = new PracticeSession(score, config, {
    player,
    now: () => t,
    onTick: (cb) => ticks.onTick(cb),
    isHeld: (midi) => down.has(midi),
    pedalDown: () => false,
    playNow: () => {},
  });
  const marks: Mark[] = [];
  s.feedback.on((fb) => {
    if (fb.type === 'hold') marks.push({ noteId: fb.noteId, midi: fb.midi, verdict: fb.verdict, time: fb.time, at: t, down: down.has(fb.midi) });
  });
  const queue: Key[] = [];
  const send = (k: Key) => {
    if (k.kind === 'noteOn') down.add(k.midi);
    else down.delete(k.midi);
    const e: NoteEvent = {
      kind: k.kind,
      midi: k.midi,
      time: k.time,
      velocity: k.kind === 'noteOn' ? 0.6 : 0,
      confidence: 1,
      source: config.source,
      abrupt: k.abrupt,
    };
    s.handleNote(e);
  };
  const play = (...keys: Key[]) => {
    queue.push(...keys);
    queue.sort((a, b) => a.time - b.time);
  };
  const runTo = (until: number) => {
    while (t < until) {
      t += 0.01;
      while (queue.length && queue[0].time <= t) send(queue.shift()!);
      ticks.run();
    }
  };
  const start = () => {
    s.start();
    return player.timeline.isEmpty ? t + 1 : player.timeline.timeAt(0);
  };
  const id = (midi: number) => score.notes.find((n) => n.midi === midi)!.id;
  return { s, marks, play, runTo, start, id, now: () => t };
}

const holdOf = (result: TakeResult | null, noteId: string) => result?.notes.find((n) => n.noteId === noteId)?.hold;

const verdicts = (marks: Mark[]) => marks.map((m) => [m.midi, m.verdict]);

describe.each(['playalong', 'loop'] as const)('holds in %s', (mode) => {
  it('marks a note let go too early when the key comes up', () => {
    const h = harness({ mode }, piece([[0, 4, 60], [4, 4, 62], [12, 1, 64]]));
    const start = h.start();
    h.play(...key(60, start, start + 1.2), ...key(62, start + 2, start + 3.6));
    h.runTo(start + 5);
    const result = h.s.stop();

    expect(h.marks).toMatchObject([{ noteId: h.id(60), midi: 60, verdict: 'short', time: start + 1.2, down: false }]);
    expect(h.marks[0].at).toBeLessThan(start + 1.25);
    expect({ early: holdOf(result, h.id(60)), held: holdOf(result, h.id(62)) }).toEqual({ early: 'short', held: 'ok' });
  });

  it('marks a note held too long once, while the key is still down', () => {
    const h = harness({ mode }, piece([[0, 2, 60], [6, 2, 62], [12, 1, 64]]));
    const start = h.start();
    h.play(...key(60, start, start + 2.5), ...key(62, start + 3, start + 4.2));
    h.runTo(start + 1.2);
    expect(h.marks).toEqual([]);
    h.runTo(start + 5);
    const result = h.s.stop();

    expect(h.marks).toMatchObject([{ noteId: h.id(60), midi: 60, verdict: 'long', down: true }]);
    expect({ overheld: holdOf(result, h.id(60)), held: holdOf(result, h.id(62)) }).toEqual({ overheld: 'long', held: 'ok' });
  });
});

describe('holds across a loop restart', () => {
  it('judges a note held over the restart by its real release', () => {
    const run = (releaseAfter: number) => {
      const h = harness({ mode: 'loop' }, piece([[0, 2, 60], [6, 2, 62]]));
      const start = h.start();
      h.play(...key(62, start + 3, start + releaseAfter));
      h.runTo(start + 6);
      return { marks: h.marks, hold: holdOf(h.s.stop(), h.id(62)) };
    };

    const released = run(4.2);
    expect(released.marks).toEqual([]);
    expect(released.hold).toBe('ok');

    const kept = run(5.5);
    expect(kept.marks).toMatchObject([{ midi: 62, verdict: 'long', down: true }]);
  });
});

describe('holds in follow me', () => {
  const warmUp: Written[] = Array.from({ length: 12 }, (_, i) => [i, 1, 60 + (i % 5)]);

  function warmedUp(right: Written[], left: Written[] = []) {
    const h = harness({ mode: 'followme' }, piece([...warmUp, ...right], left));
    const start = h.start();
    h.play(...warmUp.flatMap(([beat, , midi]) => key(midi, start + beat, start + beat + 0.9)));
    h.runTo(start + 11.95);
    expect((h.s.currentFollower as FollowMeFollower).localSecPerBeat).toBeGreaterThan(0.95);
    return { ...h, at: start + 12 };
  }

  it('marks an early release against the tempo the player is keeping', () => {
    const h = warmedUp([[12, 4, 70], [16, 4, 72], [20, 4, 74]]);
    h.play(...key(70, h.at, h.at + 2), ...key(72, h.at + 4, h.at + 7.5));
    h.runTo(h.at + 8);
    const result = h.s.stop();

    expect(h.marks).toMatchObject([{ noteId: h.id(70), midi: 70, verdict: 'short', time: h.at + 2, down: false }]);
    expect({ early: holdOf(result, h.id(70)), held: holdOf(result, h.id(72)) }).toEqual({ early: 'short', held: 'ok' });
  });

  it('marks long only when the key stays down after moving past the end of the note', () => {
    const h = warmedUp(
      [[12, 1, 72], [13, 1, 74], [14, 1, 76], [15, 1, 77], [24, 1, 84]],
      [[12, 4, 48], [16, 4, 50], [20, 4, 52]],
    );
    const second = h.at + 9;
    const third = second + 9;
    h.play(
      ...key(48, h.at, second + 0.9),
      ...[72, 74, 76, 77].flatMap((midi, i) => key(midi, h.at + i, h.at + i + 0.9)),
      ...key(50, second, third + 2.5),
      ...key(52, third, third + 8),
    );
    h.runTo(third + 0.9);
    expect(h.marks).toEqual([]);
    h.runTo(third + 3.5);
    const result = h.s.stop();

    expect(h.marks).toMatchObject([{ noteId: h.id(50), midi: 50, verdict: 'long', down: true }]);
    expect({ movedOn: holdOf(result, h.id(48)), stayed: holdOf(result, h.id(50)) }).toEqual({ movedOn: 'ok', stayed: 'long' });
  });
});

describe('holds with the microphone', () => {
  const source: InputSource = 'mic';
  const score = () => piece([[0, 2, 60], [4, 2, 62], [12, 1, 64]]);

  it('judges only an abrupt early release in play along, and never long', () => {
    const overheld = (mode: 'wait' | 'playalong' | 'loop' | 'followme') => {
      const h = harness({ mode, source }, score());
      const start = h.start();
      h.play(...key(60, start, start + 5, true), ...key(62, start + 2, start + 3, true));
      h.runTo(start + 0.05);
      const nextAfterPress = h.s.upcoming(h.now())[0]?.notes[0].midi;
      h.runTo(start + 6);
      return { marks: verdicts(h.marks), nextAfterPress };
    };
    const earlyRelease = (abrupt: boolean) => {
      const h = harness({ mode: 'playalong', source }, score());
      const start = h.start();
      h.play(...key(60, start, start + 0.3, abrupt));
      h.runTo(start + 3);
      return { marks: verdicts(h.marks), hold: holdOf(h.s.stop(), h.id(60)) };
    };

    expect({
      wait: overheld('wait'),
      playalong: overheld('playalong').marks,
      loop: overheld('loop').marks,
      followme: overheld('followme').marks,
      abrupt: earlyRelease(true),
      fading: earlyRelease(false).marks,
    }).toEqual({
      wait: { marks: [], nextAfterPress: 62 },
      playalong: [],
      loop: [],
      followme: [],
      abrupt: { marks: [[60, 'short']], hold: 'short' },
      fading: [],
    });
  });
});
