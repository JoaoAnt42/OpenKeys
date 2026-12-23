import { LOG_BIN_COUNT, PEAK_COUNT, PEAK_FIELDS } from './spectrum';

/** One analysis hop, as produced by the worklet (or by MicAnalyzer in tests). */
export interface AnalysisFrame {
  /** AudioContext time of the last sample of the hop (not latency-corrected). */
  time: number;
  rmsDb: number;
  /** Level over the last ~21 ms (1024 samples): smoother than the hop RMS. */
  levelDb: number;
  floorDb: number;
  /** Onset detection function value and the adaptive threshold. */
  odf: number;
  threshold: number;
  /** An onset was decided in this hop. */
  onset: boolean;
  onsetTime: number;
  /** >= 1: clear onset; < 1: weak onset (only meaningful with a pitch change). */
  onsetStrength: number;
  /** Pitch estimate (Hz, 0 = none), its clarity and octave ambiguity. */
  f0: number;
  clarity: number;
  octaveAmbiguous: boolean;
  /** AudioContext time the pitch estimate refers to (window centre). */
  pitchTime: number;
  /** Optional log-frequency spectrum (dB), LOG_BIN_COUNT values. */
  spectrum?: Float32Array;
  /** Spectral peaks (PEAK_COUNT x [Hz, dB, prominence dB]), on the same hops as `spectrum`. */
  peaks?: Float32Array;
  /** The same from the ~170 ms window, for close chords. */
  longPeaks?: Float32Array;
  /** Short-window (~21 ms) magnitudes in dB, FAST_BINS linear bins: narrow-band envelopes. */
  fast?: Float32Array;
  /** Processing time of this hop in ms (dev panel). */
  costMs: number;
}

/** Bins of the short onset window kept in `AnalysisFrame.fast` (up to ~5 kHz at 48 kHz). */
export const FAST_BINS = 112;

export const FRAME_FIELDS = 14;
/** Values per spectrum hop sent next to the spectrum: `peaks`, then `longPeaks`. */
export const PEAK_VALUES = 2 * PEAK_COUNT * PEAK_FIELDS;

export function packFrame(f: AnalysisFrame, out: Float32Array, offset: number): void {
  out[offset] = f.time;
  out[offset + 1] = f.rmsDb;
  out[offset + 2] = f.floorDb;
  out[offset + 3] = f.odf;
  out[offset + 4] = f.threshold;
  out[offset + 5] = f.onset ? 1 : 0;
  out[offset + 6] = f.onsetTime;
  out[offset + 7] = f.onsetStrength;
  out[offset + 8] = f.f0;
  out[offset + 9] = f.clarity;
  out[offset + 10] = f.octaveAmbiguous ? 1 : 0;
  out[offset + 11] = f.pitchTime;
  out[offset + 12] = f.costMs;
  out[offset + 13] = f.levelDb;
}

export function unpackFrame(a: Float32Array | Float64Array, offset: number): AnalysisFrame {
  return {
    time: a[offset],
    rmsDb: a[offset + 1],
    floorDb: a[offset + 2],
    odf: a[offset + 3],
    threshold: a[offset + 4],
    onset: a[offset + 5] > 0.5,
    onsetTime: a[offset + 6],
    onsetStrength: a[offset + 7],
    f0: a[offset + 8],
    clarity: a[offset + 9],
    octaveAmbiguous: a[offset + 10] > 0.5,
    pitchTime: a[offset + 11],
    costMs: a[offset + 12],
    levelDb: a[offset + 13],
  };
}

/** Frames packed into transferable arrays (worklet -> main thread). */
export interface FrameBatch {
  n: number;
  data: Float32Array;
  /** FAST_BINS values per frame, or null when no spectrum is computed. */
  fast: Float32Array | null;
  /** Frames that carry a spectrum, and their spectra and peaks one after the other. */
  spectrumIdx: number[];
  spec: Float32Array | null;
  peaks: Float32Array | null;
}

export function packFrames(frames: readonly AnalysisFrame[]): FrameBatch {
  const n = frames.length;
  const data = new Float32Array(n * FRAME_FIELDS);
  const fast = frames[0]?.fast ? new Float32Array(n * FAST_BINS) : null;
  const spectrumIdx: number[] = [];
  frames.forEach((f, i) => {
    packFrame(f, data, i * FRAME_FIELDS);
    if (fast && f.fast) fast.set(f.fast, i * FAST_BINS);
    if (f.spectrum) spectrumIdx.push(i);
  });
  if (!spectrumIdx.length) return { n, data, fast, spectrumIdx, spec: null, peaks: null };
  const spec = new Float32Array(spectrumIdx.length * LOG_BIN_COUNT);
  const peaks = new Float32Array(spectrumIdx.length * PEAK_VALUES);
  spectrumIdx.forEach((i, k) => {
    const f = frames[i];
    spec.set(f.spectrum!, k * LOG_BIN_COUNT);
    if (f.peaks) peaks.set(f.peaks, k * PEAK_VALUES);
    if (f.longPeaks) peaks.set(f.longPeaks, k * PEAK_VALUES + PEAK_VALUES / 2);
  });
  return { n, data, fast, spectrumIdx, spec, peaks };
}

export function unpackFrames(b: FrameBatch): AnalysisFrame[] {
  const out: AnalysisFrame[] = [];
  for (let i = 0; i < b.n; i++) {
    const f = unpackFrame(b.data, i * FRAME_FIELDS);
    if (b.fast) f.fast = b.fast.subarray(i * FAST_BINS, (i + 1) * FAST_BINS);
    const k = b.spectrumIdx.indexOf(i);
    if (k >= 0 && b.spec && b.peaks) {
      f.spectrum = b.spec.subarray(k * LOG_BIN_COUNT, (k + 1) * LOG_BIN_COUNT);
      f.peaks = b.peaks.subarray(k * PEAK_VALUES, k * PEAK_VALUES + PEAK_VALUES / 2);
      f.longPeaks = b.peaks.subarray(k * PEAK_VALUES + PEAK_VALUES / 2, (k + 1) * PEAK_VALUES);
    }
    out.push(f);
  }
  return out;
}
