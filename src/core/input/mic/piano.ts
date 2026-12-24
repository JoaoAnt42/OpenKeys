import type { NoteEvent } from '../../types';
import { clamp, median } from '../../music';
import { ANALYSIS_RATE } from './analyzer';
import { FAST_BINS, type AnalysisFrame } from './frames';
import { KeyModel, MODEL_HISTORY, MODEL_KEYS, MODEL_LOWEST, unpackModel, type ModelData } from './keymodel';
import { KEY_MODEL } from './keymodel.weights';
import { NoiseFloor, modelRow } from './rows';
import { LOG_BIN_COUNT, LOG_BINS_PER_SEMITONE, PEAK_COUNT, PEAK_FIELDS, freqToLogBin } from './spectrum';

export interface PianoDetectorOptions {
  /** Instrument tuning: frequency of A4 (from the sound check). */
  a4: number;
  /** Semitones added to the pitch heard to get the key pressed (transpose, octave shift). */
  shift: number;
  /** Seconds between a key press and its sound reaching the analyzer (subtracted from times). */
  latency: number;
  /** Evidence an expected key needs (0-1, 0.45 = normal; lower hears more, higher makes fewer mistakes). */
  presenceThreshold: number;
  /** The same for keys nobody expects (0.5 = normal). */
  wrongNoteThreshold: number;
  /** Noise gate: level above the room (dB) a note needs (0 = off, the model copes with a noisy room). */
  minSnrDb: number;
  /** Quietest level (dBFS) of a note, from the sound check; null = learn it. */
  minNoteDb: number | null;
  /** Level above the floor (dB) mapped to velocity: [soft, loud] -> [0.3, 0.85]. */
  dynamics: { softSnrDb: number; loudSnrDb: number };
  /** Keys on the instrument. */
  range: { low: number; high: number };
  /** Notes the score expects around a (latency-corrected) time, and their beat: same beat = same chord. Null = free play. */
  expected: ((time: number) => { midi: number; beat?: number }[]) | null;
  /** True if the app's metronome clicks near this (latency-corrected) time. */
  clickNear?: (time: number) => boolean;
  /** Keys the app itself is sounding at this (latency-corrected) time. */
  appSounding?: (time: number) => number[];
}

export const DEFAULT_PIANO_OPTIONS: PianoDetectorOptions = {
  a4: 440,
  shift: 0,
  latency: 0,
  presenceThreshold: 0.45,
  wrongNoteThreshold: 0.5,
  minSnrDb: 0,
  minNoteDb: null,
  dynamics: { softSnrDb: 18, loudSnrDb: 45 },
  range: { low: 21, high: 108 },
  expected: null,
};

/** What the detector made of one key, for the dev panel. */
export interface PianoEvidence {
  midi: number;
  presence: number;
  expected: boolean;
  reported: boolean;
}

interface Active {
  heard: number;
  cents: number;
  confidence: number;
  onTime: number;
  peakDb: number;
  /** Short-window bins of its strongest partials. */
  bins: number[];
  levels: { t: number; db: number }[];
}

/** The model's first and second answer: about how long after the hammer each is given (s). */
const LOOKS = [0.08, 0.16] as const;
/** Probability needed at each look. */
const NEEDED = {
  /** Free play: every key counts the same. */
  free: [0.9, 0.7],
  /** Practice: a key the score expects now; more until a clear note was heard, so that a clap doesn't pass. */
  expected: [0.1, 0.05],
  expectedFirst: [0.3, 0.2],
  /** Practice: any other key. Calling a right note wrong is the worst mistake, so only the second look counts. */
  other: [2, 0.9],
} as const;
/** An octave, a twelfth... above or below another key struck with it: their partials coincide, so be surer. */
const RELATED = new Set([-19, -12, 7, 12, 19, 24, 28, 31]);
const NEEDED_RELATED = 0.98;
/** Needed for an expected key when a key an octave or a twelfth below it is even clearer. */
const NEEDED_ABOVE = 0.6;
/**
 * Where voices are most often mistaken for keys: their pitch in the bass, an "s" at the top. Until it
 * is clear that somebody is playing, an unexpected key there must convince at both looks and hold its pitch.
 */
