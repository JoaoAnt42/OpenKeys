import arabesqueFullXml from './scores/burgmuller-arabesque-full.musicxml?raw';
import minuteWaltzFullXml from './scores/chopin-minute-waltz-full.musicxml?raw';
import clairDeLuneFullXml from './scores/clair-de-lune-full.musicxml?raw';
import clementiFullXml from './scores/clementi-sonatina-op36-1-full.musicxml?raw';
import furEliseFullXml from './scores/fur-elise-full.musicxml?raw';
import gymnopedieFullXml from './scores/gymnopedie-1-full.musicxml?raw';
import entertainerFullXml from './scores/joplin-entertainer-full.musicxml?raw';
import moonlightFullXml from './scores/moonlight-1-full.musicxml?raw';
import mountainKingFullXml from './scores/mountain-king-full.musicxml?raw';
import turkishMarchFullXml from './scores/mozart-turkish-march-full.musicxml?raw';
import musetteFullXml from './scores/musette-in-d-full.musicxml?raw';

/**
 * Built-in songs: compositions in the public domain, arranged by the OpenKeys and Duetkeys projects
 * (arrangements released under CC0 / MIT with the code). Most are written in ABC, with graded versions:
 * "Right hand" (derived), "Easy" (two hands, simple left hand) and sometimes "Full". Some have only a full score.
 * A full version can instead be a bundled MusicXML score (`fullMusicXml`), but only one the
 * maintainers have confirmed is free to use; credit it in `fullLicense` and CREDITS.md.
 */
export interface BuiltInSong {
  id: string;
  title: string;
  composer: string;
  /** Short note shown in the library. */
  blurb: string;
  easy?: string;
  full?: string;
  /** Full version as MusicXML, used instead of `full` (keeps the score's own layout and fingering). */
  fullMusicXml?: string;
  /** Licence line for the MusicXML full version, which is not one of our arrangements. */
  fullLicense?: string;
  tags: string[];
  lang?: string;
}

export const SONG_LICENSE = 'Public-domain composition; arrangement © OpenKeys and Duetkeys contributors, CC0';
const MUTOPIA_LICENSE = 'Public-domain composition and Mutopia Project edition, also in the public domain';

const TWINKLE_WORDS = 'Twin-kle, twin-kle, lit-tle star, How I won-der what you are! Up a-bove the world so high, Like a dia-mond in the sky. Twin-kle, twin-kle, lit-tle star, How I won-der what you are!';
const ODE_WORDS =
  'Freu-de, schö-ner Göt-ter-fun-ken, Toch-ter aus E-ly-si-um, wir be-tre-ten feu-er-trun-ken, Himm-li-sche, dein Hei-lig-tum! Dei-ne Zau-ber bin-den_ wie-der, was die_ Mo-de streng ge-teilt; al-le Men-schen wer-den Brü-der, wo dein sanf-ter Flü-gel weilt.';

const H = (t: string, extra = '') => `X:1\nT:${t}\n${extra}`;

