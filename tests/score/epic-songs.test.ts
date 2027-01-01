// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { midiToName } from '../../src/core/music';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { BUILT_IN_SONGS } from '../../src/core/content/songs';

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

const ABC_SONGS = Object.entries(SONGS).filter(([, song]) => song.opening);
const SCORE_SONGS = Object.entries(SONGS).filter(([, song]) => !song.opening);

const builtIn = (id: string) => {
  const song = BUILT_IN_SONGS.find((s) => s.id === id);
  expect(song, id).toBeDefined();
  return song!;
};

describe('the epic songs written in ABC', () => {
  it.each(ABC_SONGS)('%s has its title and description', (id, { title, description }) => {
    expect(builtIn(id)).toMatchObject({ title, blurb: expect.stringContaining(description) });
  });

  it.each(ABC_SONGS)('%s opens with the tune of its source', (id, { opening }) => {
    const song = builtIn(id);
    const right = builtInScore(song, builtInVariants(song).at(-1)!).notes.filter((n) => n.hand === 'R');
    const beats = [...new Set(right.map((n) => n.startBeat))].sort((a, b) => a - b);
    const tune = beats.slice(0, 10).map((beat) => Math.max(...right.filter((n) => n.startBeat === beat).map((n) => n.midi)));
    expect(tune.map((midi) => midiToName(midi)).join(' ')).toBe(opening);
  });

  it('circleUnbroken does not claim the hymn itself is heard in the game', () => {
    expect(builtIn('circleUnbroken').blurb).not.toMatch(/heard in/i);
  });
});

describe('the epic songs from full scores', () => {
  it.each(SCORE_SONGS)('%s has its title and description', (id, { title, description }) => {
    expect(builtIn(id)).toMatchObject({ title, blurb: expect.stringContaining(description) });
  });
});
