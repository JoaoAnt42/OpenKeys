// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PracticeSession, type SessionConfig } from '../../src/core/session';
import { Player, type TickSource } from '../../src/core/playback/player';
import { RecordingSink } from '../../src/core/playback/sink';
import { BUILT_IN_SONGS } from '../../src/core/content/songs';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { buildMoments, buildScoreEvents, tiedLengthBeats } from '../../src/core/score/events';
import { TempoMap } from '../../src/core/score/tempo';
import type { TakeResult } from '../../src/core/judge/types';
import type { Score, ScoreNote } from '../../src/core/types';
import { odeRH, piece, type Written } from '../synth';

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

const MODES = ['wait', 'playalong', 'followme'] as const;
// Exact times land on Wait's hold clock, where float rounding would make a press count as early.
const PAST_ROUNDING = 1 + 1e-7;

interface Key {
  midi: number;
  on: number;
  off: number;
  velocity?: number;
}

async function take(score: Score, cfg: Partial<SessionConfig>, keys: Key[], stopAt?: number): Promise<TakeResult | null> {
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
  s.start();
  const origin = player.timeline.isEmpty ? t + 1 : player.timeline.timeAt(s.rangeStartBeat);
  const events = keys
    .flatMap((k) => {
      const again = Math.min(...keys.filter((x) => x.midi === k.midi && x.on > k.on).map((x) => x.on));
      return [
        { kind: 'noteOn' as const, midi: k.midi, time: origin + k.on * PAST_ROUNDING, velocity: k.velocity ?? 0.6 },
        { kind: 'noteOff' as const, midi: k.midi, time: origin + Math.min(k.off, again - 0.01) * PAST_ROUNDING, velocity: 0 },
      ];
    })
    .sort((a, b) => a.time - b.time || (a.kind === 'noteOff' ? -1 : 1));
  const selfPaced = config.mode === 'wait' || config.mode === 'followme';
  const until = stopAt !== undefined ? origin + stopAt : selfPaced ? events[events.length - 1].time + 1 : Infinity;
  let next = 0;
  while (t < until && s.state !== 'finished') {
    t += 0.025;
    while (next < events.length && events[next].time <= Math.min(t, until)) {
      const e = events[next++];
      if (e.kind === 'noteOn') down.add(e.midi);
      else down.delete(e.midi);
      s.handleNote({ ...e, confidence: 1, source: config.source });
    }
    ticks.run();
    if (selfPaced && s.currentFollower?.done) await null;
  }
  return s.stop();
}

function exact(score: Score, velocity: (n: ScoreNote) => number = () => 0.6): Key[] {
  const tm = new TempoMap(score.tempoMap);
  return buildMoments(buildScoreEvents(score.notes))
    .flatMap((m) => m.notes)
    .map((n) => ({
      midi: n.midi,
      on: tm.beatToSec(n.startBeat),
      off: tm.beatToSec(n.startBeat + tiedLengthBeats(score.notes, n)),
      velocity: velocity(n),
    }));
}

const shift = (keys: Key[], by: (i: number) => number) => keys.map((k, i) => ({ ...k, on: k.on + by(i), off: k.off + by(i) }));

const stretch = (keys: Key[], by: number) => keys.map((k) => ({ ...k, on: k.on * by, off: k.off * by }));

const press = (midi: number, on: number): Key => ({ midi, on, off: on + 0.02 });

function withCrescendos(score: Score) {
  return (n: ScoreNote) => {
    const written = n.velocity ?? 0.6;
    const h = score.hairpins?.find(
      (x) => (x.hand === 'unknown' || x.hand === n.hand) && n.startBeat >= x.startBeat - 1e-6 && n.startBeat <= x.endBeat + 1e-6,
    );
    if (!h) return written;
    const ramp = -0.1 + (0.2 * (n.startBeat - h.startBeat)) / (h.endBeat - h.startBeat);
    return written + (h.type === 'crescendo' ? ramp : -ramp);
  };
}

const quarters = () => piece(Array.from({ length: 8 }, (_, i): Written => [i, 1, 60 + i]));

