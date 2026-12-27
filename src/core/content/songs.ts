import arabesqueFullXml from './scores/burgmuller-arabesque-full.musicxml?raw';
import minuteWaltzFullXml from './scores/chopin-minute-waltz-full.musicxml?raw';
import clementiFullXml from './scores/clementi-sonatina-op36-1-full.musicxml?raw';
import furEliseFullXml from './scores/fur-elise-full.musicxml?raw';
import gymnopedieFullXml from './scores/gymnopedie-1-full.musicxml?raw';
import entertainerFullXml from './scores/joplin-entertainer-full.musicxml?raw';
import turkishMarchFullXml from './scores/mozart-turkish-march-full.musicxml?raw';
import musetteFullXml from './scores/musette-in-d-full.musicxml?raw';

/**
 * Built-in songs: compositions in the public domain, arranged by the OpenKeys project
 * (arrangements released under CC0 / MIT with the code). Written in ABC; graded versions:
 * "Right hand" (derived), "Easy" (two hands, simple left hand) and sometimes "Full".
 * A full version can instead be a bundled MusicXML score (`fullMusicXml`), but only one the
 * maintainers have confirmed is free to use; credit it in `fullLicense` and CREDITS.md.
 */
export interface BuiltInSong {
  id: string;
  title: string;
  composer: string;
  /** Short note shown in the library. */
  blurb: string;
  easy: string;
  full?: string;
  /** Full version as MusicXML, used instead of `full` (keeps the score's own layout and fingering). */
  fullMusicXml?: string;
  /** Licence line for the MusicXML full version, which is not an OpenKeys arrangement. */
  fullLicense?: string;
  tags: string[];
}