const VOICE_LIKE = (heard: number) => heard < 56 || heard >= 82;
const STRICT = { looks: [0.3, 0.9], wander: 70 } as const;
/** Somebody is playing: this many clear notes in this time (s). */
const PLAYING = { notes: 3, within: 4 } as const;
/** After a clear note, the learner is at the keyboard for this long (s). */
const PRESENT = 10;
/**
 * An expected key this far above another expected one that was struck with it is hidden among its partials.
 * Keys left out still score lower than these, mostly; when in doubt the learner is believed.
 */
const NEEDED_HIDDEN: [semitones: number, p: number][] = [[12, 0.003], [19, 0.004], [24, 0.01]];
/** Needed for the rest of an expected chord, once one of its keys was heard. */
const NEEDED_CHORD = 0.03;
/**
 * A strike makes at least two of a key's partials this much louder (dB). When a busy computer loses sound, ringing
 * keys and their neighbours seem struck, but come back as loud as they were. Browsers fill some losses with silence
 * and leave no trace of others, so for a while (s) after a silence more is asked.
 */
const LOUDER = { always: 2, afterGap: 6, while: 3 } as const;
/** A gap this close to a strike (s) is left out when its loudness is compared. */
const GAP_NEAR = 0.04;
/** The same key can't be struck again sooner than this (s). */
const SAME_STRIKE = 0.085;
/** Quietest unexpected note relative to the learner's recent notes (dB). */
const LEVEL_SPAN = 34;
/** Expected notes may be this much quieter than the calibrated minimum (the learner moved away). */
const EXPECTED_SLACK = 14;
const INHARMONICITY = 0.0003;
/** Learning the tuning: the range it is read in (Hz), partials needed, how well they must agree (0-1) and their height above the noise (dB). */
const TUNING = { from: 200, to: 1200, enough: 60, agree: 0.6, clear: 25 } as const;
/** The model runs on every n-th spectrum (n x 11 ms). */
const STRIDE = 2;
/** Seconds between short spectra. */
const HOP = 256 / ANALYSIS_RATE;
/** A strike raises at least this many bins by this much (half decibels). */
const RISE = 8;
const RISING_BINS = 3;

/** A key the model says was struck. */
interface Found {
  heard: number;
  p: number;
  /** The score expects it, on this beat. */
  expected: boolean;
  beat?: number;
  look: number;
}

let builtIn: ModelData | null = null;

/** Moves a probability the way its slider was moved from its normal position. */
function adjust(need: number, setting: number, normal: number): number {
  if (setting === normal || need >= 1) return need;
  const logit = (p: number) => Math.log(p / (1 - p));
  return 1 / (1 + Math.exp(-(logit(need) + 2 * (logit(clamp(setting, 0.02, 0.98)) - logit(normal)))));
}

/** The strongest spectral peak within `reach` cents of a frequency. */
function nearest(peaks: Float32Array, f: number, reach: number): { cents: number; db: number } | null {
  let best: { cents: number; db: number } | null = null;
  for (let i = 0; i < PEAK_COUNT; i++) {
    const g = peaks[i * PEAK_FIELDS];
    if (g <= 0) continue;
    const cents = 1200 * Math.log2(g / f);
    const db = peaks[i * PEAK_FIELDS + 1];
    if (Math.abs(cents) < reach && (!best || db > best.db)) best = { cents, db };
  }
  return best;
}

/**
 * Hears piano keys in microphone audio. A small neural network (`keymodel.ts`) looks at every
 * spectrum frame and gives, for each of the 88 keys, the probability that it was just struck: no
 * separate attack detection comes first, so a note that slides in under a ringing one is not lost.
 * This class decides what counts: keys the score expects need little evidence, others a lot.
 */
