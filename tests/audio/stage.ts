import type { ScoreNote } from '../../src/core/types';
import { RealFFT } from '../../src/core/input/mic/fft';
import { keyMechanics, normalise, roomTone } from './noises';
import { transcribe } from './pipeline';
import { waitOnMic } from './practice';
import { renderSalamander } from './salamander';
import { SR, laptopSpeaker, rng, synthPiano, type RenderNote } from './synth';

/**
 * How learners really play, heard from where they really sit: notes that overlap, chords, soft
 * notes after loud ones, the pedal, every key; right next to the laptop or across a noisy room.
 */

/** Where the microphone is. */
export interface Place {
  /** Reverberation time (s), and direct sound relative to the room's echo (dB): lower = further away. */
  rt60: number;
  direct: number;
  /** Loudest moment of the playing, room noise and the clack of the keys (dBFS). */
  peakDb: number;
  roomDb: number;
  clackDb: number;
}

export const PLACES = {
  'next to the keyboard': { rt60: 0.35, direct: 8, peakDb: -14, roomDb: -66, clackDb: -44 },
  'a metre away': { rt60: 0.45, direct: 1, peakDb: -26, roomDb: -66, clackDb: -56 },
  'across the room': { rt60: 0.5, direct: -5, peakDb: -34, roomDb: -64, clackDb: -64 },
  'a noisy room': { rt60: 0.5, direct: -3, peakDb: -32, roomDb: -55, clackDb: -62 },
} satisfies Record<string, Place>;

/** Direct sound, a few early reflections and a tail that gets duller as it fades. */
export function reverb(x: Float32Array, rt60: number, direct: number, seed = 5): Float32Array {
  const r = rng(seed);
  const len = Math.floor(rt60 * 1.1 * SR);
  const early = new Float64Array(len);
  for (let i = 0; i < 8; i++) {
    const t = 0.0015 + 0.028 * r() ** 1.3;
    early[Math.floor(t * SR)] += (r() < 0.5 ? -1 : 1) * 0.6 * Math.exp(-t * 40) * (0.5 + 0.5 * r());
  }
  const tail = new Float64Array(len);
  let low = 0;
  for (let i = Math.floor(0.006 * SR); i < len; i++) {
    const t = i / SR;
    const dull = 0.25 + 0.6 * (t / rt60);
    low = dull * low + (1 - dull) * (r() * 2 - 1);
    tail[i] = low * Math.min(1, t / 0.03) * Math.exp((-6.9 * t) / rt60);
  }
  const energy = (a: Float64Array) => a.reduce((s, v) => s + v * v, 0);
  const total = 10 ** (-direct / 10);
  const kEarly = Math.sqrt((0.4 * total) / energy(early));
  const kTail = Math.sqrt((0.6 * total) / energy(tail));
  const ir = early.map((v, i) => v * kEarly + tail[i] * kTail);
  ir[0] = 1;
  return convolve(x, ir);
}

function convolve(x: Float32Array, ir: Float64Array): Float32Array {
  let n = 1;
  while (n < ir.length * 2) n <<= 1;
  const fft = new RealFFT(n);
  const block = n - ir.length + 1;
  const half = () => new Float64Array(n / 2 + 1);
  const [hr, hi, re, im] = [half(), half(), half(), half()];
  const buf = new Float64Array(n);
  const y = new Float64Array(n);
  buf.set(ir);
  fft.forward(buf, hr, hi);
  const out = new Float32Array(x.length);
  for (let s = 0; s < x.length; s += block) {
    buf.fill(0);
    for (let i = 0; i < block && s + i < x.length; i++) buf[i] = x[s + i];
    fft.forward(buf, re, im);
    for (let b = 0; b < re.length; b++) {
      const a = re[b] * hr[b] - im[b] * hi[b];
      im[b] = re[b] * hi[b] + im[b] * hr[b];
      re[b] = a;
    }
    fft.inverse(re, im, y);
    for (let i = 0; i < n && s + i < x.length; i++) out[s + i] += y[i];
  }
  return out;
}

/** The performance through the keyboard's speakers, the room and the microphone. */
export function record(notes: RenderNote[], total: number, place: Place, seed = 5): Float32Array {
  const dry = renderSalamander(notes, total) ?? synthPiano(notes, total);
  const wet = normalise(reverb(laptopSpeaker(dry), place.rt60, place.direct, seed));
  const tone = roomTone(wet.length, seed + 20);
  const rms = Math.sqrt(tone.reduce((s, v) => s + v * v, 0) / tone.length);
  const clack = normalise(keyMechanics(notes, total, seed + 1));
  const db = (v: number) => 10 ** (v / 20);
  return wet.map((v, i) => db(place.peakDb) * v + (db(place.roomDb) / rms) * tone[i] + db(place.clackDb) * clack[i]);
}

export interface Scene {
  /** Keys struck together, and when. */
  events: { time: number; keys: number[] }[];
  notes: RenderNote[];
  total: number;
  /** The same events as a score, one per beat. */
  score: ScoreNote[];
}

