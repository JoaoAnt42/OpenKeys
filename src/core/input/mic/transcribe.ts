/**
 * Offline polyphonic transcription with Spotify's Basic Pitch (Apache-2.0), lazy-loaded with
 * TF.js. Only for "transcribe what I just played" in free play and take review: never used
 * for real-time judging.
 */
import type { NoteEventTime } from '@spotify/basic-pitch';
import type { Tensor } from '@tensorflow/tfjs';

export interface TranscribedNote {
  midi: number;
  start: number;
  duration: number;
  velocity: number;
}

export const MODEL_RATE = 22050;
const FFT_HOP = 256;
const WINDOW_SAMPLES = 2 * MODEL_RATE - FFT_HOP;
const TRIM_FRAMES = 15;
const LEAD_SAMPLES = TRIM_FRAMES * FFT_HOP;
const HOP_SAMPLES = WINDOW_SAMPLES - 2 * LEAD_SAMPLES;

async function resample(samples: Float32Array, sampleRate: number): Promise<Float32Array> {
  if (sampleRate === MODEL_RATE) return samples;
  const length = Math.ceil((samples.length * MODEL_RATE) / sampleRate);
  const ctx = new OfflineAudioContext(1, length, MODEL_RATE);
  const buf = ctx.createBuffer(1, samples.length, sampleRate);
  buf.copyToChannel(new Float32Array(samples), 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  return out.getChannelData(0).slice();
}

export async function transcribe(samples: Float32Array, sampleRate: number, modelUrl: string, onProgress?: (p: number) => void): Promise<TranscribedNote[]> {
  const bp = await import('@spotify/basic-pitch');
  const audio = await resample(samples, sampleRate);
  const model = new bp.BasicPitch(modelUrl);
  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];
  await model.evaluateModel(
    audio,
    (f, o, c) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    },
    (p) => onProgress?.(p),
  );
  const notes = bp.noteFramesToTime(bp.addPitchBendsToNoteEvents(contours, bp.outputToNotesPoly(frames, onsets, 0.5, 0.3, 11)));
  return toTranscribedNotes(notes);
}

function toTranscribedNotes(notes: NoteEventTime[]): TranscribedNote[] {
  return notes
    .map((n) => ({ midi: n.pitchMidi, start: n.startTimeSeconds, duration: n.durationSeconds, velocity: Math.min(1, Math.max(0.1, n.amplitude)) }))
    .sort((a, b) => a.start - b.start);
}

// MessageChannel, because a hidden tab throttles setTimeout to a second or more per window.
async function yieldToPage(signal?: AbortSignal): Promise<void> {
  await new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
  if (signal?.aborted) throw new DOMException('Transcription aborted', 'AbortError');
}

export class ModelLoadError extends Error {}

async function loadModel(modelUrl: string) {
  try {
    const [tf, bp] = await Promise.all([import('@tensorflow/tfjs'), import('@spotify/basic-pitch')]);
    return { tf, bp, model: await tf.loadGraphModel(modelUrl) };
  } catch (cause) {
    throw new ModelLoadError('The note model could not be loaded.', { cause });
  }
}

export async function transcribeSong(samples: Float32Array, modelUrl: string, opts: { onProgress?: (p: number) => void; signal?: AbortSignal }): Promise<TranscribedNote[]> {
  const { tf, bp, model } = await loadModel(modelUrl);
  try {
    const frames: number[][] = [];
    const onsets: number[][] = [];
    const windows = Math.ceil((LEAD_SAMPLES + samples.length) / HOP_SAMPLES);
    for (let i = 0; i < windows; i++) {
      opts.onProgress?.(i / windows);
      await yieldToPage(opts.signal);
      const from = i * HOP_SAMPLES - LEAD_SAMPLES;
      const chunk = new Float32Array(WINDOW_SAMPLES);
      chunk.set(samples.subarray(Math.max(0, from), from + WINDOW_SAMPLES), Math.max(0, -from));
      const input = tf.tensor3d(chunk, [1, WINDOW_SAMPLES, 1]);
      let outputs: Tensor[] = [];
      try {
        outputs = model.execute(input, ['Identity_1', 'Identity_2']) as Tensor[];
        const [f, o] = await Promise.all(outputs.map(async (t) => ((await t.array()) as number[][][])[0].slice(TRIM_FRAMES, -TRIM_FRAMES)));
        frames.push(...f);
        onsets.push(...o);
      } finally {
        tf.dispose([input, ...outputs]);
      }
    }
    const total = Math.floor(samples.length * (Math.floor(MODEL_RATE / FFT_HOP) / MODEL_RATE));
    frames.length = onsets.length = total;
    const notes = total ? bp.noteFramesToTime(bp.outputToNotesPoly(frames, onsets, 0.5, 0.3, 11, false, null, null, false)) : [];
    await yieldToPage(opts.signal);
    opts.onProgress?.(1);
    return toTranscribedNotes(notes);
  } finally {
    model.dispose();
  }
}
