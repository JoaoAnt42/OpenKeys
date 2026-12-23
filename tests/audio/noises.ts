import { SR, rng, type RenderNote } from './synth';

/**
 * Everyday room sounds (deterministic, synthetic): what a laptop microphone hears when nobody is
 * playing. Each generator returns `sec` seconds normalised to a peak level of 1; `room` sets the level.
 */

type Rand = () => number;

/** Two-pole resonator, for coloured clicks, knocks and formants. */
function resonator(freq: number, bw: number) {
  const r = Math.exp((-Math.PI * bw) / SR);
  const a1 = 2 * r * Math.cos((2 * Math.PI * freq) / SR);
  const a2 = -r * r;
  const g = (1 - r * r) * Math.sin((2 * Math.PI * freq) / SR);
  let y1 = 0;
  let y2 = 0;
  return (x: number) => {
    const y = g * x + a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

export function normalise(x: Float32Array): Float32Array {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  return p > 0 ? x.map((v) => v / p) : x;
}

/** A short noise burst exciting some resonances (key click, knock, clap). */
function burst(out: Float32Array, t: number, rand: Rand, o: { decay: number; res: [number, number, number][]; gain?: number }) {
  const rs = o.res.map(([f, bw, g]) => ({ run: resonator(f, bw), g }));
  const s0 = Math.floor(t * SR);
  const n = Math.floor(o.decay * 10 * SR);
  for (let i = 0; i < n && s0 + i < out.length; i++) {
    const e = (rand() * 2 - 1) * Math.exp(-i / (o.decay * SR));
    let y = 0;
    for (const r of rs) y += r.g * r.run(e);
    out[s0 + i] += (o.gain ?? 1) * y;
  }
}

export function typing(sec: number, seed = 21): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(sec * SR);
  for (let t = 0.3; t < sec - 0.3; t += 0.09 + r() * 0.2 + (r() < 0.08 ? 0.8 : 0)) {
    const f = 1500 + r() * 2500;
    burst(out, t, r, { decay: 0.004, res: [[f, 700, 1], [220 + r() * 120, 90, 1.2]], gain: 0.6 + r() * 0.4 });
    burst(out, t + 0.06 + r() * 0.03, r, { decay: 0.003, res: [[f * 1.2, 900, 0.6]], gain: 0.5 });
  }
  return normalise(out);
}

/** Taps on the desk, footsteps, a door: damped low resonances. */
export function knocks(sec: number, seed = 22): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(sec * SR);
  for (let t = 0.4; t < sec - 0.5; t += 0.25 + r() * 0.9) {
    const f = 90 + r() * 320;
    burst(out, t, r, { decay: 0.006, res: [[f, 25 + r() * 40, 1], [f * 2.3, 60, 0.6], [f * 3.9, 120, 0.3]], gain: 0.5 + r() * 0.5 });
  }
  return normalise(out);
}

export function claps(sec: number, seed = 23): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(sec * SR);
  for (let t = 0.4; t < sec - 0.3; t += 0.3 + r() * 0.7) burst(out, t, r, { decay: 0.012, res: [[900 + r() * 900, 500, 1], [2600, 900, 0.6]], gain: 0.6 + r() * 0.4 });
  return normalise(out);
}

/** Talking nearby: a gliding glottal source through moving formants, with consonant noise and pauses. */
export function speech(sec: number, seed = 24, base = 125): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(sec * SR);
  const vowels = [[730, 1090, 2440], [270, 2290, 3010], [300, 870, 2240], [530, 1840, 2480], [570, 840, 2410]];
  let t = 0.3;
  while (t < sec - 0.6) {
    if (r() < 0.45) {
      const n = Math.floor((0.04 + r() * 0.06) * SR);
      const hp = resonator(3000 + r() * 3000, 2500);
      for (let i = 0, s = Math.floor(t * SR); i < n && s + i < out.length; i++) out[s + i] += 0.35 * hp((r() * 2 - 1) * Math.sin((Math.PI * i) / n));
      t += n / SR;
    }
    const dur = 0.09 + r() * 0.2;
    const v = vowels[Math.floor(r() * vowels.length)];
    const forms = v.map((f, i) => resonator(f, 70 + 40 * i));
    const f0 = base * (0.8 + r() * 0.6);
    const f1 = f0 * (0.8 + r() * 0.4);
    let ph = 0;
    const n = Math.floor(dur * SR);
    for (let i = 0, s = Math.floor(t * SR); i < n && s + i < out.length; i++) {
      const k = i / n;
      ph += (f0 + (f1 - f0) * k) / SR;
      if (ph >= 1) ph -= 1;
      const g = (ph < 0.6 ? Math.sin((Math.PI * ph) / 0.6) : 0) - 0.38 + 0.05 * (r() * 2 - 1);
      const env = Math.sin(Math.PI * Math.min(1, k * 1.02)) ** 0.6;
      out[s + i] += env * (forms[0](g) + 0.6 * forms[1](g) + 0.3 * forms[2](g));
    }
    t += dur + (r() < 0.15 ? 0.25 + r() * 0.5 : 0.01 + r() * 0.05);
  }
  return normalise(out);
}

