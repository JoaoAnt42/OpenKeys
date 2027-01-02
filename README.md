# Duetkeys

> Duetkeys is a fork of [OpenKeys](https://github.com/PaulJoshi/OpenKeys) by [Paul Joshi](https://github.com/PaulJoshi), who built the app.
> I'm adding my own features here, starting with a versus mode where people take turns on the same piece.
> [openkeys.live](https://openkeys.live) runs Paul's version, without the changes in this fork.

**A free, open-source piano teacher that runs entirely in your browser.** Duetkeys plays a piece with a real
grand-piano sound, listens to you play it (through the **microphone** or a **MIDI keyboard**), judges what you
played (notes, timing, held length and dynamics), and teaches with immediate, specific, encouraging feedback.

No account, no server, no tracking: **audio never leaves your device.** It installs as an app and works offline.

**Try it: [duetkeys.pages.dev](https://duetkeys.pages.dev)** · a free, open-source alternative to Yousician, Synthesia,
Simply Piano and flowkey for piano ([how it compares](https://duetkeys.pages.dev/alternatives/)).

![Duetkeys practice screen: sheet music with coloured notes, falling notes and the on-screen keyboard](public/img/practice.jpg)

## What it does

- **Practice modes**: *Listen*, *Wait* (the music waits for the right notes: the best way to learn), *Play along*
  at 25–150 % tempo, *Follow me* (no fixed tempo: Duetkeys follows you, rubato and restarts included) and
  *Loop drill* (tempo rises 5 % after each clean pass). Hands separately or together; the app can play the other hand.
- **Words out loud**: in *Listen*, your device's own voice can speak a song's words, phrase by phrase, in the song's language.
- **Versus**: people take turns on the same piece in *Wait* or *Play along*, then the app ranks them by their notes
  score. Nothing is saved.
- **One version of each song**: the library groups built-in songs into levels 1 to 10, shows your best score on each
  one, and gives each import a level too. Built-in songs open with both hands, imported pieces open as you imported
  them, and course lessons use simpler versions.
- **Feedback**: notes coloured in place on the sheet music (with ✓ ← → ✕ ○ ? shapes, never colour alone), red
  "ghost" noteheads showing what you actually played, a falling-notes view, results with a score from 0 to 100, a bar-by-bar
  heatmap, your **top trouble spots** with a one-click "Practise this" loop, and pattern-level coaching such as
  *"Your left hand is consistently about 80 ms late"* or *"F♯ was played as F four times (check the key signature)"*.
- **Honest microphone judging**: a small neural network, running on your device, hears which keys were just struck:
  single notes, chords and notes that run into each other, from the music stand or across the room. When the
  microphone isn't sure, the verdict is **"?"** and never counts against you. See [docs/ACCURACY.md](docs/ACCURACY.md) for measured numbers.
- **Learning path**: a 7-lesson course (keyboard geography → five-finger position → reading → hands together →
  scales → triads → repertoire) with cards you can mark as read, generated drills (scales and arpeggios in any key
  with standard fingering, chord progressions, adaptive sight-reading, rhythm, ear training, a note-reading game),
  daily goal and streak, and per-bar mastery.
- **Your music**: import **MusicXML / MXL** (e.g. exported from MuseScore), **MIDI**, **ABC** and `.openkeys.json`
  by drag-and-drop. Repeats, voltas and D.C./D.S. are unrolled for judging while the sheet keeps its written layout.
  Write your own exercises in the built-in **ABC script editor**.
  Import a recording too (MP3, WAV and other audio your browser can read, up to 15 minutes): **Basic Pitch** works
  out the notes on your device and it becomes a piece you can practise.
  With `npm run dev` on your own computer you can also paste a YouTube link in the library. It needs
  [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) installed. It isn't in the public build, because downloading is
  against YouTube's terms. Songs stay on your device.
- **53 built-in pieces** (public-domain compositions, mostly arranged by the project): Ode to Joy, Für Elise
  and Gymnopédie No. 1 (both complete, Gymnopédie with fingering), Bach's Prelude in C, Minuet in G, Canon in D, Greensleeves,
  Moonlight Sonata, Clair de Lune and more.
- **Free play** with a live piano roll; record a take and transcribe it, chords included, with Spotify's
  **Basic Pitch** running locally; save it as a score or download MIDI.

## Quick start

```sh
npm install
npm run dev        # http://localhost:5173 (first copies the piano samples and Basic Pitch model into public/)
npm run build      # static site in dist/ (deployed on Cloudflare Pages; any static host works)
npm test           # unit + quick accuracy guards (Vitest)
npm run e2e        # Playwright end-to-end tests (fake microphone, MIDI-free paths)
npm run accuracy   # full detector accuracy suite; rewrites docs/ACCURACY.md (needs ffmpeg)
```

`npm run dev` always uses port 5173 and stops if it's taken, because songs are saved per address.

Microphone and Web MIDI need a **secure context**: `https://` or `http://localhost`.
Cloudflare Pages is connected to the GitHub repo and builds `main` with `npm run build`, output folder `dist`, Node 22.
To serve from a sub-path instead of the domain root, build with `BASE=/<path>/ npm run build`.

## Browser support

| Browser | Microphone | MIDI keyboard |
| --- | --- | --- |
| Chrome / Edge (desktop, Android) | ✓ | ✓ (reference target) |
| Firefox | ✓ | ✓ after the site-permission prompt |
| Safari (macOS, iOS) | ✓ | ✗ Web MIDI isn't available; Duetkeys says so and offers the microphone |

## Hardware guide

Duetkeys was designed around the **Casio CT-S1** (61 keys, touch-sensitive, built-in speakers) but works with any
keyboard or acoustic piano.

### Microphone (no cable)

1. Put the laptop or tablet on the music stand, or a USB microphone 30–60 cm from the keyboard's speakers.
2. Choose **Settings → Input → Microphone** and allow the microphone. The **sound check** (15 seconds: stay quiet,
   then play middle C five times) sets Duetkeys to your room and keyboard. The **setup wizard** adds timing (play
   along with 8 clicks), range (lowest and highest key) and soft/medium/loud.
3. Turn off your keyboard's **transpose** and **octave shift**, or let the sound check measure them.
4. Keep app playback in **headphones** in mic mode. By default Duetkeys mutes its own accompaniment so the
   microphone only hears you; the metronome click is not mistaken for a note.

**Most accurate without MIDI:** a cable from the keyboard's **headphone/line out** into an audio interface or
line input, then choose the *Line-in* preset. No room noise, no speaker colouring.

### MIDI over USB (exact)

The CT-S1 has a **USB Type-B "to host"** port. A standard USB-A-to-B (or USB-C-to-B) cable is all you need:
it appears as a class-compliant MIDI device with no driver.

1. Connect the cable and switch the keyboard on.
2. **Settings → Input → MIDI keyboard → Connect MIDI keyboard** and allow access.
3. Optional: run the wizard's timing and soft/loud steps to calibrate your velocity curve.
4. Optional: *send demos to the keyboard* plays Duetkeys' accompaniment through the CT-S1's own speakers (turn the
   app volume down, or set the keyboard's *Local Control* off, to avoid doubled notes).

With MIDI, notes, timing, velocity and the sustain pedal are exact. Bluetooth MIDI works if your operating
system exposes it as a normal MIDI port (e.g. a paired BLE-MIDI adapter).

### Building a test set from your own keyboard

Open the dev panel (`?debug`), connect the USB cable **and** enable the microphone, then press **Record
labelled take**: the MIDI stream becomes ground truth for the microphone recording. **Evaluate** scores the
detector on it; **Download** saves a WAV + JSON fixture.

## How it works (in one paragraph)

Every input (microphone, MIDI, computer keys) becomes the same stream of `NoteEvent`s on one clock, the
AudioContext's. The microphone is analysed in an **AudioWorklet** (a multi-resolution log-frequency spectrum); a
small neural network trained by this project ([tools/mic-model](tools/mic-model)) then hears which keys were struck. A follower per practice mode turns events into verdicts;
play-along takes are re-solved as an assignment problem at the end so live guesses never distort the result.
Scores are always in beats; tempo maps convert to seconds. Everything in `src/core` is plain TypeScript with no
DOM, unit-tested with synthetic event streams and rendered audio. Design decisions are in
[docs/DECISIONS.md](docs/DECISIONS.md).

```
src/core/      score import, playback, input (mic, MIDI, virtual), calibration, follow, judge, progress, learn
src/worklets/  the real-time analysis AudioWorklet
src/ui/        React screens, sheet (OpenSheetMusicDisplay) and falling-notes views, dev panel
tests/         Vitest unit, follower and accuracy tests;   e2e/  Playwright
```

## Status and known limitations

- All eight milestones of the plan are implemented. The core is covered by unit tests (importers, tempo maths,
  repeat unrolling, matcher, followers, scoring, calibration, drills, progress) and Playwright tests (fake
  microphone, mocked Web MIDI, wait/play-along grading, lessons 1–3, offline reload).
- **Microphone accuracy is measured on real piano recordings played through simulated rooms and microphones, not yet
  on labelled recordings of a real keyboard in a real room.** See [docs/ACCURACY.md](docs/ACCURACY.md); real-instrument numbers will be added from
  labelled takes (dev panel → Takes).
- Automated browser tests run in Chromium. Firefox (mic + MIDI) and Safari (mic only) need a manual smoke test
  per release.
- Follow-me mode tracks one position at a time; very free interpretations or skipping whole sections can confuse it
  (press Stop and start again from the bar you want).

## Licence and credits

Duetkeys is released under the [MIT licence](LICENSE). The piano is the **Salamander Grand Piano** by Alexander
Holm (CC-BY 3.0). Full credits for samples and libraries: [CREDITS.md](CREDITS.md).
Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).
