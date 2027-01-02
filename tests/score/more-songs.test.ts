// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import credits from '../../CREDITS.md?raw';
import { songById } from '../../src/core/content/songs';
import { soundingEndBeat } from '../../src/core/playback/pedal';
import { builtInEntries, builtInScore, builtInVariants } from '../../src/core/progress/library';

const ABC_SONGS = ['oldMacDonald', 'silentNight', 'largo'];
const MUTOPIA_EDITIONS = {
  musetteD: { page: 79, file: 'musette-in-d-full.musicxml' },
  clementiSonatina: { page: 804, file: 'clementi-sonatina-op36-1-full.musicxml' },
  arabesque: { page: 203, file: 'burgmuller-arabesque-full.musicxml' },
  minuteWaltz: { page: 483, file: 'chopin-minute-waltz-full.musicxml' },
  turkishMarch: { page: 108, file: 'mozart-turkish-march-full.musicxml' },
  entertainer: { page: 263, file: 'joplin-entertainer-full.musicxml' },
};
const MUTOPIA_SONGS = Object.keys(MUTOPIA_EDITIONS);
const NEW_SONGS = [...ABC_SONGS, ...MUTOPIA_SONGS];
const creditEntries = credits.split(/\n(?=\n| *- |\||## )/).map((entry) => entry.replace(/\s+/g, ' '));

it('AC1 the easiest built-in song is level 1 and the hardest is level 10', () => {
  const levels = builtInEntries().map((entry) => entry.difficulty);

  expect([Math.min(...levels), Math.max(...levels)]).toEqual([1, 10]);
});

describe('the added songs', () => {
  it.each(NEW_SONGS)('%s has its arrangements', (id) => {
    const song = songById(id);
    expect(song).toBeDefined();
    expect(builtInVariants(song!)).toEqual(MUTOPIA_SONGS.includes(id) ? ['R', 'easy', 'full'] : ['R', 'easy']);
  });

  it.each(Object.entries({
    ...MUTOPIA_EDITIONS,
    furElise: { page: 931, file: 'fur-elise-full.musicxml' },
    clairDeLune: { page: 1778, file: 'clair-de-lune-full.musicxml' },
    mountainKing: { page: 1888, file: 'mountain-king-full.musicxml' },
  }))('%s (full) is licensed and credited to its Mutopia edition', (id, { page, file }) => {
    const song = songById(id);
    expect(song).toBeDefined();
    expect(song!.fullLicense).toMatch(/mutopia/i);
    expect(song!.fullLicense).toMatch(/public domain/i);
    expect(builtInScore(song!, 'full').license).toBe(song!.fullLicense);
    const row = credits.split('\n').find((line) => line.includes(file));
    expect(row).toMatch(new RegExp(`piece-info\\.cgi\\?id=${page}(?!\\d)`));
  });

  it('moonlight (full) is licensed as our own CC0 score and credited to the Peters print', () => {
    const song = songById('moonlight');
    expect(song).toBeDefined();
    expect(song!.fullLicense).toMatch(/duetkeys|our own/i);
    expect(song!.fullLicense).toMatch(/CC0/);
    expect(song!.fullLicense).not.toMatch(/mutopia/i);
    expect(builtInScore(song!, 'full').license).toBe(song!.fullLicense);
    expect(creditEntries.find((entry) => entry.includes('moonlight-1-full.musicxml'))).toMatch(/Peters/);
  });

  it('toccataD shows its Mutopia source and our CC0 arrangement in the library', () => {
    const entry = builtInEntries().find((e) => e.id.startsWith('builtin-toccataD'));
    expect(entry?.fullLicense).toMatch(/mutopia.*public domain.*arrangement.*CC0/i);
  });

  it.each([
    ['Will the Circle Be Unbroken', /Alexander's Gospel Songs/],
    ['Drunken Sailor', /The Shanty Book, Part I /],
    ['Leave Her, Johnny', /The Shanty Book, Part II /],
    ['Korobeiniki', /Nikolaevsky/],
    ['Waltz of the Flowers', /Langer/],
    ['Ride of the Valkyries', /Die Walküre/],
    ['Toccata and Fugue in D minor', /piece-info\.cgi\?id=1780(?!\d)/],
  ])('%s is credited to its source', (title, source) => {
    expect(creditEntries.find((entry) => entry.trim().startsWith(`- ${title}`))?.replaceAll('*', '')).toMatch(source);
  });

  it('Minute Waltz (full) keeps the accompaniment chords under the melody in the left hand', () => {
    const s = builtInScore(songById('minuteWaltz')!, 'full');
    const secondBeats = s.measures.filter((m) => [29, 30, 31, 102, 103, 104, 118, 119, 120].includes(m.number!)).map((m) => m.startBeat + 1);
    const chords = secondBeats.map((beat) => s.notes.filter((n) => n.startBeat === beat && n.midi < 71).map((n) => n.hand).join(''));
    expect(chords).toHaveLength(12);
    expect(new Set(chords)).toEqual(new Set(['LL']));
  });

  it('Minute Waltz (full) lets each bar ring no further than its own pedal', () => {
    const s = builtInScore(songById('minuteWaltz')!, 'full');
    const bar9 = s.measures.find((m) => m.number === 9)!.startBeat;
    const ringing = s.notes.filter((n) => n.startBeat < bar9 && soundingEndBeat(n, s.pedal) > bar9 + 0.01);
    expect(ringing).toEqual([]);
  });

  it.each([
    ['arabesque', 'full'],
    ['clementiSonatina', 'easy'],
    ['silentNight', 'easy'],
    ['largo', 'easy'],
    ['minuteWaltz', 'easy'],
    ['turkishMarch', 'easy'],
  ] as const)('%s (%s) marks both hands with the same dynamics', (id, variant) => {
    const s = builtInScore(songById(id)!, variant);
    const marks = (hand: string) => [...new Set(s.notes.filter((n) => n.hand === hand).map((n) => n.dynamic))].sort();
    expect(marks('L')).toEqual(marks('R'));
    expect(marks('L')).not.toContain(undefined);
  });
});
