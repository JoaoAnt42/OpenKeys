import type { NoteEvent } from '../../types';
import { clamp, median } from '../../music';
import type { AnalysisFrame } from './frames';
import { LOG_BIN_COUNT, PEAK_COUNT, PEAK_FIELDS, freqToLogBin } from './spectrum';

export interface PianoDetectorOptions {
  /** A4 reference after tuning calibration (Hz). */
  a4: number;
  /** Semitones from the key pressed to the pitch heard (keyboard transpose and octave shift). */
  shift: number;
  /** Input latency (s) subtracted from timestamps. */
  latency: number;
  /** Partials used in harmonic templates. */
  partials: number;
  /** Inharmonicity coefficient at middle C; scaled by register. */
  inharmonicity: number;
  /** How far a partial may sit from its template position (cents). */
  partialToleranceCents: number;
  /** Evidence an expected note needs to count as played (0-1). */
  presenceThreshold: number;
  /** Evidence any other note needs to be reported (0-1). */
  wrongNoteThreshold: number;
  /** Softest level (dBFS) that can be the instrument, from calibration; null = learned while playing. */
  minNoteDb: number | null;
  /** Level above the floor (dB) mapped to velocity: [soft, loud] -> [0.3, 0.85]. */
  dynamics: { softSnrDb: number; loudSnrDb: number };
  /** Keys on the instrument. */
  range: { low: number; high: number };
  /** Notes the score expects around a (latency-corrected) time. Null = free play. */
  expected: ((time: number) => { midi: number }[]) | null;
  /** True if the app's metronome clicks near this (latency-corrected) time. */
  clickNear?: (time: number) => boolean;
  /** Keys the app itself is sounding at this (latency-corrected) time. */
  appSounding?: (time: number) => number[];
}

export const DEFAULT_PIANO_OPTIONS: PianoDetectorOptions = {
  a4: 440,
  shift: 0,
  latency: 0,
  partials: 10,
  inharmonicity: 0.0003,
  partialToleranceCents: 35,
  presenceThreshold: 0.45,
  wrongNoteThreshold: 0.5,
  minNoteDb: null,
  dynamics: { softSnrDb: 18, loudSnrDb: 45 },
  range: { low: 21, high: 108 },
  expected: null,
};

/** A spectral peak just after an onset, with what happened to it around the attack. */
interface Peak {
  f: number;
  db: number;
  /** 0-1 salience relative to the strongest peak. */
  w: number;
  /** 0-1: as narrow as a pure tone (a knock or hiss is broad). */
  narrow: number;
  /** 0-1: narrow and holding its pitch, as a struck string does. */
  steady: number;
  /** 0-1: louder than before the onset. */
  fresh: number;
}

interface Found {
  heard: number;
  presence: number;
  expected: boolean;
}

interface SpecFrame {
  time: number;
  /** Log-frequency spectrum (dB). */
  log: Float32Array;
  peaks: Float32Array;
  /** Peaks of the long window. */
  long: Float32Array;
}