export const SONG_LICENSE = 'Public-domain composition; arrangement © OpenKeys contributors, CC0';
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
    blurb: 'A gentle tune with a stepwise middle section.',
    tags: ['beginner', 'C major'],
    easy: H('Au clair de la lune', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=92\nK:C\n') +
      `V:1 clef=treble\nC C C D | E2 D2 | C E D D | C4 | C C C D | E2 D2 | C E D D | C4 | D D D D | A,2 A,2 | D C B, A, | G,4 | C C C D | E2 D2 | C E D D | C4 |]\n` +
      `w: Au clair de la lu-ne, mon a-mi Pier-rot, prê-te-moi ta plu-me pour é-crire un mot. Ma chan-delle est mor-te, je n'ai plus de feu; ou-vre-moi ta por-te pour l'a-mour de Dieu.\n` +
      `V:2 clef=bass\nC,4 | G,,4 | C,2 G,,2 | C,4 | C,4 | G,,4 | C,2 G,,2 | C,4 | G,,4 | D,4 | G,,4 | G,,4 | C,4 | G,,4 | C,2 G,,2 | C,4 |]\n`,
  },
  {
    id: 'frere',
    title: 'Frère Jacques',
    composer: 'Traditional (French)',
    blurb: 'Eighth notes and a leap down to G.',
    tags: ['beginner', 'C major'],
    easy: H('Frère Jacques', 'C:Traditional\nM:4/4\nL:1/8\nQ:1/4=100\nK:C\n') +
      `V:1 clef=treble\nC2 D2 E2 C2 | C2 D2 E2 C2 | E2 F2 G4 | E2 F2 G4 | GAGF E2 C2 | GAGF E2 C2 | C2 G,2 C4 | C2 G,2 C4 |]\n` +
      `w: Frè-re Jac-ques, frè-re Jac-ques, dor-mez-vous? Dor-mez-vous? Son-nez les ma-ti-nes! Son-nez les ma-ti-nes! Ding, dang, dong. Ding, dang, dong.\n` +
      `V:2 clef=bass\nC,4 G,,4 | C,4 G,,4 | C,4 C,4 | C,4 C,4 | C,4 G,,4 | C,4 G,,4 | C,4 C,4 | C,4 C,4 |]\n`,
  },
  {
    id: 'rowboat',
    title: 'Row, Row, Row Your Boat',
    composer: 'Traditional',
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
    blurb: 'Repeated notes: keep them even.',
    tags: ['beginner', 'C major'],
    easy: H('Jingle Bells (chorus)', 'C:James Lord Pierpont\nM:4/4\nL:1/4\nQ:1/4=112\nK:C\n') +
      `V:1 clef=treble\nE E E2 | E E E2 | E G C3/2 D/ | E4 | F F F3/2 F/ | F E E E/E/ | E D D E | D2 G2 | E E E2 | E E E2 | E G C3/2 D/ | E4 | F F F F | F E E E/E/ | G G F D | C4 |]\n` +
      `w: Jin-gle bells, jin-gle bells, jin-gle all the way! Oh, what fun it is to ride in a one-horse o-pen sleigh, hey! Jin-gle bells, jin-gle bells, jin-gle all the way! Oh, what fun it is to ride in a one-horse o-pen sleigh!\n` +
      `V:2 clef=bass\nC,4 | C,4 | C,4 | C,4 | F,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | C,4 | C,4 | F,4 | C,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'saints',
    title: 'When the Saints Go Marching In',
    composer: 'Traditional',
    blurb: 'Starts after the beat: count the rest.',
    tags: ['beginner', 'C major'],
    easy: H('When the Saints Go Marching In', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=110\nK:C\n') +
      `V:1 clef=treble\nz C E F | G4 | z C E F | G4 | z C E F | G2 E2 | C2 E2 | D4 | z E E D | C3 C | E2 G2 | G F3 | z E F G | E2 C2 | D2 D2 | C4 |]\n` +
      `w: Oh, when the saints go march-ing in, oh, when the saints go march-ing in, oh, Lord, I want to be in that num~ber, oh, when the saints go march-ing in.\n` +
      `V:2 clef=bass\nC,4 | C,4 | C,4 | C,4 | C,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | F,4 | C,4 | C,4 | G,,4 | C,4 |]\n`,
  },
  {
    id: 'amazing',
    title: 'Amazing Grace',
    composer: 'Traditional (New Britain)',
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
    fullLicense: 'Public-domain composition; arrangement by Verona (pianolessenassen.nl), free to use',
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
    blurb: 'Mostly repeated notes, with quick ones in the middle.',
    tags: ['beginner', 'C major'],
    easy: H('Old MacDonald Had a Farm', 'C:Traditional\nM:4/4\nL:1/4\nQ:1/4=76\nK:C\n') +
      `V:1 clef=treble\nC C C G, | A, A, G,2 | E E D D | C3 G, | C C C G, | A, A, G,2 | E E D D | C3 G,/G,/ | C C C G,/G,/ | C C C2 | C/C/ C C/C/ C | C/C/C/C/ C C | C C C G, | A, A, G,2 | E E D D | C4 |]\n` +
      `w: Old Mac-Don-ald had a farm, E-I-E-I-O! And on his farm he had a cow, E-I-E-I-O! With a moo moo here and a moo moo there, here a moo, there a moo, ev-ery-where a moo moo, Old Mac-Don-ald had a farm, E-I-E-I-O!\n` +
      `V:2 clef=bass\nC,4 | F,,2 C,2 | C,2 G,,2 | C,4 | C,4 | F,,2 C,2 | C,2 G,,2 | C,4 | C,4 | C,4 | C,4 | C,4 | C,4 | F,,2 C,2 | C,2 G,,2 | C,4 |]\n`,
  },
  {
    id: 'silentNight',
    title: 'Silent Night',
    composer: 'Franz Xaver Gruber',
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
    blurb: 'Slow and simple: hold every note for its full length.',
    tags: ['beginner', 'C major'],
    easy: H('Largo from the New World Symphony', 'C:Antonín Dvořák\nM:4/4\nL:1/4\nQ:1/4=56\nK:C\n') +
      `V:1 clef=treble\n!p!E3/2 G/ G2 | E3/2 D/ C2 | D E G3/2 E/ | D4 | E3/2 G/ G2 | E3/2 D/ C2 | D E D3/2 C/ | C4 | A3/2 c/ c2 | B G A2 | A3/2 c/ B G | A4 | E3/2 G/ G2 | E3/2 D/ C2 | D E D3/2 C/ | C4 |]\n` +
      `w: Go-in' home, go-in' home, I'm a go-in' home; qui-et-like, some still day, I'm just go-in' home. It's not far, just close by, through an o-pen door; work all done, care laid by, goin' to fear no more.\n` +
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
    blurb: 'Mostly steps, with a big leap up for the last miaow.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Atirei o pau ao gato', 'C:Traditional\nM:2/4\nL:1/8\nQ:1/4=96\nK:C\n') +
      `V:1 clef=treble\nG3 F | E D E F | G2 G2 | G2 A G | F2 F2 | F2 G F | E2 E2 | E2 C C | A2 A2 | A2 B A | G2 G2 | G2 E F | G2 E F | G F E D | C2 B2 | c4 |]\n` +
      `w: A-ti-rei o pau ao ga-to-to, mas o ga-to-to não mor-reu-reu-reu. Do-na Chi-ca-ca ad-mi-rou-se-se do ber-ro, do ber-ro que~o ga-to deu: mi-au!\n` +
      `V:2 clef=bass\nC,4 | C,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | F,,4 | F,,4 | C,4 | C,4 | C,4 | G,,4 | C,2 G,,2 | C,4 |]\n`,
  },
  {
    id: 'caminhoDeViseu',
    title: 'Indo eu a caminho de Viseu',
    composer: 'Traditional (Portuguese)',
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
    blurb: 'The dance from the north: the left hand keeps the beat while the tune rests.',
    tags: ['beginner', 'C major'],
    easy: H('Malhão', 'C:Traditional (Portuguese)\nM:4/4\nL:1/8\nQ:1/4=88\nK:C\n') +
      `V:1 clef=treble\nz c/c/ c B | G2 z2 z B/B/ B G | c2 z2 z c/c/ c B | G2 z2 z B/B/ B G | c2 z2 z E/F/ G A | G B/B/ B A G G/F/ E D | C4 z E/F/ G A | G B/B/ B A G G/F/ E D | C4 |]\n` +
      `w: Ó Ma-lhão, Ma-lhão, que vi-da~é~a tu-a? Ó Ma-lhão, Ma-lhão, que vi-da~é~a tu-a? Co-mer e be-ber, ó ter-rim-tim-tim, pas-sear na ru-a. Co-mer e be-ber, ó ter-rim-tim-tim, pas-sear na ru-a.\n` +
      `V:2 clef=bass\nz4 | G,,2 D,2 G,,2 D,2 | C,2 G,,2 C,2 G,,2 | G,,2 D,2 G,,2 D,2 | C,2 G,,2 C,2 G,,2 | G,,2 D,2 G,,2 D,2 | C,2 G,,2 C,2 G,,2 | G,,2 D,2 G,,2 D,2 | C,4 |]\n`,
  },
  {
    id: 'oliveiraDaSerra',
    title: 'Oliveira da serra',
    composer: 'Traditional (Portuguese)',
    blurb: 'From Beira Alta: the tune starts high and dips under middle C.',
    tags: ['beginner', 'C major', '2/4'],
    easy: H('Oliveira da serra', 'C:Traditional (Portuguese)\nM:2/4\nL:1/8\nQ:1/4=92\nK:C\n') +
      `V:1 clef=treble\nG2 E G | F2 E E | D2 A,2 | F2 D F | E2 D2 | C2 G,2 | G2 E G | F2 E E | D2 A,2 | F2 D F | E2 D2 | C2 G,2 | z G, C E | D2 D3/2B,/ | G, F F F | E2 C2 | z G, C E | D2 F D | B, G, A, B, | C4 | z G, C E | D2 D3/2B,/ | G, F F F | E2 C2 | z G, C E | D2 F D | B, G, A, B, | C4 |]\n` +
      `w: Ó o-li-vei-ra da ser-ra, o ven-to le-va a flor, ó o-li-vei-ra da ser-ra, o ven-to le-va a flor, ó-i-ó-ai, só a mim nin-guém me le-va, ó-i-ó-ai, p'ra o pé do meu a-mor, ó-i-ó-ai, só a mim nin-guém me le-va, ó-i-ó-ai, p'ra o pé do meu a-mor.\n` +
      `V:2 clef=bass\nC,4 | C,4 | D,4 | G,,4 | C,2 G,,2 | C,4 | C,4 | C,4 | D,4 | G,,4 | C,2 G,,2 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 | C,4 | G,,4 | G,,4 | C,4 |]\n`,
  },
];

export function songById(id: string): BuiltInSong | undefined {
  return BUILT_IN_SONGS.find((s) => s.id === id);
}
