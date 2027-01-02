# Design decisions

Where the brief was ambiguous, Duetkeys picks the option that gives the learner the **most accurate and least
frustrating feedback**. This file records those choices and why.

## Platform and audio

1. **Piano samples come from npm, copied at build time.** The Salamander Grand Piano MP3s are taken from the
   `@audio-samples/piano-mp3-velocity{4,8,12,16}` packages by `scripts/copy-samples.mjs` into `public/samples`.
   The repository stays small, the site self-hosts them, and no CDN is needed at runtime. Four of the sixteen
   velocity layers (soft → very loud), every minor third, A0–C8 (~22 MB).
2. **Samples are cached on first use, not precached.** The service worker precaches the app shell, songs and
   code; samples (and the Basic Pitch model) use a CacheFirst runtime cache. The sampler requests every sample at
   start-up, so one session with sound makes them available offline, without forcing a 22 MB install on first visit.
   The medium layer loads first; a light synth plays until it is ready.
3. **One clock.** Everything is timestamped on `AudioContext.currentTime`. MIDI and DOM events
   (`performance.now()` clock) are mapped with `AudioContext.getOutputTimestamp()`, median-filtered and re-sampled
   every second. Because `getOutputTimestamp().contextTime` is the time of the sample *currently being heard*, a
   key pressed in time with what the learner hears lands exactly on the scheduled time: output latency is
   compensated automatically for MIDI and computer keys. MIDI's default judging offset is therefore 0.
4. **Microphone latency default.** Before calibration, mic events are corrected by output latency + 12 ms
   (sound travels out, then back in). The tap-along calibration replaces this with a measured median.
5. **No `SharedArrayBuffer`.** Analysis frames leave the worklet as transferable `Float32Array`s via `postMessage`
   (batched every ~2 hops) so the app works on static hosts that can't send cross-origin-isolation headers.
6. **Own lookahead scheduler.** Practice needs loops with a tempo change at every wrap (loop-drill ramp),
   count-ins, hand muting and a log of everything the app made audible (for mic leak control), so playback uses a
   small lookahead scheduler driven by Tone.js's worker-based ticker rather than `Tone.Transport`.

## Scores

7. **Ties are merged** into one held note at import; the `tiedFromPrevious` flag remains in the type for formats
   that can't be merged. **Grace notes** are placed just *before* the beat (1/8 beat each) and judged leniently.
8. **Repeat unrolling**: voltas follow the pass number; after a D.C./D.S. jump repeats are not taken and the
   *last* ending is played; "To Coda" and "Fine" only act after the jump (the common engraving convention).
9. **One sheet renderer for every format.** Non-MusicXML scores (MIDI, ABC, JSON, generated drills) are converted
   to MusicXML for OpenSheetMusicDisplay with display-only quantisation (16th/triplet grid). Imported MusicXML is
   rendered as written, repeats included; performance-order events are mapped to cursor visits of each written
   measure (n-th occurrence → n-th visit, falling back to the last visit).
10. **Hands**: two MIDI tracks → by average pitch; one track → split at a user-adjustable point (default middle C),
    smoothed by hand continuity (a melody dipping to B3 stays in the right hand) and wide chords split at the
    largest gap. A single ABC voice in bass clef is the left hand; a treble melody above E3 is the right hand.
11. **Out-of-range notes warn, never fail**: the import summary offers "move the piece by octaves" (when the span
    fits) or "fold the out-of-range notes".

## Judging

12. **Wait mode is first-try graded.** A note struck with no wrong note before it at that event is *perfect*;
    otherwise it is *wrong* (recording the first wrong pitch, for coaching). Wrong notes never advance. A chord is
    complete when all notes were struck within the chord window (default 120 ms) **or are still held**, so
    beginners can find chord notes one at a time. A long note then also has to be held before the music moves
    on (47), and replaying it improves neither its pitch result nor its hold. Further wrong keys at the same moment
    only lower the score (49), and a take with nothing but wrong keys scores 0.