export class PianoDetector {
  opts: PianoDetectorOptions;
  /** Latest decisions, for the dev panel. */
  debug: PianoEvidence[] = [];
  /** Level above the floor (dB) of the last reported note: raw input for dynamics calibration. */
  lastOnsetSnrDb = 0;
  /** Clear notes in a row dropped for being far below the calibrated playing level. */
  tooQuiet = 0;
  private readonly model: KeyModel;
  /** Recent spectra with the noise floor at the time, and what the model sees of them. */
  private levels: { db: Float32Array; floor: Float32Array }[] = [];
  private rows: Float32Array[] = [];
  private frame = 0;
  private fast: { time: number; db: Float32Array; level: number }[] = [];
  /** When each key was last struck, and the height of the evidence it was judged on (0 = ready for the next strike). */
  private readonly struck = new Float64Array(MODEL_KEYS).fill(-Infinity);
  private readonly up = [new Float32Array(MODEL_KEYS), new Float32Array(MODEL_KEYS)];
  /** When each key was last struck as the score expected it, and for which beat: it has left the score's list by then. */
  private readonly credited = Array.from({ length: MODEL_KEYS }, (): { time: number; beat?: number } => ({ time: -Infinity }));
  private active: Active[] = [];
  /** Highest first answer for each key lately, and when. */
  private readonly first = Array.from({ length: MODEL_KEYS }, () => ({ p: 0, time: -Infinity }));
  /** Spectral peaks of the last fifth of a second. */
  private peaks: { time: number; peaks: Float32Array }[] = [];
  /** When clear notes were heard lately, and the last one. */
  private clear: number[] = [];
  private lastClear = -Infinity;
  /** When sound was lost lately. */
  private gaps: number[] = [];
  /** Clear notes in a row below the learned playing level. */
  private belowLearned = 0;
  /** Levels of recent notes (dBFS). */
  private noteLevels: number[] = [];
  /** Tuning offset (cents, on top of `a4`) learned from the sound. */
  private tuneCents = 0;
  /** Where strong partials lie between two keys, as a running sum of unit vectors (100 cents = one turn). */
  private offTune = { x: 0, y: 0, weight: 0 };
  private readonly floor = new NoiseFloor();
  private readonly hz: number;

  constructor(opts: Partial<PianoDetectorOptions> = {}, model?: ModelData) {
    this.opts = { ...DEFAULT_PIANO_OPTIONS, ...opts };
    this.hz = ANALYSIS_RATE / 1024;
    this.model = new KeyModel(model ?? (builtIn ??= unpackModel(KEY_MODEL)));
  }

  reset(): void {
    this.levels = [];
    this.rows = [];
    this.fast = [];
    this.struck.fill(-Infinity);
    this.credited.forEach((c) => (c.time = -Infinity));
    this.up.forEach((u) => u.fill(0));
    this.active = [];
    this.first.forEach((x) => (x.time = -Infinity));
    this.peaks = [];
    this.clear = [];
    this.lastClear = -Infinity;
    this.gaps = [];
    this.noteLevels = [];
    this.belowLearned = 0;
    this.tooQuiet = 0;
    this.offTune = { x: 0, y: 0, weight: 0 };
    this.tuneCents = 0;
  }

  /** The key heard most recently that is still sounding (for the input meter). */
  get sounding(): { midi: number; cents: number; confidence: number } | null {
    const a = this.active[this.active.length - 1];
    return a ? { midi: a.heard - this.opts.shift, cents: a.cents, confidence: a.confidence } : null;
  }

  /** Changes options while listening. */
  configure(p: Partial<PianoDetectorOptions>): void {
    const { a4, shift } = this.opts;
    Object.assign(this.opts, p);
    // What was learned is relative to the old tuning: keeping it would correct the tuning twice.
    if (this.opts.a4 !== a4 || this.opts.shift !== shift) {
      this.tuneCents = 0;
      this.offTune = { x: 0, y: 0, weight: 0 };
      this.rows = this.levels.map((x) => this.rowOf(x));
    }
  }

  velocityFor(snrDb: number): number {
    const { softSnrDb, loudSnrDb } = this.opts.dynamics;
    return clamp(0.3 + ((snrDb - softSnrDb) / Math.max(1, loudSnrDb - softSnrDb)) * 0.55, 0.05, 1);
  }

  push(f: AnalysisFrame): NoteEvent[] {
    if (f.fast) {
      this.fast.push({ time: f.time, db: f.fast, level: f.levelDb });
      while (this.fast[0].time < f.time - 0.3) this.fast.shift();
    }
    if (f.gapTime) this.gaps.push(f.gapTime);
    while (this.gaps.length && this.gaps[0] < f.time - LOUDER.while) this.gaps.shift();
    const out = f.spectrum ? this.listen(f, f.spectrum) : [];
    out.push(...this.releases(f));
    return out;
  }

  // ---- decision ------------------------------------------------------------------------------

