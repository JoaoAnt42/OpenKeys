// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import credits from '../../CREDITS.md?raw';
import { songById } from '../../src/core/content/songs';
import { soundingEndBeat } from '../../src/core/playback/pedal';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { estimateDifficulty } from '../../src/core/score/difficulty';

const ABC_SONGS = ['oldMacDonald', 'silentNight', 'largo'];
const ADDED_MUTOPIA_EDITIONS = {
  musetteD: { page: 79, file: 'musette-in-d-full.musicxml' },
  clementiSonatina: { page: 804, file: 'clementi-sonatina-op36-1-full.musicxml' },
  arabesque: { page: 203, file: 'burgmuller-arabesque-full.musicxml' },
  minuteWaltz: { page: 483, file: 'chopin-minute-waltz-full.musicxml' },
  turkishMarch: { page: 108, file: 'mozart-turkish-march-full.musicxml' },
  entertainer: { page: 263, file: 'joplin-entertainer-full.musicxml' },
};
const MUTOPIA_EDITIONS = {
  ...ADDED_MUTOPIA_EDITIONS,
  furElise: { page: 931, file: 'fur-elise-full.musicxml' },
};
const MUTOPIA_SONGS = Object.keys(ADDED_MUTOPIA_EDITIONS);
const NEW_SONGS = [...ABC_SONGS, ...MUTOPIA_SONGS];

describe('the added songs', () => {
  it('give every difficulty from 2 to 9 at least 2 of them', () => {
    const added = NEW_SONGS.map((id) => {
      const song = songById(id)!;
      return { id, ratings: builtInVariants(song).map((variant) => estimateDifficulty(builtInScore(song, variant)).level) };
    });
    const short = [2, 3, 4, 5, 6, 7, 8, 9]
      .map((difficulty) => ({ difficulty, songs: added.filter((song) => song.ratings.includes(difficulty)).map((song) => song.id) }))
      .filter((level) => level.songs.length < 2);
    expect(short).toEqual([]);
  });

  it.each(NEW_SONGS)('%s has its arrangements', (id) => {
    const song = songById(id);
    expect(song).toBeDefined();
    expect(builtInVariants(song!)).toEqual(MUTOPIA_SONGS.includes(id) ? ['R', 'easy', 'full'] : ['R', 'easy']);
  });

  it.each(Object.entries(MUTOPIA_EDITIONS))('%s (full) is licensed and credited to its Mutopia edition', (id, { page, file }) => {
    const song = songById(id);
    expect(song).toBeDefined();
    expect(song!.fullLicense).toMatch(/mutopia/i);
    expect(song!.fullLicense).toMatch(/public domain/i);
    expect(builtInScore(song!, 'full').license).toBe(song!.fullLicense);
    const row = credits.split('\n').find((line) => line.includes(file));
    expect(row).toMatch(new RegExp(`piece-info\\.cgi\\?id=${page}(?!\\d)`));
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