13. **Play-along judging is two-pass.** Live feedback uses greedy nearest-in-time matching; the final verdicts
    re-solve the whole take with a per-pitch dynamic-programming alignment (optimal, each expected note matched once),
    then pair leftovers as *wrong pitch* (nearest in time). Extra notes count half a note against accuracy, so a
    stray touch doesn't dominate the score. Each hold (47) is reported on the note its press ends up matched to.
    A key both hands share at the same beat needs one press, as in Wait and Follow me.
14. **Timing windows** (Relaxed/Standard/Strict as specified) widen in proportion at practice tempos below 100 %
    but never narrow above it; +20 ms in mic mode; extra tolerance for grace notes and arpeggiated chords. The
    match window is twice the OK window: inside it a right pitch is *early/late*, outside it *missed*.
15. **Notes the learner never reached are not judged** when a take is stopped early.
16. **Dynamics are relative.** Each note's played level relative to the learner's own median is compared with the
    written level relative to the piece's median, with the learner's spread rescaled to the written spread. A piece
    with a single marking throughout (e.g. only *mf*) isn't judged for dynamics, and neither is the computer
    keyboard (no touch sensitivity). Hairpins must actually rise or fall.
17. **A lesson is done at a score of 80** (49) on its whole piece, played to the end. Speed and mode don't matter
    here. A done lesson stays done, and so do lessons finished with 2 or 3 stars, which the score replaced.
18. **Follow-me** uses a small HMM-like search over score positions (stay / advance / skip 1–2 / jump back),
    checking a restart *first* (three matching notes in the last measures are stronger evidence than one skipped
    note) and judging timing against an exponentially smoothed local tempo with relaxed windows, so rubato is fine.
    Going back to replay a phrase keeps the first try, and the keys that gave the restart away aren't mistakes: a
    clean replay costs one hesitation. For the score's rhythm, each note is instead timed against the
    pace of the notes around it, so an exact ritardando isn't marked down (49).
19. **Loop-drill tempo ramp**: start at 60 % (or lower if the target is lower), +5 % after a clean pass (≥ 95 %, no
    misses), −5 % after two failed passes, stop at the target. The pass is evaluated ~0.2 s before the wrap (the
    scheduler must know the next tempo ahead of time), so a note in the last 0.2 s of a pass can't change the ramp.

## Microphone

20. **Honesty first.** Every mic verdict carries a confidence; below the threshold the verdict is "?" and never
    counts against the learner. A key nobody expected needs clearly more evidence than an expected one. The judge
    prefers missing a mistake to marking a correct note wrong.
21. **No attack detector decides what is a note.** Until December 2026 one did: it looked for a jump in the whole
    spectrum and only then asked which key it was. That lost most notes slid in under ringing ones. On overlapping
    lines, 652 of 676 missed notes were never seen as an attack, while of the attacks seen about 97 % were judged
    right, and lowering its thresholds let in noise. Now every key is asked on its own, about 45 times a second,
    whether it was just struck.
22. **Noise floor** uses minimum statistics over ~6 s, so it doesn't creep up while music plays continuously; the
    calibrated floor caps it. Everything below it is hidden from the detector, so a hum or a fan is silence.
23. **A small neural network hears the keys** (`mic/keymodel.ts`). For each key it looks at the bins where that
    key's partials, and those of its rivals an octave or a twelfth away, would be, now and up to a quarter second
    back. All 88 keys share the same weights, which keeps it small enough to load with the app and to run in plain
    TypeScript on the main thread. It gives two answers: struck 80 ms ago, and struck 160 ms ago, which is slower but surer.
    It is trained by `tools/mic-model` on rendered playing only (Salamander samples and synthetic tones, in random
    rooms at random distances, with voices, knocks and typing), so anyone can reproduce it and no recording of a
    person is involved. Audio still never leaves the device.
24. **One detector for free play and practice; the rules around the model decide what counts** (`mic/piano.ts`). A
    key the score expects needs little evidence, any other key a lot, and in practice only the second answer can
    call a key wrong. A key an octave or a twelfth from one just struck shares its partials and must be surer still.
    When the key below an expected one is the clearer of the two, the lower key was played. Voices are what the
    model most easily mistakes for keys, so until somebody is clearly playing, an unexpected note where voices lie
    must convince at both looks and hold its pitch, as a string does.
    **Lost sound**: a browser that can't keep up fills the microphone with 10 ms of exact silence, and later skips
    as much sound to catch up. To the model, a ringing note then looks struck again. So a strike must make at least
    two of the key's partials louder: by 2 dB, or by 6 dB for 3 s after a silence was found (`mic/gaps.ts`), because
    the skips that follow leave no trace. A key the score expects is only held to this after a silence.