  private listen(f: AnalysisFrame, spectrum: Float32Array): NoteEvent[] {
    const o = this.opts;
    this.floor.update(spectrum);
    this.levels.push({ db: spectrum, floor: this.floor.levels.slice() });
    if (this.levels.length > MODEL_HISTORY) this.levels.shift();
    this.rows.push(this.rowOf(this.levels[this.levels.length - 1]));
    if (this.rows.length > MODEL_HISTORY) this.rows.shift();
    if (f.peaks) this.peaks.push({ time: f.time, peaks: f.peaks });
    while (this.peaks.length && this.peaks[0].time < f.time - 0.14) this.peaks.shift();
    // Every second frame is enough (a strike shows for several), and nothing new means nothing to ask.
    if (++this.frame % STRIDE || !this.rising()) return [];
    if (f.peaks) this.learnTuning(f.peaks);
    const p = this.model.run((back) => this.rows[Math.max(0, this.rows.length - 1 - back)]);
    const now = f.time - LOOKS[0] - o.latency;
    const expected = o.expected ? this.due(o.expected(now)) : null;
    this.clear = this.clear.filter((t) => t > f.time - PLAYING.within);
    const playing = this.clear.length >= PLAYING.notes;
    const present = f.time - this.lastClear < PRESENT;
    const found: Found[] = [];
    for (let k = 0; k < MODEL_KEYS; k++) {
      const heard = k + MODEL_LOWEST;
      const wanted = expected?.has(heard) ?? false;
      const strict = !wanted && !playing && VOICE_LIKE(heard);
      const first = this.first[k];
      if (p[k * 2] >= first.p || f.time - first.time > 0.15) Object.assign(first, { p: p[k * 2], time: f.time });
      for (let look = 0; look < LOOKS.length; look++) {
        const q = p[k * 2 + look];
        const base = (expected ? (wanted ? NEEDED[present ? 'expected' : 'expectedFirst'] : NEEDED.other) : NEEDED.free)[look];
        let need = wanted ? adjust(base, o.presenceThreshold, DEFAULT_PIANO_OPTIONS.presenceThreshold) : adjust(base, o.wrongNoteThreshold, DEFAULT_PIANO_OPTIONS.wrongNoteThreshold);
        if (strict) need = look ? Math.max(need, STRICT.looks[1]) : 2;
        if (wanted) {
          const chord = this.chordOf(expected!, expected!.get(heard), f.time);
          if (this.playedLower(k, look, p, chord.keys)) need = Math.max(need, NEEDED_ABOVE);
          else need = Math.min(need, chord.begun ? NEEDED_CHORD : 1, this.hidden(k, p, chord.keys, f.time));
        }
        const up = this.up[look];
        // Evidence that has fallen to half its height is over: the next rise is a new strike.
        if (q < need * 0.6 || q < up[k] * 0.5) up[k] = 0;
        if (q < need) continue;
        if (up[k]) {
          up[k] = Math.max(up[k], q);
          continue;
        }
        if (!wanted && (heard - o.shift < o.range.low || heard - o.shift > o.range.high)) continue;
        if (f.time - LOOKS[look] - this.struck[k] >= SAME_STRIKE && !wanted && q < NEEDED_RELATED && this.related(k, p, q, f.time)) continue;
        if (strict && (first.p < STRICT.looks[0] || this.wander(heard) > STRICT.wander)) continue;
        up[k] = q;
        found.push({ heard, p: q, expected: wanted, beat: expected?.get(heard), look });
      }
    }
    // Keys the score expects come first: the rest of a chord is judged once they are counted.
    found.sort((a, b) => Number(b.expected) - Number(a.expected) || b.p - a.p);
    const out: NoteEvent[] = [];
    for (const n of found) {
      const e = this.report(n, f);
      if (e) out.push(...e);
    }
    return out;
  }

  /** Did any partial get louder lately? Skips the model in silence and while notes only ring. */
  private rising(): boolean {
    const n = this.rows.length;
    let count = 0;
    for (let b = 0; b < LOG_BIN_COUNT; b++) {
      let low = Infinity;
      for (let i = 0; i < n; i++) {
        const v = this.rows[i][b];
        if (v < low) low = v;
        else if (v - low > RISE) {
          if (++count >= RISING_BINS) return true;
          break;
        }
      }
    }
    return false;
  }

  /** Expected keys and their beat; a key due more than once counts for its first beat. */
  private due(notes: { midi: number; beat?: number }[]): Map<number, number | undefined> {
    const keys = new Map<number, number | undefined>();
    for (const { midi, beat } of notes) {
      const heard = midi + this.opts.shift;
      const known = keys.get(heard);
      if (!keys.has(heard) || (known !== undefined && beat !== undefined && beat < known)) keys.set(heard, beat);
    }
    return keys;
  }