interface Match {
  k: number;
  peak: Peak | null;
  /** Deviation from the template (cents). */
  dev: number;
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

export interface PianoEvidence {
  midi: number;
  presence: number;
  expected: boolean;
  reported: boolean;
}

/** Seconds of sound after an attack needed for a decision: one analysis window past the hammer. */
const DECIDE_AFTER = 0.088;
/** Earlier look used to check that partials hold their pitch. */
const EARLY_LOOK = 0.056;
/** Second look: at a chord whose tones hide each other (the long window has filled up), or at a doubtful note. */
const SECOND_LOOK = 0.15;
/** Smallest jump (dB) of a partial that counts as a hammer while a chord rings. */
const GHOST_JUMP = 18;
/** Evidence that needs no second look, and the share of the partials that must hold in one. */
const SURE = 0.9;
const HOLD_SHARE = 0.5;
/** Quietest playing level relative to the learner's recent notes (dB). */
const LEVEL_SPAN = 26;

/**
 * Hears piano keys in microphone audio. Every possible attack is checked ~90 ms later against
 * what only a struck, tuned string does: narrow partials that hold their pitch, sit on the tuned
 * harmonic series of a key, and appeared at the attack. Speech glides, knocks and clicks have no
 * narrow partials, and a clack while a note rings leaves its partials unchanged, so none of them
 * become notes.
 *
 * With `expected` set (practice), expected keys need less evidence, chord tones that share
 * partials are told apart by the partials they don't share, and other keys need more evidence.
 * Without it, a chord whose tones share partials often comes out as one lower key.
 */
export class PianoDetector {
  opts: PianoDetectorOptions;
  /** Latest decisions, for the dev panel. */
  debug: PianoEvidence[] = [];
  /** Level above the floor (dB) of the last reported onset: raw input for dynamics calibration. */
  lastOnsetSnrDb = 0;
  private spec: SpecFrame[] = [];
  private fast: { time: number; db: Float32Array; level: number }[] = [];
  /** Attacks not yet decided. */
  private onsets: number[] = [];
  /** Notes that might be a voice, waiting to see whether they hold their pitch. */
  private doubtful: { found: Found[]; peaks: Peak[]; time: number; next: number }[] = [];
  /** Chord attack waiting for its second look. */
  private again: { time: number; expected: number[]; done: number[] } | null = null;
  private active: Active[] = [];
  private struck: { heard: number; time: number }[] = [];
  /** Clear notes in a row dropped for being far below the calibrated playing level. */
  tooQuiet = 0;
  /** Clear notes in a row below the learned playing level, and when the last one was. */
  private belowLearned = 0;
  private lastBelow = -Infinity;
  /** Levels of recent confident notes (dBFS). */
  private noteLevels: number[] = [];
  /** Tuning offset (cents, on top of `a4`) learned from the notes heard, and the recent readings. */
  private tuneCents = 0;
  private offTune: number[] = [];
  /** Recent attacks with a pitch that were no key: talking, singing, other instruments. */
  private voices: number[] = [];
  private floor = new Float32Array(LOG_BIN_COUNT).fill(-100);
  private blockMin = new Float32Array(LOG_BIN_COUNT);
  private blockMins: Float32Array[] = [];
  private blockCount = 0;
  private hz = 0;

  constructor(opts: Partial<PianoDetectorOptions> = {}, readonly sampleRate = 48000) {
    this.opts = { ...DEFAULT_PIANO_OPTIONS, ...opts };
    this.hz = sampleRate / 1024;
  }

  reset(): void {
    this.spec = [];
    this.fast = [];
    this.onsets = [];
    this.again = null;
    this.doubtful = [];
    this.active = [];
    this.struck = [];
    this.noteLevels = [];
    this.belowLearned = 0;
    this.tooQuiet = 0;
    this.lastBelow = -Infinity;
    this.voices = [];
    this.offTune = [];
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
      this.offTune = [];
    }
  }

  velocityFor(snrDb: number): number {
    const { softSnrDb, loudSnrDb } = this.opts.dynamics;
    return clamp(0.3 + ((snrDb - softSnrDb) / Math.max(1, loudSnrDb - softSnrDb)) * 0.55, 0.05, 1);
  }

  /** Quietest level (dBFS) learned from the notes played lately. */
  private get learnedGateDb(): number {
    return this.noteLevels.length >= 4 ? [...this.noteLevels].sort((a, b) => a - b)[this.noteLevels.length >> 1] - LEVEL_SPAN : -Infinity;
  }

  /** Is a note loud enough to be the instrument? */
  private loudEnough(level: number, presence: number, time: number): boolean {
    const attack = presence >= 0.7 && time - this.lastBelow > 0.07;
    if (level < (this.opts.minNoteDb ?? -Infinity)) {
      if (attack) {
        this.tooQuiet++;
        this.lastBelow = time;
      }
      return false;
    }
    if (level < this.learnedGateDb) {
      if (attack) {
        this.belowLearned++;
        this.lastBelow = time;
      }
      // Several clear notes and none at the old level: the keyboard was turned down. Learn again.
      if (this.belowLearned < 3) return false;
      this.noteLevels = [];
    }
    return true;
  }

