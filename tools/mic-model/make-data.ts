import { writeFileSync } from 'node:fs';
import { NoiseFloor, modelRow } from '../../src/core/input/mic/rows';
import { LOG_BIN_COUNT, MultiResSpectrum } from '../../src/core/input/mic/spectrum';
import { SR, rng } from '../../tests/audio/synth';
import { anyPiano } from './instruments';
import { perform } from './performance';
import { microphone, throughRoom } from './room';

/**
 * Renders random performances and writes what the app's analysis makes of them, with the notes that
 * were played: `make-data <shard> <clips> <seed> <file>`. Everything follows from the seed.
 *
 * File: per clip int32 frames, int32 notes; per note float32 onset (in frames), float32 key; then
 * LOG_BIN_COUNT bytes per frame.
 */
const HOP = 512;
const SECONDS = 14;
const [shard, clips, seed] = process.argv.slice(2, 5).map(Number);
const file = process.argv[5];

const chunks: Buffer[] = [];
for (let c = 0; c < clips; c++) {
  const r = rng(((seed + shard * 7919 + c * 104729) * 2654435761) % 4294967291);
  for (let i = 0; i < 9; i++) r();
  const samples = SECONDS * SR;
  const { notes, pedal } = r() < 0.2 ? { notes: [], pedal: false } : perform(r, SECONDS);
  const piano = notes.length ? throughRoom(r, anyPiano(r, notes, SECONDS, pedal)) : new Float32Array(samples);
  const x = microphone(r, piano, notes, SECONDS);

  const spectrum = new MultiResSpectrum(SR);
  const floor = new NoiseFloor();
  const first = spectrum.longestWindow / HOP;
  const frames = Math.floor(samples / HOP) - first;
  const rows = Buffer.alloc(frames * LOG_BIN_COUNT);
  for (let f = 0; f < frames; f++) {
    const newest = (first + f + 1) * HOP - 1;
    const levels = spectrum.compute((back) => x[newest - back] ?? 0);
    floor.update(levels);
    modelRow(levels, floor.levels).forEach((v, b) => rows.writeUInt8(Math.round(v), f * LOG_BIN_COUNT + b));
  }
  const head = Buffer.alloc(8 + notes.length * 8);
  head.writeInt32LE(frames, 0);
  head.writeInt32LE(notes.length, 4);
  notes.forEach((n, i) => {
    head.writeFloatLE((n.start * SR) / HOP - first - 1, 8 + i * 8);
    head.writeFloatLE(n.midi, 12 + i * 8);
  });
  chunks.push(head, rows);
}
writeFileSync(file, Buffer.concat(chunks));