interface Step {
  keys: number[];
  /** Seconds to the next step, and how long the keys are held. */
  gap: number;
  hold: number;
  velocity?: number;
}

function scene(steps: Step[], seed = 3): Scene {
  const r = rng(seed);
  const events: Scene['events'] = [];
  const notes: RenderNote[] = [];
  const score: ScoreNote[] = [];
  let t = 0.5;
  steps.forEach((s, i) => {
    events.push({ time: t, keys: s.keys });
    s.keys.forEach((midi, k) => {
      notes.push({ midi, start: t + (k ? 0.018 * r() : 0), dur: s.hold, velocity: (s.velocity ?? 0.6) * (0.9 + 0.2 * r()) });
      score.push({ id: `${i}-${k}`, midi, hand: 'R', measure: 0, startBeat: i, durationBeats: 1 });
    });
    t += s.gap;
  });
  return { events, notes, total: t + 0.8, score };
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const degree = (root: number, d: number) => root + 12 * Math.floor(d / 7) + MAJOR[((d % 7) + 7) % 7];

/** A tune that mostly moves by step, with a few leaps and repeated notes. */
function tune(n: number, seed: number, low = 48, high = 84): number[] {
  const r = rng(seed);
  let d = 7;
  return Array.from({ length: n }, () => {
    const k = r();
    d += k < 0.14 ? 0 : (r() < 0.5 ? -1 : 1) * (k < 0.72 ? 1 : 2 + Math.floor(r() * 3));
    while (degree(48, d) < low) d += 3;
    while (degree(48, d) > high) d -= 3;
    return degree(48, d);
  });
}

const UP_DOWN = [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0];
const line = (gap: number, hold: number, seed: number): Step[] => [...UP_DOWN.map((d) => degree(60, d)), ...UP_DOWN.map((d) => degree(48, d)), ...tune(20, seed)].map((m) => ({ keys: [m], gap, hold }));

export const SCENES: Record<string, () => Scene> = {
  'notes joined together (legato)': () => scene(line(0.4, 0.43, 1)),
  'fast legato': () => scene(line(0.16, 0.18, 2)),
  'short detached notes': () => scene(line(0.3, 0.08, 3)),
  'soft and loud notes mixed': () => {
    const r = rng(9);
    return scene(tune(45, 7, 50, 81).map((m, i) => ({ keys: [m], gap: 0.35, hold: 0.36, velocity: i % 5 === 4 ? 0.95 : 0.25 + 0.35 * r() })));
  },
  'the same key again and again': () => scene([48, 55, 60, 64, 67, 72, 79].flatMap((m) => [0.3, 0.45, 0.3, 0.2, 0.2, 0.3].map((gap) => ({ keys: [m], gap, hold: gap * 0.9 })))),
  'all 88 keys': () => scene(Array.from({ length: 88 }, (_, i) => ({ keys: [21 + ((i * 37) % 88)], gap: 0.4, hold: 0.38 }))),
  'two notes together': () => {
    const r = rng(12);
    return scene(Array.from({ length: 36 }, () => 48 + Math.floor(r() * 32)).map((m, i) => ({ keys: [m, m + [3, 4, 5, 7, 8, 9, 12][i % 7]], gap: 0.55, hold: 0.5 })));
  },
  'three and four note chords': () => {
    const r = rng(13);
    const shapes = [[0, 4, 7], [0, 3, 7], [0, 3, 8], [0, 5, 9], [0, 4, 7, 11], [0, 4, 7, 10], [0, 3, 7, 10]];
    return scene(Array.from({ length: 35 }, (_, i) => ({ root: 48 + Math.floor(r() * 24), shape: shapes[i % 7] })).map((c) => ({ keys: c.shape.map((x) => c.root + x), gap: 0.65, hold: 0.6 })));
  },
  'a tune over a held chord': () => {
    const top = tune(42, 16, 60, 84);
    const left = [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]];
    return scene(top.map((m, i) => (i % 6 ? { keys: [m], gap: 0.3, hold: 0.31 } : { keys: [...left[(i / 6) % 4], m], gap: 0.3, hold: 1.8 })));
  },
};

export interface SceneResult {
  /** Free play: share of the notes heard, and share of the notes reported that were played. */
  recall: number;
  precision: number;
  /** Wait mode: share of the events that moved the score on at the first try, and false wrong notes per event. */
  firstTry: number;
  falseWrong: number;
}

/** Plays a scene in free play and in wait mode. */
export function play(s: Scene, audio: Float32Array): SceneResult {
  const heard = transcribe(audio).events.filter((e) => e.kind === 'noteOn');
  const used = new Set<number>();
  for (const n of s.notes) {
    const i = heard.findIndex((e, k) => !used.has(k) && e.midi === n.midi && Math.abs(e.time - n.start) < 0.08);
    if (i >= 0) used.add(i);
  }
  const w = waitOnMic(s.score, audio, (i) => (s.events[i + 1]?.time ?? s.total) + 0.05);
  return { recall: used.size / s.notes.length, precision: used.size / Math.max(1, heard.length), firstTry: w.recognised / w.total, falseWrong: w.wrongs.length / w.total };
}