export const BUILT_IN_SONGS: BuiltInSong[] = [
  {
    id: 'twinkle',
    title: 'Twinkle, Twinkle, Little Star',
    composer: 'Traditional',
    lang: 'en-US',
    blurb: 'A five-finger melody with one stretch to A, over chords.',
    tags: ['beginner', 'C major'],
    easy: H('Twinkle, Twinkle, Little Star', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=96\nK:C\n') +
      `V:1 clef=treble\n!1!C C !5!G G | !6!A A !5!G2 | !4!F F E E | D D !1!C2 | G G F F | E E D2 | G G F F | E E D2 | C C G G | A A G2 | F F E E | D D C2 |]\n` +
      `w: ${TWINKLE_WORDS}\n` +
      `V:2 clef=bass\nC,4 | F,2 C,2 | F,2 C,2 | G,,2 C,2 | C,2 F,2 | C,2 G,,2 | C,2 F,2 | C,2 G,,2 | C,4 | F,2 C,2 | F,2 C,2 | G,,2 C,2 |]\n`,
    full: H('Twinkle, Twinkle, Little Star', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=96\nK:C\n') +
      `V:1 clef=treble\nC C G G | A A G2 | F F E E | D D C2 | G G F F | E E D2 | G G F F | E E D2 | C C G G | A A G2 | F F E E | D D C2 |]\n` +
      `w: ${TWINKLE_WORDS}\n` +
      `V:2 clef=bass\n[C,E,G,]4 | [F,A,C]2 [E,G,C]2 | [F,A,C]2 [E,G,C]2 | [G,,B,,D,]2 [C,E,G,]2 | [E,G,C]2 [F,A,C]2 | [E,G,C]2 [G,B,D]2 | [E,G,C]2 [F,A,C]2 | [E,G,C]2 [G,B,D]2 | [C,E,G,]4 | [F,A,C]2 [E,G,C]2 | [F,A,C]2 [E,G,C]2 | [G,,B,,D,]2 [C,E,G,]2 |]\n`,
  },
  {
    id: 'mary',
    title: 'Mary Had a Little Lamb',
    composer: 'Traditional',
    lang: 'en-US',
    blurb: 'Four notes, steady quarter notes.',
    tags: ['beginner', 'C major'],
    easy: H('Mary Had a Little Lamb', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=100\nK:C\n') +
      `V:1 clef=treble\n!3!E !2!D !1!C D | E E E2 | D D D2 | E G G2 | E D C D | E E E E | D D E D | C4 |]\n` +
      `w: Ma-ry had a lit-tle lamb, lit-tle lamb, lit-tle lamb, Ma-ry had a lit-tle lamb, its fleece was white as snow.\n` +
      `V:2 clef=bass\nC,4 | C,4 | G,,4 | C,4 | C,4 | C,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'ode',
    title: 'Ode to Joy',
    composer: 'Ludwig van Beethoven',
    lang: 'de-DE',
    blurb: 'The theme from the Ninth Symphony, in C.',
    tags: ['beginner', 'C major'],
    easy: H('Ode to Joy', 'C:Ludwig van Beethoven\nM:4/4\nL:1/4\nQ:1/4=100\nK:C\n') +
      `V:1 clef=treble\n!mf!!3!E E !4!F !5!G | G F E D | !1!C C D E | E3/2 D/ D2 | E E F G | G F E D | C C D E | D3/2 C/ C2 | D D E C | D E/F/ E C | D E/F/ E D | C D G,2 | E E F G | G F E D | C C D E | D3/2 C/ C2 |]\n` +
      `w: ${ODE_WORDS}\n` +
      `V:2 clef=bass\nC,4 | G,,4 | C,4 | G,,2 G,,2 | C,4 | G,,4 | C,4 | G,,2 C,2 | G,,4 | C,2 G,,2 | C,2 G,,2 | C,2 G,,2 | C,4 | G,,4 | C,4 | G,,2 C,2 |]\n`,
    full: H('Ode to Joy', 'C:Ludwig van Beethoven\nM:4/4\nL:1/8\nQ:1/4=100\nK:C\n') +
      `V:1 clef=treble\n!mf!E2 E2 F2 G2 | G2 F2 E2 D2 | C2 C2 D2 E2 | E3 D D4 | E2 E2 F2 G2 | G2 F2 E2 D2 | C2 C2 D2 E2 | D3 C C4 | !p!D2 D2 E2 C2 | D2 EF E2 C2 | D2 EF E2 D2 | C2 D2 G,4 | !f!E2 E2 F2 G2 | G2 F2 E2 D2 | C2 C2 D2 E2 | D3 C C4 |]\n` +
      `w: ${ODE_WORDS}\n` +
      `V:2 clef=bass\nC,G,E,G, C,G,E,G, | B,,G,D,G, B,,G,D,G, | C,G,E,G, C,G,E,G, | B,,G,D,G, B,,G,D,G, | C,G,E,G, C,G,E,G, | B,,G,D,G, B,,G,D,G, | C,G,E,G, C,G,E,G, | B,,G,D,G, C,G,E,G, | B,,G,D,G, C,G,E,G, | B,,G,D,G, C,G,E,G, | B,,G,D,G, C,G,E,G, | C,G,E,G, B,,G,D,G, | C,G,E,G, C,G,E,G, | B,,G,D,G, B,,G,D,G, | C,G,E,G, C,G,E,G, | B,,G,D,G, C,4 |]\n`,
  },
  {
    id: 'aucLair',
    title: 'Au clair de la lune',
    composer: 'Traditional (French)',
    lang: 'fr-FR',
    blurb: 'A gentle tune with a stepwise middle section.',
    tags: ['beginner', 'C major'],
    easy: H('Au clair de la lune', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=92\nK:C\n') +
      `V:1 clef=treble\nC C C D | E2 D2 | C E D D | C4 | C C C D | E2 D2 | C E D D | C4 | D D D D | A,2 A,2 | D C B, A, | G,4 | C C C D | E2 D2 | C E D D | C4 |]\n` +
      `w: Au clair de la lu-ne, mon a-mi Pier-rot, prê-te\\--moi ta plu-me pour é-crire un mot. Ma chan-delle est mor-te, je n'ai plus de feu; ou-vre\\--moi ta por-te pour l'a-mour de Dieu.\n` +
      `V:2 clef=bass\nC,4 | G,,4 | C,2 G,,2 | C,4 | C,4 | G,,4 | C,2 G,,2 | C,4 | G,,4 | D,4 | G,,4 | G,,4 | C,4 | G,,4 | C,2 G,,2 | C,4 |]\n`,
  },
  {
    id: 'frere',
    title: 'Frère Jacques',
    composer: 'Traditional (French)',
    lang: 'fr-FR',
    blurb: 'Eighth notes and a leap down to G.',
    tags: ['beginner', 'C major'],
    easy: H('Frère Jacques', 'C:Traditional\nM:4/4\nL:1/8\nQ:1/4=100\nK:C\n') +
      `V:1 clef=treble\nC2 D2 E2 C2 | C2 D2 E2 C2 | E2 F2 G4 | E2 F2 G4 | GAGF E2 C2 | GAGF E2 C2 | C2 G,2 C4 | C2 G,2 C4 |]\n` +
      `w: Frè-re Jac-ques, frè-re Jac-ques, dor-mez\\--vous? Dor-mez\\--vous? Son-nez les ma-ti-nes! Son-nez les ma-ti-nes! Ding, dang, dong. Ding, dang, dong.\n` +
      `V:2 clef=bass\nC,4 G,,4 | C,4 G,,4 | C,4 C,4 | C,4 C,4 | C,4 G,,4 | C,4 G,,4 | C,4 C,4 | C,4 C,4 |]\n`,
  },
  {
    id: 'rowboat',
    title: 'Row, Row, Row Your Boat',
    composer: 'Traditional',
    lang: 'en-US',
    blurb: 'Lilting 6/8 time.',
    tags: ['beginner', 'C major', '6/8'],
    easy: H('Row, Row, Row Your Boat', 'C:Traditional\nM:6/8\nL:1/8\nQ:3/8=60\nK:C\n') +
      `V:1 clef=treble\nC3 C3 | C2 D E3 | E2 D E2 F | G6 | ccc GGG | EEE CCC | G2 F E2 D | C6 |]\n` +
      `w: Row, row, row your boat gent-ly down the stream. Mer-ri-ly, mer-ri-ly, mer-ri-ly, mer-ri-ly, life is but a dream.\n` +
      `V:2 clef=bass\nC,6 | C,6 | C,6 | C,6 | C,6 | C,6 | G,,6 | C,6 |]\n`,
  },
  {
    id: 'jingle',
    title: 'Jingle Bells (chorus)',
    composer: 'James Lord Pierpont',
    lang: 'en-US',
    blurb: 'Repeated notes: keep them even.',
    tags: ['beginner', 'C major'],
    easy: H('Jingle Bells (chorus)', 'C:James Lord Pierpont\nM:4/4\nL:1/4\nQ:1/4=112\nK:C\n') +
      `V:1 clef=treble\nE E E2 | E E E2 | E G C3/2 D/ | E4 | F F F3/2 F/ | F E E E/E/ | E D D E | D2 G2 | E E E2 | E E E2 | E G C3/2 D/ | E4 | F F F F | F E E E/E/ | G G F D | C4 |]\n` +
      `w: Jin-gle bells, jin-gle bells, jin-gle all the way! Oh, what fun it is to ride in a one\\--horse o-pen sleigh, hey! Jin-gle bells, jin-gle bells, jin-gle all the way! Oh, what fun it is to ride in a one\\--horse o-pen sleigh!\n` +
      `V:2 clef=bass\nC,4 | C,4 | C,4 | C,4 | F,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | C,4 | C,4 | F,4 | C,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'saints',
    title: 'When the Saints Go Marching In',
    composer: 'Traditional',
    lang: 'en-US',
    blurb: 'Starts after the beat: count the rest.',
    tags: ['beginner', 'C major'],
    easy: H('When the Saints Go Marching In', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=110\nK:C\n') +
      `V:1 clef=treble\nz C E F | G4 | z C E F | G4 | z C E F | G2 E2 | C2 E2 | D4 | z E E D | C3 C | E2 G2 | G F3 | z E F G | E2 C2 | D2 D2 | C4 |]\n` +
      `w: Oh, when the saints go march-ing in, oh, when the saints go march-ing in, oh, Lord, I want to be in that number, oh, when the saints go march-ing in.\n` +
      `V:2 clef=bass\nC,4 | C,4 | C,4 | C,4 | C,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | F,4 | C,4 | C,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'amazing',
    title: 'Amazing Grace',
    composer: 'Traditional (New Britain)',
    lang: 'en-US',
    blurb: '3/4 with a pickup note.',
    tags: ['beginner', 'C major', '3/4'],
    easy: H('Amazing Grace', 'C:Traditional\nM:3/4\nL:1/4\nQ:1/4=84\nK:C\n') +
      `V:1 clef=treble\nG, | C2 E/C/ | E2 D | C2 A, | G,2 G, | C2 E/C/ | E2 D/E/ | G3- | G2 E | G2 E/C/ | E2 D | C2 A, | G,2 G, | C2 E/C/ | E2 D | C3- | C2 |]\n` +
      `w: A-maz-ing_ grace, how sweet the sound that saved a_ wretch like_ me! * I once was_ lost, but now am found, was blind, but_ now I see. *\n` +
      `V:2 clef=bass\nz | C,3 | C,3 | F,3 | C,3 | C,3 | C,3 | G,,3 | G,,3 | C,3 | C,3 | F,3 | C,3 | C,3 | G,,3 | C,3 | C,2 |]\n`,
  },
  {
    id: 'greensleeves',
    title: 'Greensleeves',
    composer: 'Traditional (English)',
    lang: 'en-US',
    blurb: 'A minor, with G sharps to watch.',
    tags: ['intermediate', 'A minor', '3/4'],
    easy: H('Greensleeves', 'C:Traditional\nM:3/4\nL:1/8\nQ:1/4=96\nK:Am\n') +
      `V:1 clef=treble\nA2 | c4 d2 | e3 f e2 | d4 B2 | G3 A B2 | c4 A2 | A3 ^G A2 | B4 ^G2 | E4 A2 | c4 d2 | e3 f e2 | d4 B2 | G3 A B2 | c3 B A2 | ^G3 ^F G2 | A6- | A4 |]\n` +
      `w: A-las, my love,_ you do me wrong,_ to cast me off_ dis-cour-teous-ly, for I have loved_ you well and long,_ de-light-ing in your com-pa-ny. *\n` +
      `V:2 clef=bass\nz2 | A,,6 | C,6 | G,,6 | E,,6 | A,,6 | E,,6 | E,,6 | A,,6 | A,,6 | C,6 | G,,6 | E,,6 | A,,6 | E,,6 | A,,6 | A,,4 |]\n`,
  },
  {
    id: 'minuetG',
    title: 'Minuet in G',
    composer: 'Christian Petzold (attr.), BWV Anh. 114',
    blurb: 'From the Anna Magdalena Bach notebook.',
    tags: ['intermediate', 'G major', '3/4'],
    easy: H('Minuet in G', 'C:Christian Petzold (attr.)\nM:3/4\nL:1/8\nQ:1/4=100\nK:G\n') +
      `V:1 clef=treble\n!mf!!5!d2 !2!G A B c | d2 G2 G2 | e2 c d e f | g2 G2 G2 | c2 d c B A | B2 c B A G | F2 G A B G | A6 | d2 G A B c | d2 G2 G2 | e2 c d e f | g2 G2 G2 | c2 d c B A | B2 c B A G | A2 B A G F | G6 |]\n` +
      `V:2 clef=bass\nG,6 | B,6 | C6 | B,6 | A,6 | G,6 | D6 | D,6 | G,6 | B,6 | C6 | B,6 | A,6 | G,6 | D6 | G,,6 |]\n`,
    full: H('Minuet in G', 'C:Christian Petzold (attr.)\nM:3/4\nL:1/8\nQ:1/4=100\nK:G\n') +
      `V:1 clef=treble\n!mf!d2 G A B c | d2 G2 G2 | e2 c d e f | g2 G2 G2 | c2 d c B A | B2 c B A G | F2 G A B G | A6 | d2 G A B c | d2 G2 G2 | e2 c d e f | g2 G2 G2 | c2 d c B A | B2 c B A G | A2 B A G F | G6 |]\n` +
      `V:2 clef=bass\n[G,B,D]4 A,2 | B,6 | C6 | B,6 | A,6 | G,6 | D4 B,2 | D2 C2 B,A, | B,4 A,2 | G,2 B,2 G,2 | C6 | B,2 C B, A, G, | A,4 F,2 | G,4 B,2 | C2 D2 D,2 | G,4 G,,2 |]\n`,
  },
  {
    id: 'furElise',
    title: 'Für Elise',
    composer: 'Ludwig van Beethoven',
    blurb: 'Starts with the hands alternating.',
    tags: ['intermediate', 'A minor', '3/8'],
    easy: H('Für Elise (opening)', 'C:Ludwig van Beethoven\nM:3/8\nL:1/16\nQ:3/8=40\nK:Am\n') +
      `V:1 clef=treble\n!pp!e^d | e^d e B =d c | A2 z C E A | B2 z E ^G B | c2 z E e^d | e^d e B =d c | A2 z C E A | B2 z E c B | A6 |]\n` +
      `V:2 clef=bass\nz2 | z6 | A,,E,A, z3 | E,,E,^G, z3 | A,,E,A, z3 | z6 | A,,E,A, z3 | E,,E,^G, z3 | [A,,E,A,]6 |]\n`,
    fullMusicXml: furEliseFullXml,
    fullLicense: MUTOPIA_LICENSE,
  },
  {
    id: 'preludeC',
    title: 'Prelude in C, BWV 846 (opening)',
    composer: 'Johann Sebastian Bach',
    blurb: 'Broken chords from the Well-Tempered Clavier.',
    tags: ['intermediate', 'C major'],
    easy: H('Prelude in C (opening)', 'C:Johann Sebastian Bach\nM:4/4\nL:1/16\nQ:1/4=66\nK:C\n') +
      `V:1 clef=treble\n!p!z2 Gce Gce z2 Gce Gce | z2 Adf Adf z2 Adf Adf | z2 Gdf Gdf z2 Gdf Gdf | z2 Gce Gce z2 Gce Gce | z2 Aea Aea z2 Aea Aea | z2 ^FAd FAd z2 ^FAd FAd | z2 Gdg Gdg z2 Gdg Gdg | z2 EGc EGc z2 EGc EGc |]\n` +
      `V:2 clef=bass\nC2 E6 C2 E6 | C2 D6 C2 D6 | B,2 D6 B,2 D6 | C2 E6 C2 E6 | C2 E6 C2 E6 | C2 D6 C2 D6 | B,2 D6 B,2 D6 | B,2 C6 B,2 C6 |]\n`,
  },
  {
    id: 'gymnopedie',
    title: 'Gymnopédie No. 1',
    composer: 'Erik Satie',
    blurb: 'The whole piece, fingered and pedalled. Let the chords ring.',
    tags: ['intermediate', 'D major', '3/4'],
    easy: H('Gymnopédie No. 1 (opening)', 'C:Erik Satie\nM:3/4\nL:1/4\nQ:1/4=72\nK:D\n') +
      `V:1 clef=treble\nz3 | z3 | z3 | z3 | !p!z f a | g f c | B c d | A3 | F3- | F3 | z f a | g f c | B c d | A3 | c3 | e3 |]\n` +
      `V:2 clef=bass\nG,, [B,DF]2 | D,, [A,CF]2 | G,, [B,DF]2 | D,, [A,CF]2 | G,, [B,DF]2 | D,, [A,CF]2 | G,, [B,DF]2 | D,, [A,CF]2 | G,, [B,DF]2 | D,, [A,CF]2 | G,, [B,DF]2 | D,, [A,CF]2 | G,, [B,DF]2 | D,, [A,CF]2 | G,, [B,DF]2 | D,, [A,CF]2 |]\n`,
    fullMusicXml: gymnopedieFullXml,
    fullLicense: 'Public-domain composition and Mutopia Project edition; fingering and pedalling © OpenKeys contributors, CC0',
  },
  {
    id: 'canon',
    title: 'Canon in D (theme)',
    composer: 'Johann Pachelbel',
    blurb: 'The ground bass with the first two melodies.',
    tags: ['intermediate', 'D major'],
    easy: H('Canon in D (theme)', 'C:Johann Pachelbel\nM:4/4\nL:1/2\nQ:1/4=72\nK:D\n') +
      `V:1 clef=treble\nz2 | z2 | z2 | z2 | f e | d c | B A | B c | d c | B A | G F | G E | f e | d c | B A | B c | d2 |]\n` +
      `V:2 clef=bass\nD, A,, | B,, F,, | G,, D,, | G,, A,, | D, A,, | B,, F,, | G,, D,, | G,, A,, | D, A,, | B,, F,, | G,, D,, | G,, A,, | D, A,, | B,, F,, | G,, D,, | G,, A,, | D,2 |]\n`,
  },
  {
    id: 'oldMacDonald',
    title: 'Old MacDonald Had a Farm',
    composer: 'Traditional',
    lang: 'en-US',
    blurb: 'Mostly repeated notes, with quick ones in the middle.',
    tags: ['beginner', 'C major'],
    easy: H('Old MacDonald Had a Farm', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=76\nK:C\n') +
      `V:1 clef=treble\nC C C G, | A, A, G,2 | E E D D | C3 G, | C C C G, | A, A, G,2 | E E D D | C3 G,/G,/ | C C C G,/G,/ | C C C2 | C/C/ C C/C/ C | C/C/C/C/ C C | C C C G, | A, A, G,2 | E E D D | C4 |]\n` +
      `w: Old Mac-Don-ald had a farm, E\\--I\\--E\\--I\\--O! And on his farm he had a cow, E\\--I\\--E\\--I\\--O! With a moo moo here and a moo moo there, here a moo, there a moo, ev-ery-where a moo moo, Old Mac-Don-ald had a farm, E\\--I\\--E\\--I\\--O!\n` +
      `V:2 clef=bass\nC,4 | F,,2 C,2 | C,2 G,,2 | C,4 | C,4 | F,,2 C,2 | C,2 G,,2 | C,4 | C,4 | C,4 | C,4 | C,4 | C,4 | F,,2 C,2 | C,2 G,,2 | C,4 |]\n`,
  },
  {
    id: 'silentNight',
    title: 'Silent Night',
    composer: 'Franz Xaver Gruber',
    lang: 'en-US',
    blurb: 'Slow 6/8: let the long notes sing.',
    tags: ['beginner', 'C major', '6/8'],
    easy: H('Silent Night', 'C:Franz Xaver Gruber\nM:6/8\nL:1/8\nQ:3/8=44\nK:C\n') +
      `V:1 clef=treble\n!p!G3/2 A/ G E3 | G3/2 A/ G E3 | d2 d B3 | c2 c G3 | A2 A c3/2 B/ A | G3/2 A/ G E3 | A2 A c3/2 B/ A | G3/2 A/ G E3 | d2 d f3/2 d/ B | c3 e3 | c G E G3/2 F/ D | C6 |]\n` +
      `w: Si-_lent night, ho-_ly night, all is calm, all is bright, round yon vir-_gin, moth-er and child, ho-ly in-fant so ten-der and mild, sleep in heav-en-ly peace,_ sleep_ in heav-en-ly peace.\n` +
      `V:2 clef=bass\n!p!C,6 | C,6 | G,,6 | C,6 | F,,6 | C,6 | F,,6 | C,6 | G,,6 | C,6 | C,3 G,,3 | C,6 |]\n`,
  },
  {
    id: 'largo',
    title: 'Largo from the New World Symphony',
    composer: 'Antonín Dvořák',
    lang: 'en-US',
    blurb: 'Slow and simple: hold every note for its full length.',
    tags: ['beginner', 'C major'],
    easy: H('Largo from the New World Symphony', 'C:Antonín Dvořák\nM:4/4\nL:1/4\nQ:1/4=56\nK:C\n') +
      `V:1 clef=treble\n!p!E3/2 G/ G2 | E3/2 D/ C2 | D E G3/2 E/ | D4 | E3/2 G/ G2 | E3/2 D/ C2 | D E D3/2 C/ | C4 | A3/2 c/ c2 | B G A2 | A3/2 c/ B G | A4 | E3/2 G/ G2 | E3/2 D/ C2 | D E D3/2 C/ | C4 |]\n` +
      `w: Go-in' home, go-in' home, I'm a go-in' home; qui-et\\--like, some still day, I'm just go-in' home. It's not far, just close by, through an o-pen door; work all done, care laid by, goin' to fear no more.\n` +
      `V:2 clef=bass\n!p!C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | G,,4 | C,4 | F,,4 | E,,2 F,,2 | F,,2 E,,2 | F,,4 | C,4 | C,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'musetteD',
    title: 'Musette in D',
    composer: 'Johann Sebastian Bach (attr.), BWV Anh. 126',
    blurb: 'The whole piece, with octave leaps in the left hand.',
    tags: ['intermediate', 'D major', '2/4'],
    easy: H('Musette in D (first part)', 'C:Johann Sebastian Bach (attr.)\nM:2/4\nL:1/16\nQ:1/4=84\nK:D\n') +
      `V:1 clef=treble\na4 gfed | a4 gfed | FGA2 G2F2 | E2A2 F2D2 | a4 gfed | a4 gfed | FGA2 G2F2 | E2A2 D4 |]\n` +
      `V:2 clef=bass\nD,8 | D,8 | D,4 A,,4 | A,,4 D,4 | D,8 | D,8 | D,4 A,,4 | A,,4 D,4 |]\n`,
    fullMusicXml: musetteFullXml,
    fullLicense: MUTOPIA_LICENSE,
  },
  {
    id: 'clementiSonatina',
    title: 'Sonatina in C, Op. 36 No. 1',
    composer: 'Muzio Clementi',
    blurb: 'The whole first movement.',
    tags: ['intermediate', 'C major'],
    easy: H('Sonatina in C (opening)', 'C:Muzio Clementi\nM:2/2\nL:1/8\nQ:1/4=104\nK:C\n') +
      `V:1 clef=treble\n!f!c2 ec G2 G2 | c2 ec G2 g2 | !p!fedc BcBc | dcBA G2 z2 | !f!c2 ec G2 G2 | e2 ge c2 ec | dBcA BGA^F | GABc de^fg | A2 a2 a2 a2 | Bcde ^fgab | c2 c'2 c'2 c'2 | dgbd' c'bag | ^fegf agfe | edcB dcBA | G4 z4 |]\n` +
      `V:2 clef=bass\n!f!C,8 | C,8 | !p!C,4 C,4 | G,,8 | !f!C,8 | C,8 | G,,4 D,4 | G,,8 | D,8 | G,,8 | D,8 | G,,8 | C,8 | D,8 | G,,4 z4 |]\n`,
    fullMusicXml: clementiFullXml,
    fullLicense: MUTOPIA_LICENSE,
  },
  {
    id: 'arabesque',
    title: 'Arabesque, Op. 100 No. 2',
    composer: 'Friedrich Burgmüller',
    blurb: 'Quick five-finger runs.',
    tags: ['intermediate', 'A minor', '2/4'],
    easy: H('Arabesque (first part)', 'C:Friedrich Burgmüller\nM:2/4\nL:1/16\nQ:1/4=92\nK:Am\n') +
      `V:1 clef=treble\nz8 | z8 | !p!ABcB A2z2 | ABcd e2z2 | defg a2z2 | abc'd' e'2z2 | z2e2 e2f2 | d2z2 d4- | d2g2 d2e2 | c4 c'4 |]\n` +
      `V:2 clef=bass\n!p!A,4 A,4 | A,4 A,4 | A,4 A,4 | A,4 A,4 | D,4 D,4 | A,4 A,4 | G,4 G,4 | G,4 G,4 | G,4 G,4 | C,4 C,4 |]\n`,
    fullMusicXml: arabesqueFullXml,
    fullLicense: MUTOPIA_LICENSE,
  },
  {
    id: 'minuteWaltz',
    title: 'Minute Waltz, Op. 64 No. 1',
    composer: 'Frédéric Chopin',
    blurb: 'The whole waltz in D flat.',
    tags: ['advanced', 'D flat major', '3/4'],
    easy: H('Minute Waltz (opening, in C)', 'C:Frédéric Chopin\nM:3/4\nL:1/8\nQ:1/4=132\nK:C\n') +
      `V:1 clef=treble\n!p!G2 ^FGBA | ^FGAGBA | ^FGBAFG | BA^FGBA | ^FGBAFG | BA^FGBA | ^FGBAFG | ABcdef | a3 gfe | edd^cd2 | a3 gfe | ed^cdeA | ^FGBAFG | BA^FGBA | ^FGBAFG | ABcdef | a3 gfe | edd^cd2 | a3 gfe | dedcB2 | c6 |]\n` +
      `V:2 clef=bass\nz6 | z6 | z6 | z6 | !p!C,2 G,4 | C,2 G,4 | C,2 G,4 | C,2 G,4 | G,,2 F,4 | G,,2 F,4 | G,,2 F,4 | G,,2 F,4 | C,2 G,4 | C,2 G,4 | C,2 G,4 | C,2 G,4 | G,,2 F,4 | G,,2 F,4 | G,,2 F,4 | G,,2 F,4 | C,6 |]\n`,
    fullMusicXml: minuteWaltzFullXml,
    fullLicense: MUTOPIA_LICENSE,
  },
  {
    id: 'turkishMarch',
    title: 'Rondo alla Turca (Turkish March)',
    composer: 'Wolfgang Amadeus Mozart',
    blurb: 'The whole rondo, octaves included.',
    tags: ['advanced', 'A minor', '2/4'],
    easy: H('Rondo alla Turca (first theme)', 'C:Wolfgang Amadeus Mozart\nM:2/4\nL:1/16\nQ:1/4=88\nK:Am\n') +
      `V:1 clef=treble\n!p!BA^GA | c2z2 dcBc | e2z2 fe^de | ba^ga baga | c'4 a2c'2 | b2a2 g2a2 | b2a2 g2a2 | b2a2 g2^f2 | e4 e2f2 | g2g2 agfe | d4 e2f2 | g2g2 agfe | d4 c2d2 | e2e2 fedc | B4 c2d2 | e2e2 fedc | B4 BA^GA | c2z2 dcBc | e2z2 fe^de | ba^ga baga | c'4 a2b2 | c'2b2 a2^g2 | a2e2 f2d2 | c4 B4 | A4 |]\n` +
      `V:2 clef=bass\nz4 | !p!A,,4 E,4 | A,,4 E,4 | A,,4 E,4 | A,,4 E,4 | E,4 B,4 | E,4 B,4 | E,4 B,,4 | E,8 | C,4 E,4 | G,8 | C,4 E,4 | G,8 | A,,4 C,4 | E,8 | A,,4 C,4 | E,8 | A,,4 E,4 | A,,4 E,4 | A,,4 E,4 | F,4 A,4 | E,4 D,4 | C,4 D,4 | E,4 E,,4 | A,,4 |]\n`,
    fullMusicXml: turkishMarchFullXml,
    fullLicense: MUTOPIA_LICENSE,
  },
  {
    id: 'entertainer',
    title: 'The Entertainer',
    composer: 'Scott Joplin',
    blurb: 'The whole rag.',
    tags: ['advanced', 'C major', '2/4'],
    easy: H('The Entertainer (theme)', 'C:Scott Joplin\nM:2/4\nL:1/16\nQ:1/4=60\nK:C\n') +
      `V:1 clef=treble\nD^D | Ec2E c2Ec- | c4- ccd^d | ecde- eBd2 | c4- c2D^D | Ec2E c2Ec- | c4- c2AG | ^FAce- edcA | d4- d2D^D | Ec2E c2Ec- | c4- ccd^d | ecde- eBd2 | c4- c2cd | ecde- ecdc | ecde- ecdc | ecde- eBd2 | c6 |]\n` +
      `V:2 clef=bass\nz2 | C,4 G,,4 | F,,4 E,,4 | G,,4 G,4 | C,4 G,4 | C,4 G,,4 | F,,4 E,,4 | D,4 A,4 | G,4 G,,4 | C,4 G,,4 | F,,4 E,,4 | G,,4 G,4 | C,4 G,4 | C,4 ^A,,4 | A,,4 ^G,,4 | G,,4 G,4 | C,6 |]\n`,
    fullMusicXml: entertainerFullXml,
    fullLicense: MUTOPIA_LICENSE,
  },
  {
    id: 'pombinhas',
    title: 'As pombinhas da Catrina',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'Pairs of quick notes over a slow left hand.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('As pombinhas da Catrina', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=84\nK:C\n') +
      `V:1 clef=treble\nG G | c c A G | B B A G | B B A G | c2 E G | E G G G | D D F A | G G D D | C4 |]\n` +
      `w: As pom-bi-nhas da Ca-tri-na an-da-ram de mão em mão, fo-ram ter à Quin-ta No-va, ao pom-bal de São Jo-ão.\n` +
      `V:2 clef=bass\nz2 | C,4 | G,,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'atireiOPau',
    title: 'Atirei o pau ao gato',
    composer: 'Traditional',
    lang: 'pt-PT',
    blurb: 'Mostly steps, with a big leap up for the last miaow.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Atirei o pau ao gato', 'C:Traditional\nM:2/4\nL:1/8\nQ:1/4=96\nK:C\n') +
      `V:1 clef=treble\nG3 F | E D E F | G2 G2 | G2 A G | F2 F2 | F2 G F | E2 E2 | E2 C C | A2 A2 | A2 B A | G2 G2 | G2 E F | G2 E F | G F E D | C2 B2 | c4 |]\n` +
      `w: A-ti-rei o pau ao ga-to\\--to, mas o ga-to\\--to não mor-reu\\--reu\\--reu. Do-na Chi-ca\\--ca ad-mi-rou\\--se\\--se do ber-ro, do ber-ro que~o ga-to deu: mi-au!\n` +
      `V:2 clef=bass\nC,4 | C,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | F,,4 | F,,4 | C,4 | C,4 | C,4 | G,,4 | C,2 G,,2 | C,4 |]\n`,
  },
  {
    id: 'caminhoDeViseu',
    title: 'Indo eu a caminho de Viseu',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'A round dance: verse and chorus, each line twice.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Indo eu a caminho de Viseu', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=92\nK:C\n') +
      `V:1 clef=treble\nC E | G2 A A | G2 D E | F F F F | E2 C E | G2 A A | G2 D E | F F F F | E2 C E | D C B, A, | G,2 F F | E E D D | C2 C E | D C B, A, | G,2 F F | E E D D | C2 C E | G2 G2 | G2 D E | F2 F2 | E2 C E | G2 G2 | G2 D E | F2 F2 | E2 C E | D C B, A, | G, G, F F | E E D D | C2 C E | D C B, A, | G, G, F F | E E D D | C4 |]\n` +
      `w: In-do eu, in-do eu, a ca-mi-nho de Vi-seu, in-do eu, in-do eu, a ca-mi-nho de Vi-seu, en-con-trei o meu a-mor, ai Je-sus, que lá vou eu! En-con-trei o meu a-mor, ai Je-sus, que lá vou eu! O-ra zus, truz, truz, o-ra zás, trás, trás, o-ra zus, truz, truz, o-ra zás, trás, trás, o-ra che-ga, che-ga, che-ga, o-ra~ar-re-da lá p'ra trás! O-ra che-ga, che-ga, che-ga, o-ra~ar-re-da lá p'ra trás!\n` +
      `V:2 clef=bass\nz2 | C,4 | C,2 G,,2 | G,,4 | C,4 | C,4 | C,2 G,,2 | G,,4 | C,4 | G,,4 | C,2 F,,2 | C,2 G,,2 | C,4 | G,,4 | C,2 F,,2 | C,2 G,,2 | C,4 | C,4 | C,2 G,,2 | G,,4 | C,4 | C,4 | C,2 G,,2 | G,,4 | C,4 | G,,4 | C,2 F,,2 | C,2 G,,2 | C,4 | G,,4 | C,2 F,,2 | C,2 G,,2 | C,4 |]\n`,
  },
  {
    id: 'machadinha',
    title: 'Machadinha',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'A minor-key singing game with every line repeated.',
    tags: ['beginner', 'A minor'],
    easy: H('Machadinha', 'C:Traditional (Portuguese)\nM:4/4\nL:1/8\nQ:1/4=120\nK:Am\n') +
      `V:1 clef=treble\nE2 E2 | A2 A B c2 B2 | A2 E2 E2 E2 | A2 A B c2 B2 | A2 E2 G G G F | E2 E D G2 F2 | E2 E2 G G G F | E2 E D G2 F2 | E2 E2 E E E E | A A A B c2 B2 | A2 E2 E E E E | A A A B c2 B2 | A2 E2 G G G F | E E E D G2 F2 | E2 E2 G G G F | E E E D G2 F2 | E2 E2 |]\n` +
      `w: Ah, ah, ah, mi-nha ma-cha-di-nha, ah, ah, ah, mi-nha ma-cha-di-nha, quem te pôs a mão, sa-ben-do que~és mi-nha? Quem te pôs a mão, sa-ben-do que~és mi-nha? Sa-ben-do que~és mi-nha, tam-bém eu sou tu-a, sa-ben-do que~és mi-nha, tam-bém eu sou tu-a, sal-ta, ma-cha-di-nha, p'ró mei-o da ru-a, sal-ta, ma-cha-di-nha, p'ró mei-o da ru-a.\n` +
      `V:2 clef=bass\nz4 | A,4 E,4 | A,4 A,4 | A,4 E,4 | A,4 C,4 | C,4 G,,4 | A,,4 C,4 | C,4 G,,4 | A,,4 A,,4 | A,4 E,4 | A,4 A,4 | A,4 E,4 | A,4 C,4 | C,4 G,,4 | A,,4 C,4 | C,4 G,,4 | A,,4 |]\n`,
  },
  {
    id: 'malhao',
    title: 'Malhão',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'The dance from the north: the left hand keeps the beat while the tune rests.',
    tags: ['beginner', 'C major'],
    easy: H('Malhão', 'C:Traditional (Portuguese)\nM:4/4\nL:1/8\nQ:1/4=88\nK:C\n') +
      `V:1 clef=treble\nz c/c/ c B | G2 z2 z B/B/ B G | c2 z2 z c/c/ c B | G2 z2 z B/B/ B G | c2 z2 z E/F/ G A | G B/B/ B A G G/F/ E D | C4 z E/F/ G A | G B/B/ B A G G/F/ E D | C4 |]\n` +
      `w: Ó Ma-lhão, Ma-lhão, que vi-da~é~a tu-a? Ó Ma-lhão, Ma-lhão, que vi-da~é~a tu-a? Co-mer e be-ber, ó ter-rim\\--tim\\--tim, pas-sear na ru-a. Co-mer e be-ber, ó ter-rim\\--tim\\--tim, pas-sear na ru-a.\n` +
      `V:2 clef=bass\nz4 | G,,2 D,2 G,,2 D,2 | C,2 G,,2 C,2 G,,2 | G,,2 D,2 G,,2 D,2 | C,2 G,,2 C,2 G,,2 | G,,2 D,2 G,,2 D,2 | C,2 G,,2 C,2 G,,2 | G,,2 D,2 G,,2 D,2 | C,4 |]\n`,
  },
  {
    id: 'oliveiraDaSerra',
    title: 'Oliveira da serra',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'From Beira Alta: the tune starts high and dips under middle C.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Oliveira da serra', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=92\nK:C\n') +
      `V:1 clef=treble\nG2 E G | F2 E E | D2 A,2 | F2 D F | E2 D2 | C2 G,2 | G2 E G | F2 E E | D2 A,2 | F2 D F | E2 D2 | C2 G,2 | z G, C E | D2 D3/2B,/ | G, F F F | E2 C2 | z G, C E | D2 F D | B, G, A, B, | C4 | z G, C E | D2 D3/2B,/ | G, F F F | E2 C2 | z G, C E | D2 F D | B, G, A, B, | C4 |]\n` +
      `w: Ó o-li-vei-ra da ser-ra, o ven-to le-va a flor, ó o-li-vei-ra da ser-ra, o ven-to le-va a flor, ó\\--i\\--ó\\--ai, só a mim nin-guém me le-va, ó\\--i\\--ó\\--ai, p'ra o pé do meu a-mor, ó\\--i\\--ó\\--ai, só a mim nin-guém me le-va, ó\\--i\\--ó\\--ai, p'ra o pé do meu a-mor.\n` +
      `V:2 clef=bass\nC,4 | C,4 | D,4 | G,,4 | C,2 G,,2 | C,4 | C,4 | C,4 | D,4 | G,,4 | C,2 G,,2 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'alecrim',
    title: 'Alecrim',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'Mostly steps, with short repeated notes.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Alecrim', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=116\nK:C\n') +
      `V:1 clef=treble\nG3 F | E2 E D | E2 G2 | F F F E | F2 G2 | F F F E | F2 G2 | E2 E2 | G3 F | E2 E D | E2 G2 | F F F E | F2 G2 | F F F E | F2 G2 | E2 E2 | z C C C | A2 A A | B2 A2 | G2 G2 | A2 G2 | F F F A | G2 F2 | E4 | z C C C | A2 A A | B2 A2 | G2 G2 | A2 G2 | F F F A | G2 F2 | E4 |]\n` +
      `w: A-le-crim, a-le-crim doi-ra-do que nas-ce no mon-te sem ser se-me-a-do. A-le-crim, a-le-crim doi-ra-do que nas-ce no mon-te sem ser se-me-a-do. Ai, meu a-mor, quem te dis-se~a ti que~a flor do mon-te e-ra~o a-le-crim? Ai, meu a-mor, quem te dis-se~a ti que~a flor do mon-te e-ra~o a-le-crim?\n` +
      `V:2 clef=bass\nC,4 | C,4 | C,4 | G,,4 | G,,4 | G,,4 | G,,4 | C,4 | C,4 | C,4 | C,4 | G,,4 | G,,4 | G,,4 | G,,4 | C,4 | C,4 | F,,4 | G,,4 | C,4 | F,,4 | G,,4 | G,,4 | C,4 | C,4 | F,,4 | G,,4 | C,4 | F,,4 | G,,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'josezito',
    title: 'Josezito, já te tenho dito',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'A scolding song in A minor, with one black key: G sharp.',
    tags: ['beginner', 'A minor', '3/4'],
    easy: H('Josezito, já te tenho dito', 'C:Traditional (Portuguese)\nM:3/4\nL:1/8\nQ:1/4=112\nK:Am\n') +
      `V:1 clef=treble\nE E | A A E E c c | B B E E c c | B B ^G A B c | A4 E E | A A E E c c | B B E E c c | B B ^G A B c | A4 d c | B A ^G A B A | D D F F A A | E E ^G A B c | A4 d c | B A ^G A B A | D D F F A A | E E ^G A B c | A4 |]\n` +
      `w: Jo-se-zi-to, já te te-nho di-to que não é bo-ni-to an-dares m'a~en-ga-nar! Jo-se-zi-to, já te te-nho di-to que não é bo-ni-to an-dares m'a~en-ga-nar! Cho-ra~a-go-ra, Jo-se-zi-to, cho-ra, que me vou em-bo-ra pra não mais vol-tar! Cho-ra~a-go-ra, Jo-se-zi-to, cho-ra, que me vou em-bo-ra pra não mais vol-tar!\n` +
      `V:2 clef=bass\nz2 | A,6 | E,6 | E,6 | A,6 | A,6 | E,6 | E,6 | A,6 | E,6 | D,6 | E,6 | A,6 | E,6 | D,6 | E,6 | A,4 |]\n`,
  },
  {
    id: 'marEnrola',
    title: 'O mar enrola na areia',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'A swaying tune that rolls like the sea.',
    tags: ['beginner', 'C major', '6/8'],
    easy: H('O mar enrola na areia', 'C:Traditional (Portuguese)\nM:6/8\nL:1/8\nQ:3/8=60\nK:C\n') +
      `V:1 clef=treble\nG | E2 G E G G | F B2 z2 G | F2 G F G G | E c2 z2 G | E2 G E G G | F B2 z3 | G A B c d e | d c2 z2 G | E2 G E G G | F B2 z2 G | F2 G F G G | E c2 z2 G | E2 G E G G | F B2 z3 | G A B c d e | d c2 z3 | c c c d d d | d2 B c2 c | c2 A B B B | G F2 z3 | B B B c c c | c2 A B2 B | B2 G A A A | F E2 z3 | c c c d d d | d2 B c2 c | c2 A B B B | G F2 z3 | B B B c c c | c2 A B2 B | B2 G A A A | F E2 z2 G | E2 G E G G | F B2 z2 G | F2 G F G G | E c2 z2 G | E2 G E G G | F B2 z3 | G A B c d e | d c4 |]\n` +
      `w: O mar en-ro-la na~a-rei-a, nin-guém sa-be~o que~e-le diz,_ ba-te na~a-rei-a~e des-mai-a por-que se sen-te fe-liz._ O mar en-ro-la na~a-rei-a, nin-guém sa-be~o que~e-le diz,_ ba-te na~a-rei-a~e des-mai-a por-que se sen-te fe-liz._ O mar tam-bém é ca-sa-do, ai, a-té o mar tem mu-lher,_ é ca-sa-do com a~a-rei-a, ai, po-de vê\\--la quan-do quer._ O mar tam-bém é ca-sa-do, ai, a-té o mar tem mu-lher,_ é ca-sa-do com a~a-rei-a, ai, po-de vê\\--la quan-do quer._ O mar en-ro-la na~a-rei-a, nin-guém sa-be~o que~e-le diz,_ ba-te na~a-rei-a~e des-mai-a por-que se sen-te fe-liz._\n` +
      `V:2 clef=bass\nz | C,6 | G,,6 | G,,6 | C,6 | C,6 | G,,6 | G,,6 | C,6 | C,6 | G,,6 | G,,6 | C,6 | C,6 | G,,6 | G,,6 | C,6 | C,6 | G,,6 | F,,3 G,,3 | G,,6 | G,,6 | F,,3 G,,3 | G,,6 | C,6 | C,6 | G,,6 | F,,3 G,,3 | G,,6 | G,,6 | F,,3 G,,3 | G,,6 | C,6 | C,6 | G,,6 | G,,6 | C,6 | C,6 | G,,6 | G,,6 | C,5 |]\n`,
  },
  {
    id: 'papagaioLoiro',
    title: 'Papagaio loiro',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'Three short verses on five notes and one stretch to A.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Papagaio loiro', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=94\nK:C\n') +
      `V:1 clef=treble\nG G E F | G2 G2 | G A G F | E2 C2 | E G F E | G2 D2 | D F E D | C2 C2 | G G E F | G2 G2 | G A G F | E2 C2 | E G F E | G2 D2 | D F E D | C2 C2 | G G E F | G2 G2 | G A G F | E2 C2 | E G F E | G2 D2 | D F E D | C2 C2 |]\n` +
      `w: Pa-pa-gai-o loi-ro, de bi-co doi-ra-do, le-va\\--me~es-ta car-ta, pa-ra~o ou-tro la-do! Pa-ra~o ou-tro la-do, pa-ra~a ou-tra mar-gem, pa-pa-gai-o loi-ro, de lin-da plu-ma-gem! De lin-da plu-ma-gem, lin-da co-mo oi-ro, le-va\\--me~es-ta car-ta, pa-pa-gai-o loi-ro!\n` +
      `V:2 clef=bass\nC,4 | C,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | C,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | C,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'marianita',
    title: 'Os olhos da Marianita',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'Quick pairs of notes; it starts in C major and ends in A minor.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Os olhos da Marianita', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=90\nK:C\n') +
      `V:1 clef=treble\nG, | C C/C/ C E | G G2 A | G F/E/ D F | E C z G, | C C/C/ C E | G G2 A | G F/E/ D F | E2 z E | E D/C/ B, D | C A,2 C | B, B,/D/ C B, | A,2 z E | E D/C/ B, D | C A,2 C | B, B,/D/ C B, | A,3 |]\n` +
      `w: Os o-lhos da Ma-ria-ni-ta são ver-des cor do li-mão._ Os o-lhos da Ma-ria-ni-ta são ver-des cor do li-mão. Ai sim, Ma-ria-ni-ta~ai sim,_ ai não, Ma-ria-ni-ta~ai não. Ai sim, Ma-ria-ni-ta~ai sim,_ ai não, Ma-ria-ni-ta~ai não.\n` +
      `V:2 clef=bass\nz | C,4 | C,4 | G,,4 | C,4 | C,4 | C,4 | G,,4 | C,4 | E,,4 | A,,4 | E,,4 | A,,4 | E,,4 | A,,4 | E,,4 | A,,3 |]\n`,
  },
  {
    id: 'donaAnica',
    title: 'Senhora Dona Anica',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'Repeated notes in two short phrases, each sung twice.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Senhora Dona Anica', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=110\nK:C\n') +
      `V:1 clef=treble\nG | c c G G | c c G G | e e d d | c2 z G | c c G G | c c G G | e e d d | c2 z d/d/ | d A A A | A G G G | A A B B | c2 z d/d/ | d A A A | A G G G | A A B B | c3 |]\n` +
      `w: Se-nho-ra Do-na~A-ni-ca, ve-nha~a-bai-xo~ao seu jar-dim. Se-nho-ra Do-na~A-ni-ca, ve-nha~a-bai-xo~ao seu jar-dim. Ve-nha ver os jar-di-nei-ros a fa-zer as-sim, as-sim. Ve-nha ver os jar-di-nei-ros a fa-zer as-sim, as-sim.\n` +
      `V:2 clef=bass\nz | C,4 | C,4 | C,2 G,,2 | C,4 | C,4 | C,4 | C,2 G,,2 | C,4 | D,4 | C,4 | G,,4 | C,4 | D,4 | C,4 | G,,4 | C,3 |]\n`,
  },
  {
    id: 'eraUmaVezUmCavalo',
    title: 'Era uma vez um cavalo',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'A merry-go-round song with rests to count.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Era uma vez um cavalo', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=120\nK:C\n') +
      `V:1 clef=treble\nG2 E G | c2 B A | G2 E2 | z2 G G | F2 D E | F G A B | G4 | z4 | G2 E G | c2 B A | G2 E2 | z2 G G | F F D E | F G A B | c4 | z2 c c | A2 A A | A z c c | G2 G G | G z c c | B B B B | B G A B | c2 c c | c z c c | A2 A A | A z c c | G2 G G | G z c c | B B B B | B G A B | c2 c c | c4 |]\n` +
      `w: E-ra~u-ma vez um ca-va-lo que vi-vi-a num lin-do car-ro-cel. E-ra tão lin-do~e tão be-lo, ca-va-li-nho, ca-va-li-nho de pa-pel. A cor-rer (chá lá lá), a sal-tar (chá lá lá), ca-va-li-nho não sa-í-a do lu-gar (chá lá lá). A cor-rer (chá lá lá), a sal-tar (chá lá lá), ca-va-li-nho não sa-í-a do lu-gar (chá lá lá).\n` +
      `V:2 clef=bass\nC,4 | F,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | C,4 | F,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | F,,4 | F,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | F,,4 | F,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 |]\n`,
  },
  {
    id: 'chapeuTresBicos',
    title: 'O meu chapéu tem três bicos',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'A waltz tune known all over Europe, with long held notes.',
    tags: ['beginner', 'C major', '3/8'],
    easy: H('O meu chapéu tem três bicos', 'C:Traditional (Portuguese)\nM:3/8\nL:1/8\nQ:3/8=68\nK:C\n') +
      `V:1 clef=treble\nG | c2 G | G F E | F D2- | D D E | F F G | A2 G | E3- | E2 G | c2 G | G F E | F D2- | D D E | F2 G | A2 G | C3- | C2 |]\n` +
      `w: O meu cha-péu tem três bi-cos,_ tem três bi-cos o meu cha-péu._ Se não ti-ves-se três bi-cos,_ o cha-péu não e-ra meu._\n` +
      `V:2 clef=bass\nz | C,3 | C,3 | G,,3 | G,,3 | G,,3 | G,,3 | C,3 | C,3 | C,3 | C,3 | G,,3 | G,,3 | G,,3 | G,,3 | C,3- | C,2 |]\n`,
  },
  {
    id: 'regadinho',
    title: 'Regadinho',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'Runs of repeated notes in a skipping dance.',
    tags: ['beginner', 'C major', '6/8'],
    easy: H('Regadinho', 'C:Traditional (Portuguese)\nM:6/8\nL:1/8\nQ:3/8=66\nK:C\n') +
      `V:1 clef=treble\nG G G G G G | G2 E C2 D | E2 G F2 E | D6 | F F F F F F | F2 D G2 F | E2 C D2 B, | C6 | C C C C C C | C2 C C2 D | E2 E D2 C | B,6 | F F F F F F | F2 D G2 F | E2 C D2 B, | C6 | C C C C C C | C2 C C2 D | E2 E D2 C | B,6 | F F F F F F | F2 D G2 F | E2 C D2 B, | C6 |]\n` +
      `w: Á-gua le-va~o re-ga-di-nho, á-gua le-va~e vai re-gar. A á-gua do nos-so ri-o cor-re to-da pa-ra~o mar! Á-gua le-va~o re-ga-di-nho, vai re-gar o meu jar-dim. En-quan-to re-ga~e não re-ga, vou pen-san-do cá pra mim! Á-gua le-va~o re-ga-di-nho, vai re-gar o meu jar-dim. En-quan-to re-ga~e não re-ga, vou pen-san-do cá pra mim!\n` +
      `V:2 clef=bass\nC,6 | C,6 | A,,6 | D,6 | D,6 | D,6 | F,,3 G,,3 | C,6 | C,6 | C,6 | A,,6 | E,,6 | D,6 | D,6 | F,,3 G,,3 | C,6 | C,6 | C,6 | A,,6 | E,,6 | D,6 | D,6 | F,,3 G,,3 | C,6 |]\n`,
  },
  {
    id: 'viraDoMinho',
    title: 'Vira do Minho',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'The dance from Minho: three short tunes, each played twice.',
    tags: ['beginner', 'A minor', '6/8'],
    easy: H('Vira do Minho', 'C:Traditional (Portuguese)\nM:6/8\nL:1/8\nQ:3/8=60\nK:Am\n') +
      `V:1 clef=treble\nE | A2 c B A ^G | A2 E A2 F | E2 D D C B, | C A,2 z2 E | A2 c B A ^G | A2 E A2 F | E2 D D C B, | C A,2 z2 E | F2 G A G F | A2 E A2 F | E2 D D C B, | C A,2 z2 E | F2 G A G F | A2 E A2 F | E2 D D C B, | C A, A, A, B, C | D B, D D C B, | E2 A, A, B, C | D B, D D C B, | A,2 A, A, B, C | D B, D D C B, | E2 A, A, B, C | D B, D D C B, | A,3- A,2 |]\n` +
      `w: Me-ni-nas, va-mos ao vi-ra, ai, que~o vi-ra é coi-sa bo-a! Me-ni-nas, va-mos ao vi-ra, ai, que~o vi-ra é coi-sa bo-a! Eu já vi dan-çar o vi-ra, ai, às me-ni-nas de Lis-bo-a! Eu já vi dan-çar o vi-ra, ai, às me-ni-nas de Lis-bo-a! Ó vi-ra, que vi-ra, e tor-na~a vi-rar. As vol-tas do vi-ra são bo-as de dar. Ó vi-ra, que vi-ra, e tor-na~a vi-rar. As vol-tas do vi-ra são bo-as de dar._\n` +
      `V:2 clef=bass\nz | A,,6 | A,,3 D,3 | E,,6 | A,,6 | A,,6 | A,,3 D,3 | E,,6 | A,,6 | D,6 | A,,3 D,3 | E,,6 | A,,6 | D,6 | A,,3 D,3 | E,,6 | A,,6 | E,,6 | A,,6 | E,,6 | A,,6 | E,,6 | A,,6 | E,,6 | A,,5 |]\n`,
  },
  {
    id: 'oRama',
    title: 'Ó rama, ó que linda rama',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'A round dance from Alentejo, three beats to the bar.',
    tags: ['beginner', 'C major', '9/8'],
    easy: H('Ó rama, ó que linda rama', 'C:Traditional (Portuguese)\nM:9/8\nL:1/8\nQ:3/8=120\nK:C\n') +
      `V:1 clef=treble\nG, | C2 C C2 B, C2 D | E2 D C3 z2 E | F3 F2 E D2 E | F3 E3 z2 D | C3 C2 C B,2 C | D2 C B,3 z2 D | G3 G2 F E2 D | C3 C3 z2 G, | C3 C2 B, C2 D | E2 D C3 z2 E | F3 F2 E D2 E | F3 E3 z2 D | C2 C C2 C B,2 C | D2 C B,3 z2 D | G3 G2 F E2 D | C8 |]\n` +
      `w: Ó ra-ma, ó que lin-da ra-_ma, ó ra-ma da o-li-vei-ra! O meu par é o mais lin-_do que~an-da~a-qui na ro-da~in-tei-ra. Que~an-da~a-qui na ro-da~in-tei-_ra, a-qui e~em qual-quer lu-gar._ Ó ra-ma, ó que lin-da ra-_ma, ó ra-ma do o-li-val!\n` +
      `V:2 clef=bass\nz | C,6 C,3 | C,6 C,3 | G,,6 G,,3 | C,6 C,3 | A,,6 A,,3 | G,,6 G,,3 | G,,6 G,,3 | C,6 C,3 | C,6 C,3 | C,6 C,3 | G,,6 G,,3 | C,6 C,3 | A,,6 A,,3 | G,,6 G,,3 | G,,6 G,,3 | C,6 C,2 |]\n`,
  },
  {
    id: 'barata',
    title: 'A barata diz que tem',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'Three phrases of repeated notes, with leaps on the last one.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('A barata diz que tem', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=104\nK:C\n') +
      `V:1 clef=treble\nG3/2 F/ | E D E F | G2 G A | F F F G | E E C C | A A A A | A A A B | c c B A | G G G G | c z E E | G z D E | G F E D | C C |]\n` +
      `w: A ba-ra-ta diz que tem sa-pa-ti-nhos de ve-lu-do. É men-ti-ra da ba-ra-ta, e-la tem é~o pé pe-lu-do. Ah, ah, ah, oh, oh, oh, e-la tem é~o pé pe-lu-do!\n` +
      `V:2 clef=bass\nz2 | C,4 | C,4 | G,,4 | C,4 | F,,4 | F,,4 | F,,2 G,,2 | C,4 | C,4 | C,4 | G,,4 | C,2 |]\n`,
  },
  {
    id: 'meninoDormindo',
    title: 'O Menino está dormindo',
    composer: 'Traditional (Portuguese)',
    lang: 'pt-PT',
    blurb: 'A Christmas lullaby from Évora, with an off-beat in each bar.',
    tags: ['beginner', 'C major'],
    easy: H('O Menino está dormindo', 'C:Traditional (Portuguese)\nM:4/4\nL:1/8\nQ:1/4=120\nK:C\n') +
      `V:1 clef=treble\nG G | G E2 F G2 A2 | B2 B4 A2 | F F2 A G2 F2 | E2 E4 G G | G E2 F G2 A2 | B2 B4 A2 | F F2 A G2 F2 | E2 E4 G2 | c G2 A B2 c2 | d2 A4 A2 | G G2 A G2 F2 | E2 E4 G2 | c G2 A B2 c2 | d2 A4 A2 | G G2 A G2 F2 | E2 E4 |]\n` +
      `w: O Me-ni-no es-tá dor-min-do nas pa-lhi-nhas des-pi-di-nho. O Me-ni-no es-tá dor-min-do nas pa-lhi-nhas des-pi-di-nho. Os an-jos Lhe~es-tão can-tan-do, por a-mor, tão po-bre-zi-nho. Os an-jos Lhe~es-tão can-tan-do, por a-mor, tão po-bre-zi-nho.\n` +
      `V:2 clef=bass\nz2 | C,8 | G,,8 | G,,8 | C,8 | C,8 | G,,8 | G,,8 | C,8 | C,8 | D,8 | G,,8 | C,8 | C,8 | D,8 | G,,8 | C,6 |]\n`,
  },
  {
    id: 'circleUnbroken',
    title: 'Will the Circle Be Unbroken',
    composer: 'Charles H. Gabriel',
    lang: 'en-US',
    blurb: 'The 1907 hymn behind the song in BioShock Infinite. Four-part harmony, two voices in each hand.',
    tags: ['intermediate', 'A flat major'],
    easy: H('Will the Circle Be Unbroken', 'C:Charles H. Gabriel\nM:4/4\nL:1/16\nQ:1/4=84\nK:Ab\n') +
      `V:1 clef=treble\n!mf![A,C]3 [B,D] | [CE]4 [CE]8 [CA]3 [DB] | [Ec]4 [Ec]8 [Ec]3 [EB] | [FA]6 [GB]2 [FA]4 [DF]4 | [CE]12 [A,C]3 [B,D] | [CE]4 [CE]8 [EA]3 [EB] | [Ec]4 [Ec]8 [EA]3 [EA] | [EB]6 [EB]2 [=DB]4 [=Dc]4 | [EB]12 !f![CA]3 [DB] | [Ec]4 [Ee]8 [Ec]3 [DB] | [CA]4 [Ec]8 [EA]3 [EG] | [DF]6 [GB]2 [FA]4 [DF]4 | [CE]12 !mf![CE]3 [CE] | [DF]4 [FA]8 [EA]3 [EB] | [Ec]4 [Ec]8 [Ec]3 [Ed] | [Ee]12 [Ec]3 [DB] | [CA]12 |]\n` +
      `w: There are loved ones in the glo-ry Whose dear forms you oft-en miss, When you close your earth-ly sto-ry Will you join them in their bliss? Will the cir-cle be un-brok-en By and by,_ by and by? Is a bet-ter home a-wait-ing In the sky, in the sky?\n` +
      `V:2 clef=bass\n!mf![A,,E,]3 [A,,E,] | [A,,A,]4 [A,,A,]8 [A,,A,]3 [A,,A,] | A,4 A,8 A,3 [C,A,] | [D,D]6 [D,D]2 [D,D]4 [D,A,]4 | [A,,A,]12 [A,,E,]3 [A,,E,] | [A,,A,]4 [A,,A,]8 [C,A,]3 [E,G,] | A,4 A,8 [C,A,]3 [C,A,] | [E,G,]6 [E,G,]2 [B,,A,]4 [B,,A,]4 | [E,G,]12 !f!A,3 A, | A,4 [A,C]8 [A,,A,]3 [A,,A,] | [A,,A,]4 [A,,A,]8 [C,A,]3 [C,A,] | [D,A,]8 [D,D]4 [D,A,]4 | [A,,A,]12 !mf![A,,A,]3 [A,,A,] | [D,A,]4 [D,D]8 [C,A,]3 [E,G,] | A,4 A,8 [E,A,]3 [E,B,] | [E,C]12 [E,A,]3 E, | [A,,E,]12 |]\n`,
  },
  {
    id: 'korobeiniki',
    title: 'Korobeiniki',
    composer: 'Traditional (Russian)',
    lang: 'ru-RU',
    blurb: 'Heard in Tetris. A Russian song over a steady left hand, a low note and then a chord.',
    tags: ['intermediate', 'A minor', '2/4'],
    easy: H('Korobeiniki', 'C:Traditional (Russian)\nM:2/4\nL:1/8\nQ:1/4=112\nK:Am\n') +
      `V:1 clef=treble\n!p!!3!E3 ^G | !5!B3 ^G | !4!A3 B | c2 BA | B3 c | [Bd]2 [^Ge]2 | [Ac]2 A2 | [EA]4 | !mf![Ad]3 [df] | [da]2 [eg][df] | ec Ac | e2 dc | [^GB]3 c | [Bd]2 [Ac][^GB] | [Ac]2 A2 | [CEA]4 |]\n` +
      `w: Ой, пол-на, пол-на ко-ро-буш-ка, Есть и сит-цы и пар-ча. По-жа-лей,_ _ мо-я за-зно-буш-_ка, Мо-ло-дец-_ко-го пле-ча!\n` +
      `V:2 clef=bass\n!p!^G,,2 [E,B,D]2 | ^G,,2 [E,DE]2 | A,,2 [E,A,C]2 | A,,2 [E,A,C]2 | B,,2 [E,^G,B,]2 | ^G,,2 [E,B,D]2 | A,,2 [E,A,C]2 | A,,2 [E,A,C]2 | !mf!D,,2 [F,A,D]2 | D,,2 [A,DF]2 | A,,2 [E,A,C]2 | A,,2 [E,A,C]2 | E,,2 [^F,,^F,]2 | ^G,,2 [E,,E,]2 | [A,,A,]E, C,B,, | A,,2 [E,A,]2 |]\n`,
  },
  {
    id: 'drunkenSailor',
    title: 'Drunken Sailor',
    composer: 'Traditional (sea shanty)',
    lang: 'en-US',
    blurb: "Heard in Assassin's Creed IV: Black Flag. Quick repeated notes over a stamping left hand.",
    tags: ['beginner', 'D minor', '2/4'],
    easy: H('Drunken Sailor', 'C:Traditional (sea shanty)\nM:2/4\nL:1/8\nQ:1/4=100\nK:Ddor\n') +
      `V:1 clef=treble\n!mf!!4!AA/A/ AA/A/ | A!1!D FA | GG/G/ GG/G/ | G!1!C EG | !4!AA/A/ AA/A/ | A!2!B cd | cA GE | D2 D2 | !f!A2 A>A | AD FA | G2 G>G | GC EG | A2 A>A | !1!AB cd | cA GE | D2 D2 |]\n` +
      `w: What shall we do with the drun-ken sai-lor, What shall we do with the drun-ken sai-lor, What shall we do with the drun-ken sai-lor Ear-ly in the morn-ing? Hoo-ray and up she ris-es, Hoo-ray and up she ris-es, Hoo-ray and up she ris-es Ear-ly in the morn-ing.\n` +
      `V:2 clef=bass\n!mf![D,,D,]2 [D,A,]2 | [D,,D,]2 [D,A,]2 | [C,,C,]2 [C,G,]2 | [C,,C,]2 [C,G,]2 | [D,,D,]2 [D,A,]2 | [D,,D,]2 [D,A,]2 | [C,,C,]2 [C,G,]2 | [D,A,]2 [D,,D,]2 | !f![D,,D,]2 [D,A,]>[D,A,] | [D,,D,][D,A,] [D,,D,][D,A,] | [C,,C,]2 [C,G,]>[C,G,] | [C,,C,][C,G,] [C,,C,][C,G,] | [D,,D,]2 [D,A,]>[D,A,] | [D,,D,][D,A,] [D,,D,][D,A,] | [C,,C,]2 [C,G,]>[C,G,] | [D,A,]2 [D,,D,]2 |]\n`,
  },
  {
    id: 'leaveHerJohnny',
    title: 'Leave Her, Johnny',
    composer: 'Traditional (sea shanty)',
    lang: 'en-US',
    blurb: "Heard in Assassin's Creed IV: Black Flag. A hauling song with long held notes and a few chords.",
    tags: ['intermediate', 'E flat major'],
    easy: H('Leave Her, Johnny', 'C:Traditional (sea shanty)\nM:4/4\nL:1/8\nQ:1/4=108\nK:Eb\n') +
      `V:1 clef=treble\n!mf!!1!B,2 | G2 [B,EG]2 [CG]2 EF | G2 [DG]F E4 | !f!F2 [DF]2 [DF]3 E | G B5 B2 | !mf!!4!c2 c2 B2 BA | G2 [DG]F E2 [EB]2 | !f![CEG]3 E [DG]3 F | F E5 z2 |]\n` +
      `w: Oh times is hard and_ wa-ges_ low. Leave her, John-ny, leave her. Oh times is hard and_ wa-ges_ low. 'Tis time for us to leave her.\n` +
      `V:2 clef=bass\n!mf![B,,F,A,]2 | [E,,E,]4 [A,,E,]4 | B,,4 [E,G,]4 | !f!B,,4 B,4 | [E,B,]4 [E,A,]2 [E,G,]2 | !mf!A,4 G,2 D,2 | E,2 B,,2 C,2 G,,2 | !f!A,,4 B,,4 | [E,,B,,]6 z2 |]\n`,
  },
  {
    id: 'waltzFlowers',
    title: 'Waltz of the Flowers',
    composer: 'Pyotr Ilyich Tchaikovsky',
    blurb: 'Heard in BioShock. The horn theme in chords, then running eighth notes.',
    tags: ['advanced', 'D major', '3/4'],
    easy: H('Waltz of the Flowers (theme)', 'C:Pyotr Ilyich Tchaikovsky\nM:3/4\nL:1/8\nQ:1/4=168\nK:D\n') +
      `V:1 clef=treble\nz6 | z6 | z6 | z6 | !p!!1!A2 !2!d2 [df]2 | [ceg]4- [ceg]>[df] | [df]6- | [df]6 | A2 d2 [df]2 | [ceg]2 [cf]2>>[ce]2 | [da]4 d2 | z2 !1!A B c d | ^d f ^d f e z | z2 =c =d ^d e | f a f a g z | z2 e f g a | !mf!^a c' b ^a b c' | e' d' c' d' b g | f2 ^g2 [e-^g]2 | [ea] _e d c B _B | !p!!1!A2 !2!d2 [df]2 | [ceg]4- [ceg]>[df] | [df]6- | [df]6 | A2 d2 [df]2 | [ceg]2 [cf]2>>[ce]2 | [da]4 d2 | !f![dgb]2 [dfa]2 [ceg]2 | [dfd']6 |]\n` +
      `V:2 clef=bass\n!pp!D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | !p!D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,E,G,_B,]2 [D,E,G,_B,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,G,_B,]2 [D,G,_B,]2 | D,,2 [D,F,]2 [D,F,A,]2 | D,2 F,2 [F,A,]2 | C,2 [E,A,]2 [E,A,]2 | =C,2 [E,G,^A,]2 [E,G,^A,]2 | B,,2 [E,G,B,]2 [E,G,B,]2 | G,,2 [E,G,B,]2 [E,G,B,]2 | !mf!E,,2 [G,B,E]2 [G,B,E]2 | B,,2 E,4 | _B,,2 [E,^G,D]2 [E,^G,D]2 | [A,,G,C]2 z4 | !p!D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,E,G,_B,]2 [D,E,G,_B,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,F,A,]2 [D,F,A,]2 | D,,2 [D,G,_B,]2 [D,G,_B,]2 | D,,2 [D,F,]2 [D,F,A,]2 | !f!G,,2 [A,,A,]2 [A,,G,]2 | [D,,D,]6 |]\n`,
  },
  {
    id: 'valkyries',
    title: 'Ride of the Valkyries',
    composer: 'Richard Wagner',
    blurb: 'Heard in Apocalypse Now. A galloping rhythm in both hands, with octaves at the top.',
    tags: ['advanced', 'B minor', '9/8'],
    easy: H('Ride of the Valkyries (theme)', 'C:Richard Wagner\nM:9/8\nL:1/8\nQ:3/8=80\nK:Bm\n') +
      `V:1 clef=treble\n!f!!1!F | !2!B>!1!F !2!B d3 B3 | d>B d f3 d3 | f>d f a3 A3 | d>A d f3 d3 | d6 z2 A | d>A d f3 d3 | f>d f a3 f3 | a>f a c'3 c3 | f>c f ^a6 | [^Acf]6 z2 F | G>E G B3 z2 f | g>e g b3 z2 [Ff] | !ff![Gg]>e [Gg] =c'3 f3 | [DFBd]>[Bf] [db] [fbd']3 z2 F | G>E G B3 z2 f | g>e g b3 z2 [Ff] | [Gg]>e [Gg] c'3 f3 | [B^df]>b [f^d'] [b^d'f']6 |]\n` +
      `V:2 clef=bass\nz | !mf!B,,>B, F, B,,>B, F, B,,>B, F, | B,,>B, F, B,,>B, F, B,,>B, F, | D,>D A, D,>D A, A,,>E, A,, | D,>D A, D,>D A, D,>D A, | D,>D A, A,>A D D,>D A, | D,>D A, D,>D A, D,>D A, | D,>D A, D,>D A, D,>D A, | F,>C A,, F,>C A,, C,>^G, C, | F,,>C F, F,>F C F,,>C F, | F,,>C F, F,>F C F,,>C F, | E,>B, G, z3/2 F,/ B,, F, z2 | E,>B, G, z3/2 F/ B, F z2 | !ff!G,>E, G, =C>G =C F,>C F | [D,F,B,]3 B,,>B, F, B,,>B, F, | E,>B, G, z3/2 F,/ B,, F, z2 | E,>B, G, z3/2 F/ B, F z2 | G,>E, G, E,,>G, E, F,,>C F, | [B,,B,]3 B,,>B, F, [B,,F,B,]3 |]\n`,
  },
  {
    id: 'toccataD',
    title: 'Toccata and Fugue in D minor (opening)',
    composer: 'Johann Sebastian Bach, BWV 565',
    blurb: 'Heard in Fantasia. Fast runs in both hands, often an octave apart.',
    tags: ['advanced', 'D minor'],
    easy: H('Toccata and Fugue in D minor (opening)', 'C:Johann Sebastian Bach, BWV 565\nM:4/4\nL:1/16\nQ:1/4=80\nK:Dm\n') +
      `V:1 clef=treble\n!f!!4!a/!3!g/!4!a3 z gfed ^c2 d3 z2 | !4!A/G/A3 z EF ^C2 D3 z4 | A,/G,/A,3 z G,F,E,D, ^C,2 D,3 z2 | z4 !ff![_B,^CE]12 | [A,D]8 z4 z3 !f!^C | (3DE^C (3DE^C (3DE^C DE (3FGE (3FGE (3FGE FG | (3ABG (3ABG (3ABG A z8 ^c | (3de^c (3de^c (3de^c de (3fge (3fge (3fge fg | (3abg (3abg (3abg a z8 a | (3gbe (3gbe (3fad (3fad (3egc (3egc (3dfB (3dfB | (3ceA (3ceA (3BdG (3BdG (3AcF (3AcF (3GBE (3GBE | (3FAD (3FAD (3EG^C (3EG^C z4 !ff![^CEG_B]4- | [^CEG_B]4 z/A/G/F/E/D/^C/=B,/ ^CA, ^CE/G/ F3 E | [DF]16 |]\n` +
      `V:2 clef=bass\n!f!A/G/A3 z GFED ^C2 D3 z2 | A,/G,/A,3 z E,F, ^C,2 D,3 z4 | A,,/G,,/A,,3 z G,,F,,E,,D,, ^C,,2 D,,3 z2 | D,,4 !ff![^C,E,G,]12 | D,E,^F,6 z4 z3 !f!^C, | (3D,E,^C, (3D,E,^C, (3D,E,^C, D,E, (3F,G,E, (3F,G,E, (3F,G,E, F,G, | (3A,B,G, (3A,B,G, (3A,B,G, A, z8 ^C | (3DE^C (3DE^C (3DE^C DE (3FGE (3FGE (3FGE FG | (3ABG (3ABG (3ABG A z8 A | (3GBE (3GBE (3FAD (3FAD (3EGC (3EGC (3DFB, (3DFB, | (3CEA, (3CEA, (3B,DG, (3B,DG, (3A,CF, (3A,CF, (3G,B,E, (3G,B,E, | (3F,A,D, (3F,A,D, (3E,G,^C, (3E,G,^C, !ff!D,,4 [^C,E,G,_B,]4- | [^C,E,G,_B,]4 z12 | [D,,D,]16 |]\n`,
  },
  {
    id: 'moonlight',
    title: 'Moonlight Sonata (1st movement)',
    composer: 'Ludwig van Beethoven',
    blurb: 'Heard in Resident Evil. A slow melody over rolling triplets.',
    tags: ['advanced', 'C sharp minor'],
    fullMusicXml: moonlightFullXml,
    fullLicense: 'Public-domain composition; score © Duetkeys contributors, CC0, made from an old Peters edition',
  },
  {
    id: 'clairDeLune',
    title: 'Clair de Lune',
    composer: 'Claude Debussy',
    blurb: 'Heard in The Evil Within. Soft, wide chords and flowing arpeggios.',
    tags: ['advanced', 'D flat major', '9/8'],
    fullMusicXml: clairDeLuneFullXml,
    fullLicense: `${MUTOPIA_LICENSE}; tempo numbers and pedalling © Duetkeys contributors, CC0`,
  },
  {
    id: 'mountainKing',
    title: 'In the Hall of the Mountain King',
    composer: 'Edvard Grieg',
    blurb: "Heard in Fritz Lang's M. One theme that gets faster and louder to the end.",
    tags: ['advanced', 'B minor'],
    fullMusicXml: mountainKingFullXml,
    fullLicense: `${MUTOPIA_LICENSE}; tempo steps and corrections from an old Schirmer print © Duetkeys contributors, CC0`,
  },
];

export function songById(id: string): BuiltInSong | undefined {
  return BUILT_IN_SONGS.find((s) => s.id === id);
}