  push(f: AnalysisFrame): NoteEvent[] {
    const out: NoteEvent[] = [];
    if (f.fast) {
      this.fast.push({ time: f.time, db: f.fast, level: f.levelDb });
      while (this.fast.length && this.fast[0].time < f.time - 0.3) this.fast.shift();
    }
    if (f.spectrum && f.peaks) {
      // The spectrum may be a view into a batch buffer: keep a copy.
      this.spec.push({ time: f.time, log: f.spectrum.slice(), peaks: f.peaks.slice(), long: (f.longPeaks ?? f.peaks).slice() });
      while (this.spec.length && this.spec[0].time < f.time - 0.4) this.spec.shift();
      this.updateFloor(f.spectrum);
    }
    if (f.onset) this.onsets.push(f.onsetTime);
    if (this.again !== null && (f.time >= this.again.time + SECOND_LOOK || (this.onsets.length && f.time >= this.onsets[0] + 0.02))) {
      const chord = this.again;
      this.again = null;
      out.push(...this.decide(chord.time, this.onsets[0] ?? Infinity, f, chord));
    }
    while (this.onsets.length && f.time >= this.onsets[0] + DECIDE_AFTER) {
      const T = this.onsets.shift()!;
      out.push(...this.decide(T, this.onsets[0] ?? Infinity, f));
    }
    while (this.doubtful.length && f.time >= this.doubtful[0].time + SECOND_LOOK) {
      const d = this.doubtful.shift()!;
      const app = new Set((this.opts.appSounding?.(d.time - this.opts.latency) ?? []).map((m) => m + this.opts.shift));
      out.push(...this.report(d.found.filter((n) => this.holds(n.heard, d.peaks)), d.peaks, d.time, d.next, f, app, true));
    }
    out.push(...this.releases(f));
    return out;
  }

  /**
   * Do a key's partials still sound at the pitch they had just after the attack? A voice slides on
   * to a neighbouring pitch; a string stays, or simply stops when a short note is released.
   */
  private holds(heard: number, then: Peak[]): boolean {
    const now = this.spec[this.spec.length - 1];
    if (!now) return false;
    let same = 0;
    let moved = 0;
    for (const m of this.match(heard, then, 8)) {
      if (!m.peak || m.peak.steady < 0.3) continue;
      const w = m.peak.w * m.peak.w;
      const tol = Math.max(8, 1200 * Math.log2(1 + 1.6 / m.peak.f));
      let near = Infinity;
      for (let j = 0; j < PEAK_COUNT; j++) {
        const g = now.peaks[j * PEAK_FIELDS];
        if (g > 0 && now.peaks[j * PEAK_FIELDS + 1] > m.peak.db - 18) near = Math.min(near, Math.abs(1200 * Math.log2(g / m.peak.f)));
      }
      if (near < tol) same += w;
      else if (near < 150) moved += w;
    }
    return same > 0 && same >= (same + moved) * HOLD_SHARE;
  }

  // ---- decision ------------------------------------------------------------------------------

