import type { Hand, Level, Score, ScoreNote } from '../types';
import { MIDI_MAX, MIDI_MIN, pitchClass, scalePitchClasses } from '../music';
import { TempoMap } from './tempo';

type Side = 'L' | 'R';
type Chord = ScoreNote[];
type LevelNotes = [Level, ScoreNote[]];

const EPS = 1e-6;
const CHORD_WINDOW_SEC = 0.06;
const MASKING_SEMITONES = 3;
const STRAY_MAX_BEATS = 0.25;
const OCTAVE = 12;
const HAND_KEYS = 5;
const NOTES_PER_HAND = 3;
const FIVE_KEY_POSITIONS = fiveKeyPositions();

export function deriveLevels(score: Score): Score[] {
  const imported = inOneHandIfNeverTogether(score);
  return offeredLevels(imported, easierLevels(imported));
}

export function levelId(baseId: string, level: Level): string {
  return `${baseId}~L${level}`;
}

export function parseLevelId(id: string): { baseId: string; level: Level } | null {
  const match = /^(.*)~L([1-5])$/s.exec(id);
  return match ? { baseId: match[1], level: Number(match[2]) as Level } : null;
}

const sideOf = (note: ScoreNote): Side => (note.hand === 'L' ? 'L' : 'R');
const isStruck = (note: ScoreNote) => !note.tiedFromPrevious;
const endBeat = (note: ScoreNote) => note.startBeat + note.durationBeats;
const middleBeat = (note: ScoreNote) => note.startBeat + note.durationBeats / 2;
const byStartThenPitch = (a: ScoreNote, b: ScoreNote) => a.startBeat - b.startBeat || a.midi - b.midi;

function inOneHandIfNeverTogether(score: Score): Score {
  const left = score.notes.filter((n) => sideOf(n) === 'L');
  const right = score.notes.filter((n) => sideOf(n) === 'R');
  if (soundTogether(left, right)) return score;
  const hand: Side = left.length > right.length ? 'L' : 'R';
  const inHand = <T extends { hand: Hand }>(item: T): T => (item.hand === hand ? item : { ...item, hand });
  return { ...score, notes: score.notes.map(inHand), hairpins: score.hairpins?.map(inHand) };
}

function soundTogether(left: ScoreNote[], right: ScoreNote[]): boolean {
  const a = left.filter((n) => !n.grace);
  const b = right.filter((n) => !n.grace);
  // Notes overlap by more than half of the shorter one exactly when the middle of one is inside the other.
  return hasMiddleInside(a, b) || hasMiddleInside(b, a);
}

function hasMiddleInside(notes: ScoreNote[], others: ScoreNote[]): boolean {
  const middles = notes.map(middleBeat).sort((a, b) => a - b);
  const byStart = [...others].sort(byStartThenPitch);
  let next = 0;
  let soundingUntil = -Infinity;
  return middles.some((middle) => {
    while (next < byStart.length && byStart[next].startBeat < middle - EPS) {
      soundingUntil = Math.max(soundingUntil, endBeat(byStart[next++]));
    }
    return soundingUntil > middle + EPS;
  });
}

function easierLevels(imported: Score): LevelNotes[] {
  const tempo = new TempoMap(imported.tempoMap);
  const playable = withoutGraceNotes(imported.notes.filter(isStruck));
  const right = chordsOf(playable, 'R', tempo);
  const left = chordsOf(playable, 'L', tempo);

  const tune = (right.length ? right : left).map((chord) => [...chord].reverse());
  const melodyLine = withoutStrays(uncovered(tune));
  const melody = endingByTheNext(melodyLine);
  const oneHand: LevelNotes[] = [
    [1, underOneHand(melody, imported.keySignatures[0]?.fifths ?? 0)],
    [2, melody],
  ];
  if (!right.length || !left.length) return oneHand;

  const bassLine = withoutStrays(left);
  const withBass = [...melody, ...endingByTheNext(bassLine)].sort(byStartThenPitch);
  const lineNotes = new Set([...melodyLine, ...bassLine]);
  const thinned = [...right, ...left].flatMap((chord) => thin(chord, lineNotes)).sort(byStartThenPitch);
  return [...oneHand, [3, withBass], [4, thinned]];
}

function withoutGraceNotes(notes: ScoreNote[]): ScoreNote[] {
  const plain = notes.filter((n) => !n.grace);
  return plain.length ? plain : notes;
}

function chordsOf(notes: ScoreNote[], side: Side, tempo: TempoMap): Chord[] {
  const sorted = notes
    .filter((n) => sideOf(n) === side)
    .sort((a, b) => byStartThenPitch(a, b) || b.durationBeats - a.durationBeats);
  const distinct = sorted.filter((n, i) => i === 0 || byStartThenPitch(sorted[i - 1], n) !== 0);
  const chords: Chord[] = [];
  for (const note of distinct) {
    const first = chords.at(-1)?.[0];
    if (!first || !struckTogether(first, note, tempo)) chords.push([]);
    chords[chords.length - 1].push(note);
  }
  return chords.map((chord) => chord.sort((a, b) => a.midi - b.midi));
}

function struckTogether(first: ScoreNote, note: ScoreNote, tempo: TempoMap): boolean {
  const apartSec = tempo.beatToSec(note.startBeat) - tempo.beatToSec(first.startBeat);
  return apartSec <= CHORD_WINDOW_SEC + EPS && note.startBeat < middleBeat(first) - EPS;
}

