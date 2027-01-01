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
  { id: 'twinkle', lang: 'en-US', bare: [], opening: 'Twinkle, twinkle, little star,', closing: 'How I wonder what you are!' },
  { id: 'mary', lang: 'en-US', bare: [], opening: 'Mary had a little lamb,', closing: 'its fleece was white as snow.' },
  { id: 'ode', lang: 'de-DE', bare: [36, 41], opening: 'Freude, schöner Götterfunken,', closing: 'wo dein sanfter Flügel weilt.' },
  { id: 'aucLair', lang: 'fr-FR', bare: [], opening: 'Au clair de la lune,', closing: "pour l'amour de Dieu." },
  { id: 'frere', lang: 'fr-FR', bare: [], opening: 'Frère Jacques, frère Jacques,', closing: 'Ding, dang, dong.' },
  { id: 'rowboat', lang: 'en-US', bare: [], opening: 'Row, row, row your boat', closing: 'life is but a dream.' },
  { id: 'jingle', lang: 'en-US', bare: [], opening: 'Jingle bells, jingle bells,', closing: 'open sleigh!' },
  { id: 'saints', lang: 'en-US', bare: [], opening: 'Oh, when the saints go marching in,', closing: 'when the saints go marching in.' },
  { id: 'amazing', lang: 'en-US', bare: [3, 12, 15, 20, 29], opening: 'Amazing grace, how sweet the sound', closing: 'but now I see.' },
  { id: 'greensleeves', lang: 'en-US', bare: [4, 9, 14, 23, 28], opening: 'Alas, my love, you do me wrong,', closing: 'delighting in your company.' },
  { id: 'oldMacDonald', lang: 'en-US', bare: [], opening: 'Old MacDonald had a farm,', closing: 'Old MacDonald had a farm, E-I-E-I-O!' },
  { id: 'silentNight', lang: 'en-US', bare: [1, 5, 17, 38, 40], opening: 'Silent night, holy night,', closing: 'sleep in heavenly peace.' },
  { id: 'largo', lang: 'en-US', bare: [], opening: "Goin' home, goin' home, I'm a goin' home;", closing: "goin' to fear no more." },
  { id: 'pombinhas', lang: 'pt-PT', bare: [], opening: 'As pombinhas da Catrina', closing: 'ao pombal de São João.' },
  { id: 'atireiOPau', lang: 'pt-PT', bare: [], opening: 'Atirei o pau ao gato-to,', closing: 'que o gato deu: miau!' },
  { id: 'caminhoDeViseu', lang: 'pt-PT', bare: [], opening: 'Indo eu, indo eu, a caminho de Viseu,', closing: "ora arreda lá p'ra trás!" },
  { id: 'machadinha', lang: 'pt-PT', bare: [], opening: 'Ah, ah, ah, minha machadinha,', closing: "p'ró meio da rua." },
  { id: 'malhao', lang: 'pt-PT', bare: [], opening: 'Ó Malhão, Malhão, que vida é a tua?', closing: 'passear na rua.' },
  { id: 'oliveiraDaSerra', lang: 'pt-PT', bare: [], opening: 'Ó oliveira da serra, o vento leva a flor,', closing: "p'ra o pé do meu amor." },
  { id: 'alecrim', lang: 'pt-PT', bare: [], opening: 'Alecrim, alecrim doirado', closing: 'a flor do monte era o alecrim?' },
  { id: 'josezito', lang: 'pt-PT', bare: [], opening: 'Josezito, já te tenho dito', closing: 'pra não mais voltar!' },
  { id: 'marEnrola', lang: 'pt-PT', bare: [15, 31, 47, 63, 80, 97, 114, 131, 147, 163], opening: 'O mar enrola na areia, ninguém sabe o que ele diz,', closing: 'porque se sente feliz.' },
  { id: 'papagaioLoiro', lang: 'pt-PT', bare: [], opening: 'Papagaio loiro, de bico doirado,', closing: 'papagaio loiro!' },
  { id: 'marianita', lang: 'pt-PT', bare: [15, 38, 53], opening: 'Os olhos da Marianita são verdes cor do limão.', closing: 'ai não, Marianita ai não.' },
  { id: 'donaAnica', lang: 'pt-PT', bare: [], opening: 'Senhora Dona Anica, venha abaixo ao seu jardim.', closing: 'a fazer assim, assim.' },
  { id: 'eraUmaVezUmCavalo', lang: 'pt-PT', bare: [], opening: 'Era uma vez um cavalo que vivia num lindo carrocel.', closing: 'não saía do lugar (chá lá lá).' },
  { id: 'chapeuTresBicos', lang: 'pt-PT', bare: [], opening: 'O meu chapéu tem três bicos,', closing: 'o chapéu não era meu.' },
  { id: 'regadinho', lang: 'pt-PT', bare: [], opening: 'Água leva o regadinho, água leva e vai regar.', closing: 'vou pensando cá pra mim!' },
  { id: 'viraDoMinho', lang: 'pt-PT', bare: [], opening: 'Meninas, vamos ao vira,', closing: 'são boas de dar.' },
  { id: 'oRama', lang: 'pt-PT', bare: [8, 25, 42, 51, 60], opening: 'Ó rama, ó que linda rama, ó rama da oliveira!', closing: 'ó rama do olival!' },
  { id: 'barata', lang: 'pt-PT', bare: [], opening: 'A barata diz que tem sapatinhos de veludo.', closing: 'ela tem é o pé peludo!' },
  { id: 'meninoDormindo', lang: 'pt-PT', bare: [], opening: 'O Menino está dormindo nas palhinhas despidinho.', closing: 'tão pobrezinho.' },
  { id: 'circleUnbroken', lang: 'en-US', bare: [41], opening: 'There are loved ones in the glory', closing: 'in the sky?' },
  { id: 'drunkenSailor', lang: 'en-US', bare: [], opening: 'What shall we do with the drunken sailor,', closing: 'Early in the morning.' },
  { id: 'leaveHerJohnny', lang: 'en-US', bare: [5, 8, 21, 24], opening: 'Oh times is hard and wages low.', closing: "'Tis time for us to leave her." },
];