  /** All keys of the expected chord on a beat, with those just credited, and whether any of them was. */
  private chordOf(expected: Map<number, number | undefined>, beat: number | undefined, time: number): { keys: Set<number>; begun: boolean } {
    const keys = new Set<number>();
    for (const [heard, b] of expected) if (b === beat) keys.add(heard);
    let begun = false;
    this.credited.forEach((c, k) => {
      if (c.beat !== beat || time - c.time > 0.25) return;
      keys.add(k + MODEL_LOWEST);
      begun = true;
    });
    return { keys, begun };
  }

  /**
   * A key contains the partials of the keys an octave and a twelfth above it. Is it clearer that one
   * of those lower keys was played than the expected one?
   */
  private playedLower(k: number, look: number, p: Float32Array, chord: Set<number>): boolean {
    return [12, 19].some((d) => k >= d && !chord.has(k - d + MODEL_LOWEST) && p[(k - d) * 2 + look] > Math.max(0.3, p[k * 2 + look]));
  }

  /** The evidence needed for an expected key when another expected key below it, struck just now, hides it. */
  private hidden(k: number, p: Float32Array, chord: Set<number>, time: number): number {
    let need = 1;
    for (const [d, q] of NEEDED_HIDDEN) {
      const m = k - d;
      if (m < 0 || !chord.has(m + MODEL_LOWEST)) continue;
      if (time - this.struck[m] < 0.25 || Math.max(p[m * 2], p[m * 2 + 1]) > 0.5) need = Math.min(need, q);
    }
    return need;
  }

  /** Is another key, whose partials are also this key's, just as likely or just struck? */
  private related(k: number, p: Float32Array, q: number, time: number): boolean {
    for (const d of RELATED) {
      const m = k - d;
      if (m < 0 || m >= MODEL_KEYS) continue;
      if (time - this.struck[m] < 0.25 || Math.max(p[m * 2], p[m * 2 + 1]) > Math.min(q, 0.5)) return true;
    }
    return false;
  }

  private report(n: Found, f: AnalysisFrame): NoteEvent[] | null {
    const o = this.opts;
    const k = n.heard - MODEL_LOWEST;
    const bins = this.trackBins(n.heard);
    const time = this.attackTime(bins, f.time - LOOKS[n.look]);
    // Already reported at the first look.
    if (time - this.struck[k] < SAME_STRIKE || f.time - LOOKS[n.look] - this.struck[k] < SAME_STRIKE) return null;
    // A key the score expects is trusted unless sound was lost: playing it again is the bigger nuisance.
    if ((!n.expected || this.gaps.length) && !this.louder(n.heard, time)) return null;
    const judged = time - o.latency;
    const key = n.heard - o.shift;
    if (!n.expected) {
      // The metronome's blip is a short high tone: near one, a lone top-octave key is not believed.
      if (n.heard >= 80 && o.clickNear?.(judged)) return null;
      // The app's own playback is not the learner.
      if (o.appSounding?.(judged).includes(key)) return null;
    }
    const level = Math.max(f.levelDb, ...this.fast.filter((x) => x.time >= time && x.time <= time + 0.06).map((x) => x.level));
    const snr = level - f.floorDb;
    if (snr < o.minSnrDb || !this.loudEnough(level, n.expected)) return null;
    this.struck[k] = time;
    if (n.expected) this.credited[k] = { time, beat: n.beat };
    if (n.p >= 0.9) this.clear.push((this.lastClear = f.time));
    this.lastOnsetSnrDb = snr;
    const cents = f.peaks ? this.deviation(n.heard, f.peaks) : null;
    const out: NoteEvent[] = [];
    const was = this.active.findIndex((a) => a.heard === n.heard);
    if (was >= 0) out.push(this.noteOff(this.active.splice(was, 1)[0], time, false));
    const confidence = Math.round((0.6 + 0.4 * n.p) * 1000) / 1000;
    const shown = Math.round(cents ?? 0);
    out.push({ kind: 'noteOn', midi: key, time: judged, velocity: this.velocityFor(snr), confidence, source: 'mic', cents: shown });
    this.active.push({ heard: n.heard, cents: shown, confidence, onTime: time, peakDb: this.levelOf(bins), bins, levels: [] });
    this.debug = [...this.debug.slice(-7), { midi: key, presence: n.p, expected: n.expected, reported: true }];
    return out;
  }

