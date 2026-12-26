import { ModelLoadError, MODEL_RATE, transcribeSong } from '../core/input/mic/transcribe';
import { recordingToScore } from '../core/score/fromRecording';
import { ImportError } from '../core/score/import';
import { MAX_RECORDING_SECONDS } from '../core/score/limits';
import { NOTE_MODEL_URL } from './runtime';
import { useApp } from './store';

const EXTENSIONS = ['.mp3', '.wav', '.ogg', '.oga', '.opus', '.flac', '.m4a', '.aac', '.webm'];

export const AUDIO_ACCEPT = ['audio/*', 'video/webm', ...EXTENSIONS].join(',');

export function isAudioFile(file: File): boolean {
  const name = file.name.toLowerCase();
  if (/midi?$/.test(name) || /midi?$/.test(file.type)) return false;
  return file.type.startsWith('audio/') || file.type === 'video/webm' || EXTENSIONS.some((e) => name.endsWith(e));
}

/** The length from the file's header, or NaN when the browser can't tell without decoding. */
function headerSeconds(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  const audio = new Audio();
  audio.preload = 'metadata';
  return new Promise<number>((resolve) => {
    audio.onloadedmetadata = () => resolve(audio.duration);
    audio.onerror = () => resolve(NaN);
    audio.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

async function decode(file: File): Promise<AudioBuffer> {
  try {
    return await new OfflineAudioContext(1, 1, MODEL_RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new ImportError(`Could not read "${file.name}". Try MP3 or WAV.`);
  }
}

function toMono(audio: AudioBuffer): Float32Array {
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels;
  }
  return mono;
}

/** Returns false when the file couldn't be used, so the caller can try the next one. */
export async function importAudio(file: File): Promise<boolean> {
  const { set, toast, settings } = useApp.getState();
  const { name } = file;
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => {
    controller.abort();
    set({ transcribing: null });
  };
  const show = (progress: number) => {
    if (!signal.aborted) set({ transcribing: { name, progress, cancel } });
  };
  const refuseTooLong = (seconds: number) => {
    if (seconds > MAX_RECORDING_SECONDS && seconds !== Infinity) throw new ImportError(`"${name}" is longer than ${MAX_RECORDING_SECONDS / 60} minutes, the limit for recordings.`);
  };
  show(0);
  try {
    refuseTooLong(await headerSeconds(file));
    if (signal.aborted) return true;
    const audio = await decode(file);
    if (signal.aborted) return true;
    refuseTooLong(audio.duration);
    const notes = await transcribeSong(toMono(audio), NOTE_MODEL_URL, { signal, onProgress: show });
    if (!notes.length) throw new ImportError(`No notes found in "${name}". Nothing was saved.`);
    const score = recordingToScore(notes, { title: name.replace(/\.[^.]+$/, ''), splitPoint: settings.splitPoint });
    set({ pendingImport: score, transcribing: null });
    return true;
  } catch (e) {
    if (signal.aborted) return true;
    set({ transcribing: null });
    if (e instanceof ImportError) toast(e.message, 'bad');
    else if (e instanceof ModelLoadError) toast('Could not load the note model. Nothing was saved.', 'bad');
    else toast(`Could not work out the notes in "${name}". Nothing was saved.`, 'bad');
    return false;
  }
}
