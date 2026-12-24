import { loadSample } from '../../tests/audio/salamander';
import { SR, type RenderNote } from '../../tests/audio/synth';
import { between, db, whole, type Rand } from './random';

/** The instruments the model learns from: a sampled grand piano and synthetic tones with a random character. */

const NAMES: Record<number, string> = { 0: 'C', 3: 'D#', 6: 'F#', 9: 'A' };

/** The velocity each recorded layer stands for. */
const LAYER_VELOCITY: Record<number, number> = { 4: 0.22, 8: 0.45, 12: 0.7, 16: 0.92 };

function layerFor(velocity: number): number {
  return velocity < 0.3 ? 4 : velocity < 0.55 ? 8 : velocity < 0.8 ? 12 : 16;
}

/** Fades a note out when its key is let go, or when the same string is struck again. */
function damper(note: RenderNote, notes: RenderNote[], pedal: boolean) {
  const again = notes.reduce((t, m) => (m.midi === note.midi && m.start > note.start ? Math.min(t, m.start) : t), Infinity) - note.start;
  const held = pedal ? Infinity : note.dur;
  // The top strings of a piano have no dampers.
  const speed = note.midi >= 90 ? 6 : 35;
  return (t: number) => (t > held ? Math.exp(-(t - held) * speed) : 1) * (t > again ? Math.exp(-(t - again) * 120) : 1);
}

export interface Voicing {
  /** Playback rate for the instrument's tuning. */
  tune: number;
  /** Borrow the sample of a key this far away: another timbre at the same pitch. */
  borrow: number;
  pedal: boolean;
  /** Gain of each key: on real instruments, in real rooms, some keys are louder than others. */
  balance?: number[];
}

export function sampledPiano(notes: RenderNote[], total: number, v: Voicing): Float32Array {
  const out = new Float32Array(Math.ceil(total * SR));
  for (const n of notes) {
    const want = Math.max(21, Math.min(108, n.midi + v.borrow));
    let key = 60;
    for (let m = 21; m <= 108; m++) if (NAMES[m % 12] && Math.abs(m - want) < Math.abs(key - want)) key = m;
    const layer = layerFor(n.velocity ?? 0.6);
    const gain = Math.pow((n.velocity ?? 0.6) / LAYER_VELOCITY[layer], 1.4) * (v.balance?.[n.midi - 21] ?? 1);
    const a = loadSample(layer, `${NAMES[key % 12]}${Math.floor(key / 12) - 1}`);
    if (!a) throw new Error('The Salamander samples are missing: run npm install, and install ffmpeg.');
    const rate = Math.pow(2, (n.midi - key) / 12) * v.tune;
    const fade = damper(n, notes, v.pedal);
    const from = Math.floor(n.start * SR);
    for (let i = 0; from + i < out.length; i++) {
      const p = i * rate;
      const k = Math.floor(p);
      if (k + 1 >= a.length) break;
      const e = fade(i / SR);
      if (e < 1e-4) break;
      out[from + i] += gain * e * (a[k] + (a[k + 1] - a[k]) * (p - k));
    }
  }
  return out;
}

/** Additive tones: anything from an upright to an electric piano, decided once per recording. */
export function syntheticPiano(r: Rand, notes: RenderNote[], total: number, pedal: boolean): Float32Array {
  const out = new Float32Array(Math.ceil(total * SR));
  const tilt = between(r, 0.7, 2);
  const stiffness = Math.pow(10, between(r, -4.6, -3.3));
  const decay = between(r, 0.4, 1.4);
  const detune = Math.pow(2, between(r, 0, 1.2) / 1200);
  const evenPartials = r() < 0.2 ? between(r, 0.2, 0.7) : 1;
  const hammer = between(r, 0, 0.5);
  const bass = between(r, 0.1, 1);
  const partials = r() < 0.2 ? 7 : 18;
  const character = Array.from({ length: 200 }, () => between(r, 0.35, 1.3));
  for (const n of notes) {
    const f0 = 440 * Math.pow(2, (n.midi - 69) / 12);
    const v = n.velocity ?? 0.6;
    const B = stiffness * Math.pow(2, (n.midi - 60) / 13);
    const gain = 0.25 * Math.pow(v, 1.6);
    const register = 0.6 + 36 / (130 - n.midi);
    const fade = damper(n, notes, pedal);
    const from = Math.floor(n.start * SR);
    const length = Math.min(out.length - from, Math.floor(Math.min((pedal ? 99 : n.dur) + 0.25, 4) * SR));
    const envelope = Float32Array.from({ length }, (_, i) => Math.min(1, i / 96) * fade(i / SR));
    for (let k = 1; k <= partials; k++) {
      const f = f0 * k * Math.sqrt(1 + B * k * k);
      if (f > 9000) break;
      let a = Math.pow(k, -tilt * (1.35 - 0.6 * v)) * character[(n.midi * 7 + k * 13) % 200] * (k % 2 ? 1 : evenPartials);
      if (n.midi < 45 && k < 3) a *= bass;
      // Two strings, slightly apart, one ringing on longer: the double decay of a real piano.
      const slow = decay * register * (0.6 + 0.5 * k);
      const phase = r() * 6.28;
      for (const [level, rate, w, p] of [
        [0.75, slow, (2 * Math.PI * f) / SR, phase],
        [0.3, slow * 0.25, (2 * Math.PI * f * detune) / SR, phase + r()],
      ]) {
        const c = 2 * Math.cos(w);
        const drop = Math.exp(-rate / SR);
        let y1 = Math.sin(p - w);
        let y2 = Math.sin(p - 2 * w);
        let e = level * a * gain;
        for (let i = 0; i < length; i++) {
          const y = c * y1 - y2;
          y2 = y1;
          y1 = y;
          e *= drop;
          out[from + i] += envelope[i] * e * y;
        }
      }
    }
    let low = 0;
    for (let i = 0; i < 900 && from + i < out.length; i++) {
      low = 0.8 * low + 0.2 * (r() * 2 - 1);
      out[from + i] += hammer * gain * low * Math.exp(-i / 200);
    }
  }
  return out;
}

/** A sampled piano most of the time, sometimes layered with a synthetic one as digital pianos do. */
export function anyPiano(r: Rand, notes: RenderNote[], total: number, pedal: boolean): Float32Array {
  if (r() >= 0.65) return syntheticPiano(r, notes, total, pedal);
  const uneven = r() < 0.6 ? between(r, 0, 9) : 0;
  const balance = Array.from({ length: 88 }, () => db(between(r, -uneven, 0)));
  const x = sampledPiano(notes, total, { tune: Math.pow(2, between(r, -13, 13) / 1200), borrow: r() < 0.5 ? 0 : whole(r, -4, 4), pedal, balance });
  if (r() < 0.15) {
    const layer = syntheticPiano(r, notes, total, pedal);
    const k = between(r, 0.1, 0.6);
    for (let i = 0; i < x.length; i++) x[i] += k * layer[i];
  }
  return x;
}
