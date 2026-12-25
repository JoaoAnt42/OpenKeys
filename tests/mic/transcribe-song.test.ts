import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import { BasicPitch, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch';
import * as tf from '@tensorflow/tfjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { transcribeSong } from '../../src/core/input/mic/transcribe';
import { addReverb, SR, synthPiano } from '../audio/synth';

const MODEL_RATE = 22050;
const FRAME_SECONDS = 256 / MODEL_RATE;
const MODEL_DIR = join(process.cwd(), 'node_modules/@spotify/basic-pitch/model');

function toModelRate(x: Float32Array): Float32Array {
  return Float32Array.from({ length: Math.floor((x.length * MODEL_RATE) / SR) }, (_, i) => {
    const p = (i * SR) / MODEL_RATE;
    const k = Math.floor(p);
    return x[k] + ((x[k + 1] ?? x[k]) - x[k]) * (p - k);
  });
}

const audio = toModelRate(
  addReverb(synthPiano(
    [
      { midi: 60, start: 0.2, dur: 0.5 },
      { midi: 64, start: 0.8, dur: 0.5 },
      { midi: 67, start: 1.4, dur: 0.5 },
      { midi: 48, start: 2.0, dur: 0.7 },
      { midi: 72, start: 2.0, dur: 0.7 },
    ],
    3,
  ), 1.5, 0.6),
);

let server: Server;
let modelUrl: string;

beforeAll(async () => {
  await tf.setBackend('cpu');
  server = createServer((req, res) => {
    res.setHeader('Connection', 'close');
    readFile(join(MODEL_DIR, basename(req.url ?? ''))).then(
      (body) => res.end(body),
      () => res.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  modelUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/model.json`;
});

afterAll(() => {
  server.close();
});

async function referenceNotes() {
  const frames: number[][] = [];
  const onsets: number[][] = [];
  await new BasicPitch(modelUrl).evaluateModel(
    audio,
    (f, o) => {
      frames.push(...f);
      onsets.push(...o);
    },
    () => {},
  );
  return noteFramesToTime(outputToNotesPoly(frames, onsets, 0.5, 0.3, 11, false, null, null, false))
    .map((n) => ({ midi: n.pitchMidi, start: n.startTimeSeconds, duration: n.durationSeconds }))
    .sort(byPitchThenStart);
}

function byPitchThenStart(a: { midi: number; start: number }, b: { midi: number; start: number }) {
  return a.midi - b.midi || a.start - b.start;
}

describe('transcribeSong', () => {
  it('returns the same notes as BasicPitch.evaluateModel without the melodia trick', async () => {
    const reference = await referenceNotes();
    expect(reference.length).toBeGreaterThan(0);

    const progress: number[] = [];
    const notes = (await transcribeSong(audio, modelUrl, { onProgress: (p) => progress.push(p) })).sort(byPitchThenStart);

    expect(notes.map((n) => n.midi)).toEqual(reference.map((n) => n.midi));
    notes.forEach((n, i) => {
      expect(Math.abs(n.start - reference[i].start)).toBeLessThanOrEqual(FRAME_SECONDS);
      expect(Math.abs(n.duration - reference[i].duration)).toBeLessThanOrEqual(FRAME_SECONDS);
    });
    expect(progress.length).toBeGreaterThan(2);
    expect(progress).toEqual([...new Set(progress)].sort((a, b) => a - b));
    expect(progress[progress.length - 1]).toBe(1);
  });

  it('leaves no tensors behind after a finished or an aborted run', async () => {
    const beforeFinished = tf.memory().numTensors;
    await transcribeSong(audio, modelUrl, {});
    expect(tf.memory().numTensors).toBe(beforeFinished);

    const controller = new AbortController();
    const beforeAborted = tf.memory().numTensors;
    let windowsStarted = 0;
    const aborted = transcribeSong(audio, modelUrl, {
      signal: controller.signal,
      onProgress: () => {
        windowsStarted++;
        controller.abort();
      },
    });
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    expect(windowsStarted).toBe(1);
    expect(tf.memory().numTensors).toBe(beforeAborted);
  });
});