25. **The app's own sound**: in mic mode the app's accompaniment is muted by default (Listen mode still plays).
    If the learner enables speaker playback, a pitch the app is sounding only counts when the score expects it from
    the learner. Metronome clicks don't sound like keys to the model, so notes on the click count (good players land
    exactly on it). One exception: near a click, a lone key from G#5 up that nobody expected is ignored, as the blip
    is a short high tone.
26. **The sound check** (three quiet seconds, then middle C five times) measures noise, tuning, transpose and
    playing level in one go. It uses attacks followed by a quarter second of steady pitch, so talking can't end up
    in the calibration. Without it the detector learns the tuning and the usual playing level from the first clear notes,
    but only up to about a third of a semitone off; beyond that the sound check is needed. What was learned is
    dropped when a calibration arrives (it would count twice) and when several clear notes in a row are far
    quieter (the keyboard was turned down). Calibrations from before the sound check keep their octave shift; their
    tuning is not used, because it could have been measured on noise, and the learner is offered the check.
27. **Basic Pitch is offline only** (free play "transcribe", lazy-loaded). Real-time judging never uses it.
    **Microphones of any sample rate are resampled to 48 kHz** first (`mic/resample.ts`), so the model always sees the
    same picture; before, the analysis windows were wrong for Bluetooth headsets at 16 or 24 kHz.

## Inputs and UI

28. **Only the selected input is judged.** Other running inputs are still recorded, which is what makes "MIDI as
    ground truth for the mic" recording possible.
29. **Computer keys play notes only when the virtual input is selected** (clicking the on-screen piano always
    works). In that mode letter shortcuts (L, H) need **Shift** because A–' are piano keys; Space, arrows and +/−
    never clash.
30. **Rhythm drills accept any key** and judge only timing.
31. **Note names fade** with per-bar mastery in *auto* mode (fully hidden at 70 % piece mastery). Mastery is an
    exponential moving average per bar, scaled by tempo (practising at 50 % counts less).
32. **Adaptive sight-reading**: the level goes up after ≥ 90 % notes and ≥ 60 % timing, down below 60 %.
33. **Difficulty (1–10)** is a weighted sum of notes per second, range (of one hand; the distance between the
    hands is not a difficulty), largest leap, chord density, accidentals,
    rhythmic variety, two-handedness and hand independence; weights are tuned on the bundled songs. The sum is then
    stretched so the easiest built-in song is 1 and the hardest is 10. That keeps the real gaps between songs, so
    a level can be empty.
34. **Accuracy is reported, not promised.** `docs/ACCURACY.md` is generated from real Salamander recordings and a
    simulated laptop-mic chain; real CT-S1 numbers will be added from labelled takes.
35. **The OpenKeys Design System is the visual source of truth** (`docs/design-system/`, rules summarised in
    `CLAUDE.md`). The app keeps its own CSS classes but every value comes from the system's tokens. Two
    extensions the system doesn't cover: a dark theme built by inverting its neutrals (ink canvas, charcoal
    stage, white text), and the left hand drawn in the soft purple accent so it stays distinct from the
    blue "play this" right hand and the green/red verdict colours.
36. **Practice gives the score the height.** With a piece open, the toolbar is one line of button groups
    (mode, hands, tempo + metronome, view) and nothing else takes room from the score. On a computer or tablet the
    toolbar's menu button opens the sidebar (48). On a phone the nav slides away and comes back from that button
    or on keyboard focus, and in landscape on a swipe down from the top. Below 1160 px wide the toolbar wraps to
    two short lines rather than hiding controls off-screen. On phones it's one line with Start, mode and hands,
    and the rest sits in an Options panel. In landscape the feedback line shares that row, a mic or MIDI message
    shows under it only until the input is ready, the Sheet view drops the on-screen keys with mic or MIDI, and
    the sheet is engraved smaller until its first system fits.
