import { describe, expect, it } from 'vitest';
import type { TimedNote } from '../../src/core/score/fromNotes';
import { trackBeats } from '../../src/core/score/beats';
import { recordingToScore } from '../../src/core/score/fromRecording';

const BEATS = 96;
const bpmAtBeat = (beat: number) => 82.5 - 12.5 * Math.cos((2 * Math.PI * beat) / 48);

const BASS = [36, 41, 43, 36];
const CHORDS = [
  [52, 55],
  [57, 60],
  [59, 62],
  [52, 55],
];
const MELODY = [72, 74, 76, 77, 79];

function swingingTake() {
  const notes: TimedNote[] = [];
  const written: { beat: number; midi: number }[] = [];
  let time = 0.5;
  for (let beat = 0; beat < BEATS; beat++) {
    const secondsPerBeat = 60 / bpmAtBeat(beat);
    const bar = Math.floor(beat / 4) % BASS.length;
    const play = (at: number, midi: number, velocity: number) => {
      notes.push({ midi, start: time + at * secondsPerBeat, duration: 0.4 * secondsPerBeat, velocity });
      written.push({ beat: beat + at, midi });
    };
    play(0, BASS[bar], 0.85);
    for (const midi of CHORDS[bar]) play(0, midi, 0.7);
    if (beat % 3 === 1) play(0.5, MELODY[beat % MELODY.length], 0.6);
    time += secondsPerBeat;
  }
  return { notes, written };
}

const inScoreOrder = (a: { beat: number; midi: number }, b: { beat: number; midi: number }) =>
  a.beat - b.beat || a.midi - b.midi;

const scoredKeys = (notes: TimedNote[]) => recordingToScore(notes, { title: 'Take' }).notes.map((n) => n.midi);

describe('a score from a recording', () => {
  it('AC8: the bars keep up with a player who speeds up and slows down', () => {
    const { notes, written } = swingingTake();

    const score = recordingToScore(notes, { title: 'Swinging take' });

    const placed = score.notes.map((n) => ({ beat: n.startBeat, midi: n.midi })).sort(inScoreOrder);
    expect(placed).toHaveLength(written.length);
    const offset = placed[0].beat - written[0].beat;
    expect(Number.isInteger(offset)).toBe(true);
    expect(placed.map((n) => ({ ...n, beat: n.beat - offset }))).toEqual([...written].sort(inScoreOrder));
    expect(score.tempoMap.slice(0, BEATS).map((p) => p.beat)).toEqual(Array.from({ length: BEATS }, (_, i) => i));
  });

  it('plays back at the speed of the player, and starts from the median tempo', () => {
    const score = recordingToScore(swingingTake().notes, { title: 'Swinging take' });

    const [first, ...rest] = score.tempoMap.slice(0, BEATS - 1);
    expect(Math.abs(first.bpm - 82.5)).toBeLessThan(3);
    for (const p of rest) expect(Math.abs(p.bpm - bpmAtBeat(p.beat))).toBeLessThan(5);
  });

  it("AC10: a note that rings on isn't written as a second note", () => {
    expect(scoredKeys([
      { midi: 60, start: 1, duration: 0.2, velocity: 0.8 },
      { midi: 60, start: 1.15, duration: 0.2, velocity: 0.4 },
      { midi: 60, start: 1.3, duration: 0.5, velocity: 0.39 },
    ])).toEqual([60]);
  });

  it('keeps a softer note played again once the ringing is over', () => {
    expect(scoredKeys([
      { midi: 60, start: 1, duration: 0.2, velocity: 0.8 },
      { midi: 60, start: 1.4, duration: 0.2, velocity: 0.5 },
    ])).toEqual([60, 60]);
  });

  it("AC11: a quiet overtone of a louder note isn't written as a note", () => {
    const overtones = [12, 19, 24, 28, 31].map((above) => ({ midi: 48 + above, start: 1.03, duration: 0.3, velocity: 0.4 }));

    expect(scoredKeys([{ midi: 48, start: 1, duration: 1, velocity: 0.8 }, ...overtones])).toEqual([48]);
  });

  it('keeps a quiet octave played just after a louder note', () => {
    expect(scoredKeys([
      { midi: 48, start: 1, duration: 1, velocity: 0.8 },
      { midi: 60, start: 1.2, duration: 0.3, velocity: 0.4 },
    ])).toEqual([48, 60]);
  });

  it('AC16: a note played again about as loudly is kept as a second note', () => {
    expect(scoredKeys([
      { midi: 60, start: 1, duration: 0.2, velocity: 0.8 },
      { midi: 60, start: 1.25, duration: 0.2, velocity: 0.75 },
    ])).toEqual([60, 60]);
  });

  it('writes one note when two strikes of a key round to the same moment', () => {
    const beat = 1.1;
    const steady = Array.from({ length: 12 }, (_, i) => ({ midi: 40, start: i * beat, duration: 0.4, velocity: 0.8 }));
    const quick = [
      { midi: 72, start: 4 * beat, duration: 0.1, velocity: 0.7 },
      { midi: 72, start: 4 * beat + 0.12, duration: 0.6, velocity: 0.7 },
    ];

    const written = recordingToScore([...steady, ...quick], { title: 'Quick repeat' }).notes.filter((n) => n.midi === 72);

    expect(written).toHaveLength(1);
    expect(written[0].durationBeats).toBeGreaterThanOrEqual(0.5);
  });

  it('gives a very short recording even beats that cover every note', () => {
    const beats = trackBeats([1, 1.6, 2.2].map((start) => ({ midi: 60, start, duration: 0.3 })));

    const gaps = beats.slice(1).map((b, i) => b - beats[i]);
    expect(beats[0]).toBeLessThanOrEqual(1);
    expect(beats[beats.length - 1]).toBeGreaterThan(2.2);
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0], 6);
  });
});
