/**
 * The built-in course: short lessons, each an explanation card, two or three exercises and one
 * piece. A lesson is done at a score of 80 on its piece, but nothing is hard-locked.
 */
export interface LessonCard {
  id: string;
  title: string;
  /** Short paragraphs; **bold** is supported. */
  body: string[];
  /** Keys to highlight on a small keyboard demo. */
  keys?: number[];
  /** Finger numbers to show on the demo keys (same order as keys). */
  fingers?: number[];
  /** Name the black keys as flats. */
  flats?: boolean;
}

export interface LessonExercise {
  id: string;
  title: string;
  hint: string;
  abc: string;
  mode: 'wait' | 'playalong';
  hands?: 'L' | 'R' | 'both';
}

export interface Lesson {
  id: string;
  number: number;
  title: string;
  summary: string;
  cards: LessonCard[];
  exercises: LessonExercise[];
  piece: { songId: string; variant: 'R' | 'easy' | 'full'; hands: 'L' | 'R' | 'both'; mode: 'wait' | 'playalong' };
  /** Offer the calibration wizard from this lesson. */
  calibration?: boolean;
}

const abc = (title: string, body: string, meta = 'M:4/4\nL:1/4\nQ:1/4=80\nK:C') => `X:1\nT:${title}\n${meta}\n${body}\n`;

