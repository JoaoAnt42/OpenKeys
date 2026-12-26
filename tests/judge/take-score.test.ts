// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { takeScore } from '../../src/core/judge/scoring';
import { PracticeSession, type SessionConfig } from '../../src/core/session';
import { Player, type TickSource } from '../../src/core/playback/player';
import { RecordingSink } from '../../src/core/playback/sink';
import { BUILT_IN_SONGS } from '../../src/core/content/songs';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { buildMoments, buildScoreEvents, tiedLengthBeats } from '../../src/core/score/events';
import { TempoMap } from '../../src/core/score/tempo';
import type { ScoreParts, TakeResult } from '../../src/core/judge/types';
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

  it('charges a wrong key in follow me the same whether or not it was fixed after a pause', async () => {
    const score = odeRH();
    const keys = exact(score);
    const at = keys[8].on;
    const cost = async (played: Key[]) => {
      const r = await take(score, { mode: 'followme' }, played);
      return { score: r?.score, rhythm: r?.parts.rhythm, hesitations: r?.hesitations };
    };

    const quick = await cost([...keys.slice(0, 8), press(80, at - 0.06), ...keys.slice(8)]);
    const paused = await cost([...keys.slice(0, 8), press(80, at), ...shift(keys.slice(8), () => 1)]);

    expect(paused).toEqual(quick);
    expect(paused.rhythm).toBe(1);
  });

  it.each([
    ['one hand', odeRH(), 6],
    [
      'two hands',
      piece(
        Array.from({ length: 16 }, (_, i): Written => [i, 1, i === 9 ? 64 : 60 + i]),
        Array.from({ length: 4 }, (_, i): Written => [4 * i, 4, 36 + i]),
      ),
      2,
    ],
  ])('counts only a hesitation when a bar is played again in follow me, %s', async (_, score, from) => {
    const keys = exact(score);
    const bar = keys.filter((k) => k.on >= from && k.on < from + 2);
    const rest = keys.filter((k) => k.on >= from + 2);

    const r = await take(score, { mode: 'followme' }, [...keys.filter((k) => k.on < from + 2), ...shift(bar, () => 2), ...shift(rest, () => 2)]);

    expect({ notes: r?.parts.notes, hesitations: r?.hesitations, wrong: r?.wrongCount, missed: r?.missedCount }).toEqual({
      notes: 1,
      hesitations: 1,
      wrong: 0,
      missed: 0,
    });
  });

  it.each([
    ['wait', 0.03, ['mode']],
    ['wait', 0.002, ['mode']],
    ['followme', 0.03, []],
    ['followme', 0.002, []],
  ] as const)('%s: hands written 10 ms apart and played %s s apart are neither hesitant nor slow', async (mode, apart, practice) => {
    const score = piece(
      Array.from({ length: 8 }, (_, i): Written => [i, 1, 60 + i]),
      Array.from({ length: 8 }, (_, i): Written => [i + 0.02, 1, 40 + i]),
    );
    const keys = shift(exact(score), (i) => (i % 2 ? apart - 0.01 : 0));

    const r = await take(score, { mode }, keys);

    expect({ hesitations: r?.hesitations, practice: r?.practice }).toEqual({ hesitations: 0, practice });
  });

  it('gives 100 in follow me to a two-handed piece with every note 30 ms early or late', async () => {
    const song = BUILT_IN_SONGS.find((s) => s.id === 'minuetG')!;
    const score = builtInScore(song, 'full');

    const r = await take(score, { mode: 'followme' }, shift(exact(score, withCrescendos(score)), (i) => (i % 2 ? -0.03 : 0.03)));

    expect(r?.score).toBe(100);
  });

  it('judges the last full pass of a tempo ramp at the tempo it was played', async () => {
    const score = quarters();
    const keys = shift(stretch(exact(score), 1 / 0.6), (i) => (i % 2 ? 0.08 : -0.08));

    const r = await take(score, { mode: 'loop', ramp: { enabled: true, start: 0.6, step: 0.2, target: 1 } }, keys, 7.5);

    expect({ tempo: r?.tempoFactor, hesitations: r?.hesitations }).toEqual({ tempo: 0.6, hesitations: 0 });
  });

  it('counts no hesitation for a wrong key in the second pass of looping wait', async () => {
    const score = quarters();
    const keys = exact(score);

    const r = await take(score, { mode: 'wait', loop: true }, [...keys, press(80, 5.94), ...shift(keys, () => 4)]);

    expect(r?.hesitations).toBe(0);
  });

  it('calls a slow follow me take slow when every other note had a wrong key first', async () => {
    const score = odeRH();
    const keys = stretch(exact(score), 1.5);
    const fumbled = keys.filter((_, i) => i % 2).map((k) => press(80, k.on - 0.05));

    const r = await take(score, { mode: 'followme' }, [...keys, ...fumbled]);

    expect(r?.practice).toEqual(['slow']);
  });

  it.each<[string, Partial<ScoreParts>, number]>([
    ['no right notes', { notes: 0 }, 0],
    ['no rhythm', { rhythm: 0 }, 70],
    ['no transitions', { transitions: 0 }, 85],
    ['no dynamics', { dynamics: 0 }, 90],
    ['no holds', { holds: 0 }, 95],
    ['a fraction', { notes: 2 / 3 }, 66],
  ])('takes the weight of a part off the score: %s', (_, parts, score) => {
    expect(takeScore({ notes: 1, rhythm: 1, transitions: 1, dynamics: 1, holds: 1, ...parts }, 1)).toBe(score);
  });

  it.each([
    [1, 0.95, 100],
    [3, 0.85, 99],
  ])('gives full dynamics credit from nine tenths right: %i of 20 notes at the wrong loudness', async (off, dynamics, scored) => {
    const soft = { dynamic: 'p', velocity: 0.4 } as const;
    const middle = { dynamic: 'mf', velocity: 0.6 } as const;
    const loud = { dynamic: 'f', velocity: 0.8 } as const;
    const marks = [...Array(7).fill(soft), ...Array(6).fill(middle), ...Array(7).fill(loud)];
    const score = piece(marks.map((mark, i): Written => [i, 1, 60 + i, mark]));
    const wrongLoudness = [1, 1, 0.2].slice(0, off);
    const keys = exact(score, (n) => n.velocity!).map((k, i) => ({ ...k, velocity: wrongLoudness[i - 7] ?? k.velocity }));

    const r = await take(score, {}, keys);

    expect({ dynamics: r?.dynamics, score: r?.score }).toEqual({ dynamics, score: scored });
  });

  it.each<[string, Partial<SessionConfig>, number?]>([
    ['follow me', { mode: 'followme' }],
    ['loop drill', { mode: 'loop' }, 4.5],
  ])('%s: a rushed note lowers rhythm without counting as a hesitation', async (_, cfg, stopAt) => {
    const score = quarters();

    const r = await take(score, cfg, shift(exact(score), (i) => (i === 4 ? -0.15 : 0)), stopAt);

    expect(r?.parts.rhythm).toBeLessThan(1);
    expect(r?.hesitations).toBe(0);
  });

  it('gives 100 in play along to exact playing at 60% tempo', async () => {
    const score = quarters();

    const r = await take(score, { tempoFactor: 0.6 }, stretch(exact(score), 1 / 0.6));

    expect({ score: r?.score, hesitations: r?.hesitations }).toEqual({ score: 100, hesitations: 0 });
  });

  it.each([
    [0.48, 0],
    [0.52, 1],
  ])('a 2 s gap stretched by %s s counts %i hesitations', async (extra, hesitations) => {
    const score = piece(Array.from({ length: 6 }, (_, i): Written => [4 * i, 4, 60 + i]));

    const r = await take(
      score,
      { mode: 'wait' },
      shift(exact(score), (i) => (i >= 3 ? extra : 0)),
    );

    expect(r?.hesitations).toBe(hesitations);
  });

  it('counts no hesitation around a grace note', async () => {
    const score = piece([0, 1, 2, 3, 3.95, 4, 5, 6].map((beat, i): Written => [beat, beat === 3.95 ? 0.05 : 1, 60 + i, { grace: beat === 3.95 }]));
    const keys = exact(score).map((k) => (k.midi === 64 ? { ...k, on: 1.55 } : k));

    const r = await take(score, { mode: 'wait' }, keys);

    expect(r?.hesitations).toBe(0);
  });

  const secondBar = (keys: Key[]) => keys.filter((k) => k.on >= 2);
  const range = (startMeasure: number) => ({ mode: 'followme', range: { startMeasure, endMeasure: 1 } }) as const;

  it.each<[string, Partial<SessionConfig>, (keys: Key[]) => Key[], string[], number?]>([
    ['a range from the second bar', range(1), secondBar, ['part']],
    ['a range over every bar', range(0), (k) => k, []],
    ['play along stopped right after the last key', {}, (k) => k, ['stopped'], 3.55],
    ['play along at 120% tempo', { tempoFactor: 1.2 }, (k) => stretch(k, 1 / 1.2), []],
    ['follow me faster than written', { mode: 'followme' }, (k) => stretch(k, 0.7), []],
    ['follow me slower than written', { mode: 'followme' }, (k) => stretch(k, 1.2), ['slow']],
  ])('practice reasons of %s', async (_, cfg, played, practice, stopAt) => {
    const score = quarters();

    const r = await take(score, cfg, played(exact(score)), stopAt);

    expect(r?.practice).toEqual(practice);
  });

  it.each([
    ['playalong', 1, 94],
    ['playalong', 3, 84],
    ['wait', 1, 87],
    ['wait', 3, 77],
  ] as const)('%s: %i wrong keys at one moment score %i', async (mode, wrong, scored) => {
    const score = quarters();
    const slips = [press(80, 1.94), press(82, 1.95), press(83, 1.96)].slice(0, wrong);

    const r = await take(score, { mode }, [...exact(score), ...slips]);

    expect(r?.score).toBe(scored);
  });

  it('keeps holds at 0 in follow me when a note let go early is played again properly', async () => {
    const eighths = (from: number): Written[] => Array.from({ length: 4 }, (_, i) => [from + i / 2, 0.5, 60 + from + i]);
    const score = piece([...eighths(0), [2, 4, 72], ...eighths(6)]);
    const keys = exact(score);

    const r = await take(score, { mode: 'followme' }, [
      ...keys.slice(0, 4),
      { midi: 72, on: 1, off: 1.4 },
      ...shift(keys.slice(0, 4), () => 1.6),
      ...shift(keys.slice(4), () => 1.6),
    ]);

    expect({ holds: r?.parts.holds, wrong: r?.wrongCount, missed: r?.missedCount }).toEqual({ holds: 0, wrong: 0, missed: 0 });
  });

  it.each<[string, (i: number) => number]>([
    ['playalong', () => 0.085],
    ['followme', (i) => (i === 4 ? -0.085 : 0)],
  ])('%s: a slip of 85 ms costs points on the strict preset', async (mode, slip) => {
    const score = quarters();

    const r = await take(score, { mode: mode as SessionConfig['mode'], preset: 'strict' }, shift(exact(score), slip));

    expect(r?.score).toBeLessThan(100);
    expect(r?.hesitations).toBe(0);
  });

  const goingBack = (keys: Key[], at: number, to: number) => [...keys.slice(0, at), ...shift(keys.slice(to), () => keys[at].on - keys[to].on + 0.3)];

  it('keeps a missed chord note, and a wrong key that was fixed, after going back in follow me', async () => {
    const chords = piece(Array.from({ length: 8 }, (_, i): Written[] => [[i, 1, 60 + i], [i, 1, 72 + i]]).flat());
    const chordKeys = exact(chords);
    const halfChord = goingBack(chordKeys, 12, 4).filter((_, i) => i !== 11);
    const ode = odeRH();
    const odeKeys = exact(ode);
    const withSlip = goingBack(odeKeys, 8, 4);
    withSlip.splice(7, 0, press(odeKeys[7].midi + 1, odeKeys[7].on - 0.1));

    const half = await take(chords, { mode: 'followme' }, halfChord);
    const slip = await take(ode, { mode: 'followme' }, withSlip);

    expect({ missed: half?.missedCount, practice: half?.practice }).toEqual({ missed: 1, practice: [] });
    expect({ wrong: slip?.wrongCount, practice: slip?.practice }).toEqual({ wrong: 1, practice: [] });
  });

  it('judges every note of a finished follow me take, even when slips look like a restart', async () => {
    const score = builtInScore(BUILT_IN_SONGS.find((s) => s.id === 'saints')!, 'easy');

    const r = await take(score, { mode: 'followme' }, exact(score).filter((_, i) => ![24, 28, 29].includes(i)));

    expect(r?.practice).toEqual([]);
  });

  it('does not invent a hesitation in looping wait when a wrong key splits a chord', async () => {
    const score = piece(Array.from({ length: 8 }, (_, i): Written[] => [[i, 1, 60 + i], [i, 1, 72 + i]]).flat());
    const second = shift(exact(score), () => 4);
    second[9] = { ...second[9], on: second[9].on + 0.04 };

    const r = await take(score, { mode: 'wait', loop: true }, [...exact(score), ...second, press(90, second[8].on + 0.02)], 8.5);

    expect(r?.hesitations).toBe(0);
  });

  it('judges a rushed first note the same at every tempo', async () => {
    const scores = [];
    for (const bpm of [60, 73, 97, 120, 151]) {
      const score = { ...quarters(), tempoMap: [{ beat: 0, bpm }] };
      scores.push((await take(score, { mode: 'followme' }, shift(exact(score), (i) => (i ? 0.2 : 0))))?.parts.rhythm);
    }

    expect(new Set(scores).size).toBe(1);
    expect(scores[0]).toBeLessThan(1);
  });
});