  private decide(T: number, nextOnset: number, f: AnalysisFrame, second: PianoDetector['again'] = null): NoteEvent[] {
    const o = this.opts;
    const peaks = this.peaksAt(T, second ? f.time : null);
    if (!peaks.length) return [];
    const judged = T - o.latency;
    const app = new Set((o.appSounding?.(judged) ?? []).map((m) => m + o.shift));
    const expected = second ? second.expected : o.expected ? Array.from(new Set(o.expected(judged).map((n) => n.midi + o.shift))) : [];
    const found: Found[] = [];
    this.debug = [];

    // What it sounds like without looking at the score.
    const free = this.explain(peaks, [], o.wrongNoteThreshold);
    this.voices = this.voices.filter((t) => T - t < 2);
    const pitched = peaks.filter((p) => p.narrow > 0.7 && p.fresh > 0.5 && p.w > 0.5).length >= 2;
    const accepted: number[] = [];
    // How much of the sound the expected keys account for, together and compared with other keys.
    const fit = this.fitOf(expected, peaks);
    const scored = expected.map((h) => {
      const presence = this.presenceOf(h, peaks, expected.filter((x) => x !== h)) * fit.quality;
      // A lower key contains this note's partials: if a key an octave or a twelfth below explains
      // clearly more than the expected keys do, the learner played that one.
      const trap = free.some((g) => !expected.includes(g.heard) && [12, 19, 24, 28, 31].includes(h - g.heard) && this.fitOf([g.heard], peaks).share > fit.share + 0.2);
      return { h, presence: trap ? presence * 0.3 : presence };
    });
    const clear = scored.filter((x) => x.presence >= o.presenceThreshold || second?.done.includes(x.h)).length;
    for (const { h, presence } of scored) {
      if (second?.done.includes(h)) {
        accepted.push(h);
        continue;
      }
      // Notes of a chord hide each other: once most of it is clearly there, the rest needs less.
      const others = clear - (presence >= o.presenceThreshold ? 1 : 0);
      const need = others > 0 && others >= (expected.length - 1) / 2 ? o.presenceThreshold * 0.65 : o.presenceThreshold;
      if (presence >= need) accepted.push(h);
      if (presence >= need * 0.6) found.push({ heard: h, presence: presence >= need ? 0.6 + 0.4 * clamp((presence - need) / 0.4, 0, 1) : Math.min(0.5, presence), expected: true });
      else this.debug.push({ midi: h - o.shift, presence, expected: true, reported: false });
    }
    // A pitched attack that is no key, expected or not: somebody talking or singing.
    if (!second && !free.length && !accepted.length && pitched && fit.quality < 0.6) this.voices.push(T);
    // Tones of a close chord blur in the first look: judge the rest once the long window is full.
    if (!second && expected.length > 1 && accepted.length < expected.length && fit.share > 0.35) {
      this.again = { time: T, expected, done: accepted };
      for (let i = found.length - 1; i >= 0; i--) if (!accepted.includes(found[i].heard)) found.splice(i, 1);
      return this.report(found, peaks, T, nextOnset, f, app);
    }
    // Everything the accepted notes do not explain.
    const rest = accepted.length ? this.explain(peaks, accepted, Math.min(0.95, o.wrongNoteThreshold + 0.1)) : free;
    for (const g of rest) {
      if (expected.includes(g.heard) || app.has(g.heard)) continue;
      // The metronome's blip is a short high tone: near one, a lone top-octave key is not believed.
      if (g.heard >= 80 && o.clickNear?.(judged)) continue;
      // While someone talks, only unmistakable keys count.
      if (this.voices.length >= 2 && g.presence < Math.min(0.97, 0.7 + 0.09 * this.voices.length)) continue;
      found.push({ heard: g.heard, presence: g.presence, expected: false });
    }
    return this.report(found, peaks, T, nextOnset, f, app);
  }

  private report(found: Found[], peaks: Peak[], T: number, nextOnset: number, f: AnalysisFrame, app: Set<number>, held = false): NoteEvent[] {
    const o = this.opts;
    const out: NoteEvent[] = [];
    if (!held && f.time < T + SECOND_LOOK) {
      const doubt = found.filter((n) => (n.expected ? this.voices.length >= 2 : this.voices.length > 0 || n.presence < SURE));
      if (doubt.length) {
        this.doubtful.push({ found: doubt, peaks, time: T, next: nextOnset });
        found = found.filter((n) => !doubt.includes(n));
      }
    }
    for (const n of found) {
      const bins = this.trackBins(n.heard, peaks);
      const attack = this.attackTime(bins, T);
      // The energy arrives with a later onset (a click just before the note): decide it there.
      if (attack - T > 0.045 && nextOnset < T + DECIDE_AFTER) continue;
      const time = attack - T > 0.03 ? attack : T;
      if (this.struck.some((s) => s.heard === n.heard && time - s.time < 0.07)) continue;
      const window = this.fast.filter((x) => x.time >= time && x.time <= time + 0.06);
      const level = Math.max(...window.map((x) => x.level), f.levelDb);
      if (!this.loudEnough(level, n.presence, time)) continue;
      // The app's own playback is not the learner; a key the score expects gets the benefit of the doubt.
      if (!n.expected && app.has(n.heard)) continue;
      // Ringing strings beat against each other, so partials swell without a new strike. A hammer
      // makes them jump.
      const was = this.active.findIndex((a) => a.heard === n.heard);
      const recent = this.struck.filter((x) => time - x.time > 0.07 && time - x.time < 1);
      const chord = recent.some((x) => recent.some((y) => y.heard !== x.heard && Math.abs(y.time - x.time) < 0.05));
      const jump = chord ? (n.expected ? GHOST_JUMP - 8 : GHOST_JUMP) : was >= 0 ? (n.heard >= 79 ? 10 : 7) : 0;
      if (jump && this.jump(bins, time) < jump) continue;
      const snr = level - f.floorDb;
      const key = n.heard - o.shift;
      this.lastOnsetSnrDb = snr;
      if (n.presence >= 0.7) {
        this.belowLearned = 0;
        this.tooQuiet = 0;
        this.noteLevels.push(level);
        if (this.noteLevels.length > 12) this.noteLevels.shift();
      }
      if (was >= 0) out.push(this.noteOff(this.active.splice(was, 1)[0], time, false));
      const dev = this.deviation(n.heard, peaks);
      out.push({ kind: 'noteOn', midi: key, time: time - o.latency, velocity: this.velocityFor(snr), confidence: Math.round(n.presence * 1000) / 1000, source: 'mic', cents: Math.round(dev) });
      this.struck.push({ heard: n.heard, time });
      if (this.struck.length > 24) this.struck.shift();
      this.active.push({ heard: n.heard, cents: Math.round(dev), confidence: n.presence, onTime: time, peakDb: this.levelOf(bins), bins, levels: [] });
      this.debug.push({ midi: key, presence: n.presence, expected: n.expected, reported: true });
    }
    return out;
  }