export const COURSE: Lesson[] = [
  {
    id: 'L1',
    number: 1,
    title: 'Getting to know the keyboard',
    summary: 'Find your way around, meet middle C and your finger numbers.',
    calibration: true,
    cards: [
      {
        id: 'black-key-groups',
        title: 'Black keys come in groups',
        body: [
          'Look at the black keys: they come in **groups of two and three**. That pattern repeats all the way up the keyboard and is how pianists find their way.',
          'The white key just to the **left of every group of two black keys is a C**.',
        ],
        keys: [48, 60, 72],
      },
      {
        id: 'note-letters',
        title: 'Seven letters',
        body: [
          'The white keys are named with seven letters: **A B C D E F G**. After G comes A again, all the way up the keyboard.',
          'The picture shows one of each, from C to B. The next white key is C again, and the distance from one C to the next is an **octave**.',
        ],
        keys: [60, 62, 64, 65, 67, 69, 71],
      },
      {
        id: 'half-and-whole-steps',
        title: 'Half steps and whole steps',
        body: [
          'A **half step** is the distance from one key to the very next one, black or white. Two half steps make a **whole step**.',
          'Most neighbouring white keys have a black key between them, so they are a whole step apart. **E–F** and **B–C**, shown here, have none, so each pair is a half step.',
        ],
        keys: [64, 65, 71, 72],
      },
      {
        id: 'middle-c',
        title: 'Middle C',
        body: ['The C nearest the middle of your keyboard is **middle C** (C4). Most beginner music starts here. On a 61-key keyboard it is the third C from the left.'],
        keys: [60],
      },
      {
        id: 'finger-numbers',
        title: 'Finger numbers',
        body: ['Each hand counts its fingers from the thumb: **thumb = 1, index = 2, middle = 3, ring = 4, little finger = 5**. Music often prints these small numbers above or below the notes.'],
        keys: [60, 62, 64, 65, 67],
        fingers: [1, 2, 3, 4, 5],
      },
      {
        id: 'posture',
        title: 'Posture',
        body: [
          'Sit at the front half of the chair, forearms level with the keys, elbows slightly in front of your body.',
          'Keep your hand **rounded**, as if holding a ball, and play on the fingertips. Keep your shoulders loose.',
        ],
      },
    ],
    exercises: [
      { id: 'L1-cs', title: 'Find the Cs', hint: 'Play every C, from low to high. Look for the groups of two black keys.', abc: abc('Find the Cs', 'C,,4 | C,4 | C4 | c4 | c\'4 |]'), mode: 'wait', hands: 'R' },
      { id: 'L1-fingers', title: 'Fingers 1 to 5', hint: 'Right thumb on middle C. Play one key per finger, up and back.', abc: abc('Fingers 1 to 5', '!1!C !2!D !3!E !4!F | !5!G !4!F !3!E !2!D | !1!C4 |]'), mode: 'wait', hands: 'R' },
    ],
    piece: { songId: 'mary', variant: 'R', hands: 'R', mode: 'wait' },
  },
  {
    id: 'L2',
    number: 2,
    title: 'Five-finger position in C',
    summary: 'Right hand, then left hand, then both together.',
    cards: [
      {
        id: 'c-position',
        title: 'The C position',
        body: ['Put the **right-hand thumb on middle C** and let each finger rest on the next white key: C D E F G. That is the C five-finger position.', 'The **left hand** mirrors it an octave lower: **little finger on C3**, thumb on G3.'],
        keys: [48, 50, 52, 53, 55, 60, 62, 64, 65, 67],
        fingers: [5, 4, 3, 2, 1, 1, 2, 3, 4, 5],
      },
      { id: 'even-playing', title: 'Keep it even', body: ['Play slowly and evenly. In **Wait mode** the music waits for you, so take your time to find each note.'] },
      {
        id: 'loop-practice',
        title: 'Repeat the hard part',
        body: [
          'When one spot keeps going wrong, do not start the whole piece again. Take just the bars around it and repeat them slowly until they feel easy.',
          'Choose **Loop drill** on the practice screen and drag across two or more bars of the sheet music. It gets faster after each clean pass, up to the tempo you have set.',
        ],
      },
    ],
    exercises: [
      { id: 'L2-rh', title: 'Right hand up and down', hint: 'Thumb on middle C.', abc: abc('RH five-finger', 'V:1\nC D E F | G F E D | C E D F | E D C2 |]'), mode: 'wait', hands: 'R' },
      { id: 'L2-lh', title: 'Left hand up and down', hint: 'Little finger on the C below middle C.', abc: abc('LH five-finger', 'V:1 clef=bass\nC, D, E, F, | G, F, E, D, | C, E, D, F, | E, D, C,2 |]'), mode: 'wait', hands: 'L' },
      { id: 'L2-both', title: 'Both hands together', hint: 'Both hands play the same notes an octave apart.', abc: abc('Hands together', 'V:1\nC D E F | G2 C2 |]\nV:2 clef=bass\nC, D, E, F, | G,2 C,2 |]'), mode: 'wait', hands: 'both' },
    ],
    piece: { songId: 'ode', variant: 'R', hands: 'R', mode: 'wait' },
  },
  {
    id: 'L3',
    number: 3,
    title: 'Reading notes and rhythm',
    summary: 'Treble and bass staff; quarter, half and whole notes; rests; counting.',
    cards: [
      {
        id: 'two-staves',
        title: 'Two staves',
        body: ['Piano music has two staves joined by a brace. The top one, with the **treble clef** (𝄞), is usually the right hand; the bottom one, with the **bass clef** (𝄢), the left.', 'Middle C sits on a little line between them.'],
        keys: [60],
      },
      {
        id: 'lines-and-spaces',
        title: 'Lines and spaces',
        body: [
          'Each staff has five lines and four spaces, and each one holds a note. From the bottom up, the **treble clef** lines are **E G B D F** and the spaces **F A C E**.',
          'With the **bass clef**, the lines are **G B D F A** and the spaces **A C E G**, again from the bottom up.',
        ],
      },
      {
        id: 'note-values',
        title: 'Note values',
        body: ['In 4/4 time a bar has four beats. A **quarter note** (♩) lasts one beat, a **half note** two, a **whole note** four. **Rests** are silent beats of the same lengths.', 'Count “1 2 3 4” out loud as you play.'],
      },
      {
        id: 'time-signatures',
        title: 'Time signatures',
        body: [
          'The two numbers at the start of a piece are the **time signature**. The top one says how many beats are in each bar. The bottom one says which note is one beat: 4 means a quarter note.',
          'So **4/4** has four quarter-note beats in a bar, and **3/4**, the time of a waltz, has three: count “1 2 3”.',
        ],
      },
      {
        id: 'dots-and-ties',
        title: 'Dots and ties',
        body: [
          'A **dot** after a note makes it half as long again. A half note lasts two beats in 4/4, so a dotted half note lasts three.',
          'A **tie** is a curved line joining two notes of the same pitch. Play the key once and hold it for the length of both.',
        ],
      },
      { id: 'note-reading-game', title: 'Reading drill', body: ['The **note-reading game** in Drills shows one note at a time: a quick way to get fluent.'] },
    ],
    exercises: [
      { id: 'L3-values', title: 'Quarters, halves and wholes', hint: 'Count 1 2 3 4 in every bar.', abc: abc('Note values', 'C D E F | G2 E2 | C4 | G2 G2 | F E D C | D4 | C4 |]'), mode: 'playalong', hands: 'R' },
      { id: 'L3-rests', title: 'Rests', hint: 'Lift your finger on the rests, but keep counting.', abc: abc('Rests', 'C z E z | G2 z2 | E z C z | D4 |]'), mode: 'playalong', hands: 'R' },
      { id: 'L3-bass', title: 'Bass clef reading', hint: 'Left hand in C position.', abc: abc('Bass reading', 'V:1 clef=bass\nC,2 E,2 | G,2 E,2 | D, F, E, D, | C,4 |]'), mode: 'wait', hands: 'L' },
    ],
    piece: { songId: 'aucLair', variant: 'R', hands: 'R', mode: 'playalong' },
  },
  {
    id: 'L4',
    number: 4,
    title: 'Hands together',
    summary: 'Simple, independent patterns in both hands.',
    cards: [
      { id: 'held-notes', title: 'One hand moves, one hand holds', body: ['Start with the left hand holding long notes while the right hand plays the tune. Practise **hands separately** first, then together **slowly**.'] },
      {
        id: 'hands-meeting-points',
        title: 'Find where the hands meet',
        body: [
          'Before you play, look through the music and mark the beats where **both hands** start a note at the same time.',
          'Practise landing on those beats together. Then fill in the notes between them, slowly.',
        ],
      },
      { id: 'practice-tempo', title: 'Use the tempo slider', body: ['Playing at **60%** with no mistakes beats playing at full speed with many. Speed comes from accuracy.'] },
    ],
    exercises: [
      { id: 'L4-hold', title: 'Melody over long notes', hint: 'Left hand holds whole notes.', abc: abc('Melody and bass', 'V:1\nE D C D | E E E2 | D D E D | C4 |]\nV:2 clef=bass\nC,4 | C,4 | G,,4 | C,4 |]'), mode: 'playalong', hands: 'both' },
      { id: 'L4-contrary', title: 'Contrary motion', hint: 'Hands move away from each other and back.', abc: abc('Contrary motion', 'V:1\nC D E F | G F E D | C4 |]\nV:2 clef=bass\nC, B,, A,, G,, | F,, G,, A,, B,, | C,4 |]'), mode: 'wait', hands: 'both' },
    ],
    piece: { songId: 'ode', variant: 'easy', hands: 'both', mode: 'playalong' },
  },
  {
    id: 'L5',
    number: 5,
    title: 'Major scales and key signatures',
    summary: 'Thumb-under fingering, C and G major, sharps in the key signature.',
    cards: [
      {
        id: 'major-scale-pattern',
        title: 'What makes a scale major',
        body: [
          'A **major scale** climbs from one note to the same note an octave higher in a fixed pattern of steps: **whole, whole, half, whole, whole, whole, half**.',
          'From C that pattern uses only white keys, as shown here. Start on another note and the same pattern tells you which sharps or flats you need.',
        ],
        keys: [60, 62, 64, 65, 67, 69, 71, 72],
      },
      {
        id: 'thumb-under',
        title: 'The thumb passes under',
        body: ['A scale has more notes than fingers. In C major the right hand plays **1 2 3**, then the **thumb passes under** to F and continues **1 2 3 4 5**.', 'Coming down, finger 3 crosses over the thumb.'],
        keys: [60, 62, 64, 65, 67, 69, 71, 72],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
      },
      { id: 'key-signatures', title: 'Key signatures', body: ['G major has one sharp: **F♯**. The sharp at the start of each line means **every F is played as F♯** (the black key just right of F), unless marked otherwise.'], keys: [66] },
      {
        id: 'minor-scales',
        title: 'Minor scales',
        body: [
          'The **A natural minor** scale, shown here, uses the same keys as C major but starts on A. Its pattern is **whole, half, whole, whole, half, whole, whole**.',
          'The minor scales in Drills are **harmonic minor**, which raises the 7th note by a half step. In A minor, G becomes **G♯**.',
        ],
        keys: [69, 71, 72, 74, 76, 77, 79, 81],
      },
      { id: 'scales-in-drills', title: 'More scales', body: ['The Drills screen generates scales in any key, hands separately or together, with the standard fingering.'] },
    ],
    exercises: [
      { id: 'L5-c', title: 'C major scale, right hand', hint: 'Thumb under after E.', abc: abc('C major scale', '!1!C !2!D !3!E !1!F | !2!G !3!A !4!B !5!c | c B A G | !3!F E D C |]'), mode: 'wait', hands: 'R' },
      { id: 'L5-g', title: 'G major scale, right hand', hint: 'Remember F♯!', abc: abc('G major scale', '!1!G !2!A !3!B !1!c | !2!d !3!e !4!f !5!g | g f e d | !3!c B A G |]', 'M:4/4\nL:1/4\nQ:1/4=80\nK:G') , mode: 'wait', hands: 'R' },
      { id: 'L5-lh', title: 'C major scale, left hand', hint: 'Finger 3 crosses over the thumb going up.', abc: abc('LH C scale', 'V:1 clef=bass\n!5!C, !4!D, !3!E, !2!F, | !1!G, !3!A, !2!B, !1!C |]'), mode: 'wait', hands: 'L' },
    ],
    piece: { songId: 'minuetG', variant: 'R', hands: 'R', mode: 'wait' },
  },
  {
    id: 'L6',
    number: 6,
    title: 'Triads and accompaniment',
    summary: 'Chords, inversions and block, broken and Alberti patterns.',
    cards: [
      { id: 'triads', title: 'Triads', body: ['A **triad** is three notes, each a third apart: C–E–G is C major. Play it with fingers **1 3 5**.'], keys: [60, 64, 67], fingers: [1, 3, 5] },
      {
        id: 'major-and-minor-chords',
        title: 'Major and minor chords',
        body: [
          '**C major** is C–E–G. Lower the middle note by a half step, from E to E♭, and you have **C minor**. Major tends to sound bright, minor darker.',
          'The picture shows C and G with both middle notes: E♭, the black key, for minor, and E for major. Play one of them at a time.',
        ],
        keys: [60, 63, 64, 67],
        flats: true,
      },
      {
        id: 'chord-symbols',
        title: 'Chord symbols',
        body: [
          'Song sheets often name chords with a **chord symbol**. A letter on its own is a major chord: **C** means C–E–G. An m after it means minor: **Cm** is C–E♭–G.',
          '**C7** is C major with a B♭ added on top: C–E–G–B♭.',
        ],
      },
      { id: 'inversions', title: 'Inversions', body: ['The same notes in a different order are an **inversion**: E–G–C (1st inversion) and G–C–E (2nd). Inversions keep your hand close when chords change.'] },
      { id: 'accompaniment-patterns', title: 'Accompaniment patterns', body: ['**Block** chords sound all notes together; **broken** chords play them one by one; the **Alberti bass** goes low–high–middle–high (C G E G).'] },
    ],
    exercises: [
      { id: 'L6-block', title: 'Block chords I–IV–V–I', hint: 'Left hand. Keep the fingers close: use inversions.', abc: abc('Block chords', 'V:1 clef=bass\n[C,E,G,]4 | [C,F,A,]4 | [B,,D,G,]4 | [C,E,G,]4 |]'), mode: 'wait', hands: 'L' },
      { id: 'L6-alberti', title: 'Alberti bass', hint: 'C G E G: thumb on the top note.', abc: abc('Alberti bass', 'V:1 clef=bass\nC,/G,/E,/G,/ C,/G,/E,/G,/ C,/A,/F,/A,/ C,/A,/F,/A,/ | B,,/G,/D,/G,/ B,,/G,/D,/G,/ C,/G,/E,/G,/ C,2 |]', 'M:4/4\nL:1/4\nQ:1/4=60\nK:C'), mode: 'playalong', hands: 'L' },
    ],
    piece: { songId: 'twinkle', variant: 'full', hands: 'both', mode: 'playalong' },
  },
  {
    id: 'L7',
    number: 7,
    title: 'Repertoire',
    summary: 'Complete short pieces, with dynamics and phrasing.',
    cards: [
      { id: 'dynamics', title: 'Dynamics', body: ['**p** (piano) means soft, **f** (forte) loud; **mp** and **mf** are in between. A wedge opening up (<) is a **crescendo**: get gradually louder.', 'With a touch-sensitive keyboard (or the microphone), Duetkeys checks your dynamics too.'] },
      { id: 'phrasing', title: 'Phrasing', body: ['Music breathes in phrases, usually 2 or 4 bars long. Shape each phrase: a little growth towards its high point, then relax.'] },
      {
        id: 'legato-and-staccato',
        title: 'Legato and staccato',
        body: [
          '**Legato** means joined: hold each key until the next one goes down. A **slur**, a curved line over or under notes of different pitches, asks for legato.',
          '**Staccato** means short. A dot above or below a note asks you to let the key go quickly.',
        ],
      },
      {
        id: 'sustain-pedal',
        title: 'The sustain pedal',
        body: [
          'The **sustain pedal** is the one on the right of a piano. While it is down, notes keep sounding after you let go of the keys.',
          'To join chords cleanly, press it just after you play a chord. Lift it as the next chord sounds, then press it again.',
        ],
      },
      {
        id: 'learning-a-piece',
        title: 'Learning a new piece',
        body: [
          'First hear it with **Listen**. Then learn one hand at a time, with the hands set to **Left** and then **Right**.',
          'Put them together with **Both**, slowly. Once that feels comfortable, raise the tempo a little at a time.',
        ],
      },
    ],
    exercises: [
      { id: 'L7-dyn', title: 'Soft and loud', hint: 'Play the first bar softly and the second loudly.', abc: abc('Dynamics', '!p!C E G E | !f!C E G E | !p!c4 |]'), mode: 'playalong', hands: 'R' },
    ],
    piece: { songId: 'furElise', variant: 'easy', hands: 'both', mode: 'wait' },
  },
];

export function lessonById(id: string): Lesson | undefined {
  return COURSE.find((l) => l.id === id);
}

/** Lesson progress key for the piece / an exercise. */
export const lessonKey = (lessonId: string, part: string) => `${lessonId}:${part}`;
export const cardKey = (lessonId: string, cardId: string) => lessonKey(lessonId, `card-${cardId}`);
