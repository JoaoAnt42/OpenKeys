import { estimateBpm, type TimedNote } from './fromNotes';

const FRAMES_PER_SEC = 100;
const MIN_BPM = 55;
const MAX_BPM = 150;
const LIKELY_PERIOD = 65;
const TIGHTNESS = 20;

/** Beat times in seconds, from the first onset to past the last one, following changes of tempo. */
export function trackBeats(notes: TimedNote[]): number[] {
  if (notes.length === 0) return [];
  const onsets = notes.map((n) => n.start).sort((a, b) => a - b);
  const first = onsets[0];
  const last = onsets[onsets.length - 1];
  if (notes.length < 8) return cover([first], 60 / estimateBpm(onsets), first, last);
  const strength = onsetStrength(notes, first, last);
  const period = beatPeriod(strength);
  const beats = bestPath(strength, period).map((frame) => first + frame / FRAMES_PER_SEC);
  return cover(beats, period / FRAMES_PER_SEC, first, last);
}

function cover(beats: number[], period: number, first: number, last: number): number[] {
  while (beats[0] > first) beats.unshift(beats[0] - period);
  while (beats[beats.length - 1] <= last + period / 4) beats.push(beats[beats.length - 1] + period);
  return beats;
}

/** Loud and low notes count for more: they are the likelier ones to fall on the beat. */
function onsetStrength(notes: TimedNote[], first: number, last: number): Float64Array {
  const strength = new Float64Array(Math.round((last - first + 1) * FRAMES_PER_SEC));
  for (const n of notes) {
    const weight = (n.velocity ?? 0.7) * (1 + Math.max(0, 60 - n.midi) / 24);
    const centre = Math.round((n.start - first) * FRAMES_PER_SEC);
    for (let k = -4; k <= 4; k++) {
      const i = centre + k;
      if (i >= 0 && i < strength.length) strength[i] += weight * Math.exp((-k * k) / 4);
    }
  }
  return strength;
}

/** The autocorrelation peak, in frames, favouring moderate tempos. */
function beatPeriod(strength: Float64Array): number {
  let best = LIKELY_PERIOD;
  let bestScore = 0;
  for (let p = Math.ceil((60 * FRAMES_PER_SEC) / MAX_BPM); p <= (60 * FRAMES_PER_SEC) / MIN_BPM; p++) {
    let score = 0;
    for (let i = p; i < strength.length; i++) score += strength[i] * strength[i - p];
    score *= Math.exp(-0.5 * (Math.log2(p / LIKELY_PERIOD) / 0.6) ** 2);
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return best;
}

/** Dynamic programming (Ellis 2007): the frames with the most onset strength at roughly even spacing. */
function bestPath(strength: Float64Array, period: number): number[] {
  const total = new Float64Array(strength.length);
  const from = new Int32Array(strength.length).fill(-1);
  for (let i = 0; i < strength.length; i++) {
    let best = 0;
    for (let j = Math.max(0, i - 2 * period); j <= i - (period >> 1); j++) {
      const v = total[j] - TIGHTNESS * Math.log((i - j) / period) ** 2;
      if (v > best) {
        best = v;
        from[i] = j;
      }
    }
    total[i] = strength[i] + best;
  }
  let end = strength.length - 1;
  for (let i = Math.max(0, strength.length - 2 * period); i < strength.length; i++) if (total[i] > total[end]) end = i;
  const path: number[] = [];
  for (let i = end; i >= 0; i = from[i]) path.push(i);
  return path.reverse();
}