const INSTRUMENTAL = ['minuetG', 'furElise', 'preludeC', 'gymnopedie', 'canon', 'musetteD', 'clementiSonatina', 'arabesque', 'minuteWaltz', 'turkishMarch', 'entertainer', 'waltzFlowers', 'valkyries', 'toccataD', 'moonlight', 'clairDeLune', 'mountainKing'];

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
    it(`${id} sings its words on the right notes in every version`, () => {
      const song = songById(id)!;
      for (const variant of builtInVariants(song)) {
        const score = builtInScore(song, variant);
        const sung = words(score);
        const right = onsets(score, 'R');
        expect(sung, variant).toContain(opening);
        expect(sung.slice(-closing.length), variant).toBe(closing);
        expect(right.flatMap((lyrics, i) => (lyrics.length ? [] : [i])), variant).toEqual(bare);
      }
    });
  }
});

describe('the words of When the Saints', () => {
  it('spell "number" as one word', () => {
    expect(words(builtInScore(songById('saints')!, 'easy'))).toContain('in that number,');
  });
});

describe('the words of Korobeiniki', () => {
  it('are its first verse, in Russian', () => {
    const song = songById('korobeiniki');
    expect(song).toBeDefined();
    const score = builtInScore(song!, builtInVariants(song!).at(-1)!);
    const sung = words(score);
    expect(score.lang).toBe('ru-RU');
    expect(sung).toContain('Ой, полна, полна коробушка,');
    expect(sung).toMatch(/Молодецкого плеча!$/);
  });
});

describe('the language of the built-in songs', () => {
  it('is the one their words are written in, in every version', () => {
    const spoken = SONGS_WITH_WORDS.map(({ id }) => {
      const song = songById(id)!;
      return [id, [...new Set(builtInVariants(song).map((variant) => builtInScore(song, variant).lang))]];
    });
    expect(Object.fromEntries(spoken)).toEqual(Object.fromEntries(SONGS_WITH_WORDS.map(({ id, lang }) => [id, [lang]])));
  });
});

describe('a built-in song', () => {
  it('comes with words, unless it is listed as instrumental', () => {
    const silent = BUILT_IN_SONGS.filter((song) => builtInVariants(song).some((variant) => !words(builtInScore(song, variant))));
    expect(silent.map((song) => song.id).sort()).toEqual([...INSTRUMENTAL].sort());
  });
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

  it('leaves the real hyphen out of a syllable the sheet hyphenates itself', () => {
    const [first] = writtenLyrics(exportMusicXml(builtInScore(songById('oldMacDonald')!, 'easy'))).flat().filter(([text]) => text.startsWith('E'));
    expect(first).toEqual(['E', 'begin']);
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
    for (const song of INSTRUMENTAL.map((id) => songById(id)!)) {
      for (const variant of builtInVariants(song)) {
        const score = builtInScore(song, variant);
        if (!score.musicxml) expect(exportMusicXml(score), score.id).not.toContain('<lyric');
      }
    }
  });
});