describe('take score', () => {
  it('gives every judged take a whole number from 0 to 100 and says why it is practice', async () => {
    const right: Written[] = Array.from({ length: 8 }, (_, i) => [i, 1, 60 + i]);
    const score = piece(right, [
      [0, 4, 40],
      [4, 4, 43],
    ]);
    const sloppy = (keys: Key[]) => [...shift(keys, (i) => (i === 6 ? 0.12 : 0)), press(90, 0.96)];
    const both = sloppy(exact(score));
    const rightOnly = sloppy(exact(piece(right)));
    const firstBar = sloppy(exact(score).filter((k) => k.on < 2));
    const twice = [...both, ...shift(exact(score), () => 4)];
    const cases: Record<string, [Partial<SessionConfig>, Key[], string[], number?]> = {
      wait: [{ mode: 'wait' }, both, ['mode']],
      playAlong: [{}, both, []],
      followMe: [{ mode: 'followme' }, both, []],
      followMeNearlyAtSpeed: [{ mode: 'followme' }, stretch(both, 1.05), []],
      loopDrill: [{ mode: 'loop' }, twice, ['mode'], 9.5],
      looping: [{ loop: true }, twice, ['mode'], 9.5],
      rhythmDrill: [{ anyPitch: true }, both, ['mode']],
      oneHand: [{ hands: 'R' }, rightOnly, ['part']],
      passage: [{ range: { startMeasure: 0, endMeasure: 0 } }, firstBar, ['part']],
      slowPlayAlong: [{ tempoFactor: 0.8 }, stretch(both, 1.25), ['slow']],
      slowFollowMe: [{ mode: 'followme' }, stretch(both, 1.5), ['slow']],
    };

    const got: Record<string, unknown> = {};
    for (const [name, [cfg, keys, , stopAt]] of Object.entries(cases)) {
      const r = await take(score, cfg, keys, stopAt);
      got[name] = {
        whole: Number.isInteger(r?.score) && r!.score >= 0 && r!.score <= 100,
        practice: r?.practice,
      };
    }

    expect(got).toEqual(Object.fromEntries(Object.entries(cases).map(([name, c]) => [name, { whole: true, practice: c[2] }])));
    expect(await take(score, { mode: 'listen' }, both)).toBeNull();
  });

  it('gives 100 to an exact take of every built-in arrangement in wait, play along and follow me', async () => {
    const off: string[] = [];
    for (const song of BUILT_IN_SONGS) {
      for (const variant of builtInVariants(song)) {
        const score = builtInScore(song, variant);
        const keys = exact(score, withCrescendos(score));
        for (const mode of MODES) {
          const r = await take(score, { mode }, keys);
          const got = `${r?.score} [${r?.practice}]`;
          if (got !== `100 [${mode === 'wait' ? 'mode' : ''}]`) off.push(`${score.id} ${mode}: ${got}`);
        }
      }
    }

    expect(off).toEqual([]);
  }, 180000);

  it('gives 100 in play along with every note inside the good window, and less with one outside', async () => {
    const score = quarters();
    const late = (i: number) => (i % 2 ? 0.085 : -0.085);

    const inside = await take(score, {}, shift(exact(score), late));
    const outside = await take(score, {}, shift(exact(score), (i) => (i === 4 ? 0.12 : late(i))));

    expect(inside?.score).toBe(100);
    expect(outside?.score).toBeLessThan(100);
  });

  it.each(MODES)('%s: a wrong key lowers the score, and more of them at the same moment lower it further', async (mode) => {
    const score = quarters();
    const keys = exact(score);

    const clean = await take(score, { mode }, keys);
    const one = await take(score, { mode }, [...keys, press(80, 1.94)]);
    const three = await take(score, { mode }, [...keys, press(80, 1.94), press(82, 1.95), press(83, 1.96)]);

    expect(clean?.score).toBe(100);
    expect(one?.score).toBeLessThan(100);
    expect(three?.score).toBeLessThan(one!.score);
  });

  it('lowers the score for a pause in every mode, and not for slow even playing in wait', async () => {
    const score = quarters();
    const keys = exact(score);
    const stalled = shift(keys, (i) => (i >= 4 ? 1.5 : 0));
    const paused = { wait: stalled, playalong: shift(keys, (i) => (i === 4 ? 0.28 : 0)), followme: stalled };

    for (const mode of MODES) {
      const r = await take(score, { mode }, paused[mode]);
      expect({ mode, lower: (r?.score ?? 100) < 100, hesitations: r?.hesitations }).toEqual({ mode, lower: true, hesitations: 1 });
    }

    const slow = await take(score, { mode: 'wait' }, stretch(keys, 2));
    expect({ score: slow?.score, hesitations: slow?.hesitations }).toEqual({ score: 100, hesitations: 0 });
  });

  it('scores close to 0 after one right key and stop, and 0 with only wrong keys', async () => {
    const score = odeRH();
    const wrong = [press(90, 0), press(91, 0.5), press(92, 1)];

    for (const mode of MODES) {
      const stopped = await take(score, { mode }, exact(score).slice(0, 1), 0.2);
      expect({ mode, nearZero: (stopped?.score ?? 100) <= 5, stopped: stopped?.practice?.includes('stopped') }).toEqual({
        mode,
        nearZero: true,
        stopped: true,
      });

      const onlyWrong = await take(score, { mode }, wrong, 1.2);
      expect({ mode, score: onlyWrong?.score }).toEqual({ mode, score: 0 });
    }
  });

  it('takes at most 5 points off for a long note let go early, and nothing without long notes', async () => {
    const eighths = (from: number): Written[] => Array.from({ length: 4 }, (_, i) => [from + i / 2, 0.5, 60 + from + i]);
    const score = piece([...eighths(0), [2, 4, 72], ...eighths(6)]);
    const keys = exact(score);
    const early = keys.map((k) => (k.midi === 72 ? { ...k, off: k.on + 0.4 } : k));
    const replayed = [
      ...keys.slice(0, 4),
      { midi: 72, on: 1, off: 1.4 },
      { midi: 72, on: 1.7, off: 3.7 },
      ...shift(keys.slice(5), () => 0.7),
    ];
    const short = piece([...eighths(0), ...eighths(2)]);
    const clipped = exact(short).map((k) => ({ ...k, off: k.on + 0.01 }));
    const summary = (r: TakeResult | null) => ({ score: r?.score, holds: r?.parts?.holds, hesitations: r?.hesitations });

    expect({
      wait: summary(await take(score, { mode: 'wait' }, replayed)),
      playAlong: summary(await take(score, {}, early)),
      waitShortNotes: summary(await take(short, { mode: 'wait' }, clipped)),
      playAlongShortNotes: summary(await take(short, {}, clipped)),
    }).toEqual({
      wait: { score: 95, holds: 0, hesitations: 0 },
      playAlong: { score: 95, holds: 0, hesitations: 0 },
      waitShortNotes: { score: 100, holds: null, hesitations: 0 },
      playAlongShortNotes: { score: 100, holds: null, hesitations: 0 },
    });
  });

  it('can give 100 on computer keys to a piece with dynamics', async () => {
    const soft = { dynamic: 'p', velocity: 0.4 } as const;
    const loud = { dynamic: 'f', velocity: 0.8 } as const;
    const score = piece(Array.from({ length: 8 }, (_, i): Written => [i, 1, 60 + i, i < 4 ? soft : loud]));

    for (const mode of MODES) {
      const r = await take(score, { mode, source: 'virtual' }, exact(score));
      expect({ mode, score: r?.score, dynamics: r?.parts?.dynamics }).toEqual({ mode, score: 100, dynamics: null });
    }
  });

  it('gives 100 in follow me to a steady take with timing slips up to 30 ms', async () => {
    const score = odeRH();
    const slips = [0, 0.03, -0.03, 0.02, -0.02, 0.03, 0.03, -0.03];

    const r = await take(score, { mode: 'followme' }, shift(exact(score), (i) => slips[i % slips.length]));

    expect(r?.score).toBe(100);
  });

  it('keeps a mistake in follow me after the phrase is replayed', async () => {
    const score = odeRH();
    const keys = exact(score);
    const mistaken = score.notes[4];

    const r = await take(score, { mode: 'followme' }, [...keys.slice(0, 8), press(80, 1.94), ...shift(keys, () => 4)]);

    expect({
      verdict: r?.notes.find((n) => n.noteId === mistaken.id)?.verdict,
      lower: (r?.score ?? 100) < 100,
    }).toEqual({ verdict: 'wrong', lower: true });
  });
});
