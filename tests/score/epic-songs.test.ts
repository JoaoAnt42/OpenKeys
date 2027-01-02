// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { midiToName } from '../../src/core/music';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { songById } from '../../src/core/content/songs';
import { writtenTies } from '../helpers';

const SONGS: Record<string, { title: string; description: string; opening?: string }> = {
  circleUnbroken: { title: 'Will the Circle Be Unbroken', description: '1907 hymn behind the song in BioShock Infinite', opening: 'C4 C♯4 D♯4 D♯4 G♯4 A♯4 C5 C5 C5 A♯4' },
  korobeiniki: { title: 'Korobeiniki', description: 'Heard in Tetris', opening: 'E4 G♯4 B4 G♯4 A4 B4 C5 B4 A4 B4' },
  drunkenSailor: { title: 'Drunken Sailor', description: "Heard in Assassin's Creed IV: Black Flag", opening: 'A4 A4 A4 A4 A4 A4 A4 D4 F4 A4' },
  leaveHerJohnny: { title: 'Leave Her, Johnny', description: "Heard in Assassin's Creed IV: Black Flag", opening: 'A♯3 G4 G4 G4 D♯4 F4 G4 G4 F4 D♯4' },
  waltzFlowers: { title: 'Waltz of the Flowers', description: 'Heard in BioShock', opening: 'A4 D5 F♯5 G5 F♯5 F♯5 A4 D5 F♯5 G5' },
  valkyries: { title: 'Ride of the Valkyries', description: 'Heard in Apocalypse Now', opening: 'F♯4 B4 F♯4 B4 D5 B4 D5 B4 D5 F♯5' },
  toccataD: { title: 'Toccata and Fugue in D minor (opening)', description: 'Heard in Fantasia', opening: 'A5 G5 A5 G5 F5 E5 D5 C♯5 D5 A4' },
  moonlight: { title: 'Moonlight Sonata (1st movement)', description: 'Heard in Resident Evil' },
  clairDeLune: { title: 'Clair de Lune', description: 'Heard in The Evil Within' },
  mountainKing: { title: 'In the Hall of the Mountain King', description: "Heard in Fritz Lang's M" },
};

const SCORES = ['toccataD', 'moonlight', 'clairDeLune', 'mountainKing'];

describe('the epic songs', () => {
  it.each(Object.entries(SONGS))('%s has its title and description', (id, { title, description }) => {
    expect(songById(id)).toMatchObject({ title, blurb: expect.stringContaining(description) });
  });

  it.each(Object.entries(SONGS).filter(([, song]) => song.opening))('%s opens with the tune of its source', (id, { opening }) => {
    const song = songById(id)!;
    const right = builtInScore(song, builtInVariants(song).at(-1)!).notes.filter((n) => n.hand === 'R');
    const beats = [...new Set(right.map((n) => n.startBeat))].sort((a, b) => a - b);
    const tune = beats.slice(0, 10).map((beat) => Math.max(...right.filter((n) => n.startBeat === beat).map((n) => n.midi)));
    expect(tune.map((midi) => midiToName(midi)).join(' ')).toBe(opening);
  });

  it('circleUnbroken does not claim the hymn itself is heard in the game', () => {
    expect(songById('circleUnbroken')!.blurb).not.toMatch(/heard in/i);
  });

  it('valkyries goes back to C sharp after the C natural chord, as its source does', () => {
    const s = builtInScore(songById('valkyries')!, 'easy');
    const bar = s.measures[13].startBeat;
    const left = s.notes.filter((n) => n.hand === 'L' && n.startBeat >= bar + 3 && n.startBeat < bar + 4.5);
    expect(left.map((n) => midiToName(n.midi))).toEqual(['F♯3', 'C♯4', 'F♯4']);
  });
});

describe('the epic songs written as full scores', () => {
  it.each(SCORES)('%s has two hands, joined ties, dynamics on every note and a pedal that lifts', (id) => {
    const song = songById(id)!;
    const s = builtInScore(song, 'full');
    const ties = writtenTies(song.fullMusicXml!);
    expect(new Set(s.notes.map((n) => n.hand))).toEqual(new Set(['R', 'L']));
    expect([ties.starts, s.notes.length]).toEqual([ties.stops, ties.notes - ties.stops]);
    expect(s.notes.filter((n) => !n.dynamic)).toEqual([]);
    expect(s.pedal!.at(-1)).toMatchObject({ down: false });
  });

  it('toccataD has 12 bars and closes on D minor', () => {
    const s = builtInScore(songById('toccataD')!, 'full');
    const last = Math.max(...s.notes.map((n) => n.startBeat));
    expect(s.measures).toHaveLength(12);
    expect(s.notes.filter((n) => n.startBeat === last).map((n) => n.midi % 12).sort((a, b) => a - b)).toEqual([2, 2, 2, 5]);
  });
});
