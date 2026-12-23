import { claps, creaks, fan, keyMechanics, knocks, metronome, normalise, roomTone, speech, typing } from '../../tests/audio/noises';
import { reverb } from '../../tests/audio/stage';
import { SR, type RenderNote } from '../../tests/audio/synth';
import { between, db, pick, whole, type Rand } from './random';

/** What happens to the sound between the piano and the analysis: speakers, room, microphone, other people. */

function filter(x: Float32Array, type: 'highpass' | 'lowpass' | 'peak', f: number, q: number, gain = 0): Float32Array {
  const w = (2 * Math.PI * f) / SR;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const A = Math.pow(10, gain / 40);
  const [b0, b1, b2, a0, a2] =
    type === 'highpass'
      ? [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, 1 - alpha]
      : type === 'lowpass'
        ? [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + alpha, 1 - alpha]
        : [1 + alpha * A, -2 * c, 1 - alpha * A, 1 + alpha / A, 1 - alpha / A];
  const out = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 + 2 * c * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/** The keyboard's speakers, a room of any size with the microphone near or far, an overdriven input now and then. */
export function throughRoom(r: Rand, dry: Float32Array): Float32Array {
  let x = filter(dry, 'highpass', Math.pow(10, between(r, 1.7, 2.45)), 0.7);
  for (let i = whole(r, 1, 4); i > 0; i--) x = filter(x, 'peak', Math.pow(10, between(r, 2.1, 3.7)), between(r, 0.7, 3), between(r, -10, 9));
  x = filter(x, 'lowpass', Math.pow(10, between(r, 3.5, 4.25)), 0.7);
  if (r() < 0.9) x = reverb(x, between(r, 0.2, 0.75), between(r, -8, 14), whole(r, 1, 1e6));
  x = normalise(x);
  if (r() < 0.12) {
    const drive = between(r, 1.5, 4);
    x = normalise(x.map((v) => Math.tanh(drive * v)));
  }
  return x;
}

const VOWELS = [
  [730, 1090, 2440], [270, 2290, 3010], [300, 870, 2240], [530, 1840, 2480], [660, 1720, 2410], [570, 840, 2410],
  [440, 1020, 2240], [490, 1350, 1690], [640, 1190, 2390], [390, 1990, 2550], [250, 1200, 2200], [280, 1700, 2600],
];

/**
 * Somebody talking or singing: glottal pulses through moving resonances of the vocal tract, with sentence
 * melody, jitter, consonants and pauses. A voice is the sound most easily mistaken for a piano.
 */
export function voice(r: Rand, sec: number): Float32Array {
  const out = new Float32Array(Math.ceil(sec * SR));
  const base = Math.pow(10, between(r, 1.88, 2.5));
  const size = between(r, 0.85, 1.25) * (base > 170 ? 1.12 : 1);
  const sings = r() < 0.2;
  const breath = between(r, 0.005, 0.08);
  const jitter = between(r, 0.002, 0.02);
  const melody = between(r, 1, 7) * (r() < 0.25 ? 0.25 : 1);
  const rate = between(r, 2.8, 7);
  const dull = between(r, 0.05, 0.8);
  const formant = [500, 1500, 2500, 3500];
  const state = formant.map(() => [0, 0]);
  let t = between(r, 0.1, 0.8);
  let phase = 0;
  let wobble = 0;
  let low = 0;
  let f0 = base;
  let spoken = 0;
  let sentence = between(r, 1.2, 4);
  while (t < sec - 0.3) {
    if (spoken > sentence) {
      t += between(r, 0.15, 1.1);
      spoken = 0;
      sentence = between(r, 0.8, 4);
      f0 = base * Math.pow(2, between(r, 0, melody) / 12);
    }
    const consonant = consonantAt(r, out, t);
    const length = sings ? between(r, 0.2, 1.4) : between(r, 0.5, 1.4) / rate;
    const vowel = pick(r, VOWELS);
    const second = r() < 0.3 ? pick(r, VOWELS) : vowel;
    const semitones = sings ? pick(r, [0, 2, 4, 5, 7, 9, 12]) : between(r, -melody * 0.5, melody) - 1.2 * spoken;
    const target = base * Math.pow(2, semitones / 12);
    const glide = sings ? between(r, 0.02, 0.08) : between(r, 0.04, 0.25);
    const vibrato = sings ? between(r, 0, 0.6) : 0;
    const loud = between(r, 0.35, 1);
    const width = r() < 0.15 ? 1.7 : 1;
    const from = Math.floor((t + consonant) * SR);
    const n = Math.floor(length * SR);
    const attack = between(r, 0.008, 0.05) * SR;
    const release = between(r, 0.02, 0.08) * SR;
    let wander = 1;
    for (let i = 0; i < n && from + i < out.length; i++) {
      if (i % 48 === 0) {
        const v = i < n / 2 ? vowel : second;
        for (let k = 0; k < 4; k++) formant[k] += ((k < 3 ? v[k] : 3500) * size - formant[k]) * 0.03;
        f0 += ((target - f0) * 0.001) / glide;
        wobble += (6.283 * 5.5 * 48) / SR;
      }
      phase += (f0 * wander * Math.pow(2, (vibrato * Math.sin(wobble)) / 12)) / SR;
      if (phase >= 1) {
        phase -= 1;
        wander = 1 + jitter * (r() * 2 - 1);
      }
      // The glottis opens slowly and snaps shut.
      const flow = phase < 0.6 ? Math.sin((Math.PI * phase) / 0.6) * (phase < 0.42 ? 0.35 : -1) : 0;
      low = dull * low + (1 - dull) * flow;
      const source = low + breath * (r() * 2 - 1) * (phase < 0.6 ? 1 : 0.3);
      let y = 0;
      for (let k = 0; k < 4; k++) {
        const q = Math.exp((-Math.PI * [70, 100, 150, 250][k] * width) / SR);
        const o = 2 * q * Math.cos((2 * Math.PI * formant[k]) / SR) * state[k][0] - q * q * state[k][1] + source * (1 - q) * 8;
        state[k][1] = state[k][0];
        state[k][0] = o;
        y += o * [1, -0.8, 0.6, -0.45][k];
      }
      out[from + i] += loud * y * Math.min(1, i / attack, (n - i) / release);
    }
    t += consonant + length * between(r, 0.85, 1) + (sings ? between(r, 0, 0.15) : 0);
    spoken += consonant + length;
  }
  return normalise(filter(filter(out, 'peak', between(r, 1500, 5000), 0.8, between(r, -4, 12)), 'highpass', between(r, 60, 200), 0.7));
}

/** Writes an "s", a "t" or nothing; returns how long it takes (s). */
function consonantAt(r: Rand, out: Float32Array, t: number): number {
  const kind = r();
  if (kind >= 0.6) return 0;
  const length = between(r, 0.02, 0.12);
  const from = Math.floor(t * SR);
  const n = Math.floor(length * SR);
  if (kind < 0.35) {
    const q = Math.exp((-Math.PI * between(r, 500, 2500)) / SR);
    const c = 2 * q * Math.cos((2 * Math.PI * between(r, 1800, 7500)) / SR);
    const gain = between(r, 0.02, 0.5) * (1 - q) * 3;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < n && from + i < out.length; i++) {
      const y = gain * (r() * 2 - 1) + c * y1 - q * q * y2;
      y2 = y1;
      y1 = y;
      out[from + i] += y * Math.sin((Math.PI * i) / n);
    }
  } else {
    const burst = Math.floor(0.012 * SR);
    const gain = between(r, 0.05, 0.4);
    let low = 0;
    for (let i = 0; i < burst; i++) {
      low += 0.35 * ((r() * 2 - 1) * Math.exp(-i / 140) - low);
      const at = from + n - burst + i;
      if (at >= 0 && at < out.length) out[at] += gain * low;
    }
  }
  return length;
}

