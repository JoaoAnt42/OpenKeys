import { describe, expect, it } from 'vitest';
import { parseAbc } from '../../src/core/score/abc';
import { BUILT_IN_SONGS } from '../../src/core/content/songs';
import { ROOM_SOUNDS, keyMechanics, metronome, mix, normalise, room } from '../audio/noises';
import { playEvents, waitOnMic } from '../audio/practice';
import { renderSalamander } from '../audio/salamander';
import { SR, addReverb, laptopSpeaker, synthPiano, type RenderNote } from '../audio/synth';

const song = (id: string, version: 'easy' | 'full') => parseAbc(BUILT_IN_SONGS.find((s) => s.id === id)![version]!);
const PACE = { start: 1.5, gap: 0.7 };
const db = (x: number) => Math.pow(10, x / 20);

/** Keyboard speakers, a live room, a laptop microphone, room tone and the keys' own clack. */
function heard(performance: RenderNote[], total: number, peakDb: number, clackDb: number): Float32Array {
  const dry = renderSalamander(performance, total) ?? synthPiano(performance, total);
  const wet = normalise(addReverb(laptopSpeaker(dry), 0.45, 0.25)).map((v) => v * db(peakDb));
  return mix(wet, room(wet.length, -66, [{ x: keyMechanics(performance, total), peakDb: clackDb }]));
}

describe('wait mode through a laptop microphone', () => {
  const pieces = [
    ['one hand', song('ode', 'easy'), 'R', 30],
    ['two hands', song('ode', 'easy'), 'both', 30],
    ['left-hand triads', song('twinkle', 'full'), 'both', 30],
    ['moving left hand', song('minuetG', 'easy'), 'both', 30],
  ] as const;
  for (const [name, score, hands, count] of pieces) {
    it(`${name}: every event is recognised the first time`, () => {
      const p = playEvents(score, hands, count, PACE);
      for (const [peakDb, clackDb] of [[-12, -40], [-30, -50]]) {
        const r = waitOnMic(p.notes, heard(p.performance, p.total, peakDb, clackDb), PACE);
        expect(r.recognised, `${peakDb} dB`).toBeGreaterThanOrEqual(r.total - 1);
        expect(r.wrongs.length, `false wrong notes at ${peakDb} dB`).toBeLessThanOrEqual(1);
      }
    });
  }

  it('playing exactly on an audible metronome click still counts', () => {
    const p = playEvents(song('ode', 'easy'), 'R', 24, PACE);
    const clicks = metronome(Array.from({ length: 24 }, (_, i) => PACE.start + i * PACE.gap), p.total).map((v) => v * db(-22));
    const r = waitOnMic(p.notes, mix(heard(p.performance, p.total, -12, -45), clicks), PACE);
    expect(r.recognised).toBeGreaterThanOrEqual(r.total - 1);
    expect(r.wrongs.length).toBeLessThanOrEqual(1);
  });

  it('a wrong key is called wrong and does not move the score on', () => {
    const score = song('ode', 'easy');
    const p = playEvents(score, 'R', 12, PACE);
    const slip = p.performance.map((n, i) => (i === 5 ? { ...n, midi: n.midi + 1 } : n));
    const r = waitOnMic(p.notes, heard(slip, p.total, -12, -40), PACE);
    expect(r.wrongs.map((w) => w.midi)).toEqual([slip[5].midi]);
    expect(r.recognised).toBe(r.total - 1);
  });

  it('the room cannot play the piece', () => {
    const score = song('ode', 'easy');
    for (const [name, make] of Object.entries(ROOM_SOUNDS)) {
      const x = make(12);
      const r = waitOnMic(score.notes, room(x.length + SR, -66, [{ x, peakDb: -25, at: 1 }]));
      const allowed = name === 'speech' || name === 'creaks' ? 3 : 0;
      expect(r.hits.length + r.wrongs.length, name).toBeLessThanOrEqual(allowed);
    }
  });
});