  /** Did a key's partials get louder when it seemed to be struck? */
  private louder(heard: number, time: number): boolean {
    const near = this.gaps.filter((t) => Math.abs(t - time) < GAP_NEAR);
    const start = Math.min(time, ...near.map((t) => t - HOP));
    const end = Math.max(time, ...near);
    const before = this.fast.filter((x) => x.time <= start && x.time > start - 0.012);
    const after = this.fast.filter((x) => x.time > end + 0.021 && x.time < end + 0.06);
    if (!before.length || !after.length) return true;
    const rises: number[] = [];
    for (let i = 1; i <= 10; i++) {
      const bin = Math.round(this.partial(heard, i) / this.hz);
      if (bin >= FAST_BINS) break;
      const loudest = (frames: { db: Float32Array }[]) => Math.max(...frames.map((x) => x.db[bin]));
      rises.push(loudest(after) - loudest(before));
    }
    rises.sort((x, y) => y - x);
    // The top keys have only two or three partials in reach, and all but the first are faint.
    return (rises[rises.length < 4 ? 0 : 1] ?? Infinity) >= (this.gaps.length ? LOUDER.afterGap : LOUDER.always);
  }

  /** Is a note loud enough to be the instrument, and not a piano in another room or on TV? */
  private loudEnough(level: number, expected: boolean): boolean {
    if (level < (this.opts.minNoteDb ?? -Infinity) - (expected ? EXPECTED_SLACK : 0)) {
      this.tooQuiet++;
      return false;
    }
    this.tooQuiet = 0;
    const usual = this.noteLevels.length >= 4 ? median(this.noteLevels) : -Infinity;
    if (!expected && level < usual - LEVEL_SPAN) {
      // Several clear notes and none at the old level: the keyboard was turned down. Learn again.
      if (++this.belowLearned < 3) return false;
      this.noteLevels = [];
    }
    this.belowLearned = 0;
    this.noteLevels.push(level);
    if (this.noteLevels.length > 12) this.noteLevels.shift();
    return true;
  }

  // ---- tuning --------------------------------------------------------------------------------

  private partial(heard: number, k: number): number {
    const B = INHARMONICITY * Math.pow(2, (heard - 60) / 12);
    return this.opts.a4 * Math.pow(2, (heard - 69) / 12 + this.tuneCents / 1200) * k * Math.sqrt(1 + B * k * k);
  }

  /** Mean distance (cents) of a key's strongest partials from where they should be; null = none found. */
  private deviation(heard: number, peaks: Float32Array): number | null {
    let sum = 0;
    let weight = 0;
    for (let k = 1; k <= 4; k++) {
      const f = this.partial(heard, k);
      if (f < 180) continue;
      const peak = nearest(peaks, f, 45);
      if (!peak) continue;
      const w = Math.pow(10, peak.db / 40) / k;
      sum += w * peak.cents;
      weight += w;
    }
    return weight > 0 ? sum / weight : null;
  }

  /** How far (cents) a key's partials moved since they were struck: strings hold their pitch, voices don't. */
  private wander(heard: number): number {
    const ranges: number[] = [];
    for (let k = 1; k <= 6; k++) {
      const f = this.partial(heard, k);
      let low = Infinity;
      let high = -Infinity;
      let seen = 0;
      for (const { peaks } of this.peaks) {
        const d = nearest(peaks, f, 70)?.cents;
        if (d === undefined) continue;
        seen++;
        low = Math.min(low, d);
        high = Math.max(high, d);
      }
      if (seen >= 4) ranges.push(high - low);
    }
    return ranges.length ? median(ranges) : Infinity;
  }

