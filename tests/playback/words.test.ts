import { describe, expect, it } from 'vitest';
import { songById } from '../../src/core/content/songs';
import { Player, type PlayerConfig } from '../../src/core/playback/player';
import { RecordingSink } from '../../src/core/playback/sink';
import { phrasesOf, speechRate } from '../../src/core/playback/words';
import { builtInScore, builtInVariants } from '../../src/core/progress/library';
import { parseAbc } from '../../src/core/score/abc';
import type { Score, ScoreNote } from '../../src/core/types';
import { Ticks } from '../follow/harness';
import { piece } from '../synth';

const LINES = [
  'Beautiful yellow butterflies everywhere.',
  'Wonderful little children celebrating.',
  'Seventeen musicians performing together.',
  'Everybody remembering yesterday\'s adventure.',
];

function sungScore(): Score {
  return {
    id: 'sung',
    title: 'sung',
    source: 'json',
    tempoMap: [{ beat: 0, bpm: 60 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures: LINES.map((_, index) => ({ index, startBeat: index * 4, lengthBeats: 4 })),
    notes: LINES.flatMap((line) => line.split(' ')).map((text, i) => ({
      id: `n${i}`,
      midi: 60,
      startBeat: i,
      durationBeats: 1,
      measure: Math.floor(i / 4),
      hand: 'R' as const,
      lyric: { text, syllabic: 'single' as const },
    })),
  };
}

function spoken(config: Partial<PlayerConfig>, fromBeat: number, forSeconds: number) {
  let t = 10;
  const ticks = new Ticks();
  const sink = new RecordingSink();
  const p = new Player(() => t, ticks, sink, sink);
  p.setScore(sungScore());
  p.configure({ countInBars: 0, ...config });
  const heard: { text: string; time: number; seconds: number }[] = [];
  p.phrase.on((phrase) => heard.push(phrase));
  const start = p.start(fromBeat);
  while (t < start + forSeconds) {
    t += 0.025;
    ticks.run();
  }
  p.stop();
  const round = (seconds: number) => Math.round(seconds * 1000) / 1000;
  return heard.map(({ text, time, seconds }) => ({ text, at: round(time - start), seconds: round(seconds) }));
}

describe('speaking the words', () => {
  it('slows down with the tempo and speaks only the phrases that start in the range, on every pass', () => {
    const written = spoken({ tempoFactor: 1.25 }, 0, 1)[0];
    const slower = spoken({ tempoFactor: 1 }, 0, 1)[0];
    const looped = spoken({ loop: { startBeat: 2, endBeat: 10 } }, 2, 15);
    const midway = spoken({}, 6, 11);

    expect({ written, slower, looped, midway }).toEqual({
      written: { text: LINES[0], at: 0, seconds: 3.2 },
      slower: { text: LINES[0], at: 0, seconds: 4 },
      looped: [
        { text: LINES[1], at: 2, seconds: 4 },
        { text: LINES[2], at: 6, seconds: 2 },
        { text: LINES[1], at: 10, seconds: 4 },
        { text: LINES[2], at: 14, seconds: 2 },
      ],
      midway: [
        { text: LINES[2], at: 2, seconds: 4 },
        { text: LINES[3], at: 6, seconds: 4 },
      ],
    });

    const faster = speechRate(written.text, written.seconds);
    const gentler = speechRate(slower.text, slower.seconds);
    expect(faster).toBeLessThan(2);
    expect(gentler).toBeGreaterThan(0.5);
    expect(gentler).toBeLessThan(faster);
  });
});

type Syllabic = NonNullable<ScoreNote['lyric']>['syllabic'];
type Sung = [beat: number, text: string, syllabic?: Syllabic, beats?: number];

const textsOf = (score: Score) => phrasesOf(score).map((phrase) => phrase.text);

const songOf = (sung: Sung[]): Score => ({
  ...piece(sung.map(([beat, text, syllabic = 'single', beats = 1]) => [beat, beats, 60, { lyric: { text, syllabic } }])),
  tempoMap: [{ beat: 0, bpm: 60 }],
});

const inARow = (words: string, syllabic?: Syllabic): Sung[] => words.split(' ').map((text, beat) => [beat, text, syllabic]);

describe('cutting the words into phrases', () => {
  it.each<[string, Sung[], string[]]>([
    ['at punctuation, once the phrase lasts 1.5 s', inARow('Oh, yes, we go.'), ['Oh, yes,', 'we go.']],
    ['after 6 s with no punctuation', inARow('a b c d e f g h'), ['a b c d e f', 'g h']],
    ['at a rest of one beat', [[0, 'a'], [1, 'b'], [3, 'c'], [4, 'd']], ['a b', 'c d']],
    ['not at a rest of half a beat', [[0, 'a'], [1, 'b'], [2.5, 'c']], ['a b c']],
  ])('%s', (_, sung, phrases) => {
    expect(textsOf(songOf(sung))).toEqual(phrases);
  });

  it.each<[string, Sung[], string[]]>([
    ['ends a word with no end at the next word', [[0, 'Ba', 'begin'], [1, 'oh'], [2, 'na', 'middle'], [3, 'ni', 'begin']], ['Ba oh na ni']],
    ['cuts a word with no end after 6 s', inARow('a b c d e f g h', 'middle'), ['abcdef', 'gh']],
    ['cuts a word with no end at a rest', [[0, 'a', 'begin'], [1, 'b', 'middle'], [3, 'c', 'middle']], ['ab', 'c']],
    ['never cuts a word that ends', [...inARow('a b c d e f g h', 'middle'), [9, 'i', 'end']], ['abcdefghi']],
  ])('%s', (_, sung, phrases) => {
    expect(textsOf(songOf(sung))).toEqual(phrases);
  });

  it.each([
    ['keeps the syllables of a melody split across hands', 'c C, e G |]\nw: one two three four\n', ['one two three four']],
    ['hears no rest while the other hand holds a melody note', 'c C, C,2 | c4 |]\nw: go down * up\n', ['go down up']],
  ])('%s', (_, tune, phrases) => {
    expect(textsOf(parseAbc(`X:1\nM:4/4\nL:1/4\nQ:1/4=60\nK:C\n${tune}`))).toEqual(phrases);
  });

  it('follows the right hand when both hands sing the words in their own rhythm', () => {
    const duet = 'V:1 clef=treble\nc3/2 B/ A G |]\nw: Joy to the world\nV:2 clef=bass\nC, D, E, F, |]\nw: Joy to the world\n';
    expect(textsOf(parseAbc(`X:1\nM:4/4\nL:1/4\nQ:1/4=60\nK:C\n${duet}`))).toEqual(['Joy to the world']);
  });

  it.each([
    ['aucLair', ['prête-moi', 'ouvre-moi']],
    ['frere', ['Dormez-vous?']],
    ['jingle', ['one-horse']],
    ['oldMacDonald', ['E-I-E-I-O!']],
    ['largo', ['quiet-like,']],
    ['atireiOPau', ['gato-to,', 'morreu-reu-reu.', 'Chica-ca', 'admirou-se-se']],
    ['malhao', ['terrim-tim-tim,']],
    ['oliveiraDaSerra', ['ó-i-ó-ai,']],
    ['marEnrola', ['vê-la']],
    ['papagaioLoiro', ['leva-me']],
  ])('keeps the real hyphens of %s in every version', (id, hyphenated) => {
    const song = songById(id)!;
    for (const variant of builtInVariants(song)) {
      const spokenWords = textsOf(builtInScore(song, variant)).join(' ').split(' ');
      expect(spokenWords, variant).toEqual(expect.arrayContaining(hyphenated));
    }
  });
});
