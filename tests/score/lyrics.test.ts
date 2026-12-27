// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Score, ScoreNote } from '../../src/core/types';
import { BUILT_IN_SONGS, songById } from '../../src/core/content/songs';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { parseAbc } from '../../src/core/score/abc';
import { parseOpenKeysJson, serializeScore } from '../../src/core/score/json';
import { exportMusicXml } from '../../src/core/score/export-musicxml';

type Syllabic = NonNullable<ScoreNote['lyric']>['syllabic'];

const SONGS_WITH_WORDS = [
  { id: 'twinkle', bare: [], opening: 'Twinkle, twinkle, little star,', closing: 'How I wonder what you are!' },
  { id: 'mary', bare: [], opening: 'Mary had a little lamb,', closing: 'its fleece was white as snow.' },
  { id: 'ode', bare: [36, 41], opening: 'Freude, schöner Götterfunken,', closing: 'wo dein sanfter Flügel weilt.' },
  { id: 'aucLair', bare: [], opening: 'Au clair de la lune,', closing: "pour l'amour de Dieu." },
  { id: 'frere', bare: [], opening: 'Frère Jacques, frère Jacques,', closing: 'Ding, dang, dong.' },
  { id: 'rowboat', bare: [], opening: 'Row, row, row your boat', closing: 'life is but a dream.' },
  { id: 'jingle', bare: [], opening: 'Jingle bells, jingle bells,', closing: 'open sleigh!' },
  { id: 'saints', bare: [], opening: 'Oh, when the saints go marching in,', closing: 'when the saints go marching in.' },
  { id: 'amazing', bare: [3, 12, 15, 20, 29], opening: 'Amazing grace, how sweet the sound', closing: 'but now I see.' },
  { id: 'greensleeves', bare: [4, 9, 14, 23, 28], opening: 'Alas, my love, you do me wrong,', closing: 'delighting in your company.' },
  { id: 'oldMacDonald', bare: [], opening: 'Old MacDonald had a farm,', closing: 'Old MacDonald had a farm, EIEIO!' },
  { id: 'silentNight', bare: [1, 5, 17, 38, 40], opening: 'Silent night, holy night,', closing: 'sleep in heavenly peace.' },
  { id: 'largo', bare: [], opening: "Goin' home, goin' home, I'm a goin' home;", closing: "goin' to fear no more." },
  { id: 'pombinhas', bare: [], opening: 'As pombinhas da Catrina', closing: 'ao pombal de São João.' },
  { id: 'atireiOPau', bare: [], opening: 'Atirei o pau ao gatoto,', closing: 'que o gato deu: miau!' },
  { id: 'caminhoDeViseu', bare: [], opening: 'Indo eu, indo eu, a caminho de Viseu,', closing: "ora arreda lá p'ra trás!" },
  { id: 'machadinha', bare: [], opening: 'Ah, ah, ah, minha machadinha,', closing: "p'ró meio da rua." },
  { id: 'malhao', bare: [], opening: 'Ó Malhão, Malhão, que vida é a tua?', closing: 'passear na rua.' },
  { id: 'oliveiraDaSerra', bare: [], opening: 'Ó oliveira da serra, o vento leva a flor,', closing: "p'ra o pé do meu amor." },
];

const onsets = (score: Score, hand?: 'R') => {
  const notes = score.notes.filter((n) => !hand || n.hand === hand).sort((a, b) => a.startBeat - b.startBeat);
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
        expect(right.flatMap((lyrics, i) => (lyrics.length ? [] : [i])), variant).toEqual(bare);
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

  it('keeps to the first verse when a second one is longer, and never sings symbol lines', () => {
    const verses = parseAbc('X:1\nL:1/4\nK:C\nC D E F | G A B c |]\ns: "Am" * "G" *\nw: one two three four five\nw: eins zwei drei vier fünf sechs sieben acht\n');
    expect(words(verses)).toBe('one two three four five');
  });

  it('reads a verse continued with a backslash without losing notes', () => {
    const continued = parseAbc('X:1\nL:1/4\nK:C\nC D E F |\nw: a b \\\nw: c d\nG A B c | C4 |]\nw: e f g h i\n');
    expect(continued.notes).toHaveLength(9);
    expect(words(continued)).toBe('a b c d e f g h i');
  });

  it('shows the words of the lower voice in the bars where the upper one rests', () => {
    const answer =
      'X:1\nL:1/4\n%%score (S A) | B\nK:C\nV:S clef=treble\nV:A clef=treble\nV:B clef=bass\n' +
      '[V:S] c2 c2 | z4 |]\nw: Who goes\n[V:A] E4 | E2 E2 |]\nw: x I do\n[V:B] C,4 | C,4 |]\n';
    expect(words(parseAbc(answer))).toBe('Who goes I do');
  });

  it('keeps the word of a note played as a trill or a turn', () => {
    const ornaments = 'X:1\nL:1/4\nK:C\n|: C TD {c}E !turn!F :|\nw: one two three four\n';
    expect(words(parseAbc(ornaments))).toBe('one two three four one two three four');
  });

  it('shows the words of the upper voice when two voices of one hand sing', () => {
    const choir =
      'X:1\nL:1/4\n%%score (S A) | B\nK:C\nV:S clef=treble\nV:A clef=treble\nV:B clef=bass\n' +
      '[V:S] c2 E2 | G4 |]\nw: Glo-ri-a\n[V:A] E E E E | E4 |]\nw: a b c d e\n[V:B] C,4 | C,4 |]\nw: low notes\n';
    const written = writtenLyrics(exportMusicXml(parseAbc(choir))).flat().map(([text]) => text);
    expect(written).toEqual(['Glo', 'ri', 'low', 'a', 'notes']);
  });

  it('writes a syllable once on a note drawn as two tied ones', () => {
    expect(writtenLyrics(exportMusicXml(parseAbc('X:1\nM:4/4\nL:1/8\nK:C\nC5 D3 |]\nw: long end\n')))).toEqual([[['long', 'single']], [], [['end', 'single']]]);
  });

  it('keeps the word of a note another voice plays at the same time', () => {
    const unison = 'X:1\nM:4/4\nL:1/4\n%%score (A S) | B\nK:C\nV:A clef=treble\nV:S clef=treble\nV:B clef=bass\n[V:A] c4 |]\n[V:S] c4 |]\nw: oh\n[V:B] C,4 |]\n';
    const xml = exportMusicXml(parseAbc(unison));
    expect(writtenLyrics(xml)).toEqual([[['oh', 'single']], []]);
    expect(xml.match(/<pitch>/g)).toHaveLength(2);
  });

  it('drops a malformed word from an OpenKeys file and keeps the good ones', () => {
    const score = parseAbc(SMALL);
    const file = serializeScore({ ...score, notes: score.notes.map((n, i) => (i === 0 ? { ...n, lyric: {} as never } : n)) });
    const [first, second] = parseOpenKeysJson(file).notes;
    expect(first).not.toHaveProperty('lyric');
    expect(second.lyric).toEqual({ text: 'na', syllabic: 'middle' });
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