37. **Note names on the sheet are hand-coloured pills** (blue right hand, soft purple left hand, as on the
    keyboard and falling notes) in a row under each staff, so they never read as part of the black engraving
    (or its inverted dark version). Chords stack in pitch order, and the engraving reserves room for the row.
38. **Search pages are static HTML next to the app.** The app is a single client-rendered page, so the pages
    that answer searches ("Yousician alternative", "Synthesia in the browser", "learn piano free") are plain
    HTML written by `scripts/build-site.mjs` from `site/pages.mjs` after `vite build`, together with
    `sitemap.xml`. They use the same tokens and fonts, need no JavaScript, and are excluded from the service
    worker's app fallback. Claims about other apps stay general, dated and honest about what Duetkeys lacks.
39. **Notes run into the keys that play them.** The falling notes and the keyboard use the same geometry, edge to
    edge, with nothing between them; input, feedback and title sit below the keys. A phone in landscape is the
    exception: in the Both view the sheet takes the left half and the notes with their keys the right, because
    there isn't the height to stack them, and there's no status row. Notes keep a gap when a key repeats,
    black-key notes are a shade darker, and the lane of a pressed key gets a flat tint (neutral when pressed,
    green or red once judged). No glow, particles or bounce: the design system rules them out, and they compete
    with the one thing to look at. Free play is the same view in reverse: notes rise out of the keys.
40. **A take shows only what matters.** While it runs, the toolbar hides the options that can't be changed, a
    thin line shows how far along the piece is, and the count-in is shown as well as clicked.
41. **Phones show the octaves in use.** When the keyboard range would make white keys narrower than 22 px, the
    practice view shows whole octaves around the piece (or the practised hand if the piece is too wide).
42. **The library shows one version of each song**, with one difficulty: the full two-hand one, or the easy two-hand
    one when a song has no full version. It's one choice less before playing. Course lessons keep their simpler
    versions, and progress on those stays saved. Built-in songs sit under their level, closed until you open it,
    and imports have their own list above.
43. **Versus is turns over Wait and Play along, not another mode.** Players share one piano and play the whole
    piece in order with the settings chosen beforehand, which stay locked until the ranking is closed. A turn
    saves no progress and the game lives only on the practice screen.
44. **A recording becomes a piece, not a raw transcript.** Basic Pitch runs without its melodia step, which
    added many notes nobody played and froze the page for seconds after the progress reached 100 %. Overtones and
    notes still ringing are cleaned up. The tempo map follows the player beat by beat, because one steady tempo
    loses the beat on a real take. The learner sets the beats per bar (4 by default): a wrong guess is easy to miss.
45. **Imported pieces are played as imported.** The five computed levels are gone, so there's one choice less before
    playing. Lessons already cover simpler versions. Progress saved on an old level stays saved.
46. **A YouTube link works only on your own computer.** A web page can't read the audio behind a link, so the
    `npm run dev` server runs `yt-dlp` and hands the audio to the same import as a file. Downloading is against
    YouTube's terms, so the public build has none of it: the page code loads only in dev, and a test checks that no
    file in `dist` mentions it. The dev server stops when port 5173 is taken, because songs are saved per address.
47. **Long notes have to be held.** A note written as 0.4 s or longer at the practice tempo (ties as one, ending
    where either hand strikes the same key again) is checked for how long it was held, within 25 % of that length
    plus the OK timing window, both ways. The sustain pedal counts as holding. Wait stays on the note until then,
    and the first try is what counts; Wait and Follow me have no fixed clock, so *too long* means still down after
    playing something written at or after the note's end.
    Holds can take off at most 5 % of the score (49), since imported lengths are often imprecise. A note isn't *short* when the same hand
    has to play out of reach before it ends, the microphone only reports an abrupt early release (never *long*),
    and rhythm drills aren't judged for holds.
