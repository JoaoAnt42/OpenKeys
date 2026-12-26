// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import credits from '../../CREDITS.md?raw';
import { songById } from '../../src/core/content/songs';
import { builtInEntries, builtInScore, builtInVariants } from '../../src/core/progress/library';
import { lastBar } from '../helpers';

const ABC_SONGS = ['oldMacDonald', 'silentNight', 'brahmsLullaby'];
const MUTOPIA_PAGES = { musetteD: 79, clementiSonatina: 804, arabesque: 203, minuteWaltz: 483, turkishMarch: 108, entertainer: 263 };
const MUTOPIA_SONGS = Object.keys(MUTOPIA_PAGES);
const NEW_SONGS = [...ABC_SONGS, ...MUTOPIA_SONGS];

describe('the added songs', () => {
  it('give every difficulty from 2 to 9 at least 2 of them', () => {
    const added = builtInEntries().filter((e) => NEW_SONGS.includes(e.pieceId!));
    const short = [2, 3, 4, 5, 6, 7, 8, 9]
      .map((difficulty) => ({ difficulty, songs: added.filter((e) => e.variants.some((v) => v.difficulty === difficulty)).map((e) => e.pieceId) }))
      .filter((level) => level.songs.length < 2);
    expect(short).toEqual([]);
  });

  it.each(NEW_SONGS)('%s has its arrangements, with both hands ending in the same bar', (id) => {
    const song = songById(id);
    expect(song).toBeDefined();
    const variants = builtInVariants(song!);
    expect(variants).toEqual(MUTOPIA_SONGS.includes(id) ? ['R', 'easy', 'full'] : ['R', 'easy']);
    for (const variant of variants.filter((v) => v !== 'R')) {
      const s = builtInScore(song!, variant);
      expect(s.notes.some((n) => n.hand === 'L'), variant).toBe(true);
      expect(s.notes.some((n) => n.hand === 'R'), variant).toBe(true);
      expect(lastBar(s, 'L'), variant).toBe(lastBar(s, 'R'));
    }
  });

  it.each(Object.entries(MUTOPIA_PAGES))('%s (full) is licensed and credited to its Mutopia edition', (id, page) => {
    const song = songById(id);
    expect(song).toBeDefined();
    expect(song!.fullLicense).toMatch(/mutopia/i);
    expect(song!.fullLicense).toMatch(/public domain/i);
    expect(builtInScore(song!, 'full').license).toBe(song!.fullLicense);
    expect(credits).toMatch(new RegExp(`piece-info\\.cgi\\?id=${page}(?!\\d)`));
  });
});