/** Fan, fridge or air conditioner: mains hum plus fluctuating broadband noise. */
export function fan(sec: number, seed = 25): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(sec * SR);
  let lp = 0;
  let mod = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const w = r() * 2 - 1;
    lp = 0.96 * lp + 0.04 * w;
    mod = 0.99995 * mod + 0.00005 * (r() * 2 - 1);
    out[i] = (1 + 25 * mod) * (lp + 0.05 * w) + 0.05 * Math.sin(2 * Math.PI * 100 * t) + 0.025 * Math.sin(2 * Math.PI * 200 * t) + 0.012 * Math.sin(2 * Math.PI * 300 * t);
  }
  return normalise(out);
}

/** Chair creaks and door hinges: short gliding squeaks with harmonics. */
export function creaks(sec: number, seed = 26): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(sec * SR);
  for (let t = 0.4; t < sec - 0.7; t += 0.5 + r() * 0.9) {
    const n = Math.floor((0.08 + r() * 0.3) * SR);
    const f0 = 250 + r() * 900;
    const f1 = f0 * (0.6 + r());
    let ph = 0;
    for (let i = 0, s = Math.floor(t * SR); i < n; i++) {
      const k = i / n;
      ph += (f0 + (f1 - f0) * k + 30 * Math.sin(k * 90)) / SR;
      out[s + i] += Math.sin(Math.PI * k) * (Math.sin(2 * Math.PI * ph) + 0.5 * Math.sin(4 * Math.PI * ph) + 0.3 * (r() * 2 - 1));
    }
  }
  return normalise(out);
}

/** Steady background noise of a quiet room (pinkish, with faint mains hum). RMS 1 before scaling. */
export function roomTone(n: number, seed = 27): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(n);
  let lp = 0;
  let e = 0;
  for (let i = 0; i < n; i++) {
    const w = (r() * 2 - 1) * 1.7;
    lp = 0.97 * lp + 0.03 * w;
    out[i] = 0.35 * w + 3 * lp + 0.15 * Math.sin((2 * Math.PI * 100 * i) / SR);
    e += out[i] * out[i];
  }
  const g = 1 / Math.sqrt(e / n);
  return out.map((v) => v * g);
}

/** The keyboard's own mechanics: a thud when a key bottoms out and a clack when it comes back up. */
export function keyMechanics(notes: RenderNote[], total: number, seed = 28): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(Math.ceil(total * SR));
  for (const n of notes) {
    burst(out, n.start - 0.004 + r() * 0.006, r, { decay: 0.005, res: [[140 + r() * 90, 60, 1], [900 + r() * 600, 500, 0.4]], gain: 0.7 + r() * 0.3 });
    burst(out, n.start + n.dur + r() * 0.02, r, { decay: 0.004, res: [[260 + r() * 140, 90, 0.8], [1400 + r() * 800, 700, 0.5]], gain: 0.5 + r() * 0.3 });
  }
  return normalise(out);
}

/** The app's own metronome (playback/metronome.ts) as the microphone hears it: 30 ms square blips. */
export function metronome(times: readonly number[], total: number): Float32Array {
  const out = new Float32Array(Math.ceil(total * SR));
  times.forEach((t, b) => {
    const f = b % 4 === 0 ? 1760 : 1100;
    const s = Math.floor(t * SR);
    for (let i = 0; i < 0.04 * SR && s + i < out.length; i++) {
      let v = 0;
      for (let k = 1; k * f < 12000; k += 2) v += Math.sin((2 * Math.PI * k * f * i) / SR) / k;
      out[s + i] += v * Math.exp(-i / (0.009 * SR)) * Math.min(1, i / 24);
    }
  });
  return normalise(out);
}

export const ROOM_SOUNDS: Record<string, (sec: number, seed?: number) => Float32Array> = { typing, knocks, claps, speech, fan, creaks };

const db = (x: number) => Math.pow(10, x / 20);

/** Room tone at `roomDb` (RMS dBFS) plus any sounds at a peak level (dBFS). */
export function room(n: number, roomDb: number, layers: { x: Float32Array; peakDb: number; at?: number }[] = []): Float32Array {
  const out = roomTone(n).map((v) => v * db(roomDb));
  for (const l of layers) {
    const g = db(l.peakDb);
    const s = Math.floor((l.at ?? 0) * SR);
    for (let i = 0; i < l.x.length && s + i < n; i++) out[s + i] += g * l.x[i];
  }
  return out;
}

export function mix(...xs: Float32Array[]): Float32Array {
  const out = new Float32Array(Math.max(...xs.map((x) => x.length)));
  for (const x of xs) for (let i = 0; i < x.length; i++) out[i] += x[i];
  return out;
}