48. **Pieces and screens share one sidebar.** On a computer or tablet it replaces the top bar, so there is one
    place to choose everything. The screens stay in view at the bottom while the pieces scroll. From 1024 px it
    is docked and folds to a rail; from 600 to 1023 px it starts as the rail and opens over the page. With a
    piece open in Practice it is closed, opens over the sheet so nothing resizes, and is locked during a take
    or versus game, so neither is lost by accident. Phones keep their bar. It is an exception to the design
    system's "Sticky header only; nothing else fixed".
49. **One score from 0 to 100 for every take**, rounded down, so 100 means nothing was lost. It is the share of
    notes reached times the share of right notes (extra and repeated wrong keys count half a note each), less at most
    30 % for rhythm, 15 % for transitions, 10 % for dynamics and 5 % for holds. A weighted average was rejected: 10 %
    right notes played in time would still get about 45. A part that can't be judged takes nothing off. Rhythm is full
    inside the *good* window, dynamics from 90 % up. Transitions lose for hesitations, gaps clearly longer than written
    at the take's pace, because pieces don't say where legato is meant. **The best score** of an arrangement only takes
    the whole piece with every hand it has, played to the end at normal speed or faster, in Play along or Follow me.
    Every other take is scored too and marked as practice with the reason. Takes saved before the score don't count.
50. **Hard built-in pieces come from public-domain Mutopia Project editions.** Written from memory, long pieces risk wrong
    notes that no test catches. The notes, staves and spelling were read from the LilyPond source and written as compact
    MusicXML outside the repo, then compared note by note with Mutopia's own MIDI. A MIDI import alone would lose the
    spelling and the voices. The rating formula isn't bent to move one piece to another level. Easy versions are written by the
    project.
51. **Back closes what's open, then goes to the screen before**, and leaves the app only from Today. The installed
    app has no other way back on Android. `ui/backNavigation.ts` is the only code that touches `history`: one entry
    per screen, and going to Today unwinds them. Open panels are the Escape layers; dialogs that only their own
    buttons close join with a close that does nothing. Back during a take or versus turn drops it and leaves. The
    Navigation API and CloseWatcher were rejected: they aren't in every browser, and Playwright's Back can't test them.
52. **Every white key on the practice keyboard always shows its letter**, whatever the *Note names on the music* setting,
    the screen size or how well the piece is mastered. That setting only fades the names on the sheet and the falling notes.
53. **Songs show their words under the right hand**, below the note names, on by default. Each melody is written
    once, so it's one verse, or the chorus, in the original language. They're ABC `w:` lines, so typed and
    imported tunes get them too. Turning them off strips them from the sheet's MusicXML, because OSMD's
    `drawLyrics: false` keeps the empty space. Where words would touch, they get 25% smaller, and the sheet shrinks
    only if that isn't enough. Hyphens on or past a line's last bar line are left out.
54. **The fork is called Duetkeys.** It has moved far from Paul Joshi's OpenKeys, so its own name and address keep the
    two apart, and the app, the info pages and the README credit the original. The database, cache names, file formats
    and `.openkeys.json` files keep the old name, because renaming them would lose saved progress or reject old files.
55. **Reading a card doesn't finish a lesson.** Each card can be marked as read and back, and the course shows how many
    are. A lesson is still done only by its piece (17), so **Next** doesn't move on reading alone. A lesson is one page,
    with every card, then the exercises and the piece, so nothing is hidden behind Previous and Next.
56. **Spaced review is gone.** Trouble spots are only offered in the results of the take. Reviews saved before stay in
    the database, unused: dropping their table would delete them for good. Backups leave them out.
57. **Listen can speak a song's words**, with the browser's own voice, off by default. It speaks and doesn't sing, so
    it goes phrase by phrase, at a rate set from the room each phrase has. It's Listen only, because the microphone
    can't tell speech from the piano in a judged take. With no voice for the song's language the switch is disabled and
    says so: Portuguese words in an English voice would be worse than silence. A synthetic singer and recorded singing
    were rejected for the browser's voice.
58. **A song can have only its full score.** The library lists one version of each song, the full one when there is one
    (42), so a new full score needs no easy version: it has no old progress to keep and no lesson uses it. Moonlight is
    an exception to 50: its Mutopia edition is CC BY-SA, so we wrote our own score from an old Peters print. Tempo
    numbers, pedalling or corrections we add to an edition are credited as ours, under CC0.