  /** Peaks after the onset at `T`, each compared with the moments before and just after it. */
  private peaksAt(T: number, long: number | null = null): Peak[] {
    const read = (s: SpecFrame) => (long === null ? s.peaks : s.long);
    const after = this.nearest(long ?? T + DECIDE_AFTER);
    const early = this.nearest(long !== null ? long - 0.03 : T + EARLY_LOOK);
    let before: SpecFrame | null = null;
    for (const s of this.spec) if (s.time <= T - 0.002) before = s;
    if (!after || !early || after === early) return [];
    const ap = read(after);
    const ep = read(early);
    const bp = before ? read(before) : null;
    const pre = this.fast.filter((x) => x.time > T - 0.028 && x.time <= T + 0.004);
    const post = this.fast.filter((x) => x.time >= T + 0.032 && x.time <= T + 0.064);
    let max = -200;
    for (let i = 0; i < PEAK_COUNT; i++) if (ap[i * PEAK_FIELDS] > 0) max = Math.max(max, ap[i * PEAK_FIELDS + 1]);
    const out: Peak[] = [];
    for (let i = 0; i < PEAK_COUNT; i++) {
      const freq = ap[i * PEAK_FIELDS];
      const db = ap[i * PEAK_FIELDS + 1];
      const prom = ap[i * PEAK_FIELDS + 2];
      if (freq <= 0 || db < max - 45) continue;
      const b = Math.round(freqToLogBin(freq));
      if (b < 2 || b >= LOG_BIN_COUNT - 2 || db < this.floor[b] + 8) continue;
      let drift = 100;
      for (let j = 0; j < PEAK_COUNT; j++) {
        const g = ep[j * PEAK_FIELDS];
        if (g > 0) drift = Math.min(drift, Math.abs(1200 * Math.log2(freq / g)));
      }
      // One FFT bin is many cents in the bass: allow for the estimate's own scatter there.
      const tol = Math.max(7, 1200 * Math.log2(1 + 2.2 / freq));
      const narrow = clamp((prom - 11) / 9, 0, 1);
      const steady = narrow * clamp((3 * tol - drift) / (2 * tol), 0, 1);
      let was = this.floor[b];
      // Compared with a peak at the same pitch: below middle C a semitone is about one FFT bin, so
      // the raw spectrum would mistake the previous neighbouring key for this one.
      if (bp)
        for (let j = 0; j < PEAK_COUNT; j++) {
          const g = bp[j * PEAK_FIELDS];
          if (g > 0 && Math.abs(1200 * Math.log2(freq / g)) < 40) was = Math.max(was, bp[j * PEAK_FIELDS + 1]);
        }
      let fastRise = 0;
      const fb = Math.round(freq / this.hz);
      if (pre.length && post.length && fb < pre[0].db.length) {
        const lowest = Math.min(...pre.map((x) => x.db[fb]));
        fastRise = post.reduce((s, x) => s + x.db[fb], 0) / post.length - lowest;
      }
      const rise = Math.max(db - was, freq > 180 ? fastRise : 0);
      out.push({ f: freq, db, w: clamp((db - (max - 45)) / 45, 0, 1), narrow, steady, fresh: clamp((rise - 1.5) / 3.5, 0, 1) });
    }
    return out;
  }

