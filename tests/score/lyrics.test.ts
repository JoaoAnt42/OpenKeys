// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Score, ScoreNote } from '../../src/core/types';
import { BUILT_IN_SONGS, songById } from '../../src/core/content/songs';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { parseAbc } from '../../src/core/score/abc';
import { exportMusicXml } from '../../src/core/score/export-musicxml';

type Syllabic = 'single' | 'begin' | 'middle' | 'end';
type Sung = ScoreNote & { lyric?: { text: string; syllabic: Syllabic } };

const SONGS_WITH_WORDS = [
  { id: 'twinkle', bare: 0, opening: 'Twinkle, twinkle, little star,', closing: 'How I wonder what you are!' },
  { id: 'mary', bare: 0, opening: 'Mary had a little lamb,', closing: 'its fleece was white as snow.' },
  { id: 'ode', bare: 2, opening: 'Freude, schöner Götterfunken,', closing: 'wo dein sanfter Flügel weilt.' },
  { id: 'aucLair', bare: 0, opening: 'Au clair de la lune,', closing: "pour l'amour de Dieu." },
  { id: 'frere', bare: 0, opening: 'Frère Jacques, frère Jacques,', closing: 'Ding, dang, dong.' },
  { id: 'rowboat', bare: 0, opening: 'Row, row, row your boat', closing: 'life is but a dream.' },
  { id: 'jingle', bare: 0, opening: 'Jingle bells, jingle bells,', closing: 'open sleigh!' },
  { id: 'saints', bare: 0, opening: 'Oh, when the saints go marching in,', closing: 'when the saints go marching in.' },
  { id: 'amazing', bare: 5, opening: 'Amazing grace, how sweet the sound', closing: 'but now I see.' },
  { id: 'greensleeves', bare: 5, opening: 'Alas, my love, you do me wrong,', closing: 'delighting in your company.' },
  { id: 'oldMacDonald', bare: 0, opening: 'Old MacDonald had a farm,', closing: 'Old MacDonald had a farm, EIEIO!' },
  { id: 'silentNight', bare: 5, opening: 'Silent night, holy night,', closing: 'sleep in heavenly peace.' },
];

const onsets = (score: Score, hand?: 'R') => {
  const notes = (score.notes as Sung[]).filter((n) => !hand || n.hand === hand).sort((a, b) => a.startBeat - b.startBeat);
  const beats = [...new Set(notes.map((n) => n.startBeat))];
  return beats.map((beat) => notes.filter((n) => n.startBeat === beat).flatMap((n) => (n.lyric ? [n.lyric] : [])));
};

const words = (score: Score) =>
  onsets(score, 'R')
    .flat()
    .map((l) => (l.syllabic === 'begin' || l.syllabic === 'middle' ? l.text : `${l.text} `))
    .join('')
    .trim();

const SMALL =
  'X:1\nT:Words\nM:4/4\nL:1/4\nK:C\n' +
  'C D E F | G A [CEG] B | c d e2- | e2 f2 |]\n' +
  'w: Ba-na-na Si-_lent num~ber * oh my long * end\n';

const SMALL_WORDS: [string, Syllabic][][] = [
  [['Ba', 'begin']], [['na', 'middle']], [['na', 'end']], [['Si', 'begin']],
  [], [['lent', 'end']], [['num ber', 'single']], [],
  [['oh', 'single']], [['my', 'single']], [['long', 'single']], [['end', 'single']],
];

const writtenLyrics = (xml: string) => {
  const groups: [string, string][][] = [];
  for (const note of new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('note')) {
    if (note.querySelector('rest')) continue;
    if (!note.querySelector('chord')) groups.push([]);
    for (const l of note.querySelectorAll('lyric'))
      groups.at(-1)!.push([l.querySelector('text')!.textContent!, l.querySelector('syllabic')!.textContent!]);
  }
  return groups;
};

describe('words of the built-in songs', () => {
  for (const { id, bare, opening, closing } of SONGS_WITH_WORDS) {
    it(`${id} sings its words from the first to the last struck note on every version`, () => {
      const song = songById(id)!;
      for (const variant of builtInVariants(song)) {
        const score = builtInScore(song, variant);
        const sung = words(score);
        const right = onsets(score, 'R');
        expect(sung, variant).toContain(opening);
        expect(sung.slice(-closing.length), variant).toBe(closing);
        expect(right.at(-1), variant).toHaveLength(1);
        expect(right.filter((lyrics) => !lyrics.length).length, variant).toBe(bare);
      }
    });
  }
});

describe('words written in ABC', () => {
  it('puts one syllable on each sung note or chord and marks its place in the word', () => {
    expect(onsets(parseAbc(SMALL))).toEqual(SMALL_WORDS.map((group) => group.map(([text, syllabic]) => ({ text, syllabic }))));
  });

  it('writes each syllable once in the sheet, on the first part of a note split at a barline', () => {
    const splitSecondPart: [string, Syllabic][] = [];
    const expected = [...SMALL_WORDS.slice(0, 11), splitSecondPart, ...SMALL_WORDS.slice(11)];

    expect(writtenLyrics(exportMusicXml(parseAbc(SMALL)))).toEqual(expected);
  });

  it('adds no words to the sheet of an instrumental piece', () => {
    const withWords = new Set(SONGS_WITH_WORDS.map((s) => s.id));
    for (const song of BUILT_IN_SONGS.filter((s) => !withWords.has(s.id))) {
      for (const variant of builtInVariants(song)) {
        const score = builtInScore(song, variant);
        if (!score.musicxml) expect(exportMusicXml(score), score.id).not.toContain('<lyric');
      }
    }
  });
});
