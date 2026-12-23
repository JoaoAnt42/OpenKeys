import type { AnalysisFrame } from '../input/mic/frames';
import { PEAK_COUNT, PEAK_FIELDS } from '../input/mic/spectrum';
import { freqToMidi, median, quantile } from '../music';

/** One key heard during the sound check. */
export interface Strike {
  /** Pitch heard (fractional MIDI, A4 = 440). */
  midi: number;
  /** Peak level (dBFS) and level above the room (dB). */
  levelDb: number;
  snrDb: number;
}

const LISTEN_FROM = 0.06;
const LISTEN_TO = 0.32;

/**
 * Picks out single struck keys in microphone frames without knowing the instrument's tuning,
 * transpose or loudness yet: an attack followed by a quarter second of clear, unmoving pitch.
 * Talking and knocking fail that, so they never end up in the calibration.
 */
export class StrikeListener {
  private open: { time: number; midi: number[]; fine: number[]; frames: number; level: number; floor: number } | null = null;

  push(f: AnalysisFrame): Strike | null {
    let done: Strike | null = null;
    const o = this.open;
    if (o) {
      const t = f.time - o.time;
      if (t < 0.12) o.level = Math.max(o.level, f.levelDb);
      if (t >= LISTEN_FROM && t < LISTEN_TO) {
        o.frames++;
        if (f.f0 > 0 && f.clarity >= 0.8) {
          o.midi.push(freqToMidi(f.f0));
          const peak = fundamental(f);
          if (peak > 0) o.fine.push(freqToMidi(peak));
        }
      }
      if (t >= LISTEN_TO || (f.onset && t > 0.2)) {
        done = this.close();
        this.open = null;
      }
    }
    if (f.onset && !this.open && f.levelDb - f.floorDb > 10) this.open = { time: f.onsetTime, midi: [], fine: [], frames: 0, level: f.levelDb, floor: f.floorDb };
    return done;
  }

  private close(): Strike | null {
    const { midi, fine, frames, level, floor } = this.open!;
    if (midi.length < 8 || midi.length < frames * 0.7) return null;
    if (quantile(midi, 0.9) - quantile(midi, 0.1) > 0.25) return null;
    return { midi: median(fine.length >= 8 ? fine : midi), levelDb: level, snrDb: level - floor };
  }
}

/**
 * The spectral peak of the fundamental (Hz, 0 = none). A string's overtones are slightly sharp,
 * which pulls the period-based pitch up by several cents; its fundamental is not affected.
 */
function fundamental(f: AnalysisFrame): number {
  for (let i = 0; f.peaks && i < PEAK_COUNT; i++) {
    const hz = f.peaks[i * PEAK_FIELDS];
    if (hz > 0 && Math.abs(1200 * Math.log2(hz / f.f0)) < 40) return hz;
  }
  return 0;
}

export interface SoundResult {
  /** Enough strikes agreed on one pitch. */
  ok: boolean;
  /** Offset from A4 = 440 (cents, -50..50). */
  tuningCents: number;
  /** Whole semitones between the key pressed and the pitch heard. */
  shiftSemitones: number;
  levelDb: number;
  snrDb: number;
}

/** Strikes that must agree before the check is finished. */
export const STRIKES_NEEDED = 5;

/** What several strikes of one known key say about the instrument. Strays are left out. */
export function computeSound(strikes: readonly Strike[], key = 60): SoundResult {
  const none = { ok: false, tuningCents: 0, shiftSemitones: 0, levelDb: -100, snrDb: 0 };
  if (!strikes.length) return none;
  // The pitch most strikes share, in case a stray sound got in.
  let same: Strike[] = [];
  for (const s of strikes) {
    const near = strikes.filter((x) => Math.abs(x.midi - s.midi) < 0.2);
    if (near.length > same.length) same = near;
  }
  if (same.length < STRIKES_NEEDED - 1) return none;
  const dev = median(same.map((s) => s.midi)) - key;
  const shiftSemitones = Math.round(dev);
  return {
    ok: true,
    tuningCents: Math.round((dev - shiftSemitones) * 100),
    shiftSemitones,
    levelDb: median(same.map((s) => s.levelDb)),
    snrDb: median(same.map((s) => s.snrDb)),
  };
}
