import { describe, expect, it } from 'vitest';
import type { TimedNote } from '../../src/core/score/fromNotes';
import { cleanNotes, recordingToScore } from '../../src/core/score/fromRecording';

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

  it("AC10: a note that rings on isn't written as a second note", () => {
    const struck = { midi: 60, start: 1, duration: 0.2, velocity: 0.8 };
    const ringing = { midi: 60, start: 1.25, duration: 0.5, velocity: 0.5 };

    expect(cleanNotes([struck, ringing])).toEqual([struck]);
  });

  it("AC11: a quiet overtone of a louder note isn't written as a note", () => {
    const struck = { midi: 48, start: 1, duration: 1, velocity: 0.8 };
    const overtones = [12, 19, 24, 28, 31].map((above) => ({
      midi: struck.midi + above,
      start: 1.03,
      duration: 0.3,
      velocity: 0.4,
    }));

    expect(cleanNotes([struck, ...overtones])).toEqual([struck]);
  });

  it('AC16: a note played again about as loudly is kept as a second note', () => {
    const first = { midi: 60, start: 1, duration: 0.2, velocity: 0.8 };
    const again = { midi: 60, start: 1.25, duration: 0.2, velocity: 0.75 };

    expect(cleanNotes([first, again])).toEqual([first, again]);
  });
});