  private partial(heard: number, k: number): number {
    const B = this.opts.inharmonicity * Math.pow(2, (heard - 60) / 12);
    return this.opts.a4 * Math.pow(2, (heard - 69) / 12 + this.tuneCents / 1200) * k * Math.sqrt(1 + B * k * k);
  }

  /** Is this peak one of the key's partials (any of them)? */
  private explains(heard: number, p: Peak): boolean {
    const k = Math.max(1, Math.round(p.f / this.partial(heard, 1)));
    for (let j = Math.max(1, k - 2); j <= k; j++) {
      const f = this.partial(heard, j);
      if (Math.abs(1200 * Math.log2(p.f / f)) < 50 || Math.abs(p.f - f) < 6) return true;
    }
    return false;
  }

  /** Partials that matter for a key: many in the bass, few in the treble (the rest are too faint). */
  private partialCount(heard: number): number {
    const n = heard >= 84 ? 2 : heard >= 76 ? 3 : heard >= 67 ? 4 : heard >= 55 ? 6 : 8;
    return Math.min(n, this.opts.partials);
  }

  private match(heard: number, peaks: Peak[], count: number): Match[] {
    const out: Match[] = [];
    for (let k = 1; k <= count; k++) {
      const f = this.partial(heard, k);
      if (f > 5000) break;
      const tol = Math.max(this.opts.partialToleranceCents + 1.5 * (k - 1), 1200 * Math.log2(1 + 4 / f));
      let peak: Peak | null = null;
      let dev = 0;
      for (const p of peaks) {
        const d = 1200 * Math.log2(p.f / f);
        if (Math.abs(d) <= tol && (!peak || p.db > peak.db)) {
          peak = p;
          dev = d;
        }
      }
      out.push({ k, peak, dev });
    }
    return out;
  }

  /** Mean distance (cents) of a key's partials from its tuned template. */
  private deviation(heard: number, peaks: Peak[]): number {
    let s = 0;
    let w = 0;
    for (const m of this.match(heard, peaks, 5)) {
      if (!m.peak || (m.peak.f < 180 && heard < 60)) continue;
      const q = m.peak.w * m.peak.steady;
      s += q * m.dev;
      w += q;
    }
    return w > 0 ? s / w : 0;
  }

  /** 0-1: in tune with the instrument. Pianos are stretched: the top octaves run sharp, the bass flat. */
  private inTune(heard: number, peaks: Peak[]): number {
    const centre = heard > 72 ? (heard - 72) * 0.45 : 0;
    const d = Math.abs(this.deviation(heard, peaks) - centre);
    const [ok, off] = heard >= 72 ? [11, 24] : heard >= 55 ? [9, 20] : [12, 24];
    return clamp((off - d) / (off - ok), 0, 1);
  }

  /**
   * Follows an instrument that is not at A = 440: several clear notes that all miss by the same
   * amount are its tuning. Voices miss by a different amount every time, so they never shift it.
   */
  private learnTuning(cents: number): void {
    this.offTune.push(cents + this.tuneCents);
    if (this.offTune.length > 10) this.offTune.shift();
    if (this.offTune.length < 6) return;
    const med = median(this.offTune);
    if (this.offTune.filter((c) => Math.abs(c - med) < 6).length >= this.offTune.length * 0.8) this.tuneCents = clamp(med, -50, 50);
  }