/** Humming or whistling: a gliding tone with few overtones. */
function humming(r: Rand, sec: number): Float32Array {
  const out = new Float32Array(Math.ceil(sec * SR));
  const whistles = r() < 0.4;
  let phase = 0;
  for (let t = 0.3; t < sec - 1; ) {
    const length = between(r, 0.15, 0.9);
    const f0 = whistles ? between(r, 600, 1800) : between(r, 100, 420);
    const scoop = between(r, -3, 3);
    const vibrato = between(r, 0.1, 0.7);
    const rate = between(r, 4, 7);
    for (let i = 0; i < length * SR; i++) {
      const u = i / SR;
      phase += (2 * Math.PI * f0 * Math.pow(2, (scoop * Math.exp(-u * 12) + vibrato * Math.sin(2 * Math.PI * rate * u)) / 12)) / SR;
      let s = Math.sin(phase);
      if (!whistles) s += 0.6 * Math.sin(2 * phase) + 0.35 * Math.sin(3 * phase) + 0.2 * Math.sin(4 * phase);
      const at = Math.floor((t + u) * SR);
      if (at < out.length) out[at] += Math.min(1, u / 0.03, (length - u) / 0.05) * s;
    }
    t += length + between(r, 0.02, 0.6);
  }
  return normalise(out);
}

