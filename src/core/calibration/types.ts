/** Calibration stored per input-device profile in IndexedDB. Every step is optional. */
export interface CalibrationData {
  /** Mic: room noise floor (dBFS) measured in silence. */
  noiseFloorDb?: number;
  /** Judging offset (s): learner's key press -> event timestamp, measured by tapping along. */
  latencySec?: number;
  /** Mic loopback test: output (speaker) and input (mic) latency estimates (s), for the dev panel. */
  loopback?: { totalSec: number; outputSec: number; inputSec: number };
  /** Mic: how the keyboard sounds, from the sound check (middle C five times). */
  sound?: {
    /** Tuning offset from A4 = 440 (cents). */
    tuningCents: number;
    /** Semitones from the key pressed to the pitch heard (transpose, octave shift). */
    shiftSemitones: number;
    /** Level of middle C at normal strength (dBFS). */
    levelDb: number;
  };
  /** Mic, saved before the sound check existed: octave shift from the range step. */
  octaveOffset?: number;
  /** Lowest and highest keys. */
  range?: { low: number; high: number };
  /**
   * Dynamics: mic = level above the floor (dB) for soft/medium/loud;
   * MIDI = raw velocities (0-1) for soft/medium/loud, giving a velocity curve.
   */
  dynamics?: { soft: number; medium: number; loud: number };
  updatedAt?: number;
}

export function profileKey(source: 'mic' | 'midi' | 'virtual', device: string | null): string {
  return `${source}:${device ?? 'default'}`;
}
