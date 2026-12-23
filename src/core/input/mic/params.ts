/** Tunable detector parameters (dev panel sliders; saved to settings). */
export interface DetectorParams {
  /** Analysis hop in samples (at 48 kHz, 256 = 5.3 ms). */
  hop: number;
  /** YIN aperiodicity threshold (0.1-0.15 typical). */
  yinThreshold: number;
  pitchAlgorithm: 'yin' | 'mpm';
  /** MPM clarity threshold (k). */
  mpmK: number;
  /** Onset: adaptive threshold = median * multiplier + delta. */
  onsetDelta: number;
  onsetMultiplier: number;
  /** Frames in the median window for the adaptive onset threshold. */
  onsetMedianFrames: number;
  /** Minimum gap between onsets (s). */
  onsetMinGap: number;
  /** Noise gate: how far above the room (dB) a note must be. 0 = off. */
  minSnrDb: number;
  /** Minimum level above the noise floor (dB) for an onset to count (sound check, latency test). */
  onsetMinSnrDb: number;
  /** Onsets weaker than the adaptive threshold still count down to this fraction of it (1 = only full-strength onsets). */
  onsetWeakRatio: number;
  /** Evidence an expected key needs to count as played (0-1). */
  presenceThreshold: number;
  /** Minimum confidence for a mic verdict; below it the verdict is "uncertain". */
  confidenceThreshold: number;
  /** Evidence a key nobody expected needs to be reported (0-1). */
  wrongNoteThreshold: number;
}

export const DEFAULT_DETECTOR_PARAMS: DetectorParams = {
  hop: 256,
  yinThreshold: 0.12,
  pitchAlgorithm: 'yin',
  mpmK: 0.9,
  onsetDelta: 0.12,
  onsetMultiplier: 2.0,
  onsetMedianFrames: 24,
  onsetMinGap: 0.03,
  minSnrDb: 0,
  onsetMinSnrDb: 10,
  onsetWeakRatio: 0.4,
  presenceThreshold: 0.45,
  confidenceThreshold: 0.55,
  wrongNoteThreshold: 0.5,
};