  /**
   * Evidence (0-1) that an expected key was struck: the weighted share of its own partials (those
   * no other expected key has) that are there, steady and fresh.
   */
  private presenceOf(heard: number, peaks: Peak[], others: number[]): number {
    const ms = this.match(heard, peaks, this.partialCount(heard));
    const shared = (f: number) => others.some((h) => Array.from({ length: 10 }, (_, i) => this.partial(h, i + 1)).some((g) => Math.abs(1200 * Math.log2(f / g)) < 45));
    const own = ms.filter((m) => !shared(this.partial(heard, m.k)));
    const use = own.length ? own : ms;
    let num = 0;
    let den = 0;
    for (const m of use) {
      // Small speakers and laptop microphones lose the lowest fundamentals.
      const f = this.partial(heard, m.k);
      const weight = (f < 110 ? 0.25 : f < 170 ? 0.6 : 1) / Math.pow(m.k, 0.7);
      den += weight;
      if (m.peak) num += weight * (0.45 + 0.55 * m.peak.steady) * m.peak.fresh * clamp(m.peak.w * 2.5, 0, 1);
    }
    return den > 0 ? (num / den) * (0.4 + 0.6 * this.inTune(heard, peaks)) : 0;
  }

  /**
   * How well a set of keys explains the new sound: the share of it they account for, and a 0-1
   * quality that is low for speech and knocks (partials that glide or smear), whatever the keys.
   */
  private fitOf(heard: number[], peaks: Peak[]): { share: number; quality: number } {
    let total = 0;
    let mine = 0;
    let firm = 0;
    for (const p of peaks) {
      const e = p.w * p.w * p.fresh;
      total += e;
      if (!heard.some((h) => this.explains(h, p))) continue;
      mine += e;
      firm += e * (0.5 * p.narrow + 0.5 * p.steady);
    }
    if (mine <= 0) return { share: 0, quality: 0 };
    return { share: mine / total, quality: clamp((firm / mine - 0.15) / 0.25, 0, 1) * clamp((mine / total - 0.15) / 0.3, 0, 1) };
  }

  /**
   * Finds the keys that best explain the peaks, strongest first. Peaks belonging to `known` keys
   * are taken as explained; each key found then explains its own partials.
   */
  private explain(all: Peak[], known: number[], threshold: number): { heard: number; presence: number }[] {
    const o = this.opts;
    let left = all.filter((p) => !known.some((h) => this.explains(h, p)));
    const total = all.reduce((s, p) => s + p.w * p.fresh, 0);
    const out: { heard: number; presence: number }[] = [];
    const lo = Math.max(21, o.range.low + o.shift);
    const hi = Math.min(108, o.range.high + o.shift);
    for (let round = 0; round < 6 && left.length; round++) {
      let best: { heard: number; score: number; ms: Match[] } | null = null;
      for (let h = lo; h <= hi; h++) {
        const need = this.partialCount(h);
        const ms = this.match(h, left, 16);
        // From the G below middle C up, a key's fundamental is always among its strongest partials.
        if (h >= 55 && !((ms[0]?.peak?.w ?? 0) >= 0.5)) continue;
        let score = 0;
        for (const m of ms) {
          // Explaining more of the sound is better; a gap low in the series speaks against the key
          // (that is what tells a note from the one an octave below it).
          if (m.peak) score += m.peak.w * m.peak.w * m.peak.fresh * (0.1 + 0.5 * m.peak.narrow + 0.4 * m.peak.steady);
          else if (m.k <= need && this.partial(h, m.k) > 170) score -= 0.4 / Math.pow(m.k, 0.35);
        }
        if (!best || score > best.score) best = { heard: h, score, ms };
      }
      if (!best || best.score <= 0) break;
      // The octave above the bass explains half of a low note: prefer the low one if its own
      // (odd) partials are there too.
      if (best.heard <= 50 && best.heard - 12 >= lo) {
        const ms = this.match(best.heard - 12, left, 20);
        if (ms.filter((m) => m.k % 2 === 1 && m.k <= 9 && m.peak && m.peak.fresh > 0.4 && m.peak.w > 0.4).length >= 3) best = { heard: best.heard - 12, score: best.score, ms };
      }
      const h = best.heard;
      const heardK = best.ms.filter((m) => m.k <= 8 && m.peak && m.peak.fresh > 0.35);
      const good = heardK.filter((m) => m.peak!.steady > 0.35);
      const need = h >= 84 ? 1 : h >= 72 ? 2 : 3;
      const strongest = Math.max(0, ...good.map((m) => m.peak!.w));
      const low = best.ms.some((m) => m.k <= (h < 55 ? 3 : 1) && m.peak && m.peak.w > 0.4);
      const mean = heardK.reduce((s, m) => s + m.peak!.steady * m.peak!.w, 0) / Math.max(1e-6, heardK.reduce((s, m) => s + m.peak!.w, 0));
      // In the bass the partials are close together, so neighbouring sounds disturb some of them.
      const holds = h < 55 ? clamp((mean - 0.1) / 0.4, 0, 1) : clamp((mean - 0.2) / 0.45, 0, 1);
      const full = h < 48 && heardK.length >= 6 ? clamp((best.score - 3.5) / 3, 0, 0.9) : 0;
      // Share of all new sound this key accounts for (a knock or a voice leaves most unexplained).
      const share = best.ms.reduce((s, m) => s + (m.peak ? m.peak.w * m.peak.fresh : 0), 0) / Math.max(1e-6, total);
      const tune = this.inTune(h, left);
      let presence = Math.max(holds, full) * clamp(strongest / (round || known.length ? 0.8 : 0.6), 0, 1) * clamp(0.55 + share, 0, 1);
      if (good.length < need && !full) presence *= 0.4;
      if (!low) presence *= 0.4;
      if (round === 0 && !known.length && presence > 0.7 && h >= 48 && h < 76) this.learnTuning(this.deviation(h, left));
      presence *= tune;
      if (presence >= threshold) out.push({ heard: h, presence });
      const next = left.filter((p) => !this.explains(h, p));
      if (next.length === left.length) break;
      left = next;
      if (presence < threshold * 0.5) break;
    }
    return out;
  }

