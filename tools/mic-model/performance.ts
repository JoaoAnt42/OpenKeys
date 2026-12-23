import type { RenderNote } from '../../tests/audio/synth';
import { between, pick, whole, type Rand } from './random';

/** Random playing: lines, chords, two hands, arpeggios, repeated keys, with every kind of touch. */

const CHORDS = [
  [0, 4, 7], [0, 3, 7], [0, 3, 8], [0, 5, 9], [0, 4, 9], [0, 5, 8], [0, 4, 7, 10], [0, 4, 7, 11], [0, 3, 7, 10],
  [0, 7], [0, 12], [0, 4], [0, 3], [0, 5], [0, 9], [0, 8], [0, 7, 12], [0, 4, 7, 12], [0, 2, 7], [0, 3, 6, 9],
  [0, 2], [0, 1], [0, 6], [0, 10], [0, 16], [0, 19], [0, 24],
];
const STYLES = ['line', 'line', 'line', 'chords', 'chords', 'two hands', 'two hands', 'two hands', 'random', 'repeat', 'arpeggio'] as const;

export function perform(r: Rand, total: number): { notes: RenderNote[]; pedal: boolean } {
  const notes: RenderNote[] = [];
  const style = pick(r, STYLES);
  const pedal = r() < (style === 'arpeggio' ? 0.6 : 0.15);
  const loudness = between(r, 0.25, 0.8);
  const spread = between(r, 0.05, 0.3);
  const velocity = () => Math.min(1, Math.max(0.15, loudness + between(r, -spread, spread) + (r() < 0.06 ? between(r, -0.3, 0.3) : 0)));
  // Held share of the time to the next note: from staccato to overlapping.
  const legato = pick(r, [0.25, 0.5, 0.8, 1, 1.05, 1.15, 1.3]);
  const lowest = r() < 0.25 ? 21 : 36;
  const highest = r() < 0.25 ? 108 : 90;
  const end = total - 0.4;
  const gap = between(r, 0.12, 0.65);

  const line = (from: number, step: number, low: number, high: number) => {
    let key = whole(r, low, high);
    for (let t = from; t < end; ) {
      const k = r();
      key += k < 0.13 ? 0 : k < 0.7 ? pick(r, [-2, -1, 1, 2]) : whole(r, -9, 9);
      if (r() < 0.05) key = whole(r, low, high);
      if (key < low) key = low + whole(r, 0, 5);
      if (key > high) key = high - whole(r, 0, 5);
      const g = step * pick(r, [1, 1, 1, 1, 0.5, 2]);
      notes.push({ midi: key, start: t, dur: Math.max(0.05, g * legato * between(r, 0.9, 1.1)), velocity: velocity() });
      t += g * between(r, 0.93, 1.07);
    }
  };
  const chords = (from: number, step: number, low: number, high: number) => {
    for (let t = from; t < end; t += step * between(r, 0.95, 1.05)) {
      const c = pick(r, CHORDS);
      const root = Math.min(whole(r, low, high), 108 - c[c.length - 1]);
      const v = velocity();
      const roll = r() < 0.2 ? 0.05 : 0.02;
      const dur = step * legato * between(r, 0.85, 1.1);
      // Beginners' chords are uneven: one finger is often far softer than the others.
      const softest = r() < 0.4 ? 0.35 : 0.75;
      for (const x of c) notes.push({ midi: root + x, start: t + r() * roll, dur, velocity: Math.min(1, v * between(r, softest, 1.25)) });
    }
  };

  if (style === 'line') line(between(r, 0.2, 0.9), gap, r() < 0.4 ? lowest : 48, r() < 0.4 ? highest : 84);
  else if (style === 'chords') chords(between(r, 0.2, 0.9), between(r, 0.3, 1), 40, 76);
  else if (style === 'two hands') {
    line(0.4, gap, 57, highest);
    if (r() < 0.5) chords(0.4, gap * pick(r, [2, 4]), 33, 52);
    else line(0.4, gap * pick(r, [1, 2, 4]), 30, 55);
  } else if (style === 'random') {
    for (let i = Math.floor(total * between(r, 2, 9)); i > 0; i--) notes.push({ midi: whole(r, lowest, highest), start: between(r, 0.3, end), dur: between(r, 0.08, 1.5), velocity: velocity() });
  } else if (style === 'repeat') {
    for (let t = 0.5; t < end; ) {
      const c = r() < 0.6 ? [0] : pick(r, CHORDS);
      const root = whole(r, 40, 80);
      const step = between(r, 0.11, 0.5);
      const dur = step * between(r, 0.3, 0.98);
      for (let i = whole(r, 2, 8); i > 0 && t < end; i--, t += step) {
        const v = velocity();
        for (const x of c) notes.push({ midi: root + x, start: t + r() * 0.015, dur, velocity: v });
      }
    }
  } else {
    for (let t = 0.4; t < end; ) {
      const c = pick(r, CHORDS.slice(0, 9));
      const root = whole(r, 36, 72);
      const step = between(r, 0.1, 0.35);
      for (let i = 0; i < 8 && t < end; i++, t += step) notes.push({ midi: root + c[i % c.length] + 12 * (Math.floor(i / c.length) % 3), start: t, dur: step * 1.1, velocity: velocity() });
    }
  }
  return { notes: playable(notes), pedal };
}

/** One finger per key: a key is let go before it is struck again, and not struck twice at once. */
function playable(all: RenderNote[]): RenderNote[] {
  const last = new Map<number, RenderNote>();
  const out: RenderNote[] = [];
  for (const n of [...all].sort((a, b) => a.start - b.start)) {
    n.midi = Math.max(21, Math.min(108, n.midi));
    const before = last.get(n.midi);
    if (before && n.start - before.start < 0.09) continue;
    if (before) before.dur = Math.min(before.dur, n.start - before.start - 0.012);
    last.set(n.midi, n);
    out.push(n);
  }
  return out;
}
