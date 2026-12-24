import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderSalamander, ffmpegAvailable } from '../audio/salamander';
import { ROOM_SOUNDS, mix, room } from '../audio/noises';
import { SR, gain, synthPiano } from '../audio/synth';
import { writeWav } from '../audio/wav';

const save = (name: string, audio: Float32Array) => writeWav(join(process.cwd(), 'tests', 'fixtures', 'generated', `${name}.wav`), audio, SR);

/** Generates the WAVs used by the Playwright fake-microphone tests (e2e/mic.spec.ts). */
describe('fixture generation', () => {
  it('writes the e2e mic WAV', () => {
    // C4 D4 E4 F4 G4, then E4 repeated 4x quickly; then 1 s silence (Chrome loops the file).
    const seq = [60, 62, 64, 65, 67].map((m, i) => ({ midi: m, start: 0.5 + i * 0.45, dur: 0.35, velocity: 0.7 }));
    for (let i = 0; i < 4; i++) seq.push({ midi: 64, start: 3 + i * 0.15, dur: 0.1, velocity: 0.7 });
    const total = 4.6;
    const audio = (ffmpegAvailable() && renderSalamander(seq, total)) || synthPiano(seq, total);
    // With the hiss of a microphone: exact silence means that the browser lost sound.
    save('mic-melody', mix(audio, room(audio.length, -66, [])));
    expect(audio.length).toBeGreaterThan(0);
  });

  it('writes a busy room without a piano', () => {
    const layers = ['typing', 'knocks', 'claps', 'fan'].map((k, i) => ({ x: ROOM_SOUNDS[k](6), peakDb: -18 - 3 * i, at: 0.2 * i }));
    save('mic-room', room(7 * SR, -62, layers));
  });

  it('writes middle C over and over, in a room with typing', () => {
    const notes = Array.from({ length: 6 }, (_, i) => ({ midi: 60, start: 0.4 + i, dur: 0.8, velocity: 0.6 }));
    const piano = gain((ffmpegAvailable() && renderSalamander(notes, 6.4)) || synthPiano(notes, 6.4), -10);
    save('mic-middle-c', mix(piano, room(piano.length, -64, [{ x: ROOM_SOUNDS.typing(6), peakDb: -42 }])));
  });

  it('writes Ode to Joy, right hand, in a room with typing', () => {
    const tune = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62];
    const notes = tune.map((midi, i) => ({ midi, start: 1 + i * 0.6, dur: 0.5, velocity: 0.6 }));
    const total = 1 + tune.length * 0.6 + 0.6;
    const piano = gain((ffmpegAvailable() && renderSalamander(notes, total)) || synthPiano(notes, total), -10);
    save('mic-ode', mix(piano, room(piano.length, -64, [{ x: ROOM_SOUNDS.typing(9), peakDb: -42 }])));
  });
});