  // ---- envelopes -----------------------------------------------------------------------------

  private trackBins(heard: number, peaks: Peak[]): number[] {
    const ms = this.match(heard, peaks, 5).filter((m) => m.peak && m.peak.f > 140);
    ms.sort((a, b) => b.peak!.db - a.peak!.db);
    const bins = ms.slice(0, 3).map((m) => Math.round(m.peak!.f / this.hz));
    return bins.length ? bins : [Math.max(1, Math.round(this.partial(heard, 1) / this.hz))];
  }

  private levelOf(bins: number[], at = this.fast[this.fast.length - 1]): number {
    if (!at) return -120;
    let v = -120;
    for (const b of bins) if (b < at.db.length) v = Math.max(v, at.db[b]);
    return v;
  }

  /** Largest rise (dB) among a key's strongest partials around a time. */
  private jump(bins: number[], T: number): number {
    const level = (b: number, from: number, to: number, pick: (...v: number[]) => number) => pick(...this.fast.filter((x) => x.time > T + from && x.time <= T + to).map((x) => x.db[b] ?? -120));
    return Math.max(...bins.map((b) => level(b, 0.01, 0.064, Math.max) - level(b, -0.03, 0.012, Math.min)));
  }

  /** When the key's own partials rose: the first frame within 6 dB of their level after the onset. */
  private attackTime(bins: number[], T: number): number {
    const win = this.fast.filter((x) => x.time >= T - 0.01 && x.time <= T + DECIDE_AFTER);
    if (win.length < 4) return T;
    const peak = Math.max(...win.map((x) => this.levelOf(bins, x)));
    const first = win.find((x) => this.levelOf(bins, x) >= peak - 6)!;
    // The 21 ms window reaches that level about half a window after the hammer.
    return Math.max(T, first.time - 0.012);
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

  // ---- spectra -------------------------------------------------------------------------------

  private nearest(t: number): SpecFrame | null {
    let best: SpecFrame | null = null;
    for (const s of this.spec) if (!best || Math.abs(s.time - t) < Math.abs(best.time - t)) best = s;
    return best;
  }

  /** Per-bin noise floor by minimum statistics over ~6 s, so steady hums are never "notes". */
  private updateFloor(db: Float32Array): void {
    for (let i = 0; i < LOG_BIN_COUNT; i++) this.blockMin[i] = this.blockCount === 0 ? db[i] : Math.min(this.blockMin[i], db[i]);
    if (++this.blockCount < 20) return;
    this.blockCount = 0;
    this.blockMins.push(this.blockMin.slice());
    if (this.blockMins.length > 28) this.blockMins.shift();
    for (let i = 0; i < LOG_BIN_COUNT; i++) {
      let m = Infinity;
      for (const b of this.blockMins) if (b[i] < m) m = b[i];
      this.floor[i] = Math.max(-110, m + 2);
    }
  }
}