function disturbance(r: Rand, sec: number): Float32Array {
  const seed = whole(r, 100, 1e6);
  const kind = whole(r, 0, 15);
  if (kind < 7) return voice(r, sec);
  if (kind < 9) return humming(r, sec);
  if (kind === 9) return speech(sec, seed, between(r, 85, 260));
  if (kind === 10) {
    const beat = between(r, 0.3, 0.8);
    return metronome(Array.from({ length: Math.floor((sec - 1) / beat) }, (_, i) => 0.5 + i * beat), sec);
  }
  return [typing, knocks, claps, fan, creaks][kind - 11](sec, seed);
}

/** The finished microphone recording. `notes` empty = nobody is playing. */
export function microphone(r: Rand, piano: Float32Array, notes: RenderNote[], sec: number): Float32Array {
  const n = piano.length;
  const playing = notes.length > 0;
  const peakDb = between(r, -40, -4);
  const roomDb = Math.min(between(r, -78, -48), peakDb - 20);
  const tone = roomTone(n, whole(r, 1, 1e6));
  const rms = Math.sqrt(tone.reduce((s, v) => s + v * v, 0) / n);
  const hiss = r() < 0.4 ? r() * db(roomDb) : 0;
  let x: Float32Array = piano.map((v, i) => db(peakDb) * v + (db(roomDb) / rms) * tone[i] + hiss * (r() * 2 - 1));
  const add = (y: Float32Array, level: number) => {
    for (let i = 0; i < n && i < y.length; i++) x[i] += db(level) * y[i];
  };
  if (playing && r() < 0.75) add(normalise(keyMechanics(notes, sec, whole(r, 1, 1e6))), peakDb - between(r, 12, 40));
  if (!playing || r() < 0.3) {
    for (let k = whole(r, 1, 2); k > 0; k--) {
      const y = disturbance(r, sec);
      const heard = r() < 0.7 ? normalise(reverb(y, between(r, 0.2, 0.6), between(r, -3, 10), whole(r, 1, 1e6))) : y;
      add(heard, playing ? Math.max(-60, peakDb - between(r, 6, 35)) : between(r, -50, -5));
    }
  }
  if (r() < 0.12) x = automaticGain(r, x);
  // Bluetooth and phone microphones stop well below 8 kHz.
  if (r() < 0.1) x = filter(filter(x, 'lowpass', between(r, 3500, 7500), 0.7), 'lowpass', 7600, 0.9);
  return x;
}

/** Some microphones turn themselves up and down whatever the browser asks for. */
function automaticGain(r: Rand, x: Float32Array): Float32Array {
  const strength = between(r, 0.1, 0.4);
  const target = db(between(r, -30, -18));
  let energy = 0;
  let gain = 1;
  return x.map((v) => {
    energy += (v * v - energy) * 2e-4;
    const wanted = Math.min(8, Math.max(0.2, target / Math.sqrt(energy + 1e-9)));
    gain += (Math.pow(wanted, strength) - gain) * 5e-5;
    return Math.max(-1, Math.min(1, v * gain));
  });
}