function uncovered(topDownChords: Chord[]): Chord[] {
  const heldUntil = new Array<number>(128).fill(-Infinity);
  return topDownChords.filter(([top]) => {
    const end = endBeat(top);
    const covered = heldUntil.some((until, midi) => midi >= top.midi + MASKING_SEMITONES && until >= end - EPS);
    if (!covered) heldUntil[top.midi] = Math.max(heldUntil[top.midi], end);
    return !covered;
  });
}

const withinOctave = (a: ScoreNote, b: ScoreNote) => Math.abs(a.midi - b.midi) <= OCTAVE;

function isStray(note: ScoreNote, previous: ScoreNote, next: ScoreNote): boolean {
  const short = note.durationBeats <= STRAY_MAX_BEATS + EPS;
  return short && !withinOctave(note, previous) && !withinOctave(note, next) && withinOctave(previous, next);
}

function withoutStrays(noteThenStandIns: Chord[]): ScoreNote[] {
  const line: ScoreNote[] = [];
  noteThenStandIns.forEach((chord, i) => {
    const previous = line[line.length - 1];
    const next = noteThenStandIns[i + 1]?.[0];
    if (!previous || !next || !isStray(chord[0], previous, next)) {
      line.push(chord[0]);
      return;
    }
    const standIn = chord.find((n) => withinOctave(n, previous) && withinOctave(n, next));
    if (standIn) line.push(standIn);
  });
  return line;
}

function endingByTheNext(line: ScoreNote[]): ScoreNote[] {
  return line.map((note, i) => {
    const next = line[i + 1];
    return next && endBeat(note) > next.startBeat ? { ...note, durationBeats: next.startBeat - note.startBeat } : note;
  });
}

function thin(chord: Chord, lineNotes: Set<ScoreNote>): ScoreNote[] {
  const topDown = [...chord].reverse();
  const byPriority = new Set([...topDown.filter((n) => lineNotes.has(n)), topDown[0], chord[0], ...topDown]);
  return [...byPriority].slice(0, NOTES_PER_HAND);
}

function underOneHand(melody: ScoreNote[], fifths: number): ScoreNote[] {
  const unfingered = melody.map(({ finger: _finger, ...note }) => note);
  const counts = new Map<number, number>();
  for (const { midi } of melody) counts.set(midi, (counts.get(midi) ?? 0) + 1);
  const keys = [...counts.keys()];
  if (keys.length <= HAND_KEYS && Math.max(...keys) - Math.min(...keys) <= OCTAVE) return unfingered;
  const position = bestPosition(counts, new Set(scalePitchClasses(fifths)));
  return unfingered.map((note) => ({ ...note, midi: keyFor(note.midi, position) }));
}

function fiveKeyPositions(): number[][] {
  const pianoKeys = Array.from({ length: MIDI_MAX - MIDI_MIN + 1 }, (_, i) => MIDI_MIN + i);
  return Array.from({ length: 12 }, (_, fifths) => {
    const scale = new Set(scalePitchClasses(fifths));
    const scaleKeys = pianoKeys.filter((midi) => scale.has(pitchClass(midi)));
    return scaleKeys.slice(HAND_KEYS - 1).map((_, i) => scaleKeys.slice(i, i + HAND_KEYS));
  }).flat();
}

function keyFor(midi: number, position: number[]): number {
  return (
    position.find((key) => pitchClass(key) === pitchClass(midi)) ??
    position.reduce((nearest, key) => (Math.abs(key - midi) < Math.abs(nearest - midi) ? key : nearest))
  );
}

function bestPosition(counts: Map<number, number>, writtenKey: Set<number>): number[] {
  const costed = FIVE_KEY_POSITIONS.map((position) => ({ position, cost: positionCost(position, counts, writtenKey) }));
  return costed.reduce((best, other) => (compareCosts(other.cost, best.cost) < 0 ? other : best)).position;
}

function positionCost(position: number[], counts: Map<number, number>, writtenKey: Set<number>): number[] {
  let unchanged = 0;
  let octaveMoved = 0;
  let distance = 0;
  for (const [midi, count] of counts) {
    const key = keyFor(midi, position);
    if (key === midi) unchanged += count;
    else if (pitchClass(key) === pitchClass(midi)) octaveMoved += count;
    distance += Math.abs(key - midi) * count;
  }
  const outsideWrittenKey = position.some((key) => !writtenKey.has(pitchClass(key)));
  return [-unchanged, -octaveMoved, distance, Number(outsideWrittenKey), position[0]];
}

function compareCosts(a: number[], b: number[]): number {
  return a.reduce((difference, value, i) => difference || value - b[i], 0);
}

function offeredLevels(imported: Score, easier: LevelNotes[]): Score[] {
  const whole = struckKeys(imported.notes);
  const all: LevelNotes[] = [...easier, [5, imported.notes]];
  const offered: Score[] = [];
  let below: Set<string> | undefined;
  for (const [level, notes] of all) {
    const keys = struckKeys(notes);
    if (below && sameKeys(keys, below)) continue;
    below = keys;
    const content = sameKeys(keys, whole) ? imported : rewritten(imported, level, notes);
    offered.push({ ...content, level, variant: `Level ${level}` });
  }
  return offered;
}

function struckKeys(notes: ScoreNote[]): Set<string> {
  return new Set(notes.filter(isStruck).map((n) => `${n.startBeat}:${n.midi}:${sideOf(n)}`));
}

function sameKeys(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((key) => b.has(key));
}

function rewritten(imported: Score, level: Level, notes: ScoreNote[]): Score {
  return {
    ...imported,
    id: levelId(imported.id, level),
    notes,
    musicxml: undefined,
    measures: imported.measures.map(({ sourceIndex: _sourceIndex, ...measure }) => measure),
  };
}
