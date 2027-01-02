# Credits

## Sound

- **Salamander Grand Piano V3** by Alexander Holm, licensed [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/).
  Duetkeys self-hosts a trimmed set (4 of 16 velocity layers, samples every minor third).
- The microphone's key model (`src/core/input/mic/keymodel.weights.ts`) is trained by the OpenKeys project
  (`tools/mic-model`) on performances rendered with these same recordings and with synthetic tones. No other
  recordings or datasets were used. The weights are MIT like the rest of the project; see
  [tools/mic-model](tools/mic-model/README.md#licence).
- MP3 conversion from the `@audio-samples/piano-mp3-velocity*` npm packages by Jan Forst (MIT).

## Libraries

| Library | Licence | Used for |
| --- | --- | --- |
| [Tone.js](https://tonejs.github.io/) | MIT | Sampler, synths, audio context and ticker |
| [OpenSheetMusicDisplay](https://opensheetmusicdisplay.org/) | BSD-3-Clause | Sheet music rendering and cursor |
| [VexFlow](https://www.vexflow.com/) (via OSMD) | MIT | Music engraving |
| [abcjs](https://www.abcjs.net/) | MIT | ABC parsing and the script editor preview |
| [@tonejs/midi](https://github.com/Tonejs/Midi) | MIT | MIDI file import/export |
| [JSZip](https://stuk.github.io/jszip/) | MIT (dual MIT/GPLv3, used under MIT) | Compressed MusicXML (.mxl) |
| [Dexie](https://dexie.org/) | Apache-2.0 | IndexedDB storage |
| [React](https://react.dev/) | MIT | User interface |
| [Zustand](https://github.com/pmndrs/zustand) | MIT | UI state |
| [Workbox](https://developer.chrome.com/docs/workbox) via vite-plugin-pwa | MIT | Offline support |
| [Basic Pitch](https://github.com/spotify/basic-pitch-ts) (Spotify) | Apache-2.0 | Offline polyphonic transcription (model included) |
| [TensorFlow.js](https://www.tensorflow.org/js) | Apache-2.0 | Runs Basic Pitch locally |
| [Vite](https://vitejs.dev/), [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/), [TypeScript](https://www.typescriptlang.org/) | MIT / Apache-2.0 | Build and tests |

## Design

- [Inter](https://rsms.me/inter/) by Rasmus Andersson and [Bebas Neue](https://github.com/dharmatype/Bebas-Neue) by
  Dharma Type, both SIL Open Font License 1.1, self-hosted in `src/ui/design/fonts`.
- Icons from [Lucide](https://lucide.dev) (ISC).

## Algorithms

- YIN: A. de Cheveigné and H. Kawahara, *YIN, a fundamental frequency estimator for speech and music*, JASA 2002.
- MPM: P. McLeod and G. Wyvill, *A smarter way to find pitch*, ICMC 2005; implementation approach follows the
  [pitchy](https://github.com/ianprime0509/pitchy) library (MIT).
- Onset detection: log-compressed spectral flux with a max-filtered reference (S. Böck and G. Widmer, *Maximum
  filter vibrato suppression for onset detection*, DAFx 2013).
- Piano inharmonicity: H. Fletcher, *Normal vibration frequencies of a stiff piano string*, JASA 1964.

## Music

The built-in songs are public-domain compositions (Beethoven, Bach, Mozart, Chopin, Clementi, Burgmüller,
Dvořák, Joplin, Gruber, Petzold, Satie, Pachelbel, Pierpont, Gabriel, Tchaikovsky, Wagner, Debussy, Grieg and
traditional melodies) **arranged by the OpenKeys and Duetkeys projects** and released under CC0, with these exceptions:

- **Gymnopédie No. 1, full version** (`src/core/content/scores/gymnopedie-1-full.musicxml`): notes, dynamics,
  hairpins and slurs from the [Mutopia Project](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=37) edition
  typeset by Evin Robertson from the original (Mutopia-2014/12/14-37), placed in the public domain. OpenKeys wrote
  it out in full as in Satie's original, moved the left-hand chords to the bass staff, and added fingering,
  pedalling and a starting dynamic for the left hand; those additions are CC0.
- **Nine more full versions** from Mutopia Project editions, each placed in the public domain by its typesetter. Duetkeys
  converted the notes, dynamics, articulation, pedalling and fingering to MusicXML, left out slurs, and set the tempo.
  The first seven also leave out text markings. Changes to the notes: a B flat in bar 85 of the waltz, as in bar 12,
  where the edition has B natural, the left-hand fingering of bar 7 of the Arabesque, which was upside down, and 15
  places in Mountain King, Grieg's own piano version. Those 15, and that piece's articulation, dynamics and text, were
  corrected from an old Schirmer print.
  The Für Elise edition only marks *pp*, so Duetkeys added the other dynamics. Duetkeys also added tempo numbers and
  pedalling to Clair de Lune, and tempo steps to Mountain King. Those additions and corrections are CC0:

  | Piece | File in `src/core/content/scores` | Edition | Typeset by |
  | --- | --- | --- | --- |
  | Beethoven, Für Elise, WoO 59 | `fur-elise-full.musicxml` | [931](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=931) | Stelios Samelis |
  | Musette in D, BWV Anh. 126 | `musette-in-d-full.musicxml` | [79](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=79) | Allen Garvin |
  | Clementi, Sonatina Op. 36 No. 1, first movement | `clementi-sonatina-op36-1-full.musicxml` | [804](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=804) | Brian D. Rude |
  | Burgmüller, Arabesque Op. 100 No. 2 | `burgmuller-arabesque-full.musicxml` | [203](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=203) | Bas Wassink |
  | Chopin, Waltz Op. 64 No. 1 | `chopin-minute-waltz-full.musicxml` | [483](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=483) | Magnus Lewis-Smith |
  | Mozart, Rondo alla Turca, K. 331 | `mozart-turkish-march-full.musicxml` | [108](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=108) | Rune Zedeler and Chris Sawer |
  | Joplin, The Entertainer | `joplin-entertainer-full.musicxml` | [263](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=263) | Chris Sawer |
  | Debussy, Clair de Lune | `clair-de-lune-full.musicxml` | [1778](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1778) | Keith OHara |
  | Grieg, In the Hall of the Mountain King | `mountain-king-full.musicxml` | [1888](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1888) | Coyau |

- **Moonlight Sonata, first movement** (`src/core/content/scores/moonlight-1-full.musicxml`): our own score, made
  from Edition Peters 6253 (Leipzig, Peters, about 1880) and released under CC0.

Sources of some of the CC0 arrangements:

- Will the Circle Be Unbroken: *Alexander's Gospel Songs No. 2* (1910), words by Ada R. Habershon (1907).
- Korobeiniki: the tune from M. Nikolaevsky's fantasy on the song (Moscow, A. Seywang), words by Nikolai
  Nekrasov (1861).
- Drunken Sailor: R. R. Terry, *The Shanty Book*, Part I (1921).
- Leave Her, Johnny: R. R. Terry, *The Shanty Book*, Part II (1926).
- Waltz of the Flowers: E. Langer's arrangement for piano four hands (Schirmer, 1918).
- Ride of the Valkyries: the Peters vocal score of *Die Walküre* (1904).
- Toccata and Fugue in D minor (`toccata-opening-full.musicxml`): [Mutopia 1780](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1780).

The words under the notes are traditional or in the public domain. Largo's are from *Goin' Home* (1922), by
William Arms Fisher.