  /**
   * Follows an instrument that is not at A = 440. All its strings miss the keys' pitches by the same amount;
   * a voice, or a hum, is anywhere. Read from the sound itself, because halfway between two keys no note is heard.
   */
  private learnTuning(peaks: Float32Array): void {
    let top = -Infinity;
    for (let i = 0; i < PEAK_COUNT; i++) if (peaks[i * PEAK_FIELDS] > 0) top = Math.max(top, peaks[i * PEAK_FIELDS + 1]);
    const t = this.offTune;
    for (let i = 0; i < PEAK_COUNT; i++) {
      const g = peaks[i * PEAK_FIELDS];
      const db = peaks[i * PEAK_FIELDS + 1];
      if (g < TUNING.from || g > TUNING.to || db < top - 15 || db < this.floor.levels[Math.round(freqToLogBin(g))] + TUNING.clear) continue;
      const turn = 12 * Math.log2(g / this.opts.a4) * 2 * Math.PI;
      t.x += Math.cos(turn);
      t.y += Math.sin(turn);
      t.weight++;
    }
    if (t.weight < TUNING.enough) return;
    const cents = (Math.atan2(t.y, t.x) / (2 * Math.PI)) * 100;
    if (Math.hypot(t.x, t.y) / t.weight > TUNING.agree && Math.abs(cents - this.tuneCents) > 5) {
      this.tuneCents = cents;
      this.rows = this.levels.map((x) => this.rowOf(x));
    }
    // Forget slowly.
    if (t.weight > TUNING.enough * 3) for (const k of ['x', 'y', 'weight'] as const) t[k] *= 0.9;
  }

  private rowOf(x: { db: Float32Array; floor: Float32Array }): Float32Array {
    const move = ((1200 * Math.log2(this.opts.a4 / 440) + this.tuneCents) / 100) * LOG_BINS_PER_SEMITONE;
    return modelRow(x.db, x.floor, Math.abs(move) > 0.1 ? move : 0);
  }

  // ---- envelopes -----------------------------------------------------------------------------

  /** Short-window bins of the partials that grew most since the attack. */
  private trackBins(heard: number): number[] {
    const last = this.fast[this.fast.length - 1];
    const found: { bin: number; rise: number }[] = [];
    for (let k = 1; last && k <= 6; k++) {
      const f = this.partial(heard, k);
      const bin = Math.round(f / this.hz);
      if (f < 140 || bin >= FAST_BINS) continue;
      let low = Infinity;
      let high = -Infinity;
      for (const x of this.fast) {
        if (x.time < last.time - 0.21) continue;
        low = Math.min(low, x.db[bin]);
        high = Math.max(high, x.db[bin]);
      }
      // A rise counts for less in a partial that is far weaker than the others.
      found.push({ bin, rise: high - low + 0.5 * high });
    }
    found.sort((a, b) => b.rise - a.rise);
    const bins = found.slice(0, 3).map((x) => x.bin);
    return bins.length ? bins : [clamp(Math.round(this.partial(heard, 1) / this.hz), 1, FAST_BINS - 1)];
  }

  private levelOf(bins: number[], at = this.fast[this.fast.length - 1]): number {
    let v = -120;
    if (at) for (const b of bins) v = Math.max(v, at.db[b]);
    return v;
  }

  /** When the key's own partials rose, near the time the model gives. */
  private attackTime(bins: number[], about: number): number {
    const win = this.fast.filter((x) => x.time >= about - 0.045 && x.time <= about + 0.06);
    if (win.length < 8) return about;
    let best = -Infinity;
    let at = about;
    for (let i = 3; i < win.length; i++) {
      const rise = bins.reduce((s, b) => s + clamp(win[i].db[b] - win[i - 3].db[b], 0, 24), 0);
      if (rise > best) {
        best = rise;
        // The 21 ms window shows the steepest rise when its middle passes the hammer.
        at = win[i].time - 0.017;
      }
    }
    return best > 4 ? at : about;
  }

  private releases(f: AnalysisFrame): NoteEvent[] {
    const out: NoteEvent[] = [];
    if (!f.fast) return out;
    this.active = this.active.filter((a) => {
      const db = this.levelOf(a.bins);
      a.levels.push({ t: f.time, db });
      if (a.levels.length > 16) a.levels.shift();
      a.peakDb = Math.max(a.peakDb, db);
      const abrupt = f.time - a.onTime > 0.12 && Math.max(...a.levels.map((l) => l.db)) - db > 16;
      const quiet = db < a.peakDb - 32 || f.levelDb < f.floorDb + 4;
      if (!abrupt && !quiet && f.time - a.onTime < 12) return true;
      out.push(this.noteOff(a, f.time, abrupt));
      return false;
    });
    return out;
  }

  private noteOff(a: Active, raw: number, abrupt: boolean): NoteEvent {
    return { kind: 'noteOff', midi: a.heard - this.opts.shift, time: raw - this.opts.latency, velocity: 0, confidence: abrupt ? 0.8 : 0.5, source: 'mic', abrupt: abrupt || undefined };
  }
}
